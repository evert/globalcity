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
  PAD_COUNTDOWN_MS,
  asteroidTrip,
  climbEnd,
  arrivesAt,
  awaitingSite,
  chunkKey,
  FLIGHT_MS,
  TRACKED_TRIP,
  rocketArrives,
  MISSION_SPEED,
  MODULES,
  moduleMinWorkers,
  moduleKw,
  MODULE_IDS,
  cargoName,
  GOODS,
  goodOn,
  isGoodId,
  LAUNCH_REGIONS,
  launchPlace,
  launchTakes,
  placeMayFail,
  placesIn,
  regionsFor,
  type LaunchPlace,
  type LaunchRegion,
  MACHINES_MAX,
  FC_KWH_PER_KG_H2,
  CHUNK,
  nextSunChange,
  tileToLonLat,
  RESOURCE_NAMES,
  LANDER_SEATS,
  MARS_CREW_LANDER_KIND,
  BARE_CRASH_ODDS,
  HABITAT_ROOM,
  SOLAR_KW,
  fmtHe3,
  shownHe3,
  type GoodId,
  type MaterialId,
  type PlayerStats,
  type MyMoonBase,
  type LifeStocks,
  CABLE,
  MATERIAL_IDS,
  planAt,
  placedKind,
  planRect,
  type MarsPlan,
  shopLeft,
  shopPlans,
  shopRows,
  type ShopId,
  PAYLOAD_PER_LAUNCH,
  PHASE_NAMES,
  MISSIONS,
  MISSION_KINDS,
  flightMsAt,
  planetOf,
  isPlanetKind,
  bodyInText,
  VENUS_LANDERS,
  FIRST_LANDING_SCIENCE,
  missionLock,
  missionsShown,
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
  moduleOfKind,
  moduleKind,
  canisterKind,
  canisterOfKind,
  CRATE_HOLDS,
  isCanisterHolds,
  homeOxygen,
  domeHomes,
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
  MARSBASE_MILESTONE,
  marsModuleLock,
  onPad,
  onPlots,
  METEORITE,
  STEEL_WORKS,
  ironAt,
  isSteelWork,
  worksHold,
  type MyMarsBase,
  cargoIdsOf,
  defOf,
  isModuleId,
  isDomeId,
  isLineId,
  isRoomId,
  lineOfTool,
  roomOfTool,
  DOME_STOCKS,
  DOMES_MAX,
  STATIONS_MAX,
  STATION_SIDES,
  stationSide,
  domeBeds,
  domeJobs,
  roomsKw,
  roomFits,
  type DomeInfo,
  homeward,
} from '@globalcity/shared';
import { versioned } from './assets.ts';
import { roomImage } from './marsdome.ts';
import { afterPress } from './afterpress.ts';
import { cargoThumb } from './marsbaseart.ts';
import { Toolbar, type ToolLook } from './toolbar.ts';
import { craftPic, planet, rocketPic, SPIN_MS, spinPlanets } from './launchart.ts';
import { artOf } from './custom.ts';
import type { AppState } from './state.ts';
import type { Actions } from './actions.ts';
import type { Renderer } from './renderer.ts';
import { addShortcuts } from './keys.ts';
import type { Panels } from './panels.ts';
import { PushBell } from './pushbell.ts';
import type { PushPlayer } from './push.ts';
import type { ToolIcons } from './icons.ts';
import { ICON_GROUND, MARS_GROUPS, MARS_TOOLS, MOON_TOOLS, hasMoonToolIcon, moonToolName, paintArtIcon, paintMoonToolIcon } from './moontools.ts';
import { goToWorld } from './address.ts';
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
  outlineNow,
  fmtTonnes,
  groundOf,
} from './moonwork.ts';
import { MARS_PIPE, MARS_TRACK } from './marsfreight.ts';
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

/** The base def of the world I'm on (the Moon's off the Moon and Mars). */
const baseWorldHere = (state: AppState): BaseWorld => baseWorldOf(state.here.world);
/** What a rocket to `world` carries is called: its names there (lunar.ts cargoName, goods.ts GOODS, CABLE), and the rover's. */
export function cargoLabel(id: string, world?: BaseWorld): string {
  if (id === 'meteorite') return copy.marsBase.meteorite;
  if (isModuleId(id)) return cargoName(id, world);
  if (id === 'rover') return copy.marsBase.items.rover;
  if (id === 'cable') return CABLE.name;
  if (id === 'track' || id === 'pipe') return copy.moonBuildings[id].name;
  if (isRoomId(id)) return copy.moonBuildings.rooms[id].name;
  return isGoodId(id) ? GOODS[id].name : id;
}
/** "$2.4M", "$800k" */
const shortMoney = (n: number): string => (n >= 1e6 ? `$${+(n / 1e6).toFixed(2)}M` : `$${Math.round(n / 1000)}k`);
const tonnes = (t: number): string => `${Number.isInteger(t) ? t : t.toFixed(1)} t`;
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

/** Power cable's picture, small. */
function cableThumb(): HTMLElement {
  const c = el('canvas', { class: 'mb-thumb', 'aria-hidden': 'true' });
  paintMoonToolIcon(c, 'wire');
  return c;
}
/** A Mars cargo item's picture, small: a module's own art, on Mars's ground (style.css; the toolbar's icons have the
 *  Moon's painted in). */
function marsThumb(id: CargoId | ShopId): HTMLElement {
  if (isRoomId(id) || id === 'track' || id === 'pipe') {
    const c = el('canvas', { class: 'mb-thumb', 'aria-hidden': 'true' });
    if (id === 'track' || id === 'pipe') paintLineIcon(c, id);
    else paintArtIcon(c, roomImage(id), undefined, undefined, true);
    return c;
  }
  if (!isModuleId(id)) return cargoThumb(id);
  const kind = (MARS_BASE.kinds as Partial<Record<ModuleId, string>>)[id] ?? moduleKind(id),
    art = artOf(kind, 'mars');
  // (Mars's drawing of a Moon module; what is only Mars's has its own)
  const src = art === kind ? CUSTOM_BUILDINGS[kind]?.image : `/assets/buildings/${art}.png`;
  return el('img', { class: 'mb-thumb', src: src ?? '', alt: '' });
}

/** Track's picture: a straight tile of it, on Mars's ground if `ground`. */
function paintLineIcon(c: HTMLCanvasElement, id: 'track' | 'pipe', ground?: string): void {
  c.width = c.height = 32;
  const img = new Image();
  img.onload = () => {
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    if (ground) {
      g.fillStyle = ground;
      g.fillRect(0, 0, 32, 32);
    }
    g.drawImage(img, 10 * 16, 0, 16, 16, 0, 0, 32, 32);
  };
  img.src = versioned(`/assets/vehicles/${id === 'track' ? MARS_TRACK : MARS_PIPE}.png`);
}

/** A cargo item's picture, small, on world W. */
const cargoPic = (id: CargoId, W: BaseWorld): HTMLElement => (W.id === 'mars' ? marsThumb(id) : id === 'cable' ? cableThumb() : thumb(id as ModuleId));

/** What a city keeps of good `id` on the Earth, as its stats say. */
const cityStock = (stats: PlayerStats | null | undefined, id: GoodId): number => (id === 'he3' ? (stats?.he3?.kg ?? 0) : (stats?.made?.[id]?.t ?? 0));
/** What the rooms of dome `m` draw, kW (none: no dome). */
const domeRoomsKw = (state: AppState, m: MoonModuleInfo): number =>
  isDomeId(m.id) ? roomsKw((state.myBase?.domes ?? []).find((d) => d.x === m.x && d.y === m.y)?.rooms ?? []) : 0;
/** A dome's supply that lasts fewer days than this is shown in red. */
const DOME_LOW_DAYS = 3;
/** Power cable packs this many tiles at a time. */
const CABLE_STEP = 10;

/** What the Missions dialog's Active tab needs of the page: following a flight in space, and the Earth's map. */
export interface FlightFinder {
  /** is there a space view to follow flights in (WebGL)? */
  canFollow(): boolean;
  /** is space closed to us (no observatory yet)? */
  locked(): boolean;
  /** follow flight `id`, as a double-click on it does (`tell`: say so if space is closed to us) */
  follow(id: string, tell?: boolean): void;
  /** to tile (x, y) of the Earth's flat map (a capsule at sea) */
  toSea(x: number, y: number): void;
  /** to Venus' map, with my landers' panel */
  toVenus(): void;
  toMars(): void;
  /** the mayor whose missions these are (for the 🔔), and how to tell them something went wrong */
  mayor(): PushPlayer;
  toast(msg: string, kind: 'error'): void;
}
type LaunchTab = 'launch' | 'active';
interface Pack {
  crew: number;
  load: Manifest;
}
/** What a base of mine adds to packing its rocket, beyond its place's rules (launchplaces.ts). */
interface PackRules {
  /** the load it must be: a starter load */
  first?: number;
  /** lines over the list */
  head?(): HTMLElement[];
  /** why module `id` can't be packed yet, or ''; whether the one there may be is there */
  lock?(id: ModuleId): string;
  there?(id: ModuleId): boolean;
  /** what the base holds of a good */
  held?(id: GoodId): number;
  /** what the crew needs there */
  crew?(p: Pack): HTMLElement[];
  /** what stops it, before its weight does; after */
  before?(p: Pack): string | null;
  after?(p: Pack): string | null;
  /** the way there (ms), when not its mission's */
  ms?(): number;
}
const EMPTY = (): Pack => ({ crew: 0, load: {} });

/** An Active card's progress bar; none once it's full. */
const flightBar = (pct: number): HTMLElement[] =>
  pct >= 100 ? [] : [el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` }))];

/** A launch is heard of within this long, or it was refused. */
const LAUNCH_HEARD_MS = 10_000;
/** My flight that wasn't there `before`, on its way out (not a crew's way home, which starts by itself); none: undefined. */
export const launchedFlight = (flights: readonly FlightInfo[], me: string | undefined, before: ReadonlySet<string>): FlightInfo | undefined =>
  flights.find((f) => !!me && f.ownerId === me && !homeward(f) && !before.has(f.id));

/** The spaceport's Launch panel (the dock's Missions, on every world's page): a destination (launchplaces.ts), what to
 *  send there (a mission, or a rocket to pack for my base, or for a stranded one), and one foot for every launch; and
 *  a tab for my city's flights under way, each a click from following it in space. */
export class LaunchPanel {
  readonly root: HTMLElement;
  /** the destinations */
  private readonly dest: HTMLElement;
  private readonly body: HTMLElement;
  private readonly foot: HTMLElement;
  private readonly tabBtns = new Map<LaunchTab, HTMLButtonElement>();
  private readonly activeCount: HTMLElement;
  /** the Active tab's cards: kept (their cards come and go each second), so a click on one lands as they do */
  private readonly activeList: HTMLElement;
  /** the Active tab's 🔔: push notifications of all my missions, those to come too */
  private readonly bell: PushBell;
  /** the tab showing: Launch, but Active after a launch (to watch it go) */
  private tab: LaunchTab = 'launch';
  /** what each Active card does when clicked, by its craft's id */
  private goes = new Map<string, () => void>();
  /** the card pressed (it may be drawn anew before the press ends) */
  private pressed: string | null = null;
  /** the destination picked (null: where the next mission goes), and since when its planet turns */
  private region: string | null = null;
  private spinSince = 0;
  /** the region last scrolled into view */
  private inView = '';
  /** at each region: the load place showing ('missions': its missions; none: the first), and the mission picked (none:
   *  the next one), by place id */
  private at: Partial<Record<string, string>> = {};
  private picks: Partial<Record<string, string>> = {};
  /** what the next rocket to each load place carries, and the row of it open to read about */
  private packs: Partial<Record<string, Pack>> = {};
  private about: string | null = null;
  /** the stranded base (its id) the next lander goes to, and its supplies; null: my own base's landers */
  private rescueId: string | null = null;
  private rescuePack: Manifest = {};
  /** Send parked lander pressed once with my base's last one: the next press does it */
  private hopSure = false;
  /** Launch pressed once with no free pad there (for which place, or rescue): the next press does it */
  private launchSure: string | null = null;
  private askedBase = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private spin: ReturnType<typeof setInterval> | null = null;
  /** what it says of the next rocket ('': it's on the pad) */
  private waiting = '';

  /** render, for what isn't my own click (afterpress.ts) */
  private readonly redraw: () => void;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
    private readonly finder: FlightFinder,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: copy.moonPanel.launchPanel.close }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.dest = el('div', { class: 'lm-dest', role: 'tablist' });
    this.body = el('div', { class: 'mb-body' });
    this.foot = el('div', { class: 'mb-foot' });
    this.activeCount = el('span', { class: 'mb-tab-n hidden' });
    const tabs = el('div', { class: 'world-tabs mb-tabs', role: 'tablist' });
    for (const [t, label] of [
      ['launch', copy.moonPanel.launchPanel.launch],
      ['active', copy.moonPanel.launchPanel.active],
    ] as const) {
      const b = el('button', { class: 'btn world-tab', type: 'button', role: 'tab' }, label, ...(t === 'active' ? [this.activeCount] : []));
      b.onclick = () => {
        if (this.tab === t) return;
        this.tab = t;
        this.body.scrollTop = 0;
        this.render();
        if (t === 'active') void this.bell.refresh();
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
      this.dest,
      this.body,
      this.foot,
    );
    this.panels.register(this.root);
    // (never between a press and its click: the button would be gone)
    this.redraw = afterPress(this.root, () => this.render());
    state.on('moon', this.redraw);
    state.on('venus', this.redraw);
    state.on('mars', this.redraw);
    state.on('moon', () => this.watchLaunch());
  }

  /** Launched: my flights before it, till the new one is heard of; not once that takes this long (it was refused). */
  private launched: { before: Set<string>; until: number } | null = null;
  /** Launched from here: the dialog out of the way, and the camera to the rocket on its pad as soon as it's there. */
  private goWatch(): void {
    this.launched = { before: new Set(this.state.flights.map((f) => f.id)), until: performance.now() + LAUNCH_HEARD_MS };
    this.panels.close(this.root);
  }
  private watchLaunch(): void {
    if (!this.launched) return;
    const { before, until } = this.launched,
      f = performance.now() < until ? launchedFlight(this.state.flights, this.state.me?.id, before) : null;
    if (f === undefined) return;
    this.launched = null;
    if (f) this.finder.follow(f.id, false);
  }

  /** Open it to pack a rescue to stranded base `id`. */
  openRescue(id: string): void {
    this.tab = 'launch';
    this.region = launchPlace('lander').region;
    this.rescueId = id;
    this.rescuePack = {};
    this.hopSure = false;
    this.launchSure = null;
    if (this.root.classList.contains('hidden')) this.toggle();
    else this.render();
  }

  toggle(): void {
    if (this.panels.toggle(this.root)) {
      this.launchSure = null;
      this.actions.askMoonBase();
      this.actions.askVenus();
      this.actions.askMars();
      // (always opens on Launch)
      this.tab = 'launch';
      this.render();
      this.spin ??= setInterval(() => {
        if (!this.root.classList.contains('hidden')) return spinPlanets(this.dest);
        clearInterval(this.spin!);
        this.spin = null;
      }, SPIN_MS);
      this.timer ??= setInterval(() => {
        if (this.root.classList.contains('hidden')) {
          clearInterval(this.timer!);
          this.timer = null;
        } else if (
          this.waiting !== this.rocketWait() ||
          (this.state.asteroid && !this.state.asteroid.end) || // (its flight gets shorter)
          this.state.myMoonBase?.inFlight.length ||
          this.state.myMoonBase?.homeward.length ||
          this.myFlights().length ||
          this.myRescues().length ||
          this.myCapsules().length
        )
          this.redraw();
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
  private render(): void {
    if (this.root.classList.contains('hidden')) return;
    this.waiting = this.rocketWait();
    const b = this.state.myMoonBase;
    const scroll = this.body.scrollTop;
    for (const [t, btn] of this.tabBtns) {
      btn.classList.toggle('selected', t === this.tab);
      btn.setAttribute('aria-selected', String(t === this.tab));
    }
    this.dest.classList.toggle('hidden', b === undefined || this.tab === 'active');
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
    this.renderRegions();
    const region = this.regionNow(),
      { loads, missions } = this.placesAt(region);
    const stranded = loads.some((p) => p.flies(0) === 'lander') ? this.state.strandedBases() : [],
      to = stranded.find((q) => q.id === this.rescueId);
    const load = to || (missions.length && this.at[region.id] === 'missions') ? null : (loads.find((p) => p.id === this.at[region.id]) ?? loads[0] ?? null);
    this.root.dataset.region = region.id;
    this.body.replaceChildren(
      ...(to
        ? this.rescueCargo(to)
        : [
            ...stranded.map((q) => this.strandedLine(q, copy.rescue.rescue, () => ((this.rescueId = q.id), (this.rescuePack = {}), (this.hopSure = false)))),
            ...this.placeList(region, loads, missions.length > 0, load),
            ...(load ? this.packing(load) : this.missions(region, missions)),
          ]),
    );
    const foot = to ? this.rescueFooter(to) : load ? this.packFooter(load) : this.missionFooter(this.picked(region, missions));
    this.foot.replaceChildren(...foot);
    this.foot.classList.toggle('hidden', !foot.length);
    this.body.scrollTop = scroll;
  }

  /** The region showing: the one picked, or where the next mission to do goes. */
  private regionNow(): LaunchRegion {
    const all = regionsFor(this.state.space);
    let now = all.find((r) => r.id === this.region);
    if (!now) {
      const ready = (k: MissionKind): boolean => !MISSIONS[k].needs || this.done(MISSIONS[k].needs);
      const next = missionsShown(this.state.space).find((k) => k !== 'lander' && k !== 'venus' && !this.done(k) && !MISSIONS[k].satellite && ready(k));
      const id = (next && launchPlace(next).region) ?? launchPlace('lander').region;
      now = all.find((r) => r.id === id) ?? all[0] ?? LAUNCH_REGIONS[0];
      this.region = now.id;
      this.spinSince = performance.now();
    }
    return now;
  }
  /** What there is to launch to at region `r`: the loads that can be packed, and the missions (with the loads that
   *  can't yet, locked). */
  private placesAt(r: LaunchRegion): { loads: LaunchPlace[]; missions: LaunchPlace[] } {
    const all = placesIn(r.id, this.state.space),
      loads = all.filter((p) => p.pack && p.open(this.state.space));
    return { loads, missions: all.filter((p) => !loads.includes(p)) };
  }
  /** The regions, a tab each, the one showing with its planet turning; they scroll sideways when they don't fit. */
  private renderRegions(): void {
    const now = this.regionNow(),
      scroll = this.dest.scrollLeft;
    let sel: HTMLElement | null = null;
    this.dest.replaceChildren(
      ...regionsFor(this.state.space).map((r) => {
        const on = r === now;
        const bodies = placesIn(r.id, this.state.space).map((p) => p.body);
        const b = el(
          'button',
          { type: 'button', role: 'tab', 'aria-selected': String(on), class: on ? 'on' : '' },
          planet(r.faces.find((id) => bodies.includes(id)) ?? bodies[0], on, this.spinSince),
          r.name,
        );
        if (on) sel = b;
        b.onclick = () => {
          if (this.region !== r.id) this.spinSince = performance.now();
          this.region = r.id;
          this.about = null;
          this.body.scrollTop = 0;
          this.render();
        };
        return b;
      }),
    );
    this.dest.scrollLeft = scroll;
    if (sel && this.inView !== now.id) (sel as HTMLElement).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.inView = now.id;
  }
  /** The places at region `r` to choose from, when there are two or more: each load, and the missions together. */
  private placeList(r: LaunchRegion, loads: LaunchPlace[], missions: boolean, now: LaunchPlace | null): HTMLElement[] {
    if (loads.length + +missions < 2) return [];
    const pick = (id: string, name: string, on: boolean): HTMLElement => {
      const b = el('button', { class: `btn${on ? ' on' : ''}`, type: 'button', 'aria-pressed': String(on) }, name);
      b.onclick = () => {
        this.at[r.id] = id;
        this.about = null;
        this.body.scrollTop = 0;
        this.render();
      };
      return b;
    };
    return [
      el(
        'div',
        { class: 'lm-what' },
        ...loads.map((p) => pick(p.id, p.name, p === now)),
        ...(missions ? [pick('missions', copy.moonPanel.launchPanel.missions, !now)] : []),
      ),
    ];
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
      ...(m.bare ? [padRisk(to?.noRoom ? 1 : BARE_CRASH_ODDS)] : []),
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
    return [
      this.strandedLine(b, copy.rescue.cancel, () => (this.rescueId = null)),
      sect(copy.moonPanel.cargo.supplies),
      ...SUPPLY_IDS.map((id) =>
        this.goodRow(id, this.rescuePack, left, undefined, (n) => {
          this.rescuePack = { ...this.rescuePack, [id]: n };
          this.render();
        }),
      ),
    ];
  }
  /** With a lander parked at my own base: it, sent to `b` instead of one from the Earth (sooner, and no launch to pay). */
  private rescueHop(b: StrandedBase): HTMLElement[] {
    const life = this.state.myMoonBase?.life,
      parked = life?.modules.filter((m) => m.lander === 'parked') ?? [],
      l = parked.find((m) => m.id === 'pad') ?? parked[0],
      ms = HOP_MS / MISSION_SPEED;
    if (!life || !l || this.now() + ms >= b.stranded.until || this.rescueFull(b)) return [];
    const last = life.landers <= 1 && life.crew > 0,
      ask = last ? copy.rescue.lastLander : this.rescueBare(b) ? copy.rescue.sendSure : null;
    const go = hopButton(this.hopSure && ask ? ask : copy.rescue.sendParked(fmtDuration(ms)), !!ask && this.hopSure, () => {
      if (ask && !this.hopSure) {
        this.hopSure = true;
        this.render();
        return;
      }
      if (!this.actions.moonHop(b.id, { x: l.x, y: l.y })) return;
      this.rescueId = null;
      this.goWatch();
    });
    return [el('div', { class: 'mb-row' }, go)];
  }
  /** No free pad at stranded base `b`: a lander to it may crash. */
  private rescueBare(b: StrandedBase): boolean {
    return !this.state.moonBases.find((q) => q.id === b.id)?.padsFree;
  }
  /** No room there at all: none can go. */
  private rescueFull(b: StrandedBase): boolean {
    return !!this.state.moonBases.find((q) => q.id === b.id)?.noRoom;
  }
  /** The chance a lander to my own base crashes: 0 with a free pad, or its first. */
  private moonOdds(): number {
    const b = this.state.myMoonBase;
    return !b || b.cx === null || b.life?.padsFree ? 0 : b.noRoom ? 1 : BARE_CRASH_ODDS;
  }
  /** What stops a rescue, and its Launch button. */
  private rescueFooter(b: StrandedBase): HTMLElement[] {
    const late = this.now() + FLIGHT_MS / MISSION_SPEED >= b.stranded.until;
    const why = this.state.cantRescue ?? (late ? copy.rescue.tooLate : this.rescueFull(b) ? copy.rescue.noRoom : checkRescueCargo(this.rescuePack));
    return [
      ...this.rescueHop(b),
      ...this.launchFoot({
        place: launchPlace('lander'),
        kind: 'lander',
        why,
        ms: FLIGHT_MS,
        load: { crew: 0, load: this.rescuePack },
        bare: this.rescueBare(b) && !this.rescueFull(b) ? BARE_CRASH_ODDS : 0,
        clear: () => (this.rescuePack = {}),
        launch: () => {
          if (!this.actions.rescue(b.id, this.rescuePack)) return false;
          this.rescueId = null;
          this.rescuePack = {};
          return true;
        },
      }),
    ];
  }
  /** What a lander's touchdown adds to the world's research: only my city's first adds any. */
  private landerScience(): string {
    return copy.moonPanel.landerScience.yourCitysFirstLandingAdds(MISSIONS.lander.science + FIRST_LANDING_SCIENCE);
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
  /** The mission picked at region `r` of those there, or the next one to do: the first not done yet that may fly. */
  private picked(r: LaunchRegion, there: LaunchPlace[]): LaunchPlace {
    const p = there.find((q) => q.id === this.picks[r.id]);
    if (p) return p;
    const open = there.filter((q) => !this.finished(q.flies(0)) && !this.underWay(q.flies(0)));
    return open.find((q) => this.state.space?.cant[q.flies(0)] === null) ?? open[0] ?? there[0];
  }

  /** What mission k's row says on its right: done, in orbit, under way, locked, or its science. */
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
      return { text: '🔒', cls: 'locked', why: lock.why };
    }
    const sci = this.state.space?.nextScience?.[k] ?? m.science;
    return { text: sci ? `🔬 +${sci.toLocaleString('en-US')}` : '', cls: '' };
  }

  /** The missions at region `r`: a row each, or a tile each where there are many bodies; the way to the one picked's
   *  craft under them. */
  private missions(r: LaunchRegion, there: LaunchPlace[]): HTMLElement[] {
    const now = this.picked(r, there);
    const list = el('div', { class: r.grid ? 'lm-bodies' : 'lm-list', role: 'listbox', 'aria-label': copy.moonPanel.launchPanel.missions });
    for (const p of there) {
      const k = p.flies(0),
        m = MISSIONS[k],
        st = this.status(k);
      const row = el(
        'button',
        { class: `lm-m ${st.cls}${p === now ? ' on' : ''}`, type: 'button', role: 'option', 'aria-selected': String(p === now) },
        ...(r.grid
          ? [planet(p.body), el('span', { text: p.name }), el('span', { class: 'st', text: st.text })]
          : [craftPic(k), el('span', {}, m.name, el('small', { text: m.does })), el('span', { class: 'st', text: st.text })]),
      );
      if (st.why) row.title = st.why;
      row.onclick = () => {
        this.picks[r.id] = p.id;
        this.render();
      };
      list.append(row);
    }
    const k = now?.flies(0);
    // (the deep space probes bring nothing but science)
    return [
      ...(r.grid ? [sect(copy.missions.researchProbe.does)] : []),
      list,
      ...(k === 'venus' ? this.venusWork() : k === 'marsrover' ? this.marsWork() : []),
    ];
  }

  /** What my base at load place `p` adds to its rules. */
  private rules(p: LaunchPlace): PackRules {
    const moon = this.state.myMoonBase;
    if (p.id === 'moonbase')
      return {
        head: () => this.site(),
        // (its ice mine waits for the base's rover to find ice: rover.ts)
        lock: (id) => (id === 'icemine' && !moon?.ice ? ICE_LOCK : ''),
        there: (id) => !!moon?.uniques.includes(id),
        held: (id) => moon?.goodsHeld?.[id] ?? 0,
        before: () => this.state.cantLaunch ?? null,
        after: (q) => (moon ? null : checkFirstLander(q.load, q.crew)) ?? this.crewProblem(q),
        ms: () => FLIGHT_MS * (moon?.tracking ? TRACKED_TRIP : 1),
      };
    if (p.id === 'marsbase')
      return {
        ...(this.state.space?.marsLoad !== undefined ? { first: this.state.space.marsLoad } : {}),
        // (a module the city hasn't unlocked yet: marsmilestone.ts MARS_PEOPLE)
        lock: (id) => marsModuleLock(id, this.state.stats?.unlocked ?? [])?.lock ?? '',
        crew: (q) => this.crewHave(q.crew),
        before: (q) => this.marsProblem(q),
      };
    return {};
  }
  /** What the rocket to load place `p` carries: my packing, or the load it must be. */
  private aboard(p: LaunchPlace): Pack {
    const { first } = this.rules(p);
    return first === undefined ? (this.packs[p.id] ??= EMPTY()) : { crew: 0, load: p.pack!.kits![first] };
  }
  /** What the rocket to `place` carries, to pack: crew, supplies, modules (and machines), by the world's rules;
   *  each a row with its weight and stepper. */
  private packing(place: LaunchPlace): HTMLElement[] {
    const W = place.pack!,
      rules = this.rules(place),
      p = this.aboard(place),
      M = copy.moonPanel.cargo;
    if (rules.first !== undefined) return this.starter(rules.first, W);
    const left = W.payloadT - manifestTonnes(p.load, p.crew, W),
      fits = (t: number): boolean => t <= left + 1e-9;
    const set = (id: CargoId, n: number): void => {
      p.load = { ...p.load, [id]: n };
      if (n <= 0) delete p.load[id];
      this.render();
    };
    const counted = (id: CargoId, step: number, most: number, about: string, lock = '', there = false): HTMLElement => {
      const n = p.load[id] ?? 0,
        t = manifestTonnes({ [id]: step }, 0, W);
      return this.row({
        id,
        pic: cargoPic(id, W),
        name: cargoLabel(id, W),
        note: lock,
        tonnes: n ? manifestTonnes({ [id]: n }, 0, W) : t,
        n,
        ctl: lock
          ? el('span', { class: 'mb-step muted mb-lock', text: '🔒' })
          : there
            ? el('span', { class: 'mb-step muted lm-there', text: M.alreadyThere })
            : this.stepper(n, cargoLabel(id, W), { less: n > 0, more: n + step <= most && fits(t) }, (k) => set(id, k), step),
        about,
      });
    };
    const modules = cargoIdsOf(W).filter((id): id is ModuleId => isModuleId(id) && id !== 'lander');
    const moduleRow = (id: ModuleId): HTMLElement[] => {
      const d = defOf(id, W);
      // (one waiting on research is kept out of sight: the helium 3 mine)
      if (d.tech && !hasTech(d.tech, this.state.science?.pool ?? 0)) return [];
      const kw = id === 'solar' ? (W.id === 'moon' ? M.kwByDay(SOLAR_KW) : '') : d.kw ? `${d.kw} kW${d.workers > 1 ? ' a worker' : ''}` : '';
      const about = [d.blurb, kw, workersText(d.workers, moduleMinWorkers(id, W)), `${d.w}×${d.h}`].filter(Boolean).join(' · ');
      return [counted(id, 1, d.unique ? 1 : Infinity, about, rules.lock?.(id), d.unique && rules.there?.(id))];
    };
    const crewDays = W.crewSupplyDays ? copy.marsBase.manifest.crewSupplies(W.crewSupplyDays) : '';
    return [
      ...(rules.head?.() ?? []),
      sect(M.crewTitle),
      this.row({
        id: 'crew',
        pic: el('span', { class: 'mb-icon', text: '🧑‍🚀' }),
        name: copy.moonPanel.launchPanel.astronauts,
        // (what my base holds for them, and needs)
        note: (p.crew && rules.crew?.(p)) || '',
        tonnes: (p.crew || 1) * W.seatT,
        n: p.crew,
        ctl: this.stepper(p.crew, M.crewTitle, { less: p.crew > 0, more: p.crew < W.crewSeats && fits(W.seatT) }, (n) => ((p.crew = n), this.render())),
        about: crewDays,
      }),
      sect(M.supplies),
      // (the base's supplies, and what else the city has of its goods for it)
      ...W.goods
        .filter((id) => GOODS[id].free || GOODS[id].supply || cityStock(this.state.stats, id) >= 1 || p.load[id])
        .map((id) => this.goodRow(id, p.load, left, W, (n) => set(id, n), rules.held?.(id))),
      ...(W.modules.length || W.machines.length
        ? [
            sect(W.machines.length ? copy.moonPanel.launchPanel.modulesAndRovers : M.modules),
            ...W.machines.map((id) => counted(id, 1, MACHINES_MAX, '')),
            ...modules.flatMap(moduleRow),
            counted('cable', CABLE_STEP, CABLE.maxTiles, M.connectsModulesThatDontTouch),
            // (the extra lander last)
            ...(cargoIdsOf(W).includes('lander') ? moduleRow('lander') : []),
          ]
        : []),
    ];
  }
  /** Starter load i of `W`, as it goes. */
  private starter(i: number, W: BaseWorld): HTMLElement[] {
    const load = W.kits![i];
    return [
      sect(copy.moonPanel.launchPanel.starterLoad(i + 1)),
      ...(Object.keys(load) as CargoId[]).map((id) => {
        const good = isGoodId(id) ? goodOn(id, W) : null,
          n = load[id]!;
        return this.row({
          id,
          pic: good ? el('span', { class: 'mb-icon', text: good.icon }) : cargoPic(id, W),
          name: good ? good.name : cargoLabel(id, W),
          note: '',
          tonnes: manifestTonnes({ [id]: n }, 0, W),
          n,
          ctl: el('span', { class: 'lm-count', text: String(good ? Math.ceil(n / good.packStep) : n) }),
          about: '',
        });
      }),
    ];
  }
  /** One of the goods aboard (`W`: the base's world; `held`: what the base has of it, against its room): its count by
   *  packing steps, its weight beside it. */
  private goodRow(id: GoodId, load: Manifest, left: number, W: BaseWorld | undefined, set: (n: number) => void, held = 0): HTMLElement {
    const good = goodOn(id, W),
      n = load[id] ?? 0,
      step = good.packStep,
      t = good.unit === 't' ? 1 : 0.001,
      have = good.free ? Infinity : Math.floor(cityStock(this.state.stats, id) + 1e-6);
    const room = good.baseMax === undefined ? Infinity : Math.floor(good.baseMax - held + 1e-6);
    const most = Math.max(0, Math.min(have, room, good.landerMax));
    return this.row({
      id,
      pic: el('span', { class: 'mb-icon', text: good.icon }),
      name: good.name,
      note: good.free ? '' : copy.moonPanel.launchPanel.inStock(good.fmt(have)),
      tonnes: (n || step) * t,
      n,
      ctl: this.stepper(
        n,
        good.name,
        { less: n > 0, more: n < most && Math.min(step, most - n) * t <= left + 1e-9 },
        (k) => set(Math.min(k, most)),
        step,
        (k) => String(Math.ceil(k / step)),
      ),
      about: id === 'hydrogen' ? copy.moonPanel.cargo.burnsWithOxygen(Math.round(good.landerMax * 8)) : '',
    });
  }
  /** What a crew to Mars needs, held and needed: the fuel to fly everyone home (on Mars but for the domes' people, on the way, aboard) in my
   *  base's tanks (kg), and room in its powered habitats. */
  private crewNeeds(crew: number): Record<'methane' | 'oxygen' | 'room', [number, number]> {
    const base = this.state.myBase;
    // (the Earth's pages hear of my base once asked: then as it changes)
    if (!base && !this.askedBase) this.askedBase = this.actions.askMarsBase();
    const s = base?.life?.stocks,
      f = MARS_BASE.returnFuel!;
    const all = (base?.crew ?? 0) + (base?.crewComing ?? 0) + crew,
      back = all - domeHomes(base);
    return {
      methane: [s ? stockOf(s, 'methane') : 0, f.methane * back],
      oxygen: [base?.life ? inTanks(base.life, 'oxygen') : 0, f.oxygen * back],
      room: [base?.life?.room ?? 0, all],
    };
  }
  /** Those figures, a line each, what falls short marked. */
  private crewHave(crew: number): HTMLElement[] {
    const B = copy.marsBase.panel,
      n = this.crewNeeds(crew);
    const line = (name: string, [held, need]: [number, number], text: string): HTMLElement =>
      el('span', { class: held < need ? 'bad' : '', text: `${name} ${text}` });
    const kg = ([held, need]: [number, number]): string => B.kg(Math.floor(held), need);
    return [
      line(B.methane, n.methane, kg(n.methane)),
      line(B.oxygen, n.oxygen, kg(n.oxygen)),
      line(copy.moonPanel.launchPanel.habitatRoom, n.room, B.of(...n.room)),
    ];
  }

  /** What stops the rocket packed for my base on Mars, if the client can tell (the server checks it all again). */
  private marsProblem(p: Pack): string | null {
    const cant = this.state.space?.cant ?? {},
      C = copy.marsBase.cant;
    if (!p.crew) {
      if (cant.marscargo) return cant.marscargo;
    } else if (!('marscrew' in cant)) return cant.marscargo ?? MARSBASE_MILESTONE.unlock;
    else if (cant.marscrew) return cant.marscrew;
    else {
      const { methane, oxygen, room } = this.crewNeeds(p.crew);
      if (methane[0] < methane[1] || oxygen[0] < oxygen[1]) return C.crewFuel;
      if (room[0] < room[1]) return room[0] ? C.room(room[0]) : C.habitat;
    }
    const base = this.state.myBase;
    const rovers = (base?.machines.filter((m) => !m.lost).length ?? 0) + (base?.cargo.reduce((n, c) => n + (c.manifest.rover ?? 0), 0) ?? 0);
    if (p.load.rover && rovers + p.load.rover > MACHINES_MAX) return C.machines(MACHINES_MAX);
    return null;
  }
  /** The foot of the rocket packed for `place`. */
  private packFooter(place: LaunchPlace): HTMLElement[] {
    const p = this.aboard(place),
      rules = this.rules(place),
      kind = place.flies(p.crew);
    return this.launchFoot({
      place,
      kind,
      why: rules.before?.(p) ?? checkManifest(p.load, p.crew, rules.there, place.pack) ?? rules.after?.(p) ?? null,
      ms: rules.ms?.() ?? flightMsAt(kind, this.now()),
      load: p,
      starter: rules.first !== undefined,
      bare: kind === 'lander' ? this.moonOdds() : kind === 'marscargo' && this.state.myBase?.nextBare ? MARS_BASE.bareCrashOdds : 0,
      ...(rules.first === undefined ? { clear: () => (this.packs[place.id] = EMPTY()) } : {}),
      launch: () => {
        if (!(kind === 'lander' ? this.actions.launch(p.load, p.crew) : this.actions.launchMission(kind, p.load, p.crew))) return false;
        this.packs[place.id] = EMPTY();
        return true;
      },
    });
  }
  /** Mission `place`'s foot: none with nothing more to launch (its craft there, or done for good). */
  private missionFooter(place: LaunchPlace | undefined): HTMLElement[] {
    if (!place) return [];
    const k = place.flies(0),
      mine = this.underWay(k);
    if (this.finished(k) || (mine && MISSIONS[k].satellite) || (k === 'marsrover' && this.roverMark())) return [];
    // (to the asteroid: shorter the closer it is, by the clock, whatever the missions' pace; the server says the last)
    const rock = k === 'asteroid' ? this.state.asteroid : null,
      trip = rock && asteroidTrip(rock, Date.now() + this.state.asteroidOffset + PAD_COUNTDOWN_MS);
    return this.launchFoot({
      place,
      kind: k,
      why: this.state.space
        ? (this.state.space.cant[k] ?? (rock && trip === null ? copy.asteroid.cant.late : null))
        : copy.moonPanel.launchPanel.askingMissionControl,
      // (without the seconds but for the last minutes)
      ms: trip ? (trip < 5 * 60_000 ? trip : Math.round(trip / 60_000) * 60_000) * MISSION_SPEED : rock ? null : flightMsAt(k, this.now()),
      launch: () => k !== 'lander' && this.actions.launchMission(k),
    });
  }
  /** Every launch's foot: its payload (`load`, `clear`: empty it), what stops it, its rocket, price, steel and hydrogen, the way
   *  there (`ms`, at the real pace; null: none, too late) and the odds, and Launch. `bare`: the chance it crashes for want of a free pad, which
   *  Launch asks about first (0: none); `starter`: a starter load, which has no odds to tell. */
  private launchFoot(f: {
    place: LaunchPlace;
    kind: MissionKind;
    why: string | null;
    ms: number | null;
    load?: Pack;
    clear?: () => void;
    bare?: number;
    starter?: boolean;
    launch: () => boolean;
  }): HTMLElement[] {
    const B = copy.moonPanel.launchPanel,
      { price } = f.place,
      { steel, hydrogen } = launchTakes(f.place, f.load?.load, f.load?.crew),
      stock = cityStock(this.state.stats, 'steel'),
      held = cityStock(this.state.stats, 'hydrogen');
    const out: HTMLElement[] = [];
    if (f.load) {
      const W = f.place.pack!,
        { crew, load } = f.load,
        all = manifestTonnes(load, crew, W),
        goods = manifestTonnes(Object.fromEntries(Object.entries(load).filter(([id]) => isGoodId(id))) as Manifest, 0, W),
        people = crew * W.seatT;
      const clear = el('button', { class: 'lm-clear', type: 'button' }, copy.moonPanel.cargo.clear);
      clear.onclick = () => (f.clear?.(), this.render());
      const part = (cls: string, t: number): HTMLElement => el('i', { class: cls, style: `width:${((t / W.payloadT) * 100).toFixed(2)}%` });
      out.push(
        el(
          'div',
          { class: 'mb-load' },
          el('span', { class: 'muted', text: copy.moonPanel.footer.payload }),
          ...(all && f.clear ? [clear] : []),
          el('span', { text: `${+all.toFixed(1)} / ${tonnes(W.payloadT)}` }),
        ),
        el('div', { class: 'lm-bar' }, part('crew', people), part('goods', goods), part('modules', all - people - goods)),
      );
    }
    // (nothing aboard yet: the button is off, and nothing to say)
    const why = f.why === copy.moonBuildings.checkManifest.packSomethingFirst ? null : f.why;
    // (the server says so too, of what is packed only once it's launched)
    const packed = f.load?.load.steel ?? 0;
    const short =
      packed && stock < steel
        ? copy.market.launchNeedsSteel(GOODS.steel.fmt(steel))
        : held < hydrogen
          ? copy.market.launchNeedsHydrogen(GOODS.hydrogen.fmt(hydrogen))
          : null;
    const stop = why ?? short ?? this.waiting;
    if (stop) out.push(el('p', { class: 'mb-why', text: `⚠ ${stop}` }));
    if (f.bare) out.push(padRisk(f.bare));
    const facts = [
      ...(f.ms === null ? [] : [B.flight(fmtDuration(f.ms / MISSION_SPEED))]),
      ...(placeMayFail(f.place) && !f.starter ? [B.fails(Math.round((this.state.space?.failChance ?? 0) * 100))] : []),
    ];
    const to = `${f.place.id} ${this.rescueId ?? ''}`,
      sure = !!f.bare && this.launchSure === to;
    const go = el('button', { class: `btn ${sure ? 'danger' : 'primary'}`, type: 'button' }, sure ? B.sure : B.launch);
    go.disabled = !!f.why || !!stop;
    // (launched: the panel gets out of the way, and the camera goes to it)
    go.onclick = () => {
      if (f.bare && !sure) {
        this.launchSure = to;
        this.render();
        return;
      }
      if (!f.launch()) return;
      this.launchSure = null;
      this.goWatch();
    };
    // (what it takes / what the city has)
    const uses = (amount: string, held: string, short: boolean): HTMLElement =>
      el('div', { title: B.inStock(held) }, el('span', { class: short ? 'bad' : '', text: amount }), el('span', { class: 'muted', text: ` / ${held}` }));
    out.push(
      el(
        'div',
        { class: 'lm-foot' },
        rocketPic(f.kind),
        el(
          'div',
          { class: 'lm-cost' },
          el('b', { class: this.state.funds < price ? 'bad' : '', text: shortMoney(price) }),
          uses(B.steel(GOODS.steel.fmt(steel)), GOODS.steel.fmt(stock), stock < steel),
          ...(!f.place.dv && !hydrogen ? [] : [uses(B.hydrogen(GOODS.hydrogen.fmt(hydrogen)), GOODS.hydrogen.fmt(held), held < hydrogen)]),
          ...facts.map((text) => el('div', { class: 'muted', text })),
        ),
        go,
      ),
    );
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
    const toMars = f.kind === 'mars' || f.kind === 'marsrover' || f.kind === 'marscargo' || f.kind === 'marscrew';
    if (stage === 'up') {
      head = toMars
        ? copy.moonPanel.flightCard.onWayMars
        : f.kind === 'asteroid' && now >= climbEnd(f)
          ? copy.asteroid.flight.onWay
          : f.kind === 'sunprobe' && now >= climbEnd(f)
            ? copy.moonPanel.flightCard.onWaySun
            : isPlanetKind(f.kind)
              ? copy.moonPanel.flightCard.onWayVenus
              : copy.moonPanel.flightCard.climbingOrbit;
      line = toMars
        ? copy.moonPanel.flightCard.reachesMarsIn(fmtDuration(f.arriveAt - now))
        : f.kind === 'venus' || f.kind === 'venusprobe'
          ? copy.moonPanel.flightCard.reachesVenusIn(fmtDuration(f.arriveAt - now))
          : f.kind === 'asteroid'
            ? copy.asteroid.flight.hitsIn(fmtDuration(f.arriveAt - now))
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
      from = f.leaveAt ?? f.launchAt;
      to = f.endAt ?? f.arriveAt;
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
      ...(this.state.myBase?.cargo.some((c) => c.id === f.id && c.bare) ? [padRisk(MARS_BASE.bareCrashOdds)] : []),
    );
  }

  /** A lander on its way, there or home. */
  private flight(m: FlightInfo): HTMLElement {
    if (m.rescue) return this.rescueFlight(m);
    const now = this.now();
    const f = missionFlight(m, now);
    const pct = Math.max(0, Math.min(100, ((now - m.launchAt) / Math.max(1, m.arriveAt - m.launchAt)) * 100));
    const waiting = !homeward(m) && awaitingSite(m, now);
    if (homeward(m))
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
      ...(m.bare ? [padRisk(this.state.myMoonBase?.noRoom ? 1 : BARE_CRASH_ODDS)] : []),
    );
  }

  /** Where the first lander goes, and, packing it, that the
   *  ones after it each need a free pad (or may crash). */
  private site(): HTMLElement[] {
    const b = this.state.myMoonBase;
    if (b && b.cx !== null) return [];
    return [
      el('p', { class: 'mb-site muted', text: copy.moonPanel.site.yourFirstLanderOrbitsMoon }),
      ...(this.done('lander') ? [] : [el('p', { class: 'mb-science', text: `🔬 ${this.landerScience()}` })]),
      ...(b || this.packs.moonbase?.load.pad ? [] : [el('p', { class: 'mb-site muted', text: copy.moonPanel.site.eachLanderAfterItNeeds })]),
    ];
  }

  /** My base has module `id` (one of those it gets just one of): placed, landed or on its way. */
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

  /** One row to pack: a picture, its name (a press shows what it is) with a note under it, its weight, and its stepper. */
  private row(r: {
    id: string;
    pic: HTMLElement;
    name: string;
    note: string | HTMLElement[];
    tonnes: number;
    n: number;
    ctl: HTMLElement;
    about: string;
  }): HTMLElement {
    const open = this.about === r.id && !!r.about;
    const name = el(
      'button',
      { class: 'nm', type: 'button', ...(r.about ? { 'aria-expanded': String(open) } : {}) },
      r.name,
      ...(r.note.length ? [el('span', { class: 'note' }, ...[r.note].flat())] : []),
    );
    name.onclick = () => {
      this.about = open ? null : r.id;
      this.render();
    };
    return el(
      'div',
      { class: `lm-row${r.n ? ' on' : ''}` },
      r.pic,
      name,
      el('span', { class: 't', text: r.tonnes < 0.95 ? `${Math.round(r.tonnes * 1000)} kg` : tonnes(r.tonnes) }),
      r.ctl,
      ...(open ? [el('span', { class: 'more', text: r.about })] : []),
    );
  }

  /** Why the crew can't come, if the client can tell (the server checks it all again). */
  private crewProblem({ crew, load }: Pack): string | null {
    const b = this.state.myMoonBase ?? null;
    if (!crew || b?.inFlight.length) return null;
    const habitats = (b?.life?.modules.filter((x) => x.id === 'habitat').length ?? 0) + (b?.stock.habitat ?? 0) + (load.habitat ?? 0);
    const room = habitats * HABITAT_ROOM;
    if ((b?.crew ?? 0) + crew <= room) return null;
    return room === 0 ? copy.moonPanel.crewProblem.crewNeedsHabitat : copy.moonPanel.crewProblem.yourHabitatsHaveRoomFor(room);
  }
}

/** The Active card an event happened in. */
function cardOf(t: EventTarget | null): HTMLElement | null {
  return t instanceof Element ? t.closest<HTMLElement>('[data-follow]') : null;
}

/** The middle of my base: of its modules, or of its plot while it has none; with more plots, of its first. */
export function baseCentre(b: MyMoonBase | null): { x: number; y: number } | null {
  if (!b || b.cx === null || b.cy === null) return null;
  const { cx, cy } = b;
  const mods = (b.life?.modules ?? []).filter((m) => !b.plots?.length || onPlots([[cx, cy]], m.x, m.y));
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

/** How the base is doing, in a line: the panel's headline and the top bar button's badge. All well: no text. */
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
    return { text: '', level: 'ok' };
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

  /** render, for what isn't my own click (afterpress.ts) */
  private readonly redraw: () => void;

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
    // (never between a press and its click: the button would be gone)
    this.redraw = afterPress(this.root, () => this.render());
    state.on('moon', this.redraw);
    state.on('mars', this.redraw);
    state.on('flares', this.redraw);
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
        } else this.redraw();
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
    const parts: HTMLElement[] = v.text ? [el('p', { class: `mb-verdict ${v.level}`, text: v.text })] : [];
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
    const draw = def.kw && m.state === 'running' ? kw(moduleKw(m.id, Math.max(1, m.workers), baseWorldHere(this.state)) + domeRoomsKw(this.state, m)) : '';
    // (what its workers make, for those that make something)
    const made = m.state === 'running' && m.workers && def.workers > 1 ? workOutput(m.id, m.workers, life.modules, groundOf(m)).total : '';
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

  /** render, for what isn't my own click (afterpress.ts) */
  private readonly redraw: () => void;

  constructor(
    private readonly state: AppState,
    open: () => void,
  ) {
    this.stats = [this.crew.root, this.landers.root, this.pads.root, this.sun.root];
    this.box = el('div', { id: 'moonHud', class: 'panel mb-hud hidden', role: 'button', tabindex: '0', title: copy.moonPanel.moonHud.yourBase });
    this.box.onclick = open;
    // (never between a press and its click: the button would be gone)
    this.redraw = afterPress(this.box, () => this.render());
    state.on('moon', this.redraw);
    state.on('mars', this.redraw);
    state.on('world', this.redraw);
    state.on('flares', this.redraw);
    setInterval(this.redraw, 15_000); // (the countdowns)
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
    const seats = life.seats ?? life.landers * LANDER_SEATS,
      back = flyBack(this.state, life.crew);
    const homeward = b.homeward.reduce((n, h) => n + h.crew, 0);
    const dark = life.modules.filter((m) => m.state === 'dark').length;
    const lander = landerLine(life);
    this.crew.set(
      copy.moonPanel.moonHud.inLanderIdle(life.crew, life.room, life.inLander, life.idle),
      copy.moonPanel.moonHud.crewRoomForInHabitats(life.crew, life.room, lander, life.idle, homeward),
      life.inLander ? 'bad' : life.crew === 0 || life.idle > 0 ? 'warn' : '',
    );
    this.landers.set(String(life.landers), copy.moonPanel.moonHud.landerSParked(life.landers, seats, back, back - seats), seats < back ? 'bad' : '');
    const mars = this.state.here.world === 'mars';
    this.pads.set(
      `${life.padsFree}/${life.pads}`,
      life.padsFree
        ? copy.moonPanel.moonHud.freeLandingPadS(life.padsFree, life.pads)
        : life.pads
          ? copy.moonPanel.moonHud.noFreeLandingPad
          : copy.moonPanel.moonHud.noLandingPadCrashRisk(Math.round(1 / (mars ? MARS_BASE.bareCrashOdds : BARE_CRASH_ODDS))),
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
      need = homeOxygen(back, W),
      { air, home } = oxygenParts(st.oxygen, back, W);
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
      ...(v.text ? [el('div', { class: `mb-hud-verdict ${v.level}`, text: v.text })] : []),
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
      // (out cleaning the arrays: seen on the map)
      ...(life.idle && !b.cleaning ? [el('div', { class: 'mb-hud-idle', text: copy.moonPanel.moonHud.crewIdle(life.idle) })] : []),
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
  /** ... or the outline shown, on my Mars base: by its first tile */
  private plan: MarsPlan | null = null;
  /** its picture, in the place of `pic` */
  private drawn: { id: ShopId; el: HTMLElement } | null = null;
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

  /** render, for what isn't my own click (afterpress.ts) */
  private readonly redraw: () => void;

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
    this.panels.register(this.root, {
      onClose: () => {
        this.at = this.plan = null;
        // (still editing with one of its rooms to place)
        if (!roomOfTool(this.state.tool)) this.state.setDomeOpen(null);
      },
    });
    state.on('tool', (t) => {
      // (a tool for the ground outside, by its key: out of the dome)
      if (!roomOfTool(t) && (!this.at || !inDomeTool(t))) this.state.setDomeOpen(null);
      // (on a phone the panel is over the dome: out of the way of a room to place)
      if (this.at && roomOfTool(t) && window.matchMedia('(max-width: 700px)').matches) this.panels.close(this.root, false);
    });
    // (never between a press and its click: the button would be gone)
    this.redraw = afterPress(this.root, () => this.render());
    state.on('moon', this.redraw);
    state.on('mars', this.redraw);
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
    this.plan = null;
    this.at = { id, kind, x, y, whose };
    const mine = this.state.here.world === 'mars' && this.state.myBase?.domes?.some((d) => d.x === x && d.y === y);
    this.state.setDomeOpen(mine ? { x, y } : null);
    this.show();
    return true;
  }

  /** Open the dialog of the outline over tile (x, y) of my Mars base: how its building comes along; false: none there. */
  openPlan(x: number, y: number, inDome = false): boolean {
    const plan = this.state.here.world === 'mars' ? planAt(this.state.myBase?.plans, x, y) : undefined;
    // (over a building only a room's counts: its dome is under it)
    if (!plan || (inDome && !isRoomId(plan.id))) return false;
    this.at = null;
    if (!isRoomId(plan.id)) this.state.setDomeOpen(null);
    this.plan = plan;
    this.show();
    return true;
  }

  private show(): void {
    this.panels.open(this.root);
    this.render();
    // (the countdowns; the server sends the base again as its life goes on)
    this.timer ??= setInterval(() => {
      if (this.root.classList.contains('hidden')) {
        clearInterval(this.timer!);
        this.timer = null;
      } else this.redraw();
    }, 15_000);
  }

  /** The outline's dialog. Built since: its module's; gone: none. */
  private renderPlan(was: MarsPlan): void {
    const b = this.state.myBase,
      plan = b?.plans?.find((q) => q.id === was.id && q.x === was.x && q.y === was.y);
    if (!b || !plan) {
      const m = b?.life?.modules.find((q) => q.id === was.id && q.x === was.x && q.y === was.y);
      if (!m || !this.open(placedKind(m), m.x, m.y)) this.panels.close(this.root);
      return;
    }
    const T = copy.moonPanel.workshop,
      O = T.outline,
      shops = b.life?.modules.filter((q) => q.id === 'workshop') ?? [];
    const now = outlineNow(
      plan,
      b.plans!,
      b.goods,
      { all: shops.length, running: shops.filter((q) => q.state === 'running').length * (b.shopSpeed ?? 1) },
      MARS_BASE,
    );
    if (this.drawn?.id !== plan.id) {
      this.drawn?.el.remove();
      this.drawn = { id: plan.id, el: marsThumb(plan.id) };
      this.drawn.el.classList.add('big');
      this.pic.after(this.drawn.el);
    }
    this.pic.hidden = true;
    this.title.textContent = isLineId(plan.id) ? T[plan.id](now.tiles.length) : cargoLabel(plan.id, MARS_BASE);
    this.sub.textContent = isModuleId(plan.id) ? defOf(plan.id, MARS_BASE).blurb : '';
    const [icon, text, level] = {
      building: ['🔨', O.building, 'ok'],
      queued: ['⏳', O.queued(now.place, now.of), 'idle'],
      short: ['⚠', now.waits ? O.waits(GOODS[now.waits].name) : '', 'warn'],
      stopped: ['⚠', O.stopped, 'warn'],
      noShop: ['⚠', O.noShop, 'warn'],
      blocked: ['⚠', O.blocked, 'warn'],
      rover: ['📦', O.rover, 'idle'],
    }[now.state];
    const pct = now.all ? (now.done / now.all) * 100 : 0;
    const button = (label: string, press: () => void): HTMLElement => {
      const x = el('button', { class: 'btn mb-toggle', type: 'button' }, label);
      x.onclick = press;
      return x;
    };
    const shop = shops[0];
    this.body.replaceChildren(
      el('p', { class: `mb-verdict ${level}`, text: `${icon} ${text}` }),
      ...(now.state !== 'queued' && now.of > 1 ? [el('p', { class: 'mb-line muted', text: O.queued(now.place, now.of) })] : []),
      ...(now.ms === null ? [] : [el('p', { class: 'mb-line', text: O.doneIn(fmtDuration(now.ms)) })]),
      ...(now.done > 0
        ? [
            sect(O.progress, O.made(shopT(now.done), shopT(now.all))),
            el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(1)}%` })),
          ]
        : []),
      // (what it still takes, against what those before it leave)
      ...(plan.shop && now.state !== 'blocked'
        ? [
            sect(T.materials),
            ...MATERIAL_IDS.filter((m) => now.needs[m] > 1e-6).map((m) => {
              const has = Math.max(0, now.left[m]);
              return el(
                'div',
                { class: 'mb-fuel' },
                el('span', { text: GOODS[m].name }),
                el('span', { class: has < now.needs[m] - 1e-6 ? 'short' : '', text: `${shopT(has)} / ${shopT(now.needs[m])} t` }),
              );
            }),
          ]
        : []),
      el(
        'div',
        { class: 'mb-switches' },
        ...(plan.shop && shop ? [button(O.workshop, () => this.open(placedKind(shop), shop.x, shop.y))] : []),
        button(O.remove, () => now.tiles.forEach((t) => this.actions.build('bulldozer', t.x, t.y))),
      ),
    );
  }

  private render(): void {
    if (this.plan && !this.root.classList.contains('hidden')) return this.renderPlan(this.plan);
    this.drawn?.el.remove();
    this.drawn = null;
    this.pic.hidden = false;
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
      ...this.dome(m),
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
          title: v === holds ? copy.moonPanel.tank.itHolds(v) : sw && !full ? copy.moonPanel.tank.holdInstead(v, sw.text) : copy.moonPanel.tank.hold(v),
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
    const { lost, home } = emptying(m, flyBack(this.state, life.crew), base);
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

  /** A soil mine or a smelter: its ground, what it holds, its train. A dome: its people and beds, and each supply: held, made and used a day, how long it lasts. An air plant's air; a
   *  freight station's line. */
  private dome(m: MoonModuleInfo): HTMLElement[] {
    const b = this.state.here.world === 'mars' ? this.state.myBase : null,
      T = copy.moonPanel.dome;
    const kg = (v: number): string => Math.round(v).toLocaleString('en-US');
    const row = (name: string, text: string, bad = false): HTMLElement =>
      el('div', { class: 'mb-fuel' }, el('span', { text: name }), el('span', { class: bad ? 'short' : '', text }));
    const bar = (have: number, holds: number): HTMLElement =>
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${holds > 0 ? Math.min(100, (have / holds) * 100).toFixed(1) : 0}%` }));
    if (!b) return [];
    if (m.id === 'airplant') {
      const air = b.air?.find((q) => q.x === m.x && q.y === m.y);
      if (!air) return [];
      return [
        sect(T.stock.air),
        row(T.makes(kg(air.made)), T.holds(kg(air.kg), kg(air.holds))),
        bar(air.kg, air.holds),
        row(T.pipe, T.pipeTo(air.domes), !air.domes),
      ];
    }
    if (m.id === 'freight') {
      const id = `${m.x},${m.y}`,
        line = b.freight?.find((l) => l.stops.some((s) => s.id === id));
      // (the base's own: the domes its train goes to; one at a dome: what is missing, or what comes)
      if (!stationSide(this.at?.kind ?? '')) {
        const domes = new Set(line?.stops.flatMap((s) => s.dome ?? [])).size,
          [mines, smelters] = STEEL_WORKS.map((id) => line?.stops.filter((s) => s.works === id).length ?? 0);
        return [row(T.train, T.stops(domes, mines, smelters), !line)];
      }
      const ends = line ? [id, line.stops[0].id].map((k) => b.life?.modules.find((q) => `${q.x},${q.y}` === k)) : [];
      const at = !line ? 'track' : ends.every((q) => q?.state === 'running') ? 'runs' : ends.every((q) => q?.on) ? 'dark' : 'off';
      return [row(T.train, T.trains[at], at !== 'runs')];
    }
    if (isSteelWork(m.id)) {
      const w = b.works?.find((q) => q.x === m.x && q.y === m.y),
        S = copy.moonPanel.works;
      if (!w) return [];
      const mid = MODULES.soilmine.w >> 1;
      const held = (name: string, t: number, holds: number): HTMLElement[] => [row(name, S.holds(fmtTonnes(t), fmtTonnes(holds))), bar(t, holds)];
      return [
        ...(m.id === 'soilmine' ? [row(S.iron, `${ironAt(m.x + mid, m.y + mid).toFixed(1)}%`)] : []),
        ...held(S.soil, w.soil, worksHold(m.id).soil),
        ...(m.id === 'smelter' ? held(S.steel, w.steel, worksHold(m.id).steel) : []),
        row(S.train, S.trains[w.train], w.train !== 'runs'),
      ];
    }
    const d: DomeInfo | undefined = b.domeLife?.find((q) => q.x === m.x && q.y === m.y);
    if (!d) return [];
    const jobs = domeJobs(d.rooms),
      { pipe, air, water } = d.piped,
      piped = air ? (water ? 'both' : 'air') : water ? 'water' : pipe ? 'empty' : 'none';
    return [
      ...(d.open ? [] : [el('p', { class: 'mb-line', text: T.filling })]),
      row(T.people, T.beds(d.people, domeBeds(d.rooms))),
      ...(jobs ? [row(T.workers, T.of(d.workers, jobs))] : []),
      row(T.pipe, T.piped[piped], piped !== 'both'),
      row(T.train, T.trains[d.train], d.train !== 'runs'),
      ...DOME_STOCKS.flatMap((k) => {
        const s = d.stocks[k],
          days = d.open ? s.days : null,
          low = days !== null && days < DOME_LOW_DAYS;
        return [
          sect(T.stock[k], days === null ? '' : T.days(days < 10 ? days.toFixed(1) : kg(days))),
          bar(s.kg, s.holds),
          row(T.holds(kg(s.kg), kg(s.holds)), s.made || s.used ? T.day(kg(s.made), kg(s.used)) : '', low),
        ];
      }),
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
    const all = b.life?.modules.filter((q) => q.id === 'workshop') ?? [],
      shops = { all: all.length, running: all.filter((q) => q.state === 'running').length * (this.state.myBase?.shopSpeed ?? 1) };
    // (a meteorite melts before what is outlined)
    const melting = b === this.state.myBase ? this.state.myBase.melting : undefined;
    const melt =
      melting === undefined
        ? []
        : [
            el(
              'div',
              { class: 'mb-pack mb-queued' },
              el(
                'span',
                { class: 'mb-goto' },
                el('img', { class: 'mb-thumb', src: versioned('/assets/buildings/mars_meteorite.png'), alt: '' }),
                el(
                  'span',
                  { class: 'mb-what' },
                  el('span', { class: 'mb-name', text: copy.marsBase.meteorite }),
                  el('span', { class: 'mb-bar' }, el('span', { class: 'mb-fill', style: `width:${(melting * 100).toFixed(1)}%` })),
                ),
              ),
              el('span', { class: 'mb-t', text: shops.running ? T.left(fmtDuration(((1 - melting) * METEORITE.hours * 3_600_000) / shops.running)) : '' }),
            ),
          ];
    // (what each finds left by those before it)
    let left = shopLeft([], b.goods, W);
    const rows = shopRows(plans).map((tiles) => {
      const { id } = tiles[0],
        r = planRect(tiles[tiles.length >> 1]),
        name = isLineId(id) ? T[id](tiles.length) : cargoLabel(id, W);
      const x = el('button', { class: 'btn small', type: 'button', 'aria-label': T.remove(name), title: T.remove(name) }, '×');
      x.onclick = () => tiles.forEach((t) => this.actions.build('bulldozer', t.x, t.y));
      const about = el('span', { class: 'mb-about' }, ...shopCost(id, W, left, tiles.length));
      left = shopLeft(tiles, left, W);
      const now = outlineNow(tiles[0], plans!, b.goods, shops, W);
      const go = el(
        'button',
        { class: 'mb-goto', type: 'button', title: T.show(name) },
        marsThumb(id),
        el(
          'span',
          { class: 'mb-what' },
          el('span', { class: 'mb-name', text: name }),
          ...(!now.done || isLineId(id)
            ? [about]
            : [
                el('span', { class: 'mb-bar' }, el('span', { class: 'mb-fill', style: `width:${((now.done / now.all) * 100).toFixed(1)}%` })),
                ...(now.state === 'short' && now.waits ? [el('span', { class: 'mb-about short', text: T.outline.waits(GOODS[now.waits].name) })] : []),
              ]),
        ),
      );
      go.onclick = () => this.actions.showTile(r.x + r.w / 2, r.y + r.h / 2);
      return el(
        'div',
        { class: 'mb-pack mb-queued' },
        go,
        el('span', { class: 'mb-t', text: now.state === 'building' && now.ms ? T.left(fmtDuration(now.ms)) : '' }),
        x,
      );
    });
    return [
      sect(T.materials),
      ...MATERIAL_IDS.map(material),
      sect(T.queue),
      ...melt,
      ...(rows.length || melt.length ? rows : [el('p', { class: 'muted', text: T.empty })]),
    ];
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
                      (moduleNow(m, life, this.roverShort(m, life), baseWorldHere(this.state)) ??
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
    const made = workLine(m.id, w, life.modules, groundOf(m));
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
        kw(moduleKw(m.id, Math.max(1, moduleMinWorkers(m.id, baseWorldHere(this.state)), m.workers), baseWorldHere(this.state)) + domeRoomsKw(this.state, m)),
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
    // (Mars has no fuel cells: batteries carry its night)
    const hydrogen = baseWorldHere(this.state).modules.includes('fuelcell');
    const night = el(
      'button',
      {
        class: `btn mb-toggle${m.night ? ' active' : ''}`,
        type: 'button',
        'aria-pressed': String(m.night),
        ...(hydrogen ? { title: copy.moonPanel.power.keepItRunningInLunar } : {}),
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
      ...(life.sunUp || !hydrogen ? [] : [el('p', { class: 'muted small', text: copy.moonPanel.power.atNightOnlyFuelCells })]),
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
        const ask = last ? copy.rescue.lastLander : b.padsFree ? null : copy.rescue.sendSure,
          sure = !!ask && this.hopSure === b.id;
        const go = hopButton(sure ? ask : copy.rescue.fly(b.cityName || b.mayor, fmtDuration(ms)), sure, () => {
          if (ask && !sure) {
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
          ...(b.padsFree ? [] : [padRisk(b.noRoom ? 1 : BARE_CRASH_ODDS)]),
          ...(b.noRoom ? [] : [go]),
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
      if (m.aboard) {
        b.disabled = true;
        b.title = T.loaded;
      }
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
          const free = Math.max(0, steel.cap - steel.have);
          if (into === 'steel' && !m.aboard && free < LANDER_STEEL - 1e-9) {
            b.disabled = true;
            b.title = T.noRoom(`${shopT(Math.floor(free * 100) / 100)} t`, GOODS.steel.fmt(LANDER_STEEL));
          }
          return b;
        }),
      ),
    ];
  }
}

/** Of my base's crew, those a flight home is kept for: all but the people of Mars' domes. */
const flyBack = (state: AppState, crew: number): number => Math.max(0, crew - (state.here.world === 'mars' ? domeHomes(state.myBase) : 0));
const storeBase = (state: AppState, life: MoonLife): StoreBase => ({ life, goods: state.baseShown?.goods, world: baseWorldHere(state) });
/** The warning that a landing with no free pad crashes, by its `odds`. */
const padRisk = (odds: number): HTMLElement =>
  el('p', { class: 'mb-why', text: odds >= 1 ? copy.moonPanel.launchPanel.noRoom : copy.moonPanel.launchPanel.noFreePad(Math.round(1 / odds)) });
/** The button that flies a parked lander to a stranded base; `sure`: pressed once, with something to ask first. */
function hopButton(label: string, sure: boolean, press: () => void): HTMLButtonElement {
  const go = el('button', { class: `btn mb-go${sure ? ' danger' : ''}`, type: 'button' }, label);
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

/** What the workshop makes with tool `id`: a module, a room, power cable or track; null: none. */
const shopToolId = (id: ToolId): ShopId | null => moduleOfKind(TOOLS[id].custom ?? '') ?? lineOfTool(id) ?? roomOfTool(id);
/** The tools of a dome being edited: its rooms', and looking and picking up. */
const inDomeTool = (id: ToolId): boolean => id === 'query' || id === 'bulldozer' || !!roomOfTool(id);
const toolName = (id: ToolId, W: BaseWorld): string => {
  const make = shopToolId(id);
  return make && !isModuleId(make) ? cargoLabel(make) : moonToolName(id, W);
};
/** ... and its tooltip. */
const toolTitle = (id: ToolId, W: BaseWorld): string => {
  const mod = moduleOfKind(TOOLS[id].custom ?? '');
  if (mod) return `${cargoName(mod, W)}: ${defOf(mod, W).blurb}`;
  return id === 'wire' ? copy.moonPanel.moonToolbar.connectsModulesThatDontTouch(CABLE.name, TOOLS.wire.hotkey.toUpperCase()) : toolName(id, W);
};

/** At my base, for an Earth mayor: the Moon's toolbar with what has landed, Mars' with what its workshop makes too, and
 *  the top bar's Land here. (Going to the base and its panel are the dock's: My base, Base.) */
export class MoonToolbar {
  private readonly bars: Record<BaseWorld['id'], Toolbar>;
  readonly landBtn: HTMLButtonElement;
  /** opens the base's panel (H, once landed) */
  openBase: () => void = () => {};

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
    private readonly iconSheet: ToolIcons,
    into: HTMLElement,
    measure: () => void,
  ) {
    const all = { tool: () => state.tool, pick: (id: ToolId) => state.setTool(id), into, measure };
    this.bars = {
      moon: new Toolbar({ ...all, id: 'moonToolbar', tools: MOON_TOOLS, look: (id) => this.moonLook(id), paint: (c, id) => this.paint(c, id, 'moon') }),
      mars: new Toolbar({
        ...all,
        id: 'marsToolbar',
        tools: MARS_TOOLS,
        groups: MARS_GROUPS,
        look: (id) => this.marsLook(id),
        paint: (c, id) => this.paint(c, id, 'mars'),
      }),
    };
    this.landBtn = el(
      'button',
      { class: 'btn primary hidden', type: 'button', title: copy.moonPanel.moonToolbar.landOnPlotInMiddle },
      copy.moonPanel.moonToolbar.landHere,
    );
    this.landBtn.onclick = () => {
      const { cx, cy } = this.renderer.centerChunk();
      this.actions.landOnMoon(cx, cy);
    };
    state.on('moon', () => this.refresh());
    state.on('mars', () => this.refresh());
    state.on('tool', () => this.refresh());
    state.on('claims', () => this.refresh());
    renderer.on('camera', () => this.refreshLand());
    state.on('world', () => this.refresh());
    // (before the map's own H, the whole world)
    addShortcuts({ key: 'h', priority: 1, run: () => this.landed() && this.openBase() });
  }
  get roots(): HTMLElement[] {
    return [this.bars.moon.root, this.bars.mars.root];
  }

  /** Tool `id`'s icon for `world`: the Moon's own icons, on regolith (the query tool's is the Earth's); Mars's modules
   *  in Mars's art. */
  private paint(icon: HTMLCanvasElement, id: ToolId, world: BaseWorld['id']): void {
    const kind = TOOLS[id].custom ?? '';
    const art = artOf(kind, world);
    const mod = moduleOfKind(kind);
    const room = roomOfTool(id);
    if (room) return paintArtIcon(icon, roomImage(room), undefined, ICON_GROUND, true);
    if (id === 'rail' || id === 'pipe') return paintLineIcon(icon, id === 'rail' ? 'track' : 'pipe', ICON_GROUND);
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
  /** On Mars before crew: a module's tool places blueprints, one for each crate of it (on the ground or in a rover's
   *  arm) not yet backing one; Pick up takes a blueprint away. Null: building as on the Moon. */
  private blueprints(): Map<ModuleId, number> | null {
    const b = this.state.here.world === 'mars' ? this.state.myBase : null;
    if (!b || b.crew > 0) return null;
    const left = new Map<ModuleId, number>();
    for (const [k, n] of Object.entries(b.stock)) if (isModuleId(k) && n) left.set(k, n);
    for (const m of b.machines) if (!m.lost && m.carry && isModuleId(m.carry)) left.set(m.carry, (left.get(m.carry) ?? 0) + 1);
    for (const q of b.plans ?? []) if (!q.shop && isModuleId(q.id)) left.set(q.id, (left.get(q.id) ?? 0) - 1);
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
        if (!MARS_BASE.recipes[id] || marsModuleLock(id, this.state.stats?.unlocked ?? [])) return false;
        if (isLineId(id)) return b.crew > 0;
        // (in the dome being edited, while there is room for one)
        if (isRoomId(id)) {
          const at = this.state.domeOpen,
            d = at && b.domes?.find((q) => q.x === at.x && q.y === at.y);
          return !!d && roomFits(d.id, d.rooms, id);
        }
        // (domes: so many, whatever their size)
        if (isDomeId(id)) return [...queue, ...placed].filter((q) => isDomeId(q.id)).length < DOMES_MAX;
        // (freight stations: so many of the base's own, and one at each gate of its domes)
        const most = id === 'freight' ? STATIONS_MAX + STATION_SIDES.length * (b.domes?.length ?? 0) : Infinity;
        if (count(id) + placed.filter((m) => m.id === id).length >= most) return false;
        return !defOf(id, MARS_BASE).unique || !(count(id) || placed.some((m) => m.id === id));
      },
    };
  }

  /** What the looks go by, worked out once a refresh. */
  private now: { base: MyMoonBase; plans: Map<ModuleId, number> | null; shop: ReturnType<MoonToolbar['shop']>; inDome: boolean } | null = null;
  private have(mod: ModuleId): number {
    const { base, plans } = this.now!;
    return plans ? Math.max(0, plans.get(mod) ?? 0) : (base.stock[mod] ?? 0);
  }

  refresh(): void {
    const here = this.state.here.world === 'mars' ? 'mars' : 'moon';
    for (const w of ['moon', 'mars'] as const) this.bars[w].show(w === here && this.landed());
    this.refreshLand();
    const b = this.state.baseHere;
    if (!b) return;
    const plans = this.blueprints(),
      shop = this.shop(),
      at = here === 'mars' ? this.state.domeOpen : null;
    this.now = { base: b, plans, shop, inDome: !!at && !!this.state.myBase?.domes?.some((d) => d.x === at.x && d.y === at.y) };
    // the last of a module placed: back to looking (its tool would only show where it can't go)
    const sel = moduleOfKind(TOOLS[this.state.tool]?.custom ?? '');
    const other = shopToolId(this.state.tool);
    if (
      (sel && !this.have(sel) && !shop?.can(sel)) ||
      (other && !isModuleId(other) && other !== 'cable' && !shop?.can(other)) ||
      (this.state.tool === 'wire' && (plans || !(b.stock.cable ?? 0)) && !shop?.can('cable'))
    ) {
      this.state.setTool('query'); // (refreshes again)
      return;
    }
    if (this.landed()) this.bars[here].refresh();
  }
  private moonLook(id: ToolId): ToolLook {
    const T = copy.moonPanel.moonToolbar,
      look = { name: toolName(id, MOON_BASE), title: toolTitle(id, MOON_BASE) };
    if (id === 'query' || id === 'bulldozer') return { ...look, cost: id === 'bulldozer' ? T.returnsCargo : '' };
    const mod = moduleOfKind(TOOLS[id].custom ?? ''),
      n = mod ? this.have(mod) : (this.now!.base.stock.cable ?? 0);
    return {
      ...look,
      label: T.landedTilesLeft(mod ? cargoName(mod) : CABLE.name, mod, n),
      cost: mod ? T.landed(n) : T.tilesLeft(n),
      count: n,
      hidden: n <= 0,
    };
  }
  private marsLook(id: ToolId): ToolLook {
    const T = copy.moonPanel.moonToolbar,
      { base, plans, shop, inDome } = this.now!,
      look = { name: toolName(id, MARS_BASE), title: toolTitle(id, MARS_BASE) };
    // (a dome open: only what goes inside it)
    if (inDome && !inDomeTool(id)) return { ...look, hidden: true };
    const make = shopToolId(id);
    if (!make) return { ...look, cost: id === 'bulldozer' && !plans && !shop ? T.returnsCargo : '' };
    const mod = moduleOfKind(TOOLS[id].custom ?? '');
    // (blueprints: no power lines, no landers)
    const n = plans && (!mod || mod === 'lander') ? 0 : ((mod ? this.have(mod) : make === 'cable' ? base.stock.cable : 0) ?? 0);
    const makes = n <= 0 && !!shop?.can(make);
    if (n <= 0 && !makes) return { ...look, hidden: true };
    const cost = makes ? shopCost(make, MARS_BASE, shop!.left) : [el('span', { text: mod ? T.inStock(n) : T.tilesLeft(n) })];
    if (makes && isLineId(make)) cost[0].textContent = T.aTile(cost[0].textContent!);
    const being = shop?.count(make) ?? 0;
    if (being) cost.push(el('span', { class: 'mb-being', text: T.building(being) }));
    return {
      ...look,
      label: `${look.name}: ${cost.map((q) => q.textContent).join(', ')}`,
      cost,
      count: makes ? undefined : n,
      stock: mod && n > 0 ? n : undefined,
    };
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
