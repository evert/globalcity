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
  FC_KWH_PER_KG_H2,
  CHUNK,
  nextSunChange,
  tileToLonLat,
  RESOURCE_NAMES,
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
  type MoonLife,
  type MoonModuleInfo,
  type Resource,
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
    this.root = el('div', { id: 'launchPanel', class: 'panel card mb-panel hidden' }, close, el('h2', { text: '🚀 Launch to the Moon' }), this.body);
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

const kg = (n: number): string => (n >= 10_000 ? `${(n / 1000).toFixed(1)} t` : `${Math.round(n).toLocaleString('en-US')} kg`);
const kw = (n: number): string => `${Number.isInteger(n) ? n : n.toFixed(1)} kW`;
const STATE_TEXT: Record<MoonModuleInfo['state'], string> = {
  running: 'running',
  off: 'off',
  unstaffed: 'no crew to run it',
  shed: 'shut down: not enough power',
};

/** How the base is doing, in a line: the panel's headline and the top bar button's badge. */
export function baseVerdict(
  life: MoonLife | null,
  stranded: { resource: Resource; until: number } | null,
  now: number,
): { text: string; level: 'ok' | 'warn' | 'bad' | 'idle' } {
  if (stranded)
    return {
      text: `🚨 Out of ${RESOURCE_NAMES[stranded.resource].toLowerCase()}: crew stranded, ${fmtDuration(stranded.until - now)} left for a lander to reach them`,
      level: 'bad',
    };
  if (!life) return { text: 'Not landed yet', level: 'idle' };
  if (life.crew === 0) return { text: 'Standby: no crew. Send a crew to start it up.', level: 'idle' };
  const r = life.runsOut;
  if (!r) return { text: '✅ All well for the next lunar day, as it’s set up now', level: 'ok' };
  const left = r.at - now;
  const seats = life.landers * LANDER_SEATS;
  const after = seats >= life.crew ? 'the crew flies home' : `${life.crew - seats} crew have no seat home`;
  return { text: `⚠ ${RESOURCE_NAMES[r.resource]} runs out in ${fmtDuration(left)}: then ${after}`, level: left < 48 * 3_600_000 ? 'bad' : 'warn' };
}

/** The Moon's page: my base's panel (its life: stocks, power, crew, the modules' switches). */
export class BasePanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** crew to send home on the next lander */
  private homeCrew = 0;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
    private readonly goTo: (x: number, y: number) => void,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.body = el('div', { class: 'mb-body' });
    this.root = el('div', { id: 'basePanel', class: 'panel card mb-panel hidden' }, close, el('h2', { text: '🌙 Moon base' }), this.body);
    this.panels.register(this.root);
    state.on('moon', () => this.render());
  }

  private now(): number {
    return Date.now() + this.state.serverOffset;
  }

  toggle(): void {
    if (this.panels.toggle(this.root)) {
      this.actions.askMoonBase();
      this.render();
      // (the countdowns; the server sends the base again as its life goes on)
      this.timer ??= sessionInterval(() => {
        if (this.root.classList.contains('hidden')) {
          clearInterval(this.timer!);
          this.timer = null;
        } else this.render();
      }, 15_000);
    }
  }

  private render(): void {
    if (this.root.classList.contains('hidden')) return;
    const b = this.state.myMoonBase;
    const life = b?.life ?? null;
    if (!b || !life) {
      this.body.replaceChildren(el('p', { class: 'muted', text: b === undefined ? 'Asking mission control…' : 'Your base isn’t on the Moon yet.' }));
      return;
    }
    const now = this.now();
    const v = baseVerdict(life, b.stranded, now);
    const parts: HTMLElement[] = [el('p', { class: `mb-verdict ${v.level}`, text: v.text })];
    const sun = life.sunChange;
    parts.push(
      el('p', {
        class: 'muted',
        text: `${life.sunUp ? '☀ Lunar day' : '🌑 Lunar night'} · ${sun.sunUp ? 'sunrise' : 'sunset'} in ${fmtDuration(sun.at - now)}`,
      }),
    );
    if (b.lost > 0) parts.push(el('p', { class: 'muted', text: `🕯 In memory of the ${b.lost} crew lost here.` }));

    // crew and the ride home
    parts.push(el('h3', { text: 'Crew' }));
    const seats = life.landers * LANDER_SEATS;
    parts.push(
      el(
        'div',
        { class: 'mb-facts' },
        ...[
          ['Crew', `${life.crew} of ${life.room} the habitats house`],
          ['Landers', `${life.landers} parked: ${seats} seat${seats === 1 ? '' : 's'} home${seats < life.crew ? ` ⚠ ${life.crew - seats} short` : ''}`],
          ['Landing pads', `${life.padsFree} free of ${life.pads}`],
        ].flatMap(([k, val]) => [el('span', { class: 'muted', text: k }), el('span', { text: val })]),
      ),
    );
    if (life.landers > 0) {
      const most = Math.min(LANDER_SEATS, life.crew);
      this.homeCrew = Math.min(this.homeCrew, most);
      const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': 'One crew member less' }, '−');
      const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': 'One crew member more' }, '+');
      minus.disabled = this.homeCrew <= 0;
      plus.disabled = this.homeCrew >= most;
      minus.onclick = () => ((this.homeCrew -= 1), this.render());
      plus.onclick = () => ((this.homeCrew += 1), this.render());
      const go = el('button', { class: 'btn', type: 'button', title: 'A parked lander flies home and frees its pad: it can’t come back' }, '🚀 Send home');
      go.onclick = () => {
        if (this.actions.moonSendHome(this.homeCrew)) this.homeCrew = 0;
      };
      parts.push(
        el(
          'div',
          { class: 'mb-row mb-home' },
          go,
          el('span', { class: 'muted', text: 'with' }),
          minus,
          el('span', { class: 'mb-n', text: String(this.homeCrew) }),
          plus,
          el('span', { class: 'muted', text: 'crew' }),
        ),
      );
    }

    // the stocks
    parts.push(el('h3', { text: 'Supplies' }));
    const st = life.stocks,
      cap = life.caps;
    const bar = (name: string, have: number, max: number, text: string, warn: boolean): HTMLElement =>
      el(
        'div',
        { class: 'mb-stock' },
        el('span', { class: 'mb-name', text: name }),
        el(
          'div',
          { class: 'mb-bar' },
          el('div', { class: `mb-fill${warn ? ' warn' : ''}`, style: `width:${max > 0 ? Math.min(100, (have / max) * 100).toFixed(1) : 0}%` }),
        ),
        el('span', { class: 'muted', text }),
      );
    const out = life.runsOut?.resource;
    parts.push(
      bar('Water', st.water, cap.water, `${kg(st.water)} of ${kg(cap.water)}`, out === 'water'),
      bar('Oxygen', st.oxygen, cap.oxygen, `${kg(st.oxygen)} of ${kg(cap.oxygen)}`, out === 'oxygen'),
      bar('Food', st.food, cap.food, `${kg(st.food)} of ${kg(cap.food)}`, out === 'food'),
      bar(
        'Fuel cells',
        st.hydrogen,
        cap.hydrogen,
        `${Math.round(st.hydrogen * FC_KWH_PER_KG_H2).toLocaleString('en-US')} of ${Math.round(cap.hydrogen * FC_KWH_PER_KG_H2).toLocaleString('en-US')} kWh`,
        out === 'power',
      ),
    );

    // power
    const p = life.power;
    parts.push(el('h3', { text: 'Power' }));
    const flows: [string, string][] = [
      ['Used', kw(p.load)],
      ['Solar', life.sunUp ? kw(p.solar) : 'dark'],
    ];
    if (p.fuelCell > 0) flows.push(['From fuel cells', kw(p.fuelCell)]);
    if (p.split > 0) flows.push(['Into fuel cells', kw(p.split)]);
    if (p.waste > 0.05) flows.push(['Spare', kw(p.waste)]);
    parts.push(el('div', { class: 'mb-facts' }, ...flows.flatMap(([k, val]) => [el('span', { class: 'muted', text: k }), el('span', { text: val })])));

    // the modules
    parts.push(el('h3', { text: 'Modules' }));
    const mods = life.modules.filter((m) => m.id !== 'lander');
    if (mods.length === 0) parts.push(el('p', { class: 'muted', text: 'Nothing built yet: place what landed from the toolbar.' }));
    for (const m of mods) parts.push(this.moduleRow(m));
    parts.push(
      el('p', {
        class: 'muted small',
        text: 'Crew run the fuel cell plant first, then the control centre, ice mines, hydroponics and labs. When power falls short, the garage, dish, labs, ice mines, hydroponics and control centre shut down, in that order.',
      }),
    );
    this.body.replaceChildren(...parts);
  }

  private moduleRow(m: MoonModuleInfo): HTMLElement {
    const def = MODULES[m.id];
    const name = el('button', { class: 'btn ghost mb-name', type: 'button', title: `${def.name}: ${def.blurb}. Click to go there.` }, def.name);
    name.onclick = () => this.goTo(m.x, m.y);
    const life = this.state.myMoonBase?.life;
    const draw = def.kw ? `${def.kw} kW` : '';
    // (solar arrays and pads need no power or crew: what they do instead)
    const what =
      m.id === 'solar'
        ? life?.sunUp
          ? 'making 10 kW'
          : 'dark: lunar night'
        : def.kw || def.staff
          ? STATE_TEXT[m.state]
          : m.id === 'pad'
            ? 'holds one lander'
            : '';
    const switchable = def.kw > 0 && m.id !== 'habitat';
    const row = el(
      'div',
      { class: `mb-mod ${m.state}` },
      thumb(m.id),
      el('div', {}, name, el('div', { class: 'muted small', text: [what, draw, def.staff ? `${def.staff} crew` : ''].filter(Boolean).join(' · ') })),
    );
    if (switchable) {
      const on = el(
        'button',
        { class: `btn small${m.on ? ' primary' : ''}`, type: 'button', title: m.on ? 'Switch it off' : 'Switch it on' },
        m.on ? 'On' : 'Off',
      );
      on.onclick = () => this.actions.moonSwitch(m.x, m.y, { on: !m.on });
      const night = el('label', { class: 'mb-night', title: 'Keep it running through the lunar night (on the fuel cells)' });
      const box = el('input', { type: 'checkbox' });
      box.checked = m.night;
      box.disabled = !m.on;
      box.onchange = () => this.actions.moonSwitch(m.x, m.y, { night: box.checked });
      night.append(box, ' at night');
      row.append(el('div', { class: 'mb-switch' }, on, night));
    } else row.append(el('div', { class: 'muted small', text: m.id === 'habitat' || m.id === 'fuelcell' ? 'always on' : '' }));
    return row;
  }
}

/** The Moon's page, for an Earth mayor: a toolbar with what has landed, and the top bar's base buttons. */
export class MoonToolbar {
  readonly root: HTMLElement;
  readonly goBtn: HTMLButtonElement;
  readonly landBtn: HTMLButtonElement;
  /** opens the base's panel; its colour says how the base is doing */
  readonly baseBtn: HTMLButtonElement;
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
    this.baseBtn = el('button', { class: 'btn hidden', type: 'button', title: 'Your base: its crew, supplies and power (B)' }, '🌙 Base');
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
        if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
        if (e.key.toLowerCase() === 'g') this.goToBase();
        else if (e.key.toLowerCase() === 'b' && !this.baseBtn.classList.contains('hidden')) this.baseBtn.click();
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
    this.baseBtn.classList.toggle('hidden', !landed);
    const v = baseVerdict(b?.life ?? null, b?.stranded ?? null, Date.now() + this.state.serverOffset);
    this.baseBtn.className = `btn mb-base ${v.level}${landed ? '' : ' hidden'}`;
    this.baseBtn.title = `${v.text} (B)`;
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

  /** "Land here": while my first lander waits in lunar orbit, over a free plot; with the time of day there, since a
   *  base that lands in the dark, its tanks empty, has no power. */
  private refreshLand(): void {
    const { cx, cy } = this.renderer.centerChunk();
    const free = !this.state.claims.get(chunkKey(cx, cy));
    const show = this.state.moonLanderWaiting() && free && this.renderer.isTileMode();
    this.landBtn.classList.toggle('hidden', !show);
    if (!show || this.landAt === chunkKey(cx, cy)) return;
    this.landAt = chunkKey(cx, cy);
    const { lat, lon } = tileToLonLat((cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK);
    const now = Date.now() + this.state.serverOffset;
    const next = nextSunChange(lat, lon, now);
    const left = fmtDuration(next.at - now);
    this.landBtn.textContent = next.sunUp ? `🌙 Land here · 🌑 night: sunrise in ${left}` : `🌙 Land here · ☀ day: sunset in ${left}`;
    this.landBtn.classList.toggle('mb-dark', next.sunUp);
    this.landBtn.title = next.sunUp
      ? 'It’s night on this plot: your solar arrays would make nothing, and the fuel cells’ tanks start empty. Land in daylight, early in the lunar day, to fill them before sunset.'
      : `Daylight here for ${left}: a base needs most of a lunar day (about 14 days) to fill its fuel cells’ tanks for the night.`;
  }
  /** the plot "Land here" was last worked out for */
  private landAt = '';
}
