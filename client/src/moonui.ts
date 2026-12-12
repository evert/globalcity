// Moon bases (lunar.ts) in the game's own UI. On the Earth's page: the spaceport's Launch panel (pack the cargo, send
// the lander). On the Moon's page: a toolbar like the Earth's with what has landed, a "Go to base" button, and
// "Claim this plot" to pick the base's site before its first launch. The server (moonbases.ts) has the last word.
import {
  arrivesAt,
  awaitingSite,
  chunkKey,
  FLIGHT_MS,
  LAUNCH_COST,
  MISSION_SPEED,
  MODULES,
  MODULE_IDS,
  LANDER_SEATS,
  SUPPLIES,
  SUPPLY_IDS,
  PAYLOAD_PER_LAUNCH,
  PHASE_NAMES,
  checkManifest,
  manifestTonnes,
  missionFlight,
  moduleTool,
  moduleOfKind,
  TOOLS,
  type Manifest,
  type CargoId,
  type ModuleId,
  type ToolId,
} from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Actions } from './actions.ts';
import type { Renderer } from './renderer.ts';
import type { Panels } from './panels.ts';
import type { ToolIcons } from './icons.ts';
import { worldLink } from './pageworld.ts';
import { sessionInterval, sessionSignal } from './session.ts';

/** "2 d 4 h", "3 h 12 min", "45 s" */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${s % 60} s`;
  return `${s} s`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) e.append(c);
  return e;
}
const money = (n: number): string => `$${n.toLocaleString('en-US')}`;
const tonnes = (t: number): string => `${Number.isInteger(t) ? t : t.toFixed(1)} t`;
/** a module's picture, small */
const thumb = (id: ModuleId): HTMLImageElement => el('img', { class: 'mb-thumb', src: `/assets/buildings/moon_${id}.png`, alt: '' });

/** The Earth's page: the spaceport's Launch panel. */
export class LaunchPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  /** the cargo of the next lander */
  private pack: Manifest = {};
  private crew = 0;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.body = el('div', { class: 'mb-body' });
    this.root = el('div', { id: 'launchPanel', class: 'panel card hidden' }, close, el('h2', { text: '🚀 Launch to the Moon' }), this.body);
    this.panels.register(this.root);
    state.on('moon', () => this.render());
  }

  toggle(): void {
    if (this.panels.toggle(this.root)) {
      this.actions.askMoonBase();
      this.render();
      this.timer ??= sessionInterval(() => {
        if (this.root.classList.contains('hidden')) {
          clearInterval(this.timer!);
          this.timer = null;
        } else if (this.state.myMoonBase?.inFlight) this.render();
      }, 1000);
    }
  }

  private now(): number {
    return Date.now() + this.state.serverOffset;
  }

  private render(): void {
    if (this.root.classList.contains('hidden')) return;
    const b = this.state.myMoonBase;
    const parts: HTMLElement[] = [];
    if (b === undefined) parts.push(el('p', { class: 'muted', text: 'Asking mission control…' }));
    else {
      if (b?.inFlight[0]) parts.push(this.flight());
      parts.push(this.site());
      parts.push(...this.cargo());
    }
    parts.push(el('div', { class: 'mb-row' }, worldLink(el('a', { class: 'btn' }, '🌙 See the Moon'), 'moon')));
    this.body.replaceChildren(...parts);
  }

  /** The lander on its way. */
  private flight(): HTMLElement {
    const m = this.state.myMoonBase!.inFlight[0];
    const f = missionFlight(m, this.now());
    const pct = Math.max(0, Math.min(100, ((this.now() - m.launchAt) / Math.max(1, m.landAt - m.launchAt)) * 100));
    return el(
      'div',
      { class: 'mb-flight' },
      el('strong', { text: `Lander ${m.n}: ${PHASE_NAMES[f.phase]}` }),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
      el('div', {
        class: 'muted',
        text: awaitingSite(m, this.now())
          ? 'In orbit round the Moon: pick a free plot on the Moon’s page for it to land on'
          : `${Math.round(f.km).toLocaleString('en-US')} km from the Earth · ${f.kmS.toFixed(2)} km/s · ${
              m.cx === null ? `at the Moon in ${fmtDuration(arrivesAt(m) - this.now())}` : `touchdown in ${fmtDuration(m.landAt - this.now())}`
            }`,
      }),
    );
  }

  /** Where the lander goes. */
  private site(): HTMLElement {
    const b = this.state.myMoonBase;
    if (b && b.cx !== null)
      return el('p', { class: 'muted', text: `Your Moon base: plot ${b.cx},${b.cy} · ${b.crew} crew · ${b.life?.padsFree ?? 0} free landing pad(s)` });
    if (b) return el('p', { class: 'muted', text: 'Once it reaches the Moon, you pick the plot it lands on.' });
    return el('p', { class: 'muted', text: 'Landing site: you pick it once the lander reaches the Moon and is circling it.' });
  }

  /** The cargo to pack, and the Launch button. */
  private cargo(): HTMLElement[] {
    const b = this.state.myMoonBase ?? null;
    const room = PAYLOAD_PER_LAUNCH;
    // (one on its way isn't known here: the server refuses a second)
    const hasControl = !!b && ((b.stock.control ?? 0) > 0 || !!b.life?.modules.some((x) => x.id === 'control'));
    const out: HTMLElement[] = [el('h3', { text: 'Crew' })];
    {
      const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': 'One crew member less' }, '−');
      const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': 'One crew member more' }, '+');
      minus.disabled = this.crew <= 0;
      plus.disabled = this.crew >= LANDER_SEATS;
      minus.onclick = () => ((this.crew -= 1), this.render());
      plus.onclick = () => ((this.crew += 1), this.render());
      out.push(
        el(
          'div',
          { class: 'mb-pack', title: `A lander seats ${LANDER_SEATS}` },
          el('span', { class: 'mb-name', text: 'Crew' }),
          minus,
          el('span', { class: 'mb-n', text: String(this.crew) }),
          plus,
        ),
      );
    }
    out.push(el('h3', { text: 'Cargo' }));
    for (const id of SUPPLY_IDS) {
      const sup = SUPPLIES[id];
      const n = this.pack[id] ?? 0;
      const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': `A tonne of ${sup.name.toLowerCase()} less` }, '−');
      const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': `A tonne of ${sup.name.toLowerCase()} more` }, '+');
      minus.disabled = n <= 0;
      plus.disabled = manifestTonnes(this.pack) + sup.tonnes > room + 1e-9;
      minus.onclick = () => this.setPack(id, n - 1);
      plus.onclick = () => this.setPack(id, n + 1);
      out.push(
        el(
          'div',
          { class: 'mb-pack' },
          el('span', { class: 'mb-name', text: sup.name }),
          el('span', { class: 'muted', text: tonnes(sup.tonnes) }),
          minus,
          el('span', { class: 'mb-n', text: String(n) }),
          plus,
        ),
      );
    }
    for (const id of MODULE_IDS) {
      const m = MODULES[id];
      if (!m.packable) continue;
      const already = m.unique && hasControl;
      const n = this.pack[id] ?? 0;
      const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': `One ${m.name.toLowerCase()} less` }, '−');
      const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': `One ${m.name.toLowerCase()} more` }, '+');
      minus.disabled = n <= 0;
      plus.disabled = already || (m.unique && n >= 1) || manifestTonnes(this.pack) + m.tonnes > room + 1e-9;
      minus.onclick = () => this.setPack(id, n - 1);
      plus.onclick = () => this.setPack(id, n + 1);
      const row = el(
        'div',
        { class: `mb-pack${already ? ' sent' : ''}`, title: `${m.name}: ${m.blurb}. ${m.w}×${m.h} tiles.` },
        thumb(id),
        el('span', { class: 'mb-name', text: m.name }),
        el('span', { class: 'muted', text: already ? 'sent' : tonnes(m.tonnes) }),
        minus,
        el('span', { class: 'mb-n', text: String(n) }),
        plus,
      );
      out.push(row);
    }
    const t = manifestTonnes(this.pack);
    out.push(
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${((t / PAYLOAD_PER_LAUNCH) * 100).toFixed(1)}%` })),
      el('div', { class: 'muted', text: `${tonnes(t)} of ${tonnes(room)}` }),
    );
    const why = this.state.cantLaunch;
    if (why) out.push(el('p', { class: 'mb-why', text: why }));
    const bad = checkManifest(this.pack, this.crew, hasControl);
    const go = el('button', { class: 'btn primary', type: 'button' }, `🚀 Launch — ${money(LAUNCH_COST)}`);
    go.disabled = !!why || !!bad;
    go.title = why ?? bad ?? `The lander touches down ${fmtDuration(FLIGHT_MS / MISSION_SPEED)} after liftoff`;
    go.onclick = () => {
      if (this.actions.launch(this.pack, this.crew)) {
        this.pack = {};
        this.crew = 0;
      }
    };
    out.push(el('div', { class: 'mb-row' }, go));
    return out;
  }

  private setPack(id: CargoId, n: number): void {
    const next = { ...this.pack };
    if (n > 0) next[id] = n;
    else delete next[id];
    this.pack = next;
    this.render();
  }
}

/** The Moon's page, for an Earth mayor: a toolbar with what has landed, and the top bar's base buttons. */
export class MoonToolbar {
  readonly root: HTMLElement;
  readonly goBtn: HTMLButtonElement;
  readonly landBtn: HTMLButtonElement;
  private readonly buttons = new Map<ToolId, HTMLButtonElement>();

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
    private readonly icons: ToolIcons,
  ) {
    this.root = el('div', { id: 'moonToolbar', class: 'hidden' });
    this.goBtn = el('button', { class: 'btn hidden', type: 'button', title: 'Fly to your Moon base (G)' }, 'Go to base');
    this.goBtn.onclick = () => this.goToBase();
    this.landBtn = el(
      'button',
      { class: 'btn primary hidden', type: 'button', title: 'Land your lander on the plot in the middle of the view: your Moon base' },
      '🌙 Land here',
    );
    this.landBtn.onclick = () => {
      const { cx, cy } = this.renderer.centerChunk();
      this.actions.landOnMoon(cx, cy);
    };
    for (const id of ['query', 'bulldozer', ...MODULE_IDS.map(moduleTool)] as ToolId[]) {
      const icon = el('canvas', { class: 'icon' });
      this.icons.paint(icon, id, 32, { maxAspect: 1 });
      const mod = moduleOfKind(TOOLS[id].custom ?? '');
      const btn = el(
        'button',
        { class: 'tool', 'data-tool': id, 'aria-label': TOOLS[id].name, title: mod ? `${MODULES[mod].name}: ${MODULES[mod].blurb}` : TOOLS[id].name },
        icon,
        el('span', { class: 'label', text: mod ? MODULES[mod].name : TOOLS[id].name }),
        el('span', { class: 'cost', text: id === 'bulldozer' ? 'back to the cargo' : '' }),
      );
      btn.onclick = () => this.state.setTool(id);
      this.buttons.set(id, btn);
      this.root.append(btn);
    }
    state.on('moon', () => this.refresh());
    state.on('tool', () => this.refresh());
    state.on('claims', () => this.refresh());
    renderer.on('camera', () => this.refreshLand());
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key.toLowerCase() === 'g' && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) this.goToBase();
      },
      { signal: sessionSignal() },
    );
  }

  goToBase(): void {
    const b = this.state.myMoonBase;
    if (b && b.cx !== null && b.cy !== null) this.actions.flyToChunk(b.cx, b.cy, Math.max(this.renderer.cam.zoom, 2));
  }

  refresh(): void {
    const b = this.state.myMoonBase;
    // the last of a module placed: back to looking (its tool would only show where it can't go)
    const sel = moduleOfKind(TOOLS[this.state.tool]?.custom ?? '');
    if (sel && !(b?.stock[sel] ?? 0)) {
      this.state.setTool('query'); // (refreshes again)
      return;
    }
    const landed = !!b && b.cx !== null;
    this.root.classList.toggle('hidden', !landed);
    this.goBtn.classList.toggle('hidden', !landed);
    for (const [id, btn] of this.buttons) {
      btn.classList.toggle('selected', this.state.tool === id);
      const mod = moduleOfKind(TOOLS[id].custom ?? '');
      if (!mod) continue;
      const n = b?.stock[mod] ?? 0;
      btn.classList.toggle('hidden', n <= 0);
      btn.querySelector('.cost')!.textContent = `${n} landed`;
    }
    this.refreshLand();
  }

  /** "Land here": while my first lander waits in lunar orbit, over a free plot. */
  private refreshLand(): void {
    const { cx, cy } = this.renderer.centerChunk();
    const free = !this.state.claims.get(chunkKey(cx, cy));
    this.landBtn.classList.toggle('hidden', !(this.state.moonLanderWaiting() && free && this.renderer.isTileMode()));
  }
}
