// DOM overlay: top bar, toolbar, RCI, toasts, query popover, welcome/about panels, minimap widget.
import type { BudgetYear, CityEnergy, ClaimInfo, LeaderboardEntry, MonumentEntry, QueryInfo, ServerMsg, ToolId, WorldId } from '@globalcity/shared';
import { OVERLAY_INFO, OVERLAY_MODES, type OverlayMode } from './overlays.ts';
import { Panels } from './panels.ts';
import {
  arrivesAt,
  placedKind,
  awaitingSite,
  budgetTotals,
  MONUMENT_MIN_POP,
  ABANDON_MAX_FUNDS,
  ABANDON_RECLAIM_DAYS,
  MAX_MAYOR_NAME,
  MAX_CITY_NAME,
  STARTING_FUNDS,
  LIFELINE_AMOUNT,
  LIFELINE_MAX_FUNDS,
  LIFELINE_REPAY_SHARE,
  LIFELINE_EARLY_PEAK_POP,
  LIFELINE_MAX_DEBT,
  LOMASK,
  OFFSHOREBASE,
  COALBASE,
  LASTPOWERPLANT,
  LASTPOWER,
  POWERBASE,
  LASTOFFSHORE,
  WINDBASE,
  LASTWIND,
  WIND_TURBINE_PEAK,
  windShare,
  windCutIn,
  FIRESTBASE,
  POLICESTBASE,
  CITYHALLBASE,
  LASTCITYHALL,
  chunkKey,
  shipCargo,
  flightLoad,
  COAL_POWER,
  NUCLEAR_POWER,
  WIND_PEAK,
  OFFSHORE_PEAK,
  SOLAR_PEAK,
  UPKEEP_COAL,
  EMISSIONS_TOP_YEARS,
  UPKEEP_NUCLEAR,
  UPKEEP_WIND,
  UPKEEP_OFFSHORE,
  UPKEEP_SOLAR,
  type PowerSourceKind,
  type PowerMonth,
  gameYearAmount,
  Biome,
  BIOME_LABELS,
  lunarSurface,
  marsSurface,
  tileToLonLat,
  GROUND_PALETTES,
} from '@globalcity/shared';
import {
  CHUNK,
  claimCost,
  chunkLandCount,
  minLandToClaim,
  MILESTONE_BUILDINGS,
  MILESTONE_LADDER,
  isSeasonal,
  isMilestoneTool,
  nextMilestone,
  type MilestoneBuilding,
  MAX_CHUNKS_PER_PLAYER,
  POWER_PRICE_PER_UNIT,
  fmtPower,
  fmtPowerPair,
  TOOLS,
  TOOL_ORDER,
  PLANT_OUTPUT,
  WEATHER_PLANTS,
  GRAND_CENTRAL,
  WORLD_H,
  WORLD_W,
  chunkOf,
  lonLatToTile,
} from '@globalcity/shared';
import { DISASTERS, DISASTER_KINDS, Disaster, type WorldStats } from '@globalcity/shared';
import { DISCOVERIES, discoveryFor, discoveryUnlock, TIDAL_PEAK, UPKEEP_TIDAL, toolW, toolH, type DiscoveryDef } from '@globalcity/shared';
import { FUSION_POWER, UPKEEP_FUSION, FUSION_BURN_KG_DAY, fmtHe3, type He3Stats } from '@globalcity/shared';
import { TICK_MS, STEPS_PER_MONTH, START_YEAR, CITY_FREEZE_MS, scienceAt } from '@globalcity/shared';
import { MOONBASE_MILESTONE, LAUNCH_COST, MISSIONS, MISSION_KINDS, flightStage, isWorldId, missionLower, type BodyId } from '@globalcity/shared';
import { BasePanel, baseCentre, baseVerdict, fmtDuration, LaunchPanel, ModulePanel, MoonHud, MoonToolbar } from './moonui.ts';
import { basePlotCentre, MoonStats } from './moonstats.ts';
import { fmtCompact, lbSwatch, visitButton, wsTile } from './statsui.ts';
import {
  TECHS,
  FUNDING_LEVELS,
  SCIENCE_MILESTONE,
  techFor,
  techIcon,
  techShown,
  techTitle,
  techUnlocks,
  isResearched,
  nextTech,
  isSpaceTech,
  estimateText,
  type TechDef,
} from '@globalcity/shared';
import {
  FACILITY_ENOUGH,
  FACILITY_NAG_BELOW,
  PARK_REACH,
  UNIVERSITY_SCHOOL_RANGE,
  PARKS_FROM,
  SCHOOLS_FROM,
  SCHOOL_RANGE,
  type PlayerStats,
} from '@globalcity/shared';
import { CRIME_DRAG, CRIME_TAX_LOSS, crimeBite, crimeLandValueLoss, crimeWord } from '@globalcity/shared';
import type { Actions } from './actions.ts';
import type { Minimap, SpriteSheet } from './assets.ts';
import { iconDpr, ToolIcons } from './icons.ts';
import { uiIcon, type UiIcon } from './uiicons.ts';
import { precipMmH } from './weather.ts';
import { fetchVapidKey, pushState, enablePush, disablePush, type PushState } from './push.ts';
import type { Net } from './net.ts';
import type { Renderer } from './renderer.ts';
import { ZONE_TOOLS, type TouchPlan } from './input.ts';
import { NIGHT_REFRESH_MS, sunNow } from './night.ts';
import { isFireTile, withAlpha } from './renderer.ts';
import {
  populationChart,
  warmingChart,
  cityPopulationChart,
  cityFundsChart,
  powerChart,
  co2Chart,
  ratesChart,
  fmtMt,
  CO2_NAMES,
  type Co2Source,
} from './chart.ts';
import { worldLink, worldUrl, goToWorld, PAGE_WORLD, ON_MOON, ON_MARS, ON_EARTH } from './pageworld.ts';
import { sessionInterval, sessionShortcuts, sessionSignal } from './session.ts';
import type { AppState } from './state.ts';
import { draggableDialogs } from './draggable.ts';
import { Inbox } from './inbox.ts';
import { AlertTray, type Alert } from './alerts.ts';

/** Megatonnes of CO2 as a short label: "-3 Mt", "286 Mt", "1.2 Gt". */
const mtLabel = (mt: number): string => (Math.abs(mt) >= 1000 ? `${(mt / 1000).toFixed(1)} Gt` : `${Math.round(mt)} Mt`).replace(/^-/, '−');

/** Tabs of the World panel. */
type WorldTab = 'stats' | 'top' | 'monuments';
/** the City history dialog's tabs */
const HISTORY_TABS = ['history', 'energy'] as const;
type HistoryTab = (typeof HISTORY_TABS)[number];

/** Toolbar groups: members share one button with a flyout once two or more of them are unlocked. */
const TOOL_GROUPS: { id: string; name: string; members: ToolId[]; unit?: string }[] = [
  { id: 'roads', name: 'Roads', members: ['road', 'bikelane'], unit: 'roads' },
  { id: 'power', name: 'Power plants', members: ['coal', 'nuclear', 'windfarm', 'offshore', 'solar', 'tidal', 'fusion'] },
  { id: 'education', name: 'Education', members: ['school', 'university', 'observatory', 'moonrockmuseum'] },
  { id: 'ports', name: 'Ports', members: ['seaport', 'airport', 'spaceport'] },
];
interface ToolGroupUi {
  def: (typeof TOOL_GROUPS)[number];
  wrap: HTMLElement;
  head: HTMLButtonElement;
  icon: HTMLCanvasElement;
  label: HTMLElement;
  cost: HTMLElement;
  flyout: HTMLElement;
  grouped: boolean | null;
  last: ToolId | null;
  shown: ToolId | null;
}

/** Price for a toolbar label; power plants add the power they make. */
const priceLabel = (id: ToolId): string =>
  `${fmtMoney(TOOLS[id].cost)}${PLANT_OUTPUT[id] ? ` · ⚡${WEATHER_PLANTS.has(id) ? '~' : ''}${fmtPower(PLANT_OUTPUT[id])}` : ''}`;

/** Toolbar icon size in CSS px (16 px tiles at 2x); wide buildings are cropped to a square from their middle. */
const TOOL_ICON_PX = 32;
const TOOL_ICON_OPTS = { maxAspect: 1 };

/** Leaderboard cell: the share of milestones unlocked, as a number over a thin bar. */
function milestoneCell(pct: number | undefined): HTMLElement {
  if (pct === undefined) return el('span', { class: 'ms' });
  const fill = el('i', { class: 'lbms-fill' });
  fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  return el(
    'span',
    { class: `ms${pct >= 100 ? ' full' : ''}`, title: `${pct}% of milestones unlocked` },
    el('b', { text: `${pct}%` }),
    el('span', { class: 'lbms-bar' }, fill),
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WELCOMED_KEY = 'globalcity.welcomed';
/** how many times this browser has opened the game, and whether it has been invited to the Discord yet */
const VISITS_KEY = 'globalcity.visits';
const DISCORD_ASKED_KEY = 'globalcity.discordAsked';
/** this page has counted its visit (the UI is built again for each world the page moves to) */
let visitCounted = false;
/** The Discord invite (main had it off while its world reset countdown linked the Discord instead). */
const DISCORD_INVITE_ENABLED = true;
const TOAST_DEDUP_MS = 3000;
const POWER_TRADE_HELP = 'Power flows over wires across plot borders; surplus is sold at $1 per MW per month.';
export const NEIGHBOUR_HELP = 'Cities next to yours, and cities your rail reaches. Rail connecting your zones to theirs boosts commerce.';
export const POLICE_HELP =
  'Police stations cover 14 tiles: homes in range bring crime down, and lots in range keep their land value. A city hall lowers crime too.';
export const TRAFFIC_HELP = 'Traffic on your roads: zones send cars along nearby roads; busy roads are drawn with traffic.';

/** Traffic word for the city's traffic, or '' when there is none: heavy once 5% of its roads are jammed, moderate
 *  once 10% are busy (light or heavy traffic). `busy`/`jammed` are shares of its roads (old servers: undefined, then
 *  the average density `t` the way it was read before). */
export function trafficLabel(t: number, busy?: number, jammed?: number): '' | 'light' | 'moderate' | 'heavy' {
  if (!(t > 0)) return '';
  if (busy === undefined || jammed === undefined) return t < 0.15 ? 'light' : t < 0.5 ? 'moderate' : 'heavy';
  return jammed >= 0.05 ? 'heavy' : busy >= 0.1 ? 'moderate' : 'light';
}

/** A graph's time range: game years back, 0 for all of it. Graphs start at GRAPH_RANGE. */
export const GRAPH_RANGES: readonly { years: number; label: string }[] = [
  { years: 1, label: 'Year' },
  { years: 10, label: '10 years' },
  { years: 100, label: '100 years' },
  { years: 0, label: 'Max' },
];
export const GRAPH_RANGE = 100;
/** As a message field: absent for all of it. */
const rangeField = (years: number): { range?: number } => (years ? { range: years } : {});

/** How long a message stays up (news to notice, `big` ones: dispatch.ts BIG_TOAST_MS). */
export const TOAST_MS = 10_000;
export type ToastKind = 'info' | 'error' | 'success';
export interface ToastAt {
  x: number;
  y: number;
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

/** A science amount: the number with the unit of science, a microscope ("1,234 🔬"). */
function sciAmount(v: number): HTMLSpanElement {
  return el('span', { class: 'sci', title: 'science' }, `${Math.round(v).toLocaleString('en-US')} 🔬`);
}

/** Community Discord invite (top bar, welcome panel, about panel). */
export const DISCORD_URL = 'https://discord.gg/xgtC47ux4z';
/** Discord's logo mark (path from Simple Icons, CC0). Used only to link to our Discord server. */
const DISCORD_SVG_PATH =
  'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z';
function discordIcon(): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'discord-icon');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', DISCORD_SVG_PATH);
  path.setAttribute('fill', 'currentColor');
  svg.appendChild(path);
  return svg;
}
const discordLink = (text: string, cls = ''): HTMLAnchorElement =>
  el('a', { href: DISCORD_URL, target: '_blank', rel: 'noopener noreferrer', ...(cls ? { class: cls } : {}) }, text);

export function fmtMoney(n: number): string {
  const s = Math.abs(Math.round(n)).toLocaleString('en-US');
  return (n < 0 ? '-$' : '$') + s;
}
export function fmtDate(year: number, month: number): string {
  return `${MONTHS[((month % 12) + 12) % 12]} ${year}`;
}

export class UI {
  readonly root: HTMLElement;
  /** every dialog: one way to open and close them (panels.ts) */
  private readonly panels = new Panels();
  /** the 🔔: the mayor's own news, kept (inbox.ts) */
  inbox!: Inbox;
  private funds!: HTMLElement;
  private pop!: HTMLElement;
  private date!: HTMLElement;
  private dateStat!: HTMLElement;
  private timePanel!: HTMLElement;
  private online!: HTMLElement;
  private worldPop!: HTMLElement;
  private lbWorld!: HTMLElement;
  private nameBtn!: HTMLButtonElement;
  private cityNameBtn!: HTMLButtonElement;
  private plots!: HTMLElement;
  private plotsStat!: HTMLElement;
  private status!: HTMLElement;
  private offline!: HTMLElement;
  private claimBtn!: HTMLButtonElement;
  private findBtn!: HTMLButtonElement;
  private cityBtn!: HTMLButtonElement;
  /** the dock (bottom centre, desktop): My city, Milestones, Research, Budget, Missions, World stats */
  private dock!: HTMLElement;
  /** the dock's first button: fly to my city (the top bar's Go to my city does it on phones, which have no dock) */
  private homeBtn!: HTMLButtonElement;
  private worldBtn!: HTMLButtonElement;
  private missionsBtn!: HTMLButtonElement;
  /** what needs the mayor now: the pill beside the 🔔 (alerts.ts) */
  private alerts!: AlertTray;
  private toolButtons = new Map<ToolId, HTMLButtonElement>();
  private toolGroups: ToolGroupUi[] = [];
  private openGroup: ToolGroupUi | null = null;
  private icons!: ToolIcons;
  private autoOverlay: OverlayMode | null = null; // map view opened by clicking a station
  private rciBars!: Record<'r' | 'c' | 'i', HTMLElement>;
  private rciBoost!: Record<'r' | 'c' | 'i', HTMLElement>;
  private powerText!: HTMLElement;
  /** the demand panel (bars, power, budget), shown once there is a city */
  private rciBox!: HTMLElement;
  private tradeText!: HTMLElement;
  private neighbourText!: HTMLElement;
  private budgetText!: HTMLElement;
  private crimeText!: HTMLElement;
  private facilityText!: HTMLElement;
  private trafficText!: HTMLElement;
  private trafficWord!: HTMLElement;
  private trafficFill!: HTMLElement;
  private toasts!: HTMLElement;
  private lastToast: { msg: string; kind: ToastKind; el: HTMLElement; at: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private lifelinePanel!: HTMLElement;
  private monumentPanel!: HTMLElement;
  private monumentCity!: HTMLElement;
  /** the mayor dialog (behind the mayor name): rename the mayor and the city; abandon the city, or retire a big one as a monument, to start over */
  private mayorPanel!: HTMLElement;
  private mayorName!: HTMLInputElement;
  private mayorCity!: HTMLInputElement;
  private mayorCityRow!: HTMLElement;
  private mayorStart!: HTMLElement;
  private mayorStartText!: HTMLElement;
  private mayorAbandonBtn!: HTMLButtonElement;
  /** next to "Abandon my city…", once the city is big enough to retire as a monument: opens the monument dialog */
  private mayorRetireBtn!: HTMLButtonElement;
  /** when this mayor last abandoned their city: the plots it releases are not "released after inactivity" */
  private abandonedAt = 0;
  private mayorConfirm!: HTMLElement;
  private mayorConfirmList!: HTMLElement;
  private mayorMonumentBtn!: HTMLButtonElement;
  private mayorConfirmBtn!: HTMLButtonElement;
  private budgetBtn!: HTMLButtonElement;
  /** the Moon's page: the dock's Base (my base's panel, in the Budget's place) */
  private baseBtn!: HTMLButtonElement;
  private budgetPanel!: HTMLElement;
  private budgetTable!: HTMLElement;
  private milestones!: HTMLElement;
  private msRows!: HTMLElement;
  private msBtn!: HTMLButtonElement;
  private researchBtn!: HTMLButtonElement;
  /** the ☰ menu's entries (phones) */
  private researchItem!: HTMLButtonElement;
  private msItem!: HTMLButtonElement;
  private budgetItem: HTMLButtonElement | null = null;
  /** (the Moon's page) My base, Base */
  private homeItem: HTMLButtonElement | null = null;
  private baseItem: HTMLButtonElement | null = null;
  private missionsItem!: HTMLButtonElement;
  private research!: HTMLElement;
  private researchBody!: HTMLElement;
  /** the World panel: tabs for the world stats, the top cities and the monuments */
  private leaderboard!: HTMLElement;
  private lbRows!: HTMLElement;
  private lbMe!: HTMLElement;
  /** the World panel views: world stats, top cities, monuments */
  private lbTitle!: HTMLElement;
  private lbView!: HTMLElement;
  private monView!: HTMLElement;
  private monRows!: HTMLElement;
  private worldTab: WorldTab = 'stats';
  private worldTabBtns = new Map<WorldTab, HTMLButtonElement>();
  private wsView!: HTMLElement;
  private wsYear: number | null = null;
  private fireCycle = 0;
  private powerCycle = 0;
  private query!: HTMLElement;
  private queryPos = { x: 0, y: 0 };
  private queryTimer: ReturnType<typeof setTimeout> | null = null;
  private queryPending = false;
  private welcome!: HTMLElement;
  private welcomeStatus!: HTMLElement;
  private welcomeDismissed = false;
  /** on another world's page: back to the Earth (shown to visitors) */
  private readonly backBtn = worldLink(el('a', { class: 'btn primary hidden', id: 'backBtn', title: 'Back to the Earth' }, '🌍 Back to Earth'), 'earth');
  /** Earth | Moon in the top bar, once my city's base stands on the Moon: straight to my city or my base. */
  private readonly worldSwitch = this.makeWorldSwitch();
  private makeWorldSwitch(): HTMLElement {
    const opt = (w: WorldId, icon: string, name: string, title: string): HTMLAnchorElement => {
      const a = el(
        'a',
        { class: 'ws-opt', href: worldUrl(w), title, 'data-world': w },
        el('span', { class: 'ws-ico', text: icon }),
        el('span', { class: 'ws-name', text: name }),
      );
      a.addEventListener('click', (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (w !== PAGE_WORLD) goToWorld(w, true);
      });
      return a;
    };
    return el(
      'nav',
      { class: 'world-switch hidden', 'aria-label': 'Worlds' },
      opt('earth', '🌍', 'Earth', 'Your city on the Earth'),
      opt('moon', '🌙', 'Moon', 'Your base on the Moon'),
    );
  }
  private refreshWorldSwitch(): void {
    const on = this.state.hasMoonBase();
    this.worldSwitch.classList.toggle('hidden', !on);
    for (const a of this.worldSwitch.querySelectorAll<HTMLElement>('.ws-opt')) {
      const here = a.dataset.world === PAGE_WORLD;
      a.classList.toggle('on', here);
      if (here) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    // (on the Moon, the switch is the way back)
    if (!ON_EARTH) this.backBtn.style.display = on ? 'none' : '';
  }
  /** This page shows another world, only to look at (it can't be played here): no tools, claims or city, a way back
   *  to the Earth. */
  enterVisitorMode(): void {
    this.welcomeDismissed = true;
    this.hide(this.welcome);
    this.root.classList.add('visitor');
    this.backBtn.classList.remove('hidden');
  }
  private welcomeMode: 'idle' | 'locating' | 'pick' = 'idle';
  /** we saw this player with zero plots this session, so the next plot is a founding */
  private sawNoPlots = false;
  private foundedToastShown = false;
  private discordInvite!: HTMLElement;
  private about!: HTMLElement;
  private mini!: HTMLCanvasElement;
  private miniDirty = true;

  constructor(
    readonly state: AppState,
    readonly net: Net,
    readonly renderer: Renderer,
    readonly actions: Actions,
    readonly sheet: SpriteSheet,
    readonly minimap: Minimap,
  ) {
    this.root = document.getElementById('ui') ?? document.body.appendChild(el('div', { id: 'ui' }));
    this.icons = new ToolIcons(sheet, renderer.customs);
    this.buildTopBar();
    this.buildToolbar();
    this.buildRci();
    this.toasts = el('div', { id: 'toasts' });
    this.query = el('div', { id: 'query', class: 'panel hidden' });
    this.buildTouchBar();
    this.buildBanners();
    this.buildWelcome();
    this.buildAbout();
    this.buildLeaderboard();
    this.buildMilestones();
    this.buildResearch();
    this.buildTime();
    this.buildEnergy();
    this.buildEmissions();
    this.buildCityHistory();
    draggableDialogs(this.root, sessionSignal()); // move them by their title on a desktop
    this.buildOverlayBar();
    this.buildLifeline();
    this.buildMonument();
    this.buildMayor();
    this.buildBudget();
    this.buildMoon();
    this.buildDiscordInvite();
    this.buildMinimap();
    this.root.append(this.toasts, this.query, this.touchBar, this.banners);
    this.watchDock();
    this.bind();
    this.refreshAll();
    this.measureOverlay();
    window.addEventListener('resize', () => this.measureOverlay(), { signal: sessionSignal() });
  }

  // ---------- construction ----------
  private buildTopBar(): void {
    this.funds = el('span', { class: 'val', text: '$0' });
    this.pop = el('span', { class: 'val', text: '0' });
    this.date = el('span', { class: 'val', text: fmtDate(this.state.time.year, this.state.time.month) });
    this.online = el('span', { class: 'val', text: '0' });
    this.worldPop = el('span', { class: 'val', text: '0' });
    this.status = el('span', { id: 'status', class: 'status', text: 'Connecting…' });
    this.nameBtn = el('button', { class: 'btn ghost', id: 'nameBtn', title: 'You, the mayor: rename yourself or your city, or start over' }, '…');
    this.nameBtn.onclick = () => this.toggleMayor('mayor');
    this.cityNameBtn = el('button', { class: 'btn ghost city hidden', id: 'cityNameBtn', title: 'Your city — click to rename' }, '');
    this.cityNameBtn.onclick = () => this.toggleMayor('city');
    this.plots = el('span', { class: 'val', text: `0/${MAX_CHUNKS_PER_PLAYER}` });
    this.plotsStat = el(
      'div',
      { class: 'stat hidden', id: 'plots', title: `Plots claimed (a city is at most ${MAX_CHUNKS_PER_PLAYER} plots)` },
      el('span', { class: 'ico' }, 'Plots'),
      this.plots,
    );
    this.claimBtn = el('button', { class: 'btn primary hidden', id: 'claimBtn' }, 'Claim this plot');
    this.claimBtn.onclick = () => this.claimCenter();
    this.findBtn = el('button', { class: 'btn hidden', id: 'findBtn', title: 'Find a random free plot somewhere in the world' }, 'Find free plot');
    this.findBtn.onclick = () => this.findRandom();
    this.cityBtn = el('button', { class: 'btn hidden', id: 'cityBtn', title: 'Fly to your city (G)' }, 'Go to my city');
    this.cityBtn.onclick = () => this.actions.goToMyCity();
    // the dock (desktop; on phones the same go under ☰): each shows once it means something for this city
    const dockBtn = (id: string, ico: UiIcon, label: string, title: string, run: () => void): HTMLButtonElement => {
      const b = el('button', { class: 'dock-btn hidden', id, type: 'button', title }, uiIcon(ico, 1.5), el('span', { class: 'dock-label' }, label));
      b.onclick = run;
      return b;
    };
    // (the Moon's page: my base and the Moon's in place of my city and the world's)
    this.homeBtn = ON_MOON
      ? dockBtn('homeBtn', 'base', 'My base', 'Fly to your Moon base (G)', () => this.moon?.bar.goToBase())
      : dockBtn('homeBtn', 'city', 'My city', ON_EARTH ? 'Fly to your city (G)' : 'Back to your city on the Earth', () => this.goToMyCity());
    this.worldBtn = ON_MOON
      ? dockBtn('worldBtn', 'moon', 'Moon stats', 'Moon stats: every base, its crew, and what they have done', () => this.moon?.stats.toggle())
      : dockBtn('worldBtn', 'world', 'World stats', 'World stats, top cities and monuments', () => this.toggleWorld());
    this.worldBtn.classList.remove('hidden');
    this.msBtn = dockBtn('msBtn', 'milestones', 'Milestones', 'Milestones: special buildings your city unlocks as it grows', () => this.toggleMilestones());
    this.researchBtn = dockBtn(
      'researchBtn',
      'research',
      'Research',
      "Research: the world's universities unlock bike lanes and new power plants together",
      () => this.toggleResearch(),
    );
    this.budgetBtn = dockBtn('budgetBtn', 'budget', 'Budget', 'Budget: what your city earns and pays', () => this.toggleBudget());
    // (the Moon's page: my base's panel in the Budget's place; its title says how the base is doing, refreshDock)
    this.baseBtn = dockBtn('baseBtn', 'control', 'Base', 'Your Moon base: its supplies, power, crew and modules (H)', () => this.moon?.base.toggle());
    this.missionsBtn = dockBtn('missionsBtn', 'missions', 'Missions', 'Missions: launch from your spaceport', () => this.launchPanel?.toggle());
    this.dock = el(
      'nav',
      { id: 'dock', class: 'panel', 'aria-label': 'City' },
      this.homeBtn,
      this.msBtn,
      this.researchBtn,
      ON_MOON ? this.baseBtn : this.budgetBtn,
      this.missionsBtn,
      this.worldBtn, // (last: the world's, not the city's)
    );
    this.alerts = new AlertTray(this.panels);
    const discordBtn = discordLink('', 'btn ghost discord-btn');
    discordBtn.append(discordIcon(), el('span', { class: 'discord-label' }, 'Discord'));
    discordBtn.setAttribute('aria-label', 'GlobalCity Discord');
    discordBtn.title = 'Join the GlobalCity Discord: chat with other mayors, report bugs, suggest features';
    this.inbox = new Inbox(
      this.panels,
      (m) => this.net.send(m),
      (x, y) => this.goToEarthTile(x, y), // (the news is the Earth's)
    );
    const aboutBtn = el('button', { class: 'btn ghost round', id: 'aboutBtn', title: 'About & attribution' }, 'ⓘ');
    aboutBtn.onclick = () => this.panels.toggle(this.about);
    const fundsStat = el(
      'div',
      { class: 'stat clickable', id: 'fundsStat', title: 'Funds — click for the budget' },
      el('span', { class: 'ico' }, '💵'),
      this.funds,
    );
    fundsStat.onclick = () => this.toggleBudget();
    // phones: the dock's World, Milestones, Research, Budget and Missions are under one menu instead
    const menuBtn = el(
      'button',
      { class: 'btn', id: 'menuBtn', type: 'button', title: 'Menu', 'aria-label': 'Menu', 'aria-expanded': 'false', 'aria-controls': 'topMenu' },
      uiIcon('menu', 1),
    );
    const item = (ico: UiIcon, label: string, open: () => void): HTMLButtonElement => {
      const b = el('button', { class: 'btn', type: 'button', role: 'menuitem' }, uiIcon(ico, 1), label);
      b.onclick = () => {
        closeMenu();
        open();
      };
      return b;
    };
    const topMenu = el(
      'div',
      { id: 'topMenu', class: 'panel hidden', role: 'menu' },
      el('div', { class: 'menu-brand' }, 'GlobalCity'), // the top bar has no room for the name on phones
      // (the Moon's page: My base too, which the Earth's has in the top bar as Go to my city)
      ...(ON_MOON ? [(this.homeItem = item('base', 'My base', () => this.moon?.bar.goToBase()))] : []),
      (this.msItem = item('milestones', 'Milestones', () => this.toggleMilestones())),
      (this.researchItem = item('research', 'Research', () => this.toggleResearch())),
      ON_MOON
        ? (this.baseItem = item('control', 'Base', () => this.moon?.base.toggle()))
        : (this.budgetItem = item('budget', 'Budget', () => this.toggleBudget())),
      (this.missionsItem = item('missions', 'Missions', () => this.launchPanel?.toggle())),
      ON_MOON ? item('moon', 'Moon stats', () => this.moon?.stats.toggle()) : item('world', 'World stats', () => this.toggleWorld()),
    );
    this.homeItem?.classList.add('hidden');
    this.baseItem?.classList.add('hidden');
    this.msItem.classList.add('hidden');
    this.researchItem.classList.add('hidden');
    this.budgetItem?.classList.add('hidden');
    this.missionsItem.classList.add('hidden');
    const closeMenu = (): boolean => {
      if (topMenu.classList.contains('hidden')) return false;
      topMenu.classList.add('hidden');
      menuBtn.setAttribute('aria-expanded', 'false');
      return true;
    };
    this.closeTopMenu = closeMenu;
    menuBtn.onclick = () => {
      const open = topMenu.classList.contains('hidden');
      topMenu.classList.toggle('hidden', !open);
      menuBtn.setAttribute('aria-expanded', String(open));
    };
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!topMenu.contains(e.target as Node) && !menuBtn.contains(e.target as Node)) closeMenu();
      },
      { signal: sessionSignal() },
    );
    const bar = el(
      'div',
      { id: 'topbar' },
      menuBtn, // phones only, first
      el('div', { class: 'brand' }, 'GlobalCity'),
      fundsStat,
      el('div', { class: 'stat', id: 'popStat', title: 'Population' }, el('span', { class: 'ico' }, '👥'), this.pop),
      (this.dateStat = el(
        'div',
        { class: 'stat clickable', title: 'The game date. Click to see how time works', role: 'button', tabindex: '0' },
        el('span', { class: 'ico' }, '📅'),
        this.date,
      )),
      el('div', { class: 'stat', title: 'Players online' }, el('span', { class: 'ico online-dot' }, '●'), this.online),
      (this.worldPopStat = el(
        'div',
        {
          class: 'stat world-pop clickable',
          title: 'World population: every city on the planet combined. Click for the world stats',
          role: 'button',
          tabindex: '0',
        },
        el('span', { class: 'ico' }, '🌍'),
        this.worldPop,
      )),
      this.plotsStat,
      this.claimBtn,
      this.findBtn,
      this.cityBtn,
      el('div', { class: 'spacer' }),
      this.status,
      this.cityNameBtn,
      this.nameBtn,
      this.worldSwitch,
      this.backBtn,
      el('div', { class: 'bar-group' }, this.alerts.button, this.inbox.button), // (they wrap together on phones)
      discordBtn,
      aboutBtn,
    );
    this.offline = el('div', { id: 'offline', class: 'hidden' }, 'Connecting to server…');
    this.root.append(bar, topMenu, this.alerts.panel, this.inbox.panel, this.dock, this.offline);
    // what the bar holds changes (the city's name, Claim, the alerts, the funds): fit it again whenever it
    // does, or the window changes size
    let queued = false,
      barH = 0;
    const refit = (): void => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        fitTopbar(bar);
        // on a phone it may wrap to another row now (the alert pill): what sits under it moves down
        if (bar.offsetHeight !== barH) {
          barH = bar.offsetHeight;
          this.measureOverlay();
        }
      });
    };
    new ResizeObserver(refit).observe(bar);
    new MutationObserver((records) => {
      if (records.some((r) => r.target !== bar)) refit();
    }).observe(bar, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  }

  /** Tell the renderer how much of the left / top edge the fixed UI covers, so chunk labels stay readable; and the
   *  page how much of the top and bottom (--overlay-top, --overlay-bottom), to keep toasts and bars clear of it. */
  measureOverlay(): void {
    const toolbar = this.root.querySelector<HTMLElement>('#toolbar'),
      topbar = this.root.querySelector<HTMLElement>('#topbar');
    const tb = toolbar?.getBoundingClientRect(),
      hb = topbar?.getBoundingClientRect();
    // the toolbar sits along the left edge on desktop, along the bottom on phones
    const left = tb && tb.width > 0 && tb.top < window.innerHeight / 2 && tb.right < window.innerWidth / 2 ? tb.right : 0;
    const top = hb && hb.height > 0 ? hb.bottom : 0;
    this.renderer.overlayInset = { left, top };
    this.root.style.setProperty('--overlay-top', `${top + 8}px`);
    // phones: the toolbar along the bottom edge
    const bottom = tb && tb.width > 0 && tb.top > window.innerHeight / 2 ? Math.max(0, window.innerHeight - tb.top) : 0;
    this.root.style.setProperty('--overlay-bottom', `${bottom}px`);
  }

  private buildToolbar(): void {
    const bar = el('div', { id: 'toolbar' });
    for (const id of TOOL_ORDER) {
      const t = TOOLS[id];
      const icon = el('canvas', { class: 'icon' });
      this.icons.paint(icon, id, TOOL_ICON_PX, TOOL_ICON_OPTS);
      const cost = t.cost ? priceLabel(id) : 'free';
      const btn = el(
        'button',
        {
          class: 'tool',
          'data-tool': id,
          title: `${t.name} — ${cost} (${t.hotkey.toUpperCase()})${t.tradeoff ? `. ${t.tradeoff}` : ''}`,
          'aria-label': t.name,
        },
        icon,
        el('span', { class: 'key', text: t.hotkey.toUpperCase() }),
        el('span', { class: 'label', text: t.name }),
        el('span', { class: 'cost', text: t.cost ? priceLabel(id) : '' }),
      );
      btn.onclick = () => {
        this.state.setTool(id);
        this.closeToolGroup();
      };
      this.toolButtons.set(id, btn);
      const def = TOOL_GROUPS.find((g) => g.members.includes(id));
      if (!def) {
        bar.append(btn);
        continue;
      }
      const grp = this.toolGroups.find((x) => x.def === def) ?? this.buildToolGroup(def, bar);
      grp.flyout.append(btn); // layoutToolGroups() moves it into the bar while the group is not needed
    }
    bar.addEventListener('scroll', () => this.closeToolGroup(), { passive: true });
    document.addEventListener(
      'pointerdown',
      (e) => {
        const g = this.openGroup;
        if (g && !g.flyout.contains(e.target as Node) && !g.head.contains(e.target as Node)) this.closeToolGroup();
      },
      { signal: sessionSignal() },
    );
    window.addEventListener('resize', () => this.closeToolGroup(), { signal: sessionSignal() });
    this.root.append(bar);
    this.layoutToolGroups();
    this.watchIconDpr();
  }

  /** Redraw the toolbar icons when the pixel density changes (browser zoom, another monitor). */
  private watchIconDpr(): void {
    matchMedia(`(resolution: ${iconDpr()}dppx)`).addEventListener(
      'change',
      () => {
        for (const [id, btn] of this.toolButtons) this.icons.paint(btn.querySelector('canvas')!, id, TOOL_ICON_PX, TOOL_ICON_OPTS);
        for (const g of this.toolGroups) g.shown = null;
        this.layoutToolGroups();
        this.watchIconDpr();
      },
      { once: true, signal: sessionSignal() },
    );
  }

  private buildToolGroup(def: (typeof TOOL_GROUPS)[number], bar: HTMLElement): ToolGroupUi {
    const icon = el('canvas', { class: 'icon' });
    const label = el('span', { class: 'label', text: def.name });
    const cost = el('span', { class: 'cost' });
    const head = el(
      'button',
      { class: 'tool group-head', 'data-group': def.id, 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-label': def.name },
      icon,
      label,
      cost,
      el('span', { class: 'caret', text: '▸' }),
    );
    const flyout = el('div', { class: 'tool-flyout panel hidden', role: 'menu', 'aria-label': def.name });
    const wrap = el('div', { class: 'tool-group', 'data-group': def.id }, head);
    this.root.append(flyout); // outside the toolbar so it stacks above the minimap and RCI panel
    const g: ToolGroupUi = { def, wrap, head, icon, label, cost, flyout, grouped: null, last: null, shown: null };
    head.onclick = () => {
      if (this.openGroup === g) return this.closeToolGroup();
      // opening the group picks its tool you used last (or its first you can use), so a click on the map right away
      // builds with it; the flyout is there to switch
      const usable = g.def.members.filter((id) => !this.toolButtons.get(id)!.classList.contains('hidden') && this.toolUnlocked(id));
      const pick = g.last && usable.includes(g.last) ? g.last : usable[0];
      if (pick && this.state.tool !== pick) this.state.setTool(pick);
      this.openToolGroup(g);
    };
    bar.append(wrap);
    this.toolGroups.push(g);
    return g;
  }

  private openToolGroup(g: ToolGroupUi): void {
    this.closeToolGroup();
    this.openGroup = g;
    g.flyout.classList.remove('hidden');
    g.head.setAttribute('aria-expanded', 'true');
    const r = g.head.getBoundingClientRect(),
      f = g.flyout.getBoundingClientRect();
    const vw = window.innerWidth,
      vh = window.innerHeight;
    if (r.right < vw / 2 && r.top < vh - 120) {
      // toolbar down the left edge: open to the right
      g.flyout.style.left = `${Math.round(r.right + 6)}px`;
      g.flyout.style.top = `${Math.round(Math.max(8, Math.min(r.top, vh - f.height - 8)))}px`;
    } else {
      // toolbar along the bottom (phones): open upwards
      g.flyout.style.left = `${Math.round(Math.max(8, Math.min(r.left, vw - f.width - 8)))}px`;
      g.flyout.style.top = `${Math.round(Math.max(8, r.top - f.height - 6))}px`;
    }
  }

  private closeToolGroup(): void {
    const g = this.openGroup;
    if (!g) return;
    this.openGroup = null;
    g.flyout.classList.add('hidden');
    g.head.setAttribute('aria-expanded', 'false');
  }

  private toolUnlocked(id: ToolId): boolean {
    return (!isMilestoneTool(id) || (this.state.stats?.unlocked?.includes(id) ?? false)) && this.researched(id);
  }
  /** Is this tool's technology the one the world is researching now, with this city's university helping? (Only
   *  then does the toolbar show it locked.) */
  private researchingNow(id: ToolId): boolean {
    const sci = this.state.science;
    return !!sci && nextTech(sci.pool)?.tools.includes(id) === true && (this.state.stats?.built?.university ?? 0) > 0;
  }
  /** Has the world researched what this tool needs? (Until the server says, yes.) */
  private researched(id: ToolId): boolean {
    return isResearched(id, this.state.science?.pool ?? Infinity);
  }
  /** "🔬 37%" and a sentence with the estimate, for a tool waiting on research. */
  private researchLock(id: ToolId): { label: string; text: string } {
    const t = techFor(id)!,
      sci = this.state.science;
    const pct = sci ? Math.floor(Math.min(99, (sci.pool / t.cost) * 100)) : 0;
    const est = sci ? estimateText(t.cost, sci) : 'unknown';
    return {
      label: `🔬 ${pct}%`,
      text: `needs ${t.name.toLowerCase()} (${t.year}), which the world's universities are researching together: ${pct}% done, ${est === 'researched' ? 'ready' : est}${this.state.stats?.unlocked?.includes('university') ? ' (see 🔬 Research)' : ''}`,
    };
  }

  /** Group members share one button once two or more are on show (locked ones too: they wait in the flyout with
   *  their lock); otherwise they sit in the bar as before. */
  private layoutToolGroups(): void {
    for (const g of this.toolGroups) {
      const visible = g.def.members.filter((id) => !this.toolButtons.get(id)!.classList.contains('hidden'));
      const usable = visible.filter((id) => this.toolUnlocked(id));
      const unlocked = usable.length ? usable : visible;
      const grouped = visible.length >= 2;
      if (grouped !== g.grouped) {
        g.grouped = grouped;
        for (const id of g.def.members) {
          const btn = this.toolButtons.get(id)!;
          if (grouped) g.flyout.append(btn);
          else g.wrap.before(btn);
        }
        g.wrap.classList.toggle('hidden', !grouped);
        if (!grouped && this.openGroup === g) this.closeToolGroup();
      }
      if (!grouped) continue;
      const tool = this.state.tool as ToolId;
      if (g.def.members.includes(tool)) g.last = tool;
      const cur = g.last && unlocked.includes(g.last) ? g.last : unlocked[0];
      const active = g.def.members.includes(tool);
      g.head.classList.toggle('selected', active);
      g.label.textContent = active ? TOOLS[cur].name : g.def.name;
      g.cost.textContent = active ? priceLabel(cur) : `${visible.length} ${g.def.unit ?? 'buildings'}`;
      g.head.title = `${g.def.name}: ${visible.map((id) => `${TOOLS[id].name} (${TOOLS[id].hotkey.toUpperCase()})${this.toolUnlocked(id) ? '' : ', locked'}`).join(', ')}`;
      if (g.shown !== cur) {
        g.shown = cur;
        this.icons.paint(g.icon, cur, TOOL_ICON_PX, TOOL_ICON_OPTS);
      }
    }
  }

  /** The facilities line: homes with a school and with a park nearby; red while residents feel a gap. */
  private refreshFacilities(f: PlayerStats['facilities']): void {
    // each part only while it holds residential demand back (residents expect it, and some homes go without)
    const pct = (x: number): string => `${Math.round(x * 100)}%`;
    const felt = (share: number, strength: number): boolean => strength > 0 && share < FACILITY_ENOUGH;
    const school = !!f && felt(f.school, f.schoolStrength),
      park = !!f && felt(f.park, f.parkStrength);
    this.facilityText.classList.toggle('hidden', !school && !park);
    if (!f || (!school && !park)) return;
    const part = (icon: string, share: number): HTMLElement => el('span', { class: share < FACILITY_NAG_BELOW ? 'bad' : 'warn' }, `${icon} ${pct(share)}`);
    this.facilityText.replaceChildren(
      ...(school ? [part('🏫', f.school)] : []),
      ...(school && park ? [' · '] : []),
      ...(park ? [part('🌳', f.park)] : []),
      ' of homes',
    );
    const state = (strength: number, from: number): string =>
      strength <= 0
        ? `residents expect one from ${from.toLocaleString('en-US')} people`
        : strength >= 1
          ? 'residents expect one'
          : `residents start to expect one (${pct(strength)})`;
    this.facilityText.title =
      `Homes with a powered school (elementary within ${SCHOOL_RANGE} tiles, university within ${UNIVERSITY_SCHOOL_RANGE}): ${pct(f.school)} (${state(f.schoolStrength, SCHOOLS_FROM)}). ` +
      `With a park, woods or water within ${PARK_REACH}: ${pct(f.park)} (${state(f.parkStrength, PARKS_FROM)}). ` +
      `Homes without a school stop at medium height, without a park they get cheaper buildings, and both put people off moving in, until ${pct(FACILITY_ENOUGH)} of homes have one. Click for the Facilities map view.`;
  }

  private buildRci(): void {
    const mk = (cls: string, label: string) => {
      const fill = el('div', { class: 'fill' });
      const boost = el('div', { class: 'boost', title: NEIGHBOUR_HELP }); // lighter tip: the share coming from rail links
      const bar = el('div', { class: `bar ${cls}` }, el('div', { class: 'mid' }), fill, boost);
      return { fill, boost, wrap: el('div', { class: 'rci-col' }, bar, el('span', { class: 'lbl', text: label })) };
    };
    const r = mk('r', 'R'),
      c = mk('c', 'C'),
      i = mk('i', 'I');
    this.rciBars = { r: r.fill, c: c.fill, i: i.fill };
    this.rciBoost = { r: r.boost, c: c.boost, i: i.boost };
    this.powerText = el('span', { class: 'power', text: '⚡ 0 / 0 MW' });
    this.crimeText = el('span', { class: 'crime bad hidden', id: 'crime', title: POLICE_HELP }, '⚠ crime');
    // facilities (facilities.ts): the share of homes with a school / a park nearby, once residents start to care
    this.facilityText = el('span', { class: 'facilities hidden', id: 'facilities', role: 'button', tabindex: '0' });
    this.facilityText.onclick = () => {
      this.autoOverlay = null;
      this.setOverlay('facilities');
    };
    this.trafficWord = el('span', { class: 'word' });
    this.trafficFill = el('span', { class: 'fill' });
    this.trafficText = el(
      'div',
      { class: 'traffic hidden', id: 'traffic', title: TRAFFIC_HELP },
      el('span', { text: '🚗 ' }),
      this.trafficWord,
      el('span', { class: 'meter' }, this.trafficFill),
    );
    this.tradeText = el('div', { class: 'trade hidden', id: 'powerTrade', title: POWER_TRADE_HELP });
    this.neighbourText = el('div', { class: 'neighbours hidden', id: 'neighbours', title: NEIGHBOUR_HELP });
    this.budgetText = el('div', {
      class: 'budget',
      id: 'budget',
      title:
        'Net budget over the last game year: taxes on your population minus upkeep for roads, rail, stations and power plants. Click for the budget screen.',
    });
    this.budgetText.onclick = () => this.toggleBudget();
    // (hidden until the first city: there is nothing to show before)
    const box = (this.rciBox = el(
      'div',
      { id: 'rci', class: 'panel hidden', title: 'Residential / Commercial / Industrial demand' },
      el('div', { class: 'rci-bars' }, r.wrap, c.wrap, i.wrap),
      el('div', { class: 'power-line' }, this.powerText),
      el('div', { class: 'power-line', id: 'safety' }, this.crimeText),
      el('div', { class: 'power-line' }, this.facilityText),
      this.trafficText,
      this.tradeText,
      this.neighbourText,
      this.budgetText,
    ));
    // phones show only the bars, power and budget; a tap on the panel opens or closes the rest
    box.addEventListener('click', (e) => {
      if (this.budgetText.contains(e.target as Node) || !window.matchMedia('(max-width: 760px)').matches) return;
      box.classList.toggle('expanded');
    });
    this.root.append(box);
  }

  private buildWelcome(): void {
    this.welcomeStatus = el('div', { class: 'wstatus' });
    const locBtn = el('button', { class: 'btn primary' }, '📍 Use my location');
    locBtn.onclick = () => this.useMyLocation();
    const pickBtn = el('button', { class: 'btn' }, '🗺 Pick a spot on the map');
    pickBtn.onclick = () => this.pickOnMap();
    const freeBtn = el('button', { class: 'btn' }, '🎲 Find a random free plot');
    freeBtn.onclick = () => this.findRandom();
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.welcome);
    this.welcome = el(
      'div',
      { id: 'welcome', class: 'panel card hidden' },
      close,
      el('h2', { text: 'Welcome to GlobalCity' }),
      el('p', {
        text: 'The whole Earth is one giant SimCity map shared by everyone online. Claim a 64×64 plot (your first one is free), then zone, wire and pave it to grow a city — neighbours can build right next to you. Zoom in to build, zoom out to see every city on the planet.',
      }),
      el('div', { class: 'row' }, locBtn, pickBtn, freeBtn),
      this.welcomeStatus,
      el('p', { class: 'muted community' }, 'Meet your neighbours, find trading partners and suggest features on ', discordLink('our Discord'), '.'),
    );
    // (it stacks: it comes and goes with the game's state, refreshWelcome; closing it is dismissing it)
    this.panels.register(this.welcome, { stacks: true, onClose: () => (this.welcomeDismissed = true) });
    this.root.append(this.welcome);
  }

  private buildAbout(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.about);
    const link = (href: string, text: string) => {
      const a = el('a', { href, target: '_blank', rel: 'noopener' }, text);
      return a;
    };
    this.about = el(
      'div',
      { id: 'about', class: 'panel card hidden' },
      close,
      el('h2', { text: 'About GlobalCity' }),
      el('p', {}, 'A massively multiplayer SimCity-classic style game on a tile map of the whole Earth.'),
      el(
        'p',
        {},
        'Tile artwork is the original SimCity Classic art by Will Wright and Maxis (1989), used via ',
        link('https://github.com/SimHacker/micropolis', 'Micropolis'),
        ', the GPLv3 release of SimCity that Electronic Arts open-sourced in 2008 through the work of Don Hopkins.',
      ),
      el('p', {}, 'Map data is derived from ', link('https://www.naturalearthdata.com/', 'Natural Earth'), ' (public domain).'),
      el('p', {}, 'SimCity is a trademark of Electronic Arts. This project is not affiliated with or endorsed by EA or Maxis.'),
      el('p', {}, 'Community, bug reports and feature ideas: ', discordLink('join the GlobalCity Discord'), '.'),
      el('p', {}, 'GlobalCity is free software, licensed GPL-3.0-or-later. See ', el('a', { href: '/ATTRIBUTION.md' }, 'ATTRIBUTION.md'), ' for details.'),
      el(
        'p',
        { class: 'muted' },
        'Controls: drag to pan (query tool, middle/right button or hold Space) or use WASD / the arrow keys, wheel or +/- to zoom, H shows the whole world, G goes to your city, double-click a plot in the world view to zoom in, hotkeys select tools, drag roads, rail, power lines, parks and zones to lay several at once (Shift for a freeform line), Esc returns to query.',
      ),
    );
    this.panels.register(this.about);
    this.root.append(this.about);
  }

  private buildLeaderboard(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.closeWorld();
    this.lbRows = el('div', { class: 'lb-rows' });
    this.lbMe = el('div', { class: 'lb-me muted' });
    this.lbWorld = el('div', { class: 'lb-world muted' });
    this.lbTitle = el('h2', { text: '🌍 World' });
    const tabs = el('div', { class: 'world-tabs', role: 'tablist' });
    for (const [tab, label] of [
      ['stats', '📊 Stats'],
      ['top', '🏆 Top cities'],
      ['monuments', '🏛 Monuments'],
    ] as const) {
      const b = el('button', { class: 'btn world-tab', type: 'button', role: 'tab', 'data-tab': tab }, label);
      b.onclick = () => this.setWorldTab(tab);
      this.worldTabBtns.set(tab, b);
      tabs.append(b);
    }
    this.wsBody = el('div', { class: 'ws-body' }, el('p', { class: 'muted', text: 'Counting…' }));
    this.wsView = el('div', { class: 'ws-view' }, this.wsBody);
    this.lbView = el(
      'div',
      { class: 'lb-view hidden' },
      el(
        'div',
        { class: 'lb-head' },
        el('span', { class: 'rank', text: '#' }),
        el('span', { class: 'sw' }),
        el('span', { class: 'name', text: 'City' }),
        el('span', { class: 'pop', text: 'Population' }),
        el('span', { class: 'ms', text: 'Milestones', title: 'Share of milestone buildings unlocked (see 🏛 Milestones)' }),
        el('span', { class: 'chunks', text: 'Plots' }),
        el('span', { class: 'fires' }),
        el('span', { class: 'visit' }),
      ),
      this.lbRows,
      this.lbMe,
      this.lbWorld,
    );
    this.monRows = el('div', { class: 'lb-rows' });
    this.monView = el(
      'div',
      { class: 'lb-view mon-view hidden' },
      el('p', {
        class: 'muted mon-intro',
        text: `Cities whose mayors retired them as monuments after passing ${MONUMENT_MIN_POP.toLocaleString('en-US')} people. They stand forever, frozen as they were left.`,
      }),
      el(
        'div',
        { class: 'lb-head' },
        el('span', { class: 'rank', text: '#' }),
        el('span', { class: 'sw' }),
        el('span', { class: 'name', text: 'City' }),
        el('span', { class: 'pop', text: 'Population' }),
        el('span', { class: 'chunks', text: 'Plots' }),
        el('span', { class: 'date', text: 'Retired' }),
        el('span', { class: 'visit' }),
      ),
      this.monRows,
    );
    this.leaderboard = el(
      'div',
      { id: 'world', class: 'panel card hidden' },
      close,
      el('div', { class: 'lb-title' }, this.lbTitle),
      tabs,
      this.wsView,
      this.lbView,
      this.monView,
    );
    this.panels.register(this.leaderboard, {
      onClose: () => {
        if (this.wsTimer) {
          clearInterval(this.wsTimer);
          this.wsTimer = null;
        }
      },
    });
    this.root.append(this.leaderboard);
    const open = () => this.openWorld('stats');
    this.worldPopStat.onclick = open;
    this.worldPopStat.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    };
  }

  // ---------- the World panel: stats, top cities, monuments ----------
  private worldPopStat!: HTMLElement;
  private wsBody!: HTMLElement;
  /** the World stats graphs' range (GRAPH_RANGES) */
  private wsRange = GRAPH_RANGE;
  private wsTimer: ReturnType<typeof setInterval> | null = null;

  isWorldOpen(): boolean {
    return !this.leaderboard.classList.contains('hidden');
  }

  /** Open the World panel on a tab (default: the one used last). */
  openWorld(tab: WorldTab = this.worldTab): void {
    this.hideQuery();
    this.panels.open(this.leaderboard);
    this.setWorldTab(tab);
  }

  toggleWorld(): void {
    if (this.isWorldOpen()) this.closeWorld();
    else this.openWorld();
  }

  private closeWorld(): void {
    this.panels.close(this.leaderboard); // (its onClose stops the stats timer)
  }

  private setWorldTab(tab: WorldTab): void {
    this.worldTab = tab;
    for (const [t, b] of this.worldTabBtns) {
      b.classList.toggle('selected', t === tab);
      b.setAttribute('aria-selected', String(t === tab));
    }
    this.wsView.classList.toggle('hidden', tab !== 'stats');
    this.lbView.classList.toggle('hidden', tab !== 'top');
    this.monView.classList.toggle('hidden', tab !== 'monuments');
    this.refreshWorldTitle();
    if (tab === 'stats') {
      this.net.send({ t: 'worldStats', ...rangeField(this.wsRange) });
      // fresh numbers while it's open (the server counts them at most every 30 s)
      if (!this.wsTimer)
        this.wsTimer = sessionInterval(() => {
          if (!this.isWorldOpen()) {
            this.closeWorld();
            return;
          }
          if (this.worldTab === 'stats') this.net.send({ t: 'worldStats', ...rangeField(this.wsRange) });
        }, 30_000);
    } else {
      this.refreshLeaderboard();
      if (tab === 'top') this.net.send({ t: 'leaderboard' }); // the server also pushes it periodically; this just freshens it
    }
  }

  private refreshWorldTitle(): void {
    this.lbTitle.textContent =
      this.worldTab === 'stats' ? `🌍 The world${this.wsYear ? ` in ${this.wsYear}` : ''}` : this.worldTab === 'top' ? '🏆 Top cities' : '🏛 Monuments';
  }

  /** Fill the world stats dialog (a 'worldStats' message). */
  showWorldStats(s: WorldStats): void {
    const n = (v: number) => v.toLocaleString('en-US');
    this.wsYear = s.year;
    this.refreshWorldTitle();
    const share = s.landPlots ? Math.round((s.plots / s.landPlots) * 1000) / 10 : 0;
    const top = el(
      'div',
      { class: 'ws-grid' },
      wsTile(fmtCompact(s.population), 'people', `${n(s.population)} people in every city combined`),
      wsTile(n(s.cities), s.cities === 1 ? 'city' : 'cities'),
      wsTile(n(s.online), 'mayors online'),
      wsTile(`${share}%`, 'of the land claimed', `${n(s.plots)} of ${n(s.landPlots)} plots with land`),
    );
    const present = (...xs: (HTMLElement | null)[]): HTMLElement[] => xs.filter((x): x is HTMLElement => x !== null);
    const built = el(
      'div',
      { class: 'ws-grid small' },
      wsTile(n(s.zones.res), 'Residential', 'residential zones'),
      wsTile(n(s.zones.com), 'Commercial', 'commercial zones'),
      wsTile(n(s.zones.ind), 'Industrial', 'industrial zones'),
      wsTile(n(s.roads), 'road tiles'),
      wsTile(n(s.rail), 'rail tiles'),
      wsTile(n(s.powerLines), 'power line tiles'),
      wsTile(n(s.plants), 'power plants'),
      wsTile(fmtPower(s.powerSupply), 'power supplied', "what the world's power plants can produce"),
      wsTile(n(s.airports), 'airports'),
      wsTile(n(s.seaports), 'seaports'),
      wsTile(n(s.seaRoutes), 'sea routes'),
    );
    const quakes = s.disasters
      .map((c: number, k: number) =>
        c ? `${DISASTERS[k as Disaster].emoji} ${n(c)} ${DISASTERS[k as Disaster].name.toLowerCase()}${c === 1 ? '' : 's'}` : null,
      )
      .filter(Boolean) as string[];
    const disasters = el(
      'div',
      { class: 'ws-section' },
      ...present(
        el(
          'div',
          { class: 'ws-row' },
          el('span', { class: 'ws-k', text: 'Last 24 hours' }),
          el('span', { class: 'ws-v', text: quakes.length ? quakes.join(' · ') : 'No disasters: a quiet day on Earth' }),
        ),
        s.activeDisasters
          ? el(
              'div',
              { class: 'ws-row' },
              el('span', { class: 'ws-k', text: 'Right now' }),
              el('span', { class: 'ws-v', text: `${n(s.activeDisasters)} on the go` }),
            )
          : null,
      ),
    );
    const totalBiome = s.biomes.reduce((a: number, b: number) => a + b, 0) || 1;
    const biomes = el(
      'div',
      { class: 'ws-bars' },
      ...s.biomes.map((c: number, b: number) => {
        const bar = el('div', { class: 'ws-bar-fill' });
        bar.style.width = `${(c / totalBiome) * 100}%`;
        const ground = GROUND_PALETTES[b as Biome]?.dirt; // (the bar in the biome's ground colour)
        bar.style.background = ground === undefined ? '#888' : `#${ground.toString(16).padStart(6, '0')}`;
        return el(
          'div',
          { class: 'ws-bar', title: `${n(c)} plots` },
          el('span', { class: 'ws-k', text: BIOME_LABELS[b as Biome] ?? `Biome ${b}` }),
          el('div', { class: 'ws-bar-track' }, bar),
          el('span', { class: 'ws-pct', text: `${Math.round((c / totalBiome) * 100)}%` }),
        );
      }),
    );
    this.wsBody.replaceChildren(
      top,
      // (the population and warming are kept a point a year: no 'Year')
      this.rangePicker(
        this.wsRange,
        (r) => {
          this.wsRange = r;
          this.net.send({ t: 'worldStats', ...rangeField(r) });
        },
        false,
      ),
      el('h3', { text: 'Population' }),
      populationChart(s.history ?? [], fmtCompact),
      ...(s.climate ? [el('h3', { text: 'Climate' }), this.climateSection(s.climate)] : []),
      el('h3', { text: 'Built' }),
      built,
      el('h3', { text: 'Where cities are' }),
      biomes,
      el('h3', { text: 'Disasters' }),
      disasters,
    );
  }

  /** The world stats' climate: clean power, CO2 and warming (the model is shared/src/climate.ts). */
  private climateSection(c: NonNullable<WorldStats['climate']>): HTMLElement {
    const sign = c.warming >= 0 ? '+' : '';
    return el(
      'div',
      { class: 'ws-section' },
      el(
        'div',
        { class: 'ws-grid' },
        wsTile(`${Math.round(c.cleanShare * 100)}%`, 'clean power', "Share of the world's power from wind, offshore wind and nuclear: no CO2"),
        wsTile(
          mtLabel(c.emissions),
          'CO₂ a year',
          c.sources
            ? `CO₂ the world emits a year: coal power ${mtLabel(c.sources.power)}, industry ${mtLabel(c.sources.industry)}, cars ${mtLabel(c.sources.traffic)}, forests ${mtLabel(c.sources.land)}`
            : 'CO₂ the world emits a year',
        ),
        wsTile(`${c.co2.toFixed(0)} ppm`, 'CO₂ in the air', 'CO2 in the atmosphere, parts per million (296 in 1900)'),
        wsTile(`${sign}${c.warming.toFixed(2)} °C`, 'warming since 1900', 'Global temperature compared with 1900'),
      ),
      warmingChart(c.history),
    );
  }

  private buildMinimap(): void {
    this.mini = el('canvas', { id: 'minimap', width: '256', height: '128', title: 'Click to jump' });
    this.mini.onclick = (e) => {
      const r = this.mini.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * WORLD_W;
      const y = ((e.clientY - r.top) / r.height) * WORLD_H;
      this.actions.flyToTile(x, y, this.renderer.isTileMode() ? this.renderer.cam.zoom : 1, 600);
    };
    this.root.append(el('div', { id: 'miniwrap', class: 'panel' }, this.mini));
  }

  // ---------- binding ----------
  /** closes the ☰ menu; false when it was closed */
  private closeTopMenu: () => boolean = () => false;

  /** The dialogs' keys (keys.ts: the one table, with the map's keys from input.ts). */
  private addShortcuts(): void {
    sessionShortcuts(
      {
        key: 'escape',
        whileTyping: true, // (in the mayor's name field: closes the dialog)
        priority: 1, // (before the map's Escape, which picks the query tool)
        run: () => {
          if (this.closeTopMenu() || this.panels.closeTop()) return;
          this.closeToolGroup();
          return false; // (and on to the map's: back to the query tool)
        },
      },
      { key: 'v', run: () => this.cycleOverlay() },
      { code: 'KeyP', alt: true, run: () => this.toggleCityHistory() },
      { code: 'KeyE', shift: true, run: () => this.toggleEnergy() },
      { code: 'KeyC', shift: true, run: () => this.toggleEmissions() },
    );
  }

  private bind(): void {
    this.addShortcuts();
    this.state.on('science', () => {
      this.refreshTools();
      this.refreshResearch();
    });
    this.state.on('moon', () => {
      this.refreshMoonStatus();
      this.refreshWeatherShown();
      this.refreshDock();
      this.refreshAlerts();
    });
    // a Moon base's supplies run down by the clock, not by messages
    sessionInterval(() => {
      if (this.state.myMoonBase) this.refreshAlerts();
    }, 15_000);
    this.state.on('stats', () => {
      this.refreshGlobeUnlocked();
      this.refreshStats();
      this.refreshTools();
      this.refreshClaimButtons();
      this.refreshWelcome();
      this.refreshMilestones();
    });
    this.state.on('moon', () => this.refreshWorldSwitch());
    this.state.on('me', () => this.refreshWorldSwitch());
    this.state.on('me', () => {
      this.refreshName();
      this.refreshClaimButtons();
      this.refreshLeaderboard();
      this.miniDirty = true;
      this.scheduleMini();
    });
    this.state.on('city', () => {
      this.refreshName();
      this.refreshWelcome();
    });
    this.state.on('leaderboard', () => this.refreshLeaderboard());
    sessionInterval(() => {
      this.miniDirty = true;
      this.scheduleMini();
    }, NIGHT_REFRESH_MS); // the corner map's night shade moves with the sun
    this.state.on('time', () => this.refreshTime());
    this.state.on('tool', () => this.refreshTools());
    this.state.on('claims', () => {
      this.rciBox.classList.toggle('hidden', this.state.ownedChunkCount() === 0);
      this.refreshGlobeUnlocked();
      this.refreshClaimButtons();
      this.refreshWelcome();
      this.miniDirty = true;
      this.scheduleMini();
      this.refreshWorldPop();
      this.refreshLeaderboard();
    });
    // The status label only shows while not connected ("Connecting…", "Reconnecting…"): online is the normal state.
    this.state.on('connection', (v) => {
      this.offline.classList.toggle('hidden', v);
      this.status.classList.toggle('hidden', v);
      this.status.classList.toggle('bad', !v);
    });
    this.net.on('status', (s) => {
      this.status.textContent = s;
      this.offline.textContent = s;
    });
    this.renderer.on('camera', () => {
      this.hideQuery();
      this.miniDirty = true;
      this.scheduleMini();
    });
    this.renderer.on('settle', () => this.refreshClaimButtons());
    // the land check needs the centre chunk's tiles, which may arrive after the camera settled
    this.renderer.map.on('chunk', ({ cx, cy }) => {
      if (!this.renderer.isTileMode()) return;
      const c = this.renderer.centerChunk();
      if (c.cx === cx && c.cy === cy) this.refreshClaimButtons();
    });
  }

  private refreshAll(): void {
    this.refreshStats();
    this.refreshTime();
    this.refreshName();
    this.refreshTools();
    this.refreshClaimButtons();
    this.refreshWelcome();
    this.drawMini();
  }

  /** The dock's buttons (and the ☰ menu's on phones), each once it means something for this city; the dock hides
   *  while none shows. */
  private refreshDock(): void {
    const s = this.state.stats,
      city = this.hasCity();
    // (another world's page: the city's numbers in the top bar, the dock and ☰, only for a mayor with a city)
    this.root.classList.toggle('has-city', city);
    // research shows once the city has reached the university (it can only watch before that)
    const uni = s?.unlocked?.includes('university') ?? false;
    // space stays a secret until the city builds a spaceport (or has flown, or has a base on the Moon)
    const space = (s?.built?.spaceport ?? 0) > 0 || !!this.state.myMoonBase || this.state.hasMoonBase() || !!this.state.space?.done.length;
    // (the Moon's page: my base, once it stands, in place of my city and its budget)
    const landed = !!this.moon?.bar.landed();
    for (const [on, ...els] of [
      [ON_MOON ? landed : city, this.homeBtn, this.homeItem],
      [city, this.msBtn, this.msItem],
      [uni, this.researchBtn, this.researchItem],
      [city, this.budgetBtn, this.budgetItem],
      [landed, this.baseBtn, this.baseItem],
      [space, this.missionsBtn, this.missionsItem],
    ] as const)
      for (const e of els) e?.classList.toggle('hidden', !on);
    if (landed) this.refreshBaseBtn();
    this.dock.classList.toggle('hidden', !this.dock.querySelector('.dock-btn:not(.hidden)'));
    // the Moon base's news (the Missions panel, the alerts) needs my base: ask once there's a spaceport or a base
    if (space && this.state.myMoonBase === undefined && !this.askedMoonBase) this.askedMoonBase = this.actions.askMoonBase();
  }
  private askedMoonBase = false;
  /** The dock's Base (and ☰'s): how my base is doing, in its title and a mark under it (its verdict). */
  private refreshBaseBtn(): void {
    const b = this.state.myMoonBase;
    const v = baseVerdict(b?.life ?? null, b?.stranded ?? null, Date.now() + this.state.serverOffset);
    for (const e of [this.baseBtn, this.baseItem]) {
      if (!e) continue;
      e.classList.toggle('mb-warn', v.level === 'warn');
      e.classList.toggle('mb-bad', v.level === 'bad');
      e.title = `Your Moon base: ${v.text.replace(/^\P{L}+/u, '')} (H)`;
    }
  }
  /** My city has a plot on the Earth: on the Earth's page, by the claims; on another world's (whose plots are that
   *  world's), by its stats (the Earth's Net sends them there). */
  private hasCity(): boolean {
    return ON_EARTH ? this.state.ownedChunkCount() > 0 : (this.state.stats?.chunks ?? 0) > 0;
  }
  /** The dock's My city: on the Earth's page, fly there; on another world's, back to the Earth, at my city (as the
   *  world switch goes). */
  private goToMyCity(): void {
    if (ON_EARTH) this.actions.goToMyCity();
    else goToWorld('earth', true);
  }
  /** Fly to a tile on the Earth (my city's news, the World panel's cities): on another world's page, go back there. */
  private goToEarthTile(x: number, y: number, zoom = 2): void {
    if (ON_EARTH) {
      this.actions.flyToTile(x + 0.5, y + 0.5, zoom, 700);
      if (zoom >= 2) this.renderer.flashTile(x, y);
    } else goToWorld('earth', false, { x: x + 0.5, y: y + 0.5, zoom });
  }
  /** Mark the dock button whose dialog is open. */
  private watchDock(): void {
    const pairs: [HTMLButtonElement, HTMLElement | undefined][] = [
      [this.worldBtn, ON_MOON ? this.moon?.stats.root : this.leaderboard],
      [this.msBtn, this.milestones],
      [this.researchBtn, this.research],
      [this.budgetBtn, this.budgetPanel],
      [this.baseBtn, this.moon?.base.root],
      [this.missionsBtn, this.launchPanel?.root],
    ];
    for (const [btn, panel] of pairs) {
      if (!panel) continue;
      const sync = (): void => {
        const open = this.panels.isOpen(panel);
        btn.classList.toggle('on', open);
        btn.setAttribute('aria-pressed', String(open));
      };
      sync();
      new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ['class'] });
    }
  }

  /** What needs the mayor now (the alert pill beside the 🔔): fires, buildings without power, the lifeline or
   *  abandoning a broke city, my Moon base in trouble. */
  private refreshAlerts(): void {
    const s = this.state.stats,
      out: Alert[] = [];
    const n = (k: number, one: string, many: string): string => `${k.toLocaleString('en-US')} ${k === 1 ? one : many}`;
    // (another world's page: my city's trouble is on the Earth's, to go back to)
    const toEarth = { label: 'Earth ›', run: () => goToWorld('earth', true) };
    const fires = s?.fires ?? 0;
    if (fires > 0)
      out.push({
        id: 'fire',
        icon: '🔥',
        short: String(fires),
        text: `${n(fires, 'fire', 'fires')} burning in your city`,
        level: 'bad',
        act: ON_EARTH ? { label: 'Go there ›', run: () => this.nextFire() } : toEarth,
      });
    const unpowered = s?.unpowered ?? 0;
    if (unpowered > 0)
      out.push({
        id: 'power',
        icon: '⚡',
        short: String(unpowered),
        text: `${n(unpowered, 'building has', 'buildings have')} no power`,
        level: 'warn',
        act: ON_EARTH ? { label: 'Go there ›', run: () => this.nextUnpowered() } : toEarth,
      });
    if (s?.lifelineAvailable)
      out.push({
        id: 'lifeline',
        icon: '🛟',
        text: 'Your city is nearly broke: an emergency loan is available',
        level: 'warn',
        act: ON_EARTH ? { label: 'Lifeline ›', run: () => this.toggleLifeline() } : toEarth,
      });
    const canAbandon = this.hasCity() && (s?.funds ?? Infinity) < ABANDON_MAX_FUNDS && (s?.debt ?? 0) > 0;
    if (canAbandon)
      out.push({
        id: 'abandon',
        icon: '🏳',
        text: 'Your city is broke and already used its lifeline: you can abandon it and start over',
        level: 'bad',
        act: ON_EARTH ? { label: 'Abandon…', run: () => this.toggleMayor('abandon') } : toEarth,
      });
    const b = this.state.myMoonBase;
    if (b && (ON_EARTH || ON_MOON)) {
      const toMoon = ON_EARTH
        ? { label: 'Moon ›', run: () => goToWorld('moon', true) }
        : this.moonBaseToggle
          ? { label: 'Base ›', run: this.moonBaseToggle }
          : undefined;
      const m = b.inFlight[0];
      // (the Moon's page asks for the plot itself)
      if (ON_EARTH && m && this.state.moonLanderWaiting())
        out.push({ id: 'moon-site', icon: '🌙', text: `Lander ${m.n} is orbiting the Moon: pick its plot`, level: 'warn', act: toMoon });
      const v = baseVerdict(b.life, b.stranded, Date.now() + this.state.serverOffset);
      if (v.level === 'bad' || v.level === 'warn')
        out.push({ id: 'moon-base', icon: '🌙', text: `Moon base: ${v.text.replace(/^\P{L}+/u, '')}`, level: v.level, act: toMoon });
    }
    this.alerts.set(out);
  }
  /** the Moon's page: opens my base's panel */
  private moonBaseToggle: (() => void) | null = null;

  private refreshStats(): void {
    const s = this.state.stats;
    this.funds.textContent = fmtMoney(this.state.funds);
    this.funds.classList.toggle('bad', this.state.funds < 0);
    this.pop.textContent = (s?.population ?? 0).toLocaleString('en-US');
    const d = s?.demand ?? { r: 0, c: 0, i: 0 };
    const rail = s?.railDemand ?? 0;
    for (const k of ['r', 'c', 'i'] as const) {
      const v = Math.max(-1, Math.min(1, d[k] ?? 0));
      const bar = this.rciBars[k];
      const h = Math.abs(v) * 50;
      bar.style.height = `${h}%`;
      bar.style.top = v >= 0 ? `${50 - h}%` : '50%';
      // boost overlay: the part of a positive commercial demand that rail links contribute
      const extra = k === 'c' ? Math.max(0, rail) : 0;
      const bh = v > 0 ? Math.min(h, extra * 50) : 0;
      const boost = this.rciBoost[k];
      boost.style.height = `${bh}%`;
      boost.style.top = `${50 - h}%`;
      boost.classList.toggle('hidden', bh <= 0);
    }
    const net = s?.lastIncome ?? 0;
    const debt = s?.debt ?? 0;
    this.budgetText.textContent = `💰 ${net >= 0 ? '+' : '−'}${fmtMoney(Math.abs(net))} last month${debt > 0 ? ` · 🛟 owes ${fmtMoney(debt)}` : ''}`;
    if (!this.canRetire() && this.monumentPanel) this.panels.close(this.monumentPanel);
    if (this.mayorPanel && !this.mayorPanel.classList.contains('hidden')) this.refreshMayorStart();
    if (!s?.lifelineAvailable && this.lifelinePanel) this.panels.close(this.lifelinePanel);
    this.budgetText.classList.toggle('bad', net < 0);
    this.budgetText.classList.toggle('hidden', !s);
    if (!this.hasCity() && this.budgetPanel) this.panels.close(this.budgetPanel);
    // milestones are a city's: none to show before the first plot
    if (!this.hasCity()) this.panels.close(this.milestones);
    this.refreshDock();
    this.refreshBudget();
    const neighbours = s?.neighbours ?? 0,
      railLinks = s?.railLinks ?? 0;
    this.neighbourText.textContent = `🤝 ${neighbours} ${neighbours === 1 ? 'neighbour' : 'neighbours'} · 🚆 ${railLinks} ${railLinks === 1 ? 'rail link' : 'rail links'}`;
    this.neighbourText.classList.toggle('hidden', neighbours <= 0 && railLinks <= 0);
    const imp = s?.powerImported ?? 0,
      sup = (s?.powerSupply ?? 0) + imp, // bought power is one more source
      dem = s?.powerDemand ?? 0;
    this.powerText.textContent = `⚡ ${fmtPowerPair(dem, sup)}`;
    this.powerText.title = `Power: ${fmtPower(dem)} in use of ${fmtPower(sup)} capacity${imp > 0 ? `, ${fmtPower(imp)} of it bought` : ''}. Energy (Shift+E)`;
    this.powerText.classList.toggle('bad', dem > sup);
    this.refreshPowerTrade(s?.powerImported ?? 0, s?.powerExported ?? 0, s?.powerTradeNet ?? 0);
    this.refreshEnergy();
    this.refreshAlerts();
    // crime warning (old servers omit these: treat as no police, no crime)
    const police = s?.policeStations ?? 0,
      crime = s?.crime ?? 0;
    // shown while crime bites (crime.ts), with what it costs
    const bite = crimeBite(crime);
    this.crimeText.classList.toggle('hidden', bite <= 0);
    if (bite > 0)
      this.crimeText.title =
        `Crime is ${crimeWord(crime)} (${Math.round(crime * 100)} of 100): residential demand -${Math.round(CRIME_DRAG * bite * 100)}%, ${Math.round(CRIME_TAX_LOSS * bite * 100)}% of taxes unpaid, ` +
        `lots outside police cover lose ${['', 'a land value step', 'two land value steps', 'three land value steps'][crimeLandValueLoss(crime)]}.` +
        (police === 0 ? ' No police station is powered.' : '') +
        ` ${POLICE_HELP}`;
    this.refreshFacilities(s?.facilities);
    // traffic
    const traffic = Math.max(0, Math.min(1, s?.traffic ?? 0));
    const busy = s?.trafficBusy,
      jammed = s?.trafficJammed;
    const word = trafficLabel(traffic, busy, jammed);
    const snowy = (s?.snowyRoads ?? 0) > 0;
    this.trafficWord.textContent = word ? `${snowy ? '❄ ' : ''}${word} traffic` : '';
    // the meter: the share of roads with traffic, full at a third of them (old servers: the average density)
    const meter = busy === undefined ? traffic : Math.min(1, busy * 3);
    this.trafficFill.style.width = `${Math.round(meter * 100)}%`;
    this.trafficFill.className = `fill ${word}`;
    // only while it is a problem (moderate or heavy): light traffic is just a city at work
    this.trafficText.classList.toggle('hidden', word === '' || word === 'light');
    const share =
      busy === undefined || jammed === undefined ? '' : ` Now ${Math.round(busy * 100)}% of your roads are busy, ${Math.round(jammed * 100)}% jammed.`;
    this.trafficText.title = (snowy ? `${TRAFFIC_HELP} Snow on the roads (real weather) slows every drive, so the traffic is heavier.` : TRAFFIC_HELP) + share;
  }

  /** Second line of the power widget: what we buy/sell over the borders and what it costs/earns. */
  private refreshPowerTrade(imported: number, exported: number, net: number): void {
    const t = this.tradeText;
    t.replaceChildren();
    const money = (n: number) => `${n < 0 ? '−' : '+'}$${Math.abs(Math.round(n)).toLocaleString('en-US')}/mo`;
    if (imported > 0) {
      // the importer's share of the net figure; when both flows exist, split by price
      const cost = exported > 0 ? -imported * POWER_PRICE_PER_UNIT : Math.min(net, 0);
      t.append(el('div', { class: 'paying', text: `⬇ buying ${fmtPower(imported)} (${money(cost)})` }));
    }
    if (exported > 0) {
      const income = imported > 0 ? exported * POWER_PRICE_PER_UNIT : Math.max(net, 0);
      t.append(el('div', { class: 'income', text: `⬆ selling ${fmtPower(exported)} (${money(income)})` }));
    }
    t.classList.toggle('hidden', imported <= 0 && exported <= 0);
  }

  private refreshTime(): void {
    this.date.textContent = fmtDate(this.state.time.year, this.state.time.month);
    this.online.textContent = String(this.state.online);
  }

  private refreshName(): void {
    this.nameBtn.textContent = this.state.me?.name ?? this.net.identity.name ?? '…';
    if (this.state.me) this.nameBtn.style.color = this.state.me.color;
    const city = this.state.cityName;
    this.cityNameBtn.textContent = city ? `🏙 ${city}` : '';
    this.cityNameBtn.classList.toggle('hidden', !city);
  }

  private refreshTools(): void {
    const st = this.state.stats;
    for (const [id, btn] of this.toolButtons) {
      btn.classList.toggle('selected', this.state.tool === id);
      btn.classList.toggle('poor', this.state.funds < TOOLS[id].cost);
      if (id === 'observatory') {
        // unlocked by the science milestone rather than by population; hidden until then
        const unlocked = st?.unlocked?.includes(SCIENCE_MILESTONE.id) ?? false,
          built = (st?.built?.observatory ?? 0) >= 1;
        btn.classList.toggle('hidden', !unlocked);
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost) cost.textContent = built ? 'Built' : priceLabel(id);
        btn.title = built
          ? 'Observatory: your city already has one (one per city). It can be rebuilt if it is destroyed.'
          : `Observatory — ${priceLabel(id)} (${TOOLS[id].hotkey.toUpperCase()}). ${SCIENCE_MILESTONE.benefits.join('. ')}.`;
        continue;
      }
      if (id === 'moonrockmuseum') {
        // unlocked by the Moon base milestone (lunar.ts); hidden until then
        const unlocked = st?.unlocked?.includes(MOONBASE_MILESTONE.id) ?? false,
          built = (st?.built?.moonrockmuseum ?? 0) >= 1;
        btn.classList.toggle('hidden', !unlocked);
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost) cost.textContent = built ? 'Built' : priceLabel(id);
        btn.title = built
          ? 'Moon rock museum: your city already has one (one per city). It can be rebuilt if it is destroyed.'
          : `Moon rock museum — ${priceLabel(id)}. ${MOONBASE_MILESTONE.benefits.join('. ')}.`;
        continue;
      }
      const found = discoveryFor(id);
      if (found) {
        // unlocked by a discovery (discover.ts): hidden until then, like the discovery itself. One that also needs
        // research and a population (the spaceport) shows once researched and its population is the next step. (One
        // built before its discovery brought it is grandfathered: its tool is in the unlocked list.)
        const u = discoveryUnlock(id)!;
        const unlocked = (st?.unlocked?.includes(found.id) || st?.unlocked?.includes(id)) ?? false,
          built = id === 'spaceport' && (st?.built?.spaceport ?? 0) >= 1;
        const peak = st?.peakPop ?? 0,
          reached = u.pop === undefined || peak >= u.pop,
          next = nextMilestone(peak);
        const isNext = !reached && (!next || next.pop > u.pop!);
        // the spaceport, its population reached but the Moon not found yet: shown locked, saying how to find it
        const toFind = !unlocked && id === 'spaceport' && u.pop !== undefined && reached;
        btn.classList.toggle('hidden', !(unlocked || toFind) || !this.researched(id) || !(reached || isNext));
        btn.classList.toggle('locked', !reached || toFind);
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost) cost.textContent = toFind ? '🔒 Find the Moon' : !reached ? `🔒 ${fmtCompact(u.pop!)} pop` : built ? 'Built' : priceLabel(id);
        btn.title = toFind
          ? `${TOOLS[id].name}: unlocks when your city discovers the Moon. With an observatory, open the 🌐 Globe and double-click the Moon.`
          : !reached
            ? `${TOOLS[id].name}: unlocks at ${u.pop!.toLocaleString('en-US')} people. ${TOOLS[id].tradeoff ?? u.benefits.slice(1).join('. ') + '.'}`
            : built
              ? 'Spaceport: your city already has one (one per city). It can be rebuilt if it is destroyed.'
              : `${TOOLS[id].name} — ${priceLabel(id)} (${TOOLS[id].hotkey.toUpperCase()}). ${TOOLS[id].tradeoff ?? u.benefits.slice(1).join('. ') + '.'}`;
        continue;
      }
      if (id === 'grandcentral') {
        // unlocked by a rail link to another mayor's city rather than by population; hidden until then
        const unlocked = st?.unlocked?.includes(id) ?? false,
          built = (st?.built?.grandcentral ?? 0) >= 1;
        btn.classList.toggle('hidden', !unlocked);
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost) cost.textContent = built ? 'Built' : priceLabel(id);
        btn.title = built
          ? 'Grand Central: your city already has one (one per city). It can be rebuilt if it is destroyed.'
          : `Grand Central — ${priceLabel(id)} (${TOOLS[id].hotkey.toUpperCase()}). Click your east-west rail line: the track runs through the station. ${GRAND_CENTRAL.benefits.slice(0, 2).join('. ')}.`;
        continue;
      }
      if (!isMilestoneTool(id)) {
        // a plain tool that needs research (wind, solar): shown locked only while it is being researched and the
        // city has a university to help; otherwise hidden until the world has it. (A space age one, the fusion
        // plant: hidden until then.)
        if (techFor(id)) {
          const ready = this.researched(id);
          btn.classList.toggle('hidden', !ready && (!this.researchingNow(id) || isSpaceTech(techFor(id)!)));
          btn.classList.toggle('locked', !ready);
          const cost = btn.querySelector('.cost');
          if (cost) cost.textContent = ready ? priceLabel(id) : this.researchLock(id).label;
          btn.title = ready
            ? `${TOOLS[id].name} — ${priceLabel(id)} (${TOOLS[id].hotkey.toUpperCase()})${TOOLS[id].tradeoff ? `. ${TOOLS[id].tradeoff}` : ''}`
            : `${TOOLS[id].name}: ${this.researchLock(id).text}.`;
        }
        continue;
      }
      // Milestone buildings: show what is unlocked plus only the next one, so the toolbar never fills with
      // locked choices. A per-city limit (city hall) shows as "Built" once reached. A seasonal building (the
      // Christmas tree) is no milestone: it only appears in its season, locked until the city is big enough.
      const m = MILESTONE_BUILDINGS[id];
      const unlocked = st?.unlocked?.includes(id) ?? false;
      const atMax = unlocked && m.max !== undefined && (st?.built?.[id] ?? 0) >= m.max;
      const shown = isSeasonal(id) ? (st?.inSeason?.includes(id) ?? false) : unlocked || nextMilestone(st?.peakPop ?? 0)?.building === id;
      const waiting = techFor(id) && !this.researched(id) ? this.researchLock(id) : null;
      // a locked one shows only if each of its locks is one being worked on: the next milestone, the research now
      btn.classList.toggle('hidden', !shown || (!!waiting && !this.researchingNow(id)));
      btn.classList.toggle('locked', !unlocked || !!waiting);
      btn.classList.toggle('built', atMax);
      const cost = btn.querySelector('.cost');
      if (cost) cost.textContent = !unlocked ? `🔒 ${fmtCompact(m.pop)} pop` : waiting ? waiting.label : atMax ? 'Built' : priceLabel(id);
      btn.title = !unlocked
        ? `${m.name}: unlocks at ${m.pop.toLocaleString('en-US')} people${waiting ? `, and ${waiting.text}` : ''}. ${m.benefits.join('. ')}.`
        : waiting
          ? `${m.name}: ${waiting.text}.`
          : atMax
            ? `${m.name}: your city already has one (one per city). It can be rebuilt if it is destroyed.`
            : `${m.name} — ${priceLabel(id)} (${TOOLS[id].hotkey.toUpperCase()}). ${TOOLS[id].tradeoff ?? `${m.benefits.join('. ')}.`}`;
    }
    this.layoutToolGroups();
  }

  // ---------- lifeline ----------
  /** Asks returning players (from their second visit, once) to join the Discord for news of world resets and updates. */
  private buildDiscordInvite(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.discordInvite);
    const join = el(
      'a',
      { class: 'btn primary', href: DISCORD_URL, target: '_blank', rel: 'noopener noreferrer' },
      discordIcon(),
      el('span', {}, 'Join the Discord'),
    );
    join.addEventListener('click', () => this.panels.close(this.discordInvite));
    const later = el('button', { class: 'btn', type: 'button' }, 'Maybe later');
    later.onclick = () => this.panels.close(this.discordInvite);
    this.discordInvite = el(
      'div',
      { id: 'discordInvite', class: 'panel card hidden' },
      close,
      el('h2', { text: 'Welcome back, mayor!' }),
      el('p', {
        text: 'Join the GlobalCity Discord to get notified of game updates and to hear when the next world reset is coming, so you can plan your next city.',
      }),
      el('p', { text: "It's also where neighbours meet, find trading partners, and suggest what to build next." }),
      el('div', { class: 'row' }, join, later),
    );
    this.panels.register(this.discordInvite);
    this.root.append(this.discordInvite);
    // (once a page: moving to another world in it is no visit)
    if (visitCounted) return;
    visitCounted = true;
    let visits = 0,
      asked = false;
    try {
      visits = (Number(localStorage.getItem(VISITS_KEY)) || 0) + 1;
      localStorage.setItem(VISITS_KEY, String(visits));
      asked = localStorage.getItem(DISCORD_ASKED_KEY) === '1';
    } catch {
      return;
    } // no storage: we can't tell a second visit from the first
    if (!DISCORD_INVITE_ENABLED || visits < 2 || asked) return;
    // a few seconds in, once nothing else (the welcome, a budget screen, ...) is open; give up after a minute
    let tries = 0;
    const attempt = (): void => {
      const busy = !this.state.me || this.panels.anyOpen(this.discordInvite);
      if (busy) {
        if (++tries < 12) setTimeout(attempt, 5000);
        return;
      }
      try {
        localStorage.setItem(DISCORD_ASKED_KEY, '1');
      } catch {
        /* ignore */
      }
      this.panels.open(this.discordInvite);
    };
    setTimeout(attempt, 4000);
  }

  // ---------- test servers: start a disaster ----------
  private testDisasters: HTMLElement | null = null;
  /** The server lets players start disasters (DISASTER_TRIGGER=1): a 🧪 button in the top bar opens a dialog. */
  enableTestDisasters(): void {
    if (this.testDisasters) return;
    const close = el('button', { class: 'btn ghost round close', title: 'Close', type: 'button' }, '×');
    const where = el(
      'select',
      { class: 'td-where' },
      el('option', { value: 'here' }, 'The city in the middle of the screen'),
      el('option', { value: 'random' }, 'A random city'),
    );
    const kinds = Array.from({ length: DISASTER_KINDS }, (_, kind) => {
      const d = DISASTERS[kind as Disaster];
      const b = el('button', { class: 'btn td-kind', type: 'button' }, el('span', { class: 'td-emoji', text: d.emoji }), el('span', { text: d.name }));
      b.onclick = () => {
        const msg = where.value === 'here' ? { t: 'testDisaster' as const, kind, ...this.renderer.centerChunk() } : { t: 'testDisaster' as const, kind };
        if (!this.net.send(msg)) this.toast('Not connected — try again in a moment.', 'error');
      };
      return b;
    });
    const panel = el(
      'div',
      { id: 'testDisasters', class: 'panel card hidden' },
      close,
      el('h2', { text: '🧪 Start a disaster' }),
      el('p', {
        class: 'muted',
        text: 'Test server only. It strikes right away, wherever you send it: the usual rules about where each disaster can happen and how often are skipped. A meltdown strikes one of the city’s nuclear plants.',
      }),
      el('label', { class: 'mp-field' }, el('span', { text: 'Where' }), where),
      el('div', { class: 'td-kinds' }, ...kinds),
    );
    close.onclick = () => this.panels.close(panel);
    this.panels.register(panel, { stacks: true }); // (at the bottom of the screen, used while watching the map)
    this.testDisasters = panel;
    this.root.append(panel);
    const btn = el('button', { class: 'btn', id: 'testDisastersBtn', title: 'Test server: start a disaster' }, '🧪 Disasters');
    btn.onclick = () => this.panels.toggle(panel);
    const spacer = this.root.querySelector('#topbar .spacer');
    spacer?.parentElement?.insertBefore(btn, spacer);
  }

  private buildLifeline(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.lifelinePanel);
    const take = el('button', { class: 'btn primary', type: 'button' }, `Take the ${fmtMoney(LIFELINE_AMOUNT)} lifeline`);
    take.onclick = () => {
      this.actions.lifeline();
      this.panels.close(this.lifelinePanel);
    };
    const later = el('button', { class: 'btn', type: 'button' }, 'Not now');
    later.onclick = () => this.panels.close(this.lifelinePanel);
    this.lifelinePanel = el(
      'div',
      { id: 'lifeline', class: 'panel card hidden' },
      close,
      el('h2', { text: '🛟 Lifeline' }),
      el('p', {
        text: `Your city has less than ${fmtMoney(LIFELINE_MAX_FUNDS)}. Take an emergency loan of ${fmtMoney(LIFELINE_AMOUNT)} to get it running again: enough for a power plant and repairs.`,
      }),
      el(
        'ul',
        { class: 'ms-benefits' },
        el('li', { text: 'No interest' }),
        el('li', { text: `Repaid automatically from ${Math.round(LIFELINE_REPAY_SHARE * 100)}% of each month's surplus` }),
        el('li', { text: 'Nothing is taken in months that run at a loss' }),
        el('li', {
          text: `New cities (under ${LIFELINE_EARLY_PEAK_POP.toLocaleString('en-US')} people) may take another while still repaying, up to ${fmtMoney(LIFELINE_MAX_DEBT)} owed`,
        }),
        el('li', { text: 'Bigger cities: one lifeline at a time' }),
      ),
      el('div', { class: 'row' }, take, later),
    );
    this.panels.register(this.lifelinePanel);
    this.root.append(this.lifelinePanel);
  }
  private buildMonument(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.monumentPanel);
    const go = el('button', { class: 'btn primary', type: 'button' }, 'Make it a monument and start over');
    go.onclick = () => {
      this.actions.monument();
      this.panels.close(this.monumentPanel);
    };
    const later = el('button', { class: 'btn', type: 'button' }, 'Keep playing');
    later.onclick = () => this.panels.close(this.monumentPanel);
    this.monumentCity = el('p');
    this.monumentPanel = el(
      'div',
      { id: 'monument', class: 'panel card hidden' },
      close,
      el('h2', { text: '🏛 Make your city a monument' }),
      this.monumentCity,
      el(
        'ul',
        { class: 'ms-benefits' },
        el('li', { text: 'The city stays on the map forever under your name, exactly as it is now' }),
        el('li', { text: 'It is frozen: no growth, no decline, no fires, no costs, and it is never released' }),
        el('li', { text: 'It leaves the leaderboard; its airports and seaports stay on the world routes' }),
        el('li', { text: `You start over with ${fmtMoney(STARTING_FUNDS)} and claim a new first plot anywhere; milestones start again from zero` }),
        el('li', { text: 'This cannot be undone' }),
      ),
      el('div', { class: 'row' }, go, later),
    );
    this.panels.register(this.monumentPanel);
    this.root.append(this.monumentPanel);
  }
  private buildMayor(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close', type: 'button' }, '×');
    close.onclick = () => this.panels.close(this.mayorPanel);
    this.mayorName = el('input', { type: 'text', maxlength: String(MAX_MAYOR_NAME), autocomplete: 'off', spellcheck: 'false' });
    this.mayorCity = el('input', { type: 'text', maxlength: String(MAX_CITY_NAME), autocomplete: 'off', spellcheck: 'false' });
    this.mayorCityRow = el('label', { class: 'mp-field' }, el('span', { text: 'City name' }), this.mayorCity);
    const save = el('button', { class: 'btn primary', type: 'submit' }, 'Save');
    const cancel = el('button', { class: 'btn', type: 'button' }, 'Close');
    cancel.onclick = () => this.panels.close(this.mayorPanel);
    const form = el(
      'form',
      { class: 'mp-form' },
      el('label', { class: 'mp-field' }, el('span', { text: 'Mayor name' }), this.mayorName),
      this.mayorCityRow,
      el('div', { class: 'row' }, save, cancel),
    );
    form.onsubmit = (e) => {
      e.preventDefault();
      this.saveMayor();
    };

    this.mayorStartText = el('p');
    this.mayorAbandonBtn = el('button', { class: 'btn danger', type: 'button' }, '🏳 Abandon my city…');
    this.mayorAbandonBtn.onclick = () => this.showAbandonConfirm(true);
    this.mayorRetireBtn = el('button', { class: 'btn hidden', type: 'button' }, '🏛 Make it a monument…');
    this.mayorRetireBtn.onclick = () => this.toggleMonument(); // (closes this one)
    this.mayorConfirmList = el('ul', { class: 'ms-benefits' });
    this.mayorConfirmBtn = el('button', { class: 'btn danger', type: 'button' }, 'Yes, abandon it');
    this.mayorConfirmBtn.onclick = () => {
      if (!this.actions.abandon()) {
        this.toast('Not connected — try again in a moment.', 'error');
        return;
      }
      this.abandonedAt = Date.now();
      this.panels.close(this.mayorPanel);
    };
    const keep = el('button', { class: 'btn', type: 'button' }, 'Keep my city');
    keep.onclick = () => this.showAbandonConfirm(false);
    this.mayorMonumentBtn = el('button', { class: 'btn hidden', type: 'button' }, '🏛 Retire it as a monument instead');
    this.mayorMonumentBtn.onclick = () => this.toggleMonument(); // (closes this one)
    this.mayorConfirm = el(
      'div',
      { class: 'mp-confirm hidden' },
      this.mayorConfirmList,
      el('div', { class: 'row' }, this.mayorConfirmBtn, keep, this.mayorMonumentBtn),
    );
    this.mayorStart = el(
      'div',
      { class: 'mp-start' },
      el('h3', { text: 'Start over' }),
      this.mayorStartText,
      el('div', { class: 'row' }, this.mayorAbandonBtn, this.mayorRetireBtn),
      this.mayorConfirm,
    );

    this.mayorPanel = el('div', { id: 'mayorPanel', class: 'panel card hidden' }, close, el('h2', { text: '🎩 Mayor' }), form, this.mayorStart);
    this.panels.register(this.mayorPanel);
    this.root.append(this.mayorPanel);
  }

  /** Open (or close) the mayor dialog, focused on the mayor name, the city name, or the abandon confirmation. */
  private toggleMayor(focus: 'mayor' | 'city' | 'abandon'): void {
    if (this.panels.isOpen(this.mayorPanel) && focus !== 'abandon') {
      this.panels.close(this.mayorPanel);
      return;
    }
    this.mayorName.value = this.state.me?.name ?? this.net.identity.name ?? '';
    this.mayorCity.value = this.state.cityName;
    this.mayorCityRow.classList.toggle('hidden', !this.state.cityName);
    this.showAbandonConfirm(focus === 'abandon');
    const field = focus === 'city' && this.state.cityName ? this.mayorCity : this.mayorName;
    this.panels.open(this.mayorPanel, focus === 'abandon' ? this.mayorConfirmBtn : field);
    if (focus !== 'abandon') field.select();
  }

  private saveMayor(): void {
    const name = this.mayorName.value.trim(),
      city = this.mayorCity.value.trim();
    const curName = this.state.me?.name ?? this.net.identity.name ?? '',
      curCity = this.state.cityName;
    if (!name) {
      this.toast('Your mayor needs a name', 'error');
      this.mayorName.focus();
      return;
    }
    let ok = true;
    if (name !== curName) ok = this.actions.rename(name) && ok;
    if (curCity && city && city !== curCity) ok = this.actions.renameCity(city) && ok;
    if (!ok) {
      this.toast('Not connected — try again in a moment.', 'error');
      return;
    }
    this.refreshName();
    this.panels.close(this.mayorPanel);
  }

  private showAbandonConfirm(on: boolean): void {
    this.mayorConfirm.classList.toggle('hidden', !on);
    this.mayorAbandonBtn.classList.toggle('hidden', on);
    this.refreshMayorStart();
  }

  /** My city is big enough to retire as a monument (the server checks again). */
  private canRetire(): boolean {
    return (this.state.stats?.population ?? 0) >= MONUMENT_MIN_POP && this.state.ownedChunkCount() > 0;
  }

  /** The "Start over" part of the mayor dialog: only with a city, and worded for a broke city or a healthy one. */
  private refreshMayorStart(): void {
    const owned = this.state.ownedChunkCount(),
      s = this.state.stats,
      city = this.state.cityName || 'your city';
    this.mayorStart.classList.toggle('hidden', owned === 0);
    if (owned === 0) return;
    const funds = s?.funds ?? 0,
      debt = s?.debt ?? 0;
    this.mayorStartText.textContent =
      funds < ABANDON_MAX_FUNDS && debt > 0
        ? `${city} has run out of money and still owes ${fmtMoney(debt)} on its lifeline. If it can't recover, you can leave it behind and found a new city.`
        : `Stuck, or want to build somewhere else? You can leave ${city} behind and found a new city anywhere in the world.`;
    this.mayorConfirmBtn.textContent = `Yes, abandon ${this.state.cityName || 'my city'}`;
    const canRetire = this.canRetire();
    if (canRetire && !(funds < ABANDON_MAX_FUNDS && debt > 0))
      this.mayorStartText.textContent += ` Or, now that it has passed ${MONUMENT_MIN_POP.toLocaleString('en-US')} people, keep it on the map for good as a monument.`;
    this.mayorMonumentBtn.classList.toggle('hidden', !canRetire);
    this.mayorRetireBtn.classList.toggle('hidden', !canRetire || !this.mayorConfirm.classList.contains('hidden'));
    const plots = owned === 1 ? 'Your plot is released: anyone can claim it' : `All ${owned} of your plots are released: anyone can claim them`;
    this.mayorConfirmList.replaceChildren(
      el('li', { text: `${plots}, with everything you built still standing` }),
      el('li', {
        text: `You start over with ${fmtMoney(STARTING_FUNDS)}${funds > STARTING_FUNDS ? ` (you have ${fmtMoney(funds)} now)` : ''} and claim a new first plot for free${debt > 0 ? '; your lifeline debt is written off' : ''}`,
      }),
      el('li', { text: `You can't claim your old plots back for ${ABANDON_RECLAIM_DAYS} days` }),
      el('li', { text: 'Milestones start again from zero' }),
      el('li', { text: 'This cannot be undone' }),
    );
  }

  private toggleMonument(): void {
    if (this.panels.isOpen(this.monumentPanel)) {
      this.panels.close(this.monumentPanel);
      return;
    }
    const s = this.state.stats,
      city = this.state.cityName || 'Your city';
    this.monumentCity.textContent = `${city} has ${(s?.population ?? 0).toLocaleString('en-US')} people. You can retire it as a monument: a lasting record of what you built, while you start a new city somewhere else.`;
    this.panels.open(this.monumentPanel);
  }

  private toggleLifeline(): void {
    this.panels.toggle(this.lifelinePanel);
  }

  // ---------- map overlays ----------
  private overlayBar!: HTMLElement;
  private overlayLegend!: HTMLElement;
  private overlayToggle!: HTMLButtonElement;
  private overlayBody!: HTMLElement;
  private weatherBtn!: HTMLButtonElement;
  private globeBtn!: HTMLButtonElement;
  /** switch between the globe and the flat map (set by main.ts); returns whether the globe is now showing */
  onGlobeToggle: (() => boolean) | null = null;
  /** follow a flight in the space view, as a double-click on it there does (set by main.ts where there is one) */
  flightFollower: { follow(id: string): void; locked(): boolean } | null = null;
  private overlayTileMode: boolean | null = null;
  private buildOverlayBar(): void {
    const btns = OVERLAY_MODES.filter((m) => m !== 'wind' || ON_EARTH).map((m) => {
      const info = OVERLAY_INFO[m];
      const b = el(
        'button',
        { class: 'btn ov-btn', type: 'button', 'data-mode': m, title: `Map view: ${info.name}`, 'aria-pressed': String(m === 'none') },
        `${info.icon} ${m === 'none' ? 'Normal' : info.name}`,
      );
      b.onclick = () => {
        this.autoOverlay = null;
        this.setOverlay(m);
      };
      if (m === 'routes' && !this.routesView) b.classList.add('hidden');
      return b;
    });
    this.overlayLegend = el('div', { class: 'ov-legend hidden' });
    this.overlayBody = el(
      'div',
      { class: 'ov-body hidden', id: 'ovBody' },
      el('div', { class: 'ov-buttons', role: 'group', 'aria-label': 'Map view' }, ...btns),
      this.overlayLegend,
    );
    // Collapsed by default to a single small button; remembers the viewer's choice.
    this.overlayToggle = el(
      'button',
      {
        class: 'btn ov-toggle',
        type: 'button',
        'aria-expanded': 'false',
        'aria-controls': 'ovBody',
        title: 'Map views: power, fire hazard, crime, facilities, traffic, pollution, land value, density (V)',
      },
      '🗺 Map view',
    );
    this.overlayToggle.onclick = () => this.setOverlayOpen(this.overlayBody.classList.contains('hidden'));
    // zoomed out the map views don't apply: the corner holds the weather switch instead
    this.weatherBtn = el(
      'button',
      {
        class: 'btn ov-toggle hidden',
        type: 'button',
        title:
          "Clouds on the world map: this hour's real weather (NOAA forecast). Zoomed in, rain and snow always show. On the globe, clouds need a weather satellite of your own.",
      },
      '🌦 Weather',
    );
    this.weatherBtn.onclick = () => {
      this.renderer.weather.setEnabled(!this.renderer.weather.enabled);
      this.refreshWeatherBtn();
    };
    this.globeBtn = el('button', { class: 'btn ov-toggle globe-btn hidden', type: 'button', title: 'See the world as a globe' }, '🌐 Globe');
    this.globeBtn.onclick = () => this.setGlobeShown(this.onGlobeToggle?.() ?? false);
    this.overlayBar = el(
      'div',
      { id: 'overlays', class: 'panel' },
      el('div', { class: 'ov-row' }, this.globeBtn, this.weatherBtn),
      this.overlayToggle,
      this.overlayBody,
    );
    this.root.append(this.overlayBar);
    let open = false;
    try {
      open = localStorage.getItem('globalcity.mapViewOpen') === '1';
    } catch {
      /* ignore */
    }
    this.setOverlayOpen(open);
    this.refreshWeatherBtn();
    this.refreshOverlayMode();
    this.renderer.on('camera', () => this.refreshOverlayMode());
  }
  /** The next map view (V). */
  private cycleOverlay(): void {
    const modes = OVERLAY_MODES.filter((m) => (m !== 'routes' || this.routesView) && (m !== 'wind' || ON_EARTH));
    const i = modes.indexOf(this.renderer.overlay.mode);
    this.autoOverlay = null;
    this.setOverlay(modes[(i + 1) % modes.length]);
  }
  /** Zoomed in: the map view menu; zoomed out: the weather switch. */
  private refreshOverlayMode(): void {
    const tile = this.renderer.isTileMode();
    if (tile === this.overlayTileMode) return;
    this.overlayTileMode = tile;
    // on the globe they follow what it looks at: Globe for a world with a flat map, Weather for the Earth (and its
    // clouds there need my weather satellite); following a craft, neither
    const focus = this.globeOpen ? this.globeFocus : PAGE_WORLD;
    this.weatherBtn.classList.toggle('hidden', tile || (this.globeOpen && (focus !== 'earth' || !this.hasWeatherSat())));
    this.globeBtn.classList.toggle('hidden', tile || !this.onGlobeToggle || !this.globeUnlocked || this.flatLocked || !isWorldId(focus));
    this.overlayToggle.classList.toggle('hidden', !tile);
    this.overlayBody.classList.toggle('hidden', !tile || this.overlayToggle.getAttribute('aria-expanded') !== 'true');
    this.overlayBar.classList.toggle('open', tile && this.overlayToggle.getAttribute('aria-expanded') === 'true');
  }
  /** The globe view is there before your first city, and after that comes with an observatory: a city that has one
   *  standing sees the 🌐 Globe button. */
  get globeUnlocked(): boolean {
    // (another world's page: always, a Moon base's plot is no city with or without an observatory)
    return !ON_EARTH || this.state.ownedChunkCount() === 0 || (this.state.stats?.built?.observatory ?? 0) > 0;
  }
  private globeWasUnlocked = false;
  /** The globe button comes and goes with the first city and the observatory. */
  private refreshGlobeUnlocked(): void {
    if (this.globeUnlocked === this.globeWasUnlocked) return;
    this.globeWasUnlocked = this.globeUnlocked;
    this.overlayTileMode = null;
    this.refreshOverlayMode();
  }
  /** The globe opened or closed (from its button, or by zooming into the flat map). */
  /** On the Moon before my lander gets there: the globe only, no Globe button to leave it by. */
  private flatLocked = false;
  setFlatLocked(locked: boolean): void {
    if (locked === this.flatLocked) return;
    this.flatLocked = locked;
    this.overlayTileMode = null;
    this.refreshOverlayMode();
  }
  /** What the globe looks at: a body, or null while it follows a craft. */
  private globeFocus: BodyId | null = PAGE_WORLD;
  setGlobeFocus(body: BodyId | null): void {
    if (body === this.globeFocus) return;
    this.globeFocus = body;
    this.overlayTileMode = null;
    this.refreshOverlayMode();
  }
  /** The globe is open (setGlobeShown). */
  private globeOpen = false;
  /** My weather satellite is at work: the globe's clouds need one (main.ts setGlobeClouds), so without it the Weather
   *  switch does nothing there and isn't shown. */
  private hasWeatherSat(): boolean {
    const me = this.state.me?.id,
      now = Date.now() + this.state.serverOffset;
    return this.state.flights.some((f) => f.ownerId === me && f.kind === 'weather' && flightStage(f, now) === 'there');
  }
  /** The Weather switch on the globe comes and goes with my weather satellite (it reaches orbit by the clock). */
  private refreshWeatherShown(): void {
    if (!this.globeOpen) return;
    const want = !this.hasWeatherSat();
    if (this.weatherBtn.classList.contains('hidden') === want) return;
    this.overlayTileMode = null;
    this.refreshOverlayMode();
  }
  setGlobeShown(on: boolean): void {
    this.globeOpen = on;
    this.root.classList.toggle('in-space', on); // (no tools, demand or minimap out there: style.css)
    // a toggle, like Weather beside it: lit while the globe is open, pressed again for the flat map
    this.globeBtn.classList.toggle('active', on);
    this.globeBtn.setAttribute('aria-pressed', String(on));
    this.globeBtn.title = on ? 'Back to the flat map' : 'See the world as a globe';
    this.overlayTileMode = null;
    this.refreshOverlayMode();
  }
  private refreshWeatherBtn(): void {
    const on = this.renderer.weather.enabled;
    this.weatherBtn.classList.toggle('active', on);
    this.weatherBtn.setAttribute('aria-pressed', String(on));
  }
  /** The server's route check is on: offer the Routes map view (hidden otherwise). */
  private routesView = false;
  enableRoutesView(on: boolean): void {
    this.routesView = on;
    this.overlayBar.querySelector<HTMLElement>('.ov-btn[data-mode="routes"]')?.classList.toggle('hidden', !on);
    if (!on && this.renderer.overlay.mode === 'routes') this.setOverlay('none');
  }

  private setOverlayOpen(open: boolean): void {
    this.overlayBody.classList.toggle('hidden', !open);
    this.overlayToggle.setAttribute('aria-expanded', String(open));
    this.overlayBar.classList.toggle('open', open);
    try {
      localStorage.setItem('globalcity.mapViewOpen', open ? '1' : '0');
    } catch {
      /* ignore */
    }
    this.refreshOverlayToggle();
  }
  private refreshOverlayToggle(): void {
    const m = this.renderer.overlay.mode,
      info = OVERLAY_INFO[m];
    const open = !this.overlayBody.classList.contains('hidden');
    this.overlayToggle.textContent = `${m === 'none' ? '🗺 Map view' : `${info.icon} ${info.name}`} ${open ? '▴' : '▾'}`;
    this.overlayToggle.classList.toggle('active', m !== 'none');
  }
  /** Turn the map view off; false when it was already off. */
  clearOverlay(): boolean {
    if (this.renderer.overlay.mode === 'none') return false;
    this.autoOverlay = null;
    this.setOverlay('none');
    return true;
  }

  setOverlay(m: OverlayMode): void {
    this.renderer.overlay.setMode(m);
    for (const b of this.overlayBar.querySelectorAll<HTMLButtonElement>('.ov-btn')) {
      const on = b.dataset.mode === m;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const info = OVERLAY_INFO[m];
    this.overlayLegend.replaceChildren(
      ...info.legend.map((l) => el('span', { class: 'ov-key' }, el('i', { style: `background:${l.color}` }), l.label)),
      ...(info.note ? [el('p', { class: 'ov-note', text: info.note })] : []),
    );
    this.overlayLegend.classList.toggle('hidden', m === 'none');
    this.refreshOverlayToggle();
    if (m !== 'none' && !this.renderer.isTileMode()) this.toast('Zoom in to see the map view', 'info');
    this.renderer.invalidate();
  }

  // ---------- Moon bases (moonui.ts) ----------
  /** the spaceport's Launch panel (the Earth's page) */
  private launchPanel: LaunchPanel | null = null;
  /** a Moon module's dialog (the Moon's page) */
  private modulePanel: ModulePanel | null = null;
  /** the Moon's page: its toolbar, my base's panel and the Moon stats (the dock's My base, Base and Moon stats) */
  private moon: { bar: MoonToolbar; base: BasePanel; stats: MoonStats } | null = null;
  private buildMoon(): void {
    // the Spaceport's missions: from every world's page (the dock's Missions)
    this.launchPanel = new LaunchPanel(this.state, this.actions, this.panels, {
      canFollow: () => !!this.flightFollower,
      locked: () => this.flightFollower?.locked() ?? false,
      follow: (id) => this.flightFollower?.follow(id),
      toSea: (x, y) => this.goToEarthTile(x, y, 2),
    });
    this.root.append(this.launchPanel.root);
    if (ON_MOON) {
      const bar = new MoonToolbar(this.state, this.actions, this.renderer, this.icons);
      const mods = (this.modulePanel = new ModulePanel(this.state, this.actions, this.panels, (msg, kind) => this.toast(msg, kind)));
      const base = new BasePanel(this.state, this.actions, this.panels, (m) => {
        this.actions.flyToTile(m.x + 1, m.y + 1, Math.max(this.renderer.cam.zoom, 2));
        mods.open(placedKind(m), m.x, m.y);
      });
      // (the Moon stats' Visit: to a base's middle, mine to its modules')
      const stats = new MoonStats(
        this.state,
        this.panels,
        () => this.net.send({ t: 'moonBases' }),
        (b) => {
          const at = (b.ownerId === this.state.me?.id && baseCentre(this.state.myMoonBase ?? null)) || basePlotCentre(b);
          this.actions.flyToTile(at.x, at.y, Math.max(this.renderer.cam.zoom, 2));
        },
      );
      this.moon = { bar, base, stats };
      bar.openBase = () => base.toggle();
      this.moonBaseToggle = () => base.toggle();
      const hud = new MoonHud(this.state, () => base.toggle());
      this.dateStat.after(...hud.stats);
      this.root.append(bar.root, base.root, mods.root, hud.box, stats.root);
      this.backBtn.after(bar.landBtn);
      bar.refresh();
      // (the dock's My base and Base once the base stands; Base's mark as it fares)
      this.state.on('moon', () => this.refreshDock());
    }
  }

  // ---------- budget ----------
  private buildBudget(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.budgetPanel);
    this.budgetTable = el('table', { class: 'budget-table' });
    this.budgetPanel = el('div', { id: 'budgetPanel', class: 'panel card hidden' }, close, el('h2', { text: '💰 Budget' }), this.budgetTable);
    this.panels.register(this.budgetPanel);
    this.root.append(this.budgetPanel);
  }
  toggleBudget(): void {
    if (this.panels.toggle(this.budgetPanel)) this.refreshBudget();
  }
  private refreshBudget(): void {
    if (!this.budgetPanel || this.budgetPanel.classList.contains('hidden')) return;
    const s = this.state.stats;
    const b = s?.budget;
    if (!b) {
      this.budgetTable.replaceChildren();
      return;
    }
    // columns: the last completed years, then the year so far (3 on a desktop, 2 on a phone)
    const past = window.matchMedia('(max-width: 760px)').matches ? 1 : 2;
    const cols: { y: BudgetYear; head: string }[] = [
      ...b.years.slice(-past).map((y) => ({ y, head: String(y.year) })),
      // the clock's year (a city without land never gets its book stamped); another world's page has that world's
      // clock: the book's year there (its city has land, or there's no dock to open this by)
      { y: b.current, head: `${ON_EARTH ? this.state.time.year : b.current.year} so far` },
    ];
    const money = (n: number, sign: 1 | -1 = 1): HTMLElement => {
      const v = n * sign;
      return el('td', { class: `num ${v < 0 ? 'bad' : v > 0 ? 'good' : 'muted'}`, text: n === 0 ? '—' : `${v < 0 ? '−' : '+'}${fmtMoney(Math.abs(v))}` });
    };
    const row = (cls: string, label: string, get: (y: BudgetYear) => number, sign: 1 | -1 = 1): HTMLElement =>
      el('tr', { class: cls }, el('td', { text: label }), ...cols.map((c) => money(get(c.y), sign)));
    const any = (get: (y: BudgetYear) => number): boolean => cols.some((c) => get(c.y) !== 0);
    const rows = [
      el('tr', { class: 'head' }, el('th', { text: '' }), ...cols.map((c) => el('th', { text: c.head }))),
      row('income', 'Taxes', (y) => y.taxes),
      row('sub', 'Upkeep', (y) => budgetTotals(y).upkeep, -1),
      row('detail', 'Roads', (y) => y.roads, -1),
      row('detail', 'Rail', (y) => y.rail, -1),
      row('detail', 'Power plants', (y) => y.power, -1),
      row('detail', 'Services', (y) => y.services, -1),
    ];
    if (any((y) => y.research ?? 0)) rows.push(row('sub', 'Research', (y) => y.research ?? 0, -1));
    if (any((y) => budgetTotals(y).trade)) rows.push(row('income', 'Power trade', (y) => budgetTotals(y).trade));
    if (any((y) => y.repaid) || (s?.debt ?? 0) > 0) rows.push(row('sub', 'Lifeline repayment', (y) => y.repaid, -1));
    // below the operating result: one-off money (building, land, loans, gifts), each row only when it happened
    const extras: [string, (y: BudgetYear) => number, 1 | -1][] = [
      ['Construction', (y) => y.construction, -1],
      ['New plots', (y) => y.plots, -1],
      ['Lifeline taken', (y) => y.lifeline, 1],
      ['Gifts', (y) => y.gifts, 1],
    ];
    const shown = extras.filter(([, get]) => any(get));
    rows.push(row(shown.length ? 'subtotal' : 'total', shown.length ? 'Operating result' : 'Net', (y) => budgetTotals(y).operating));
    for (const [label, get, sign] of shown) rows.push(row(sign < 0 ? 'sub' : 'income', label, get, sign));
    if (shown.length) rows.push(row('total', 'Net', (y) => budgetTotals(y).net));
    this.budgetTable.replaceChildren(...rows);
    this.budgetTable.title =
      'Services: fire and police stations, schools, the university, city hall and Grand Central. Construction: building and bulldozing. Net: how your funds changed.';
  }

  // ---------- milestones ----------
  private buildResearch(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.research);
    this.researchBody = el('div', { class: 'ms-rows' });
    this.researchNotify = el('div', { class: 'rs-notify hidden' });
    this.research = el(
      'div',
      { id: 'research', class: 'panel card hidden' },
      close,
      el('h2', { text: '🔬 Research' }),
      el('p', {
        class: 'muted',
        text: 'Every city with a university contributes to global research.',
      }),
      this.researchNotify,
      this.researchBody,
    );
    this.panels.register(this.research, { onClose: () => (this.researchUni = null) });
    this.root.append(this.research);
  }
  // ---------- city history (hidden: Alt+P) ----------
  // A city's population over time, any city: pick one from the list, or click a city with the Query tool while
  // the dialog is open. Not in any menu.
  private historyPanel!: HTMLElement;
  private historyBody!: HTMLElement;
  private historyPick!: HTMLInputElement;
  private historyList!: HTMLDataListElement;
  /** list label -> mayor id, from the last city list */
  private historyIds = new Map<string, string>();
  private buildCityHistory(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.historyPanel);
    this.historyList = el('datalist', { id: 'historyCities' });
    this.historyPick = el('input', {
      type: 'search',
      class: 'ch-pick',
      list: 'historyCities',
      placeholder: 'Find a city…',
      'aria-label': 'City',
    }) as HTMLInputElement;
    this.historyPick.onchange = () => {
      const id = this.historyIds.get(this.historyPick.value);
      if (id) this.askCityHistory(id);
    };
    this.historyBody = el('div', { class: 'ch-body' });
    this.historyPanel = el(
      'div',
      { id: 'historyPanel', class: 'panel card hidden' },
      close,
      el('h2', { text: '📈 City history' }),
      this.historyPick,
      this.historyList,
      this.historyBody,
      el('p', { class: 'muted ch-hint', text: 'Or click a city with the Query tool. One point a game month.' }),
    );
    this.panels.register(this.historyPanel);
    this.root.append(this.historyPanel);
  }
  toggleCityHistory(): void {
    if (this.panels.isOpen(this.historyPanel)) {
      this.panels.close(this.historyPanel);
      return;
    }
    this.historyBody.replaceChildren(el('p', { class: 'muted', text: 'Loading…' }));
    this.panels.open(this.historyPanel, this.historyPick);
    this.historyCity = '';
    this.net.send({ t: 'cityHistory', list: true, ...rangeField(this.historyRange) });
  }
  /** the City history dialog's city (mayor id; '' until the first answer: mine) and its graphs' range (GRAPH_RANGES) */
  private historyCity = '';
  private historyRange = GRAPH_RANGE;
  private askCityHistory(id: string): void {
    this.historyCity = id;
    this.net.send({ t: 'cityHistory', id, ...rangeField(this.historyRange) });
  }
  /** A 'cityHistory' answer: the city's graph (and the list of cities, when sent). */
  showCityHistory(msg: Extract<ServerMsg, { t: 'cityHistory' }>): void {
    const range = msg.range ?? 0;
    // my own city's power, for the energy panel
    if (msg.city?.power && msg.city.id === this.state.me?.id && range === this.energyRange) this.showEnergyHistory(msg.city.power);
    if (this.historyPanel.classList.contains('hidden') || range !== this.historyRange) return; // (asked for by the energy panel)
    if (!msg.cities && msg.city && this.historyCity && msg.city.id !== this.historyCity) return; // (the energy panel's: my city)
    if (msg.city) this.historyCity = msg.city.id;
    if (msg.cities) {
      this.historyIds.clear();
      const opts = msg.cities.map((c) => {
        const label = `${c.cityName || '(unnamed)'} — ${c.mayor} (${fmtCompact(c.population)})`;
        this.historyIds.set(label, c.id);
        return el('option', { value: label });
      });
      this.historyList.replaceChildren(...opts);
    }
    const c = msg.city;
    if (!c) {
      this.historyBody.replaceChildren(el('p', { class: 'muted', text: 'No city yet: pick one from the list.' }));
      return;
    }
    const last = c.history[c.history.length - 1];
    const name = c.cityName || '(unnamed)';
    const head = el(
      'div',
      { class: 'ch-head' },
      el('strong', { text: name }),
      el('span', { class: 'muted', text: ` — ${c.mayor} · ${(last?.[1] ?? 0).toLocaleString('en-US')} people · $${(last?.[2] ?? 0).toLocaleString('en-US')}` }),
    );
    const pop = c.history.map(([t, p]): [number, number] => [t, p]);
    // funds: the completed years in the city's books, then a point a month since history.db began
    const start = c.history[0]?.[0] ?? Infinity;
    const years = c.years.filter(([t]) => t < start);
    const funds = [...years.map(([t, f]): [number, number] => [t, f]), ...c.history.map(([t, , f]): [number, number] => [t, f])];
    const income = new Map<number, { amount: number; per: 'year' | 'month' }>([
      ...years.map(([t, , n]) => [t, { amount: n, per: 'year' as const }] as const),
      ...c.history.map(([t, , , i]) => [t, { amount: i, per: 'month' as const }] as const),
    ]);
    // (one range for both tabs; each tab has its own buttons, by its graphs)
    const rangeButtons = (): HTMLElement =>
      this.rangePicker(this.historyRange, (r) => {
        this.historyRange = r;
        this.askCityHistory(c.id);
      });
    const views: Record<HistoryTab, HTMLElement> = {
      history: el(
        'div',
        { class: 'ch-view', role: 'tabpanel' },
        rangeButtons(),
        el('h3', { text: 'Population' }),
        cityPopulationChart(pop, name, fmtCompact),
        el('h3', { text: 'Funds' }),
        cityFundsChart(funds, income, name),
        ...(c.rates?.length ? [el('h3', { text: 'Crime, traffic, schools and parks' }), ratesChart(c.rates, name)] : []),
        ...(c.co2?.length ? [el('h3', { text: 'CO₂ a year' }), co2Chart(c.co2, `${name}'s CO₂ a year`)] : []),
      ),
      energy: el('div', { class: 'ch-view', role: 'tabpanel' }, ...this.cityEnergyView(c, rangeButtons)),
    };
    const tabs = el('div', { class: 'world-tabs ch-tabs', role: 'tablist' });
    const btns = new Map<HistoryTab, HTMLElement>();
    const select = (tab: HistoryTab): void => {
      this.historyTab = tab;
      for (const [t, b] of btns) {
        b.classList.toggle('selected', t === tab);
        b.setAttribute('aria-selected', String(t === tab));
      }
      for (const t of HISTORY_TABS) views[t].classList.toggle('hidden', t !== tab);
    };
    for (const t of HISTORY_TABS) {
      const b = el('button', { class: 'btn world-tab', type: 'button', role: 'tab' }, t === 'history' ? '📈 History' : '⚡ Energy');
      b.onclick = () => select(t);
      btns.set(t, b);
      tabs.append(b);
    }
    select(this.historyTab);
    this.historyBody.replaceChildren(head, tabs, views.history, views.energy);
  }
  /** the City history dialog's tab (kept as cities are picked) */
  private historyTab: HistoryTab = 'history';
  /** The City history dialog's Energy tab: the Energy panel's content for that city, power now and over time. */
  private cityEnergyView(c: NonNullable<Extract<ServerMsg, { t: 'cityHistory' }>['city']>, range: () => HTMLElement): HTMLElement[] {
    const chart = c.power?.length ? [el('div', { class: 'en-chart' }, el('h3', { text: 'Over time' }), range(), powerChart(c.power, fmtPower))] : [];
    if (!c.energy) return [el('p', { class: 'muted', text: 'No energy figures from this server.' }), ...chart];
    const { meter, table, facts } = energyDetails(c.energy);
    return [meter, ...(table ? [table] : []), ...chart, facts];
  }

  // ---------- energy (the power line in the city panel, or Shift+E) ----------
  private energyPanel!: HTMLElement;
  /** (kept as the content is redrawn: the dialog is labelled by it) */
  private readonly energyTitle = el('h2', { text: '⚡ Energy' });
  private buildEnergy(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.energyPanel);
    this.energyPanel = el('div', { id: 'energyPanel', class: 'panel card hidden' }, close, this.energyTitle);
    this.panels.register(this.energyPanel);
    this.root.append(this.energyPanel);
    this.powerText.classList.add('clickable');
    this.powerText.setAttribute('role', 'button');
    this.powerText.tabIndex = 0;
    this.powerText.onclick = () => this.toggleEnergy();
    this.powerText.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.toggleEnergy();
      }
    };
  }
  toggleEnergy(): void {
    if (this.panels.isOpen(this.energyPanel)) {
      this.panels.close(this.energyPanel);
      return;
    }
    if (this.state.ownedChunkCount() === 0) return;
    this.energyAsked = ''; // fresh history each time it opens
    this.panels.open(this.energyPanel);
    this.refreshEnergy();
  }
  /** The panel's content, from the city's stats (refreshed with them while open). */
  private refreshEnergy(): void {
    if (!this.energyPanel || this.energyPanel.classList.contains('hidden')) return;
    const s = this.state.stats;
    const last = s?.budget?.years?.at(-1);
    const { meter, table, facts } = energyDetails({
      powerSupply: s?.powerSupply ?? 0,
      powerDemand: s?.powerDemand ?? 0,
      powerImported: s?.powerImported ?? 0,
      powerExported: s?.powerExported ?? 0,
      powerTradeNet: s?.powerTradeNet ?? 0,
      powerSources: s?.powerSources,
      he3: s?.he3,
      coalCo2: s?.co2Sources?.coal,
      lastYear: last,
    });
    // power over time (history.db): asked for on opening and again each game month
    const month = `${this.state.time.year}-${this.state.time.month}`;
    if (month !== this.energyAsked) {
      this.energyAsked = month;
      this.net.send({ t: 'cityHistory', ...rangeField(this.energyRange) });
    }
    this.energyChart ??= el('div', { class: 'en-chart' });
    const close = this.energyPanel.querySelector('.close')!;
    this.energyPanel.replaceChildren(close, this.energyTitle, meter, ...(table ? [table] : []), this.energyChart, facts);
  }
  /** the game month the energy panel last asked for its history, and the chart drawn from it */
  private energyAsked = '';
  private energyChart: HTMLElement | null = null;
  private showEnergyHistory(power: PowerMonth[]): void {
    this.energyChart ??= el('div', { class: 'en-chart' });
    this.energyChart.replaceChildren(
      el('h3', { text: 'Over time' }),
      this.rangePicker(this.energyRange, (r) => {
        this.energyRange = r;
        this.energyAsked = '';
        this.refreshEnergy();
      }),
      powerChart(power, fmtPower),
    );
  }
  /** the energy graph's range (GRAPH_RANGES) */
  private energyRange = GRAPH_RANGE;

  /** Buttons to pick a graph's range (GRAPH_RANGES; `withYear` false: from 10 years, for graphs with a point a year). */
  private rangePicker(selected: number, pick: (years: number) => void, withYear = true): HTMLElement {
    const box = el('div', { class: 'graph-range', role: 'group', 'aria-label': 'Time range' });
    for (const r of GRAPH_RANGES) {
      if (!withYear && r.years === 1) continue;
      const b = el('button', { class: 'btn ghost', type: 'button', 'aria-pressed': String(r.years === selected) }, r.label);
      b.onclick = () => {
        if (r.years === selected) return;
        for (const o of box.querySelectorAll('button')) o.setAttribute('aria-pressed', String(o === b));
        pick(r.years);
      };
      box.append(b);
    }
    return box;
  }

  // ---------- emissions (Shift+C; not linked anywhere yet: CO2 has no effect in the game so far) ----------
  private emissionsPanel!: HTMLElement;
  private emissionsBody!: HTMLElement;
  /** the Emissions graph's range (GRAPH_RANGES) */
  private emissionsRange = GRAPH_RANGE;
  private buildEmissions(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.emissionsPanel);
    this.emissionsBody = el('div');
    this.emissionsPanel = el('div', { id: 'emissionsPanel', class: 'panel card hidden' }, close, el('h2', { text: '🏭 Emissions' }), this.emissionsBody);
    this.panels.register(this.emissionsPanel);
    this.root.append(this.emissionsPanel);
  }
  toggleEmissions(): void {
    if (this.panels.isOpen(this.emissionsPanel)) {
      this.panels.close(this.emissionsPanel);
      return;
    }
    this.emissionsBody.replaceChildren(el('p', { class: 'muted', text: 'Loading…' }));
    this.panels.open(this.emissionsPanel);
    this.net.send({ t: 'emissions', ...rangeField(this.emissionsRange) });
  }
  /** An 'emissions' answer: the world's CO2 over time, the biggest emitters lately, and my city's now. */
  showEmissions(msg: Extract<ServerMsg, { t: 'emissions' }>): void {
    if (this.emissionsPanel.classList.contains('hidden')) return;
    const me = this.state.me?.id;
    const share = (mt: number): string => (msg.total > 0 ? `${Math.round((mt / msg.total) * 100)}%` : '–');
    const rows = msg.top.map((c, i) =>
      el(
        'tr',
        { class: c.id === me ? 'me' : '' },
        el('td', { class: 'num', text: String(i + 1) }),
        el('td', {}, el('strong', { text: c.cityName || '(unnamed)' }), el('span', { class: 'muted', text: ` ${c.mayor}` })),
        el('td', { class: 'num', text: fmtMt(c.mt) }),
        el('td', { class: 'num', text: share(c.mt) }),
      ),
    );
    if (msg.mine && msg.mine.rank > msg.top.length) {
      const name = this.state.me?.cityName || 'My city';
      rows.push(
        el(
          'tr',
          { class: 'me' },
          el('td', { class: 'num', text: String(msg.mine.rank) }),
          el('td', {}, el('strong', { text: name })),
          el('td', { class: 'num', text: fmtMt(msg.mine.mt) }),
          el('td', { class: 'num', text: share(msg.mine.mt) }),
        ),
      );
    }
    const top = rows.length
      ? el('table', { class: 'budget-table em-table' }, el('tr', {}, ...['#', 'City', 'CO₂', 'Share'].map((h) => el('th', { text: h }))), ...rows)
      : el('p', { class: 'muted', text: 'Nobody has emitted anything yet.' });
    const now = this.state.stats?.co2Sources;
    const mine = now
      ? el(
          'dl',
          { class: 'en-facts' },
          el('dt', { text: 'Total' }),
          el('dd', { text: `${fmtMt(now.coal + now.industry + now.traffic)} a year` }),
          ...(['coal', 'industry', 'traffic'] as Co2Source[]).flatMap((k) => [el('dt', { text: CO2_NAMES[k] }), el('dd', { text: fmtMt(now[k]) })]),
        )
      : null;
    this.emissionsBody.replaceChildren(
      el('h3', { text: 'World CO₂ a year' }),
      this.rangePicker(this.emissionsRange, (r) => {
        this.emissionsRange = r;
        this.net.send({ t: 'emissions', ...rangeField(r) });
      }),
      co2Chart(msg.world, 'World CO₂ a year'),
      el('h3', { text: `Most emitted, last ${EMISSIONS_TOP_YEARS} years` }),
      top,
      ...(mine ? [el('h3', { text: 'My city now' }), mine] : []),
    );
  }

  // ---------- how time works (the date in the top bar) ----------
  /** (kept as the content is redrawn: the dialog is labelled by it) */
  private readonly timeTitle = el('h2', { text: '📅 Time in GlobalCity' });
  private buildTime(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.timePanel);
    this.timePanel = el('div', { id: 'timePanel', class: 'panel card hidden' }, close, this.timeTitle);
    this.panels.register(this.timePanel);
    this.root.append(this.timePanel);
    const open = () => this.toggleTime();
    this.dateStat.onclick = open;
    this.dateStat.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    };
  }
  toggleTime(): void {
    if (this.panels.isOpen(this.timePanel)) {
      this.panels.close(this.timePanel);
      return;
    }
    this.fillTime();
    this.panels.open(this.timePanel);
  }
  /** The panel's text, from the game's own numbers (so it stays true when they change). */
  private fillTime(): void {
    const dayS = TICK_MS / 1000,
      monthMin = (TICK_MS * STEPS_PER_MONTH) / 60_000,
      yearMin = monthMin * 12,
      yearsPerDay = Math.round((24 * 60) / yearMin);
    const mins = (m: number): string => (m === 2.5 ? '2½ minutes' : `${m} minute${m === 1 ? '' : 's'}`);
    const sciPerHour = Math.round((3_600_000 / TICK_MS) * scienceAt(1)).toLocaleString('en-US');
    const row = (icon: string, title: string, text: string): HTMLElement =>
      el('div', { class: 'tm-row' }, el('span', { class: 'tm-ico' }, icon), el('div', {}, el('strong', { text: title }), el('div', { class: 'muted', text })));
    const rows = [
      row('🌗', 'Day and night', 'The real sun: it is night in your city when it is night in that part of the real world.'),
      row('❄️', 'Seasons', 'The real month: rivers, lakes and sea freeze and thaw with the seasons where they are.'),
      row('🌧️', 'Weather', 'Real clouds, rain and snow, from the latest forecasts, updated every hour. Snow lies where it is snowing.'),
      row(
        '💤',
        'When you are away',
        `${mins(CITY_FREEZE_MS / 60_000)} after you leave, your city pauses: nothing grows, no money comes in or goes out. Its power plants keep the grid going and its universities keep researching.`,
      ),
      row('🔬', 'Research', `Counted in real time: a university at 100% funding adds about ${sciPerHour} science an hour to the world's research.`),
    ];
    const close = this.timePanel.querySelector('.close')!;
    this.timePanel.replaceChildren(
      close,
      this.timeTitle,
      el(
        'div',
        { class: 'tm-clock' },
        el('div', { class: 'tm-now', text: fmtDate(this.state.time.year, this.state.time.month) }),
        el(
          'p',
          {},
          `Game time runs fast: a day every ${dayS} seconds, a month every ${mins(monthMin)}, a year every ${mins(yearMin)}, so about ${yearsPerDay} years go by in a real day. The world began in ${START_YEAR}. Your budget is counted month by month, and a year's books close every game year.`,
        ),
      ),
      el('h3', { text: 'On the real clock' }),
      el('p', { class: 'muted', text: 'Everything else keeps the real time, the same for everyone wherever they play:' }),
      el('div', { class: 'tm-rows' }, ...rows),
    );
  }

  toggleResearch(): void {
    if (this.panels.isOpen(this.research)) {
      this.panels.close(this.research); // (its onClose forgets the university shown)
      return;
    }
    this.panels.open(this.research);
    // opened from the top bar: my own university on top, to set its funding (its query answer fills it in)
    if (!this.researchUni) {
      const mine = [...this.renderer.customs.ofKind('university')].find((b) =>
        this.state.ownsChunk(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK)),
      );
      if (mine) this.net.send({ t: 'query', x: mine.x + 1, y: mine.y + 1 });
    }
    this.refreshResearch();
    void this.refreshResearchNotify();
  }

  // ---------- research: the 🔔, a push notification when a technology is researched ----------
  private researchNotify!: HTMLElement;
  private vapidKey: string | null = null;
  private async refreshResearchNotify(state?: PushState): Promise<void> {
    this.vapidKey ??= await fetchVapidKey();
    if (!this.vapidKey) return this.researchNotify.classList.add('hidden');
    state ??= await pushState(this.vapidKey);
    const box = this.researchNotify;
    box.classList.toggle('hidden', state === 'unsupported');
    const note = (text: string): HTMLElement => el('span', { class: 'muted', text });
    if (state === 'ios-install') box.replaceChildren(note('🔔 To hear of breakthroughs on an iPhone or iPad, add GlobalCity to your home screen first.'));
    else if (state === 'denied')
      box.replaceChildren(note("🔕 Notifications are blocked for this site: allow them in your browser's settings to hear of breakthroughs."));
    else if (state === 'on') {
      const off = el('button', { class: 'btn ghost small', text: 'Turn off' });
      off.onclick = async () => {
        off.disabled = true;
        await this.refreshResearchNotify(await disablePush());
      };
      box.replaceChildren(el('span', { text: '🔔 This device is notified of every breakthrough' }), off);
    } else if (state === 'off') {
      const on = el('button', { class: 'btn small', text: '🔔 Notify me when research completes' });
      on.onclick = async () => {
        on.disabled = true;
        try {
          await this.refreshResearchNotify(await enablePush(this.vapidKey!, 'research', this.net.identity));
        } catch (e) {
          this.toast((e as Error).message || 'Notifications could not be turned on.', 'error');
          await this.refreshResearchNotify();
        }
      };
      box.replaceChildren(on);
    }
  }
  private refreshResearch(): void {
    if (!this.research || this.research.classList.contains('hidden')) return;
    const sci = this.state.science;
    if (!sci) {
      this.researchBody.replaceChildren(el('p', { class: 'muted', text: 'Waiting for the server…' }));
      return;
    }
    const summary = el(
      'div',
      { class: 'rs-summary' },
      sciAmount(sci.pool),
      ' so far · ',
      sciAmount(sci.perHour),
      ` an hour from ${sci.universities} funded universit${sci.universities === 1 ? 'y' : 'ies'}`,
    );
    const next = TECHS.find((t) => sci.pool < t.cost);
    const row = (t: TechDef): HTMLElement => {
      const done = sci.pool >= t.cost;
      const prev = TECHS[TECHS.indexOf(t) - 1]?.cost ?? 0;
      const pct = done ? 100 : Math.max(0, Math.min(100, ((sci.pool - prev) / (t.cost - prev)) * 100));
      const icon = el('canvas', { class: 'ms-icon' });
      this.icons.paint(icon, techIcon(t), 72);
      const status = done
        ? el('div', {
            class: 'ms-status ready',
            text: t.tools.length ? 'Researched: every city can build it once it reaches its milestone' : 'Researched: open to every city',
          })
        : el(
            'div',
            { class: 'ms-progress' },
            el('div', { class: 'ms-bar' }, el('div', { class: 'ms-fill', style: `width:${pct.toFixed(1)}%` })),
            t === next
              ? el('span', { class: 'ms-status locked' }, sciAmount(t.cost - sci.pool), ` to go: ${estimateText(t.cost, sci)}`)
              : el('span', {
                  class: 'ms-status locked',
                  text: `after ${TECHS[TECHS.indexOf(t) - 1].name.toLowerCase()}: ${estimateText(t.cost, sci)} at today's rate`,
                }),
          );
      return el(
        'div',
        { class: `ms-row ${done ? 'ready' : 'locked'}` },
        icon,
        el(
          'div',
          { class: 'ms-body' },
          el('div', { class: 'ms-head' }, el('strong', { text: techTitle(t) }), el('span', { class: 'chip' }, sciAmount(t.need))),
          el('div', { class: 'muted', text: t.first }),
          el('div', { class: 'ms-meta', text: `Unlocks: ${techUnlocks(t)}` }),
          status,
        ),
      );
    };
    const me = this.state.me?.id;
    const top = sci.top.length
      ? el(
          'ol',
          { class: 'rs-top' },
          ...sci.top.map((c) =>
            el(
              'li',
              { class: c.id === me ? 'me' : '' },
              el('span', { text: `${c.name}${c.cityName ? ` — ${c.cityName}` : ''}` }),
              el('b', {}, sciAmount(c.science), ` (${Math.round((c.science / Math.max(1, sci.pool)) * 100)}%)`),
            ),
          ),
        )
      : el('p', { class: 'muted', text: 'Nobody yet: a university comes at 200,000 people.' });
    const uni = this.researchUni ? [this.researchUniRow(this.researchUni)] : [];
    // the research under way and the one after it (what is done needs no row; what is further off can wait; a secret
    // one, the space techs after spaceflight, not before what it waits for is researched)
    const at = next ? TECHS.indexOf(next) : TECHS.length;
    const techRows = TECHS.slice(at, at + 2)
      .filter((t) => techShown(t, sci.pool))
      .map(row);
    if (!techRows.length) techRows.push(el('p', { class: 'muted', text: 'Every technology has been researched.' }));
    this.researchBody.replaceChildren(...uni, summary, ...techRows, el('h3', { text: 'Top contributors' }), top);
  }

  private buildMilestones(): void {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.milestones);
    this.msRows = el('div', { class: 'ms-rows' });
    this.milestones = el(
      'div',
      { id: 'milestones', class: 'panel card hidden' },
      close,
      el('h2', { text: '🏛 Milestones' }),
      el('p', { class: 'muted', text: 'As your city grows it unlocks special buildings. Here is what you have unlocked, and the next one to work towards.' }),
      this.msRows,
    );
    this.panels.register(this.milestones);
    this.root.append(this.milestones);
  }
  toggleMilestones(): void {
    if (this.panels.toggle(this.milestones)) this.refreshMilestones();
  }
  private msIcon(b: MilestoneBuilding): HTMLCanvasElement {
    const c = el('canvas', { class: 'ms-icon' });
    this.icons.paint(c, MILESTONE_BUILDINGS[b].tool, 72);
    return c;
  }
  private refreshMilestones(): void {
    if (!this.milestones || this.milestones.classList.contains('hidden')) return;
    const st = this.state.stats;
    const peak = st?.peakPop ?? 0;
    // a building that waits on research (the nuclear plant) shows once researched, or while it is the world's
    // research with this city's university done; until then the ladder skips it
    const visible = (b: MilestoneBuilding): boolean => {
      const tool = MILESTONE_BUILDINGS[b].tool;
      if (!techFor(tool) || this.researched(tool)) return true;
      const sci = this.state.science;
      return !!sci && nextTech(sci.pool)?.tools.includes(tool) === true && (st?.unlocked?.includes('university') ?? false);
    };
    const next = MILESTONE_LADDER.find((b) => peak < MILESTONE_BUILDINGS[b].pop && visible(b));
    const shown = MILESTONE_LADDER.filter((b) => ((st?.unlocked?.includes(b) ?? false) && visible(b)) || b === next).reverse(); // next one on top
    const rows = shown.map((b) => {
      const m = MILESTONE_BUILDINGS[b];
      const unlocked = st?.unlocked?.includes(b) ?? false;
      const built = m.max !== undefined && (st?.built?.[b] ?? 0) >= m.max;
      const waiting = unlocked && !this.researched(m.tool) ? this.researchLock(m.tool) : null;
      const status = built
        ? { cls: 'done', text: 'Built (one per city)' }
        : waiting
          ? { cls: 'locked', text: `Reached: it ${waiting.text}` }
          : unlocked
            ? { cls: 'ready', text: 'Unlocked: build it from the toolbar' }
            : { cls: 'locked', text: `${(m.pop - peak).toLocaleString('en-US')} more people` };
      const pct = Math.max(0, Math.min(100, (peak / m.pop) * 100));
      const t = TOOLS[m.tool];
      return el(
        'div',
        { class: `ms-row ${status.cls}` },
        this.msIcon(b),
        el(
          'div',
          { class: 'ms-body' },
          el('div', { class: 'ms-head' }, el('strong', { text: m.name }), el('span', { class: 'chip', text: `${m.pop.toLocaleString('en-US')} people` })),
          el('ul', { class: 'ms-benefits' }, ...m.benefits.map((x) => el('li', { text: x }))),
          el('div', { class: 'ms-meta muted', text: `${fmtMoney(t.cost)} · ${t.w ?? t.size}×${t.h ?? t.size} tiles` }),
          unlocked
            ? el('div', { class: `ms-status ${status.cls}`, text: status.text })
            : el(
                'div',
                { class: 'ms-progress' },
                el('div', { class: 'ms-bar' }, el('div', { class: 'ms-fill', style: `width:${pct.toFixed(1)}%` })),
                el('span', { class: 'ms-status locked', text: status.text }),
              ),
        ),
      );
    });
    rows.unshift(this.grandCentralRow());
    // a base on the Moon: once the city has a spaceport to launch from (or has its base)
    if ((st?.built?.spaceport ?? 0) > 0 || st?.unlocked?.includes(MOONBASE_MILESTONE.id)) rows.unshift(this.moonBaseRow());
    // the discoveries: hidden until reached (they count towards the city's milestones all the same)
    for (const d of DISCOVERIES) if (st?.unlocked?.includes(d.id)) rows.unshift(this.discoveryRow(d));
    if (st?.unlocked?.includes('university')) rows.unshift(this.scienceMilestoneRow()); // research needs a university first
    // what is still to unlock first (not reached yet, or reached but waiting on research or people), in the same order
    const pending = (r: HTMLElement): boolean => r.classList.contains('locked') || r.querySelector('.ms-status.locked') !== null;
    this.msRows.replaceChildren(...rows.filter(pending), ...rows.filter((r) => !pending(r)));
  }

  /** The science milestone's row: reached by a city's universities, not by population. */
  private scienceMilestoneRow(): HTMLDivElement {
    const st = this.state.stats;
    const M = SCIENCE_MILESTONE;
    const done = st?.unlocked?.includes(M.id) ?? false,
      have = Math.min(M.need, st?.science ?? 0);
    const c = el('canvas', { class: 'ms-icon' });
    this.icons.paint(c, 'observatory', 72);
    const built = (st?.built?.observatory ?? 0) >= 1;
    return el(
      'div',
      { class: `ms-row ${done ? 'done' : 'locked'}` },
      c,
      el(
        'div',
        { class: 'ms-body' },
        el('div', { class: 'ms-head' }, el('strong', { text: M.name }), el('span', { class: 'chip' }, sciAmount(M.need))),
        el('ul', { class: 'ms-benefits' }, ...M.benefits.map((x) => el('li', { text: x }))),
        done
          ? el('div', {
              class: `ms-status ${built ? 'done' : 'ready'}`,
              text: built ? 'Built (one per city)' : 'Unlocked: build the Observatory from the toolbar',
            })
          : el(
              'div',
              { class: 'ms-progress' },
              el('div', { class: 'ms-bar' }, el('div', { class: 'ms-fill', style: `width:${((have / M.need) * 100).toFixed(1)}%` })),
              have > 0
                ? el('span', { class: 'ms-status locked' }, sciAmount(Math.floor(have)), ' of ', sciAmount(M.need))
                : el('span', { class: 'ms-status locked', text: M.unlock }),
            ),
      ),
    );
  }

  /** A discovery's row (discover.ts), once reached: what it unlocked (a building waiting on research, the spaceport,
   *  only once researched: space stays a secret till then), or what it is. */
  private discoveryRow(d: DiscoveryDef): HTMLDivElement {
    const st = this.state.stats;
    const shown = d.unlocks.filter((u) => this.researched(u.tool));
    const parts: HTMLElement[] = [];
    let done = shown.length > 0;
    for (const u of shown) {
      const t = TOOLS[u.tool];
      const built = u.tool === 'spaceport' && (st?.built?.spaceport ?? 0) >= 1;
      done &&= built;
      const status = built
        ? { cls: 'done', text: 'Built (one per city)' }
        : u.pop !== undefined && (st?.peakPop ?? 0) < u.pop
          ? { cls: 'locked', text: `The ${t.name.toLowerCase()} unlocks at ${u.pop.toLocaleString('en-US')} people` }
          : { cls: 'ready', text: `Unlocked: build the ${t.name.toLowerCase()} from the toolbar` };
      parts.push(
        el('ul', { class: 'ms-benefits', ...(parts.length ? { style: 'margin-top:10px' } : {}) }, ...u.benefits.map((x) => el('li', { text: x }))),
        el('div', { class: 'ms-meta muted', text: `${fmtMoney(t.cost)} · ${toolW(t)}×${toolH(t)} tiles` }),
        el('div', { class: `ms-status ${status.cls}`, text: status.text }),
      );
    }
    if (!shown.length)
      parts.push(
        el('ul', { class: 'ms-benefits' }, ...d.benefits.map((x) => el('li', { text: x }))),
        el('div', { class: 'ms-status done', text: 'Discovered' }),
      );
    const c = el('canvas', { class: 'ms-icon' });
    this.icons.paint(c, shown[0]?.tool ?? 'observatory', 72); // (found with the observatory's globe)
    return el(
      'div',
      { class: `ms-row ${done || !shown.length ? 'done' : 'ready'}` },
      c,
      el(
        'div',
        { class: 'ms-body' },
        el('div', { class: 'ms-head' }, el('strong', { text: d.name }), el('span', { class: 'chip', text: `${d.icon} discovery` })),
        ...parts,
      ),
    );
  }

  /** The Moon base milestone's row (lunar.ts): won by placing the core of a base on the Moon. */
  private moonBaseRow(): HTMLDivElement {
    const st = this.state.stats;
    const t = TOOLS.moonrockmuseum;
    const unlocked = st?.unlocked?.includes(MOONBASE_MILESTONE.id) ?? false,
      built = (st?.built?.moonrockmuseum ?? 0) >= 1;
    const status = built
      ? { cls: 'done', text: 'Built (one per city)' }
      : unlocked
        ? { cls: 'ready', text: 'Unlocked: build the Moon rock museum from the toolbar' }
        : { cls: 'locked', text: `${MOONBASE_MILESTONE.unlock}: launch from your spaceport` };
    const c = el('canvas', { class: 'ms-icon' });
    this.icons.paint(c, 'moonrockmuseum', 72);
    return el(
      'div',
      { class: `ms-row ${status.cls}` },
      c,
      el(
        'div',
        { class: 'ms-body' },
        el('div', { class: 'ms-head' }, el('strong', { text: MOONBASE_MILESTONE.name }), el('span', { class: 'chip', text: '🌙 Moon' })),
        el('ul', { class: 'ms-benefits' }, ...MOONBASE_MILESTONE.benefits.map((x) => el('li', { text: x }))),
        el('div', { class: 'ms-meta muted', text: `${fmtMoney(t.cost)} · ${toolW(t)}×${toolH(t)} tiles` }),
        el('div', { class: `ms-status ${status.cls}`, text: status.text }),
      ),
    );
  }

  /** Grand Central's row in the milestones panel: unlocked by a rail link, not by population. */
  private grandCentralRow(): HTMLDivElement {
    const st = this.state.stats;
    const t = TOOLS.grandcentral;
    const unlocked = st?.unlocked?.includes('grandcentral') ?? false,
      built = (st?.built?.grandcentral ?? 0) >= 1;
    const status = built
      ? { cls: 'done', text: 'Built (one per city)' }
      : unlocked
        ? { cls: 'ready', text: 'Unlocked: click your east-west rail line with it' }
        : { cls: 'locked', text: GRAND_CENTRAL.unlock };
    const c = el('canvas', { class: 'ms-icon' });
    this.icons.paint(c, 'grandcentral', 72);
    return el(
      'div',
      { class: `ms-row ${status.cls}` },
      c,
      el(
        'div',
        { class: 'ms-body' },
        el('div', { class: 'ms-head' }, el('strong', { text: 'Grand Central' }), el('span', { class: 'chip', text: '🚆 rail link' })),
        el('ul', { class: 'ms-benefits' }, ...GRAND_CENTRAL.benefits.map((x) => el('li', { text: x }))),
        el('div', { class: 'ms-meta muted', text: `${fmtMoney(t.cost)} · ${t.w}×${t.h} tiles` }),
        el('div', { class: `ms-status ${status.cls}`, text: status.text }),
      ),
    );
  }

  private refreshClaimButtons(): void {
    const owned = this.state.ownedChunkCount();
    this.cityBtn.classList.toggle('hidden', owned === 0);
    this.plots.textContent = `${owned}/${MAX_CHUNKS_PER_PLAYER}`;
    this.plots.classList.toggle('bad', owned >= MAX_CHUNKS_PER_PLAYER);
    this.plotsStat.classList.toggle('hidden', !this.state.me);
    this.plotsStat.title =
      owned >= MAX_CHUNKS_PER_PLAYER
        ? `Your city has reached the maximum of ${MAX_CHUNKS_PER_PLAYER} plots`
        : `Plots claimed (a city is at most ${MAX_CHUNKS_PER_PLAYER} plots)`;
    const tileMode = this.renderer.isTileMode();
    let showClaim = false,
      showFind = false;
    let findTitle = 'Find a random free plot somewhere in the world';
    if (tileMode && this.state.me) {
      const { cx, cy } = this.renderer.centerChunk();
      // Same land rule as the server (a founding plot needs much more land than an extra one). Hint only: an
      // unloaded chunk counts as fine and the server has the final say.
      const minLand = minLandToClaim(owned);
      const tiles = this.renderer.map.getChunk(cx, cy);
      const land = tiles ? chunkLandCount(tiles) : Infinity;
      if (this.state.canClaim(cx, cy) && land < minLand) {
        if (owned === 0) {
          showFind = true;
          findTitle = `Too little land here for a first plot: it needs at least ${minLand.toLocaleString('en-US')} land tiles, this one has ${land.toLocaleString('en-US')}. Find a random free plot with plenty of land somewhere in the world.`;
        }
      } else if (this.state.canClaim(cx, cy)) {
        showClaim = true;
        const cost = claimCost(owned);
        this.claimBtn.textContent = owned === 0 ? 'Claim this plot (free)' : `Claim plot #${owned + 1} (${fmtMoney(cost)})`;
        this.claimBtn.disabled = this.state.funds < cost;
        this.claimBtn.title = this.claimBtn.disabled
          ? `Not enough funds: plot #${owned + 1} costs ${fmtMoney(cost)}`
          : `Claim chunk ${cx},${cy}. Each extra plot costs more than the last.`;
      }
    }
    // no city yet: a way to one is always there (zoomed out and on the globe too), Claim here or Find one elsewhere
    if (owned === 0 && this.state.me && !showClaim) showFind = true;
    this.claimBtn.classList.toggle('hidden', !showClaim);
    this.findBtn.classList.toggle('hidden', !showFind);
    this.findBtn.title = findTitle;
  }

  private refreshWelcome(): void {
    if (this.root.classList.contains('visitor')) return; // (another world: a Moon base's plot is no city founded)
    const owned = this.state.ownedChunkCount();
    let welcomed = false;
    try {
      welcomed = localStorage.getItem(WELCOMED_KEY) === '1';
    } catch {
      /* ignore */
    }
    if (owned > 0) {
      try {
        localStorage.setItem(WELCOMED_KEY, '1');
      } catch {
        /* ignore */
      }
      if (this.sawNoPlots && !this.foundedToastShown) {
        // first plot of this session's new city: the server names it after the nearest town (cityName rides on the claim)
        const city = this.state.cityName;
        if (city) {
          this.foundedToastShown = true;
          this.toast(`You founded ${city}!`, 'success'); // (renaming, from the top bar or the city hall, goes unadvertised)
        } else if (!this.welcome.classList.contains('hidden')) {
          this.toast('Plot claimed — happy building!', 'success');
        }
      }
      this.hide(this.welcome);
      return;
    }
    if (!this.state.me) return; // wait for welcome from server
    this.sawNoPlots = true;
    const show = (!welcomed || owned === 0) && !this.welcomeDismissed && this.welcomeMode !== 'pick';
    this.welcome.classList.toggle('hidden', !show);
  }

  // ---------- behaviours ----------
  private claimCenter(): void {
    const { cx, cy } = this.renderer.centerChunk();
    if (!this.actions.claim(cx, cy)) this.toast('Not connected — cannot claim right now.', 'error');
  }

  private findRandom(): void {
    if (this.actions.findRandom()) this.setWelcomeStatus('Looking for a free plot somewhere in the world…');
    else this.toast('Not connected — try again in a moment.', 'error');
  }

  private useMyLocation(): void {
    if (!('geolocation' in navigator)) {
      this.setWelcomeStatus('Geolocation is not available in this browser. Pick a spot on the map instead.', true);
      return;
    }
    this.welcomeMode = 'locating';
    this.setWelcomeStatus('Locating you…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { x, y } = lonLatToTile(pos.coords.longitude, pos.coords.latitude);
        const { cx, cy } = chunkOf(x, y);
        this.actions.flyToChunk(cx, cy, 1, 900);
        this.welcomeMode = 'idle';
        const claim = this.state.claimAt(cx, cy);
        if (claim) {
          this.setWelcomeStatus(`The plot at your location belongs to ${claim.ownerName}. Try a plot next to it, or "Find a random free plot".`, true);
        } else {
          this.setWelcomeStatus(
            'Found you! Use "Claim this plot" in the top bar once the map has loaded. If there is too little land there (a first plot needs plenty), "Find free plot" in the top bar finds one somewhere else.',
          );
          this.welcomeDismissed = true;
          setTimeout(() => this.hide(this.welcome), 1500);
        }
      },
      (err) => {
        this.welcomeMode = 'idle';
        const why = err.code === err.PERMISSION_DENIED ? 'permission denied' : err.code === err.POSITION_UNAVAILABLE ? 'position unavailable' : 'timed out';
        this.setWelcomeStatus(`Could not get your location (${why}). No problem — pick a spot on the map or find a free plot instead.`, true);
      },
      { timeout: 10_000, maximumAge: 600_000 },
    );
  }

  private pickOnMap(): void {
    this.welcomeMode = 'pick';
    this.hide(this.welcome);
    if (this.renderer.isTileMode()) this.renderer.showWorld();
    this.toast('Double-click anywhere on the world to zoom in, then press "Claim this plot" in the top bar.', 'info');
  }

  private setWelcomeStatus(text: string, bad = false): void {
    this.welcomeStatus.textContent = text;
    this.welcomeStatus.classList.toggle('bad', bad);
    this.show(this.welcome);
  }

  /** Handle the server's answer to findRandom. */
  onFreeSpot(cx: number | null, cy: number | null): void {
    if (cx === null || cy === null) {
      const msg = 'No free plot left anywhere in the world.';
      this.setWelcomeStatus(msg, true);
      this.toast(msg, 'error');
      return;
    }
    this.actions.flyToChunk(cx, cy, 1, 900);
    this.welcomeDismissed = true;
    this.hide(this.welcome);
    this.toast('Found a free plot — press "Claim this plot" in the top bar.', 'success');
  }

  // ---------- leaderboard ----------
  /** The World panel is open on the top cities or the monuments. */
  isLeaderboardOpen(): boolean {
    return this.isWorldOpen() && this.worldTab !== 'stats';
  }

  openLeaderboard(): void {
    this.openWorld('top');
  }

  toggleLeaderboard(): void {
    if (this.isLeaderboardOpen()) this.closeWorld();
    else this.openLeaderboard();
  }

  private refreshWorldPop(): void {
    const { total, cities } = this.state.worldPopulation();
    this.worldPop.textContent = fmtCompact(total);
    this.worldPop.parentElement!.title = `World population: ${total.toLocaleString('en-US')} people in ${cities} ${cities === 1 ? 'city' : 'cities'}`;
  }

  private refreshLeaderboard(): void {
    if (!this.isLeaderboardOpen()) return;
    const mons = this.state.monuments;
    // old servers don't send monuments: no tab then
    const monTab = this.worldTabBtns.get('monuments')!;
    monTab.classList.toggle('hidden', mons === null);
    monTab.textContent = `🏛 Monuments${mons?.length ? ` (${mons.length})` : ''}`;
    const onMon = this.worldTab === 'monuments';
    if (onMon) {
      this.monRows.replaceChildren(
        ...(mons?.length
          ? mons.map((m, i) => this.monumentRow(m, i + 1))
          : [
              el('div', {
                class: 'lb-empty muted',
                text: `No monuments yet. Grow a city past ${MONUMENT_MIN_POP.toLocaleString('en-US')} people and you can retire it as the first.`,
              }),
            ]),
      );
      return;
    }
    const me = this.state.me;
    const entries = this.state.leaderboard;
    const rows: HTMLElement[] = entries.map((e, i) => this.leaderboardRow(e, i + 1, !!me && e.id === me.id));
    if (!rows.length) {
      rows.push(el('div', { class: 'lb-empty muted', text: this.state.leaderboardAt ? 'No cities yet — be the first!' : 'Loading…' }));
    }
    this.lbRows.replaceChildren(...rows);
    const m = this.state.leaderboardMe;
    if (m) {
      this.lbMe.textContent = `Your rank: #${m.rank} · ${m.population.toLocaleString('en-US')} pop`;
      this.lbMe.classList.remove('muted');
    } else {
      this.lbMe.textContent = 'Not ranked yet — build something!';
      this.lbMe.classList.add('muted');
    }
    const w = this.state.worldPopulation();
    this.lbWorld.textContent = `🌍 World population: ${w.total.toLocaleString('en-US')} in ${w.cities} ${w.cities === 1 ? 'city' : 'cities'}`;
    this.lbWorld.classList.toggle('hidden', !ON_EARTH); // (this world's plots: another world's page has the Moon's)
  }

  /** A city's Visit in the World panel: fly to its plot on the Earth (from another world's page, go back there). */
  private visitChunk(cx: number, cy: number): void {
    if (ON_EARTH) this.actions.flyToChunk(cx, cy, 1, 900);
    else this.goToEarthTile(cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2, 1);
  }

  private monumentRow(m: MonumentEntry, rank: number): HTMLElement {
    const city = m.cityName || `${m.name}'s city`;
    const visit = visitButton(`Fly to ${city} (plot ${m.cx},${m.cy})`, () => {
      this.visitChunk(m.cx, m.cy);
      this.closeWorld();
    });
    const sw = lbSwatch(m.color);
    const name = el('span', { class: 'name' }, el('span', { class: 'city', text: city }), el('span', { class: 'mayor muted', text: `by ${m.name}` }));
    name.style.color = m.color;
    const when = new Date(m.at);
    return el(
      'div',
      { class: 'lb-row', 'data-id': m.id },
      el('span', { class: 'rank', text: `${rank}` }),
      sw,
      name,
      el('span', { class: 'pop', text: m.population.toLocaleString('en-US') }),
      el('span', { class: 'chunks', text: `${m.chunks}` }),
      el('span', {
        class: 'date muted',
        text: when.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }),
        title: when.toLocaleString(),
      }),
      visit,
    );
  }

  private leaderboardRow(e: LeaderboardEntry, rank: number, mine: boolean): HTMLElement {
    const city = e.cityName ?? '';
    const visit = visitButton(`Fly to ${city || `${e.name}'s city`} (plot ${e.cx},${e.cy})`, () => {
      this.visitChunk(e.cx, e.cy);
      this.closeWorld();
    });
    const sw = lbSwatch(e.color);
    // city first (bold), mayor beneath (muted); without a city name the mayor takes the bold slot
    const mayor = mine ? `${e.name} (you)` : e.name;
    // a green dot before the mayor while they are playing
    const who = (cls: string) =>
      e.online ? el('span', { class: cls }, el('span', { class: 'online', title: 'Online now' }), mayor) : el('span', { class: cls, text: mayor });
    const name = city
      ? el('span', { class: 'name' }, el('span', { class: 'city', text: city }), who('mayor muted'))
      : el('span', { class: 'name' }, who('city'));
    name.style.color = e.color;
    return el(
      'div',
      { class: `lb-row${mine ? ' me' : ''}`, 'data-id': e.id },
      el('span', { class: 'rank', text: `${rank}` }),
      sw,
      name,
      el('span', { class: 'pop', text: e.population.toLocaleString('en-US') }),
      milestoneCell(e.milestones),
      el('span', { class: 'chunks', text: `${e.chunks}` }),
      el('span', { class: `fires${e.fires > 0 ? '' : ' none'}`, text: e.fires > 0 ? `🔥 ${e.fires}` : '' }),
      visit,
    );
  }

  // ---------- fire ----------
  /** Burning tiles (world coords) in the viewer's own loaded chunks, in a stable order. */
  burningTiles(): { x: number; y: number }[] {
    const out: { x: number; y: number }[] = [];
    const mine = this.state.myChunks().sort((a, b) => a.cy - b.cy || a.cx - b.cx);
    for (const c of mine) {
      const tiles = this.renderer.map.getChunk(c.cx, c.cy);
      if (!tiles) continue;
      for (let i = 0; i < tiles.length; i++) {
        if (isFireTile(tiles[i])) out.push({ x: c.cx * CHUNK + (i % CHUNK), y: c.cy * CHUNK + Math.floor(i / CHUNK) });
      }
    }
    return out;
  }

  /** Fly to the next burning tile in the viewer's own chunks (cycles). */
  nextFire(): boolean {
    const fires = this.burningTiles();
    if (!fires.length) {
      // the stats say fires>0 but none of the burning chunks are loaded: go home and let the chunks stream in
      if (!this.actions.goToMyCity()) this.toast('No burning tiles in view — fly to your city first.', 'info');
      return false;
    }
    const f = fires[this.fireCycle % fires.length];
    this.fireCycle++;
    this.goToTile(f.x, f.y);
    return true;
  }

  /** Fly to the next of your buildings without power (the server's list, stats.unpoweredAt; cycles). */
  nextUnpowered(): boolean {
    const all = this.state.stats?.unpoweredAt ?? [];
    if (!all.length) {
      if (!this.actions.goToMyCity()) this.toast('No buildings without power — fly to your city first.', 'info');
      return false;
    }
    const b = all[this.powerCycle % all.length];
    this.powerCycle++;
    this.goToTile(b.x, b.y);
    return true;
  }

  /** Fly to a tile at zoom 2 and flash a marker there. */
  goToTile(x: number, y: number): void {
    this.actions.flyToTile(x + 0.5, y + 0.5, 2, 700);
    this.renderer.flashTile(x, y);
  }

  // ---------- toasts ----------
  /** Show a toast. With `at` the toast is clickable and flies to that tile. Identical toasts within 3 s refresh instead of stacking. */
  // ---------- banners: admin announcements and "new version" ----------
  private banners!: HTMLElement;
  private annBanner!: HTMLElement;
  private annText!: HTMLElement;
  private annId = '';
  private annTimer: ReturnType<typeof setTimeout> | null = null;
  private updBanner!: HTMLElement;
  private buildBanners(): void {
    this.annText = el('span', { class: 'banner-text' });
    const annClose = el('button', { class: 'btn ghost round', title: 'Dismiss', type: 'button' }, '×');
    annClose.onclick = () => {
      try {
        localStorage.setItem('globalcity.annDismissed', this.annId);
      } catch {
        /* ignore */
      }
      this.annBanner.classList.add('hidden');
    };
    this.annBanner = el('div', { class: 'banner announce hidden', role: 'status' }, el('span', { class: 'banner-ico' }, '📣'), this.annText, annClose);
    this.updBanner = el(
      'div',
      { class: 'banner update hidden', role: 'status' },
      el('span', { class: 'banner-text' }, '✨ A new version of GlobalCity is available.'),
    );
    this.banners = el('div', { id: 'banners' }, this.annBanner, this.updBanner);
  }
  showAnnouncement(id: string, msg: string, level: 'info' | 'warn', until: number): void {
    this.annId = id;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem('globalcity.annDismissed') === id;
    } catch {
      /* ignore */
    }
    this.annText.textContent = msg;
    this.annBanner.classList.toggle('warn', level === 'warn');
    this.annBanner.classList.toggle('hidden', dismissed);
    if (this.annTimer) clearTimeout(this.annTimer);
    const left = until - Date.now();
    if (left > 0 && left < 2 ** 31) this.annTimer = setTimeout(() => this.clearAnnouncement(), left);
  }
  clearAnnouncement(): void {
    this.annBanner.classList.add('hidden');
    this.annId = '';
  }
  showUpdateBanner(reload: () => void): void {
    if (!this.updBanner.querySelector('button')) {
      const btn = el('button', { class: 'btn primary', type: 'button' }, 'Reload');
      btn.onclick = reload;
      this.updBanner.append(btn);
    }
    this.updBanner.classList.remove('hidden');
  }

  // ---------- touch placement confirm bar ----------
  private touchBar!: HTMLElement;
  private touchWhat!: HTMLElement;
  private touchTile: { x: number; y: number } | null = null;
  private touchPlan: TouchPlan | null = null;
  private touchBuild!: HTMLButtonElement;
  onTouchBuild: () => void = () => {};
  onTouchCancel: () => void = () => {};
  private buildTouchBar(): void {
    this.touchWhat = el('span', { class: 'what' });
    const build = (this.touchBuild = el('button', { class: 'primary', type: 'button' }, 'Build'));
    const cancel = el('button', { type: 'button' }, 'Cancel');
    build.addEventListener('click', () => this.onTouchBuild());
    cancel.addEventListener('click', () => this.onTouchCancel());
    this.touchBar = el('div', { id: 'touchbar', class: 'hidden' }, this.touchWhat, build, cancel);
  }
  /** Touch aimed a build tool at a tile (null = hide). Tap the same tile again or press Build. */
  setTouchTarget(tile: { x: number; y: number } | null): void {
    this.touchTile = tile;
    if (!tile) {
      if (!this.touchPlan) this.touchBar.classList.add('hidden');
      return;
    }
    const t = TOOLS[this.state.tool];
    this.touchWhat.textContent = `${t.name} here${t.cost ? ` · ${fmtMoney(t.cost)}` : ''} — tap again or`;
    this.touchBuild.disabled = false;
    this.touchBar.classList.remove('hidden');
  }
  /** A touch drawing waits for confirmation (null = hide): how many tiles it builds and roughly what it costs. */
  setTouchPlan(plan: TouchPlan | null): void {
    this.touchPlan = plan;
    if (!plan) {
      if (!this.touchTile) this.touchBar.classList.add('hidden');
      return;
    }
    const t = TOOLS[plan.tool],
      zone = ZONE_TOOLS.has(plan.tool);
    const what = zone ? `${plan.count} zone${plan.count === 1 ? '' : 's'}` : `${plan.count} tile${plan.count === 1 ? '' : 's'}`;
    // the server can charge more (bridges, clearing trees), so the cost is an estimate
    this.touchWhat.textContent = plan.count ? `${t.name} · ${what}${plan.cost ? ` · about ${fmtMoney(plan.cost)}` : ''}` : 'Only on your own plots';
    this.touchBuild.disabled = plan.count === 0;
    this.touchBar.classList.remove('hidden');
  }

  toast(msg: string, kind: ToastKind = 'info', ms = TOAST_MS, at?: ToastAt, big = false): HTMLElement {
    const now = performance.now();
    const last = this.lastToast;
    if (last && last.msg === msg && last.kind === kind && now - last.at < TOAST_DEDUP_MS && last.el.isConnected) {
      clearTimeout(last.timer);
      last.at = now;
      last.el.classList.remove('out');
      last.el.classList.remove('bump');
      void last.el.offsetWidth;
      last.el.classList.add('bump');
      last.timer = setTimeout(() => this.dismissToast(last.el), ms);
      return last.el;
    }
    const t = el('div', { class: `toast ${kind}${big ? ' big' : ''}`, text: msg });
    if (at) {
      t.classList.add('clickable');
      t.setAttribute('role', 'button');
      t.title = `Click to go to tile ${at.x}, ${at.y}`;
      t.onclick = () => {
        this.goToTile(at.x, at.y);
        this.dismissToast(t);
      };
    }
    this.toasts.append(t);
    while (this.toasts.children.length > 5) this.toasts.firstElementChild?.remove();
    const timer = setTimeout(() => this.dismissToast(t), ms);
    this.lastToast = { msg, kind, el: t, at: now, timer };
    return t;
  }

  private dismissToast(t: HTMLElement): void {
    t.classList.add('out');
    setTimeout(() => t.remove(), 300);
  }

  // ---------- query popover ----------
  queryPendingAt(cssX: number, cssY: number): void {
    this.queryPos = { x: cssX, y: cssY };
    this.queryPending = true;
  }

  showQuery(info: QueryInfo): void {
    this.queryPending = false;
    // the City history dialog follows the Query tool to the city clicked
    if (info.owner && !this.historyPanel.classList.contains('hidden')) this.askCityHistory(info.owner.id);
    // a university opens the research panel, with that university (and its funding) on top
    if (info.research) {
      this.hideQuery();
      this.researchUni = info;
      if (this.research.classList.contains('hidden')) this.toggleResearch();
      else this.refreshResearch();
      return;
    }
    // a Moon base's module opens its dialog: what it does; on my base, its workers, switches and a lander's flight home
    const mod = ON_MOON ? this.renderer.customs.at(info.x, info.y) : undefined;
    if (mod && this.modulePanel?.open(mod.kind, mod.x, mod.y, this.ownerLine(info))) {
      this.hideQuery();
      return;
    }
    // Clicking a fire or police station shows its coverage map; clicking elsewhere drops a map view opened that way.
    const id = info.tile & LOMASK;
    const auto: OverlayMode | null = id >= FIRESTBASE && id < FIRESTBASE + 9 ? 'fire' : id >= POLICESTBASE && id < POLICESTBASE + 9 ? 'crime' : null;
    if (auto) {
      if (this.renderer.overlay.mode !== auto) {
        this.setOverlay(auto);
        this.autoOverlay = auto;
      }
    } else if (this.autoOverlay && this.renderer.overlay.mode === this.autoOverlay) {
      this.setOverlay('none');
      this.autoOverlay = null;
    }
    const q = this.query;
    q.replaceChildren(
      el('div', { class: 'qname', text: info.name }),
      el('div', { class: 'qrow', text: `Tile ${info.x}, ${info.y}  #${info.tile}` }),
      // (the Moon's bases have no power to speak of, and their plots are the Moon bases' own: see the claims)
      ...(ON_MOON ? [] : [el('div', { class: `qrow ${info.powered ? 'good' : 'bad'}`, text: info.powered ? '⚡ Powered' : '⚡ Unpowered' })]),
      el('div', { class: 'qrow', text: this.ownerLine(info) }),
      ...(info.zonePop !== undefined
        ? [
            el('div', {
              class: 'qrow',
              text: `${info.zoneKind === 'com' || info.zoneKind === 'ind' ? 'Jobs' : 'Residents'}: ${info.zonePop.toLocaleString('en-US')}`,
            }),
          ]
        : []),
      ...(info.route
        ? [
            el('div', {
              class: `qrow ${info.route === 'ok' ? 'good' : 'bad'}`,
              text:
                info.route === 'ok'
                  ? `${info.routeBy === 'walk' ? '🚶' : info.routeBy === 'bike' ? '🚲' : '🚗'}${info.routeByTrain ? '🚆' : ''} Route to ${info.zoneKind === 'res' ? 'jobs' : 'homes'}`
                  : info.route === 'noRoad'
                    ? '🚗 No road'
                    : info.route === 'noJobs'
                      ? '🚗 No route to jobs'
                      : '🚗 No route to homes',
            }),
          ]
        : []),
      ...(info.elev !== undefined
        ? [
            el('div', {
              class: 'qrow',
              text: ON_MOON
                ? `⛰ ${Math.abs(info.elev).toLocaleString('en-US')} m ${info.elev < 0 ? 'below' : 'above'} the Moon's mean radius` // (no sea)
                : ON_MARS
                  ? `⛰ ${Math.abs(info.elev).toLocaleString('en-US')} m ${info.elev < 0 ? 'below' : 'above'} Mars' datum` // (MOLA's areoid)
                  : info.elev < 0
                    ? `🌊 ${(-info.elev).toLocaleString('en-US')} m below sea level`
                    : `⛰ Elevation: ${info.elev.toLocaleString('en-US')} m`,
            }),
          ]
        : []),
      ...this.plantRow(info),
      ...this.weatherRow(info.x, info.y),
      ...this.turbineRow(info.x, info.y, id, !!info.power),
    );
    if (info.owner) (q.firstElementChild as HTMLElement).style.color = info.owner.color;
    if (id >= CITYHALLBASE && id <= LASTCITYHALL && info.owner && info.owner.id === this.state.me?.id) {
      const rename = el('button', { class: 'btn', type: 'button' }, '✎ Rename city');
      rename.onclick = () => {
        this.hideQuery();
        this.toggleMayor('city');
      };
      q.append(el('div', { class: 'qrow qactions' }, rename));
    }
    // a power line on the Moon: what it's for
    if (ON_MOON && id >= POWERBASE && id <= LASTPOWER)
      q.append(el('div', { class: 'qrow', text: '⚡ Carries power between modules that don’t touch. The bulldozer puts it back in the cargo' }));
    // my spaceport: the launches to the Moon (lunar.ts), packed and sent from its Launch panel
    if (ON_EARTH && info.owner && info.owner.id === this.state.me?.id && this.renderer.customs.at(info.x, info.y)?.kind === 'spaceport') {
      const status = el('div', { class: 'qrow', text: this.moonStatus() });
      const go = el('button', { class: 'btn primary', type: 'button' }, '🚀 Missions');
      go.onclick = () => {
        this.hideQuery();
        this.launchPanel?.toggle();
      };
      q.append(status, el('div', { class: 'qrow qactions' }, go));
      this.actions.askMoonBase();
      this.queryMoonStatus = status;
    } else this.queryMoonStatus = null;
    this.placeQuery();
  }

  /** Whose land a queried tile is (on the Moon: a base's plot, as the claims show it). */
  private ownerLine(info: QueryInfo): string {
    if (ON_MOON) {
      const c = this.state.claims.get(chunkKey(Math.floor(info.x / CHUNK), Math.floor(info.y / CHUNK)));
      return c ? `${c.cityName} — ${c.ownerName}` : 'No base here';
    }
    return info.owner ? `Owner: ${info.owner.cityName ? `${info.owner.cityName} — ` : ''}${info.owner.name}` : 'Unclaimed land';
  }

  /** The spaceport query's Moon line, kept up to date while it shows. */
  private queryMoonStatus: HTMLElement | null = null;
  private moonStatus(): string {
    const b = this.state.myMoonBase,
      why = this.state.cantLaunch;
    if (b?.inFlight[0]) {
      const now = Date.now() + this.state.serverOffset,
        m = b.inFlight[0];
      if (awaitingSite(m, now)) return `🌙 Lander ${m.n} is orbiting the Moon. Pick its plot on the Moon’s page`;
      return m.cx === null
        ? `🚀 Lander ${m.n} reaches the Moon in ${fmtDuration(arrivesAt(m) - now)}`
        : `🚀 Lander ${m.n} lands in ${fmtDuration(m.arriveAt - now)}`;
    }
    if (b?.homeward.length) {
      const h = b.homeward[0],
        now = Date.now() + this.state.serverOffset;
      return `🌊 ${h.crew ? `${h.crew} crew` : 'A lander'} coming home from the Moon, splashdown in ${fmtDuration(h.arriveAt - now)}${why ? ` · ${why}` : ''}`;
    }
    if (b) {
      const v = baseVerdict(b.life, b.stranded, Date.now() + this.state.serverOffset);
      const how = v.level === 'bad' || v.level === 'warn' ? v.text : `🌙 Your Moon base has ${b.crew} crew`;
      return `${how}${why ? ` · ${why}` : ' · ready to launch'}`;
    }
    const sp = this.state.space,
      me = this.state.me?.id,
      now = Date.now() + this.state.serverOffset;
    const f = this.state.flights.find((x) => x.ownerId === me && x.kind !== 'lander' && (flightStage(x, now) === 'up' || MISSIONS[x.kind].crew > 0));
    if (f) return `${MISSIONS[f.kind].emoji} Your ${missionLower(f.kind)} is under way`;
    if (MISSIONS.lander.needs && sp?.done.includes(MISSIONS.lander.needs))
      return why ? `🌙 ${why}` : `🌙 Ready to launch a lander to the Moon (${fmtMoney(LAUNCH_COST)})`;
    const next = MISSION_KINDS.find((k) => k !== 'lander' && !MISSIONS[k].satellite && !sp?.done.includes(k));
    if (!next) return '';
    const cant = sp?.cant[next];
    return cant
      ? `${MISSIONS[next].emoji} Next mission: ${missionLower(next)} · ${cant}`
      : `${MISSIONS[next].emoji} Next mission: ${missionLower(next)} (${fmtMoney(MISSIONS[next].price)})`;
  }
  /** The Moon bases changed: the spaceport's query line follows. */
  refreshMoonStatus(): void {
    if (this.queryMoonStatus?.isConnected) this.queryMoonStatus.textContent = this.moonStatus();
  }

  /** A university: the science it makes, and (for its own mayor) the funding to choose from. */
  /** The university clicked last (its query), shown on top of the research panel until the panel closes. */
  private researchUni: QueryInfo | null = null;
  /** The clicked university in the research panel: whose it is, the science it makes, and (its mayor's) funding. */
  private researchUniRow(info: QueryInfo): HTMLElement {
    const r = info.research!;
    const whose = info.owner ? `${info.owner.cityName ? `${info.owner.cityName} — ` : ''}${info.owner.name}` : '';
    return el('div', { class: 'rs-uni' }, el('strong', { text: `🎓 University${whose ? ` of ${whose}` : ''}` }), ...this.researchRows(info, r));
  }
  private researchRows(info: QueryInfo, r: NonNullable<QueryInfo['research']>): HTMLElement[] {
    const rows: HTMLElement[] = [
      info.powered
        ? el('div', { class: 'qrow' }, sciAmount(r.perHour), ' an hour for the world')
        : el('div', { class: 'qrow', text: 'No science without power' }),
    ];
    if (info.owner?.id !== this.state.me?.id) return rows;
    const buttons = FUNDING_LEVELS.map((f) => {
      const b = el('button', { class: `btn small${f === r.funding ? ' active' : ''}`, type: 'button', 'aria-pressed': String(f === r.funding) }, `${f * 100}%`);
      b.onclick = () => this.net.send({ t: 'fund', x: info.x, y: info.y, funding: f });
      return b;
    });
    rows.push(
      el('div', { class: 'qrow' }, 'Research funding:'),
      el('div', { class: 'qrow qactions rs-funding' }, ...buttons),
      el('div', {
        class: 'qrow muted',
        text: r.funding > 0 ? `${fmtMoney(r.costPerYear)} a year` : 'No research: the university still teaches',
      }),
    );
    return rows;
  }

  /** A power plant: what it makes now, of what it can. */
  private plantRow(info: QueryInfo): HTMLElement[] {
    const p = info.power;
    if (!p) return [];
    const coal = (info.tile & LOMASK) >= COALBASE && (info.tile & LOMASK) <= LASTPOWERPLANT;
    return [
      el('div', {
        class: `qrow ${p.now > 0 ? 'good' : 'bad'}`,
        title: coal ? 'A coal plant burns (and pays for fuel for) only what the grid draws of it' : '',
        text: `🏭 Making ${fmtPowerPair(p.now, p.max)}${p.max > 0 ? ` (${Math.round((p.now / p.max) * 100)}%)` : ''}`,
      }),
      ...(p.he3
        ? [
            el('div', {
              class: `qrow ${he3Out(p.he3) ? 'bad' : ''}`,
              title: `Each fusion plant burns ${fmtHe3(FUSION_BURN_KG_DAY)} of helium 3 a day, and makes nothing without it`,
              text: `⚛ ${he3Out(p.he3) ? HE3_OUT : `Helium 3: ${he3Text(p.he3)}`}`,
            }),
          ]
        : []),
    ];
  }

  /** On a wind turbine or wind farm: what the wind lets it make right now (windShare, the wind the server reads there),
   *  or that it is too calm, and from what wind it turns (`told`: the plant's output is shown already, by plantRow). */
  private turbineRow(x: number, y: number, id: number, told = false): HTMLElement[] {
    if (ON_MOON || ON_MARS) return [];
    const offshore = id >= OFFSHOREBASE && id <= LASTOFFSHORE,
      farm = id >= WINDBASE && id <= LASTWIND;
    const peak = offshore ? OFFSHORE_PEAK : farm ? WIND_PEAK : this.renderer.customs.at(x, y)?.kind === 'windturbine' ? WIND_TURBINE_PEAK : 0;
    const wind = peak ? this.renderer.weather.windAt(x, y) : null;
    if (wind === null) return [];
    const share = windShare(wind, offshore);
    const kmh = Math.round(wind * 3.6),
      needs = Math.ceil(windCutIn(offshore) * 3.6);
    return [
      share > 0
        ? el('div', { class: 'qrow good', text: told ? `🌀 Wind ${kmh} km/h` : `🌀 Wind ${kmh} km/h: making ${fmtPower(Math.round(peak * share))}` })
        : el('div', {
            class: 'qrow bad',
            text: wind > 20 ? `🌀 Storm (${kmh} km/h): shut down to be safe` : `🌀 Too calm (${kmh} km/h): turbines start at ${needs} km/h`,
          }),
    ];
  }

  /** The weather at a tile right now, in words: sky, rain or snow, temperature. (On the Moon or Mars: its day or
   *  night and the ground's temperature.) */
  private weatherRow(x: number, y: number): HTMLElement[] {
    if (ON_MOON) return this.moonSurfaceRow(x, y);
    if (ON_MARS) return this.marsSurfaceRow(x, y);
    const wx = this.renderer.weather;
    const w = wx.at(x, y);
    if (w.temp === null) return [];
    const mmh = precipMmH(w.precip);
    const strength = mmh < 2.5 ? 'Light' : mmh < 7.6 ? 'Moderate' : 'Heavy';
    const sky =
      mmh >= 0.1
        ? w.snow
          ? `❄ ${strength} snow`
          : `🌧 ${strength} rain`
        : w.cloud < 0.1
          ? '☀ Clear'
          : w.cloud < 0.35
            ? '🌤 Mostly clear'
            : w.cloud < 0.65
              ? '⛅ Partly cloudy'
              : w.cloud < 0.9
                ? '🌥 Mostly cloudy'
                : '☁ Overcast';
    const c = Math.round(w.temp);
    const at = wx.validAt;
    const when = at ? new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'now';
    const kmh = Math.round(Math.hypot(w.windU, w.windV) * 3.6);
    const cm = Math.round(w.snowDepth * 100);
    const extra = [cm >= 1 ? `${cm} cm of snow on the ground` : '', kmh >= 5 ? `wind ${kmh} km/h` : ''].filter(Boolean).join(', ');
    return [
      el('div', { class: 'qrow', text: `${sky}, ${c} °C`, title: `Real weather here at ${when}: NOAA GFS forecast` }),
      ...(extra ? [el('div', { class: 'qrow muted', text: extra })] : []),
    ];
  }

  /** The Moon's surface at a tile right now: lunar day or night, the ground's temperature, and
   *  how long until the sun rises or sets (lunarSurface: a model after the LRO Diviner measurements). */
  private moonSurfaceRow(x: number, y: number): HTMLElement[] {
    const { lat, lon } = tileToLonLat(x + 0.5, y + 0.5);
    const m = lunarSurface(lat, lon, sunNow());
    const c = Math.round(m.tempC);
    const days = m.daysToChange < 1 ? `${Math.max(1, Math.round(m.daysToChange * 24))} hours` : `${Math.round(m.daysToChange)} days`;
    const text = m.sunUp ? `☀ Lunar day, ${c} °C` : `🌑 Lunar night, ${c} °C`;
    return [
      el('div', { class: 'qrow', text, title: 'The ground’s temperature: a model after NASA’s LRO Diviner measurements (no air: no weather)' }),
      el('div', { class: 'qrow muted', text: `${m.sunUp ? 'Sunset' : 'Sunrise'} in ${days} (a lunar day is 29.5 Earth days)` }),
    ];
  }

  /** Mars' surface at a tile right now: day or night, a rough temperature of the ground, and the local solar time. */
  private marsSurfaceRow(x: number, y: number): HTMLElement[] {
    const { lat, lon } = tileToLonLat(x + 0.5, y + 0.5);
    const m = marsSurface(lat, lon, sunNow());
    const c = Math.round(m.tempC);
    const hh = Math.floor(m.hour),
      mm = Math.floor((m.hour - hh) * 60);
    return [
      el('div', {
        class: 'qrow',
        text: m.sunUp ? `☀ Martian day, ${c} °C` : `🌑 Martian night, ${c} °C`,
        title: 'The ground’s temperature: a rough model after the rovers’ measurements (no dust storms)',
      }),
      el('div', { class: 'qrow muted', text: `Local time ${hh}:${String(mm).padStart(2, '0')} (a sol is 24 h 40 min)` }),
    ];
  }

  /** Where a plane or ship is going, where from, and what it carries (cargo is cosmetic, the same for everyone). */
  showVehicle(v: NonNullable<ReturnType<Renderer['pickVehicle']>>, cssX: number, cssY: number): void {
    this.queryPos = { x: cssX, y: cssY };
    this.queryPending = false;
    const city = (x: number, y: number): { text: string; color: string } => {
      const { cx, cy } = chunkOf(((Math.round(x) % WORLD_W) + WORLD_W) % WORLD_W, Math.round(y));
      const c = this.state.claims.get(chunkKey(cx, cy));
      return c ? { text: c.cityName ? `${c.cityName} (${c.ownerName})` : c.ownerName, color: c.color } : { text: 'Unknown port', color: '' };
    };
    const row = (label: string, p: { text: string; color: string }) => {
      const r = el('div', { class: 'qrow' }, `${label}: `, el('b', { text: p.text }));
      if (p.color) (r.lastElementChild as HTMLElement).style.color = p.color;
      return r;
    };
    const eta = (progress: number, duration: number): string => {
      const s = Math.max(0, Math.round(((1 - progress) * duration) / 1000));
      return s < 60 ? `${s} s` : `${Math.round(s / 60)} min`;
    };
    const q = this.query;
    if (v.kind === 'plane') {
      const f = v.flight,
        load = flightLoad(f.key);
      q.replaceChildren(
        el('div', { class: 'qname', text: `✈ Flight ${load.flight}` }),
        row('From', city(f.fromX, f.fromY)),
        row('To', city(f.toX, f.toY)),
        el('div', { class: 'qrow', text: `Carrying ${load.passengers} passengers and ${load.freightT} t of ${load.freight}` }),
        el('div', { class: 'qrow muted', text: `Lands in ${eta(f.progress, f.duration)}` }),
      );
    } else {
      const s = v.voyage,
        cargo = shipCargo(s.key);
      q.replaceChildren(
        el('div', { class: 'qname', text: `🚢 ${cargo.kind}` }),
        row('From', city(s.from.x, s.from.y)),
        row('To', city(s.to.x, s.to.y)),
        el('div', { class: 'qrow', text: `Carrying ${cargo.amount.toLocaleString('en-US')} ${cargo.unit} of ${cargo.goods}` }),
        el('div', { class: 'qrow muted', text: `Docks in ${eta(s.progress, s.duration)}` }),
      );
    }
    this.placeQuery();
  }

  private placeQuery(): void {
    const q = this.query;
    q.classList.remove('hidden');
    const pad = 12;
    const w = q.offsetWidth,
      h = q.offsetHeight;
    const x = Math.min(window.innerWidth - w - pad, this.queryPos.x + 14);
    const y = Math.min(window.innerHeight - h - pad, this.queryPos.y + 14);
    q.style.left = `${Math.max(pad, x)}px`;
    q.style.top = `${Math.max(pad, y)}px`;
    if (this.queryTimer) clearTimeout(this.queryTimer);
    this.queryTimer = setTimeout(() => this.hideQuery(), 8000);
  }

  hideQuery(): void {
    this.query.classList.add('hidden');
    if (this.queryTimer) {
      clearTimeout(this.queryTimer);
      this.queryTimer = null;
    }
  }

  /** Close every dialog and the query popover. */
  closePanels(): void {
    this.panels.closeAll();
    this.hideQuery();
  }

  // ---------- minimap ----------
  /** Redraw the corner map (its image changed). */
  refreshMinimap(): void {
    this.miniDirty = true;
    this.scheduleMini();
  }
  private miniScheduled = false;
  private scheduleMini(): void {
    if (this.miniScheduled) return;
    this.miniScheduled = true;
    requestAnimationFrame(() => {
      this.miniScheduled = false;
      if (this.miniDirty) this.drawMini();
    });
  }

  private drawMini(): void {
    this.miniDirty = false;
    const c = this.mini;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = 256,
      cssH = 128;
    if (c.width !== cssW * dpr) {
      c.width = cssW * dpr;
      c.height = cssH * dpr;
    }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.minimap.image, 0, 0, this.minimap.width, this.minimap.height, 0, 0, cssW, cssH);
    // real-time night over the corner map too
    this.renderer.night.update();
    g.imageSmoothingEnabled = true;
    g.drawImage(this.renderer.night.canvas, 0, 0, cssW, cssH);
    g.imageSmoothingEnabled = false;
    const sx = cssW / WORLD_W,
      sy = cssH / WORLD_H;
    // claimed chunks as tiny dots
    for (const cl of this.state.claims.values()) {
      g.fillStyle = withAlpha(cl.color, 0.9);
      g.fillRect(cl.cx * CHUNK * sx, cl.cy * CHUNK * sy, Math.max(1.5, CHUNK * sx), Math.max(1.5, CHUNK * sy));
    }
    // own city
    const mine = this.state.myCentroid();
    if (mine) {
      g.fillStyle = '#fff';
      g.strokeStyle = '#000';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(mine.cx * CHUNK * sx, mine.cy * CHUNK * sy, 3, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    // viewport
    const v = this.renderer.viewRect();
    const x0 = Math.max(0, v.x0 * sx),
      y0 = Math.max(0, v.y0 * sy);
    const x1 = Math.min(cssW, v.x1 * sx),
      y1 = Math.min(cssH, v.y1 * sy);
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 1;
    g.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.max(2, Math.round(x1 - x0) - 1), Math.max(2, Math.round(y1 - y0) - 1));
  }

  // ---------- helpers ----------
  /** (the welcome's own showing and hiding, which follows the game's state: refreshWelcome) */
  private show(e: HTMLElement): void {
    e.classList.remove('hidden');
  }
  private hide(e: HTMLElement): void {
    e.classList.add('hidden');
  }

  /** For claims arriving as a single update: notify when it's ours. */
  onClaimChanged(c: ClaimInfo): void {
    if (this.state.me && c.ownerId === this.state.me.id) this.refreshWelcome();
  }

  /** A chunk was released after its owner went idle (state already dropped it; its buildings stay on the map). */
  onUnclaim(prev: ClaimInfo): void {
    if (this.state.me && prev.ownerId === this.state.me.id && Date.now() - this.abandonedAt > 30_000) {
      this.toast(`Your plot ${prev.cx},${prev.cy} was released after inactivity. Anyone can now claim it with what you built there.`, 'error', TOAST_MS, {
        x: prev.cx * CHUNK + CHUNK / 2,
        y: prev.cy * CHUNK + CHUNK / 2,
      });
    }
  }
}

/** Fold the top bar until it fits its window: first drop the game's name and the world population, then the Discord
 *  label and the city's name too. */
export function fitTopbar(bar: HTMLElement): void {
  bar.classList.remove('compact', 'tight');
  if (bar.scrollWidth <= bar.clientWidth) return;
  bar.classList.add('compact');
  if (bar.scrollWidth > bar.clientWidth) bar.classList.add('tight');
}

/** A city's helium 3 in words: its stock, and how long it lasts its fusion plants. */
function he3Text(h: He3Stats): string {
  const burn = h.plants * FUSION_BURN_KG_DAY;
  return `${fmtHe3(h.kg)} in stock${burn > 0 ? `, lasts ${fmtDays(h.kg / burn)} at ${fmtHe3(burn)} a day` : ''}`;
}
/** Its fusion plants have none left, so they make no power: only its Moon base's landers bring more. */
const he3Out = (h: He3Stats): boolean => h.plants > 0 && h.kg <= 0;
const HE3_OUT = 'Out of helium 3: fly some home from your Moon base';

const fmtDays = (d: number): string =>
  d >= 2 ? `${Math.floor(d)} days` : d >= 1 / 24 ? `${Math.round(d * 24)} h` : `${Math.max(1, Math.round(d * 1440))} min`;

/** The Energy panel's content for a city's power now (CityEnergy: my stats, or any city's from cityHistory): the
 *  in-use meter, the plants table (null without plants) and the facts list (clean share, trade, CO2, last year). */
function energyDetails(e: CityEnergy): { meter: HTMLElement; table: HTMLElement | null; facts: HTMLElement } {
  const sup = e.powerSupply,
    dem = e.powerDemand;
  const money = (n: number): string => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
  const SOURCE: Record<PowerSourceKind, { name: string; peak: number; upkeep: number; clean: boolean; weather?: string }> = {
    coal: { name: 'Coal', peak: COAL_POWER, upkeep: UPKEEP_COAL, clean: false },
    nuclear: { name: 'Nuclear', peak: NUCLEAR_POWER, upkeep: UPKEEP_NUCLEAR, clean: true },
    wind: { name: 'Wind', peak: WIND_PEAK, upkeep: UPKEEP_WIND, clean: true, weather: 'wind' },
    offshore: { name: 'Offshore wind', peak: OFFSHORE_PEAK, upkeep: UPKEEP_OFFSHORE, clean: true, weather: 'wind' },
    solar: { name: 'Solar farms', peak: SOLAR_PEAK, upkeep: UPKEEP_SOLAR, clean: true, weather: 'sun' },
    tidal: { name: 'Tidal', peak: TIDAL_PEAK, upkeep: UPKEEP_TIDAL, clean: true, weather: 'tide' },
    fusion: { name: 'Fusion', peak: FUSION_POWER, upkeep: UPKEEP_FUSION, clean: true },
  };
  const sources = (e.powerSources ?? []).filter((x) => SOURCE[x.kind]);
  // power bought from neighbours' grids is one more source: only what it doesn't cover is short
  const imp = e.powerImported,
    exp = e.powerExported,
    net = e.powerTradeNet,
    all = sup + imp;
  const use = all > 0 ? Math.min(1, dem / all) : dem > 0 ? 1 : 0;
  const short = dem > all;
  const meter = el(
    'div',
    { class: 'en-use' },
    el('div', { class: 'en-use-text' }, el('strong', { text: fmtPower(dem) }), ` of ${fmtPower(all)} in use`),
    el(
      'div',
      { class: 'meter en-meter', role: 'img', 'aria-label': `${Math.round(use * 100)}% in use` },
      el('span', { class: `fill ${short ? 'bad' : ''}`, style: `width:${Math.round(use * 100)}%` }),
    ),
    el('p', {
      class: short ? 'bad' : 'muted',
      text: short ? `⚠ ${fmtPower(dem - all)} short: some zones have no power` : all > 0 ? `${fmtPower(all - dem)} spare` : 'No power plants',
    }),
  );
  const out = !!e.he3 && he3Out(e.he3);
  const rows = sources.map((x) => {
    const d = SOURCE[x.kind],
      most = x.max ?? d.peak * x.count; // (old servers: farms only)
    const stopped = x.kind === 'fusion' && out;
    return el(
      'tr',
      stopped ? { title: HE3_OUT } : {},
      el(
        'td',
        {},
        `${d.name} `,
        stopped
          ? el('span', { class: 'en-tag bad', text: 'no helium 3' })
          : el('span', { class: `en-tag ${d.clean ? 'good' : 'bad'}`, text: d.clean ? 'clean' : 'CO₂' }),
      ),
      el('td', { class: 'num', text: String(x.count) }),
      el('td', {
        class: 'num',
        title: d.weather
          ? `${d.weather === 'sun' ? 'Sunlight' : d.weather === 'tide' ? 'Tidal stream' : 'Wind'} now: ${Math.round((x.mw / Math.max(1, most)) * 100)}% of max`
          : '',
        text: fmtPower(x.mw),
      }),
      el('td', { class: 'num', text: fmtPower(most) }),
      el('td', { class: 'num', text: all > 0 ? `${Math.round((x.mw / all) * 100)}%` : '–' }),
      el('td', { class: 'num', text: money(gameYearAmount(x.upkeep ?? d.upkeep * x.count)) }),
    );
  });
  if (imp > 0)
    rows.push(
      el(
        'tr',
        {},
        el('td', {}, 'Bought ', el('span', { class: 'en-tag', text: 'neighbours' })),
        el('td', { class: 'num', text: '–' }),
        el('td', { class: 'num', text: fmtPower(imp) }),
        el('td', { class: 'num', text: '–' }),
        el('td', { class: 'num', text: `${Math.round((imp / all) * 100)}%` }),
        el('td', { class: 'num', text: money(gameYearAmount(imp * POWER_PRICE_PER_UNIT * 12)) }),
      ),
    );
  const clean = sources.filter((x) => SOURCE[x.kind].clean).reduce((n, x) => n + x.mw, 0);
  const table = rows.length
    ? el(
        'table',
        { class: 'budget-table en-table' },
        el('tr', {}, ...['Plant', 'Count', 'Output', 'Max', 'Share', 'Cost/yr'].map((h) => el('th', { text: h }))),
        ...rows,
      )
    : null;
  const last = e.lastYear;
  const list: [string, string, string?][] = [];
  if (sup > 0) list.push(['Clean', `${Math.round((clean / sup) * 100)}%`]);
  list.push(['Trade', imp || exp ? `buying ${fmtPower(imp)}, selling ${fmtPower(exp)} (${net >= 0 ? '+' : ''}${money(net)} last month)` : 'none']);
  if (e.he3) list.push(out ? ['Helium 3', HE3_OUT, 'bad'] : ['Helium 3', he3Text(e.he3)]);
  const coalCo2 = e.coalCo2 ?? 0;
  if (coalCo2 > 0) list.push(['CO₂', `${fmtMt(coalCo2)} a year from coal`]);
  if (last) list.push([`${last.year}`, `running costs ${money(last.power)}, sold ${money(last.powerSold)}, bought ${money(last.powerBought)}`]);
  const facts = el('dl', { class: 'en-facts' }, ...list.flatMap(([k, v, c]) => [el('dt', { text: k }), el('dd', { text: v, ...(c ? { class: c } : {}) })]));
  return { meter, table, facts };
}
