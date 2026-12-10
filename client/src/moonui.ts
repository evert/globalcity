// Moon bases (lunar.ts) and the spaceport's launches (missions.ts) in the game's own UI. On the Earth's page: the
// spaceport's Launch panel (pick a mission, pack a lander, build or pick its rocket: rocketui.ts, and launch). On the Moon's page: a toolbar like the Earth's with what has landed, a "Go to base" button, and
// "Claim this plot" to pick the base's site before its first launch. The server (moonbases.ts) has the last word.
import {
  arrivesAt,
  awaitingSite,
  chunkKey,
  checkDesign,
  flyDesign,
  presetFor,
  LEGS,
  MAX_DESIGNS,
  MAX_DESIGN_NAME,
  MAX_LAUNCHES,
  MISSIONS,
  MISSION_KINDS,
  MODULES,
  MODULE_IDS,
  PRESETS,
  BASE_PAYLOAD_MAX,
  PHASE_NAMES,
  checkManifest,
  manifestTonnes,
  missionFlight,
  moduleTool,
  moduleOfKind,
  TOOLS,
  type Manifest,
  type MissionKind,
  type ModuleId,
  type RocketDesign,
  type SatelliteInfo,
  type ToolId,
} from '@globalcity/shared';
import { advice, missionBar, stagesEditor } from './rocketui.ts';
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

/** The Earth's page: the spaceport's Launch panel. Pick a mission, pack a lander, build (or pick) the rocket, launch. */
export class LaunchPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  /** the mission picked */
  private kind: MissionKind = 'lander';
  /** the cargo of the next lander */
  private pack: Manifest = {};
  /** the rocket as built here, and where it came from (a preset's id, a saved slot, or changed since) */
  private design: RocketDesign = structuredClone(presetFor('lander', 0)!.design);
  private from: string = `preset:${presetFor('lander', 0)!.id}`;
  /** a rocket that falls short: the first click on Launch asks again */
  private armed = false;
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
  /** the payload of the mission picked (t) */
  private payloadT(): number {
    return MISSIONS[this.kind].payloadT ?? manifestTonnes(this.pack);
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
      parts.push(...(this.kind === 'lander' ? this.cargo() : [this.satellitePayload()]));
      parts.push(...this.rocket());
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

  /** My satellites: on their way, or in place. */
  private satellitesNow(): HTMLElement[] {
    return this.mySatellites().map((s) => {
      const m = MISSIONS[s.kind];
      if (s.working) return el('p', { class: 'mb-sat', text: `${m.emoji} ${m.name}: in place. ${m.does}.` });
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

  /** The missions to pick from. */
  private missions(): HTMLElement {
    const grid = el('div', { class: 'mb-missions' });
    for (const k of MISSION_KINDS) {
      const m = MISSIONS[k];
      const dv = m.legs.reduce((t, l) => t + LEGS[l].dv, 0);
      const why = this.state.cantLaunchKind[k];
      const done = k !== 'lander' && this.mySatellites().some((s) => s.kind === k && s.working);
      const card = el(
        'button',
        { class: `mb-mission${k === this.kind ? ' on' : ''}`, type: 'button', 'aria-pressed': String(k === this.kind), title: `${m.where}. ${m.does}.` },
        el('strong', { text: `${m.emoji} ${m.name}` }),
        el('span', { class: 'muted', text: done ? 'In place ✓' : `${m.where} · ${dv.toLocaleString('en-US')} m/s` }),
      );
      if (why && !done) card.classList.add('closed');
      card.onclick = () => this.pick(k);
      grid.append(card);
    }
    const m = MISSIONS[this.kind];
    return el('div', {}, el('h3', { text: 'Mission' }), grid, el('p', { class: 'muted', text: `${m.does}.` }));
  }
  private pick(k: MissionKind): void {
    if (k === this.kind) return;
    this.kind = k;
    this.usePreset();
    this.render();
  }
  /** The mission's ready-made rocket for its payload (the heaviest when none carries it). */
  private usePreset(): void {
    const p = presetFor(this.kind, this.payloadT()) ?? [...PRESETS].reverse().find((x) => x.kind === this.kind)!;
    this.design = structuredClone(p.design);
    this.from = `preset:${p.id}`;
    this.armed = false;
  }

  private satellitePayload(): HTMLElement {
    const m = MISSIONS[this.kind];
    return el('div', {}, el('h3', { text: 'Payload' }), el('p', { class: 'muted', text: `The ${m.name.toLowerCase()}: ${tonnes(m.payloadT!)}` }));
  }

  /** Where the lander goes. */
  private site(): HTMLElement {
    const b = this.state.myMoonBase;
    if (b && b.cx !== null)
      return el('p', { class: 'muted', text: `Your Moon base: plot ${b.cx},${b.cy} · launch ${Math.min(b.launches + 1, MAX_LAUNCHES)} of ${MAX_LAUNCHES}` });
    if (b) return el('p', { class: 'muted', text: 'Once it reaches the Moon, you pick the plot it lands on.' });
    return el('p', { class: 'muted', text: 'Landing site: you pick it once the lander reaches the Moon and is circling it.' });
  }

  /** The lander's cargo to pack. */
  private cargo(): HTMLElement[] {
    const b = this.state.myMoonBase ?? null;
    if (b && b.launches >= MAX_LAUNCHES) return [el('p', { class: 'muted', text: `Your base has had all of its ${MAX_LAUNCHES} launches.` })];
    const sent = b?.sent ?? [];
    const sentT = sent.reduce((t, m) => t + manifestTonnes(m), 0);
    const room = Math.max(0, BASE_PAYLOAD_MAX - sentT);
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
    out.push(el('div', { class: 'muted', text: `${tonnes(t)} packed · the base can get ${tonnes(room)} more` }));
    out.push(el('div', { class: 'mb-row' }, el('a', { class: 'btn small', href: worldUrl('moon') }, '🌙 See the Moon')));
    return out;
  }
  private setPack(id: ModuleId, n: number): void {
    const next = { ...this.pack };
    if (n > 0) next[id] = n;
    else delete next[id];
    this.pack = next;
    // (a ready-made rocket follows the load: the light lander, or the heavy one)
    if (this.from.startsWith('preset:')) this.usePreset();
    this.armed = false;
    this.render();
  }

  /** The rocket: which one, its stages, how it does, and Launch. */
  private rocket(): HTMLElement[] {
    const legs = MISSIONS[this.kind].legs;
    const r = flyDesign(this.design, this.payloadT(), legs);
    const out: HTMLElement[] = [el('h3', { text: 'Rocket' })];
    // ready-made and saved designs
    const pick = el('select', { 'aria-label': 'Rocket design' });
    const opt = (value: string, text: string): void => {
      pick.append(el('option', { value, text, ...(value === this.from ? { selected: '' } : {}) }));
    };
    for (const p of PRESETS) if (p.kind === this.kind) opt(`preset:${p.id}`, `${p.name} (ready-made, up to ${tonnes(p.payloadT)})`);
    this.state.rockets.forEach((d, i) => d && opt(`slot:${i}`, `${d.name || `Design ${i + 1}`} (yours)`));
    if (this.from === 'custom') opt('custom', 'Your changes');
    pick.onchange = () => {
      const v = pick.value;
      if (v.startsWith('preset:')) this.design = structuredClone(PRESETS.find((p) => `preset:${p.id}` === v)!.design);
      else if (v.startsWith('slot:')) this.design = structuredClone(this.state.rockets[Number(v.slice(5))]!);
      this.from = v;
      this.armed = false;
      this.render();
    };
    out.push(el('div', { class: 'mb-row' }, pick));
    out.push(
      stagesEditor(this.design, r, legs.includes('descent'), () => {
        this.from = 'custom';
        this.armed = false;
        this.render();
      }),
    );
    out.push(this.saving());
    // how it does
    out.push(missionBar(legs, r));
    const a = advice(r);
    out.push(el('p', { class: a.ok ? 'mb-ok' : 'mb-why', text: a.text }));
    out.push(
      el('div', {
        class: 'muted',
        text: `${Math.round(r.massT).toLocaleString('en-US')} t at liftoff · thrust ${r.stages[0]?.twr.toFixed(2) ?? '0'} times its weight · ${money(r.price)} with the launch fee`,
      }),
    );
    // launch
    const why = this.state.cantLaunchKind[this.kind] ?? (this.kind === 'lander' ? this.state.cantLaunch : null);
    const bad = checkDesign(this.design) ?? (this.kind === 'lander' ? checkManifest(this.pack, this.state.myMoonBase?.sent ?? []) : null);
    if (why) out.push(el('p', { class: 'mb-why', text: why }));
    const go = el(
      'button',
      { class: `btn ${this.armed ? 'danger' : 'primary'}`, type: 'button' },
      this.armed ? `🚀 Launch anyway — ${money(r.price)}` : `🚀 Launch — ${money(r.price)}`,
    );
    go.disabled = !!why || !!bad || (this.state.stats?.funds ?? 0) < r.price;
    go.title = why ?? bad ?? ((this.state.stats?.funds ?? 0) < r.price ? 'Not enough money' : `${MISSIONS[this.kind].where}`);
    go.onclick = () => {
      if (r.failsIn && !this.armed) {
        // (it will fail: say so, and ask again)
        this.armed = true;
        this.render();
        return;
      }
      if (this.actions.launch(this.kind, this.design, this.kind === 'lander' ? this.pack : undefined)) {
        if (this.kind === 'lander') this.pack = {};
        this.armed = false;
      }
    };
    if (this.armed) out.push(el('p', { class: 'mb-why', text: `This rocket will fail: ${a.text} It is paid for all the same, and its payload lost.` }));
    out.push(el('div', { class: 'mb-row' }, go));
    return out;
  }

  /** Keep the design in a slot, under a name. */
  private saving(): HTMLElement {
    const name = el('input', {
      type: 'text',
      maxlength: String(MAX_DESIGN_NAME),
      placeholder: 'Name',
      'aria-label': 'Design name',
      value: this.design.name ?? '',
    });
    const slot = el('select', { 'aria-label': 'Slot' });
    for (let i = 0; i < MAX_DESIGNS; i++) {
      const d = this.state.rockets[i];
      slot.append(el('option', { value: String(i), text: d ? `Over ${d.name || `design ${i + 1}`}` : `Slot ${i + 1} (empty)` }));
    }
    const firstEmpty = this.state.rockets.findIndex((d) => !d);
    slot.value = String(this.from.startsWith('slot:') ? this.from.slice(5) : firstEmpty >= 0 ? firstEmpty : 0);
    const save = el('button', { class: 'btn small', type: 'button' }, '💾 Save design');
    save.onclick = () => {
      const n = Number(slot.value);
      const d: RocketDesign = { ...structuredClone(this.design), name: name.value.trim().slice(0, MAX_DESIGN_NAME) || `Design ${n + 1}` };
      if (checkDesign(d)) return;
      this.design = d;
      this.from = `slot:${n}`;
      this.actions.saveRocket(n, d);
    };
    return el('div', { class: 'mb-row rk-save' }, name, slot, save);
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
