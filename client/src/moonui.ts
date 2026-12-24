// Moon bases (lunar.ts) in the game's own UI. On the Earth's page: the spaceport's Launch panel (pack the cargo, send
// the lander). On the Moon: a toolbar like the Earth's with what has landed (the dock's My base flies there), and
// "Claim this plot" to pick the base's site before its first launch. The server (moonbases.ts) has the last word.
import {
  stockOf,
  DOSE_LIMIT,
  hasStormSwitch,
  MOON_BASE,
  type FlareWorld,
  stormHeard,
  climbEnd,
  arrivesAt,
  awaitingSite,
  chunkKey,
  FLIGHT_MS,
  TRACKED_TRIP,
  rocketArrives,
  LAUNCH_COST,
  MISSION_SPEED,
  MODULES,
  moduleMinWorkers,
  moduleKw,
  MODULE_IDS,
  cargoName,
  GOODS,
  goodOn,
  isGoodId,
  SPACE_GOOD_IDS,
  LAUNCH_STEEL_T,
  FC_KWH_PER_KG_H2,
  CHUNK,
  nextSunChange,
  tileToLonLat,
  RESOURCE_NAMES,
  CREW_TONNES,
  LANDER_SEATS,
  MARS_CREW_LANDER_KIND,
  BARE_CRASH_ODDS,
  HABITAT_ROOM,
  CREW_WATER_KG_DAY,
  HYDRO_WATER_KG_DAY,
  CREW_O2_KG_DAY,
  CREW_FOOD_KG_DAY,
  SOLAR_KW,
  REPEAT_SCIENCE,
  fmtHe3,
  shownHe3,
  type SupplyId,
  type GoodId,
  type MaterialId,
  type PlayerStats,
  type MyMoonBase,
  type LifeStocks,
  CABLE,
  MATERIAL_IDS,
  SHOP_TONNES_H,
  planRect,
  shopLeft,
  shopMade,
  shopPlans,
  shopRows,
  shopTonnes,
  type ShopId,
  PAYLOAD_PER_LAUNCH,
  PHASE_NAMES,
  MISSIONS,
  MISSION_KINDS,
  missionKit,
  missionPrice,
  flightMsAt,
  planetKm,
  planetOf,
  isPlanetKind,
  BODIES,
  BODY,
  bodyInText,
  type BodyId,
  VENUS_LANDERS,
  FIRST_LANDING_SCIENCE,
  missionLock,
  missionsShown,
  deepSpaceOpen,
  isDeepSpaceTarget,
  hasTech,
  DEPOSITS_MAX,
  RICH_BONUS,
  flightStage,
  type FlightInfo,
  type MissionKind,
  checkManifest,
  checkRescueCargo,
  HOP_MS,
  SUPPLY_IDS,
  checkFirstLander,
  manifestTonnes,
  missionFlight,
  moduleTool,
  moduleOfKind,
  moduleKind,
  canisterKind,
  canisterOfKind,
  CRATE_HOLDS,
  isCanisterHolds,
  homeOxygen,
  oxygenParts,
  CUSTOM_BUILDINGS,
  TOOLS,
  type Manifest,
  type CargoId,
  type MoonLife,
  type MoonModuleInfo,
  type FuelCellMode,
  type ScrapInto,
  type StoreHolds,
  type TankHolds,
  GOOD_IDS,
  LANDER_STEEL,
  type Resource,
  type ModuleId,
  type ToolId,
  ICE_LOCK,
  floating,
  FLOAT_MS,
  type SplashInfo,
  copy,
  MARS_BASE,
  baseWorldOf,
  type BaseWorld,
  MARS_CREW_CARGO,
  crewSupplies,
  manifestCount,
  MARSBASE_MILESTONE,
  marsModuleLock,
  onPad,
  type MyMarsBase,
  cargoIdsOf,
  defOf,
  isModuleId,
  manifestPrice,
} from '@globalcity/shared';
import { cargoThumb } from './marsbaseart.ts';
import { artOf } from './custom.ts';
import type { AppState } from './state.ts';
import type { Actions } from './actions.ts';
import type { Renderer } from './renderer.ts';
import { addShortcuts } from './keys.ts';
import type { Panels } from './panels.ts';
import { PushBell } from './pushbell.ts';
import type { PushPlayer } from './push.ts';
import type { ToolIcons } from './icons.ts';
import { ICON_GROUND, hasMoonToolIcon, moonToolName, paintArtIcon, paintMoonToolIcon } from './moontools.ts';
import { goToWorld, worldLink } from './address.ts';
import { venusAsks } from './venuspanel.ts';
import {
  baysLine,
  bayWater,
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
  landerSays,
  moduleNow,
  moduleRows,
  moduleTrouble,
  arraysMake,
  moduleStatus,
  padsLine,
  rowOpens,
  rateMark,
  findIcon,
  iceStatus,
  roverStatus,
  surveyLine,
  stockFill,
  TANK_NAMES,
  tankStatus,
  storeStatus,
  storeFill,
  storeName,
  noRoomLine,
  inCanisters,
  emptying,
  kgOf,
  tonnesOf,
  inTanks,
  type StoreBase,
  tankSwitchLine,
  workLine,
  workOutput,
  type ModuleRow,
} from './moonwork.ts';
import { baseSupply } from './baseenergy.ts';
import { el, kw } from './dom.ts';
import { roverMark } from './marsprogram.ts';
import { surveyDone } from './marssurvey.ts';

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

const money = (n: number): string => `$${n.toLocaleString('en-US')}`;
/** The base def of the world I'm on (the Moon's off the Moon and Mars). */
const baseWorldHere = (state: AppState): BaseWorld => baseWorldOf(state.here.world);
/** What a rocket carries is called: the Moon's names (lunar.ts cargoName, goods.ts GOODS, CABLE), and the rover's. */
export function cargoLabel(id: string): string {
  if (isModuleId(id)) return cargoName(id);
  if (id === 'rover') return copy.marsBase.items.rover;
  if (id === 'cable') return CABLE.name;
  return isGoodId(id) ? GOODS[id].name : id;
}
const tonnes = (t: number): string => `${Number.isInteger(t) ? t : t.toFixed(1)} t`;
/** `n` of good `id` (its own unit) in tonnes. */
const goodTonnes = (id: GoodId, n: number): number => (GOODS[id].unit === 't' ? n : n / 1000);
/** Tonnes of the workshop's materials: a tile of cable is 0.05 of one. */
const shopT = (t: number): string => String(+t.toFixed(2));
/** What a workshop takes for `n` of `id`, "Steel 9 t · Glass 1 t": red what `left` is short of. */
const shopCost = (id: ShopId, world: BaseWorld, left: Record<MaterialId, number>, n = 1): HTMLElement[] =>
  MATERIAL_IDS.filter((k) => world.recipes[id]?.[k]).map((k) => {
    const t = world.recipes[id]![k] * n;
    return el('span', { class: `mb-mat${left[k] < t - 1e-6 ? ' short' : ''}`, text: `${GOODS[k].name} ${shopT(t)} t` });
  });
/** a module's picture, small: its toolbar icon (a supply canister: its sprite; on Mars, Mars's art) */
function thumb(id: ModuleId, kind = moduleKind(id), world = 'moon'): HTMLElement {
  // (Mars's own lander and pad)
  const own = world === 'mars' ? (MARS_BASE.kinds as Partial<Record<ModuleId, string>>)[id] : undefined;
  if (own) return el('img', { class: 'mb-thumb', src: CUSTOM_BUILDINGS[own]?.image ?? '', alt: '' });
  const art = artOf(kind, world);
  if (art !== kind) return el('img', { class: 'mb-thumb', src: `/assets/buildings/${art}.png`, alt: '' });
  if (!hasMoonToolIcon(id)) return el('img', { class: 'mb-thumb', src: CUSTOM_BUILDINGS[kind]?.image ?? '', alt: '' });
  const c = el('canvas', { class: 'mb-thumb', 'aria-hidden': 'true' });
  paintMoonToolIcon(c, id);
  return c;
}

/** The goods a workshop works with. */
const MATERIALS: ReadonlySet<GoodId> = new Set(MATERIAL_IDS);
/** A Mars cargo item's picture, small. */
const marsThumb = (id: CargoId): HTMLElement =>
  isModuleId(id) ? thumb(id, id === 'lander' ? 'mars_lander' : id === 'pad' ? 'mars_pad' : moduleKind(id)) : cargoThumb(id);

/** What each supply is for: how much of it a crew member uses a day. */
const SUPPLY_USE: Record<SupplyId, { perDay: number }> = {
  water: { perDay: CREW_WATER_KG_DAY },
  oxygen: { perDay: CREW_O2_KG_DAY },
  food: { perDay: CREW_FOOD_KG_DAY },
  hydrogen: { perDay: 0 }, // (for the fuel cells, not the crew)
};
/** What a city keeps of good `id` on the Earth, as its stats say. */
const cityStock = (stats: PlayerStats | null | undefined, id: GoodId): number => (id === 'he3' ? (stats?.he3?.kg ?? 0) : (stats?.made?.[id]?.t ?? 0));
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
  /** to Venus' map, with my landers' panel */
  toVenus(): void;
  toMars(): void;
  /** the mayor whose missions these are (for the 🔔), and how to tell them something went wrong */
  mayor(): PushPlayer;
  toast(msg: string, kind: 'error'): void;
}
type LaunchTab = 'missions' | 'custom' | 'active';

/** An Active card's progress bar; none once it's full. */
const flightBar = (pct: number): HTMLElement[] =>
  pct >= 100 ? [] : [el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` }))];

/** The spaceport's Launch panel (the dock's Missions, on every world's page): the missions to launch, the custom
 *  missions (the Deep Space Probe, for science only, to a body picked from those found: once the city may, missions.ts
 *  deepSpaceOpen), and a tab for my city's flights under way, each a click from following it in space. */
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
  /** the stranded base (its id) the next lander goes to, and its supplies; null: my own base's landers */
  private rescueId: string | null = null;
  private rescuePack: Manifest = {};
  /** Send parked lander pressed once with my base's last one: the next press does it */
  private hopSure = false;
  /** the Mars cargo rocket's manifest being packed */
  private marsPack: Manifest = {};
  private askedBase = false;
  /** the Mars crew rocket's seats to fill, and its cargo (missions.ts MARS_CREW_CARGO) */
  private marsSeats = MARS_BASE.crewSeats;
  private marsCrewPack: Manifest = {};
  /** the mission picked (null: the next one to do); the Deep Space Probe's row open, and its target (null: none yet) */
  private kind: MissionKind | null = null;
  private deepOpen = false;
  private customKind: MissionKind | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** what it says of the next rocket ('': it's on the pad) */
  private waiting = '';

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
    private readonly finder: FlightFinder,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: copy.moonPanel.launchPanel.close }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.body = el('div', { class: 'mb-body' });
    this.foot = el('div', { class: 'mb-foot' });
    this.activeCount = el('span', { class: 'mb-tab-n hidden' });
    const tabs = el('div', { class: 'world-tabs mb-tabs', role: 'tablist' });
    for (const [t, label] of [
      ['missions', copy.moonPanel.launchPanel.missions],
      ['custom', copy.moonPanel.launchPanel.custom],
      ['active', copy.moonPanel.launchPanel.active],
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
      copy.moonPanel.launchPanel.missionNotifications,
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
    this.root = el(
      'div',
      { id: 'launchPanel', class: 'panel card mb-panel hidden' },
      close,
      el('h2', { text: copy.moonPanel.launchPanel.spaceport }),
      tabs,
      this.body,
      this.foot,
    );
    this.panels.register(this.root);
    state.on('moon', () => this.render());
    state.on('venus', () => this.render());
    state.on('mars', () => this.render());
  }

  /** Open it to pack a rescue to stranded base `id`. */
  openRescue(id: string): void {
    this.tab = 'missions';
    this.kind = 'lander';
    this.rescueId = id;
    this.rescuePack = {};
    this.hopSure = false;
    if (this.root.classList.contains('hidden')) this.toggle();
    else this.render();
  }

  toggle(): void {
    if (this.panels.toggle(this.root)) {
      this.actions.askMoonBase();
      this.actions.askVenus();
      this.actions.askMars();
      // (Active, once nothing is under way any more: back to the missions)
      if (this.tab === 'active' && !this.activeCards().length) this.tab = 'missions';
      this.render();
      if (this.tab === 'active') void this.bell.refresh();
      this.timer ??= setInterval(() => {
        if (this.root.classList.contains('hidden')) {
          clearInterval(this.timer!);
          this.timer = null;
        } else if (
          this.waiting !== this.rocketWait() ||
          this.state.myMoonBase?.inFlight.length ||
          this.state.myMoonBase?.homeward.length ||
          this.myFlights().length ||
          this.myRescues().length ||
          this.myCapsules().length
        )
          this.render();
      }, 1000);
    }
  }

  private now(): number {
    return Date.now() + this.state.serverOffset;
  }

  /** When my spaceport's next rocket arrives, while it waits for it; ''. */
  private rocketWait(): string {
    const ms = this.state.rocketWait(this.state.me?.id);
    return ms ? rocketArrives(ms) : '';
  }
  /** That, where what stops a launch shows. */
  private waitLine(): HTMLElement[] {
    return this.waiting ? [el('p', { class: 'mb-why', text: `⚠ ${this.waiting}` })] : [];
  }

  private render(): void {
    if (this.root.classList.contains('hidden')) return;
    this.waiting = this.rocketWait();
    const b = this.state.myMoonBase;
    const scroll = this.body.scrollTop;
    const deep = this.deepSpace();
    this.tabBtns.get('custom')!.classList.toggle('hidden', !deep);
    if (this.tab === 'custom' && !deep) this.tab = 'missions';
    for (const [t, btn] of this.tabBtns) {
      btn.classList.toggle('selected', t === this.tab);
      btn.setAttribute('aria-selected', String(t === this.tab));
    }
    if (b === undefined) {
      this.body.replaceChildren(el('p', { class: 'muted', text: copy.moonPanel.launchPanel.askingMissionControl }));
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
      this.activeList.replaceChildren(...(active.length ? active : [el('p', { class: 'muted', text: copy.moonPanel.launchPanel.nothingUnderWay })]));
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
    if (this.tab === 'custom') {
      // the one row, the Deep Space Probe; opened, its targets below it, and the one picked
      const c = this.deepOpen ? this.customPicked() : null;
      const targets = this.customShown();
      const lower = !this.deepOpen
        ? []
        : !targets.length
          ? [el('p', { class: 'muted', text: copy.moonPanel.launchPanel.noBodiesFound })]
          : [el('div', { class: 'mb-probes-head', text: copy.moonPanel.launchPanel.target }), this.customList(targets, c), ...(c ? this.missionAbout(c) : [])];
      this.body.replaceChildren(el('p', { class: 'mb-custom-head', text: copy.moonPanel.launchPanel.scienceOnly }), this.deepRow(), ...lower);
      const foot = c ? this.missionFooter(c) : [];
      this.foot.replaceChildren(...foot);
      this.foot.classList.toggle('hidden', !foot.length);
      this.body.scrollTop = scroll;
      return;
    }
    const k = this.picked();
    const stranded = this.state.strandedBases(),
      to = k === 'lander' && this.landerOpen() ? stranded.find((q) => q.id === this.rescueId) : undefined;
    if (to) {
      this.body.replaceChildren(this.missionList(k), ...this.rescueCargo(to));
      this.foot.replaceChildren(...this.rescueFooter(to));
      this.foot.classList.remove('hidden');
      this.body.scrollTop = scroll;
      return;
    }
    this.body.replaceChildren(
      this.missionList(k),
      ...(k !== 'lander' || !this.landerOpen()
        ? this.missionAbout(k)
        : [
            ...stranded.map((q) => this.strandedLine(q, copy.rescue.rescue, () => ((this.rescueId = q.id), (this.rescuePack = {}), (this.hopSure = false)))),
            el('p', {
              class: 'mb-sub muted',
              text: copy.moonPanel.launchPanel.landerCarriesAndSeatsCrew(tonnes(PAYLOAD_PER_LAUNCH), LANDER_SEATS, this.landsIn(), this.landerScience()),
            }),
            ...this.site(),
            ...this.cargo(),
          ]),
    );
    const foot = k === 'lander' && this.landerOpen() ? this.footer() : this.missionFooter(k);
    this.foot.replaceChildren(...foot);
    this.foot.classList.toggle('hidden', !foot.length);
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
      ...this.myRescues().map((m) => this.followable(this.rescueFlight(m), m.id, 'space')),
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
      card.append(el('div', { class: 'mb-follow-lock small', text: copy.moonPanel.followable.buildObservatoryFollowItIn }));
      return card;
    }
    card.dataset.follow = id;
    card.classList.add('go');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    const what = where === 'sea' ? copy.moonPanel.followable.showItOnMap : copy.moonPanel.followable.followItInSpace;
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
        el('strong', { text: copy.moonPanel.capsule.capsuleAtSea }),
        el('span', { class: 'muted', text: copy.moonPanel.capsule.pickedUpIn(fmtDuration(s.at + FLOAT_MS - now)) }),
      ),
      ...flightBar(pct),
      el('div', { class: 'muted small', text: copy.moonPanel.capsule.splashedDown }),
    );
  }

  /** My flights under way, and my satellites at work (my landers: my base's). */
  private myFlights(): FlightInfo[] {
    const id = this.state.me?.id;
    return id ? this.state.flights.filter((f) => f.ownerId === id && f.kind !== 'lander') : [];
  }
  /** My landers on their way to other cities' bases. */
  private myRescues(): FlightInfo[] {
    const id = this.state.me?.id;
    return id ? this.state.flights.filter((f) => f.ownerId === id && f.rescue) : [];
  }
  /** One of those, or one on its way to my base from another city. */
  private rescueFlight(m: FlightInfo): HTMLElement {
    const now = this.now(),
      to = this.state.moonBases.find((b) => b.cx === m.cx && b.cy === m.cy);
    const pct = Math.max(0, Math.min(100, ((now - m.launchAt) / Math.max(1, m.arriveAt - m.launchAt)) * 100));
    return el(
      'div',
      { class: 'mb-flight' },
      el(
        'div',
        { class: 'mb-flight-head' },
        el('strong', { text: copy.rescue.lander(PHASE_NAMES[missionFlight(m, now).phase]) }),
        el('span', { class: 'muted', text: copy.moonPanel.flight.landsIn(fmtDuration(Math.max(0, m.arriveAt - now))) }),
      ),
      ...flightBar(pct),
      el('div', {
        class: 'muted small',
        text: m.ownerId === this.state.me?.id ? copy.rescue.to(to?.cityName || to?.mayor || '') : copy.space.card.sLander(m.cityName, '', false),
      }),
    );
  }
  /** A stranded base: whose, its crew, what ran out and how long they have, the landers on their way; and a button. */
  private strandedLine(b: StrandedBase, label: string, press: () => void): HTMLElement {
    const go = el('button', { class: 'btn small', type: 'button' }, label);
    go.onclick = () => (press(), (this.body.scrollTop = 0), this.render());
    return el('div', { class: 'mb-stranded' }, ...strandedText(this.state, b, this.now()), go);
  }
  /** A rescue's cargo: supplies, or none. */
  private rescueCargo(b: StrandedBase): HTMLElement[] {
    const left = PAYLOAD_PER_LAUNCH - manifestTonnes(this.rescuePack, 0);
    const pads = this.state.moonBases.find((q) => q.id === b.id)?.padsFree ?? 0;
    return [
      this.strandedLine(b, copy.rescue.cancel, () => (this.rescueId = null)),
      el('p', { class: 'mb-site muted', text: copy.moonPanel.landsIn.afterLiftoff(fmtDuration(FLIGHT_MS / MISSION_SPEED)) }),
      ...(pads > 0 ? [] : [el('p', { class: 'mb-why', text: copy.rescue.noFreePad(Math.round(BARE_CRASH_ODDS * 4)) })]),
      sect(copy.moonPanel.cargo.supplies),
      ...SUPPLY_IDS.map((id) => {
        const good = GOODS[id],
          n = this.rescuePack[id] ?? 0,
          have = good.free ? Infinity : Math.floor(cityStock(this.state.stats, id) + 1e-6),
          most = Math.max(0, Math.min(have, good.landerMax));
        return this.row(
          el('span', { class: 'mb-icon', text: good.icon }),
          good.name,
          good.free ? '' : copy.market.inStock(good.fmt(have)),
          `${good.landerMax} kg`,
          this.stepper(
            n,
            good.name,
            { less: n > 0, more: n < most && Math.min(good.packStep, most - n) / 1000 <= left + 1e-9 },
            (k) => {
              this.rescuePack = { ...this.rescuePack, [id]: Math.min(k, most) };
              this.render();
            },
            good.packStep,
          ),
        );
      }),
    ];
  }
  /** With a lander parked at my own base: it, sent to `b` instead of one from the Earth (sooner, and no launch to pay). */
  private rescueHop(b: StrandedBase): HTMLElement[] {
    const life = this.state.myMoonBase?.life,
      parked = life?.modules.filter((m) => m.lander === 'parked') ?? [],
      l = parked.find((m) => m.id === 'pad') ?? parked[0],
      ms = HOP_MS / MISSION_SPEED;
    if (!life || !l || this.now() + ms >= b.stranded.until) return [];
    const last = life.landers <= 1 && life.crew > 0;
    const go = hopButton(copy.rescue.sendParked(fmtDuration(ms)), last && this.hopSure, () => {
      if (last && !this.hopSure) {
        this.hopSure = true;
        this.render();
        return;
      }
      if (!this.actions.moonHop(b.id, { x: l.x, y: l.y })) return;
      this.rescueId = null;
      this.tab = 'active';
      this.panels.close(this.root);
    });
    return [el('div', { class: 'mb-row' }, go)];
  }
  /** What stops a rescue, and its Launch button. */
  private rescueFooter(b: StrandedBase): HTMLElement[] {
    const late = this.now() + FLIGHT_MS / MISSION_SPEED >= b.stranded.until;
    const why = this.state.cantRescue ?? (late ? copy.rescue.tooLate : checkRescueCargo(this.rescuePack));
    const go = el('button', { class: 'btn primary mb-go', type: 'button' }, copy.rescue.launch(money(LAUNCH_COST)));
    go.disabled = !!why || !!this.waiting;
    go.onclick = () => {
      if (!this.actions.rescue(b.id, this.rescuePack)) return;
      this.rescueId = null;
      this.rescuePack = {};
      this.tab = 'active';
      this.panels.close(this.root);
    };
    return [
      ...this.rescueHop(b),
      this.steelLine(),
      ...this.waitLine(),
      ...(why ? [el('p', { class: 'mb-why', text: `⚠ ${why}` })] : []),
      el('div', { class: 'mb-row' }, go),
    ];
  }
  /** My city can send landers to the Moon: the mission before them is done (and any research they wait for). */
  private landerOpen(): boolean {
    const needs = MISSIONS.lander.needs;
    return (!needs || this.done(needs)) && !this.state.space?.research?.lander;
  }
  /** What a lander's touchdown adds to the world's research: only my city's first adds any ('' once it's landed). */
  private landerScience(): string {
    return this.done('lander') ? '' : copy.moonPanel.landerScience.yourCitysFirstLandingAdds(MISSIONS.lander.science + FIRST_LANDING_SCIENCE);
  }
  private done(k: MissionKind): boolean {
    return !!this.state.space?.done.includes(k);
  }
  /** Mission k has nothing more to fly for: done, and not one that goes again. */
  private finished(k: MissionKind): boolean {
    if (k === 'venus') return this.fireLevel() >= VENUS_LANDERS.length;
    if (isPlanetKind(k) && !MISSIONS[k].repeatable) return this.done(k);
    return this.done(k) && !MISSIONS[k].satellite && !MISSIONS[k].repeatable;
  }
  /** My flight of kind k, unless it is over (a wreck on Venus); of a probe that flies again, the one on its way (the
   *  last one at work doesn't stop the next). */
  private underWay(k: MissionKind): FlightInfo | undefined {
    const m = MISSIONS[k];
    return this.myFlights().find((f) => {
      const stage = flightStage(f, this.now());
      return f.kind === k && stage !== 'over' && !(m.satellite && m.repeatable && stage === 'there');
    });
  }
  /** My city's: how many Venus landers have done their work (venus.ts). */
  private fireLevel(): number {
    return this.state.space?.fireLevel ?? 0;
  }
  /** The rover my city has, as its mission's row says it (null: none). */
  private roverMark(): ReturnType<typeof roverMark> {
    // (its flight first: the rover itself isn't heard of till it is there, and the last one may be lost)
    const f = this.underWay('marsrover');
    const m = f ? { stage: flightStage(f, this.now()) === 'there' ? ('orbit' as const) : ('flying' as const) } : this.state.myMars;
    return roverMark(m, surveyDone(this.state.myMars));
  }
  /** The way to my rover, once it is at Mars. */
  private marsWork(): HTMLElement[] {
    const stage = this.state.myMars?.stage;
    if (stage !== 'orbit' && stage !== 'ground') return [];
    const b = el('button', { class: 'btn primary', type: 'button', text: copy.marsRover.panel.open });
    b.onclick = () => {
      this.panels.close(this.root, false);
      this.finder.toMars();
    };
    return [el('div', { class: 'mb-field' }, b)];
  }
  /** What the scientists want of my Venus landers, and the way to them once my ship is there. */
  private venusWork(): HTMLElement[] {
    const mine = this.state.myVenus;
    if (!mine) return [];
    if (!mine.open) return [venusAsks(mine)];
    const b = el('button', { class: 'btn primary', type: 'button', text: copy.venusMissions.panel.open });
    b.onclick = () => {
      this.panels.close(this.root, false);
      this.finder.toVenus();
    };
    return [venusAsks(mine), el('div', { class: 'mb-field' }, b)];
  }
  /** The mission picked, or the next one to do: the first open one not done yet, else the landers. */
  private picked(): MissionKind {
    const shown = missionsShown(this.state.space).filter((k) => !MISSIONS[k].researchOnly);
    if (this.kind && shown.includes(this.kind)) return this.kind;
    const ready = (k: MissionKind): boolean => !MISSIONS[k].needs || this.done(MISSIONS[k].needs);
    return shown.find((k) => k !== 'lander' && k !== 'venus' && !this.done(k) && !MISSIONS[k].satellite && ready(k)) ?? 'lander';
  }

  /** What mission k's row says on its right: done, in orbit, under way, locked, or its price. */
  private status(k: MissionKind): { text: string; cls: string; why?: string } {
    const m = MISSIONS[k];
    const rover = k === 'marsrover' ? this.roverMark() : null;
    if (rover) return rover;
    const mine = this.underWay(k);
    if (mine && k === 'venus' && flightStage(mine, this.now()) === 'there')
      return { text: copy.venusMissions.panel.left(this.state.myVenus?.ship?.landers ?? 0), cls: 'go' };
    // (one that others follow on from is done once it's there)
    if (mine && flightStage(mine, this.now()) === 'there' && !m.crew)
      return {
        text: MISSION_KINDS.some((j) => MISSIONS[j].needs === k)
          ? copy.moonPanel.status.done
          : k === 'sunprobe'
            ? copy.moonPanel.status.inPlace
            : copy.moonPanel.status.inOrbit,
        cls: 'ok',
      };
    if (mine) return { text: copy.moonPanel.status.underWay, cls: 'go' };
    if (k === 'lander') {
      const b = this.state.myMoonBase;
      if (b?.inFlight.length) return { text: copy.moonPanel.status.underWay, cls: 'go' };
    } else if (this.finished(k)) return { text: copy.moonPanel.status.done, cls: 'ok' };
    const lock = missionLock(k, this.state.space ?? null, this.state.stats?.unlocked ?? []);
    if (lock) {
      // (a milestone's lock: what earns it, and how far the city is)
      const have = lock.milestone === MARSBASE_MILESTONE.id ? this.crewHave() : null;
      return { text: lock.text, cls: 'locked', why: have ? `${lock.why}. ${have}` : lock.why };
    }
    return { text: money(missionPrice(k)), cls: '' };
  }

  /** The missions, in the order they unlock. */
  private missionList(picked: MissionKind): HTMLElement {
    const list = el('div', { class: 'mb-missions', role: 'listbox', 'aria-label': copy.moonPanel.missionList.missions });
    const shown = missionsShown(this.state.space);
    for (const k of shown.filter((x) => !MISSIONS[x].researchOnly)) {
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

  /** Has my city the Custom missions tab: the world has Deep space probes, and my Mars and Venus probes got there? */
  private deepSpace(): boolean {
    const s = this.state.space;
    return !!s && deepSpaceOpen(s.done, this.state.science?.pool ?? 0);
  }
  /** The Custom missions tab's row: the Deep Space Probe, under way while one of mine is on its way. */
  private deepRow(): HTMLElement {
    const flying = this.customShown().some((k) => {
      const f = this.underWay(k);
      return f && flightStage(f, this.now()) !== 'there';
    });
    const list = el('div', { class: 'mb-missions', role: 'listbox', 'aria-label': copy.moonPanel.launchPanel.custom });
    const row = el(
      'button',
      { class: `mb-mission${flying ? ' go' : ''}${this.deepOpen ? ' on' : ''}`, type: 'button', role: 'option', 'aria-selected': String(this.deepOpen) },
      el('span', { class: 'mb-emoji', text: DEEP_SPACE_EMOJI }),
      el('span', { class: 'mb-mname', text: copy.moonPanel.launchPanel.deepSpaceProbe }),
      el('span', { class: 'mb-mstate', text: flying ? copy.moonPanel.status.underWay : '' }),
    );
    row.onclick = () => {
      this.deepOpen = !this.deepOpen;
      this.render();
    };
    list.append(row);
    return list;
  }
  /** May the Deep Space Probe be sent to k: not there, nor on its way? */
  private pickable(k: MissionKind): boolean {
    return !this.underWay(k) && !this.finished(k);
  }

  /** The Deep Space Probe's targets: the bodies found, out from the sun, each planet's moons after it. */
  private customShown(): MissionKind[] {
    const at = (id: BodyId): number => BODIES.findIndex((b) => b.id === id);
    const order = (k: MissionKind): number => {
      if (!isPlanetKind(k)) return 0;
      const { id, parent } = BODY[planetOf(k)];
      return parent ? at(parent) + at(id) / 100 : at(id);
    };
    return missionsShown(this.state.space)
      .filter(isDeepSpaceTarget)
      .sort((a, b) => order(a) - order(b));
  }
  /** The target picked, while it may still be sent there; null: none. */
  private customPicked(): MissionKind | null {
    const k = this.customKind;
    return k && this.customShown().includes(k) && this.pickable(k) ? k : null;
  }
  /** The targets: a small button each, as there can be many; those there or on their way not to be picked. */
  private customList(targets: MissionKind[], picked: MissionKind | null): HTMLElement {
    const chips = el('div', { class: 'mb-probes', role: 'listbox', 'aria-label': copy.moonPanel.launchPanel.target });
    for (const k of targets) {
      const st = this.status(k),
        body = isPlanetKind(k) ? BODY[planetOf(k)].name : MISSIONS[k].name;
      const chip = el(
        'button',
        {
          class: `mb-mission ${st.cls}${k === picked ? ' on' : ''}`,
          type: 'button',
          role: 'option',
          'aria-selected': String(k === picked),
          'aria-label': `${body}, ${st.text}`,
          title: st.why ?? `${body} · ${st.text}`,
        },
        el('span', { class: 'mb-emoji', text: MISSIONS[k].emoji }),
        el('span', { class: 'mb-mname', text: body }),
      );
      chip.disabled = !this.pickable(k);
      chip.onclick = () => {
        this.customKind = k;
        this.render();
      };
      chips.append(chip);
    }
    return chips;
  }

  /** What mission k is: what it brings, where it goes, how long it takes, and the odds. */
  private missionAbout(k: MissionKind): HTMLElement[] {
    const m = MISSIONS[k];
    const fail = m.kit !== undefined ? 0 : (this.state.space?.failChance ?? 0); // (a Base Building rocket never fails)
    const over = isPlanetKind(k) && this.finished(k); // (nothing more to send: nothing more about flying there)
    const facts = over ? [m.where] : [m.where, copy.moonPanel.missionAbout.getThere(fmtDuration(flightMsAt(k, this.now()) / MISSION_SPEED))];
    if (isPlanetKind(k) && !over) {
      const far = planetKm(planetOf(k), this.now());
      facts.splice(
        1,
        0,
        far < 1e6 ? copy.moonPanel.missionAbout.kmAway(Math.round(far / 1000) * 1000) : copy.moonPanel.missionAbout.millionKmAway(Math.round(far / 1e6)),
      );
    }
    if (m.stayMs !== null && m.homeMs)
      facts.push(copy.moonPanel.missionAbout.backAfterLiftoff(fmtDuration((m.flightMs + m.stayMs + m.homeMs) / MISSION_SPEED)));
    // its science for the world's research: the first time it makes it (a lander's, its city's first landing only; a
    // repeatable one's, every flight)
    const sci = (this.state.space?.nextScience?.[k] ?? m.science).toLocaleString('en-US');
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
                    ? copy.moonPanel.missionAbout.scienceForWorldsResearch(sci, Math.round((1 - REPEAT_SCIENCE) * 100))
                    : this.done(k)
                      ? copy.moonPanel.missionAbout.scienceEarnedForWorldsResearch(sci)
                      : copy.moonPanel.missionAbout.scienceForResearch(sci),
            }),
          ];
    return [
      el('h3', { class: 'mb-mtitle', text: `${m.emoji} ${m.name}` }),
      el('p', { text: `${m.does}.` }),
      ...(k === 'venus' ? this.venusWork() : []),
      ...(k === 'marsrover' ? this.marsWork() : []),
      ...(k === 'marscargo' ? this.marsCargo() : []),
      ...this.marsKit(k),
      ...(k === 'marscrew' ? this.crewFuel() : []),
      ...science,
      el('p', { class: 'muted small', text: facts.join(' · ') }),
      ...(k === 'lander' || over
        ? []
        : [
            el('p', {
              class: 'muted small',
              text: copy.moonPanel.missionAbout.aboutLaunchesFailOnWay(Math.round(fail * 100), m.crew),
            }),
          ]),
    ];
  }

  /** The Mars cargo rocket's manifest (MARS_BASE), or the crew rocket's cargo (`crew`: MARS_CREW_CARGO): machines,
   *  modules, cable and supplies, by the Moon's names, each with its weight and stepper; the payload left. */
  private marsCargo(crew = false): HTMLElement[] {
    const W = crew ? MARS_CREW_CARGO : MARS_BASE,
      pack = crew ? this.marsCrewPack : this.marsPack;
    const used = manifestTonnes(pack, 0, W),
      left = W.payloadT - used;
    const set = (id: CargoId, n: number): void => {
      const next = Object.fromEntries(Object.entries({ ...pack, [id]: n }).filter(([, k]) => k)) as Manifest;
      if (crew) this.marsCrewPack = next;
      else this.marsPack = next;
      this.render();
    };
    const M = copy.marsBase.manifest;
    // (goods by the kg, a packing step at a time, up to Mars's cap: free from the Earth, or from the city's stock. The
    // count by the tonne, as the weight beside it: kg don't fit)
    const row = (id: CargoId, about: string): HTMLElement => {
      const good = isGoodId(id) ? goodOn(id, W) : null,
        step = good?.packStep ?? 1;
      const t = manifestTonnes({ [id]: step }, 0, W),
        n = pack[id] ?? 0,
        max = good?.landerMax ?? Infinity;
      // (one its city hasn't unlocked yet: marsmilestone.ts MARS_PEOPLE)
      const lock = marsModuleLock(id, this.state.stats?.unlocked ?? []);
      if (lock) {
        const r = this.row(
          marsThumb(id),
          cargoLabel(id),
          `🔒 ${lock.name}`,
          tonnes(t),
          el('span', { class: 'mb-step muted mb-lock', text: '🔒', title: lock.unlock }),
          ' sent',
        );
        r.title = lock.unlock;
        return r;
      }
      return this.row(
        marsThumb(id),
        cargoLabel(id),
        [about, W.prices[id] ? money(W.prices[id]) : ''].filter(Boolean).join(' · '),
        tonnes(t),
        this.stepper(
          n,
          cargoLabel(id),
          { less: n > 0, more: t <= left + 1e-9 && n + step <= max },
          (k) => set(id, k),
          step,
          isGoodId(id) ? (k) => String(goodTonnes(id, k)) : undefined,
        ),
      );
    };
    return [
      el(
        'div',
        { class: 'mb-sect' },
        el('h3', { text: crew ? M.cargo : M.payload }),
        el('span', { class: 'muted small', text: `${tonnes(used)} / ${tonnes(W.payloadT)}` }),
      ),
      el('div', { class: 'mb-sect' }, el('h3', { text: M.machines })),
      ...W.machines.map((id) => row(id, '')),
      el('div', { class: 'mb-sect' }, el('h3', { text: M.modules })),
      ...cargoIdsOf(W)
        .filter(isModuleId)
        .map((id) => {
          const d = defOf(id, W),
            kw = id === 'solar' ? 0 : moduleKw(id, moduleMinWorkers(id, W), W);
          return row(id, [M.size(d.w, d.h), kw ? M.kw(kw) : ''].filter(Boolean).join(' · '));
        }),
      row('cable', ''),
      el('div', { class: 'mb-sect' }, el('h3', { text: M.supplies })),
      ...W.goods.map((id) => row(id, MATERIALS.has(id) ? copy.market.inStock(GOODS[id].fmt(cityStock(this.state.stats, id))) : '')),
    ];
  }
  /** A Base Building rocket's fixed load (missionKit): what it carries, its weight, and the payload. */
  private marsKit(k: MissionKind): HTMLElement[] {
    const W = MARS_BASE,
      kit = missionKit(k);
    if (!kit) return [];
    const M = copy.marsBase.manifest;
    return [
      el(
        'div',
        { class: 'mb-sect' },
        el('h3', { text: M.payload }),
        el('span', { class: 'muted small', text: `${tonnes(manifestTonnes(kit, 0, W))} / ${tonnes(W.payloadT)}` }),
      ),
      ...cargoIdsOf(W)
        .filter((id) => kit[id])
        .map((id) => {
          const n = kit[id]!;
          return this.row(
            marsThumb(id),
            cargoLabel(id),
            '',
            tonnes(manifestTonnes({ [id]: n }, 0, W)),
            el('span', { class: 'mb-count', text: `× ${isGoodId(id) ? goodTonnes(id, n) : n}` }),
          );
        }),
    ];
  }
  /** The crew rocket: its seats; the fuel to fly everyone home (on Mars, on the way, aboard) against what my base's
   *  tanks hold; room in powered habitats. */
  private crewFuel(): HTMLElement[] {
    const B = copy.marsBase.panel,
      M = copy.marsBase.manifest;
    const n = this.crewNeeds();
    const brings = crewSupplies(this.marsSeats, MARS_BASE.crewSupplyDays);
    const line = (name: string, held: number, need: number, kg = true): HTMLElement =>
      el(
        'div',
        { class: 'mb-fuel' },
        el('span', { text: name }),
        el('span', { class: held >= need ? 'ok' : 'muted', text: kg ? B.kg(Math.floor(held), need) : B.of(held, need) }),
      );
    return [
      el(
        'div',
        { class: 'mb-crew' },
        el('span', { text: M.seats }),
        this.stepper(
          this.marsSeats,
          M.seats,
          { less: this.marsSeats > 1, more: this.marsSeats < MARS_BASE.crewSeats },
          (n) => ((this.marsSeats = Math.max(1, n)), this.render()),
        ),
      ),
      // (the days of supplies it brings them, free, besides its cargo)
      el('div', { class: 'mb-sect' }, el('h3', { text: M.crewSupplies(MARS_BASE.crewSupplyDays) })),
      ...(['water', 'oxygen', 'food'] as const).map((id) =>
        el('div', { class: 'mb-fuel' }, el('span', { text: cargoLabel(id) }), el('span', { class: 'muted', text: M.kg(brings[id]) })),
      ),
      el('div', { class: 'mb-sect' }, el('h3', { text: M.fuel })),
      line(B.methane, ...n.methane),
      line(B.oxygen, ...n.oxygen),
      el('div', { class: 'mb-sect' }, el('h3', { text: M.room })),
      line(MODULES.habitat.name, ...n.room, false),
      ...this.marsCargo(true),
    ];
  }
  /** What the crew rocket needs, held and needed: the fuel to fly everyone home (on Mars, on the way, aboard) in my
   *  base's tanks (kg), and room in its powered habitats. */
  private crewNeeds(): Record<'methane' | 'oxygen' | 'room', [number, number]> {
    const base = this.state.myBase;
    // (the Earth's pages hear of my base once asked: then as it changes)
    if (!base && !this.askedBase) this.askedBase = this.actions.askMarsBase();
    const s = base?.life?.stocks,
      f = MARS_BASE.returnFuel!;
    const all = (base?.crew ?? 0) + (base?.crewComing ?? 0) + this.marsSeats;
    return {
      methane: [s ? stockOf(s, 'methane') : 0, f.methane * all],
      oxygen: [base?.life ? inTanks(base.life, 'oxygen') : 0, f.oxygen * all],
      room: [base?.life?.room ?? 0, all],
    };
  }
  /** The crew rocket's figures in a line, for its lock's tooltip. */
  private crewHave(): string {
    const B = copy.marsBase.panel,
      n = this.crewNeeds();
    const kg = ([held, need]: [number, number]): string => B.kg(Math.floor(held), need);
    return copy.marsBase.milestone.have(kg(n.methane), kg(n.oxygen), B.of(...n.room));
  }

  /** What stops mission k, and its Launch button. */
  private missionFooter(k: MissionKind): HTMLElement[] {
    if (isPlanetKind(k) && this.finished(k)) return []; // (its probe there, or the last lander sent)
    if (k === 'marsrover' && this.roverMark()) return []; // (one rover a city: no price while it has one)
    const m = MISSIONS[k];
    const cargo = k === 'marscargo',
      crew = k === 'marscrew';
    let why = this.state.space ? (this.state.space.cant[k] ?? null) : copy.moonPanel.missionFooter.askingMissionControl;
    // (the cargo rocket: the server says whether one can go at all; what is packed, here. The crew rocket's cargo too,
    // if it has any)
    if (cargo && !why) why = checkManifest(this.marsPack, 0, () => false, MARS_BASE);
    if (crew && !why && manifestCount(this.marsCrewPack, MARS_CREW_CARGO)) why = checkManifest(this.marsCrewPack, 0, () => false, MARS_CREW_CARGO);
    // (the materials aboard, the steel with the rocket's own)
    const pack = cargo ? this.marsPack : crew ? this.marsCrewPack : {},
      steel = LAUNCH_STEEL_T + (pack.steel ?? 0);
    if (!why && pack.steel && cityStock(this.state.stats, 'steel') < steel) why = copy.market.launchNeedsSteel(GOODS.steel.fmt(steel));
    if (!why && (pack.glass ?? 0) > cityStock(this.state.stats, 'glass')) why = copy.market.notInStock;
    const mine = this.underWay(k);
    const toFly = !(mine && m.satellite) && !this.finished(k);
    const out: HTMLElement[] = toFly ? this.waitLine() : [];
    if (why && toFly) out.push(el('p', { class: 'mb-why', text: `⚠ ${why}` }));
    const price = cargo ? manifestPrice(this.marsPack, MARS_BASE) : crew ? manifestPrice(this.marsCrewPack, MARS_CREW_CARGO) : missionPrice(k);
    const go = el('button', { class: 'btn primary mb-go', type: 'button' }, copy.moonPanel.missionFooter.launch(money(price)));
    go.disabled = !!why || !!this.waiting;
    go.title = why ?? (this.waiting || copy.moonPanel.missionFooter.getThere(m.name, fmtDuration(flightMsAt(k, this.now()) / MISSION_SPEED)));
    // (launched: the panel gets out of the way, to watch it go)
    go.onclick = () => {
      if (k !== 'lander' && this.actions.launchMission(k, cargo ? this.marsPack : crew ? this.marsCrewPack : undefined, crew ? this.marsSeats : undefined)) {
        if (cargo) this.marsPack = {};
        if (crew) this.marsCrewPack = {};
        this.tab = 'active';
        this.panels.close(this.root);
      }
    };
    out.push(...(toFly ? [this.steelLine(pack.steel)] : []), el('div', { class: 'mb-row' }, go));
    return out;
  }
  /** The steel a launch takes (`packed`: aboard too), and what the city has. */
  private steelLine(packed = 0): HTMLElement {
    return el('p', {
      class: 'muted small',
      text: copy.market.launchSteel(GOODS.steel.fmt(LAUNCH_STEEL_T + packed), GOODS.steel.fmt(this.state.stats?.made?.steel?.t ?? 0)),
    });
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
    const toMars = f.kind === 'mars' || f.kind === 'marsrover' || f.kind === 'marscargo' || f.kind === 'marscrew';
    if (stage === 'up') {
      head = toMars
        ? copy.moonPanel.flightCard.onWayMars
        : f.kind === 'sunprobe' && now >= climbEnd(f)
          ? copy.moonPanel.flightCard.onWaySun
          : isPlanetKind(f.kind)
            ? copy.moonPanel.flightCard.onWayVenus
            : copy.moonPanel.flightCard.climbingOrbit;
      line = toMars
        ? copy.moonPanel.flightCard.reachesMarsIn(fmtDuration(f.arriveAt - now))
        : f.kind === 'venus' || f.kind === 'venusprobe'
          ? copy.moonPanel.flightCard.reachesVenusIn(fmtDuration(f.arriveAt - now))
          : f.kind === 'sunprobe'
            ? copy.moonPanel.flightCard.reachesPlaceIn(fmtDuration(f.arriveAt - now))
            : copy.moonPanel.flightCard.inOrbitIn(fmtDuration(f.arriveAt - now));
    } else if (stage === 'there' && m.satellite) {
      // (at work for good: no bar)
      from = to = f.arriveAt;
      head =
        f.kind === 'mars'
          ? copy.moonPanel.flightCard.roundMars
          : f.kind === 'venusprobe'
            ? copy.moonPanel.flightCard.roundVenus
            : f.kind === 'sunprobe'
              ? copy.moonPanel.flightCard.atWorkSun
              : copy.moonPanel.flightCard.inOrbitAtWork;
      line =
        f.kind === 'venusprobe'
          ? copy.moonPanel.flightCard.atVenusFor(fmtDuration(now - f.arriveAt))
          : f.kind === 'sunprobe'
            ? copy.moonPanel.flightCard.upFor(fmtDuration(now - f.arriveAt))
            : copy.moonPanel.flightCard.atMarsUpFor(f.kind === 'mars', fmtDuration(now - f.arriveAt));
    } else if (stage === 'there' && f.kind === 'marsrover' && f.marsLand) {
      // (Land here sent: on its way down)
      from = f.arriveAt;
      to = f.marsLand.down;
      head = copy.moonPanel.flightCard.roundMars;
      line = copy.space.card.touchdownIn(fmtDuration(Math.max(0, f.marsLand.down - now)));
    } else if (stage === 'there' && f.kind === 'marsrover') {
      // (in orbit till I pick where it lands)
      from = to = f.arriveAt;
      head = copy.moonPanel.flightCard.roundMars;
      line = copy.marsRover.panel.pickSpot;
    } else if (stage === 'there' && (f.kind === 'marscargo' || f.kind === 'marscrew') && f.marsLand) {
      from = f.arriveAt;
      to = f.marsLand.down;
      head = copy.moonPanel.flightCard.roundMars;
      line = copy.space.card.touchdownIn(fmtDuration(Math.max(0, f.marsLand.down - now)));
    } else if (stage === 'there' && (f.kind === 'marscargo' || f.kind === 'marscrew')) {
      from = to = f.arriveAt;
      head = copy.moonPanel.flightCard.roundMars;
      line = copy.marsBase.panel.pickLanding;
    } else if (stage === 'there' && f.kind === 'venus') {
      from = to = f.arriveAt;
      head = copy.moonPanel.flightCard.shipRoundVenus;
      line = copy.venusMissions.panel.left(this.state.myVenus?.ship?.landers ?? 0);
    } else if (stage === 'there') {
      from = f.arriveAt;
      to = f.leaveAt ?? f.arriveAt;
      head = f.kind === 'probe' ? copy.moonPanel.flightCard.inOrbitBeeping : copy.moonPanel.flightCard.inOrbitOnly;
      line = f.kind === 'probe' ? copy.moonPanel.flightCard.burnsUpIn(fmtDuration(to - now)) : copy.moonPanel.flightCard.leavesForHomeIn(fmtDuration(to - now));
    } else {
      from = f.leaveAt ?? f.arriveAt;
      to = f.endAt ?? from;
      head = copy.moonPanel.flightCard.comingHome;
      line = copy.moonPanel.flightCard.splashdownIn(fmtDuration(to - now));
    }
    // (a research probe: there or on its way, as the Mars probe)
    if (m.researchOnly && f.kind !== 'mars' && isPlanetKind(f.kind)) {
      const body = bodyInText(planetOf(f.kind)),
        c = copy.moonPanel.flightCard;
      [head, line] =
        stage === 'up'
          ? [c.onWayTo(body), c.reachesIn(body, fmtDuration(f.arriveAt - now))]
          : [c.roundAtWork(body), c.atFor(body, fmtDuration(now - f.arriveAt))];
    }
    const pct = Math.max(0, Math.min(100, ((now - from) / Math.max(1, to - from)) * 100));
    return el(
      'div',
      { class: `mb-flight${stage === 'home' ? ' home' : ''}` },
      el('div', { class: 'mb-flight-head' }, el('strong', { text: `${m.emoji} ${m.name}` }), el('span', { class: 'muted', text: line })),
      ...flightBar(pct),
      el('div', { class: 'muted small', text: copy.moonPanel.flightCard.crewAboard(head[0].toUpperCase(), head.slice(1), f.crew) }),
    );
  }

  /** A lander on its way, there or home. */
  private flight(m: FlightInfo): HTMLElement {
    if (m.rescue) return this.rescueFlight(m);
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
          el('strong', { text: copy.moonPanel.flight.landerLander(m.n, PHASE_NAMES[f.phase]) }),
          el('span', { class: 'muted', text: copy.moonPanel.flight.splashdownIn(fmtDuration(m.arriveAt - now)) }),
        ),
        ...flightBar(pct),
        el('div', {
          class: 'muted small',
          text: copy.moonPanel.flight.crewAboardEmptyKmFrom(
            m.crew,
            shownHe3(m.goods?.he3) ? fmtHe3(shownHe3(m.goods?.he3)) : null,
            Math.round(f.km),
            f.kmS.toFixed(2),
          ),
        }),
      );
    return el(
      'div',
      { class: 'mb-flight' },
      el(
        'div',
        { class: 'mb-flight-head' },
        el('strong', { text: copy.moonPanel.flight.lander(m.n, PHASE_NAMES[f.phase]) }),
        el('span', {
          class: 'muted',
          text: waiting
            ? copy.moonPanel.flight.waiting
            : m.cx === null
              ? copy.moonPanel.flight.atMoonIn(fmtDuration(arrivesAt(m) - now))
              : copy.moonPanel.flight.landsIn(fmtDuration(m.arriveAt - now)),
        }),
      ),
      ...flightBar(pct),
      el('div', {
        class: 'muted small',
        text: waiting ? copy.moonPanel.flight.orbitingMoon : copy.moonPanel.flight.kmFromEarthKmS(Math.round(f.km), f.kmS.toFixed(2), m.crew),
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
          text: copy.moonPanel.site.noLandingPadAtYour(Math.round(BARE_CRASH_ODDS * 4)),
        }),
      ];
    if (b && b.cx !== null)
      return [
        el('p', {
          class: 'mb-site muted',
          text: copy.moonPanel.site.landsOnFreePadAt(b.cx, b.cy, b.life?.padsFree ?? 0, b.crew),
        }),
      ];
    return [
      el('p', { class: 'mb-site muted', text: copy.moonPanel.site.yourFirstLanderOrbitsMoon }),
      ...(b || this.pack.pad ? [] : [el('p', { class: 'mb-site muted', text: copy.moonPanel.site.eachLanderAfterItNeeds })]),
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
    return tracked ? copy.moonPanel.landsIn.afterLiftoffTracked(t, Math.round((1 - TRACKED_TRIP) * 100)) : copy.moonPanel.landsIn.afterLiftoff(t);
  }

  /** a − n + control */
  private stepper(
    n: number,
    what: string,
    can: { less: boolean; more: boolean },
    set: (n: number) => void,
    step = 1,
    show: (n: number) => string = String,
  ): HTMLElement {
    const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': copy.moonPanel.stepper.less(what, step) }, '−');
    const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': copy.moonPanel.stepper.more(what, step) }, '+');
    minus.disabled = !can.less;
    plus.disabled = !can.more;
    minus.onclick = () => set(Math.max(0, n - step));
    plus.onclick = () => set(n + step);
    return el('span', { class: 'mb-step' }, minus, el('span', { class: `mb-n${n ? ' on' : ''}`, text: show(n) }), plus);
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
    const left = PAYLOAD_PER_LAUNCH - manifestTonnes(this.pack, this.crew);
    const fits = (t: number): boolean => t <= left + 1e-9;
    const out: HTMLElement[] = [];

    // (no ready-made loads: working out what a base needs is the game)
    const presets = el('div', { class: 'mb-presets' });
    if (manifestTonnes(this.pack, this.crew)) {
      const clear = el('button', { class: 'btn ghost', type: 'button' }, copy.moonPanel.cargo.clear);
      clear.onclick = () => ((this.pack = {}), (this.crew = 0), this.render());
      presets.append(clear);
    }

    // crew: the seats (those too heavy to fill off)
    const seats = el('span', { class: 'mb-seats' });
    for (let i = 0; i < LANDER_SEATS; i++) {
      const s = el(
        'button',
        {
          class: `mb-seat${i < this.crew ? ' on' : ''}`,
          type: 'button',
          title: copy.moonPanel.cargo.crew(i + 1),
          'aria-label': copy.moonPanel.cargo.crew(i + 1),
        },
        '🧑‍🚀',
      );
      s.disabled = !fits((i + 1 - this.crew) * CREW_TONNES);
      s.onclick = () => ((this.crew = this.crew === i + 1 ? i : i + 1), this.render());
      seats.append(s);
    }
    out.push(
      el(
        'div',
        { class: 'mb-sect' },
        el('h3', { text: copy.moonPanel.cargo.crewTitle }),
        el('span', { class: 'muted small', text: copy.moonPanel.cargo.kgEach(Math.round(CREW_TONNES * 1000)) }),
      ),
      el(
        'div',
        { class: 'mb-crew' },
        seats,
        el('span', { class: 'muted', text: copy.moonPanel.cargo.of(this.crew, LANDER_SEATS) }),
        this.stepper(
          this.crew,
          copy.moonPanel.cargo.crewTitle,
          { less: this.crew > 0, more: fits(CREW_TONNES) && this.crew < LANDER_SEATS },
          (n) => ((this.crew = n), this.render()),
        ),
      ),
    );
    if (presets.childElementCount) out.splice(0, 0, presets);

    // goods: the base's supplies (those free on the Earth, and the city's hydrogen), then the city's helium 3, each as
    // far as the base has room for it (goods.ts)
    const crewFor = Math.max(1, this.crew || LANDER_SEATS);
    out.push(el('div', { class: 'mb-sect' }, el('h3', { text: copy.moonPanel.cargo.supplies })));
    const base = this.state.myMoonBase ?? null;
    for (const id of SPACE_GOOD_IDS) {
      const good = GOODS[id],
        n = this.pack[id] ?? 0,
        have = good.free ? Infinity : Math.floor(cityStock(this.state.stats, id) + 1e-6);
      if (!good.supply && have < 1 && !n) continue;
      const room = good.baseMax === undefined ? Infinity : Math.floor(good.baseMax - (base?.goodsHeld?.[id] ?? 0) + 1e-6);
      const most = Math.max(0, Math.min(have, room, good.landerMax));
      const use = SUPPLY_USE[id as SupplyId];
      const about = !use
        ? ''
        : id === 'hydrogen'
          ? copy.moonPanel.cargo.burnsWithOxygen(Math.round(good.landerMax * 8))
          : id === 'water'
            ? copy.moonPanel.cargo.waterForDays(
                crewFor,
                Math.round(good.landerMax / use.perDay / crewFor),
                Math.round(good.landerMax / (MODULES.hydroponics.workers * HYDRO_WATER_KG_DAY)),
              )
            : copy.moonPanel.cargo.crewForDays(crewFor, Math.round(good.landerMax / use.perDay / crewFor));
      out.push(
        this.row(
          el('span', { class: 'mb-icon', text: good.icon }),
          good.name,
          [about, good.free ? '' : copy.market.inStock(good.fmt(have))].filter(Boolean).join(' · '),
          `${good.supply ? good.landerMax : n} kg`,
          this.stepper(
            n,
            good.name,
            { less: n > 0, more: n < most && fits(Math.min(good.packStep, most - n) / 1000) },
            (k) => this.setPack(id, Math.min(k, most)),
            good.packStep,
          ),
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
        copy.moonPanel.cargo.connectsModulesThatDontTouch,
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
    out.push(
      el(
        'div',
        { class: 'mb-sect' },
        el('h3', { text: copy.moonPanel.cargo.modules }),
        el('span', { class: 'muted small', text: copy.moonPanel.cargo.youPlaceThemAfterLanding }),
      ),
    );
    // (the extra lander last)
    for (const id of [...MODULE_IDS.filter((q) => q !== 'lander'), 'lander' as const]) {
      const m = MODULES[id];
      const name = cargoName(id);
      // (one waiting on research is kept out of sight: the helium 3 mine)
      if (!m.packable || (m.tech && !hasTech(m.tech, this.state.science?.pool ?? 0))) continue;
      const n = this.pack[id] ?? 0;
      const about = [
        m.blurb,
        id === 'solar' ? copy.moonPanel.cargo.kwByDay(SOLAR_KW) : m.kw ? `${m.kw} kW${m.workers > 1 ? ' a worker' : ''}` : '',
        workersText(m.workers, moduleMinWorkers(id)),
      ]
        .filter(Boolean)
        .join(' · ');
      // (the ice mine waits for the base's rover to find ice: rover.ts)
      const iceLocked = id === 'icemine' && !this.state.myMoonBase?.ice;
      const ctl = iceLocked
        ? el('span', { class: 'mb-step muted mb-lock', text: '🔒', title: ICE_LOCK })
        : m.unique && this.has(id)
          ? el('span', { class: 'mb-step muted', text: copy.moonPanel.cargo.alreadyThere })
          : this.stepper(n, name, { less: n > 0, more: !(m.unique && n >= 1) && fits(m.tonnes) }, (k) => this.setPack(id, k));
      const r = this.row(
        thumb(id),
        name,
        iceLocked ? `🔒 ${ICE_LOCK}` : about,
        tonnes(m.tonnes),
        ctl,
        m.unique && this.has(id) ? ' sent' : iceLocked ? ' sent' : '',
      );
      r.title = iceLocked ? copy.moonPanel.cargo.roverGarageWithPowerAnd(name, ICE_LOCK) : copy.moonPanel.cargo.tiles(name, m.blurb, m.w, m.h);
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
    return room === 0 ? copy.moonPanel.crewProblem.crewNeedsHabitat : copy.moonPanel.crewProblem.yourHabitatsHaveRoomFor(room);
  }

  /** The payload, what stops the launch, and the Launch button. */
  private footer(): HTMLElement[] {
    const t = manifestTonnes(this.pack, this.crew);
    const full = t >= PAYLOAD_PER_LAUNCH - 1e-9;
    const out: HTMLElement[] = [
      el(
        'div',
        { class: 'mb-load' },
        el('span', { text: copy.moonPanel.footer.payload }),
        el('span', { class: full ? 'warn' : '', text: `${tonnes(t)} / ${tonnes(PAYLOAD_PER_LAUNCH)}` }),
      ),
      el('div', { class: 'mb-bar big' }, el('div', { class: `mb-fill${full ? ' warn' : ''}`, style: `width:${((t / PAYLOAD_PER_LAUNCH) * 100).toFixed(1)}%` })),
    ];
    const why = this.state.cantLaunch;
    const bad =
      checkManifest(this.pack, this.crew, (id) => this.has(id)) ??
      (this.state.myMoonBase ? null : checkFirstLander(this.pack, this.crew)) ??
      this.crewProblem();
    out.push(this.steelLine(), ...this.waitLine());
    if (why) out.push(el('p', { class: 'mb-why', text: `⚠ ${why}` }));
    else if (bad) out.push(el('p', { class: 'mb-hint muted', text: bad }));
    const go = el('button', { class: 'btn primary mb-go', type: 'button' }, copy.moonPanel.footer.launch(money(LAUNCH_COST)));
    go.disabled = !!why || !!bad || !!this.waiting;
    go.title = why ?? bad ?? (this.waiting || copy.moonPanel.footer.landerTouchesDown(this.landsIn()));
    go.onclick = () => {
      if (this.actions.launch(this.pack, this.crew)) {
        this.pack = {};
        this.crew = 0;
        this.tab = 'active';
        this.panels.close(this.root);
      }
    };
    // (to the Moon, but from it)
    out.push(
      el(
        'div',
        { class: 'mb-row' },
        go,
        ...(this.state.baseHere ? [] : [worldLink(el('a', { class: 'btn', title: copy.moonPanel.footer.moonsPage }, copy.moonPanel.footer.moon), 'moon')]),
      ),
    );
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
const kwNum = (n: number): string => `${+n.toFixed(1)}`;

/** "2 modules without power" */
const unpowered = (n: number): string => copy.moonPanel.unpowered.moduleSWithoutPower(n);

/** How the base is doing, in a line: the panel's headline and the top bar button's badge. */
export function baseVerdict(
  life: MoonLife | null,
  stranded: { resource: Resource; until: number } | null,
  now: number,
  standby = true,
): { text: string; level: 'ok' | 'warn' | 'bad' | 'idle' } {
  if (stranded)
    return {
      text: copy.moonPanel.baseVerdict.out(RESOURCE_NAMES[stranded.resource].toLowerCase(), fmtDuration(stranded.until - now)),
      level: 'bad',
    };
  if (!life) return { text: copy.moonPanel.baseVerdict.notLandedYet, level: 'idle' };
  if (life.crew === 0 && standby) return { text: copy.moonPanel.baseVerdict.onStandby, level: 'idle' };
  const r = life.runsOut;
  if (!r) {
    // (no crisis, but crew living in a lander can't work)
    const lander = landerLine(life);
    if (lander) return { text: `⚠ ${lander.text}`, level: 'warn' };
    return { text: copy.moonPanel.baseVerdict.suppliesOk, level: 'ok' };
  }
  const left = r.at - now;
  const seats = life.seats ?? life.landers * LANDER_SEATS;
  const what = copy.moonPanel.baseVerdict.runs(RESOURCE_NAMES[r.resource]);
  return { text: copy.moonPanel.baseVerdict.outIn(what, fmtDuration(left), life.crew - seats), level: left < 48 * 3_600_000 ? 'bad' : 'warn' };
}

/** On the Moon: my base's panel (its life: stocks, power, crew, the modules' switches). */
export class BasePanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** the landing pad their row opened last: its next click goes on from there (moonwork.ts rowOpens) */
  private lastPad: { x: number; y: number } | null = null;
  private readonly head: HTMLElement;
  /** the world's own part, under the base's state and over its modules (Mars': marspanel.ts baseSection) */
  extra: () => HTMLElement[] = () => [];
  /** it opened (UI: a panel in the same place closes) */
  onOpen: () => void = () => {};

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
    /** fly to a module and open its dialog */
    private readonly openModule: (m: MoonModuleInfo) => void,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: copy.moonPanel.basePanel.close }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.body = el('div', { class: 'mb-body' });
    this.head = el('h2', { text: copy.moonPanel.basePanel.moonBase });
    this.root = el('div', { id: 'basePanel', class: 'panel card mb-panel hidden' }, close, this.head, this.body);
    this.panels.register(this.root);
    state.on('moon', () => this.render());
    state.on('mars', () => this.render());
    state.on('flares', () => this.render());
  }

  private now(): number {
    return Date.now() + this.state.serverOffset;
  }

  toggle(): void {
    // (none on Mars for now, Dec 22, the user: "i want people to interact with the buildings and not off a dialog":
    // the map goes to the base)
    if (this.offOnMars()) {
      this.panels.close(this.root);
      return goToWorld('mars', true);
    }
    if (this.panels.toggle(this.root)) {
      this.onOpen();
      if (this.state.here.world === 'mars') this.actions.askMarsBase();
      else this.actions.askMoonBase();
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

  /** Mars has no Base panel for now (toggle): its parts stay, for when it's back. */
  private offOnMars(): boolean {
    return this.state.here.world === 'mars';
  }
  /** Draw it again, if open. */
  render(): void {
    if (this.root.classList.contains('hidden')) return;
    if (this.offOnMars()) return this.panels.close(this.root);
    const b = this.state.baseShown;
    const life = b?.life ?? null;
    this.head.textContent = this.state.here.world === 'mars' ? copy.marsBase.panel.title : copy.moonPanel.basePanel.moonBase;
    const extra = this.extra();
    if ((!b || !life) && extra.length) {
      // (Mars before its first cargo is down: the rockets, the machines)
      this.body.replaceChildren(...extra);
      return;
    }
    if (!b || !life) {
      this.body.replaceChildren(
        el('p', { class: 'muted', text: b === undefined ? copy.moonPanel.basePanel.askingMissionControl : copy.moonPanel.basePanel.yourBaseIsntOnMoon }),
      );
      return;
    }
    const now = this.now();
    const mars = this.state.here.world === 'mars';
    const v = baseVerdict(life, b.stranded, now, !mars);
    const parts: HTMLElement[] = [el('p', { class: `mb-verdict ${v.level}`, text: v.text })];
    const sun = life.sunChange;
    const P = copy.moonPanel.basePanel;
    parts.push(
      el('p', {
        class: 'muted',
        text: (mars ? P.marsDayNightSunrise : P.lunarDayLunarNightSunrise)(life.sunUp, sun.sunUp, fmtDuration(sun.at - now)),
      }),
    );
    // solar storms: the one coming or on, and the crew's doses
    const storm = life.crew > 0 ? stormLine(this.state, mars ? 'mars' : 'earth') : null;
    if (storm) parts.push(el('p', { class: `mb-storm${storm.on ? ' on' : ''}`, text: storm.text }));
    if (storm?.on) for (const text of stormCrew(life)) parts.push(el('p', { class: 'mb-dose mb-rad', text }));
    if (life.dose?.some((d) => d > 0)) parts.push(el('p', { class: 'mb-dose', text: copy.moonPanel.basePanel.dose(life.dose.join(' · '), DOSE_LIMIT) }));
    if (life.grounded) parts.push(el('p', { class: 'mb-dose bad', text: copy.moonPanel.basePanel.grounded(life.grounded) }));
    if (b.lost > 0) parts.push(el('p', { class: 'muted', text: copy.moonPanel.basePanel.inMemoryCrewLostHere(b.lost) }));
    // the search for ice (rover.ts) and the rover: the find, and the rover while a garage stands (Mars': the survey's)
    const rv = roverStatus(b, life, now);
    if (b.ice && rv.text !== iceStatus(b).text) {
      const ice = iceStatus(b);
      parts.push(el('p', { class: 'mb-rover ok', text: `${ice.icon} ${ice.text}` }));
    }
    if (!mars) parts.push(el('p', { class: `mb-rover ${rv.level}`, text: `${rv.icon} ${rv.text}` }));
    const finds = surveyLine(b.survey);
    if (finds) parts.push(el('p', { class: 'mb-rover ok', text: copy.moonPanel.basePanel.roverFinds(finds) }));
    // (as the Earth's top bar says of buildings with no power: they don't work until a power line reaches them)
    const dark = life.modules.filter((m) => m.state === 'dark');
    if (dark.length) {
      const go = el('button', { class: 'btn small', type: 'button', title: copy.moonPanel.basePanel.goFirstThemAndOpen }, copy.moonPanel.basePanel.goThere);
      go.onclick = () => this.openModule(dark[0]);
      parts.push(
        el(
          'div',
          { class: 'mb-dark' },
          el('p', {
            class: 'mb-why',
            text: copy.moonPanel.basePanel.itDoesntTheyDontWork(unpowered(dark.length), dark.length),
          }),
          go,
        ),
      );
    }

    // (hydroponics with no water left for them, now or soon)
    const bays = baysLine(life, (at) => fmtDuration(at - now));
    if (bays) {
      const bay = life.modules.find((m) => m.id === 'hydroponics' && m.state === 'dry') ?? life.modules.find((m) => m.id === 'hydroponics');
      const go = el('button', { class: 'btn small', type: 'button' }, copy.moonPanel.basePanel.goThere);
      if (bay) go.onclick = () => this.openModule(bay);
      parts.push(el('div', { class: 'mb-dark' }, el('p', { class: 'mb-why', text: `💧 ${bays}` }), ...(bay ? [go] : [])));
    }

    // (crew the habitats with power can't house: they live in the lander, and can't work)
    const lander = landerLine(life);
    if (lander) {
      // (the one its fix is about: landerLine)
      const habs = life.modules.filter((m) => m.id === 'habitat');
      const hab = (['shed', 'off', 'dark'] as const).map((s) => habs.find((m) => m.state === s)).find(Boolean);
      const go = el('button', { class: 'btn small', type: 'button', title: copy.moonPanel.basePanel.goHabitatAndOpenIt }, copy.moonPanel.basePanel.goThere);
      if (hab) go.onclick = () => this.openModule(hab);
      // (the headline says it when nothing worse is coming: then just what to do)
      const text = landerSays(lander, v.text);
      if (text) parts.push(el('div', { class: 'mb-dark' }, el('p', { class: 'mb-why', text: `🚀 ${text}.` }), ...(hab ? [go] : [])));
    }

    parts.push(...extra);
    // the modules (their supplies and power: the corner box; all of a module's controls: its dialog)
    parts.push(sect(copy.moonPanel.basePanel.modules, copy.moonPanel.basePanel.clickOneManageIt));
    const mods = life.modules.filter((m) => m.id !== 'lander' && m.id !== 'canister');
    if (mods.length === 0) parts.push(el('p', { class: 'muted', text: copy.moonPanel.basePanel.nothingBuiltYet }));
    // (the solar arrays in one row, the landing pads in another: moonwork.ts moduleRows)
    parts.push(el('div', { class: 'mb-mods' }, ...moduleRows(mods).map((r) => this.moduleRow(r, life)), ...this.canisterRows(life)));
    this.body.replaceChildren(...parts);
  }

  /** The supply canisters, a row for each stock they hold: how many, what's in them (a click opens the first). */
  private canisterRows(life: MoonLife): HTMLElement[] {
    const c = canistersOf(life.modules);
    return CRATE_HOLDS.filter((k) => c[k].n > 0).map((k) => {
      const first = life.modules.find((m) => m.id === 'canister' && m.contents === k)!;
      const inCans = inCanisters(k, life);
      const name = el(
        'button',
        { class: 'mb-open', type: 'button', title: copy.moonPanel.canisterRows.clickForFirstOnesDialog(MODULES.canister.name, MODULES.canister.blurb) },
        thumb('canister', canisterKind(k), this.state.here.world),
        el(
          'span',
          { class: 'mb-what' },
          el('span', { class: 'mb-name', text: copy.moonPanel.canisterRows.supplyCanisterS(c[k].n, k) }),
          el('span', {
            class: 'mb-state ok',
            text: copy.moonPanel.canisterRows.inThem(CANISTER_NAMES[k].icon, isCanisterHolds(k) ? kg(inCans) : tonnesOf(inCans)),
          }),
        ),
      );
      name.onclick = () => this.openModule(first);
      return el('div', { class: 'mb-mod running' }, name);
    });
  }

  /** A module: its picture, name and state (a click opens its dialog), its workers, and its on and night switches. The
   *  solar arrays: all in one row, "Solar array × 10", with what they make together and any trouble (a click opens the
   *  first with trouble, else the first). The landing pads too, with how many are free, parked on and coming in (each
   *  click opens the next with a lander parked). */
  private moduleRow(r: ModuleRow, life: MoonLife): HTMLElement {
    const m = r.open,
      n = r.members.length;
    const def = defOf(m.id, baseWorldHere(this.state));
    // (solar arrays and pads need no power or crew: what they do instead)
    const make = m.id === 'solar' ? arraysMake(r.members.filter((q) => !moduleTrouble(q))) : null;
    const dust = make?.lost ? ` · ${copy.moonPanel.moduleRow.dust(make.lost)}` : '';
    const sun = make
      ? life.sunUp
        ? { icon: '☀', text: copy.moonPanel.moduleRow.making(kw(make.kw)) + dust, level: 'ok' }
        : {
            icon: '🌑',
            text: (this.state.here.world === 'mars' ? copy.moonPanel.status.darkNight : copy.moonPanel.moduleRow.darkLunarNight) + dust,
            level: 'idle',
          }
      : null;
    const st = sun
      ? r.trouble
        ? { ...sun, text: `⚠ ${r.trouble} · ${sun.text}`, level: 'bad' }
        : sun
      : m.id === 'pad'
        ? {
            icon: '',
            text:
              n > 1
                ? padsLine(r.members)
                : m.lander === 'parked'
                  ? copy.moonPanel.moduleRow.landerParked
                  : m.lander === 'coming'
                    ? copy.moonPanel.moduleRow.landerComingIn
                    : copy.moonPanel.moduleRow.free,
            level: 'idle',
          }
        : m.id === 'tank'
          ? (({ icon, text, level }) => ({ icon: '', text: `${icon} ${text}`, level }))(tankStatus(m.holds as TankHolds | undefined, life))
          : m.id === 'store'
            ? (({ icon, text, level }) => ({ icon: '', text: `${icon} ${text}`, level }))(
                storeStatus(m.holds as StoreHolds | undefined, storeBase(this.state, life)),
              )
            : m.id === 'control'
              ? { icon: '', text: copy.moonPanel.moduleRow.notInUseYet, level: 'idle' }
              : def.kw || def.workers
                ? moduleStatus(m, life, this.state.here.world === 'mars')
                : { icon: '', text: '', level: 'idle' };
    const draw = def.kw && m.state === 'running' ? kw(moduleKw(m.id, Math.max(1, m.workers), baseWorldHere(this.state))) : '';
    // (what its workers make, for those that make something)
    const made = m.state === 'running' && m.workers && def.workers > 1 ? workOutput(m.id, m.workers, life.modules, m.rich).total : '';
    // (in a storm, its crew's doses)
    const doses = life.storm ? crewDose(m) : '';
    const name = el(
      'button',
      {
        class: 'mb-open',
        type: 'button',
        title:
          n > 1 && m.lander
            ? copy.moonPanel.moduleRow.clickForLander(def.name, def.blurb, r.members.filter((q) => q.lander === 'parked').length)
            : copy.moonPanel.moduleRow.clickForItsDialogDialog(def.name, def.blurb, n, r.trouble),
      },
      thumb(m.id, moduleKind(m.id), this.state.here.world),
      el(
        'span',
        { class: 'mb-what' },
        el('span', { class: 'mb-name' }, def.name, ...(n > 1 ? [el('span', { class: 'mb-count', text: ` × ${n}` })] : [])),
        el('span', { class: `mb-state ${st.level}`, text: [st.text, draw].filter(Boolean).join(' · ') }),
        ...(made ? [el('span', { class: 'mb-state mb-out', text: made })] : []),
        ...(doses ? [el('span', { class: 'mb-state mb-rad', text: doses })] : []),
      ),
    );
    name.onclick = () => {
      const to = rowOpens(r, this.lastPad);
      if (to.id === 'pad') this.lastPad = to;
      this.openModule(to);
    };
    const row = el('div', { class: `mb-mod ${m.state}` }, name);
    const ctl = el('div', { class: 'mb-switch' });
    if (def.workers) {
      const w = el(
        'span',
        { class: `mb-work${m.workers ? '' : ' none'}`, title: copy.moonPanel.moduleRow.atWork(m.workers, def.workers) },
        `👷 ${m.workers}/${def.workers}`,
      );
      ctl.append(w);
    }
    if (def.kw > 0) {
      const on = el(
        'button',
        {
          class: `btn small${m.on ? ' primary' : ''}`,
          type: 'button',
          'aria-pressed': String(m.on),
          title: m.on ? copy.moonPanel.moduleRow.switchItOff : copy.moonPanel.moduleRow.switchItOn,
        },
        m.on ? copy.moonPanel.moduleRow.on : copy.moonPanel.moduleRow.off,
      );
      on.onclick = () => this.actions.moonSwitch(m.x, m.y, { on: !m.on });
      const night = el(
        'button',
        {
          class: `btn small mb-nightbtn${m.night ? ' active' : ''}`,
          type: 'button',
          'aria-pressed': String(m.night),
          'aria-label': copy.moonPanel.moduleRow.runsAtNight,
          title: m.night ? copy.moonPanel.moduleRow.runsAtNightHelp : copy.moonPanel.moduleRow.offAtNight,
        },
        '🌙',
      );
      night.disabled = !m.on;
      night.onclick = () => this.actions.moonSwitch(m.x, m.y, { night: !m.night });
      // (an outside module: whether its crew work on through a solar storm)
      const works = m.storm === 'work';
      const storm = el(
        'button',
        {
          class: `btn small mb-nightbtn${works ? ' active' : ''}`,
          type: 'button',
          'aria-pressed': String(works),
          'aria-label': copy.moonPanel.moduleRow.worksInStorms,
          title: works ? copy.moonPanel.moduleRow.worksInStorms : copy.moonPanel.moduleRow.sheltersInStorms,
        },
        '☀',
      );
      storm.onclick = () => this.actions.moonSwitch(m.x, m.y, { storm: works ? 'shelter' : 'work' });
      // (a habitat: no night setting, its crew sleeps there)
      ctl.append(on, ...(m.id === 'habitat' ? [] : [night]), ...(m.storm ? [storm] : []));
    }
    row.append(ctl);
    return row;
  }
}

const SUPPLY_ICON: Record<keyof LifeStocks, string> = { water: '💧', oxygen: '🫧', food: '🥫', hydrogen: '🔋', he3: '⚛', methane: '🔥', kwh: '⚡' };

/** On the Moon, for a base's mayor: the base at a glance, always showing. Crew, landers, pads and the sun in the
 *  top bar; the supplies, power and how it's going in a box in the corner (a click there opens the Base panel). */
export class MoonHud {
  readonly stats: HTMLElement[];
  readonly box: HTMLElement;
  private readonly crew = stat('🧑‍🚀', copy.moonPanel.moonHud.crewRoomInHabitats);
  private readonly landers = stat('🚀', copy.moonPanel.moonHud.landersParked);
  private readonly pads = stat('🛬', copy.moonPanel.moonHud.landingPadsFree);
  private readonly sun = stat('☀', copy.moonPanel.moonHud.lunarDay);

  /** a click on the ⚡ line: the base's Energy panel (baseenergy.ts) */
  onEnergy: (() => void) | null = null;

  constructor(
    private readonly state: AppState,
    open: () => void,
  ) {
    this.stats = [this.crew.root, this.landers.root, this.pads.root, this.sun.root];
    this.box = el('div', { id: 'moonHud', class: 'panel mb-hud hidden', role: 'button', tabindex: '0', title: copy.moonPanel.moonHud.yourBase });
    this.box.onclick = open;
    state.on('moon', () => this.render());
    state.on('mars', () => this.render());
    state.on('world', () => this.render());
    state.on('flares', () => this.render());
    setInterval(() => this.render(), 15_000); // (the countdowns)
    this.render();
  }

  /** The ⚡ line opens the Energy panel (as Earth's power line), not the box's own. */
  private powerLine(line: HTMLElement): HTMLElement {
    const go = this.onEnergy;
    if (!go) return line;
    line.classList.add('clickable');
    line.setAttribute('role', 'button');
    line.tabIndex = 0;
    line.onclick = (e) => {
      e.stopPropagation();
      go();
    };
    line.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      e.stopPropagation();
      go();
    };
    return line;
  }

  render(): void {
    const b = this.state.baseHere;
    const life = b?.life ?? null;
    for (const s of this.stats) s.classList.toggle('hidden', !life);
    this.box.classList.toggle('hidden', !life);
    if (!b || !life) return;
    const now = Date.now() + this.state.serverOffset;
    const seats = life.seats ?? life.landers * LANDER_SEATS;
    const homeward = b.homeward.reduce((n, h) => n + h.crew, 0);
    const dark = life.modules.filter((m) => m.state === 'dark').length;
    const lander = landerLine(life);
    this.crew.set(
      copy.moonPanel.moonHud.inLanderIdle(life.crew, life.room, life.inLander, life.idle),
      copy.moonPanel.moonHud.crewRoomForInHabitats(life.crew, life.room, lander, life.idle, homeward),
      life.inLander ? 'bad' : life.crew === 0 || life.idle > 0 ? 'warn' : '',
    );
    this.landers.set(
      String(life.landers),
      copy.moonPanel.moonHud.landerSParked(life.landers, seats, life.crew, life.crew - seats),
      seats < life.crew ? 'bad' : '',
    );
    const mars = this.state.here.world === 'mars';
    this.pads.set(
      `${life.padsFree}/${life.pads}`,
      life.padsFree
        ? copy.moonPanel.moonHud.freeLandingPadS(life.padsFree, life.pads)
        : life.pads
          ? copy.moonPanel.moonHud.noFreeLandingPad
          : life.landers || b.inFlight.length || mars
            ? copy.moonPanel.moonHud.noLandingPad
            : copy.moonPanel.moonHud.noLandingPadCrashRisk(Math.round(1 / BARE_CRASH_ODDS)),
      life.padsFree ? '' : 'warn',
    );
    const left = fmtDuration(life.sunChange.at - now);
    this.sun.ico.textContent = life.sunUp ? '☀' : '🌑';
    const H = copy.moonPanel.moonHud;
    this.sun.set(left, life.sunUp ? (mars ? H.marsDaySunset : H.lunarDaySunset)(left) : (mars ? H.marsNight : H.lunarNight)(left), '');

    const v = baseVerdict(life, b.stranded, now, !mars);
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
          el('div', {
            class: `mb-fill${warn ? ' warn' : ''}`,
            style: `width:${stockOf(cap, k) > 0 ? Math.min(100, (stockOf(st, k) / stockOf(cap, k)) * 100).toFixed(1) : 0}%`,
          }),
        ),
        el('span', { class: 'mb-hud-val', text }),
        rateEl(life, k),
      );
    // (Mars: the crew's air apart from the oxygen held back for their flight home)
    const W = baseWorldHere(this.state),
      need = homeOxygen(life.crew, W),
      { air, home } = oxygenParts(st.oxygen, life.crew, W);
    const part = (name: string, title: string, have: number, of: number, warn: boolean, rate?: HTMLElement): HTMLElement =>
      el(
        'div',
        { class: 'mb-hud-row', title },
        el('span', { class: 'mb-hud-ico', text: SUPPLY_ICON.oxygen }),
        el(
          'div',
          { class: 'mb-hud-part' },
          el('span', { text: name }),
          el(
            'div',
            { class: 'mb-bar' },
            el('div', { class: `mb-fill${warn ? ' warn' : ''}`, style: `width:${of > 0 ? Math.min(100, (have / of) * 100).toFixed(1) : 0}%` }),
          ),
        ),
        el('span', { class: 'mb-hud-val', text: kg(have) }),
        ...(rate ? [rate] : []),
      );
    const oxygen = (): HTMLElement[] => {
      const H = copy.moonPanel.moonHud,
        most = Math.max(0, cap.oxygen - need);
      return [
        part(H.air, withRate(life, 'oxygen', H.airOf(kg(air), kg(most))), air, most, out === 'oxygen' || air < most * 0.15, rateEl(life, 'oxygen')),
        part(H.flightHome, H.flightHomeOf(kg(home), kg(need)), home, need, home < need),
      ];
    };
    const low = (k: keyof typeof cap): boolean => stockOf(cap, k) > 0 && stockOf(st, k) < stockOf(cap, k) * 0.15;
    const bays = baysLine(life, (at) => fmtDuration(at - now));
    const p = life.power;
    const make = arraysMake(life.modules.filter((m) => m.id === 'solar'));
    const made = life.sunUp
      ? make.lost
        ? copy.moonPanel.moonHud.madeOf(Math.round(make.kw), kw(make.clean))
        : copy.moonPanel.moonHud.made(kw(p.solar))
      : p.fuelCell > 0
        ? copy.moonPanel.moonHud.fromHydrogen(kw(p.fuelCell))
        : (p.battery ?? 0) > 0
          ? copy.moonPanel.moonHud.fromBatteries(kw(p.battery ?? 0))
          : copy.moonPanel.moonHud.noSun;
    // (there to use, as the Earth's capacity: baseenergy.ts)
    const supply = baseSupply(life, baseWorldHere(this.state));
    const storm = life.crew > 0 ? stormLine(this.state, mars ? 'mars' : 'earth') : null;
    this.box.replaceChildren(
      el('div', { class: `mb-hud-verdict ${v.level}`, text: v.text }),
      ...(storm ? [el('div', { class: `mb-hud-storm${storm.on ? ' on' : ''}`, text: storm.text })] : []),
      ...(storm?.on ? stormCrew(life, true).map((text) => el('div', { class: 'mb-hud-dose', text })) : []),
      ...(life.grounded ? [el('div', { class: 'mb-hud-idle', text: copy.moonPanel.basePanel.grounded(life.grounded) })] : []),
      row('water', copy.moonPanel.moonHud.water(kg(st.water), kg(cap.water)), kg(st.water), out === 'water' || low('water')),
      ...(need ? oxygen() : [row('oxygen', copy.moonPanel.moonHud.oxygen(kg(st.oxygen), kg(cap.oxygen)), kg(st.oxygen), out === 'oxygen' || low('oxygen'))]),
      row('food', copy.moonPanel.moonHud.food(kg(st.food), kg(cap.food)), kg(st.food), out === 'food' || low('food')),
      // (Mars': the crew rocket's methane)
      mars
        ? row('methane', copy.moonPanel.moonHud.methane(kg(st.methane ?? 0), kg(cap.methane ?? 0)), kg(st.methane ?? 0), false)
        : row('hydrogen', copy.moonPanel.moonHud.hydrogen(kg(st.hydrogen), kg(cap.hydrogen)), kg(st.hydrogen), !life.sunUp && low('hydrogen')),
      // (once the base mines it)
      ...(cap.he3 > 0 || st.he3 > 0 ? [row('he3', copy.moonPanel.moonHud.helium3(fmtHe3(st.he3), fmtHe3(cap.he3)), fmtHe3(st.he3), false)] : []),
      // (Earth's top-right box: ⚡ in use / there to use; where it comes from, on hover)
      this.powerLine(
        el('div', {
          class: `mb-hud-power${p.load > supply + 0.05 ? ' bad' : ''}`,
          title: made,
          text: copy.moonPanel.moonHud.used(kwNum(p.load), kwNum(supply)),
        }),
      ),
      // (the search for ice, till it's found; Mars': the survey found it)
      ...(b.ice || mars
        ? []
        : (() => {
            const rv = roverStatus(b, life, now);
            return [el('div', { class: `mb-hud-rover ${rv.level}`, title: rv.text, text: `${rv.icon} ${rv.short}` })];
          })()),
      // (the verdict says it when nothing worse is coming: then just what to do)
      ...(lander && landerSays(lander, v.text) ? [el('div', { class: 'mb-hud-lander', text: `🚀 ${landerSays(lander, v.text)}` })] : []),
      ...(bays ? [el('div', { class: 'mb-hud-lander', text: `💧 ${bays}` })] : []),
      ...(life.idle
        ? [el('div', { class: 'mb-hud-idle', text: (b.cleaning ? copy.moonPanel.moonHud.crewCleaning : copy.moonPanel.moonHud.crewIdle)(life.idle) })]
        : []),
      ...(dark ? [el('div', { class: 'mb-hud-idle', text: `⚡ ${unpowered(dark)}` })] : []),
      ...b.homeward.map((h) =>
        el('div', {
          class: 'mb-hud-home',
          title: copy.moonPanel.moonHud.splashdownAtSeaIn(PHASE_NAMES[missionFlight(h, now).phase], fmtDuration(h.arriveAt - now)),
          text: copy.moonPanel.moonHud.crewLanderEmptyLanderWith(h.crew, shownHe3(h.goods?.he3), fmtHe3(h.goods?.he3 ?? 0), fmtDuration(h.arriveAt - now)),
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
  /** the helium 3 to fly home, kg; null: what the base's mines dug */
  private homeHe3: number | null = null;
  /** Scrap pressed once on the base's last lander: the next press does it */
  private scrapSure = false;
  /** Empty was pressed: what it throws away is shown, to press again */
  private emptySure = false;
  /** Fly to a stranded base pressed once (its id) with the base's last lander: the next press does it */
  private hopSure: string | null = null;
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
    const close = el('button', { class: 'btn ghost round close', title: copy.moonPanel.modulePanel.close }, '×');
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
    state.on('mars', () => this.render());
  }

  /** Open the dialog of the module of custom-building `kind` at (x, y) (its top-left tile); false if it's no module.
   *  `whose`: the plot's base, said for a module of someone else's. */
  open(kind: string, x: number, y: number, whose = ''): boolean {
    const id = moduleOfKind(kind);
    if (!id) return false;
    if (this.at?.x !== x || this.at.y !== y) {
      this.homeCrew = 0;
      this.homeHe3 = null;
    }
    this.scrapSure = false;
    this.emptySure = false;
    this.hopSure = null;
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
    const def = defOf(at.id, baseWorldHere(this.state));
    const art = artOf(at.kind, this.state.here.world);
    this.pic.src = art === at.kind ? (CUSTOM_BUILDINGS[at.kind]?.image ?? '') : `/assets/buildings/${art}.png`;
    // (a supply canister: by what it holds)
    const holds = canisterOfKind(at.kind);
    this.title.textContent = holds ? `${def.name}: ${CANISTER_NAMES[holds].name}` : def.name;
    const life = this.state.baseShown?.life;
    const m = life?.modules.find((q) => q.x === at.x && q.y === at.y && q.id === at.id);
    // (a cargo lander has no seats)
    this.sub.textContent = m?.id === 'lander' && this.state.here.world === 'mars' && this.cargoLander(m) ? '' : def.blurb;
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
      ...this.workshop(m),
      ...this.power(m, life),
      ...this.stores(m, life),
      ...this.rover(m, life),
      ...this.hop(m, life),
      ...this.aboard(m),
      ...this.flyHome(m, life),
      ...this.scrap(m, life),
    );
  }

  /** A garage's rover in a few words, for its status line (none: not a garage, or its rover is another's). */
  private roverShort(m: MoonModuleInfo, life: MoonLife): string | undefined {
    const b = this.state.baseShown;
    if (m.id !== 'garage' || !b || (b.rover && (b.rover.x !== m.x || b.rover.y !== m.y))) return undefined;
    return roverStatus(b, life, Date.now() + this.state.serverOffset).short;
  }

  /** A rover garage's rover (rover.ts): out looking for ice or surveying, parked and why, and the ice it found. */
  private rover(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const b = this.state.baseShown;
    if (m.id !== 'garage' || !b) return [];
    const now = Date.now() + this.state.serverOffset;
    const r = b.rover;
    // (a base's one rover drives from its first garage with a driver; the others keep theirs parked)
    if (r && (r.x !== m.x || r.y !== m.y))
      return [sect(copy.moonPanel.rover.rover), el('p', { class: 'mb-line', text: copy.moonPanel.rover.parkedBasesRoverDrivesFrom })];
    const st = roverStatus(b, life, now);
    const out: HTMLElement[] = [
      sect(copy.moonPanel.rover.rover, b.ice ? copy.moonPanel.rover.surveying : copy.moonPanel.rover.lookingForIce),
      el('p', { class: `mb-verdict ${st.level}`, text: `${st.icon} ${st.text}` }),
    ];
    if (b.ice) {
      // what it found since: the totals and its last finds
      const sv = b.survey;
      out.push(el('p', { class: 'mb-line', text: `🪨 ${surveyLine(sv) || copy.moonPanel.basePanel.nothingFoundSinceIce}` }));
      if (sv?.log.length)
        out.push(
          el(
            'ul',
            { class: 'mb-finds' },
            ...sv.log.map((f) =>
              el('li', {
                text: copy.moonPanel.rover.science(findIcon(f.kind), f.what[0].toUpperCase(), f.what.slice(1), f.science, Math.round(f.science ?? 0)),
                title: copy.moonPanel.rover.ago(fmtDuration(Math.max(0, now - f.at))),
              }),
            ),
          ),
        );
      const ice = iceStatus(b);
      out.push(el('p', { class: 'mb-line', text: `${ice.icon} ${ice.text}` }));
      if (b.ice.x !== undefined && b.ice.y !== undefined) {
        const go = el('button', { class: 'btn small', type: 'button', title: copy.moonPanel.rover.flyWhereItFoundIce }, copy.moonPanel.rover.goThere);
        const { x, y } = b.ice as { x: number; y: number };
        go.onclick = () => goToWorld('moon', false, { x: x + 0.5, y: y + 0.5, zoom: 3 });
        const mined = life.modules.some((q) => q.id === 'icemine') || (b.stock.icemine ?? 0) > 0;
        const flag = copy.moonPanel.rover.itsFlagMarksSpot(mined);
        out.push(el('div', { class: 'mb-dark' }, el('p', { class: 'mb-line', text: flag }), go));
      }
      out.push(
        el('p', {
          class: 'muted small',
          text: copy.moonPanel.rover.surveyingHelp(
            DEPOSITS_MAX,
            Math.round(RICH_BONUS * 100),
            !!MODULES.he3mine.tech && !hasTech(MODULES.he3mine.tech, this.state.science?.pool ?? 0),
          ),
        }),
      );
    } else
      out.push(
        el('p', {
          class: 'muted small',
          text: copy.moonPanel.rover.lookingForIceHelp,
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
        { class: 'mb-switches mb-modes', role: 'group', 'aria-label': copy.moonPanel.mode.mode },
        btn('auto', copy.moonPanel.mode.auto, copy.moonPanel.mode.storesSpareSunAsHydrogen),
        btn('hydrogen', copy.moonPanel.mode.makeHydrogen, copy.moonPanel.mode.onlySplitsWaterIntoHydrogen),
        btn('power', copy.moonPanel.mode.makePower, copy.moonPanel.mode.onlyBurnsHydrogenAndOxygen),
      ),
    );
  }

  /** A storage tank's or a store's contents: each it can hold with how full the base's stock is, and what switching
   *  would vent or lose, said before. */
  private tank(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    if (m.id !== 'tank' && m.id !== 'store') return [];
    const W = baseWorldHere(this.state),
      base = storeBase(this.state, life),
      holds = m.holds;
    // (on Mars nothing is lost: it can't be switched then)
    const full = holds ? noRoomLine(m, base) : null;
    const sw = m.id === 'tank' && holds && !W.landerHolds ? tankSwitchLine(holds as TankHolds, life, W) : full ? { text: full, vents: 1 } : null;
    const btn = (v: TankHolds | StoreHolds, { icon, name }: { icon: string; name: string }, have: number, cap: number, fill: string): HTMLElement => {
      const pct = cap > 0 ? Math.min(100, (have / cap) * 100) : 0;
      const b = el(
        'button',
        {
          class: `btn mb-toggle${v === holds ? ' primary' : ''}`,
          type: 'button',
          'aria-pressed': String(v === holds),
          title:
            v === holds ? copy.moonPanel.tank.itHolds(name) : sw && !full ? copy.moonPanel.tank.holdInstead(name, sw.text) : copy.moonPanel.tank.hold(name),
        },
        el('span', { class: 'mb-holds-name' }, el('span', { class: 'mb-holds-ico', text: icon }), ' ', name),
        el('span', { class: 'mb-holds-fill', text: fill }),
        el('span', { class: 'mb-bar' }, el('span', { class: 'mb-fill', style: `width:${pct.toFixed(1)}%` })),
      );
      b.disabled = !!full && v !== holds;
      b.onclick = () => v !== holds && this.actions.moonSwitch(m.x, m.y, { holds: v });
      return b;
    };
    return [
      sect(copy.moonPanel.tank.holds, copy.moonPanel.tank.basesStocks),
      el(
        'div',
        { class: 'mb-switches mb-modes mb-holds', role: 'group', 'aria-label': copy.moonPanel.tank.holds },
        ...(m.id === 'tank'
          ? W.tankHolds.map((v) => btn(v, TANK_NAMES[v], stockOf(life.stocks, v), stockOf(life.caps, v), stockFill(v, life)))
          : W.storeHolds.map((v) => {
              const f = storeFill(v, base);
              return btn(v, storeName(v), f.have, f.cap, f.text);
            })),
      ),
      ...(sw ? [el('p', { class: `mb-free${sw.vents ? ' none' : ''}`, text: `${sw.vents ? '⚠' : '💨'} ${sw.text}` })] : []),
      ...(W.landerHolds && holds ? this.empty(m, holds, life, base) : []),
    ];
  }

  /** (Mars) Empty, the way to be rid of what no other store has room for: a second press, with what it throws away. */
  private empty(m: MoonModuleInfo, holds: TankHolds | StoreHolds, life: MoonLife, base: StoreBase): HTMLElement[] {
    const T = copy.moonPanel.tank;
    const button = (text: string, cls: string, press: () => void): HTMLElement => {
      const b = el('button', { class: `btn ${cls}`, type: 'button' }, text);
      b.onclick = press;
      return b;
    };
    const ask = (sure: boolean): void => ((this.emptySure = sure), this.render());
    if (!this.emptySure)
      return [
        el(
          'div',
          { class: 'mb-switches' },
          button(T.empty, 'mb-toggle', () => ask(true)),
        ),
      ];
    const { lost, home } = emptying(m, life.crew, base);
    const amount = holds === 'steel' || holds === 'glass' ? tonnesOf(lost) : kgOf(lost);
    return [
      el('p', { class: 'mb-why', text: lost ? T.throwsAway(amount, holds) : T.throwsNothing }),
      ...(home >= 1 ? [el('p', { class: 'mb-why', text: `⚠ ${T.flightHome(kgOf(home))}` })] : []),
      el(
        'div',
        { class: 'mb-switches' },
        button(T.empty, 'danger mb-toggle', () => {
          this.actions.moonSwitch(m.x, m.y, { empty: holds });
          ask(false);
        }),
        button(T.cancel, 'mb-toggle', () => ask(false)),
      ),
    ];
  }

  /** A workshop: the base's steel and glass (against what the queue still needs), and the queue: the outlines on the
   *  map, in order. */
  private workshop(m: MoonModuleInfo): HTMLElement[] {
    const b = this.state.baseShown;
    if (m.id !== 'workshop' || !b) return [];
    const T = copy.moonPanel.workshop,
      W = baseWorldHere(this.state),
      plans = b === this.state.myBase ? this.state.myBase.plans : undefined,
      queue = shopPlans(plans),
      after = shopLeft(queue, b.goods, W);
    const material = (k: MaterialId): HTMLElement => {
      const has = b.goods?.[k] ?? 0,
        need = has - after[k];
      return el(
        'div',
        { class: 'mb-fuel' },
        el('span', { text: GOODS[k].name }),
        el('span', { class: after[k] < 0 ? 'short' : '', text: need ? `${shopT(has)} / ${shopT(need)} t` : `${shopT(has)} t` }),
      );
    };
    const shops = b.life?.modules.filter((q) => q.id === 'workshop' && q.state === 'running').length ?? 0;
    // (what each finds left by those before it)
    let left = shopLeft([], b.goods, W),
      first = true;
    const rows = shopRows(plans).map((tiles) => {
      const { id, done } = tiles[0],
        r = planRect(tiles[tiles.length >> 1]),
        name = id === 'cable' ? T.cable(tiles.length) : cargoLabel(id);
      const x = el('button', { class: 'btn small', type: 'button', 'aria-label': T.remove(name), title: T.remove(name) }, '×');
      x.onclick = () => tiles.forEach((t) => this.actions.build('bulldozer', t.x, t.y));
      const about = el('span', { class: 'mb-about' }, ...shopCost(id, W, left, tiles.length));
      left = shopLeft(tiles, left, W);
      const now = first && done !== undefined;
      if (done === undefined || !shopMade(tiles[0], W)) first = false;
      const pct = done === undefined ? 0 : (done / shopTonnes(id, W)) * 100;
      const todo = shopTonnes(id, W) * tiles.length - (done ?? 0);
      const go = el(
        'button',
        { class: 'mb-goto', type: 'button', title: T.show(name) },
        marsThumb(id),
        el(
          'span',
          { class: 'mb-what' },
          el('span', { class: 'mb-name', text: name }),
          done === undefined || id === 'cable' ? about : el('span', { class: 'mb-bar' }, el('span', { class: 'mb-fill', style: `width:${pct.toFixed(1)}%` })),
        ),
      );
      go.onclick = () => this.actions.showTile(r.x + r.w / 2, r.y + r.h / 2);
      return el(
        'div',
        { class: 'mb-pack mb-queued' },
        go,
        el('span', { class: 'mb-t', text: now && shops && todo > 1e-6 ? T.left(fmtDuration((todo / (SHOP_TONNES_H * shops)) * 3_600_000)) : '' }),
        x,
      );
    });
    return [sect(T.materials), ...MATERIAL_IDS.map(material), sect(T.queue), ...(rows.length ? rows : [el('p', { class: 'muted', text: T.empty })])];
  }

  /** A supply canister: how the base's stock stands, that it empties first and then goes, and what taking it up
   *  would vent, said before. */
  private canister(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    if (m.id !== 'canister' || !m.contents) return [];
    const k = m.contents;
    const base = storeBase(this.state, life);
    const { have, cap, text } = k === 'steel' || k === 'glass' ? storeFill(k, base) : { have: life.stocks[k], cap: life.caps[k], text: stockFill(k, life) };
    const pct = cap > 0 ? Math.min(100, (have / cap) * 100) : 0;
    // (on Mars it stays till it's empty)
    const vent = isCanisterHolds(k) && !base.world.landerHolds ? canisterVentLine(k, life) : null;
    return [
      sect(copy.moonPanel.canister.bases(CANISTER_NAMES[k].name), copy.moonPanel.canister.allStoresAndCanisters),
      el('p', { class: 'mb-line', text: `${CANISTER_NAMES[k].icon} ${text}` }),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(1)}%` })),
      el('p', { class: 'mb-line', text: `📦 ${canisterLine()}` }),
      ...(vent ? [el('p', { class: 'muted small', text: copy.moonPanel.canister.suppliesThatDidntFitStores })] : []),
      ...(vent ? [el('p', { class: `mb-free${vent.vents ? ' none' : ''}`, text: `${vent.vents ? '⚠' : '💨'} ${vent.text}` })] : []),
    ];
  }

  /** Someone else's module: whose, and what one is. */
  private notMine(id: ModuleId, whose: string): HTMLElement[] {
    const def = defOf(id, baseWorldHere(this.state));
    const facts = [
      def.workers ? `👷 ${workersText(def.workers, moduleMinWorkers(id, baseWorldHere(this.state)))}` : '',
      id === 'solar' ? copy.moonPanel.notMine.makesInSunlight(kw(SOLAR_KW)) : def.kw ? copy.moonPanel.notMine.drawsWorker(kw(def.kw), def.workers) : '',
      def.tonnes ? copy.moonPanel.notMine.weighsPacked(tonnes(def.tonnes)) : '',
    ].filter(Boolean);
    return [
      el('p', { class: 'mb-verdict idle', text: whose || copy.moonPanel.notMine.onSomeoneElsesBase }),
      ...(facts.length ? [sect(copy.moonPanel.notMine.about), ...facts.map((t) => el('p', { class: 'mb-line', text: t }))] : []),
    ];
  }

  /** What it's doing, in a coloured line, and the sun when the sun matters to it. */
  private status(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const mars = this.state.here.world === 'mars',
      S = copy.moonPanel.status;
    const def = defOf(m.id, baseWorldHere(this.state));
    const v =
      m.id === 'solar'
        ? (moduleNow(m, life) ?? { icon: '🌑', text: mars ? S.darkNight : S.darkLunarNight, level: 'idle' })
        : m.id === 'pad'
          ? m.lander === 'parked'
            ? { icon: '🚀', text: copy.moonPanel.status.landerParked, level: 'ok' }
            : m.lander === 'coming'
              ? { icon: '🛬', text: copy.moonPanel.status.landerComingIn, level: 'ok' }
              : { icon: '🛬', text: copy.moonPanel.status.free, level: 'idle' }
          : m.id === 'lander'
            ? { icon: '🚀', text: mars && this.cargoLander(m) ? S.landerParked : S.parkedSeats(baseWorldHere(this.state).crewSeats), level: 'ok' }
            : m.id === 'tank'
              ? tankStatus(m.holds as TankHolds | undefined, life)
              : m.id === 'store'
                ? storeStatus(m.holds as StoreHolds | undefined, storeBase(this.state, life))
                : m.id === 'canister' && m.contents
                  ? canisterStatus(m.contents, life)
                  : m.id === 'fuelcell' && m.state === 'running'
                    ? // (running: what it's doing now, storing or giving power, or why it's idle)
                      (() => {
                        const now = fuelCellNow(m, life);
                        return { icon: now.on ? '✅' : '⏸', text: now.text, sub: now.sub, level: now.on ? 'ok' : 'idle' };
                      })()
                    : // (running: what it makes now, and why the base's stock still falls; else why it doesn't run)
                      (moduleNow(m, life, this.roverShort(m, life)) ??
                      (def.kw || def.workers ? moduleStatus(m, life, this.state.here.world === 'mars') : null));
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
          text: m.state === 'running' ? copy.moonPanel.status.landersFlightTimeSetAt : copy.moonPanel.status.notTracking(Math.round((1 - TRACKED_TRIP) * 100)),
        }),
      );
    if (m.id === 'solar' || (def.kw > 0 && m.id !== 'habitat')) {
      const sun = life.sunChange;
      out.push(
        el('p', {
          class: 'muted small',
          text: (mars ? copy.moonPanel.basePanel.marsDayNightSunrise : S.lunarDayLunarNightSunrise)(
            life.sunUp,
            sun.sunUp,
            fmtDuration(sun.at - Date.now() - this.state.serverOffset),
          ),
        }),
      );
    }
    return out;
  }

  /** Its workers: one seat each, filled or empty, a − n + to set them, and what they make. */
  private workers(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const most = defOf(m.id, baseWorldHere(this.state)).workers;
    if (!most) return [];
    const w = m.workers;
    // (a mine runs with a shift of `min` or more: those seats are marked)
    const min = moduleMinWorkers(m.id, baseWorldHere(this.state));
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
          title: copy.moonPanel.workers.workerSWorkers(n, w, need, min),
          'aria-label': copy.moonPanel.workers.workerS(n),
        },
        '🧑‍🚀',
      );
      s.onclick = () => set(n);
      seats.append(s);
    }
    const minus = el('button', { class: 'btn', type: 'button', 'aria-label': copy.moonPanel.workers.oneWorkerFewer }, '−');
    const plus = el('button', { class: 'btn', type: 'button', 'aria-label': copy.moonPanel.workers.oneWorkerMore }, '+');
    minus.disabled = w <= 0;
    plus.disabled = w >= most;
    plus.title = w >= most ? copy.moonPanel.workers.itsFull : '';
    minus.onclick = () => set(w - 1);
    plus.onclick = () => set(w + 1);
    const made = workLine(m.id, w, life.modules, m.rich);
    return [
      sect(copy.moonPanel.workers.workers, copy.moonPanel.workers.run(w, most, min)),
      el(
        'div',
        { class: 'mb-crew' },
        seats,
        el('span', { class: 'mb-step big' }, minus, el('span', { class: `mb-n${w ? ' on' : ''}`, text: String(w) }), plus),
      ),
      // (their doses; in a storm an outside module's crew can come in: it's switched off, till it's switched on again)
      ...(crewDose(m) ? [el('p', { class: 'mb-line mb-rad', text: crewDose(m) })] : []),
      ...this.stormCall(m, life),
      ...(min > 1 ? [el('p', { class: 'muted small', text: copy.moonPanel.workers.topRowShiftItNeeds(min) })] : []),
      el('p', {
        class: `mb-made${w ? (m.state === 'running' ? '' : ' idle') : ' none'}`,
        text: w >= Math.max(1, min) && m.state !== 'running' ? copy.moonPanel.workers.whenItRuns(made.text) : made.text,
      }),
      ...(made.sub ? [el('p', { class: 'muted small', text: made.sub })] : []),
      // (on a rich patch its rover found: rover.ts)
      ...(m.rich
        ? [
            el('p', {
              class: 'mb-line',
              text: (m.id === 'he3mine' ? copy.moonPanel.power.onHelium3RichPatch : copy.moonPanel.power.onIceRichPatch)(Math.round(RICH_BONUS * 100)),
            }),
          ]
        : []),
    ];
  }

  /** While a storm is on, an outside module's crew: in from work there, or back out to it. */
  private stormCall(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const out = m.state === 'running';
    if (!life.storm || !hasStormSwitch(m.id, this.state.here.world === 'mars' ? MARS_BASE : MOON_BASE) || !(out || (!m.on && m.workers > 0))) return [];
    const b = el('button', { class: 'btn mb-toggle mb-call', type: 'button' }, out ? copy.moonPanel.power.bringCrewIn : copy.moonPanel.power.sendCrewOut);
    b.onclick = () => this.actions.moonSwitch(m.x, m.y, { on: !out });
    return [el('div', { class: 'mb-switches' }, b)];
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
        sect(copy.moonPanel.stores.crew, copy.moonPanel.stores.roomFor(HABITAT_ROOM)),
        ...bar(
          here,
          HABITAT_ROOM,
          m.state === 'running' || !m.on ? copy.moonPanel.stores.crewLiveHereNoOne(here, HABITAT_ROOM) : copy.moonPanel.stores.noOneLivesHere,
        ),
        el('p', {
          class: 'mb-line',
          text: copy.moonPanel.stores.base(life.housed, life.crew, life.room),
        }),
        ...(lander ? [el('p', { class: 'mb-free none', text: `🚀 ${landerSays(lander)}` })] : []),
        ...(life.idle ? [el('p', { class: 'muted small', text: copy.moonPanel.stores.withoutWork(life.idle) })] : []),
        ...(here
          ? [
              el('p', {
                class: 'muted small',
                text: copy.moonPanel.stores.itCantBeMovedWhile,
              }),
            ]
          : []),
      ];
    }
    if (m.id === 'fuelcell') {
      const st = life.stocks,
        cap = life.caps;
      return [
        sect(copy.moonPanel.stores.tanks, copy.moonPanel.stores.wholeBases),
        ...bar(st.hydrogen, cap.hydrogen, copy.moonPanel.stores.hydrogenKgKg(fmtAmount(st.hydrogen), kwh(st.hydrogen), fmtAmount(cap.hydrogen)), 'hydrogen'),
        ...bar(st.oxygen, cap.oxygen, copy.moonPanel.stores.oxygen(kg(st.oxygen), kg(cap.oxygen)), 'oxygen'),
        ...bar(st.water, cap.water, copy.moonPanel.stores.water(kg(st.water), kg(cap.water)), 'water'),
      ];
    }
    if (m.id === 'hydroponics') {
      const st = life.stocks.water,
        cap = life.caps.water;
      return [
        sect(copy.lunarlife.resourceNames.water, copy.moonPanel.stores.wholeBases),
        ...bar(st, cap, copy.moonPanel.stores.water(kg(st), kg(cap)), 'water'),
        el('p', { class: 'mb-line', text: bayWater(m) }),
        ...(m.state === 'running' && life.toDry
          ? [
              el('p', {
                class: 'mb-free none',
                text: `⚠ ${copy.moonModules.bayWater.notEnoughIn(fmtDuration(life.toDry - Date.now() - this.state.serverOffset))}`,
              }),
            ]
          : []),
      ];
    }
    if (m.id === 'he3mine')
      return [
        sect(copy.moonPanel.stores.stored),
        ...bar(life.stocks.he3, life.caps.he3, copy.moonPanel.stores.helium3(fmtHe3(life.stocks.he3), fmtHe3(life.caps.he3)), 'he3'),
        el('p', { class: 'muted small', text: copy.moonPanel.stores.nextLanderHomeFliesIt }),
      ];
    return [];
  }

  /** What it draws, and its switches. */
  private power(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    const def = defOf(m.id, baseWorldHere(this.state));
    if (m.id === 'solar') {
      const { kw: made, lost } = arraysMake([m]);
      return [
        sect(copy.moonPanel.power.power),
        el('p', { class: 'mb-line', text: lost ? copy.moonPanel.power.inSunlightDusty(kw(made), lost) : copy.moonPanel.power.inSunlight(kw(made)) }),
        ...(lost
          ? [
              life.idle
                ? el('p', { class: 'mb-line', text: copy.moonPanel.power.crewCleaning(life.idle) })
                : el('p', { class: 'mb-free none', text: copy.moonPanel.power.noFreeCrewToClean }),
            ]
          : []),
      ];
    }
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
        sect(copy.moonPanel.power.hydrogenAndPower),
        el(
          'div',
          { class: 'mb-ways' },
          way(
            life.power.split > 0,
            copy.moonPanel.power.makingHydrogen,
            copy.moonPanel.power.spareSolarPowerSplitsWater,
            [
              copy.moonPanel.power.splitsKgWaterHour(kw(r.split.kw), a(r.split.water)),
              copy.moonPanel.power.kgHydrogenKgOxygen(a(r.split.hydrogen), a(r.split.oxygen)),
            ],
            life.power.split > 0 ? copy.moonPanel.power.nowStoring(kw(life.power.split)) : copy.moonPanel.power.notNow,
          ),
          way(
            life.power.fuelCell > 0,
            copy.moonPanel.power.makingPower,
            copy.moonPanel.power.fuelCellsBurnThemBack,
            [
              copy.moonPanel.power.kgHydrogenKgOxygenHour(a(r.burn.hydrogen), a(r.burn.oxygen), kw(r.burn.kw)),
              copy.moonPanel.power.waterComesBack(Math.round(r.burn.waterBack * 100), a(r.burn.water)),
            ],
            life.power.fuelCell > 0 ? copy.moonPanel.power.nowGiving(kw(life.power.fuelCell)) : copy.moonPanel.power.notNow,
          ),
        ),
      ];
    }
    if (!def.kw) return [];
    const each = def.workers > 1 ? kw(def.kw) : null;
    const draw = el('p', {
      class: 'mb-line',
      text: copy.moonPanel.power.drawsWhenRunning(
        kw(moduleKw(m.id, Math.max(1, moduleMinWorkers(m.id, baseWorldHere(this.state)), m.workers), baseWorldHere(this.state))),
        m.state === 'running',
        each,
      ),
    });
    const on = el(
      'button',
      {
        class: `btn mb-toggle${m.on ? ' primary' : ''}`,
        type: 'button',
        'aria-pressed': String(m.on),
        title: m.on ? copy.moonPanel.power.switchItOff : copy.moonPanel.power.switchItOn,
      },
      m.on ? copy.moonPanel.power.on : copy.moonPanel.power.off,
    );
    on.onclick = () => this.actions.moonSwitch(m.x, m.y, { on: !m.on });
    if (m.id === 'habitat') return [sect(copy.moonPanel.power.power), draw, el('div', { class: 'mb-switches' }, on)];
    const night = el(
      'button',
      {
        class: `btn mb-toggle${m.night ? ' active' : ''}`,
        type: 'button',
        'aria-pressed': String(m.night),
        title: copy.moonPanel.power.keepItRunningInLunar,
      },
      m.night ? copy.moonPanel.power.runsAtNight : copy.moonPanel.power.offAtNight,
    );
    night.disabled = !m.on;
    night.onclick = () => this.actions.moonSwitch(m.x, m.y, { night: !m.night });
    // (an outside module: whether its crew work on through a solar storm)
    const works = m.storm === 'work';
    const storm = m.storm
      ? [
          el(
            'button',
            { class: `btn mb-toggle mb-storm-toggle${works ? ' active' : ''}`, type: 'button', 'aria-pressed': String(works) },
            works ? copy.moonPanel.power.worksInStorms : copy.moonPanel.power.sheltersInStorms,
          ),
        ]
      : [];
    for (const s of storm) s.onclick = () => this.actions.moonSwitch(m.x, m.y, { storm: works ? 'shelter' : 'work' });
    return [
      sect(copy.moonPanel.power.power),
      draw,
      el('div', { class: 'mb-switches' }, on, night, ...storm),
      ...(life.sunUp ? [] : [el('p', { class: 'muted small', text: copy.moonPanel.power.atNightOnlyFuelCells })]),
    ];
  }

  /** How much of the base's helium 3 flies home, by the kg. */
  private homeGoods(kg: number, all: number, set: (kg: number) => void): HTMLElement {
    const { name, fmt, icon } = GOODS.he3;
    const minus = el('button', { class: 'btn', type: 'button', 'aria-label': copy.moonPanel.stepper.less(name, 1) }, '−');
    const plus = el('button', { class: 'btn', type: 'button', 'aria-label': copy.moonPanel.stepper.more(name, 1) }, '+');
    minus.disabled = kg <= 0;
    plus.disabled = kg >= all - 1e-6;
    minus.onclick = () => set(Math.ceil(kg - 1e-6) - 1);
    plus.onclick = () => set(Math.floor(kg + 1e-6) + 1);
    return el(
      'div',
      { class: 'mb-crew' },
      el('span', { text: `${icon} ${name}` }),
      el('span', { class: 'mb-step big mb-goods' }, minus, el('span', { class: `mb-n${kg ? ' on' : ''}`, text: `${fmt(kg)} / ${fmt(all)}` }), plus),
    );
  }

  /** A parked lander: its flight home, with as many crew as it seats. */
  private flyHome(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    if (m.lander !== 'parked') return [];
    // (on Mars: a cargo lander never flies home; a crew lander burns the tanks' fuel, so much a crew member, Dec 21)
    const W = baseWorldHere(this.state),
      fuel = W.returnFuel;
    if (fuel && this.cargoLander(m)) return [];
    const lander = W.crewSeats;
    const most = Math.min(lander, life.crew);
    this.homeCrew = Math.min(this.homeCrew, most);
    const n = this.homeCrew;
    // (what its mines dug goes home unless told otherwise; what came from the Earth stays)
    const mined = life.stocks.he3,
      all = mined + (this.state.myMoonBase?.goods?.he3 ?? 0);
    const he3 = shownHe3(Math.min(all, this.homeHe3 ?? mined));
    const load = (kg: number): void => ((this.homeHe3 = Math.max(0, Math.min(all, kg))), this.render());
    const pick = (k: number): void => ((this.homeCrew = k), this.render());
    const seats = el('span', { class: 'mb-seats' });
    for (let i = 0; i < lander; i++) {
      const k = n === i + 1 ? i : i + 1;
      const s = el(
        'button',
        { class: `mb-seat${i < n ? ' on' : ''}`, type: 'button', title: copy.moonPanel.flyHome.crew(k), 'aria-label': copy.moonPanel.flyHome.crew(k) },
        '🧑‍🚀',
      );
      s.disabled = k > most;
      s.onclick = () => pick(k);
      seats.append(s);
    }
    const minus = el('button', { class: 'btn', type: 'button', 'aria-label': copy.moonPanel.flyHome.oneCrewMemberLess }, '−');
    const plus = el('button', { class: 'btn', type: 'button', 'aria-label': copy.moonPanel.flyHome.oneCrewMemberMore }, '+');
    minus.disabled = n <= 0;
    plus.disabled = n >= most;
    minus.onclick = () => pick(n - 1);
    plus.onclick = () => pick(n + 1);
    const go = el(
      'button',
      { class: 'btn primary mb-go', type: 'button', title: copy.moonPanel.flyHome.landerFliesEarthAndDoesnt },
      copy.moonPanel.flyHome.flyHomeWithCrew(n, he3 > 0),
    );
    go.onclick = () => {
      this.actions.moonSendHome(n, { x: m.x, y: m.y }, this.homeHe3 === null ? undefined : { he3 });
      this.panels.close(this.root);
    };
    // (the fuel for the crew picked, against what the tanks hold)
    const B = copy.marsBase.panel;
    const cost = (k: 'methane' | 'oxygen'): HTMLElement => {
      const need = fuel![k] * n,
        held = Math.floor(inTanks(life, k, m));
      return el('p', { class: `small${held < need ? ' mb-why' : ' muted'}`, text: `${B[k]} ${B.kg(held, need)}` });
    };
    // (a loaded one leaves only with crew: its goods come off first)
    if (fuel) go.disabled = (!!m.aboard && !n) || inTanks(life, 'methane') < fuel.methane * n || inTanks(life, 'oxygen', m) < fuel.oxygen * n;
    return [
      sect(copy.moonPanel.flyHome.flyHome, copy.moonPanel.flyHome.seats(lander)),
      ...(fuel ? [cost('methane'), cost('oxygen')] : []),
      el(
        'div',
        { class: 'mb-crew' },
        seats,
        el('span', { class: 'mb-step big' }, minus, el('span', { class: `mb-n${n ? ' on' : ''}`, text: String(n) }), plus),
      ),
      ...(shownHe3(all) ? [this.homeGoods(he3, all, load)] : []),
      el('p', {
        class: 'muted small',
        text: copy.moonPanel.flyHome.itDoesntComeBack(he3, fmtHe3(he3)),
      }),
      el('div', { class: 'mb-switches' }, go),
    ];
  }

  /** What a parked lander still holds, by good. */
  private aboard(m: MoonModuleInfo): HTMLElement[] {
    if (!m.aboard) return [];
    return [
      sect(copy.moonPanel.aboard),
      ...GOOD_IDS.filter((id) => m.aboard![id]).map((id) =>
        el('div', { class: 'mb-fuel' }, el('span', { text: `${GOODS[id].icon} ${GOODS[id].name}` }), el('span', { text: GOODS[id].fmt(m.aboard![id]!) })),
      ),
    ];
  }

  /** A Mars cargo lander (on the bare ground, or parked on a pad as one): it has no seats. */
  private cargoLander(m: MoonModuleInfo): boolean {
    // (one on the bare ground: a crew's only from the dev hooks)
    if (m.id === 'lander') return this.at?.kind !== MARS_CREW_LANDER_KIND;
    const at = onPad({ x: m.x, y: m.y });
    return ((this.state.baseShown as MyMarsBase | null | undefined)?.parkedCargo ?? []).some((q) => q.x === at.x && q.y === at.y);
  }
  /** A parked lander, while crews are stranded at other cities' bases: its flight to one of them. The last one takes a
   *  second press while crew are there, as Scrap's. */
  private hop(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    if (m.lander !== 'parked' || this.state.here.world !== 'moon') return [];
    const now = Date.now() + this.state.serverOffset,
      ms = HOP_MS / MISSION_SPEED;
    const last = life.landers <= 1 && life.crew > 0;
    const to = this.state.strandedBases().filter((b) => now + ms < b.stranded.until);
    if (!to.length) return [];
    return [
      sect(copy.rescue.title),
      ...to.map((b) => {
        const go = hopButton(copy.rescue.fly(b.cityName || b.mayor, fmtDuration(ms)), last && this.hopSure === b.id, () => {
          if (last && this.hopSure !== b.id) {
            this.hopSure = b.id;
            this.render();
            return;
          }
          this.actions.moonHop(b.id, { x: m.x, y: m.y });
          this.panels.close(this.root);
        });
        return el(
          'div',
          { class: 'mb-stranded tall' },
          ...strandedText(this.state, b, now),
          ...(b.padsFree ? [] : [el('p', { class: 'mb-why', text: copy.rescue.noFreePad(Math.round(BARE_CRASH_ODDS * 4)) })]),
          go,
        );
      }),
    ];
  }

  /** A parked lander: scrapped for its tank. The last one takes a second press while crew are there: it's their way
   *  home (crew living in it: the server refuses, and says why). */
  private scrap(m: MoonModuleInfo, life: MoonLife): HTMLElement[] {
    if (m.lander !== 'parked') return [];
    const last = life.landers <= 1 && life.crew > 0 && !life.inLander;
    const sure = last && this.scrapSure;
    const T = copy.moonPanel.scrap,
      W = baseWorldHere(this.state);
    const button = (text: string, into?: ScrapInto): HTMLButtonElement => {
      const b = el('button', { class: `btn mb-go${sure ? ' danger' : ''}`, type: 'button' }, text);
      b.onclick = () => {
        if (last && !sure) {
          this.scrapSure = true;
          this.render();
          return;
        }
        this.actions.moonScrap(m.x, m.y, into);
        this.panels.close(this.root);
      };
      b.disabled = !!m.aboard;
      return b;
    };
    if (W.scrap.length === 1) return [sect(T.scrap, T.gives), el('div', { class: 'mb-switches' }, button(sure ? T.lastLander : T.scrapLander))];
    // (what it becomes: the steel needs room in the stores)
    const steel = storeFill('steel', storeBase(this.state, life));
    return [
      sect(T.scrap),
      ...(sure ? [el('p', { class: 'mb-why', text: T.lastLander })] : []),
      el(
        'div',
        { class: 'mb-switches' },
        ...W.scrap.map((into) => {
          const b = button(into === 'steel' ? T.into.steel(GOODS.steel.fmt(LANDER_STEEL)) : T.into[into], into);
          if (into === 'steel' && steel.cap - steel.have < LANDER_STEEL - 1e-9) b.disabled = true;
          return b;
        }),
      ),
    ];
  }
}

const storeBase = (state: AppState, life: MoonLife): StoreBase => ({ life, goods: state.baseShown?.goods, world: baseWorldHere(state) });
/** The button that flies a parked lander to a stranded base; `sure`: pressed once, with the last lander. */
function hopButton(label: string, sure: boolean, press: () => void): HTMLButtonElement {
  const go = el('button', { class: `btn mb-go${sure ? ' danger' : ''}`, type: 'button' }, sure ? copy.rescue.lastLander : label);
  go.onclick = press;
  return go;
}
type StrandedBase = ReturnType<AppState['strandedBases']>[number];
/** A stranded base in two lines: whose and its crew; what ran out, how long they have, and the landers on their way. */
function strandedText(state: AppState, b: StrandedBase, now: number): HTMLElement[] {
  const coming = state.landersTo(b);
  const facts = [
    copy.rescue.out(RESOURCE_NAMES[b.stranded.resource].toLowerCase(), fmtDuration(Math.max(0, b.stranded.until - now))),
    ...(coming ? [copy.rescue.onWay(coming)] : []),
  ];
  return [
    el(
      'span',
      { class: 'mb-what' },
      el('span', { class: 'mb-name', text: copy.rescue.crewStranded(b.cityName || b.mayor, b.crew) }),
      el('span', { class: 'mb-about', text: facts.join(' · ') }),
    ),
  ];
}
/** A dialog section's heading, as the Spaceport's: a caps title and a note on the right. */
function sect(title: string, note = ''): HTMLElement {
  return el('div', { class: 'mb-sect' }, el('h3', { text: title }), ...(note ? [el('span', { class: 'muted small', text: note })] : []));
}
/** How many can work in a module of a kind. */
const workersText = (n: number, min = 1): string =>
  n === 0 ? '' : n === 1 ? copy.moonPanel.workersText.n1Worker : min > 1 ? copy.moonPanel.workersText.workers(min, n) : copy.moonPanel.workersText.n1Workers(n);

/** On the Moon, for an Earth mayor: a toolbar with what has landed, and the top bar's Land here. (Going to the
 *  base and its panel are the dock's: My base, Base.) */
export class MoonToolbar {
  readonly root: HTMLElement;
  readonly landBtn: HTMLButtonElement;
  /** opens the base's panel (H, once landed) */
  openBase: () => void = () => {};
  private readonly buttons = new Map<ToolId, HTMLButtonElement>();
  /** each tool's icon, and the world they were painted for (Mars's modules: Mars's art) */
  private readonly toolIcons = new Map<ToolId, HTMLCanvasElement>();
  private paintedFor = '';

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
    private readonly iconSheet: ToolIcons,
  ) {
    this.root = el('div', { id: 'moonToolbar', class: 'hidden' });
    this.landBtn = el(
      'button',
      { class: 'btn primary hidden', type: 'button', title: copy.moonPanel.moonToolbar.landOnPlotInMiddle },
      copy.moonPanel.moonToolbar.landHere,
    );
    this.landBtn.onclick = () => {
      const { cx, cy } = this.renderer.centerChunk();
      this.actions.landOnMoon(cx, cy);
    };
    // (supply canisters aren't placed: the base fills them with landed supplies its stores can't hold)
    for (const id of [
      'query',
      'bulldozer',
      'wire',
      ...MODULE_IDS.filter((m) => m !== 'canister').map(moduleTool),
      ...MARS_BASE.modules.filter((m) => m !== 'canister' && !MODULE_IDS.includes(m)).map(moduleTool),
      'mars_pad',
      'mars_lander',
    ] as ToolId[]) {
      const icon = el('canvas', { class: 'icon' });
      const mod = moduleOfKind(TOOLS[id].custom ?? '');
      this.toolIcons.set(id, icon); // (painted for the world shown: refresh)
      const title = mod
        ? `${cargoName(mod)}: ${MODULES[mod].blurb}`
        : id === 'wire'
          ? copy.moonPanel.moonToolbar.connectsModulesThatDontTouch(CABLE.name, TOOLS.wire.hotkey.toUpperCase())
          : moonToolName(id);
      const btn = el(
        'button',
        { class: 'tool', 'data-tool': id, 'aria-label': id === 'wire' ? CABLE.name : moonToolName(id), title },
        icon,
        el('span', { class: 'label', text: id === 'wire' ? CABLE.name : moonToolName(id) }),
        el('span', { class: 'cost', text: id === 'bulldozer' ? copy.moonPanel.moonToolbar.returnsCargo : '' }),
        // (how many: on a phone, where the toolbar is only its icons)
        ...(mod || id === 'wire' ? [el('span', { class: 'mb-count', 'aria-hidden': 'true' })] : []),
      );
      btn.onclick = () => this.state.setTool(id);
      this.buttons.set(id, btn);
      this.root.append(btn);
    }
    state.on('moon', () => this.refresh());
    state.on('mars', () => this.refresh());
    state.on('tool', () => this.refresh());
    state.on('claims', () => this.refresh());
    renderer.on('camera', () => this.refreshLand());
    state.on('world', () => this.refresh());
    // (before the map's own H, the whole world)
    addShortcuts({ key: 'h', priority: 1, run: () => this.landed() && this.openBase() });
  }

  /** Tool `id`'s icon for `world`: the Moon's own icons, on regolith (the query tool's is the Earth's); Mars's modules
   *  in Mars's art. */
  private paint(id: ToolId, world: string): void {
    const icon = this.toolIcons.get(id)!;
    const kind = TOOLS[id].custom ?? '';
    const art = artOf(kind, world);
    const mod = moduleOfKind(kind);
    if (world === 'mars' && (art !== kind || kind.startsWith('mars_') || (mod && !MODULE_IDS.includes(mod))))
      return paintArtIcon(icon, art !== kind ? art : (CUSTOM_BUILDINGS[kind]?.image.match(/([^/]+)\.png$/)?.[1] ?? kind), undefined, ICON_GROUND);
    const own = moduleOfKind(kind) ?? id;
    if (hasMoonToolIcon(own)) paintMoonToolIcon(icon, own);
    else this.iconSheet.paint(icon, id, 32, { maxAspect: 1 });
  }

  /** My base stands on the plot it landed on, and its world is on the screen. */
  landed(): boolean {
    return (this.state.baseHere?.cx ?? null) !== null;
  }
  /** The tools show on my base (on Mars before crew: blueprints, Dec 21). */
  private shown(): boolean {
    return this.landed();
  }
  /** On Mars before crew: a module's tool places blueprints, one for each crate of it (on the ground or in a rover's
   *  arm) not yet backing one; Pick up takes a blueprint away. Null: building as on the Moon. */
  private blueprints(): Map<ModuleId, number> | null {
    const b = this.state.here.world === 'mars' ? this.state.myBase : null;
    if (!b || b.crew > 0) return null;
    const left = new Map<ModuleId, number>();
    for (const [k, n] of Object.entries(b.stock)) if (isModuleId(k) && n) left.set(k, n);
    for (const m of b.machines) if (!m.lost && m.carry && isModuleId(m.carry)) left.set(m.carry, (left.get(m.carry) ?? 0) + 1);
    for (const q of b.plans ?? []) if (!q.shop && q.id !== 'cable') left.set(q.id, (left.get(q.id) ?? 0) - 1);
    return left;
  }
  /** What my base's workshop builds where I click, with none of it in stock (on Mars, a workshop there): its outlines,
   *  and what the materials have left for more. Null: no workshop. */
  private shop(): { left: Record<MaterialId, number>; count: (id: ShopId) => number; can: (id: ShopId) => boolean } | null {
    const b = this.state.here.world === 'mars' ? this.state.myBase : null;
    const placed = b?.life?.modules ?? [];
    if (!b || !placed.some((m) => m.id === 'workshop')) return null;
    const queue = shopPlans(b.plans);
    const count = (id: ShopId): number => queue.filter((q) => q.id === id).length;
    return {
      left: shopLeft(queue, b.goods, MARS_BASE),
      count,
      can: (id) => {
        if (!MARS_BASE.recipes[id]) return false;
        if (id === 'cable') return b.crew > 0;
        return !defOf(id, MARS_BASE).unique || !(count(id) || placed.some((m) => m.id === id));
      },
    };
  }

  refresh(): void {
    this.root.classList.toggle('hidden', !this.shown());
    const painted = this.state.here.world === 'mars' ? 'mars' : 'moon';
    if (painted !== this.paintedFor) {
      this.paintedFor = painted;
      for (const id of this.toolIcons.keys()) this.paint(id, painted);
    }
    this.refreshLand();
    const b = this.state.baseHere;
    if (!b) return;
    // the last of a module placed: back to looking (its tool would only show where it can't go)
    const plans = this.blueprints();
    const have = (mod: ModuleId): number => (plans ? Math.max(0, plans.get(mod) ?? 0) : (b.stock[mod] ?? 0));
    const sel = moduleOfKind(TOOLS[this.state.tool]?.custom ?? '');
    const shop = this.shop();
    if ((sel && !have(sel) && !shop?.can(sel)) || (this.state.tool === 'wire' && (plans || !(b.stock.cable ?? 0)) && !shop?.can('cable'))) {
      this.state.setTool('query'); // (refreshes again)
      return;
    }
    const world = this.state.here.world === 'mars' ? MARS_BASE : null;
    for (const [id, btn] of this.buttons) {
      btn.classList.toggle('selected', this.state.tool === id);
      if (id === 'bulldozer') btn.querySelector('.cost')!.textContent = plans || shop ? '' : copy.moonPanel.moonToolbar.returnsCargo;
      const mod = moduleOfKind(TOOLS[id].custom ?? '');
      if (!mod && id !== 'wire') continue;
      // (blueprints: no power lines, no landers)
      const n = plans && (!mod || mod === 'lander') ? 0 : ((mod ? have(mod) : b.stock.cable) ?? 0);
      // (each world's own lander and pad tools)
      const other = mod && (mod === 'lander' || mod === 'pad') && id.startsWith('mars_') !== !!world;
      const make = mod ?? 'cable',
        makes = n <= 0 && !!shop?.can(make);
      btn.classList.toggle('hidden', (n <= 0 && !makes) || !!other);
      if (world) {
        const T = copy.moonPanel.moonToolbar,
          being = shop?.count(make) ?? 0;
        const cost = btn.querySelector('.cost')!;
        const what = makes ? shopCost(make, world, shop!.left) : [el('span', { text: mod ? T.inStock(n) : T.tilesLeft(n) })];
        if (makes && !mod) what[0].textContent = T.aTile(what[0].textContent!);
        cost.replaceChildren(...what, ...(being ? [el('span', { class: 'mb-being', text: T.building(being) })] : []));
        btn.querySelector('.mb-count')!.textContent = makes ? '' : String(n);
        btn.setAttribute('aria-label', `${mod ? cargoName(mod) : CABLE.name}: ${[...cost.children].map((q) => q.textContent).join(', ')}`);
        continue;
      }
      btn.querySelector('.cost')!.textContent = mod ? copy.moonPanel.moonToolbar.landed(n) : copy.moonPanel.moonToolbar.tilesLeft(n);
      btn.querySelector('.mb-count')!.textContent = String(n);
      btn.setAttribute('aria-label', copy.moonPanel.moonToolbar.landedTilesLeft(mod ? cargoName(mod) : CABLE.name, mod, n));
    }
  }

  /** "Land here": while my first lander waits in lunar orbit, over a free plot; with the time of day there, since a
   *  base that lands in the dark, its tanks empty, has no power. */
  private refreshLand(): void {
    const { cx, cy } = this.renderer.centerChunk();
    const free = !this.state.here.claims.get(chunkKey(cx, cy));
    const show = this.state.here.world === 'moon' && !!this.state.baseHere && this.state.moonLanderWaiting() && free && this.renderer.isTileMode();
    this.landBtn.classList.toggle('hidden', !show);
    if (!show || this.landAt === chunkKey(cx, cy)) return;
    this.landAt = chunkKey(cx, cy);
    const { lat, lon } = tileToLonLat((cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK);
    const now = Date.now() + this.state.serverOffset;
    const next = nextSunChange(lat, lon, now);
    const left = fmtDuration(next.at - now);
    this.landBtn.textContent = next.sunUp ? copy.moonPanel.land.landHereNight(left) : copy.moonPanel.land.landHereDay(left);
    this.landBtn.classList.toggle('mb-dark', next.sunUp);
    this.landBtn.title = next.sunUp ? copy.moonPanel.land.nightOnThisPlot : copy.moonPanel.land.daylightHereForAnother(left);
  }
  /** the plot "Land here" was last worked out for */
  private landAt = '';
}

/** The solar storm at `world` (the Moon's: 'earth', flares.ts) coming or on, as a line; null: none. `minutes`: to the
 *  minute (the alert tray, redrawn every 15 s). */
export function stormLine(
  state: Pick<AppState, 'flares' | 'flaresOffset' | 'space'>,
  world: FlareWorld,
  minutes = false,
): { text: string; on: boolean } | null {
  const now = Date.now() + state.flaresOffset;
  // (heard of at the flare with a solar watch probe, else shortly before: sunwatch.ts)
  const s = stormHeard(state.flares, world, now, watchesSun(state));
  if (!s) return null;
  const t = (ms: number): string => fmtDuration(minutes ? Math.ceil(ms / 60_000) * 60_000 : ms);
  return s.start > now
    ? { text: copy.moonPanel.basePanel.stormIn(t(s.start - now)), on: false }
    : { text: copy.moonPanel.basePanel.stormLeft(t(s.end - now)), on: true };
}

/** In a storm, who takes a dose now and how much; `most`: with the highest dose there (the corner box). */
function stormCrew(life: MoonLife, most = false): string[] {
  const s = life.storm,
    c = copy.moonPanel.basePanel;
  if (!s) return [];
  const top = Math.max(0, ...(life.dose ?? []));
  return [
    c.stormOutside(s.outside, s.rateOut),
    ...(s.modules ? [c.stormModules(s.modules, s.rateIn)] : []),
    ...(s.landers ? [c.stormLanders(s.landers, s.rateIn)] : []),
    ...(most ? [c.highestDose(top, DOSE_LIMIT)] : []),
  ];
}
/** The doses of the crew at work in module `m`, and what they take now; '': none. */
const crewDose = (m: MoonModuleInfo): string =>
  m.rate || m.dose?.some((d) => d > 0)
    ? copy.moonPanel.moduleRow.doses((m.dose ?? Array.from({ length: m.workers }, () => 0)).join(' · '), DOSE_LIMIT, m.rate ?? 0)
    : '';

/** Has this city's solar watch probe got to its place (sunwatch.ts)? Its storms are heard of at the flare. */
export const watchesSun = (state: Pick<AppState, 'space'>): boolean => !!state.space?.done.includes('sunprobe');

/** The Deep Space Probe's row in the Custom missions tab. */
const DEEP_SPACE_EMOJI = '🌌';
