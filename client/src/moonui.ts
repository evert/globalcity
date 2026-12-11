// Moon bases (lunar.ts) and the spaceport's launches (missions.ts) in the game's own UI. On the Earth's page: the
// spaceport's Launch panel (pick a mission, pack a lander, build or pick its rocket: rocketui.ts, and launch). On the Moon's page: a toolbar like the Earth's with what has landed, a "Go to base" button, and
// "Claim this plot" to pick the base's site before its first launch. The server (moonbases.ts) has the last word.
import {
  arrivesAt,
  awaitingSite,
  chunkKey,
  checkManifest,
  flyDesign,
  manifestTonnes,
  missionFlight,
  moduleOfKind,
  moduleTool,
  presetFor,
  BASE_PAYLOAD_MAX,
  MAX_LAUNCHES,
  MISSIONS,
  MISSION_KINDS,
  MODULES,
  MODULE_IDS,
  PHASE_NAMES,
  PRESETS,
  TOOLS,
  type Manifest,
  type MissionKind,
  type ModuleId,
  type Preset,
  type SatelliteInfo,
  type ToolId,
} from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Actions } from './actions.ts';
import type { Renderer } from './renderer.ts';
import type { Panels } from './panels.ts';
import type { ToolIcons } from './icons.ts';
import { worldUrl } from './pageworld.ts';

/** "2 d 4 h", "3 h 12 min", "45 s" */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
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
/** the most cargo a lander takes: the biggest ready-made lander's */
const LANDER_MAX_T = Math.max(...PRESETS.filter((p) => p.kind === 'lander').map((p) => p.payloadT));
/** a module's picture, small */
const thumb = (id: ModuleId): HTMLImageElement => el('img', { class: 'mb-thumb', src: `/assets/buildings/moon_${id}.png`, alt: '' });

/** The Earth's page: the spaceport's Launch panel. Pick a mission (and pack a lander), launch: each mission flies
 *  its ready-made rocket (missions.ts PRESETS). Building rockets of your own (rocketui.ts) comes later. */
export class LaunchPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  /** the mission picked */
  private kind: MissionKind = 'lander';
  /** the cargo of the next lander */
  private pack: Manifest = {};
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.body = el('div', { class: 'mb-body' });
    this.root = el('div', { id: 'launchPanel', class: 'panel card hidden' }, close, el('h2', { text: '🚀 Spaceport' }), this.body);
    this.panels.register(this.root);
    state.on('moon', () => this.render());
  }

  toggle(): void {
    if (this.panels.toggle(this.root)) {
      this.actions.askMoonBase();
      this.render();
      this.timer ??= setInterval(() => {
        if (this.root.classList.contains('hidden')) {
          clearInterval(this.timer!);
          this.timer = null;
        } else if (this.state.myMoonBase?.inFlight || this.mySatellites().some((s) => !s.working)) this.render();
      }, 1000);
    }
  }

  private now(): number {
    return Date.now() + this.state.serverOffset;
  }
  private me(): string | undefined {
    return this.state.me?.id;
  }
  private mySatellites(): SatelliteInfo[] {
    const id = this.me();
    return id ? this.state.satellites.filter((s) => s.ownerId === id) : [];
  }
  /** mission k's payload (t): a satellite's own, or the lander's cargo */
  private payloadT(k: MissionKind): number {
    return MISSIONS[k].payloadT ?? manifestTonnes(this.pack);
  }
  /** the rocket mission k flies: its ready-made one for the payload (null: too heavy for any) */
  private preset(k: MissionKind): Preset | null {
    return presetFor(k, this.payloadT(k));
  }

  private render(): void {
    if (this.root.classList.contains('hidden')) return;
    const b = this.state.myMoonBase;
    const parts: HTMLElement[] = [];
    if (b === undefined) parts.push(el('p', { class: 'muted', text: 'Asking mission control…' }));
    else {
      if (b?.inFlight) parts.push(this.flight());
      parts.push(...this.satellitesNow());
      parts.push(this.missions());
      parts.push(...this.details());
    }
    this.body.replaceChildren(...parts);
  }

  /** The lander on its way. */
  private flight(): HTMLElement {
    const m = this.state.myMoonBase!.inFlight!;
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

  /** My satellites on their way. */
  private satellitesNow(): HTMLElement[] {
    return this.mySatellites()
      .filter((s) => !s.working)
      .map((s) => {
        const m = MISSIONS[s.kind];
        const pct = Math.max(0, Math.min(100, ((this.now() - s.launchAt) / Math.max(1, s.arriveAt - s.launchAt)) * 100));
        return el(
          'div',
          { class: 'mb-flight' },
          el('strong', { text: `${m.emoji} ${m.name}: on its way` }),
          el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
          el('div', { class: 'muted', text: `In place in ${fmtDuration(s.arriveAt - this.now())}` }),
        );
      });
  }

  /** What mission k's card says under its name: in place, on its way, or its price and flight. */
  private cardLine(k: MissionKind): string {
    const sat = this.mySatellites().find((s) => s.kind === k);
    if (sat?.working) return 'In place ✓';
    if (sat) return 'On its way…';
    if (k === 'lander' && this.state.myMoonBase?.inFlight) return 'On its way…';
    const p = this.preset(k) ?? presetFor(k, 0)!;
    const price = flyDesign(p.design, MISSIONS[k].payloadT ?? 0, MISSIONS[k].legs).price;
    return `${k === 'lander' ? 'from ' : ''}${money(price)} · ${fmtDuration(MISSIONS[k].flightMs)}`;
  }

  /** The missions to pick from. */
  private missions(): HTMLElement {
    const grid = el('div', { class: 'mb-missions' });
    for (const k of MISSION_KINDS) {
      const m = MISSIONS[k];
      const why = this.state.cantLaunchKind[k];
      const card = el(
        'button',
        { class: `mb-mission${k === this.kind ? ' on' : ''}`, type: 'button', 'aria-pressed': String(k === this.kind), title: `${m.where}. ${m.does}.` },
        el('span', { class: 'mb-emoji', text: m.emoji }),
        el('strong', { text: m.name }),
        el('span', { class: 'muted', text: this.cardLine(k) }),
      );
      if (why && !this.mySatellites().some((s) => s.kind === k)) card.classList.add('closed');
      card.onclick = () => {
        this.kind = k;
        this.render();
      };
      grid.append(card);
    }
    return grid;
  }

  /** The mission picked: what it does, where it goes, a lander's cargo, and Launch. */
  private details(): HTMLElement[] {
    const k = this.kind;
    const m = MISSIONS[k];
    const out: HTMLElement[] = [
      el('h3', { text: `${m.emoji} ${m.name}` }),
      el('p', { text: `${m.does}.` }),
      el('p', { class: 'muted', text: `${m.where} · ${fmtDuration(m.flightMs)} to get there${m.payloadT ? ` · ${tonnes(m.payloadT)}` : ''}` }),
    ];
    const sat = this.mySatellites().find((s) => s.kind === k);
    if (sat?.working) {
      out.push(el('p', { class: 'mb-ok', text: `Yours is in place and at work.` }));
      return out;
    }
    if (k === 'lander') out.push(...this.cargo());
    out.push(this.launchRow());
    return out;
  }

  /** Where the lander goes. */
  private site(): HTMLElement {
    const b = this.state.myMoonBase;
    if (b && b.cx !== null)
      return el('p', { class: 'muted', text: `Your Moon base: plot ${b.cx},${b.cy} · launch ${Math.min(b.launches + 1, MAX_LAUNCHES)} of ${MAX_LAUNCHES}` });
    return el('p', { class: 'muted', text: 'Once it reaches the Moon, you pick the plot it lands on.' });
  }

  /** The lander's cargo to pack. */
  private cargo(): HTMLElement[] {
    const b = this.state.myMoonBase ?? null;
    if (b && b.launches >= MAX_LAUNCHES) return [el('p', { class: 'muted', text: `Your base has had all of its ${MAX_LAUNCHES} launches.` })];
    const sent = b?.sent ?? [];
    const sentT = sent.reduce((t, m) => t + manifestTonnes(m), 0);
    // (as much as the base has room for, and the biggest lander carries)
    const room = Math.max(0, Math.min(BASE_PAYLOAD_MAX - sentT, LANDER_MAX_T));
    const out: HTMLElement[] = [this.site(), el('h3', { text: 'Cargo' })];
    for (const id of MODULE_IDS) {
      const m = MODULES[id];
      if (!m.packable) continue;
      const already = m.unique && sent.some((s) => (s[id] ?? 0) > 0);
      const n = this.pack[id] ?? 0;
      const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': `One ${m.name.toLowerCase()} less` }, '−');
      const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': `One ${m.name.toLowerCase()} more` }, '+');
      minus.disabled = n <= 0;
      plus.disabled = already || (m.unique && n >= 1) || manifestTonnes(this.pack) + m.tonnes > room + 1e-9;
      minus.onclick = () => this.setPack(id, n - 1);
      plus.onclick = () => this.setPack(id, n + 1);
      out.push(
        el(
          'div',
          { class: `mb-pack${already ? ' sent' : ''}`, title: `${m.name}: ${m.blurb}. ${m.w}×${m.h} tiles.` },
          thumb(id),
          el('span', { class: 'mb-name', text: m.name }),
          el('span', { class: 'muted', text: already ? 'sent' : tonnes(m.tonnes) }),
          minus,
          el('span', { class: 'mb-n', text: String(n) }),
          plus,
        ),
      );
    }
    const t = manifestTonnes(this.pack);
    out.push(el('div', { class: 'muted', text: `${tonnes(t)} packed, of ${tonnes(room)} it can take` }));
    out.push(el('div', { class: 'mb-row' }, el('a', { class: 'btn small', href: worldUrl('moon') }, '🌙 See the Moon')));
    return out;
  }
  private setPack(id: ModuleId, n: number): void {
    const next = { ...this.pack };
    if (n > 0) next[id] = n;
    else delete next[id];
    this.pack = next;
    this.render();
  }

  /** Launch, on the mission's ready-made rocket. */
  private launchRow(): HTMLElement {
    const k = this.kind;
    const p = this.preset(k);
    const r = p ? flyDesign(p.design, this.payloadT(k), MISSIONS[k].legs) : null;
    const why =
      this.state.cantLaunchKind[k] ??
      (k === 'lander' ? (this.state.cantLaunch ?? checkManifest(this.pack, this.state.myMoonBase?.sent ?? [])) : null) ??
      (r ? null : 'Too heavy for any rocket');
    const funds = this.state.stats?.funds ?? 0;
    const go = el('button', { class: 'btn primary', type: 'button' }, r ? `🚀 Launch — ${money(r.price)}` : '🚀 Launch');
    go.disabled = !!why || !r || funds < r.price;
    go.title = why ?? (r && funds < r.price ? 'Not enough money' : (p?.name ?? ''));
    go.onclick = () => {
      if (!p) return;
      if (this.actions.launch(k, p.design, k === 'lander' ? this.pack : undefined) && k === 'lander') this.pack = {};
    };
    const box = el('div', { class: 'mb-launch' });
    if (r) box.append(el('div', { class: 'muted', text: `On the ${p!.name.toLowerCase()}: ${Math.round(r.massT).toLocaleString('en-US')} t at liftoff` }));
    if (why) box.append(el('p', { class: 'mb-why', text: why }));
    else if (r && funds < r.price) box.append(el('p', { class: 'mb-why', text: `Not enough money: it costs ${money(r.price)}` }));
    box.append(el('div', { class: 'mb-row' }, go));
    return box;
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
    window.addEventListener('keydown', (e) => {
      if (e.key.toLowerCase() === 'g' && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) this.goToBase();
    });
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
