// Moon bases (lunar.ts) in the game's own UI. On the Earth's page: the spaceport's Launch panel (pack the cargo, send
// the lander). On the Moon's page: a toolbar like the Earth's with what has landed (the dock's My base flies there), and
// "Claim this plot" to pick the base's site before its first launch. The server (moonbases.ts) has the last word.
import {
  arrivesAt,
  awaitingSite,
  chunkKey,
  FLIGHT_MS,
  TRACKED_TRIP,
  LAUNCH_COST,
  MISSION_SPEED,
  MODULES,
  moduleMinWorkers,
  moduleKw,
  MODULE_IDS,
  FC_KWH_PER_KG_H2,
  CHUNK,
  nextSunChange,
  tileToLonLat,
  RESOURCE_NAMES,
  LANDER_SEATS,
  BARE_CRASH_ODDS,
  HABITAT_ROOM,
  CREW_WATER_KG_DAY,
  CREW_O2_KG_DAY,
  CREW_FOOD_KG_DAY,
  CREW_KIT_DAYS,
  SOLAR_KW,
  fmtHe3,
  type SupplyId,
  type MyMoonBase,
  type LifeStocks,
  SUPPLIES,
  CHARGE_KWH_PER_TONNE,
  CABLE,
  SUPPLY_IDS,
  PAYLOAD_PER_LAUNCH,
  PHASE_NAMES,
  MISSIONS,
  flightMsAt,
  marsKm,
  FIRST_LANDING_SCIENCE,
  MISSION_KINDS,
  missionLock,
  hasTech,
  DEPOSITS_MAX,
  RICH_BONUS,
  flightStage,
  type FlightInfo,
  type MissionKind,
  checkManifest,
  checkFirstLander,
  manifestTonnes,
  missionFlight,
  moduleTool,
  moduleOfKind,
  moduleKind,
  canisterKind,
  canisterOfKind,
  CANISTER_HOLDS,
  CUSTOM_BUILDINGS,
  TOOLS,
  type Manifest,
  type CargoId,
  type MoonLife,
  type MoonModuleInfo,
  type FuelCellMode,
  type TankHolds,
  TANK_HOLDS,
  type Resource,
  type ModuleId,
  type ToolId,
  ICE_LOCK,
  floating,
  FLOAT_MS,
  type SplashInfo,
} from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Actions } from './actions.ts';
import type { Renderer } from './renderer.ts';
import { addShortcuts } from './keys.ts';
import type { Panels } from './panels.ts';
import { PushBell } from './pushbell.ts';
import type { PushPlayer } from './push.ts';
import type { ToolIcons } from './icons.ts';
import { hasMoonToolIcon, paintMoonToolIcon } from './moontools.ts';
import { ON_MOON, worldLink } from './pageworld.ts';
import {
  canisterLine,
  canistersOf,
  canisterStatus,
  canisterVentLine,
  CANISTER_NAMES,
  fmtAmount,
  cantAddWorker,
  fuelCellNow,
  fuelCellRates,
  landerLine,
  moduleNow,
  moduleRows,
  moduleStatus,
  rateMark,
  findIcon,
  iceStatus,
  roverStatus,
  surveyLine,
  stockFill,
  storeCaps,
  TANK_NAMES,
  tankStatus,
  tankSwitchLine,
  workLine,
  workOutput,
  type ModuleRow,
} from './moonwork.ts';

/** "2 d 4 h", "3 h 12 min", "45 s" */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  if (d > 0) return h ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m ? `${h} h ${m} min` : `${h} h`;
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
/** a module's picture, small: its toolbar icon (a supply canister: its sprite) */
function thumb(id: ModuleId, kind = moduleKind(id)): HTMLElement {
  if (!hasMoonToolIcon(id)) return el('img', { class: 'mb-thumb', src: CUSTOM_BUILDINGS[kind]?.image ?? '', alt: '' });
  const c = el('canvas', { class: 'mb-thumb', 'aria-hidden': 'true' });
  paintMoonToolIcon(c, id);
  return c;
}

/** What each supply is for: how long a packed unit of it keeps a lander's full crew. */
const SUPPLY_USE: Record<SupplyId, { icon: string; perDay: number }> = {
  water: { icon: '💧', perDay: CREW_WATER_KG_DAY },
  oxygen: { icon: '🫧', perDay: CREW_O2_KG_DAY },
  food: { icon: '🥫', perDay: CREW_FOOD_KG_DAY },
  charge: { icon: '🔋', perDay: 0 }, // (for the fuel cells, not the crew)
};
/** Power cable packs this many tiles at a time. */
const CABLE_STEP = 10;

/** What the Missions dialog's Active tab needs of the page: following a flight in space, and the Earth's map. */
export interface FlightFinder {
  /** is there a space view to follow flights in (WebGL)? */
  canFollow(): boolean;
  /** is space closed to us (no observatory yet)? */
  locked(): boolean;
  /** follow flight `id` in the space view, as a double-click on it there does */
  follow(id: string): void;
  /** to tile (x, y) of the Earth's flat map (a capsule at sea) */
  toSea(x: number, y: number): void;
  /** the mayor whose missions these are (for the 🔔), and how to tell them something went wrong */
  mayor(): PushPlayer;
  toast(msg: string, kind: 'error'): void;
}
type LaunchTab = 'missions' | 'active';

/** The spaceport's Launch panel (the dock's Missions, on every world's page): the missions to launch, and a tab for my
 *  city's flights under way, each a click from following it in space. */
export class LaunchPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly foot: HTMLElement;
  private readonly tabBtns = new Map<LaunchTab, HTMLButtonElement>();
  private readonly activeCount: HTMLElement;
  /** the Active tab's cards: kept (their cards come and go each second), so a click on one lands as they do */
  private readonly activeList: HTMLElement;
  /** the Active tab's 🔔: push notifications of all my missions, those to come too */
  private readonly bell: PushBell;
  /** the tab showing: Missions, but Active after a launch (to watch it go) */
  private tab: LaunchTab = 'missions';
  /** what each Active card does when clicked, by its craft's id */
  private goes = new Map<string, () => void>();
  /** the card pressed (it may be drawn anew before the press ends) */
  private pressed: string | null = null;
  /** the cargo of the next lander */
  private pack: Manifest = {};
  private crew = 0;
  /** the mission picked (null: the next one to do) */
  private kind: MissionKind | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
    private readonly finder: FlightFinder,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.body = el('div', { class: 'mb-body' });
    this.foot = el('div', { class: 'mb-foot' });
    this.activeCount = el('span', { class: 'mb-tab-n hidden' });
    const tabs = el('div', { class: 'world-tabs mb-tabs', role: 'tablist' });
    for (const [t, label] of [
      ['missions', '🚀 Missions'],
      ['active', '🛰️ Active'],
    ] as const) {
      const b = el('button', { class: 'btn world-tab', type: 'button', role: 'tab' }, label, ...(t === 'active' ? [this.activeCount] : []));
      b.onclick = () => {
        if (this.tab === t) return;
        this.tab = t;
        this.body.scrollTop = 0;
        this.render();
      };
      this.tabBtns.set(t, b);
      tabs.append(b);
    }
    this.bell = new PushBell(
      'missions',
      'Mission notifications',
      () => this.finder.mayor(),
      (msg, kind) => this.finder.toast(msg, kind),
    );
    this.activeList = el('div', { class: 'mb-active' });
    this.activeList.addEventListener('pointerdown', (e) => (this.pressed = cardOf(e.target)?.dataset.follow ?? null));
    this.activeList.addEventListener('click', (e) => {
      const id = cardOf(e.target)?.dataset.follow ?? (e.target === this.activeList ? this.pressed : null);
      if (id) this.goTo(id);
    });
    this.activeList.addEventListener('keydown', (e) => {
      const id = e.key === 'Enter' || e.key === ' ' ? cardOf(e.target)?.dataset.follow : undefined;
      if (!id) return;
      e.preventDefault();
      this.goTo(id);
    });
    this.root = el('div', { id: 'launchPanel', class: 'panel card mb-panel hidden' }, close, el('h2', { text: '🚀 Spaceport' }), tabs, this.body, this.foot);
    this.panels.register(this.root);
    state.on('moon', () => this.render());
  }

  toggle(): void {
    if (this.panels.toggle(this.root)) {
      this.actions.askMoonBase();
      // (Active, once nothing is under way any more: back to the missions)
      if (this.tab === 'active' && !this.activeCards().length) this.tab = 'missions';
      this.render();
      if (this.tab === 'active') void this.bell.refresh();
      this.timer ??= setInterval(() => {
        if (this.root.classList.contains('hidden')) {
          clearInterval(this.timer!);
          this.timer = null;
        } else if (this.state.myMoonBase?.inFlight.length || this.state.myMoonBase?.homeward.length || this.myFlights().length || this.myCapsules().length)
          this.render();
      }, 1000);
    }
  }

  private now(): number {
    return Date.now() + this.state.serverOffset;
  }

  private render(): void {
    if (this.root.classList.contains('hidden')) return;
    const b = this.state.myMoonBase;
    const scroll = this.body.scrollTop;
    for (const [t, btn] of this.tabBtns) {
      btn.classList.toggle('selected', t === this.tab);
      btn.setAttribute('aria-selected', String(t === this.tab));
    }
    if (b === undefined) {
      this.body.replaceChildren(el('p', { class: 'muted', text: 'Asking mission control…' }));
      this.foot.replaceChildren();
      this.foot.classList.add('hidden');
      return;
    }
    const active = this.activeCards();
    this.activeCount.textContent = String(active.length);
    this.activeCount.classList.toggle('hidden', !active.length);
    this.foot.classList.remove('hidden');
    if (this.tab === 'active') {
      // (the card with the keyboard's focus keeps it as the cards are drawn anew)
      const focused = this.activeList.contains(document.activeElement) ? cardOf(document.activeElement)?.dataset.follow : undefined;
      this.activeList.replaceChildren(
        ...(active.length ? active : [el('p', { class: 'muted', text: 'Nothing under way. Launch a mission from the Missions tab.' })]),
      );
      if (focused) this.activeList.querySelector<HTMLElement>(`[data-follow="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
      if (this.activeList.parentElement !== this.body) this.body.replaceChildren(this.activeList);
      // (left in place while it shows: a press on the 🔔 lands, and it keeps the keyboard's focus)
      if (this.bell.root.parentElement !== this.foot) {
        this.foot.replaceChildren(this.bell.root);
        void this.bell.refresh();
      }
      this.body.scrollTop = scroll;
      return;
    }
    const k = this.picked();
    this.body.replaceChildren(
      this.missionList(k),
      ...(k !== 'lander' || !this.landerOpen()
        ? this.missionAbout(k)
        : [
            el('p', {
              class: 'mb-sub muted',
              text: `A lander carries ${tonnes(PAYLOAD_PER_LAUNCH)} of cargo and ${LANDER_SEATS} crew. It lands ${this.landsIn()}. ${this.landerScience()}`,
            }),
            ...this.site(),
            ...this.cargo(),
          ]),
    );
    this.foot.replaceChildren(...(k === 'lander' && this.landerOpen() ? this.footer() : this.missionFooter(k)));
    this.body.scrollTop = scroll;
  }

  /** The Active tab's cards: my flights under way and my satellites at work, my landers on their way to the Moon or
   *  home, and my capsules at sea. */
  private activeCards(): HTMLElement[] {
    const now = this.now(),
      b = this.state.myMoonBase;
    this.goes = new Map();
    return [
      ...this.myFlights()
        .filter((f) => flightStage(f, now) !== 'over')
        .map((f) => this.followable(this.flightCard(f), f.id, 'space')),
      ...(b ? [...b.inFlight, ...b.homeward].map((m) => this.followable(this.flight(m), m.id, 'space')) : []),
      ...this.myCapsules().map((s) => this.followable(this.capsule(s), s.id, 'sea', () => this.finder.toSea(s.x, s.y))),
    ];
  }
  /** My crews' capsules floating at sea (on the Earth's map), waiting for the ship. */
  private myCapsules(): SplashInfo[] {
    const id = this.state.me?.id,
      now = this.now();
    return id ? this.state.splashdowns.filter((s) => s.ownerId === id && floating(s, now)) : [];
  }
  /** An Active card that shows its craft when clicked: followed in space (or why it can't be: no observatory), or on
   *  the map (a capsule at sea). */
  private followable(card: HTMLElement, id: string, where: 'space' | 'sea', go?: () => void): HTMLElement {
    if (where === 'space' && !this.finder.canFollow()) return card;
    if (where === 'space' && this.finder.locked()) {
      card.append(el('div', { class: 'mb-follow-lock small', text: '🔭 Build an observatory to follow it in space' }));
      return card;
    }
    card.dataset.follow = id;
    card.classList.add('go');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    const what = where === 'sea' ? 'Show it on the map' : 'Follow it in space';
    card.title = what;
    card.append(el('div', { class: 'mb-follow small', text: `${what} ›` }));
    this.goes.set(id, go ?? (() => this.finder.follow(id)));
    return card;
  }
  /** Show the craft of an Active card: the dialog gets out of the way first (on a phone it covers the view). */
  private goTo(id: string): void {
    const go = this.goes.get(id);
    if (!go) return;
    this.panels.close(this.root, false);
    go();
  }
  /** One of my capsules at sea. */
  private capsule(s: SplashInfo): HTMLElement {
    const now = this.now();
    const pct = Math.max(0, Math.min(100, ((now - s.at) / FLOAT_MS) * 100));
    return el(
      'div',
      { class: 'mb-flight home' },
      el(
        'div',
        { class: 'mb-flight-head' },
        el('strong', { text: 'Capsule at sea' }),
        el('span', { class: 'muted', text: `picked up in ${fmtDuration(s.at + FLOAT_MS - now)}` }),
      ),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
      el('div', { class: 'muted small', text: 'Splashed down. A ship is on its way' }),
    );
  }

  /** My flights under way, and my satellites at work (my landers: my base's). */
  private myFlights(): FlightInfo[] {
    const id = this.state.me?.id;
    return id ? this.state.flights.filter((f) => f.ownerId === id && f.kind !== 'lander') : [];
  }
  /** My city can send landers to the Moon: the mission before them is done (and any research they wait for). */
  private landerOpen(): boolean {
    const needs = MISSIONS.lander.needs;
    return (!needs || this.done(needs)) && !this.state.space?.research?.lander;
  }
  /** What a lander's touchdown adds to the world's research: only my city's first adds any ('' once it's landed). */
  private landerScience(): string {
    return this.done('lander')
      ? ''
      : `Your city’s first landing adds ${(MISSIONS.lander.science + FIRST_LANDING_SCIENCE).toLocaleString('en-US')} science to the world’s research.`;
  }
  private done(k: MissionKind): boolean {
    return !!this.state.space?.done.includes(k);
  }
  /** The mission picked, or the next one to do: the first open one not done yet, else the landers. */
  private picked(): MissionKind {
    if (this.kind) return this.kind;
    const cant = this.state.space?.cant;
    return MISSION_KINDS.find((k) => k !== 'lander' && !this.done(k) && !MISSIONS[k].satellite && !(cant?.[k] ?? '').startsWith('First')) ?? 'lander';
  }

  /** What mission k's row says on its right: done, in orbit, under way, locked, or its price. */
  private status(k: MissionKind): { text: string; cls: string; why?: string } {
    const m = MISSIONS[k];
    const mine = this.myFlights().find((f) => f.kind === k);
    if (mine && flightStage(mine, this.now()) === 'there' && !m.crew) return { text: 'In orbit', cls: 'ok' };
    if (mine) return { text: 'Under way', cls: 'go' };
    if (k === 'lander') {
      const b = this.state.myMoonBase;
      if (b?.inFlight.length) return { text: 'Under way', cls: 'go' };
    } else if (this.done(k) && !m.satellite && !m.repeatable) return { text: '✓ Done', cls: 'ok' };
    const lock = missionLock(k, this.state.space ?? null);
    if (lock) return { text: lock.text, cls: 'locked', why: lock.why };
    return { text: money(m.price), cls: '' };
  }

  /** The missions, in the order they unlock. */
  private missionList(picked: MissionKind): HTMLElement {
    const list = el('div', { class: 'mb-missions', role: 'listbox', 'aria-label': 'Missions' });
    for (const k of MISSION_KINDS) {
      const m = MISSIONS[k];
      const st = this.status(k);
      const row = el(
        'button',
        {
          class: `mb-mission ${st.cls}${k === picked ? ' on' : ''}${m.needs && m.needs !== 'probe' ? ' later' : m.needs ? ' after' : ''}`,
          type: 'button',
          role: 'option',
          'aria-selected': String(k === picked),
        },
        el('span', { class: 'mb-emoji', text: m.emoji }),
        el('span', { class: 'mb-mname', text: m.name }),
        el('span', { class: 'mb-mstate', text: st.text }),
      );
      if (st.why) row.title = st.why;
      row.onclick = () => {
        this.kind = k;
        this.render();
      };
      list.append(row);
    }
    return list;
  }

  /** What mission k is: what it brings, where it goes, how long it takes, and the odds. */
  private missionAbout(k: MissionKind): HTMLElement[] {
    const m = MISSIONS[k];
    const fail = this.state.space?.failChance ?? 0;
    const facts = [m.where, `${fmtDuration(flightMsAt(k, this.now()) / MISSION_SPEED)} to get there`];
    if (k === 'mars') facts.splice(1, 0, `${Math.round(marsKm(this.now()) / 1e6)} million km away`);
    if (m.stayMs !== null && m.homeMs) facts.push(`back ${fmtDuration((m.flightMs + m.stayMs + m.homeMs) / MISSION_SPEED)} after liftoff`);
    // its science for the world's research: the first time it makes it (a lander's, its city's first landing only; a
    // repeatable one's, every flight)
    const sci = m.science.toLocaleString('en-US');
    const science =
      m.science <= 0 || (k === 'lander' && !this.landerScience())
        ? []
        : [
            el('p', {
              class: 'mb-science',
              text:
                k === 'lander'
                  ? `🔬 ${this.landerScience()}`
                  : m.repeatable
                    ? `🔬 +${sci} science for the world’s research, each flight`
                    : this.done(k)
                      ? `🔬 ${sci} science earned for the world’s research`
                      : `🔬 +${sci} science for the world’s research`,
            }),
          ];
    return [
      el('h3', { class: 'mb-mtitle', text: `${m.emoji} ${m.name}` }),
      el('p', { text: `${m.does}.` }),
      ...science,
      el('p', { class: 'muted small', text: facts.join(' · ') }),
      ...(k === 'lander'
        ? []
        : [
            el('p', {
              class: 'muted small',
              text: `About ${Math.round(fail * 100)}% of launches fail on the way up${m.crew ? ' (the crew gets away safely)' : ''}. Your crews get better with each launch that makes it.`,
            }),
          ]),
    ];
  }

  /** What stops mission k, and its Launch button. */
  private missionFooter(k: MissionKind): HTMLElement[] {
    const m = MISSIONS[k];
    const why = this.state.space ? this.state.space.cant[k] : 'Asking mission control…';
    const out: HTMLElement[] = [];
    const mine = this.myFlights().find((f) => f.kind === k);
    if (why && !(mine && m.satellite) && !(this.done(k) && !m.satellite && !m.repeatable)) out.push(el('p', { class: 'mb-why', text: `⚠ ${why}` }));
    const go = el('button', { class: 'btn primary mb-go', type: 'button' }, `🚀 Launch · ${money(m.price)}`);
    go.disabled = !!why;
    go.title = why ?? `${m.name}: ${fmtDuration(flightMsAt(k, this.now()) / MISSION_SPEED)} to get there`;
    // (launched: the panel gets out of the way, to watch it go)
    go.onclick = () => {
      if (k !== 'lander' && this.actions.launchMission(k)) {
        this.tab = 'active';
        this.panels.close(this.root);
      }
    };
    out.push(el('div', { class: 'mb-row' }, go));
    return out;
  }

  /** One of my flights under way. */
  private flightCard(f: FlightInfo): HTMLElement {
    const now = this.now();
    const m = MISSIONS[f.kind];
    const stage = flightStage(f, now);
    let from = f.launchAt,
      to = f.arriveAt,
      head: string,
      line: string;
    if (stage === 'up') {
      head = f.kind === 'mars' ? 'on the way to Mars' : 'climbing to orbit';
      line = f.kind === 'mars' ? `reaches Mars in ${fmtDuration(f.arriveAt - now)}` : `in orbit in ${fmtDuration(f.arriveAt - now)}`;
    } else if (stage === 'there' && m.satellite) {
      // (at work for good: a full bar)
      from = to = f.arriveAt;
      head = f.kind === 'mars' ? 'round Mars, at work' : 'in orbit, at work';
      line = `${f.kind === 'mars' ? 'at Mars' : 'up'} for ${fmtDuration(now - f.arriveAt)}`;
    } else if (stage === 'there') {
      from = f.arriveAt;
      to = f.leaveAt ?? f.arriveAt;
      head = f.kind === 'probe' ? 'in orbit, beeping' : 'in orbit';
      line = f.kind === 'probe' ? `burns up in ${fmtDuration(to - now)}` : `leaves for home in ${fmtDuration(to - now)}`;
    } else {
      from = f.leaveAt ?? f.arriveAt;
      to = f.endAt ?? from;
      head = 'coming home';
      line = `splashdown in ${fmtDuration(to - now)}`;
    }
    const pct = Math.max(0, Math.min(100, ((now - from) / Math.max(1, to - from)) * 100));
    return el(
      'div',
      { class: `mb-flight${stage === 'home' ? ' home' : ''}` },
      el('div', { class: 'mb-flight-head' }, el('strong', { text: `${m.emoji} ${m.name}` }), el('span', { class: 'muted', text: line })),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
      el('div', { class: 'muted small', text: `${head[0].toUpperCase()}${head.slice(1)}${m.crew ? ` · ${m.crew} crew aboard` : ''}` }),
    );
  }

  /** A lander on its way, there or home. */
  private flight(m: FlightInfo): HTMLElement {
    const now = this.now();
    const f = missionFlight(m, now);
    const pct = Math.max(0, Math.min(100, ((now - m.launchAt) / Math.max(1, m.arriveAt - m.launchAt)) * 100));
    const waiting = !m.home && awaitingSite(m, now);
    if (m.home)
      return el(
        'div',
        { class: 'mb-flight home' },
        el(
          'div',
          { class: 'mb-flight-head' },
          el('strong', { text: `${m.n ? `Lander ${m.n}` : 'Lander'} · ${PHASE_NAMES[f.phase]}` }),
          el('span', { class: 'muted', text: `splashdown in ${fmtDuration(m.arriveAt - now)}` }),
        ),
        el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
        el('div', {
          class: 'muted small',
          text: `${m.crew ? `${m.crew} crew aboard` : 'Empty'} · ${Math.round(f.km).toLocaleString('en-US')} km from the Earth · ${f.kmS.toFixed(2)} km/s`,
        }),
      );
    return el(
      'div',
      { class: 'mb-flight' },
      el(
        'div',
        { class: 'mb-flight-head' },
        el('strong', { text: `Lander ${m.n} · ${PHASE_NAMES[f.phase]}` }),
        el('span', {
          class: 'muted',
          text: waiting ? 'waiting' : m.cx === null ? `at the Moon in ${fmtDuration(arrivesAt(m) - now)}` : `lands in ${fmtDuration(m.arriveAt - now)}`,
        }),
      ),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
      el('div', {
        class: 'muted small',
        text: waiting
          ? 'Orbiting the Moon. Pick a free plot on the Moon’s page to land on'
          : `${Math.round(f.km).toLocaleString('en-US')} km from the Earth · ${f.kmS.toFixed(2)} km/s${m.crew ? ` · ${m.crew} crew aboard` : ''}`,
      }),
    );
  }

  /** Where the lander goes (with no pad and no lander at the base: beside it, bare), and, packing the first, that the
   *  ones after it each need a free pad (none at all: the launch is refused, moonbases.ts noPad). */
  private site(): HTMLElement[] {
    const b = this.state.myMoonBase;
    if (b && b.cx !== null && !b.life?.pads && !b.life?.landers && !b.inFlight.length)
      return [
        el('p', {
          class: 'mb-why',
          text: `⚠ No landing pad at your base. This lander will land beside it, and ${Math.round(BARE_CRASH_ODDS * 4)} in 4 of those landings crash.`,
        }),
      ];
    if (b && b.cx !== null)
      return [
        el('p', {
          class: 'mb-site muted',
          text: `Lands on a free pad at your base (plot ${b.cx},${b.cy}): ${b.life?.padsFree ?? 0} free · ${b.crew} crew there`,
        }),
      ];
    return [
      el('p', { class: 'mb-site muted', text: 'Your first lander orbits the Moon until you pick a plot on the Moon’s page.' }),
      ...(b || this.pack.pad ? [] : [el('p', { class: 'mb-site muted', text: 'Each lander after it needs a free landing pad: pack one.' })]),
    ];
  }

  /** My base has module `id` (one of those it gets just one of): placed, landed or on its way. */
  private has(id: ModuleId): boolean {
    return !!this.state.myMoonBase?.uniques.includes(id);
  }
  /** How long after liftoff a lander launched now touches down: shorter while my base's radio dish tracks it. */
  private landsIn(): string {
    const tracked = !!this.state.myMoonBase?.tracking;
    const t = fmtDuration((FLIGHT_MS * (tracked ? TRACKED_TRIP : 1)) / MISSION_SPEED);
    return tracked ? `${t} after liftoff (${Math.round((1 - TRACKED_TRIP) * 100)}% sooner: your base’s radio dish tracks it)` : `${t} after liftoff`;
  }

  /** a − n + control */
  private stepper(n: number, what: string, can: { less: boolean; more: boolean }, set: (n: number) => void, step = 1): HTMLElement {
    const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': `${what}: ${step} less` }, '−');
    const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': `${what}: ${step} more` }, '+');
    minus.disabled = !can.less;
    plus.disabled = !can.more;
    minus.onclick = () => set(Math.max(0, n - step));
    plus.onclick = () => set(n + step);
    return el('span', { class: 'mb-step' }, minus, el('span', { class: `mb-n${n ? ' on' : ''}`, text: String(n) }), plus);
  }

  /** One row: a picture, a name with what it is under it, its weight, and its stepper. */
  private row(pic: HTMLElement, name: string, about: string, weight: string, ctl: HTMLElement, cls = ''): HTMLElement {
    return el(
      'div',
      { class: `mb-pack${cls}` },
      pic,
      el('span', { class: 'mb-what' }, el('span', { class: 'mb-name', text: name }), el('span', { class: 'mb-about', text: about })),
      el('span', { class: 'mb-t', text: weight }),
      ctl,
    );
  }

  /** The crew, supplies and modules to pack. */
  private cargo(): HTMLElement[] {
    const left = PAYLOAD_PER_LAUNCH - manifestTonnes(this.pack);
    const fits = (t: number): boolean => t <= left + 1e-9;
    const out: HTMLElement[] = [];

    // (no ready-made loads: working out what a base needs is the game)
    const presets = el('div', { class: 'mb-presets' });
    if (this.crew || manifestTonnes(this.pack)) {
      const clear = el('button', { class: 'btn ghost', type: 'button' }, 'Clear');
      clear.onclick = () => ((this.pack = {}), (this.crew = 0), this.render());
      presets.append(clear);
    }

    // crew: seats, free of the payload
    const seats = el('span', { class: 'mb-seats' });
    for (let i = 0; i < LANDER_SEATS; i++) {
      const s = el('button', { class: `mb-seat${i < this.crew ? ' on' : ''}`, type: 'button', title: `${i + 1} crew`, 'aria-label': `${i + 1} crew` }, '🧑‍🚀');
      s.onclick = () => ((this.crew = this.crew === i + 1 ? i : i + 1), this.render());
      seats.append(s);
    }
    out.push(
      el('div', { class: 'mb-sect' }, el('h3', { text: 'Crew' }), el('span', { class: 'muted small', text: 'seats don’t count toward the payload' })),
      el(
        'div',
        { class: 'mb-crew' },
        seats,
        el('span', { class: 'muted', text: `${this.crew} of ${LANDER_SEATS}` }),
        this.stepper(this.crew, 'Crew', { less: this.crew > 0, more: this.crew < LANDER_SEATS }, (n) => ((this.crew = n), this.render())),
      ),
    );
    if (presets.childElementCount) out.splice(0, 0, presets);

    // supplies
    const crewFor = Math.max(1, this.crew || LANDER_SEATS);
    out.push(
      el(
        'div',
        { class: 'mb-sect' },
        el('h3', { text: 'Supplies' }),
        el('span', { class: 'muted small', text: `each crew member brings ${CREW_KIT_DAYS} days of supplies` }),
      ),
    );
    for (const id of SUPPLY_IDS) {
      const sup = SUPPLIES[id];
      const n = this.pack[id] ?? 0;
      const days = (sup.tonnes * 1000) / SUPPLY_USE[id].perDay / crewFor;
      out.push(
        this.row(
          el('span', { class: 'mb-icon', text: SUPPLY_USE[id].icon }),
          sup.name,
          id === 'charge'
            ? `${Math.round(CHARGE_KWH_PER_TONNE).toLocaleString('en-US')} kWh for the fuel cell plant`
            : `${crewFor} crew for ${Math.round(days)} days`,
          sup.tonnes < 1 ? `${Math.round(sup.tonnes * 1000)} kg` : tonnes(sup.tonnes),
          this.stepper(n, sup.name, { less: n > 0, more: fits(sup.tonnes) && n < (sup.max ?? 99) }, (k) => this.setPack(id, k)),
        ),
      );
    }

    // power cable
    const cable = this.pack.cable ?? 0;
    out.push(
      this.row(
        (() => {
          const c = el('canvas', { class: 'mb-thumb mb-pl' });
          paintMoonToolIcon(c, 'wire');
          return c;
        })(),
        CABLE.name,
        'Connects modules that don’t touch. Packed by the tile',
        `${Math.round(CABLE.tonnesPerTile * 1000)} kg`,
        this.stepper(
          cable,
          CABLE.name,
          { less: cable > 0, more: cable + CABLE_STEP <= CABLE.maxTiles && fits(CABLE.tonnesPerTile * CABLE_STEP) },
          (k) => this.setPack('cable', k),
          CABLE_STEP,
        ),
      ),
    );

    // modules
    out.push(el('div', { class: 'mb-sect' }, el('h3', { text: 'Modules' }), el('span', { class: 'muted small', text: 'you place them after landing' })));
    for (const id of MODULE_IDS) {
      const m = MODULES[id];
      // (one waiting on research is kept out of sight: the helium 3 mine)
      if (!m.packable || (m.tech && !hasTech(m.tech, this.state.science?.pool ?? 0))) continue;
      const n = this.pack[id] ?? 0;
      const about = [
        m.blurb,
        id === 'solar' ? `${SOLAR_KW} kW by day` : m.kw ? `${m.kw} kW${m.workers > 1 ? ' a worker' : ''}` : '',
        workersText(m.workers, moduleMinWorkers(id)),
      ]
        .filter(Boolean)
        .join(' · ');
      // (the ice mine waits for the base's rover to find ice: rover.ts)
      const iceLocked = id === 'icemine' && !this.state.myMoonBase?.ice;
      const ctl = iceLocked
        ? el('span', { class: 'mb-step muted mb-lock', text: '🔒', title: ICE_LOCK })
        : m.unique && this.has(id)
          ? el('span', { class: 'mb-step muted', text: 'already there' })
          : this.stepper(n, m.name, { less: n > 0, more: !(m.unique && n >= 1) && fits(m.tonnes) }, (k) => this.setPack(id, k));
      const r = this.row(
        thumb(id),
        m.name,
        iceLocked ? `🔒 ${ICE_LOCK}` : about,
        tonnes(m.tonnes),
        ctl,
        m.unique && this.has(id) ? ' sent' : iceLocked ? ' sent' : '',
      );
      r.title = iceLocked
        ? `${m.name}: ${ICE_LOCK}. A rover garage with power and a driver sends its rover out to look.`
        : `${m.name}: ${m.blurb}. ${m.w}×${m.h} tiles.`;
      out.push(r);
    }
    return out;
  }

  /** Why the crew can't come, if the client can tell (the server checks it all again). */
  private crewProblem(): string | null {
    const b = this.state.myMoonBase ?? null;
    if (!this.crew || b?.inFlight.length) return null;
    const habitats = (b?.life?.modules.filter((x) => x.id === 'habitat').length ?? 0) + (b?.stock.habitat ?? 0) + (this.pack.habitat ?? 0);
    const room = habitats * HABITAT_ROOM;
    if ((b?.crew ?? 0) + this.crew <= room) return null;
    return room === 0 ? 'The crew needs a habitat. Pack one' : `Your habitats have room for ${room}. Pack another for more crew`;
  }

  /** The payload, what stops the launch, and the Launch button. */
  private footer(): HTMLElement[] {
    const t = manifestTonnes(this.pack);
    const full = t >= PAYLOAD_PER_LAUNCH - 1e-9;
    const out: HTMLElement[] = [
      el(
        'div',
        { class: 'mb-load' },
        el('span', { text: 'Payload' }),
        el('span', { class: full ? 'warn' : '', text: `${tonnes(t)} / ${tonnes(PAYLOAD_PER_LAUNCH)}` }),
      ),
      el('div', { class: 'mb-bar big' }, el('div', { class: `mb-fill${full ? ' warn' : ''}`, style: `width:${((t / PAYLOAD_PER_LAUNCH) * 100).toFixed(1)}%` })),
    ];
    const why = this.state.cantLaunch;
    const bad =
      checkManifest(this.pack, this.crew, (id) => this.has(id)) ??
      (this.state.myMoonBase ? null : checkFirstLander(this.pack, this.crew)) ??
      this.crewProblem();
    if (why) out.push(el('p', { class: 'mb-why', text: `⚠ ${why}` }));
    else if (bad) out.push(el('p', { class: 'mb-hint muted', text: bad }));
    const go = el('button', { class: 'btn primary mb-go', type: 'button' }, `🚀 Launch · ${money(LAUNCH_COST)}`);
    go.disabled = !!why || !!bad;
    go.title = why ?? bad ?? `The lander touches down ${this.landsIn()}`;
    go.onclick = () => {
      if (this.actions.launch(this.pack, this.crew)) {
        this.pack = {};
        this.crew = 0;
        this.tab = 'active';
        this.panels.close(this.root);
      }
    };
    // (to the Moon's page, but from it)
    out.push(el('div', { class: 'mb-row' }, go, ...(ON_MOON ? [] : [worldLink(el('a', { class: 'btn', title: 'The Moon’s page' }, '🌙 Moon'), 'moon')])));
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

/** The Active card an event happened in. */
function cardOf(t: EventTarget | null): HTMLElement | null {
  return t instanceof Element ? t.closest<HTMLElement>('[data-follow]') : null;
}

/** The middle of my base: of its modules, or of its plot while it has none. */
export function baseCentre(b: MyMoonBase | null): { x: number; y: number } | null {
  if (!b || b.cx === null || b.cy === null) return null;
  const mods = b.life?.modules ?? [];
  if (!mods.length) return { x: (b.cx + 0.5) * CHUNK, y: (b.cy + 0.5) * CHUNK };
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const m of mods) {
    x0 = Math.min(x0, m.x);
    y0 = Math.min(y0, m.y);
    x1 = Math.max(x1, m.x + MODULES[m.id].w);
    y1 = Math.max(y1, m.y + MODULES[m.id].h);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

const kg = (n: number): string => (n >= 10_000 ? `${(n / 1000).toFixed(1)} t` : `${Math.round(n).toLocaleString('en-US')} kg`);
const kw = (n: number): string => `${Number.isInteger(n) ? n : n.toFixed(1)} kW`;

/** "2 modules without power" */
const unpowered = (n: number): string => `${n} module${n === 1 ? '' : 's'} without power`;

/** How the base is doing, in a line: the panel's headline and the top bar button's badge. */
export function baseVerdict(
  life: MoonLife | null,
  stranded: { resource: Resource; until: number } | null,
  now: number,
): { text: string; level: 'ok' | 'warn' | 'bad' | 'idle' } {
  if (stranded)
    return {
      text: `🚨 Out of ${RESOURCE_NAMES[stranded.resource].toLowerCase()}. Stranded crew need a lander within ${fmtDuration(stranded.until - now)}`,
      level: 'bad',
    };
  if (!life) return { text: 'Not landed yet', level: 'idle' };
  if (life.crew === 0) return { text: 'On standby, no crew', level: 'idle' };
  const r = life.runsOut;
  if (!r) {
    // (no crisis, but crew living in a lander can't work: now, or when the habitats run short of power)
    const lander = landerLine(life);
    if (lander) return { text: `⚠ ${lander.text}`, level: 'warn' };
    if (life.toLander !== null && life.toLander !== undefined)
      return { text: `⚠ In ${fmtDuration(life.toLander - now)} the habitats run short of power, and the crew moves into the lander`, level: 'warn' };
    return { text: '✅ Nothing runs out in the next lunar day', level: 'ok' };
  }
  const left = r.at - now;
  const seats = life.landers * LANDER_SEATS;
  // (only the bad news: crew that won't have a seat home)
  const after = seats >= life.crew ? '' : `, and ${life.crew - seats} crew won’t have a seat home`;
  // (power running out with a fuel cell plant at the base: it's the fuel cells' store running dry)
  const what = r.resource === 'power' && life.modules.some((m) => m.id === 'fuelcell') ? 'Fuel cells run' : `${RESOURCE_NAMES[r.resource]} runs`;
  return { text: `⚠ ${what} out in ${fmtDuration(left)}${after}`, level: left < 48 * 3_600_000 ? 'bad' : 'warn' };
}

/** The Moon's page: my base's panel (its life: stocks, power, crew, the modules' switches). */
export class BasePanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
    /** fly to a module and open its dialog */
    private readonly openModule: (m: MoonModuleInfo) => void,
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
      this.timer ??= setInterval(() => {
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
    // the search for ice (rover.ts) and the rover: the find, and the rover while a garage stands
    const rv = roverStatus(b, life, now);
    if (b.ice && !rv.text.startsWith('Ice found')) {
      const ice = iceStatus(b);
      parts.push(el('p', { class: 'mb-rover ok', text: `${ice.icon} ${ice.text}` }));
    }
    parts.push(el('p', { class: `mb-rover ${rv.level}`, text: `${rv.icon} ${rv.text}` }));
    const finds = surveyLine(b.survey);
    if (finds) parts.push(el('p', { class: 'mb-rover ok', text: `🪨 Rover finds: ${finds}` }));
    // (as the Earth's top bar says of buildings with no power: they don't work until a power line reaches them)
    const dark = life.modules.filter((m) => m.state === 'dark');
    if (dark.length) {
      const go = el('button', { class: 'btn small', type: 'button', title: 'Go to the first of them and open it' }, 'Go there ›');
      go.onclick = () => this.openModule(dark[0]);
      parts.push(
        el(
          'div',
          { class: 'mb-dark' },
          el('p', {
            class: 'mb-why',
            text: `⚡ ${unpowered(dark.length)}. ${dark.length === 1 ? 'It doesn’t' : 'They don’t'} work until a power line links ${dark.length === 1 ? 'it' : 'them'} to a solar array or fuel cell plant.`,
          }),
          go,
        ),
      );
    }

    // (crew the habitats with power can't house: they live in the lander, and can't work)
    const lander = landerLine(life);
    if (lander) {
      const hab = life.modules.find((m) => m.id === 'habitat' && m.state !== 'running');
      const go = el('button', { class: 'btn small', type: 'button', title: 'Go to the habitat and open it' }, 'Go there ›');
      if (hab) go.onclick = () => this.openModule(hab);
      // (the headline says it when nothing worse is coming: then just what to do)
      const text = v.text.includes(lander.text) ? lander.fix : `${lander.text}. ${lander.fix}`;
      parts.push(el('div', { class: 'mb-dark' }, el('p', { class: 'mb-why', text: `🚀 ${text}.` }), ...(hab ? [go] : [])));
    }

    // the modules (their supplies and power: the corner box; all of a module's controls: its dialog)
    parts.push(sect('Modules', 'click one to manage it'));
    const mods = life.modules.filter((m) => m.id !== 'lander' && m.id !== 'canister');
    if (mods.length === 0) parts.push(el('p', { class: 'muted', text: 'Nothing built yet. Place modules from the toolbar.' }));
    // (the solar arrays in one row: moonwork.ts moduleRows)
    parts.push(el('div', { class: 'mb-mods' }, ...moduleRows(mods).map((r) => this.moduleRow(r, life)), ...this.canisterRows(life)));
    parts.push(
      el('p', {
        class: 'muted small',
        text: 'When power runs short, modules shut down in this order: helium 3 mines, garage, dish, labs, ice mines, hydroponics, and the habitats last. A habitat without power houses no one: its crew moves into the lander, and can’t work.',
      }),
    );
    this.body.replaceChildren(...parts);
  }

  /** The supply canisters, a row for each stock they hold: how many, what's in them (a click opens the first). */
  private canisterRows(life: MoonLife): HTMLElement[] {
    const c = canistersOf(life.modules);
    const store = storeCaps(life);
    return CANISTER_HOLDS.filter((k) => c[k].n > 0).map((k) => {
      const first = life.modules.find((m) => m.id === 'canister' && m.contents === k)!;
      const inCans = Math.max(0, Math.min(c[k].kg, life.stocks[k] - store[k]));
      const name = el(
        'button',
        { class: 'mb-open', type: 'button', title: `${MODULES.canister.name}s: ${MODULES.canister.blurb}. Click for the first one’s dialog` },
        thumb('canister', canisterKind(k)),
        el(
          'span',
          { class: 'mb-what' },
          el('span', { class: 'mb-name', text: `${c[k].n} supply canister${c[k].n === 1 ? '' : 's'} of ${k}` }),
          el('span', { class: 'mb-state ok', text: `${CANISTER_NAMES[k].icon} ${kg(inCans)} in them: used first, then they go` }),
        ),
      );
      name.onclick = () => this.openModule(first);
      return el('div', { class: 'mb-mod running' }, name);
    });
  }

  /** A module: its picture, name and state (a click opens its dialog), its workers, and its on and night switches. The
   *  solar arrays: all in one row, "Solar array × 10", with what they make together and any trouble (a click opens the
   *  first with trouble, else the first). */
  private moduleRow(r: ModuleRow, life: MoonLife): HTMLElement {
    const m = r.open,
      n = r.members.length;
    const def = MODULES[m.id];
    // (solar arrays and pads need no power or crew: what they do instead)
    const sun =
      m.id === 'solar'
        ? life.sunUp
          ? { icon: '☀', text: `Making ${kw(SOLAR_KW * r.working)}`, level: 'ok' }
          : { icon: '🌑', text: 'Dark: lunar night', level: 'idle' }
        : null;
    const st = sun
      ? r.trouble
        ? { ...sun, text: `⚠ ${r.trouble} · ${sun.text}`, level: 'bad' }
        : sun
      : m.id === 'pad'
        ? { icon: '', text: m.lander === 'parked' ? 'Lander parked' : m.lander === 'coming' ? 'Lander coming in' : 'Free', level: 'idle' }
        : m.id === 'tank'
          ? (({ icon, text, level }) => ({ icon: '', text: `${icon} ${text}`, level }))(tankStatus(m.holds ?? 'water', life))
          : m.id === 'control'
            ? { icon: '', text: 'Not in use yet', level: 'idle' }
            : def.kw || def.workers
              ? moduleStatus(m, life)
              : { icon: '', text: '', level: 'idle' };
    const draw = def.kw && m.state === 'running' ? kw(moduleKw(m.id, Math.max(1, m.workers))) : '';
    // (what its workers make, for those that make something)
    const made = m.state === 'running' && m.workers && def.workers > 1 ? workOutput(m.id, m.workers, life.modules, m.rich).total : '';
    const name = el(
      'button',
      {
        class: 'mb-open',
        type: 'button',
        title: `${def.name}: ${def.blurb}. Click for ${n === 1 ? 'its dialog' : r.trouble ? 'the dialog of the first in trouble' : 'the first one’s dialog'}`,
      },
      thumb(m.id),
      el(
        'span',
        { class: 'mb-what' },
        el('span', { class: 'mb-name' }, def.name, ...(n > 1 ? [el('span', { class: 'mb-count', text: ` × ${n}` })] : [])),
        el('span', { class: `mb-state ${st.level}`, text: [st.text, draw].filter(Boolean).join(' · ') }),
        ...(made ? [el('span', { class: 'mb-state mb-out', text: made })] : []),
      ),
    );
    name.onclick = () => this.openModule(m);
    const row = el('div', { class: `mb-mod ${m.state}` }, name);
    const ctl = el('div', { class: 'mb-switch' });
    if (def.workers) {
      const w = el('span', { class: `mb-work${m.workers ? '' : ' none'}`, title: `${m.workers} of ${def.workers} at work` }, `👷 ${m.workers}/${def.workers}`);
      ctl.append(w);
    }
    if (def.kw > 0 && m.id !== 'habitat') {
      const on = el(
        'button',
        { class: `btn small${m.on ? ' primary' : ''}`, type: 'button', 'aria-pressed': String(m.on), title: m.on ? 'Switch it off' : 'Switch it on' },
        m.on ? 'On' : 'Off',
      );
      on.onclick = () => this.actions.moonSwitch(m.x, m.y, { on: !m.on });
      const night = el(
        'button',
        {
          class: `btn small mb-nightbtn${m.night ? ' active' : ''}`,
          type: 'button',
          'aria-pressed': String(m.night),
          'aria-label': 'Runs at night',
          title: m.night ? 'Runs at night: click to switch it off at night' : 'Off at night: click to keep it running at night',
        },
        '🌙',
      );
      night.disabled = !m.on;
      night.onclick = () => this.actions.moonSwitch(m.x, m.y, { night: !m.night });
      ctl.append(on, night);
    }
    row.append(ctl);
    return row;
  }
}

const SUPPLY_ICON: Record<keyof LifeStocks, string> = { water: '💧', oxygen: '🫧', food: '🥫', hydrogen: '🔋', he3: '⚛' };

/** The Moon's page, for a base's mayor: the base at a glance, always showing. Crew, landers, pads and the sun in the
 *  top bar; the supplies, power and how it's going in a box in the corner (a click there opens the Base panel). */
export class MoonHud {
  readonly stats: HTMLElement[];
  readonly box: HTMLElement;
  private readonly crew = stat('🧑‍🚀', 'Crew, of the room in the habitats');
  private readonly landers = stat('🚀', 'Landers parked (seats home)');
  private readonly pads = stat('🛬', 'Landing pads free, of those built');
  private readonly sun = stat('☀', 'The lunar day');

  constructor(
    private readonly state: AppState,
    open: () => void,
  ) {
    this.stats = [this.crew.root, this.landers.root, this.pads.root, this.sun.root];
    this.box = el('div', { id: 'moonHud', class: 'panel mb-hud hidden', role: 'button', tabindex: '0', title: 'Your base: open its panel (H)' });
    this.box.onclick = open;
    state.on('moon', () => this.render());
    state.on('world', () => this.render());
    setInterval(() => this.render(), 15_000); // (the countdowns)
    this.render();
  }

  render(): void {
    const b = this.state.here.world === 'moon' ? this.state.myMoonBase : null;
    const life = b?.life ?? null;
    for (const s of this.stats) s.classList.toggle('hidden', !life);
    this.box.classList.toggle('hidden', !life);
    if (!b || !life) return;
    const now = Date.now() + this.state.serverOffset;
    const seats = life.landers * LANDER_SEATS;
    const homeward = b.homeward.reduce((n, h) => n + h.crew, 0);
    const dark = life.modules.filter((m) => m.state === 'dark').length;
    const lander = landerLine(life);
    this.crew.set(
      `${life.crew}/${life.room}${life.inLander ? ` · ${life.inLander} in lander` : life.idle ? ` · ${life.idle} idle` : ''}`,
      `${life.crew} crew, room for ${life.room} in the habitats with power${lander ? `. ${lander.text}. ${lander.fix}` : ''}${life.idle ? `. ${life.idle} have no work, click a module to assign them` : ''}${homeward ? `. ${homeward} on the way home` : ''}`,
      life.inLander ? 'bad' : life.crew === 0 || life.idle > 0 ? 'warn' : '',
    );
    this.landers.set(
      String(life.landers),
      `${life.landers} lander${life.landers === 1 ? '' : 's'} parked, ${seats} seat${seats === 1 ? '' : 's'} home${seats < life.crew ? ` (${life.crew - seats} short)` : ''}. Click a lander to fly it home.`,
      seats < life.crew ? 'bad' : '',
    );
    this.pads.set(
      `${life.padsFree}/${life.pads}`,
      life.padsFree
        ? `${life.padsFree} free landing pad${life.padsFree === 1 ? '' : 's'} of ${life.pads}`
        : life.pads
          ? 'No free landing pad: no lander can fly here till one is free. Place another pad, or fly a lander home'
          : life.landers || b.inFlight.length
            ? 'No landing pad: no other lander can fly here till you place one'
            : `No landing pad. The next lander will land beside the base, and 1 in ${Math.round(1 / BARE_CRASH_ODDS)} of those crash`,
      life.padsFree ? '' : 'warn',
    );
    const left = fmtDuration(life.sunChange.at - now);
    this.sun.ico.textContent = life.sunUp ? '☀' : '🌑';
    this.sun.set(left, life.sunUp ? `Lunar day, sunset in ${left}` : `Lunar night, sunrise in ${left}`, '');

    const v = baseVerdict(life, b.stranded, now);
    const st = life.stocks,
      cap = life.caps,
      out = life.runsOut?.resource;
    const row = (k: keyof LifeStocks, name: string, text: string, warn: boolean): HTMLElement =>
      el(
        'div',
        { class: 'mb-hud-row', title: withRate(life, k, name) },
        el('span', { class: 'mb-hud-ico', text: SUPPLY_ICON[k] }),
        el(
          'div',
          { class: 'mb-bar' },
          el('div', { class: `mb-fill${warn ? ' warn' : ''}`, style: `width:${cap[k] > 0 ? Math.min(100, (st[k] / cap[k]) * 100).toFixed(1) : 0}%` }),
        ),
        el('span', { class: 'mb-hud-val', text }),
        rateEl(life, k),
      );
    const low = (k: keyof typeof cap): boolean => cap[k] > 0 && st[k] < cap[k] * 0.15;
    const p = life.power;
    const made = life.sunUp ? `☀ ${kw(p.solar)} made` : p.fuelCell > 0 ? `🔋 ${kw(p.fuelCell)} from fuel cells` : '🌑 no sun';
    this.box.replaceChildren(
      el('div', { class: `mb-hud-verdict ${v.level}`, text: v.text }),
      row('water', `Water: ${kg(st.water)} of ${kg(cap.water)}`, kg(st.water), out === 'water' || low('water')),
      row('oxygen', `Oxygen: ${kg(st.oxygen)} of ${kg(cap.oxygen)}`, kg(st.oxygen), out === 'oxygen' || low('oxygen')),
      row('food', `Food: ${kg(st.food)} of ${kg(cap.food)}`, kg(st.food), out === 'food' || low('food')),
      row('hydrogen', `Fuel cells: ${kwh(st.hydrogen)} of ${kwh(cap.hydrogen)}`, kwh(st.hydrogen), out === 'power' || (!life.sunUp && low('hydrogen'))),
      // (once the base mines it)
      ...(cap.he3 > 0 || st.he3 > 0
        ? [row('he3', `Helium 3: ${fmtHe3(st.he3)} of ${fmtHe3(cap.he3)}. The next lander home takes it all`, fmtHe3(st.he3), false)]
        : []),
      el('div', { class: 'mb-hud-power', text: `⚡ ${kw(p.load)} used · ${made}` }),
      // (the search for ice, till it's found)
      ...(b.ice
        ? []
        : (() => {
            const rv = roverStatus(b, life, now);
            return [el('div', { class: `mb-hud-rover ${rv.level}`, title: rv.text, text: `${rv.icon} ${rv.short}` })];
          })()),
      // (the verdict says it when nothing worse is coming: then just what to do)
      ...(lander ? [el('div', { class: 'mb-hud-lander', text: `🚀 ${v.text.includes(lander.text) ? lander.fix : `${lander.text}. ${lander.fix}`}` })] : []),
      ...(life.idle ? [el('div', { class: 'mb-hud-idle', text: `👷 ${life.idle} crew idle` })] : []),
      ...(dark ? [el('div', { class: 'mb-hud-idle', text: `⚡ ${unpowered(dark)}` })] : []),
      ...b.homeward.map((h) =>
        el('div', {
          class: 'mb-hud-home',
          title: `${PHASE_NAMES[missionFlight(h, now).phase]}: splashdown at sea in ${fmtDuration(h.arriveAt - now)}`,
          text: `🌊 ${h.crew ? `${h.crew} crew` : h.he3 ? 'Lander' : 'Empty lander'}${h.he3 ? ` with ${fmtHe3(h.he3)} of helium 3` : ''} home in ${fmtDuration(h.arriveAt - now)}`,
        }),
      ),
    );
  }
}

/** A top bar figure: an icon and a value, with a tooltip. */
function stat(ico: string, title: string): { root: HTMLElement; ico: HTMLElement; set: (v: string, title: string, cls: string) => void } {
  const i = el('span', { class: 'ico', text: ico });
  const val = el('span', { class: 'val' });
  const root = el('div', { class: 'stat mb-stat hidden', title }, i, val);
  return {
    root,
    ico: i,
    set: (v, t, cls) => {
      val.textContent = v;
      root.title = t;
      root.className = `stat mb-stat${cls ? ` ${cls}` : ''}`;
    },
  };
}
const kwh = (h2: number): string => `${Math.round(h2 * FC_KWH_PER_KG_H2).toLocaleString('en-US')} kWh`;

/** A stock's small green + or red − (rising or falling), its rate in the tooltip; an empty slot when it's steady. */
function rateEl(life: MoonLife, k: keyof LifeStocks): HTMLElement {
  const r = rateMark(k, life.rates?.[k]);
  if (!r) return el('span', { class: 'mb-rate' });
  return el('span', { class: `mb-rate ${r.up ? 'up' : 'down'}`, title: r.text, 'aria-label': r.text }, r.up ? '+' : '−');
}
/** "Water: 1,019 kg of 2,000 kg", and its rate if it's changing */
const withRate = (life: MoonLife, k: keyof LifeStocks, text: string): string => {
  const r = rateMark(k, life.rates?.[k]);
  return r ? `${text}, ${r.text}` : text;
};

/** A Moon module's dialog, opened by clicking it with the query tool (as a university opens the Research panel on the
 *  Earth): what it is and what it's doing; on my own base its workers, power switches, stores and a lander's flight
 *  home, kept up to date while it shows. */
export class ModulePanel {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly pic: HTMLImageElement;
  private readonly sub: HTMLElement;
  private readonly body: HTMLElement;
  /** the module shown: its kind, top-left tile, and whose base it's on (someone else's) */
  private at: { id: ModuleId; kind: string; x: number; y: number; whose: string } | null = null;
  /** crew picked for a parked lander's flight home */
  private homeCrew = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** a fuel cell plant's mode picker's place in its dialog (empty: the plant follows the day and night) */
  readonly modeSlot = el('div', { class: 'mb-mode' });

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
    /** a refusal, as the server's are shown (ui.ts toast) */
    private readonly toast: (msg: string, kind: 'error') => void,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.pic = el('img', { class: 'mb-thumb big', alt: '' });
    this.title = el('span');
    this.sub = el('p', { class: 'mb-sub muted' });
    this.body = el('div', { class: 'mb-body' });
    this.root = el(
      'div',
      { id: 'modulePanel', class: 'panel card mb-panel hidden' },
      close,
      el('h2', { class: 'mb-head' }, this.pic, this.title),
      this.sub,
      this.body,
    );
    this.panels.register(this.root, { onClose: () => (this.at = null) });
    state.on('moon', () => this.render());
  }

  /** Open the dialog of the module of custom-building `kind` at (x, y) (its top-left tile); false if it's no module.
   *  `whose`: the plot's base, said for a module of someone else's. */
  open(kind: string, x: number, y: number, whose = ''): boolean {
    const id = moduleOfKind(kind);
    if (!id) return false;
    if (this.at?.x !== x || this.at.y !== y) this.homeCrew = 0;
    this.at = { id, kind, x, y, whose };
    this.panels.open(this.root);
    this.render();
    // (the countdowns; the server sends the base again as its life goes on)
    this.timer ??= setInterval(() => {
      if (this.root.classList.contains('hidden')) {
        clearInterval(this.timer!);
        this.timer = null;
      } else this.render();
    }, 15_000);
    return true;
  }

  private render(): void {
    const at = this.at;
    if (!at || this.root.classList.contains('hidden')) return;
    const def = MODULES[at.id];
    this.pic.src = CUSTOM_BUILDINGS[at.kind]?.image ?? '';
    // (a supply canister: by what it holds)
    const holds = canisterOfKind(at.kind);
    this.title.textContent = holds ? `${def.name}: ${CANISTER_NAMES[holds].name}` : def.name;
    this.sub.textContent = def.blurb;
    const life = this.state.myMoonBase?.life;
    const m = life?.modules.find((q) => q.x === at.x && q.y === at.y && q.id === at.id);
    if (!life || !m) {
      this.body.replaceChildren(...this.notMine(at.id, at.whose));
      return;
    }
    if (m.id === 'fuelcell') this.fillMode(m);
    this.body.replaceChildren(
      ...this.status(m, life),
      // (a fuel cell plant's mode, Auto / Make hydrogen / Make power, under its state)
      ...(m.id === 'fuelcell' ? [this.modeSlot] : []),
      ...this.tank(m, life),
      ...this.canister(m, life),
      ...this.workers(m, life),
      ...this.power(m, life),
      ...this.stores(m, life),
      ...this.rover(m, life),
      ...this.flyHome(m, life),
    );
  }

  /** A garage's rover in a few words, for its status line (none: not a garage, or its rover is another's). */
  private roverShort(m: MoonModuleInfo, life: MoonLife): string | undefined {
    const b = this.state.myMoonBase;
    if (m.id !== 'garage' || !b || (b.rover && (b.rover.x !== m.x || b.rover.y !== m.y))) return undefined;
    return roverStatus(b, life, Date.now() + this.state.serverOffset).short;
  }

  /** A rover garage's rover (rover.ts): out looking for ice or surveying, parked and why, and the ice it found. */
  private rover(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const b = this.state.myMoonBase;
    if (m.id !== 'garage' || !b) return [];
    const now = Date.now() + this.state.serverOffset;
    const r = b.rover;
    // (a base's one rover drives from its first garage with a driver; the others keep theirs parked)
    if (r && (r.x !== m.x || r.y !== m.y)) return [sect('Rover'), el('p', { class: 'mb-line', text: '🅿 Parked: the base’s rover drives from another garage' })];
    const st = roverStatus(b, life, now);
    const out: HTMLElement[] = [
      sect('Rover', b.ice ? 'surveying' : 'looking for ice'),
      el('p', { class: `mb-verdict ${st.level}`, text: `${st.icon} ${st.text}` }),
    ];
    if (b.ice) {
      // what it found since: the totals and its last finds
      const sv = b.survey;
      out.push(el('p', { class: 'mb-line', text: `🪨 ${surveyLine(sv) || 'Nothing found yet since the ice'}` }));
      if (sv?.log.length)
        out.push(
          el(
            'ul',
            { class: 'mb-finds' },
            ...sv.log.map((f) =>
              el('li', {
                text: `${findIcon(f.kind)} ${f.what[0].toUpperCase()}${f.what.slice(1)}${f.science ? `: +${Math.round(f.science).toLocaleString('en-US')} science` : ''}`,
                title: `${fmtDuration(Math.max(0, now - f.at))} ago`,
              }),
            ),
          ),
        );
      const ice = iceStatus(b);
      out.push(el('p', { class: 'mb-line', text: `${ice.icon} ${ice.text}` }));
      if (b.ice.x !== undefined && b.ice.y !== undefined) {
        const go = el('button', { class: 'btn small', type: 'button', title: 'Fly to where it found ice' }, 'Go there ›');
        const { x, y } = b.ice as { x: number; y: number };
        go.onclick = () => this.actions.flyToTile(x + 0.5, y + 0.5, 3);
        const mined = life.modules.some((q) => q.id === 'icemine') || (b.stock.icemine ?? 0) > 0;
        const flag = `🚩 Its flag marks the spot.${mined ? '' : ' Pack an ice mine on your next launch.'}`;
        out.push(el('div', { class: 'mb-dark' }, el('p', { class: 'mb-line', text: flag }), go));
      }
      out.push(
        el('p', {
          class: 'muted small',
          text: `With a driver and power it goes on surveying the plot by day (or at night, switched to run then), a trip of two hours at a time, and finds something about every two hours: rock samples for the world’s research, now and then a rich patch (at most ${DEPOSITS_MAX}) where a mine digs ${Math.round(RICH_BONUS * 100)}% more${MODULES.he3mine.tech && !hasTech(MODULES.he3mine.tech, this.state.science?.pool ?? 0) ? '. Helium 3-rich patches it can tell once Helium 3 mining is researched' : ''}.`,
        }),
      );
    } else
      out.push(
        el('p', {
          class: 'muted small',
          text: 'With a driver and power it drives out over the plot by day (switch it to run at night to keep going on the fuel cells). Every stretch it may find ice, and the more it has seen the likelier: most rovers find it within two or three hours.',
        }),
      );
    return out;
  }

  /** A fuel cell plant's mode picker (Auto follows the day and night, or one way only). */
  private fillMode(m: MoonModuleInfo): void {
    const mode = m.mode ?? 'auto';
    const btn = (v: FuelCellMode, label: string, title: string): HTMLElement => {
      const b = el('button', { class: `btn mb-toggle${v === mode ? ' primary' : ''}`, type: 'button', 'aria-pressed': String(v === mode), title }, label);
      b.onclick = () => v !== mode && this.actions.moonSwitch(m.x, m.y, { mode: v });
      return b;
    };
    this.modeSlot.replaceChildren(
      el(
        'div',
        { class: 'mb-switches mb-modes', role: 'group', 'aria-label': 'Mode' },
        btn('auto', '◐ Auto', 'Stores spare sun as hydrogen, and makes power when the base runs short: by day and by night'),
        btn('hydrogen', '☀ Make hydrogen', 'Only splits water into hydrogen and oxygen, never burns them'),
        btn('power', '🔋 Make power', 'Only burns hydrogen and oxygen into power, never splits water'),
      ),
    );
  }

  /** A storage tank's contents: water, oxygen or hydrogen, each with how full the base's stock is, and what
   *  switching would vent, said before. */
  private tank(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    if (m.id !== 'tank') return [];
    const holds = m.holds ?? 'water';
    const sw = tankSwitchLine(holds, life);
    const btn = (v: TankHolds): HTMLElement => {
      const { icon, name } = TANK_NAMES[v];
      const pct = life.caps[v] > 0 ? Math.min(100, (life.stocks[v] / life.caps[v]) * 100) : 0;
      const b = el(
        'button',
        {
          class: `btn mb-toggle${v === holds ? ' primary' : ''}`,
          type: 'button',
          'aria-pressed': String(v === holds),
          title: v === holds ? `It holds ${v}` : `Hold ${v} instead. ${sw.text}`,
        },
        el('span', { class: 'mb-holds-name' }, el('span', { class: 'mb-holds-ico', text: icon }), ' ', name),
        el('span', { class: 'mb-holds-fill', text: stockFill(v, life) }),
        el('span', { class: 'mb-bar' }, el('span', { class: 'mb-fill', style: `width:${pct.toFixed(1)}%` })),
      );
      b.onclick = () => v !== holds && this.actions.moonSwitch(m.x, m.y, { holds: v });
      return b;
    };
    return [
      sect('Holds', 'the base’s stocks, all stores'),
      el('div', { class: 'mb-switches mb-modes mb-holds', role: 'group', 'aria-label': 'Holds' }, ...TANK_HOLDS.map(btn)),
      el('p', { class: `mb-free${sw.vents ? ' none' : ''}`, text: `${sw.vents ? '⚠' : '💨'} ${sw.text}` }),
    ];
  }

  /** A supply canister: how the base's stock stands, that it empties first and then goes, and what taking it up
   *  would vent, said before. */
  private canister(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    if (m.id !== 'canister' || !m.contents) return [];
    const k = m.contents;
    const pct = life.caps[k] > 0 ? Math.min(100, (life.stocks[k] / life.caps[k]) * 100) : 0;
    const vent = canisterVentLine(k, life);
    return [
      sect('The base’s ' + CANISTER_NAMES[k].name, 'all stores and canisters'),
      el('p', { class: 'mb-line', text: `${CANISTER_NAMES[k].icon} ${stockFill(k, life)}` }),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(1)}%` })),
      el('p', { class: 'mb-line', text: `📦 ${canisterLine()}` }),
      el('p', { class: 'muted small', text: 'Supplies that didn’t fit the stores. Storage tanks add room' }),
      el('p', { class: `mb-free${vent.vents ? ' none' : ''}`, text: `${vent.vents ? '⚠' : '💨'} ${vent.text}` }),
    ];
  }

  /** Someone else's module: whose, and what one is. */
  private notMine(id: ModuleId, whose: string): HTMLElement[] {
    const def = MODULES[id];
    const facts = [
      def.workers ? `👷 ${workersText(def.workers, moduleMinWorkers(id))}` : '',
      id === 'solar' ? `☀ Makes ${kw(SOLAR_KW)} in sunlight` : def.kw ? `⚡ Draws ${kw(def.kw)}${def.workers > 1 ? ' a worker' : ''}` : '',
      def.tonnes ? `📦 Weighs ${tonnes(def.tonnes)} packed` : '',
    ].filter(Boolean);
    return [
      el('p', { class: 'mb-verdict idle', text: whose || 'On someone else’s base' }),
      ...(facts.length ? [sect('About'), ...facts.map((t) => el('p', { class: 'mb-line', text: t }))] : []),
    ];
  }

  /** What it's doing, in a coloured line, and the sun when the sun matters to it. */
  private status(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const def = MODULES[m.id];
    const v =
      m.id === 'solar'
        ? (moduleNow(m, life) ?? { icon: '🌑', text: 'Dark: lunar night', level: 'idle' })
        : m.id === 'pad'
          ? m.lander === 'parked'
            ? { icon: '🚀', text: 'Lander parked', level: 'ok' }
            : m.lander === 'coming'
              ? { icon: '🛬', text: 'Lander coming in', level: 'ok' }
              : { icon: '🛬', text: 'Free', level: 'idle' }
          : m.id === 'lander'
            ? { icon: '🚀', text: `Parked · seats ${LANDER_SEATS}`, level: 'ok' }
            : m.id === 'tank'
              ? tankStatus(m.holds ?? 'water', life)
              : m.id === 'canister' && m.contents
                ? canisterStatus(m.contents, life)
                : m.id === 'fuelcell' && m.state === 'running'
                  ? // (running: what it's doing now, storing or giving power, or why it's idle)
                    (() => {
                      const now = fuelCellNow(m, life);
                      return { icon: now.on ? '✅' : '⏸', text: now.text, sub: now.sub, level: now.on ? 'ok' : 'idle' };
                    })()
                  : // (running: what it makes now, and why the base's stock still falls; else why it doesn't run)
                    (moduleNow(m, life, this.roverShort(m, life)) ?? (def.kw || def.workers ? moduleStatus(m, life) : null));
    // (the fuel cell plant's has a second line in the box: what goes in and comes out an hour)
    const sub = v && 'sub' in v ? v.sub : undefined;
    const out: HTMLElement[] = v
      ? [
          sub
            ? el('p', { class: `mb-verdict ${v.level}` }, el('span', { text: `${v.icon} ${v.text}` }), el('span', { class: 'mb-verdict-sub', text: sub }))
            : el('p', { class: `mb-verdict ${v.level}`, text: `${v.icon} ${v.text}` }),
        ]
      : [];
    // (a tracking station: its time is fixed as a lander launches)
    if (m.id === 'dish')
      out.push(
        el('p', {
          class: 'muted small',
          text:
            m.state === 'running'
              ? 'A lander’s flight time is set at liftoff: one already on its way keeps it if the dish stops.'
              : `Not tracking: landers launched now take the usual time. Running, it shortens their flights by ${Math.round((1 - TRACKED_TRIP) * 100)}%.`,
        }),
      );
    if (m.id === 'solar' || (def.kw > 0 && m.id !== 'habitat')) {
      const sun = life.sunChange;
      out.push(
        el('p', {
          class: 'muted small',
          text: `${life.sunUp ? '☀ Lunar day' : '🌑 Lunar night'} · ${sun.sunUp ? 'sunrise' : 'sunset'} in ${fmtDuration(sun.at - Date.now() - this.state.serverOffset)}`,
        }),
      );
    }
    return out;
  }

  /** Its workers: one seat each, filled or empty, a − n + to set them, and what they make. */
  private workers(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const most = MODULES[m.id].workers;
    if (!most) return [];
    const w = m.workers;
    // (a mine runs with a shift of `min` or more: those seats are marked)
    const min = moduleMinWorkers(m.id);
    // (more than the free crew allows: said at once, as the server would refuse it. Fewer is always fine)
    const set = (n: number): void => {
      const why = n > w ? cantAddWorker(m, life, n - w) : null;
      if (why) this.toast(why, 'error');
      else this.actions.moonSwitch(m.x, m.y, { workers: n });
    };
    const seats = el('span', { class: `mb-seats${most > 5 ? ' rows' : ''}` });
    for (let i = 0; i < most; i++) {
      const n = w === i + 1 ? i : i + 1;
      const need = min > 1 && i < min;
      const s = el(
        'button',
        {
          class: `mb-seat${i < w ? ' on' : ''}${need ? ' need' : ''}`,
          type: 'button',
          title: `${n < w ? `${n} worker${n === 1 ? '' : 's'}` : `${n} workers`}${need ? ` (${min} are needed to run it)` : ''}`,
          'aria-label': `${n} worker${n === 1 ? '' : 's'}`,
        },
        '🧑‍🚀',
      );
      s.onclick = () => set(n);
      seats.append(s);
    }
    const minus = el('button', { class: 'btn', type: 'button', 'aria-label': 'One worker fewer' }, '−');
    const plus = el('button', { class: 'btn', type: 'button', 'aria-label': 'One worker more' }, '+');
    minus.disabled = w <= 0;
    plus.disabled = w >= most;
    plus.title = w >= most ? 'It’s full' : '';
    minus.onclick = () => set(w - 1);
    plus.onclick = () => set(w + 1);
    const made = workLine(m.id, w, life.modules, m.rich);
    return [
      sect('Workers', `${w} of ${most}${min > 1 ? `, ${min} to run` : ''}`),
      el(
        'div',
        { class: 'mb-crew' },
        seats,
        el('span', { class: 'mb-step big' }, minus, el('span', { class: `mb-n${w ? ' on' : ''}`, text: String(w) }), plus),
      ),
      ...(min > 1 ? [el('p', { class: 'muted small', text: `The top row is the shift it needs: with fewer than ${min} it stops` })] : []),
      el('p', {
        class: `mb-made${w ? (m.state === 'running' ? '' : ' idle') : ' none'}`,
        text: w >= Math.max(1, min) && m.state !== 'running' ? `${made.text}, when it runs` : made.text,
      }),
      ...(made.sub ? [el('p', { class: 'muted small', text: made.sub })] : []),
      // (on a rich patch its rover found: rover.ts)
      ...(m.rich
        ? [
            el('p', {
              class: 'mb-line',
              text: `${m.id === 'he3mine' ? '⚛ On a helium 3-rich patch' : '🧊 On an ice-rich patch'}: +${Math.round(RICH_BONUS * 100)}%`,
            }),
          ]
        : []),
    ];
  }

  /** What it holds: a habitat's crew, a fuel cell plant's charge, a helium 3 mine's tanks. */
  private stores(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const bar = (have: number, cap: number, text: string, k?: keyof LifeStocks): HTMLElement[] => [
      k ? el('p', { class: 'mb-line', title: withRate(life, k, text) }, text, ' ', rateEl(life, k)) : el('p', { class: 'mb-line', text }),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${cap > 0 ? Math.min(100, (have / cap) * 100).toFixed(1) : 0}%` })),
    ];
    if (m.id === 'habitat') {
      const here = m.crew ?? 0;
      const lander = landerLine(life);
      return [
        sect('Crew', `room for ${HABITAT_ROOM}`),
        ...bar(
          here,
          HABITAT_ROOM,
          m.state === 'running'
            ? `🧑‍🚀 ${here ? `${here} crew live here` : 'No one lives here'}, room for ${HABITAT_ROOM}`
            : '🧑‍🚀 No one lives here: a habitat without power houses no one',
        ),
        el('p', {
          class: 'mb-line',
          text: `🏠 The base: ${life.housed} of ${life.crew} crew in the habitats with power, room for ${life.room}`,
        }),
        ...(lander ? [el('p', { class: 'mb-free none', text: `🚀 ${lander.text}. ${lander.fix}` })] : []),
        ...(life.idle ? [el('p', { class: 'muted small', text: `${life.idle} without work: click a module to give them some` })] : []),
        ...(here
          ? [
              el('p', {
                class: 'muted small',
                text: 'It can’t be taken up while its crew has nowhere else to go: room in another habitat with power, or a lander’s seats',
              }),
            ]
          : []),
      ];
    }
    if (m.id === 'fuelcell') {
      const st = life.stocks,
        cap = life.caps;
      return [
        sect('Tanks', 'the whole base’s'),
        ...bar(st.hydrogen, cap.hydrogen, `🔋 Hydrogen: ${fmtAmount(st.hydrogen)} kg (${kwh(st.hydrogen)}) of ${fmtAmount(cap.hydrogen)} kg`, 'hydrogen'),
        ...bar(st.oxygen, cap.oxygen, `🫧 Oxygen: ${kg(st.oxygen)} of ${kg(cap.oxygen)}`, 'oxygen'),
        ...bar(st.water, cap.water, `💧 Water: ${kg(st.water)} of ${kg(cap.water)}`, 'water'),
      ];
    }
    if (m.id === 'he3mine')
      return [
        sect('Stored'),
        ...bar(life.stocks.he3, life.caps.he3, `⚛ ${fmtHe3(life.stocks.he3)} of helium 3, of ${fmtHe3(life.caps.he3)}`, 'he3'),
        el('p', { class: 'muted small', text: 'The next lander home flies it to your city' }),
      ];
    return [];
  }

  /** What it draws, and its switches. */
  private power(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const def = MODULES[m.id];
    if (m.id === 'solar') return [sect('Power'), el('p', { class: 'mb-line', text: `☀ ${kw(SOLAR_KW)} in sunlight, nothing in the lunar night` })];
    if (m.id === 'fuelcell') {
      const r = fuelCellRates(),
        a = fmtAmount;
      const way = (on: boolean, title: string, how: string, lines: string[], now: string): HTMLElement =>
        el(
          'div',
          { class: `mb-way${on ? ' on' : ''}` },
          el('h4', { text: title }),
          el('p', { class: 'muted small', text: how }),
          ...lines.map((t) => el('p', { class: 'mb-line', text: t })),
          el('p', { class: `small mb-now${on ? ' on' : ''}`, text: now }),
        );
      return [
        sect('Hydrogen and power'),
        el(
          'div',
          { class: 'mb-ways' },
          way(
            life.power.split > 0,
            '☀ Making hydrogen',
            'Spare solar power splits water',
            [`${kw(r.split.kw)} splits ${a(r.split.water)} kg of water an hour`, `→ ${a(r.split.hydrogen)} kg hydrogen + ${a(r.split.oxygen)} kg oxygen`],
            life.power.split > 0 ? `Now: storing ${kw(life.power.split)}` : 'Not now',
          ),
          way(
            life.power.fuelCell > 0,
            '🔋 Making power',
            'The fuel cells burn them back',
            [
              `${a(r.burn.hydrogen)} kg hydrogen + ${a(r.burn.oxygen)} kg oxygen an hour → ${kw(r.burn.kw)}`,
              `${Math.round(r.burn.waterBack * 100)}% of the water comes back: ${a(r.burn.water)} kg an hour`,
            ],
            life.power.fuelCell > 0 ? `Now: giving ${kw(life.power.fuelCell)}` : 'Not now',
          ),
        ),
      ];
    }
    if (!def.kw) return [];
    const each = def.workers > 1 ? ` (${kw(def.kw)} a worker)` : '';
    const draw = el('p', {
      class: 'mb-line',
      text: `⚡ Draws ${kw(moduleKw(m.id, Math.max(1, moduleMinWorkers(m.id), m.workers)))}${m.state === 'running' ? '' : ' when running'}${each}`,
    });
    if (m.id === 'habitat') return [sect('Power', 'always on'), draw];
    const on = el(
      'button',
      { class: `btn mb-toggle${m.on ? ' primary' : ''}`, type: 'button', 'aria-pressed': String(m.on), title: m.on ? 'Switch it off' : 'Switch it on' },
      m.on ? '⏻ On' : '⏻ Off',
    );
    on.onclick = () => this.actions.moonSwitch(m.x, m.y, { on: !m.on });
    const night = el(
      'button',
      {
        class: `btn mb-toggle${m.night ? ' active' : ''}`,
        type: 'button',
        'aria-pressed': String(m.night),
        title: 'Keep it running in the lunar night, on the fuel cells',
      },
      m.night ? '🌙 Runs at night' : '🌙 Off at night',
    );
    night.disabled = !m.on;
    night.onclick = () => this.actions.moonSwitch(m.x, m.y, { night: !m.night });
    return [
      sect('Power'),
      draw,
      el('div', { class: 'mb-switches' }, on, night),
      ...(life.sunUp ? [] : [el('p', { class: 'muted small', text: 'At night only the fuel cells give power' })]),
    ];
  }

  /** A parked lander: its flight home, with as many crew as it seats. */
  private flyHome(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    if (m.lander !== 'parked') return [];
    const most = Math.min(LANDER_SEATS, life.crew);
    this.homeCrew = Math.min(this.homeCrew, most);
    const n = this.homeCrew;
    const pick = (k: number): void => ((this.homeCrew = k), this.render());
    const seats = el('span', { class: 'mb-seats' });
    for (let i = 0; i < LANDER_SEATS; i++) {
      const k = n === i + 1 ? i : i + 1;
      const s = el('button', { class: `mb-seat${i < n ? ' on' : ''}`, type: 'button', title: `${k} crew`, 'aria-label': `${k} crew` }, '🧑‍🚀');
      s.disabled = k > most;
      s.onclick = () => pick(k);
      seats.append(s);
    }
    const minus = el('button', { class: 'btn', type: 'button', 'aria-label': 'One crew member less' }, '−');
    const plus = el('button', { class: 'btn', type: 'button', 'aria-label': 'One crew member more' }, '+');
    minus.disabled = n <= 0;
    plus.disabled = n >= most;
    minus.onclick = () => pick(n - 1);
    plus.onclick = () => pick(n + 1);
    const go = el(
      'button',
      { class: 'btn primary mb-go', type: 'button', title: 'The lander flies to Earth and doesn’t come back. Its pad becomes free' },
      `🚀 Fly home${n ? ` with ${n} crew` : ', empty'}`,
    );
    go.onclick = () => {
      this.actions.moonSendHome(n, { x: m.x, y: m.y });
      this.panels.close(this.root);
    };
    return [
      sect('Fly home', `${LANDER_SEATS} seats`),
      el(
        'div',
        { class: 'mb-crew' },
        seats,
        el('span', { class: 'mb-step big' }, minus, el('span', { class: `mb-n${n ? ' on' : ''}`, text: String(n) }), plus),
      ),
      el('p', {
        class: 'muted small',
        text: `It doesn’t come back, and its pad becomes free.${life.stocks.he3 > 0 ? ` It takes the base’s ${fmtHe3(life.stocks.he3)} of helium 3 along.` : ''}`,
      }),
      el('div', { class: 'mb-switches' }, go),
    ];
  }
}

/** A dialog section's heading, as the Spaceport's: a caps title and a note on the right. */
function sect(title: string, note = ''): HTMLElement {
  return el('div', { class: 'mb-sect' }, el('h3', { text: title }), ...(note ? [el('span', { class: 'muted small', text: note })] : []));
}
/** How many can work in a module of a kind. */
const workersText = (n: number, min = 1): string =>
  n === 0 ? '' : n === 1 ? '1 worker' : min > 1 ? `${min} to ${n} workers, ${min} to run` : `1 to ${n} workers`;

/** The Moon's page, for an Earth mayor: a toolbar with what has landed, and the top bar's Land here. (Going to the
 *  base and its panel are the dock's: My base, Base.) */
export class MoonToolbar {
  readonly root: HTMLElement;
  readonly landBtn: HTMLButtonElement;
  /** opens the base's panel (H, once landed) */
  openBase: () => void = () => {};
  private readonly buttons = new Map<ToolId, HTMLButtonElement>();

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
    private readonly icons: ToolIcons,
  ) {
    this.root = el('div', { id: 'moonToolbar', class: 'hidden' });
    this.landBtn = el('button', { class: 'btn primary hidden', type: 'button', title: 'Land on the plot in the middle of the view' }, '🌙 Land here');
    this.landBtn.onclick = () => {
      const { cx, cy } = this.renderer.centerChunk();
      this.actions.landOnMoon(cx, cy);
    };
    // (supply canisters aren't placed: the base fills them with landed supplies its stores can't hold)
    for (const id of ['query', 'bulldozer', 'wire', ...MODULE_IDS.filter((m) => m !== 'canister').map(moduleTool)] as ToolId[]) {
      const icon = el('canvas', { class: 'icon' });
      const mod = moduleOfKind(TOOLS[id].custom ?? '');
      // (the Moon's own icons, on regolith: the query tool's is the Earth's)
      const own = mod ?? id;
      if (hasMoonToolIcon(own)) paintMoonToolIcon(icon, own);
      else this.icons.paint(icon, id, 32, { maxAspect: 1 });
      const title = mod
        ? `${MODULES[mod].name}: ${MODULES[mod].blurb}`
        : id === 'wire'
          ? `${CABLE.name} (${TOOLS.wire.hotkey.toUpperCase()}). Connects modules that don’t touch. Drag to lay it`
          : TOOLS[id].name;
      const btn = el(
        'button',
        { class: 'tool', 'data-tool': id, 'aria-label': id === 'wire' ? CABLE.name : TOOLS[id].name, title },
        icon,
        el('span', { class: 'label', text: mod ? MODULES[mod].name : id === 'wire' ? CABLE.name : TOOLS[id].name }),
        el('span', { class: 'cost', text: id === 'bulldozer' ? 'returns to cargo' : '' }),
        // (how many: on a phone, where the toolbar is only its icons)
        ...(mod || id === 'wire' ? [el('span', { class: 'mb-count', 'aria-hidden': 'true' })] : []),
      );
      btn.onclick = () => this.state.setTool(id);
      this.buttons.set(id, btn);
      this.root.append(btn);
    }
    state.on('moon', () => this.refresh());
    state.on('tool', () => this.refresh());
    state.on('claims', () => this.refresh());
    renderer.on('camera', () => this.refreshLand());
    state.on('world', () => this.refresh());
    // (before the map's own G and H: my city, the whole world)
    addShortcuts(
      { key: 'g', priority: 1, run: () => this.here() && this.landed() && this.goToBase() },
      { key: 'h', priority: 1, run: () => this.here() && this.landed() && this.openBase() },
    );
  }

  /** The Moon is on the screen. */
  private here(): boolean {
    return this.state.here.world === 'moon';
  }

  /** My base has landed: it stands on its plot. */
  landed(): boolean {
    const b = this.state.myMoonBase;
    return !!b && b.cx !== null;
  }

  goToBase(): void {
    const at = baseCentre(this.state.myMoonBase ?? null);
    if (at) this.actions.flyToTile(at.x, at.y, Math.max(this.renderer.cam.zoom, 2));
  }

  refresh(): void {
    this.root.classList.toggle('hidden', !this.here() || !this.landed());
    this.refreshLand();
    if (!this.here()) return;
    const b = this.state.myMoonBase;
    // the last of a module placed: back to looking (its tool would only show where it can't go)
    const sel = moduleOfKind(TOOLS[this.state.tool]?.custom ?? '');
    if ((sel && !(b?.stock[sel] ?? 0)) || (this.state.tool === 'wire' && !(b?.stock.cable ?? 0))) {
      this.state.setTool('query'); // (refreshes again)
      return;
    }
    for (const [id, btn] of this.buttons) {
      btn.classList.toggle('selected', this.state.tool === id);
      const mod = moduleOfKind(TOOLS[id].custom ?? '');
      if (!mod && id !== 'wire') continue;
      const n = (mod ? b?.stock[mod] : b?.stock.cable) ?? 0;
      btn.classList.toggle('hidden', n <= 0);
      btn.querySelector('.cost')!.textContent = mod ? `${n} landed` : `${n} tiles left`;
      btn.querySelector('.mb-count')!.textContent = String(n);
      btn.setAttribute('aria-label', `${mod ? MODULES[mod].name : CABLE.name}: ${mod ? `${n} landed` : `${n} tiles left`}`);
    }
  }

  /** "Land here": while my first lander waits in lunar orbit, over a free plot; with the time of day there, since a
   *  base that lands in the dark, its tanks empty, has no power. */
  private refreshLand(): void {
    const { cx, cy } = this.renderer.centerChunk();
    const free = !this.state.here.claims.get(chunkKey(cx, cy));
    const show = this.here() && this.state.moonLanderWaiting() && free && this.renderer.isTileMode();
    this.landBtn.classList.toggle('hidden', !show);
    if (!show || this.landAt === chunkKey(cx, cy)) return;
    this.landAt = chunkKey(cx, cy);
    const { lat, lon } = tileToLonLat((cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK);
    const now = Date.now() + this.state.serverOffset;
    const next = nextSunChange(lat, lon, now);
    const left = fmtDuration(next.at - now);
    this.landBtn.textContent = next.sunUp ? `🌙 Land here · 🌑 night, sunrise in ${left}` : `🌙 Land here · ☀ day, sunset in ${left}`;
    this.landBtn.classList.toggle('mb-dark', next.sunUp);
    this.landBtn.title = next.sunUp ? 'Night on this plot. Solar arrays make nothing until sunrise.' : `Daylight here for another ${left}`;
  }
  /** the plot "Land here" was last worked out for */
  private landAt = '';
}
