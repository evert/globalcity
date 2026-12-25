// DOM overlay: top bar, toolbar, RCI, toasts, query popover, welcome/about panels, minimap widget.
import type {
  Budget,
  BudgetYear,
  TaxPart,
  CityEnergy,
  ClaimInfo,
  LeaderboardEntry,
  MonumentEntry,
  QueryInfo,
  ZoneWhy,
  ServerMsg,
  ToolId,
  WorldId,
} from '@globalcity/shared';
import { OVERLAY_INFO, OVERLAY_MODES, viewsOf, type OverlayMode } from './overlays.ts';
import { Panels } from './panels.ts';
import {
  placedKind,
  budgetTotals,
  GOODS,
  PORTBASE,
  LASTPORT,
  shipmentArrives,
  passengerAt,
  shipmentAt,
  type Shipment,
  type PassengerLine,
  TAX_PARTS,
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
  RICH_BONUS,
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
  GROUND_PALETTES,
  SMOG_ALERT_SHARE,
  copy,
} from '@globalcity/shared';
import {
  CHUNK,
  VENUS_SQUARE,
  claimCost,
  chunkLandCount,
  minLandToClaim,
  MILESTONE_BUILDINGS,
  MILESTONE_LADDER,
  milestoneSecret,
  isSeasonal,
  isMilestoneTool,
  nextMilestone,
  type MilestoneBuilding,
  MAX_CHUNKS_PER_PLAYER,
  POWER_PRICE_PER_UNIT,
  fmtPower,
  fmtPowerPair,
  TILE_PX,
  TOOLS,
  TOOL_ORDER,
  PLANT_OUTPUT,
  WEATHER_PLANTS,
  GRAND_CENTRAL,
  WORLD_H,
  WORLD_NAMES,
  WORLD_W,
  chunkOf,
  lonLatToTile,
} from '@globalcity/shared';
import { DISASTERS, DISASTER_KINDS, isDisaster, Disaster, asteroidHits, type WorldStats } from '@globalcity/shared';
import {
  DISCOVERIES,
  ROVER_LAUNCH_MILESTONE,
  DEPOT_MILESTONE,
  discoveryFor,
  discoveryUnlock,
  TIDAL_PEAK,
  UPKEEP_TIDAL,
  toolW,
  toolH,
  type DiscoveryDef,
} from '@globalcity/shared';
import {
  FUSION_POWER,
  UPKEEP_FUSION,
  FUSION_BURN_KG_DAY,
  HELIUM3_MILESTONE,
  TRADE_MILESTONE,
  isTerminal,
  FUSION_MILESTONE,
  VENUS_MILESTONE,
  fmtHe3,
  type He3Stats,
} from '@globalcity/shared';
import { TICK_MS, STEPS_PER_MONTH, START_YEAR, CITY_FREEZE_MS, FARM_MONTH, FARM_YEAR, scienceAt } from '@globalcity/shared';
import {
  CUSTOM_BUILDINGS,
  MARS_PEOPLE,
  MARS_STEPS,
  moduleKind,
  type ModuleId,
  type MarsPeopleStep,
  MARSBASE_MILESTONE,
  MISSION_IND_TAX_BOOST,
  MOONBASE_MILESTONE,
  flightStage,
  isFireStationTile,
  isWorldId,
  type BodyId,
  type ToastOpen,
  BASE_LEVELS,
  type VenusLanderInfo,
} from '@globalcity/shared';
import { fireStationRows } from './firestations.ts';
import { fireSpot, isFireNews } from './firespot.ts';
import { VenusPanel, landedRows } from './venuspanel.ts';
import { MarsPanel } from './marspanel.ts';
import { keepToolsOnScreen, toolGrip } from './toolgrip.ts';
import { gameYard } from './roverhost.ts';
import { RoverYardPanel } from './roveryard.ts';
import { stormAlerts } from './stormalerts.ts';
import { venusOn } from './venussurface.ts';
import { BasePanel, baseCentre, baseVerdict, fmtDuration, LaunchPanel, ModulePanel, MoonHud, MoonToolbar } from './moonui.ts';
import { BaseEnergy } from './baseenergy.ts';
import { basePlotCentre, MoonStats } from './moonstats.ts';
import { VenusStats } from './venusstats.ts';
import { MarsStats } from './marsstats.ts';
import { SurveyPanel, surveyDone } from './marssurvey.ts';
import { nextLander, type LanderSeen } from './venuslanders.ts';
import { moonToolName, paintArtIcon, paintMoonToolIcon } from './moontools.ts';
import { artOf } from './custom.ts';
import { paintLanderIcon } from './venuspaint.ts';
import { venusProgress } from './venusmilestone.ts';
import { fmtCompact, lbSwatch, visitButton, wsTile } from './statsui.ts';
import {
  TECHS,
  rocketArrives,
  FUNDING_LEVELS,
  SCIENCE_MILESTONE,
  techFor,
  techIcon,
  techShown,
  toolHidden,
  techById,
  hasTech,
  techTitle,
  techUnlocksFor,
  isResearched,
  nextTech,
  isSpaceTech,
  estimateText,
  type TechDef,
} from '@globalcity/shared';
import {
  FACILITY_SHOW_WITHOUT,
  PARK_REACH,
  UNIVERSITY_SCHOOL_RANGE,
  PARKS_FROM,
  SCHOOLS_FROM,
  SCHOOL_RANGE,
  type Place,
  type PlayerStats,
} from '@globalcity/shared';
import { CRIME_DRAG, CRIME_TAX_LOSS, crimeBite, crimeLandValueLoss, crimeWord } from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { versioned, type Minimap, type SpriteSheet } from './assets.ts';
import { iconDpr, ToolIcons } from './icons.ts';
import { uiIcon, type UiIcon } from './uiicons.ts';
import { precipMmH } from './weather.ts';
import { PushBell } from './pushbell.ts';
import { lowGraphics, lowGraphicsSwitch, onLowGraphics } from './lowgfx.ts';
import { ResumePart } from './resume.ts';
import { soundSwitch } from './sound.ts';
import { appKind } from './push.ts';
import type { Net } from './net.ts';
import type { Renderer } from './renderer.ts';
import type { Hit } from './hits.ts';
import { flightCard, type FlightCard } from './flightcard.ts';
import { ZONE_TOOLS, type TouchPlan } from './input.ts';
import { NIGHT_REFRESH_MS } from './night.ts';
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
import { worldLink, worldUrl, goToWorld } from './address.ts';
import type { FarmModel } from './farm.ts';
import type { FarmPanel, FarmUi } from './farmui.ts';
import { FARM_DOCK, WORLD_DEFS, type DockItem, type Row } from './worlddefs.ts';
import type { AppState } from './state.ts';
import { addShortcuts, setCockpitKeys } from './keys.ts';
import { MarketPanel } from './marketpanel.ts';
import { TRADE_COLOR } from './tradecraft.ts';
import { PASSENGER_COLOR } from './passengertrain.ts';
import { draggableDialogs } from './draggable.ts';
import { Inbox } from './inbox.ts';
import { goToNews } from './newsgo.ts';
import { AlertTray, type Alert } from './alerts.ts';
import { el } from './dom.ts';

/** Megatonnes of CO2 as a short label: "-3 Mt", "286 Mt", "1.2 Gt". */
const mtLabel = (mt: number): string =>
  (Math.abs(mt) >= 1000 ? copy.common.mtLabel.gt((mt / 1000).toFixed(1)) : copy.common.mtLabel.mt(Math.round(mt))).replace(/^-/, '−');

/** Tabs of the World panel. */
type WorldTab = 'stats' | 'top' | 'monuments';
/** the City history dialog's tabs */
const HISTORY_TABS = ['history', 'energy', 'budget'] as const;
type HistoryTab = (typeof HISTORY_TABS)[number];
const HISTORY_TAB_LABELS: Record<HistoryTab, string> = {
  history: copy.cityPanels.cityHistory.history,
  energy: copy.cityPanels.cityHistory.energy,
  budget: copy.cityPanels.cityHistory.budget,
};

/** Toolbar groups: members share one button with a flyout once two or more of them are unlocked. */
const TOOL_GROUPS: { id: string; name: string; members: ToolId[]; unit?: string }[] = [
  { id: 'roads', name: copy.toolbar.toolGroups.roads.name, members: ['road', 'bikelane'], unit: copy.toolbar.toolGroups.roads.unit },
  { id: 'lines', name: copy.toolbar.toolGroups.lines.name, members: ['wire', 'buried'], unit: copy.toolbar.toolGroups.lines.unit },
  { id: 'fire', name: copy.toolbar.toolGroups.fire.name, members: ['fire', 'helibase'] },
  { id: 'power', name: copy.toolbar.toolGroups.power.name, members: ['coal', 'nuclear', 'windfarm', 'offshore', 'solar', 'tidal', 'fusion'] },
  {
    id: 'education',
    name: copy.toolbar.toolGroups.education.name,
    members: ['school', 'university', 'observatory', 'groundstation', 'moonrockmuseum', 'missioncontrol', 'roveryard'],
  },
  { id: 'ports', name: copy.toolbar.toolGroups.ports.name, members: ['seaport', 'terminal', 'airport', 'spaceport'] },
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

/** The fire view's key for helicopter bases, there only where some stand. */
const HELI_BASE_KEY = { color: '#3ad16b', label: copy.overlays.overlayInfo.fire.legend.helicopterBase.label };

/** ☰'s one item for the dock's my-… buttons: its icon and label, by which the world has. */
const HOME_ITEM: Record<'myCity' | 'myBase' | 'myLanders', readonly [UiIcon, string]> = {
  myCity: ['city', copy.topbar.dock.myCity],
  myBase: ['base', copy.topbar.dock.myBase],
  myLanders: ['landers', copy.topbar.topBar.myLanders],
};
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
    { class: `ms${pct >= 100 ? ' full' : ''}`, title: copy.progress.milestoneCell.milestonesUnlocked(pct) },
    el('b', { text: `${pct}%` }),
    el('span', { class: 'lbms-bar' }, fill),
  );
}

const MONTHS = [
  copy.common.months.jan,
  copy.common.months.feb,
  copy.common.months.mar,
  copy.common.months.apr,
  copy.common.months.may,
  copy.common.months.jun,
  copy.common.months.jul,
  copy.common.months.aug,
  copy.common.months.sep,
  copy.common.months.oct,
  copy.common.months.nov,
  copy.common.months.dec,
];
const WELCOMED_KEY = 'globalcity.welcomed';
/** how many times this browser has opened the game, and whether it has been invited to the Discord yet */
const VISITS_KEY = 'globalcity.visits';
const DISCORD_ASKED_KEY = 'globalcity.discordAsked';
/** The Discord invite (main had it off while its world reset countdown linked the Discord instead). */
const DISCORD_INVITE_ENABLED = true;
const TOAST_DEDUP_MS = 3000;
/** The budget screen's rows under Taxes: where they come from. */
const TAX_PART_LABELS: Record<TaxPart, string> = {
  res: copy.common.taxPartLabels.res,
  com: copy.common.taxPartLabels.com,
  ind: copy.common.taxPartLabels.ind,
  civic: copy.common.taxPartLabels.civic,
  port: copy.common.taxPartLabels.port,
  mission: copy.common.taxPartLabels.mission,
  hall: copy.common.taxPartLabels.hall,
  comms: copy.common.taxPartLabels.comms,
  crime: copy.common.taxPartLabels.crime,
};
const POWER_TRADE_HELP = copy.common.powerTradeHelp;
export const NEIGHBOUR_HELP = copy.common.neighbourHelp;
export const POLICE_HELP = copy.common.policeHelp;
export const TRAFFIC_HELP = copy.common.trafficHelp;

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
  { years: 1, label: copy.cityPanels.graphRanges.year.label },
  { years: 10, label: copy.cityPanels.graphRanges.n10Years.label },
  { years: 100, label: copy.cityPanels.graphRanges.n100Years.label },
  { years: 0, label: copy.cityPanels.graphRanges.max.label },
];
export const GRAPH_RANGE = 100;
/** As a message field: absent for all of it. */
const rangeField = (years: number): { range?: number } => (years ? { range: years } : {});

/** How long a message stays up (news to notice, `big` ones: dispatch.ts BIG_TOAST_MS). */
export const TOAST_MS = 10_000;
export type ToastKind = 'info' | 'error' | 'success';

/** A tab's label with its leading emoji in a span of its own, so narrow screens can drop it (style.css). */
function tabLabel(label: string): (Node | string)[] {
  const m = /^(\p{Extended_Pictographic}\uFE0F?)\s+(.*)$/u.exec(label);
  return m ? [el('span', { class: 'tab-icon', 'aria-hidden': 'true' }, `${m[1]} `), m[2]] : [label];
}

/** A science amount: the number with the unit of science, a microscope ("1,234 🔬"). */
/** World `w`'s planet, for the top bar's world switch and menu. */
function worldIcon(w: WorldId): HTMLCanvasElement {
  const c = uiIcon(WORLD_DEFS[w].icon, 1);
  c.classList.add('ws-ico');
  return c;
}

function sciAmount(v: number): HTMLSpanElement {
  return el('span', { class: 'sci', title: copy.common.sciAmount.science }, `${Math.round(v).toLocaleString('en-US')} 🔬`);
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

/** The Android app's page on Google Play (phone menu, about panel). */
const ANDROID_APP_URL = 'https://play.google.com/store/apps/details?id=com.evertpot.globalcity';

/** A text whose words in [brackets] are a link, in parts. */
const linked = (text: string, link: (words: string) => HTMLElement): (string | HTMLElement)[] =>
  text.split(/\[([^\]]*)\]/).map((part, i) => (i % 2 ? link(part) : part));

export function fmtMoney(n: number): string {
  const s = Math.abs(Math.round(n)).toLocaleString('en-US');
  return (n < 0 ? '-$' : '$') + s;
}
export function fmtDate(year: number, month: number): string {
  return `${MONTHS[((month % 12) + 12) % 12]} ${year}`;
}

/** The touch bar's button: what tool `id` does (on the Moon: `moon`). */
const touchVerb = (id: ToolId, moon: boolean): string =>
  id !== 'bulldozer' ? copy.toolbar.touchVerb.build : moon ? moonToolName(id) : copy.toolbar.touchVerb.bulldoze;

/** Paints a Mars module's art as a milestone's icon. */
const marsModuleArt = (id: ModuleId): ((c: HTMLCanvasElement) => void) => {
  const kind = moduleKind(id),
    art = artOf(kind, 'mars');
  const image = art !== kind ? art : (CUSTOM_BUILDINGS[kind]?.image.match(/([^/]+)\.png$/)?.[1] ?? kind);
  return (c) => paintArtIcon(c, image, 72);
};
const isSeaport = (id: number): boolean => id >= PORTBASE && id <= LASTPORT;

export class UI {
  readonly root: HTMLElement;
  /** every dialog: one way to open and close them (panels.ts) */
  readonly panels = new Panels();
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
  /** the dock (bottom centre, desktop): My city, Budget, Market, Missions, Milestones, Research, World stats */
  private dock!: HTMLElement;
  /** the dock's first button: fly to my city (☰'s homeItem on phones, which have no dock) */
  private homeBtn!: HTMLButtonElement;
  private worldBtn!: HTMLButtonElement;
  /** on the Moon: my base and the Moon's stats in their place */
  private myBaseBtn!: HTMLButtonElement;
  private moonStatsBtn!: HTMLButtonElement;
  /** on Venus: my landers, the mission's panel and the stats in their place */
  private landersBtn!: HTMLButtonElement;
  private venusBtn!: HTMLButtonElement;
  /** on Mars: my rover's panel, and my rover */
  private marsBtn!: HTMLButtonElement;
  private venusStatsBtn!: HTMLButtonElement;
  private marsStatsBtn!: HTMLButtonElement;
  private missionsBtn!: HTMLButtonElement;
  private marketBtn!: HTMLButtonElement;
  private marketItem!: HTMLButtonElement;
  /** what needs the mayor now: the pill beside the 🔔 (alerts.ts) */
  private alerts!: AlertTray;
  private toolButtons = new Map<ToolId, HTMLButtonElement>();
  private toolGroups: ToolGroupUi[] = [];
  private openGroup: ToolGroupUi | null = null;
  icons!: ToolIcons;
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
  resume!: ResumePart;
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
  /** on the Moon: the dock's Base (my base's panel, in the Budget's place) */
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
  private budgetItem!: HTMLButtonElement;
  /** ☰'s My city, My base, My landers or My rover, whichever the dock has (refreshDock) */
  private homeItem!: HTMLButtonElement;
  private baseItem!: HTMLButtonElement;
  private missionsItem!: HTMLButtonElement;
  private worldItem!: HTMLButtonElement;
  private moonStatsItem!: HTMLButtonElement;
  private venusItem!: HTMLButtonElement;
  private marsItem!: HTMLButtonElement;
  private venusStatsItem!: HTMLButtonElement;
  private marsStatsItem!: HTMLButtonElement;
  private menuBtn!: HTMLButtonElement;
  /** each of the dock's buttons and its ☰ item (homeItem for the my-… ones), and the order they're in now */
  private dockEls!: Record<DockItem, readonly [HTMLButtonElement, HTMLButtonElement]>;
  private dockOrder = '';
  private research!: HTMLElement;
  private researchBody!: HTMLElement;
  /** the 🔔: a push notification when a technology is researched */
  private researchBell!: PushBell;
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
  private welcome!: HTMLElement;
  private welcomeStatus!: HTMLElement;
  private welcomeDismissed = false;
  /** back to the Earth, from another world */
  private readonly backBtn = worldLink(
    el('a', { class: 'btn primary hidden', id: 'backBtn', title: copy.common.ui.backEarth }, worldIcon('earth'), copy.common.ui.backToEarthButton),
    'earth',
  );
  /** A link straight to world `w` (my city, my base); a plain click goes there in this page, then `after`. */
  private worldOpt(w: WorldId, cls: string, title?: string, after?: () => void): HTMLAnchorElement {
    const a = el(
      'a',
      { class: cls, href: worldUrl(w), 'data-world': w, ...(title ? { title } : {}) },
      worldIcon(w),
      el('span', { class: 'ws-name', text: WORLD_NAMES[w] }),
    );
    a.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      after?.();
      if (w !== this.state.here.world) goToWorld(w, true);
    });
    return a;
  }
  /** From two worlds on: the world on the screen, and a menu of every world open to my city. */
  private readonly worldMenuBtn = el('button', {
    class: 'btn world-menu-btn hidden',
    id: 'worldMenuBtn',
    type: 'button',
    title: copy.topbar.worldSwitch.worlds,
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    'aria-controls': 'worldMenu',
  });
  private readonly worldMenu = el('div', { id: 'worldMenu', class: 'panel hidden', role: 'menu', 'aria-label': copy.topbar.worldSwitch.worlds });
  private worldMenuKey = '';
  /** closes the worlds menu; false when it was closed */
  private closeWorldMenu(focusBtn = false): boolean {
    if (this.worldMenu.classList.contains('hidden')) return false;
    this.worldMenu.classList.add('hidden');
    this.worldMenuBtn.setAttribute('aria-expanded', 'false');
    if (focusBtn) this.worldMenuBtn.focus();
    return true;
  }
  private openWorldMenu(focusFirst: boolean): void {
    // just under the top bar (however many rows it wraps to on a phone), lined up with the button, on the screen
    const r = this.worldMenuBtn.getBoundingClientRect(),
      bar = this.worldMenuBtn.closest('#topbar')?.getBoundingClientRect();
    this.worldMenu.classList.remove('hidden');
    this.worldMenuBtn.setAttribute('aria-expanded', 'true');
    const w = this.worldMenu.offsetWidth;
    this.worldMenu.style.top = `${Math.round(bar?.bottom ?? r.bottom) + 6}px`;
    this.worldMenu.style.left = `${Math.round(Math.max(8, Math.min(r.left, innerWidth - w - 8)))}px`;
    const items = [...this.worldMenu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    if (focusFirst) (items.find((a) => a.classList.contains('on')) ?? items[0])?.focus();
  }
  private bindWorldMenu(): void {
    // (from the keyboard, Enter or Space: into the menu, on the world on the screen)
    this.worldMenuBtn.onclick = (e) => (this.closeWorldMenu() ? undefined : this.openWorldMenu(e.detail === 0));
    this.worldMenuBtn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      this.openWorldMenu(true);
    });
    // (a menu's keys: up and down, Home and End, Escape back to the button, Tab away closes it)
    this.worldMenu.addEventListener('keydown', (e) => {
      const items = [...this.worldMenu.querySelectorAll<HTMLElement>('[role="menuitem"]')],
        i = items.indexOf(document.activeElement as HTMLElement);
      const to = (j: number): void => {
        e.preventDefault();
        e.stopPropagation();
        items[(j + items.length) % items.length]?.focus();
      };
      if (e.key === 'ArrowDown') to(i + 1);
      else if (e.key === 'ArrowUp') to(i - 1);
      else if (e.key === 'Home') to(0);
      else if (e.key === 'End') to(items.length - 1);
      else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.closeWorldMenu(true);
      } else if (e.key === 'Tab') this.closeWorldMenu();
    });
    document.addEventListener('pointerdown', (e) => {
      if (!this.worldMenu.contains(e.target as Node) && !this.worldMenuBtn.contains(e.target as Node)) this.closeWorldMenu();
    });
  }
  private refreshWorldSwitch(): void {
    const open = this.state.openWorlds(),
      here = this.state.here.world;
    // (two or more worlds open: the menu, Earth and Moon alike — Dec 21, the user)
    const menu = open.length >= 2;
    this.worldMenuBtn.classList.toggle('hidden', !menu);
    if (!menu) this.closeWorldMenu();
    const key = menu ? `${here}:${open.join()}` : '';
    if (key !== this.worldMenuKey) {
      this.worldMenuKey = key;
      this.worldMenuBtn.setAttribute('aria-label', WORLD_NAMES[here]);
      this.worldMenuBtn.replaceChildren(
        worldIcon(here),
        el('span', { class: 'ws-name', text: WORLD_NAMES[here] }),
        el('span', { class: 'ws-caret', 'aria-hidden': 'true', text: '▾' }),
      );
      const titles: Partial<Record<WorldId, string>> = {
        earth: copy.topbar.worldSwitch.yourCityOnEarth,
        moon: copy.topbar.worldSwitch.yourBaseOnMoon,
      };
      this.worldMenu.replaceChildren(
        ...open.map((w) => {
          const a = this.worldOpt(w, 'btn wm-opt', titles[w], () => this.closeWorldMenu());
          a.setAttribute('role', 'menuitem');
          if (w === here) {
            a.classList.add('on');
            a.setAttribute('aria-current', 'page');
          }
          return a;
        }),
      );
    }
    // (from another world with the menu there, that is the way back)
    this.backBtn.classList.toggle('hidden', menu || this.state.here.def.home === 'city');
  }
  /** Another world is on the screen: its tools and buttons, and nothing left open of the last one's map. */
  private newWorld(): void {
    this.closePanels();
    this.setOverlay('none');
    this.fireCycle = this.powerCycle = 0;
    this.landerSeen = { n: 0, newest: 0 };
    this.root.dataset.home = this.state.here.def.home ?? 'none'; // (style.css: what shows only where a city can be)
    this.refreshViews();
    this.refreshWorldSwitch();
    this.refreshPopulation();
    this.refreshDock();
    this.refreshAlerts();
    this.refreshClaimButtons();
    this.overlayTileMode = null;
    this.refreshOverlayMode();
    this.measureOverlay();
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
    draggableDialogs(this.root); // move them by their title on a desktop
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
    this.root.dataset.home = this.state.here.def.home ?? 'none';
    this.refreshAll();
    this.measureOverlay();
    window.addEventListener('resize', () => this.measureOverlay());
    // (a toolbar comes and goes: hidden in space, and till there is a city or a base; so do the map's buttons, a base's
    // supplies, the minimap and the dock, round the panels on the right)
    const bars = new ResizeObserver(() => this.measureOverlay());
    for (const e of this.root.querySelectorAll('#toolbar, #moonToolbar, #overlays, #farmViews, #moonHud, #miniwrap, #rci, #dock')) bars.observe(e);
  }

  // ---------- construction ----------
  private buildTopBar(): void {
    this.funds = el('span', { class: 'val', text: '$0' });
    this.pop = el('span', { class: 'val', text: '0' });
    this.date = el('span', { class: 'val', text: fmtDate(this.state.time.year, this.state.time.month) });
    this.online = el('span', { class: 'val', text: '0' });
    this.worldPop = el('span', { class: 'val', text: '0' });
    this.status = el('span', { id: 'status', class: 'status', text: copy.topbar.topBar.connecting });
    this.nameBtn = el('button', { class: 'btn ghost', id: 'nameBtn', title: copy.topbar.topBar.youMayorRenameYourselfOr }, '…');
    this.nameBtn.onclick = () => this.toggleMayor('mayor');
    this.cityNameBtn = el('button', { class: 'btn ghost city hidden', id: 'cityNameBtn', title: copy.topbar.topBar.yourCityClickRename }, '');
    this.cityNameBtn.onclick = () => this.toggleMayor('city');
    this.plots = el('span', { class: 'val', text: `0/${MAX_CHUNKS_PER_PLAYER}` });
    this.plotsStat = el(
      'div',
      { class: 'stat hidden', id: 'plots', title: copy.topbar.topBar.plotsClaimed(MAX_CHUNKS_PER_PLAYER) },
      el('span', { class: 'ico' }, copy.topbar.topBar.plots),
      this.plots,
    );
    this.claimBtn = el('button', { class: 'btn primary hidden', id: 'claimBtn' }, copy.topbar.topBar.claimThisPlot);
    this.claimBtn.onclick = () => (this.state.farming ? this.farmUi?.buyLot() : this.startAs === 'farm' ? this.farmCenter() : this.claimCenter());
    this.findBtn = el('button', { class: 'btn hidden', id: 'findBtn', title: copy.topbar.topBar.findRandomFreePlotSomewhere }, copy.topbar.topBar.findFreePlot);
    this.findBtn.onclick = () => this.findRandom();
    // the dock (desktop; on phones the same go under ☰): each shows once it means something for this city
    const dockBtn = (id: string, ico: UiIcon, label: string, title: string, run: () => void): HTMLButtonElement => {
      const b = el('button', { class: 'dock-btn hidden', id, type: 'button', title }, uiIcon(ico, 1.5), el('span', { class: 'dock-label' }, label));
      b.onclick = run;
      return b;
    };
    // (on the Moon: my base and the Moon's in place of my city and the world's)
    this.homeBtn = dockBtn('homeBtn', 'city', copy.topbar.topBar.myCity, copy.topbar.topBar.flyYourCity, () => this.toCity());
    this.farmBtn = dockBtn('farmBtn', 'farm', copy.farm.bar.myFarm, copy.farm.bar.myFarm, () => this.farmUi?.enter());
    this.myBaseBtn = dockBtn('myBaseBtn', 'base', copy.topbar.topBar.myBase, copy.topbar.topBar.flyYourMoonBase, () => goToWorld('moon', true));
    this.worldBtn = dockBtn('worldBtn', 'world', copy.topbar.topBar.worldStats, copy.topbar.topBar.worldStatsHelp, () => this.toggleWorld());
    this.moonStatsBtn = dockBtn('moonStatsBtn', 'moon', copy.topbar.topBar.moonStats, copy.topbar.topBar.moonStatsHelp, () => this.moon.stats.toggle());
    // (on Venus: my landers, the mission's panel and its stats)
    this.landersBtn = dockBtn('landersBtn', 'landers', copy.topbar.topBar.myLanders, copy.topbar.topBar.flyYourLanders, () => this.toNextLander());
    this.venusBtn = dockBtn('venusBtn', 'orbiter', copy.worlds.worldNames.venus, copy.topbar.topBar.venusPanel, () => this.venus.toggle());
    // (on Mars: my rover's panel, which flies to my rover too)
    this.marsBtn = dockBtn('marsBtn', 'rover', copy.marsRover.panel.dock, copy.marsRover.panel.dockHelp, () => this.openRover());
    this.venusStatsBtn = dockBtn('venusStatsBtn', 'venusstats', copy.topbar.topBar.venusStats, copy.topbar.topBar.venusStatsHelp, () =>
      this.venusStats.toggle(),
    );
    this.marsStatsBtn = dockBtn('marsStatsBtn', 'mars', copy.topbar.topBar.marsStats, copy.topbar.topBar.marsStatsHelp, () => this.marsStats.toggle());
    this.msBtn = dockBtn('msBtn', 'milestones', copy.topbar.topBar.milestones, copy.topbar.topBar.milestonesSpecialBuildingsYourCity, () =>
      this.toggleMilestones(),
    );
    this.researchBtn = dockBtn('researchBtn', 'research', copy.topbar.topBar.research, copy.topbar.topBar.researchWorldsUniversitiesUnlockBike, () =>
      this.toggleResearch(),
    );
    this.budgetBtn = dockBtn('budgetBtn', 'budget', copy.topbar.topBar.budget, copy.topbar.topBar.budgetWhatYourCityEarns, () => this.toggleBudget());
    this.marketBtn = dockBtn('marketBtn', 'market', copy.market.title, copy.market.title, () => this.market.toggle());
    // (on the Moon: my base's panel in the Budget's place; its title says how the base is doing, refreshDock)
    this.baseBtn = dockBtn('baseBtn', 'control', copy.topbar.topBar.base, copy.topbar.topBar.yourMoonBase, () => {
      this.moon.base.toggle();
      // (opened: the map on the base, Dec 21, the user)
      const w = this.state.here.world;
      if ((w === 'moon' || w === 'mars') && !this.moon.base.root.classList.contains('hidden')) goToWorld(w, true);
    });
    this.missionsBtn = dockBtn('missionsBtn', 'missions', copy.topbar.topBar.missions, copy.topbar.topBar.missionsLaunchFromYourSpaceport, () =>
      this.launchPanel.toggle(),
    );
    // (my farm's own, while I play it: FARM_DOCK)
    const farmPanel = (p: FarmPanel) => (): void => this.farmUi?.toggle(p);
    const F = copy.farm.bar;
    this.farmPanelBtns = {
      budget: dockBtn('farmBudgetBtn', 'budget', copy.topbar.topBar.budget, copy.topbar.topBar.budget, farmPanel('budget')),
      market: dockBtn('farmMarketBtn', 'market', copy.market.title, copy.market.title, farmPanel('market')),
      cows: dockBtn('cowsBtn', 'cow', F.cows, F.cows, farmPanel('cows')),
      tractors: dockBtn('tractorsBtn', 'tractor', F.tractors, F.tractors, farmPanel('tractors')),
    };
    this.dock = el(
      'nav',
      { id: 'dock', class: 'panel', 'aria-label': copy.topbar.topBar.city },
      // (each world's in its own order: WORLD_DEFS dock, refreshDock)
      this.marsBtn,
      this.homeBtn,
      this.farmBtn,
      this.myBaseBtn,
      this.landersBtn,
      this.msBtn,
      this.researchBtn,
      this.budgetBtn,
      this.marketBtn,
      this.baseBtn,
      this.venusBtn,
      this.missionsBtn,
      this.worldBtn,
      this.moonStatsBtn,
      this.venusStatsBtn,
      this.marsStatsBtn,
      ...Object.values(this.farmPanelBtns),
    );
    this.alerts = new AlertTray(this.panels);
    const discordBtn = discordLink('', 'btn ghost discord-btn');
    discordBtn.append(discordIcon(), el('span', { class: 'discord-label' }, copy.topbar.topBar.discord));
    discordBtn.setAttribute('aria-label', copy.topbar.topBar.globalcityDiscord);
    discordBtn.title = copy.topbar.topBar.joinGlobalcityDiscord;
    this.inbox = new Inbox(
      this.panels,
      (m) => this.net.send(m),
      (msg, what, at) => this.openNews(msg, what, at),
    );
    const aboutBtn = el('button', { class: 'btn ghost round', id: 'aboutBtn', title: copy.topbar.topBar.aboutAttribution }, 'ⓘ');
    aboutBtn.onclick = () => this.panels.toggle(this.about);
    const fundsStat = el(
      'div',
      { class: 'stat clickable', id: 'fundsStat', title: copy.topbar.topBar.fundsClickForBudget },
      el('span', { class: 'ico' }, '💵'),
      this.funds,
    );
    fundsStat.onclick = () => this.toggleBudget();
    // phones: the dock's World, Milestones, Research, Budget and Missions are under one menu instead
    const menuBtn = (this.menuBtn = el(
      'button',
      {
        class: 'btn',
        id: 'menuBtn',
        type: 'button',
        title: copy.topbar.topBar.menu,
        'aria-label': copy.topbar.topBar.menu,
        'aria-expanded': 'false',
        'aria-controls': 'topMenu',
      },
      uiIcon('menu', 1),
    ));
    const item = (ico: UiIcon, label: string, open: () => void): HTMLButtonElement => {
      const b = el('button', { class: 'btn', type: 'button', role: 'menuitem' }, uiIcon(ico, 1), label);
      b.onclick = () => {
        closeMenu();
        open();
      };
      return b;
    };
    const farmItems = {
      budget: item('budget', copy.topbar.topBar.budget, farmPanel('budget')),
      market: item('market', copy.market.title, farmPanel('market')),
      cows: item('cow', F.cows, farmPanel('cows')),
      tractors: item('tractor', F.tractors, farmPanel('tractors')),
    };
    const topMenu = el(
      'div',
      { id: 'topMenu', class: 'panel hidden', role: 'menu' },
      el('div', { class: 'menu-brand' }, copy.topbar.topBar.globalcity), // the top bar has no room for the name on phones
      (this.marsItem = item('rover', copy.marsRover.panel.dock, () => this.openRover())),
      (this.homeItem = item('city', copy.topbar.topBar.myCity, () => this.goHome())),
      (this.farmItem = item('farm', copy.farm.bar.myFarm, () => this.farmUi?.enter())),
      (this.msItem = item('milestones', copy.topbar.topBar.milestones, () => this.toggleMilestones())),
      (this.researchItem = item('research', copy.topbar.topBar.research, () => this.toggleResearch())),
      (this.budgetItem = item('budget', copy.topbar.topBar.budget, () => this.toggleBudget())),
      (this.marketItem = item('market', copy.market.title, () => this.market.toggle())),
      (this.baseItem = item('control', copy.topbar.topBar.base, () => this.moon.base.toggle())),
      (this.venusItem = item('orbiter', copy.worlds.worldNames.venus, () => this.venus.toggle())),
      (this.missionsItem = item('missions', copy.topbar.topBar.missions, () => this.launchPanel.toggle())),
      (this.worldItem = item('world', copy.topbar.topBar.worldStats, () => this.toggleWorld())),
      (this.moonStatsItem = item('moon', copy.topbar.topBar.moonStats, () => this.moon.stats.toggle())),
      (this.venusStatsItem = item('venusstats', copy.topbar.topBar.venusStats, () => this.venusStats.toggle())),
      (this.marsStatsItem = item('mars', copy.topbar.topBar.marsStats, () => this.marsStats.toggle())),
      ...Object.values(farmItems),
    ); // (each shown, and put in its world's order, by refreshDock)
    this.dockEls = {
      myCity: [this.homeBtn, this.homeItem],
      farm: [this.farmBtn, this.farmItem],
      myBase: [this.myBaseBtn, this.homeItem],
      myLanders: [this.landersBtn, this.homeItem],
      milestones: [this.msBtn, this.msItem],
      research: [this.researchBtn, this.researchItem],
      budget: [this.budgetBtn, this.budgetItem],
      market: [this.marketBtn, this.marketItem],
      farmBudget: [this.farmPanelBtns.budget, farmItems.budget],
      farmMarket: [this.farmPanelBtns.market, farmItems.market],
      cows: [this.farmPanelBtns.cows, farmItems.cows],
      tractors: [this.farmPanelBtns.tractors, farmItems.tractors],
      base: [this.baseBtn, this.baseItem],
      venus: [this.venusBtn, this.venusItem],
      rover: [this.marsBtn, this.marsItem],
      missions: [this.missionsBtn, this.missionsItem],
      worldStats: [this.worldBtn, this.worldItem],
      moonStats: [this.moonStatsBtn, this.moonStatsItem],
      venusStats: [this.venusStatsBtn, this.venusStatsItem],
      marsStats: [this.marsStatsBtn, this.marsStatsItem],
    };
    if (appKind() === 'android') {
      const app = el(
        'a',
        { class: 'btn', id: 'androidAppItem', role: 'menuitem', href: ANDROID_APP_URL, target: '_blank', rel: 'noopener' },
        uiIcon('phone', 1),
        copy.topbar.topBar.androidApp,
      );
      app.onclick = () => void closeMenu();
      topMenu.append(app);
    }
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
    document.addEventListener('pointerdown', (e) => {
      if (!topMenu.contains(e.target as Node) && !menuBtn.contains(e.target as Node)) closeMenu();
    });
    const bar = el(
      'div',
      { id: 'topbar' },
      menuBtn, // phones only, first
      el('div', { class: 'brand' }, copy.topbar.topBar.globalcity),
      fundsStat,
      el('div', { class: 'stat', id: 'popStat', title: copy.topbar.topBar.population }, el('span', { class: 'ico' }, '👥'), this.pop),
      (this.dateStat = el(
        'div',
        { class: 'stat clickable', title: copy.topbar.topBar.gameDate, role: 'button', tabindex: '0' },
        el('span', { class: 'ico' }, '📅'),
        this.date,
      )),
      el('div', { class: 'stat', title: copy.topbar.topBar.playersOnline }, el('span', { class: 'ico online-dot' }, '●'), this.online),
      (this.worldPopStat = el(
        'div',
        {
          class: 'stat world-pop clickable',
          title: copy.topbar.topBar.worldPopulation,
          role: 'button',
          tabindex: '0',
        },
        (this.worldPopIco = el('span', { class: 'ico' }, '🌍')),
        this.worldPop,
      )),
      this.plotsStat,
      this.claimBtn,
      this.findBtn,
      el('div', { class: 'spacer' }),
      this.status,
      this.cityNameBtn,
      this.nameBtn,
      this.worldMenuBtn,
      this.backBtn,
      el('div', { class: 'bar-group' }, this.alerts.button, this.inbox.button), // (they wrap together on phones)
      discordBtn,
      aboutBtn,
    );
    this.offline = el('div', { id: 'offline', class: 'hidden', 'data-cockpit': '' }, copy.topbar.topBar.connectingServer);
    this.root.append(bar, topMenu, this.worldMenu, this.alerts.panel, this.inbox.panel, this.dock, this.offline);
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
    const topbar = this.root.querySelector<HTMLElement>('#topbar');
    // (the one showing: the Moon has its own)
    const tb = [...this.root.querySelectorAll<HTMLElement>('#toolbar, #moonToolbar, #farmToolbar')]
        .map((e) => e.getBoundingClientRect())
        .find((b) => b.width > 0),
      hb = topbar?.getBoundingClientRect();
    // the toolbar sits along the left edge on desktop, along the bottom on phones
    const left = tb && tb.width > 0 && tb.top < window.innerHeight / 2 && tb.right < window.innerWidth / 2 ? tb.right : 0;
    const top = hb && hb.height > 0 ? hb.bottom : 0;
    this.renderer.overlayInset = { left, top };
    this.root.style.setProperty('--overlay-top', `${top + 8}px`);
    // phones: the toolbar along the bottom edge
    const bottom = tb && tb.width > 0 && tb.top > window.innerHeight / 2 ? Math.max(0, window.innerHeight - tb.top) : 0;
    this.root.style.setProperty('--overlay-bottom', `${bottom}px`);
    keepToolsOnScreen();
    this.measureRight();
  }
  /** The room down the right edge for the panels there (Mars' machine, Venus' landers, a base's; style.css): under
   *  the map's buttons in the top corner (--right-top), over what is in the bottom corner (--right-bottom: a base's
   *  supplies, the minimap, the dock where it reaches across). */
  private measureRight(): void {
    const COL = 410; // (a panel's width, and the gap)
    const shown = (sel: string): DOMRect | null => {
      const r = this.root.querySelector<HTMLElement>(sel)?.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0 ? r : null;
    };
    const hb = shown('#topbar'),
      ov = shown('#overlays') ?? shown('#farmViews');
    const top = Math.max(hb ? hb.bottom + 8 : 8, ov && ov.right > innerWidth - COL ? ov.bottom + 6 : 0);
    const below = ['#moonHud', '#miniwrap', '#rci', '#dock']
      .map(shown)
      .filter((r): r is DOMRect => !!r && r.right > innerWidth - COL && r.top > innerHeight / 2);
    const bottom = below.length ? innerHeight - Math.min(...below.map((r) => r.top)) + 8 : 8;
    this.root.style.setProperty('--right-top', `${Math.round(top)}px`);
    this.root.style.setProperty('--right-bottom', `${Math.round(bottom)}px`);
  }

  private buildToolbar(): void {
    const bar = el('div', { id: 'toolbar' });
    for (const id of TOOL_ORDER) {
      const t = TOOLS[id];
      const icon = el('canvas', { class: 'icon' });
      this.icons.paint(icon, id, TOOL_ICON_PX, TOOL_ICON_OPTS);
      const cost = t.cost ? priceLabel(id) : copy.toolbar.toolbar.free;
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
    document.addEventListener('pointerdown', (e) => {
      const g = this.openGroup;
      if (g && !g.flyout.contains(e.target as Node) && !g.head.contains(e.target as Node)) this.closeToolGroup();
    });
    window.addEventListener('resize', () => this.closeToolGroup());
    toolGrip(bar, () => this.measureOverlay());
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
      { once: true },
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
    if (r.top < vh - 120 && !matchMedia('(max-width: 760px)').matches) {
      // toolbar down the side: open to the right (moved over to the right half: to the left)
      const left = r.right < vw / 2 ? r.right + 6 : r.left - f.width - 6;
      g.flyout.style.left = `${Math.round(left)}px`;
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
    return this.techLock(techFor(id)!);
  }
  private techLock(t: TechDef): { label: string; text: string } {
    const sci = this.state.science;
    const pct = sci ? Math.floor(Math.min(99, (sci.pool / t.cost) * 100)) : 0;
    const est = sci ? estimateText(t.cost, sci) : copy.toolbar.researchLock.unknown;
    return {
      label: `🔬 ${pct}%`,
      text: copy.toolbar.researchLock.needsWhichWorldsUniversitiesResearching(
        t.name.toLowerCase(),
        t.year,
        pct,
        est === 'researched',
        est,
        this.state.stats?.unlocked?.includes('university'),
      ),
    };
  }

  /** Group members share one button once two or more are on show (locked ones too: they wait in the flyout with
   *  their lock); otherwise they sit in the bar as before. */
  private layoutToolGroups(): void {
    for (const g of this.toolGroups) {
      const visible = g.def.members.filter((id) => !this.toolButtons.get(id)!.classList.contains('hidden'));
      // (until the city's stats come, nothing counts as usable: the group shows its first member)
      const usable = this.state.stats ? visible.filter((id) => this.toolUnlocked(id)) : [];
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
      g.cost.textContent = active ? priceLabel(cur) : `${visible.length} ${g.def.unit ?? copy.toolbar.toolGroups.unit}`;
      g.head.title = copy.toolbar.layoutToolGroups.text(
        g.def.name,
        visible.map((id) => copy.toolbar.layoutToolGroups.tool(TOOLS[id].name, TOOLS[id].hotkey.toUpperCase(), this.toolUnlocked(id))).join(', '),
      );
      if (g.shown !== cur) {
        g.shown = cur;
        this.icons.paint(g.icon, cur, TOOL_ICON_PX, TOOL_ICON_OPTS);
      }
    }
  }

  /** The facilities line: homes with a school and with a park nearby, while many go without (FACILITY_SHOW_WITHOUT). */
  private refreshFacilities(f: PlayerStats['facilities']): void {
    // each part only while residents expect it and more than FACILITY_SHOW_WITHOUT of homes go without
    const pct = (x: number): string => `${Math.round(x * 100)}%`;
    const felt = (share: number, strength: number): boolean => strength > 0 && 1 - share > FACILITY_SHOW_WITHOUT;
    const school = !!f && felt(f.school, f.schoolStrength),
      park = !!f && felt(f.park, f.parkStrength);
    this.facilityText.classList.toggle('hidden', !school && !park);
    if (!f || (!school && !park)) return;
    // (shown only once it is out of hand: red)
    const part = (icon: string, share: number): HTMLElement => el('span', { class: 'bad' }, `${icon} ${pct(share)}`);
    this.facilityText.replaceChildren(
      ...(school ? [part('🏫', f.school)] : []),
      ...(school && park ? [' · '] : []),
      ...(park ? [part('🌳', f.park)] : []),
      copy.toolbar.facilities.homes,
    );
    const state = (strength: number, from: number): string =>
      strength <= 0
        ? copy.toolbar.facilities.residentsExpectOneFromPeople(from)
        : strength >= 1
          ? copy.toolbar.facilities.residentsExpectOne
          : copy.toolbar.facilities.residentsStartExpectOne(pct(strength));
    this.facilityText.title = copy.toolbar.facilities.homesWithPoweredSchool(
      SCHOOL_RANGE,
      UNIVERSITY_SCHOOL_RANGE,
      pct(f.school),
      state(f.schoolStrength, SCHOOLS_FROM),
      PARK_REACH,
      pct(f.park),
      state(f.parkStrength, PARKS_FROM),
    );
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
    this.crimeText = el('span', { class: 'crime bad hidden', id: 'crime', title: POLICE_HELP }, copy.topbar.rci.crime);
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
      title: copy.topbar.rci.netBudgetOverLastGame,
    });
    this.budgetText.onclick = () => this.toggleBudget();
    // (hidden until the first city: there is nothing to show before)
    const box = (this.rciBox = el(
      'div',
      { id: 'rci', class: 'panel hidden', title: copy.topbar.rci.residentialCommercialIndustrialDemand },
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
    const codeBtn = el('button', { class: 'btn', type: 'button' }, copy.welcome.welcome.haveCode);
    codeBtn.onclick = () => this.openResume();
    const locBtn = el('button', { class: 'btn primary' }, copy.welcome.welcome.useMyLocation);
    locBtn.onclick = () => this.useMyLocation();
    const pickBtn = el('button', { class: 'btn' }, copy.welcome.welcome.pickSpotOnMap);
    pickBtn.onclick = () => this.pickOnMap();
    const freeBtn = el('button', { class: 'btn' }, copy.welcome.welcome.findRandomFreePlot);
    freeBtn.onclick = () => this.findRandom();
    const close = el('button', { class: 'btn ghost round close', title: copy.welcome.welcome.close }, '×');
    close.onclick = () => this.panels.close(this.welcome);
    // a city or a farm: the same ways to a place for it
    for (const as of ['city', 'farm'] as const) {
      const b = el('button', { class: 'btn start-as', type: 'button' }, uiIcon(as, 2), copy.farm.start[as]);
      b.onclick = () => this.setStartAs(as);
      this.startBtns[as] = b;
    }
    this.welcome = el(
      'div',
      { id: 'welcome', class: 'panel card hidden' },
      close,
      el('h2', { text: copy.welcome.welcome.welcomeGlobalcity }),
      el('p', {
        text: copy.welcome.welcome.wholeEarthOneGiantSimcity,
      }),
      el('div', { class: 'row start-choice' }, this.startBtns.city, this.startBtns.farm),
      el('div', { class: 'row' }, locBtn, pickBtn, freeBtn, codeBtn),
      this.welcomeStatus,
      el('p', { class: 'muted community' }, ...linked(copy.welcome.welcome.meetYourNeighbours, (t) => discordLink(t))),
    );
    // (it stacks: it comes and goes with the game's state, refreshWelcome; closing it is dismissing it)
    this.panels.register(this.welcome, { stacks: true, onClose: () => (this.welcomeDismissed = true) });
    this.root.append(this.welcome);
    this.setStartAs('city');
  }

  private farmBtn!: HTMLButtonElement;
  private farmItem!: HTMLButtonElement;
  private farmPanelBtns!: Record<Exclude<FarmPanel, 'field'>, HTMLButtonElement>;
  /** playing my farm (farmui.ts, set in main.ts) */
  farmUi: FarmUi | null = null;
  /** What the dock, ☰ and the top bar say of my farm, while I play it. */
  refreshFarming(): void {
    const open = this.farmUi?.panel ?? null;
    for (const [p, b] of Object.entries(this.farmPanelBtns)) {
      b.classList.toggle('on', p === open);
      b.setAttribute('aria-pressed', String(p === open));
    }
    this.refreshDock();
    this.refreshClaimButtons();
  }
  /** what the place being picked is for */
  private startAs: 'city' | 'farm' = 'city';
  private readonly startBtns = {} as Record<'city' | 'farm', HTMLButtonElement>;
  setStartAs(as: 'city' | 'farm'): void {
    this.startAs = as;
    for (const k of ['city', 'farm'] as const) {
      this.startBtns[k].classList.toggle('on', k === as);
      this.startBtns[k].setAttribute('aria-pressed', String(k === as));
    }
    this.refreshClaimButtons();
  }

  private buildAbout(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.welcome.about.close }, '×');
    close.onclick = () => this.panels.close(this.about);
    const link = (href: string, text: string) => {
      const a = el('a', { href, target: '_blank', rel: 'noopener' }, text);
      return a;
    };
    this.about = el(
      'div',
      { id: 'about', class: 'panel card hidden' },
      close,
      el('h2', { text: copy.welcome.about.aboutGlobalcity }),
      el('p', {}, copy.welcome.about.massivelyMultiplayerSimcityClassicStyle),
      el('p', {}, ...linked(copy.welcome.about.tileArtwork, (t) => link('https://github.com/SimHacker/micropolis', t))),
      el('p', {}, ...linked(copy.welcome.about.mapData, (t) => link('https://www.naturalearthdata.com/', t))),
      el('p', {}, copy.welcome.about.simcityTrademarkElectronicArts),
      el('p', {}, ...linked(copy.welcome.about.community, (t) => discordLink(t))),
      ...(appKind() === 'android-app' ? [] : [el('p', {}, ...linked(copy.welcome.about.androidApp, (t) => link(ANDROID_APP_URL, t)))]),
      el('p', {}, ...linked(copy.welcome.about.freeSoftware, (t) => el('a', { href: '/ATTRIBUTION.md' }, t))),
      el('p', { class: 'muted' }, copy.welcome.about.controlsDragPanQueryTool),
    );
    this.panels.register(this.about);
    this.root.append(this.about);
  }

  private buildLeaderboard(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.worldPanel.leaderboard.close }, '×');
    close.onclick = () => this.closeWorld();
    this.lbRows = el('div', { class: 'lb-rows' });
    this.lbMe = el('div', { class: 'lb-me muted' });
    this.lbWorld = el('div', { class: 'lb-world muted' });
    this.lbTitle = el('h2', { text: copy.worldPanel.leaderboard.world });
    const tabs = el('div', { class: 'world-tabs', role: 'tablist' });
    for (const [tab, label] of [
      ['stats', copy.worldPanel.leaderboard.stats],
      ['top', copy.worldPanel.leaderboard.topCities],
      ['monuments', copy.worldPanel.leaderboard.monuments],
    ] as const) {
      const b = el('button', { class: 'btn world-tab', type: 'button', role: 'tab', 'data-tab': tab }, ...tabLabel(label));
      b.onclick = () => this.setWorldTab(tab);
      this.worldTabBtns.set(tab, b);
      tabs.append(b);
    }
    this.wsBody = el('div', { class: 'ws-body' }, el('p', { class: 'muted', text: copy.worldPanel.leaderboard.counting }));
    this.wsView = el('div', { class: 'ws-view' }, this.wsBody);
    this.lbView = el(
      'div',
      { class: 'lb-view hidden' },
      el(
        'div',
        { class: 'lb-head' },
        el('span', { class: 'rank', text: '#' }),
        el('span', { class: 'sw' }),
        el('span', { class: 'name', text: copy.worldPanel.leaderboard.city }),
        el('span', { class: 'pop', text: copy.worldPanel.leaderboard.population }),
        el('span', { class: 'ms', text: copy.worldPanel.leaderboard.milestones, title: copy.worldPanel.leaderboard.shareMilestoneBuildingsUnlocked }),
        el('span', { class: 'chunks', text: copy.worldPanel.leaderboard.plots }),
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
        text: copy.worldPanel.leaderboard.citiesWhoseMayorsRetiredThem(MONUMENT_MIN_POP),
      }),
      el(
        'div',
        { class: 'lb-head' },
        el('span', { class: 'rank', text: '#' }),
        el('span', { class: 'sw' }),
        el('span', { class: 'name', text: copy.worldPanel.leaderboard.city }),
        el('span', { class: 'pop', text: copy.worldPanel.leaderboard.population }),
        el('span', { class: 'chunks', text: copy.worldPanel.leaderboard.plots }),
        el('span', { class: 'date', text: copy.worldPanel.leaderboard.retired }),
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
    // (the stats of the world on the screen)
    const open = (): void => {
      const w = this.state.here.world;
      if (w === 'moon') this.moon.stats.toggle();
      else if (w === 'mars') this.marsStats.toggle();
      else if (w === 'venus') this.venusStats.toggle();
      else this.openWorld('stats');
    };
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
  private worldPopIco!: HTMLElement;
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
        this.wsTimer = setInterval(() => {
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
      this.worldTab === 'stats'
        ? copy.worldPanel.worldTitle.worldIn(this.wsYear)
        : this.worldTab === 'top'
          ? copy.worldPanel.worldTitle.topCities
          : copy.worldPanel.worldTitle.monuments;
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
      wsTile(fmtCompact(s.population), copy.topbar.worldStats.people, copy.topbar.worldStats.peopleInEveryCityCombined(s.population)),
      wsTile(n(s.cities), s.cities === 1 ? copy.topbar.worldStats.city : copy.topbar.worldStats.cities),
      wsTile(n(s.online), copy.topbar.worldStats.mayorsOnline),
      wsTile(`${share}%`, copy.topbar.worldStats.landClaimed, copy.topbar.worldStats.plotsWithLand(s.plots, s.landPlots)),
    );
    const present = (...xs: (HTMLElement | null)[]): HTMLElement[] => xs.filter((x): x is HTMLElement => x !== null);
    const built = el(
      'div',
      { class: 'ws-grid small' },
      wsTile(n(s.zones.res), copy.topbar.worldStats.residential, copy.topbar.worldStats.residentialZones),
      wsTile(n(s.zones.com), copy.topbar.worldStats.commercial, copy.topbar.worldStats.commercialZones),
      wsTile(n(s.zones.ind), copy.topbar.worldStats.industrial, copy.topbar.worldStats.industrialZones),
      wsTile(n(s.roads), copy.topbar.worldStats.roadTiles),
      wsTile(n(s.rail), copy.topbar.worldStats.railTiles),
      wsTile(n(s.powerLines), copy.topbar.worldStats.powerLineTiles),
      wsTile(n(s.plants), copy.topbar.worldStats.powerPlants),
      wsTile(fmtPower(s.powerSupply), copy.topbar.worldStats.powerSupplied, copy.topbar.worldStats.whatWorldsPowerPlantsCan),
      wsTile(n(s.airports), copy.topbar.worldStats.airports),
      wsTile(n(s.seaports), copy.topbar.worldStats.seaports),
      wsTile(n(s.seaRoutes), copy.topbar.worldStats.seaRoutes),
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
          el('span', { class: 'ws-k', text: copy.topbar.worldStats.last24Hours }),
          el('span', { class: 'ws-v', text: quakes.length ? quakes.join(' · ') : copy.topbar.worldStats.noDisasters }),
        ),
        s.activeDisasters
          ? el(
              'div',
              { class: 'ws-row' },
              el('span', { class: 'ws-k', text: copy.topbar.worldStats.rightNow }),
              el('span', { class: 'ws-v', text: copy.topbar.worldStats.onGo(s.activeDisasters) }),
            )
          : null,
      ),
    );
    const totalBiome = s.biomes.reduce((a: number, b: number | null) => a + (b ?? 0), 0) || 1;
    const biomes = el(
      'div',
      { class: 'ws-bars' },
      ...s.biomes.flatMap((c: number | null, b: number) => {
        if (c === null) return []; // (another world's biome)
        const bar = el('div', { class: 'ws-bar-fill' });
        bar.style.width = `${(c / totalBiome) * 100}%`;
        const ground = GROUND_PALETTES[b as Biome]?.dirt; // (the bar in the biome's ground colour)
        bar.style.background = ground === undefined ? '#888' : `#${ground.toString(16).padStart(6, '0')}`;
        return el(
          'div',
          { class: 'ws-bar', title: copy.topbar.worldStats.plots(c) },
          el('span', { class: 'ws-k', text: BIOME_LABELS[b as Biome] ?? copy.topbar.worldStats.biome(b) }),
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
      el('h3', { text: copy.topbar.worldStats.population }),
      populationChart(s.history ?? [], fmtCompact),
      ...(s.climate ? [el('h3', { text: copy.topbar.worldStats.climate }), this.climateSection(s.climate)] : []),
      el('h3', { text: copy.topbar.worldStats.built }),
      built,
      el('h3', { text: copy.topbar.worldStats.whereCities }),
      biomes,
      el('h3', { text: copy.topbar.worldStats.disasters }),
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
        wsTile(`${Math.round(c.cleanShare * 100)}%`, copy.worldPanel.climateSection.cleanPower, copy.worldPanel.climateSection.shareWorldsPowerFromWind),
        wsTile(
          mtLabel(c.emissions),
          copy.worldPanel.climateSection.coYear,
          c.sources
            ? copy.worldPanel.climateSection.coWorldEmitsYear(
                mtLabel(c.sources.power),
                mtLabel(c.sources.industry),
                mtLabel(c.sources.traffic),
                mtLabel(c.sources.land),
              )
            : copy.worldPanel.climateSection.coWorldEmits,
        ),
        wsTile(`${c.co2.toFixed(0)} ppm`, copy.worldPanel.climateSection.coInAir, copy.worldPanel.climateSection.co2InAtmosphere),
        wsTile(
          `${sign}${c.warming.toFixed(2)} °C`,
          copy.worldPanel.climateSection.warmingSince1900,
          copy.worldPanel.climateSection.globalTemperatureComparedWith1900,
        ),
      ),
      warmingChart(c.history),
    );
  }

  private buildMinimap(): void {
    this.mini = el('canvas', { id: 'minimap', width: '256', height: '128', title: copy.common.minimap.clickJump });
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
    addShortcuts(
      {
        key: 'escape',
        whileTyping: true, // (in the mayor's name field: closes the dialog)
        priority: 1, // (before the map's Escape, which picks the query tool)
        run: () => {
          if (this.closeTopMenu() || this.closeWorldMenu() || this.panels.closeTop()) return;
          this.closeToolGroup();
          return false; // (and on to the map's: back to the query tool)
        },
      },
      { key: 'v', run: () => this.cycleOverlay() },
      {
        key: 'h', // (as the Moon's: else the map's, which shows all of it)
        priority: 1,
        run: () => {
          if (!this.marsBtn.classList.contains('hidden')) return void this.mars.toggle();
          if (this.venusBtn.classList.contains('hidden')) return false;
          this.venus.toggle();
        },
      },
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
      this.refreshWeatherShown();
      this.refreshPopulation();
      this.refreshDock();
      this.refreshAlerts();
    });
    this.state.on('flares', () => this.refreshAlerts());
    this.state.on('asteroid', () => {
      this.refreshAlerts();
      // (the last minutes by the second)
      clearInterval(this.asteroidTick);
      if (this.state.asteroid && !this.state.asteroid.end) this.asteroidTick = setInterval(() => this.refreshAlerts(), 1000);
    });
    // a Moon base's supplies and a solar storm's countdown run down by the clock, not by messages
    setInterval(() => {
      if (this.state.myMoonBase || this.state.flares.length) this.refreshAlerts();
    }, 15_000);
    this.state.on('stats', () => {
      this.rciBox.classList.toggle('hidden', !this.state.hasCity);
      this.refreshGlobeUnlocked();
      this.refreshStats();
      this.refreshTools();
      this.refreshClaimButtons();
      this.refreshWelcome();
      this.refreshMilestones();
    });
    this.state.on('venus', () => this.refreshMilestones());
    let had: boolean | undefined;
    this.state.on('farm', () => {
      const has = this.state.farm === undefined ? undefined : !!this.state.farm;
      if (has === had) return; // (not with each day of it)
      had = has;
      if (has) this.setStartAs('city');
      this.farmStartRow.classList.toggle('hidden', !!has);
      this.refreshClaimButtons();
      this.refreshWelcome();
      this.refreshDock();
    });
    this.state.on('moon', () => this.refreshWorldSwitch());
    this.state.on('me', () => this.refreshWorldSwitch());
    this.state.on('venus', () => this.refreshWorldSwitch());
    this.state.on('mars', () => {
      this.refreshWorldSwitch();
      this.refreshPopulation();
      if (this.state.flares.length) this.refreshAlerts();
    });
    this.state.on('worlds', () => this.refreshWorldSwitch());
    setInterval(() => this.refreshWorldSwitch(), 5000); // (a landing opens its world by the clock)
    this.bindWorldMenu();
    this.state.on('world', () => this.newWorld());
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
    setInterval(() => {
      this.miniDirty = true;
      this.scheduleMini();
    }, NIGHT_REFRESH_MS); // the corner map's night shade moves with the sun
    this.state.on('time', () => this.refreshTime());
    this.state.on('tool', () => this.refreshTools());
    this.state.on('claims', () => {
      this.refreshClaimButtons();
      this.refreshWelcome();
      this.miniDirty = true;
      this.scheduleMini();
      this.refreshPopulation();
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

  /** The dock's buttons (and the ☰ menu's on phones): the world's own (WORLD_DEFS dock, in its order), each once it
   *  means something for this city; the dock hides while none shows. */
  private refreshDock(): void {
    const s = this.state.stats,
      city = this.state.hasCity,
      def = this.state.here.def.dock,
      // (on Mars once the survey is complete: the base first, then the rover)
      layout: readonly DockItem[] = this.state.farming
        ? FARM_DOCK
        : this.state.here.world === 'mars' && surveyDone(this.state.myMars)
          ? ['base', 'rover', ...def.filter((k) => k !== 'base' && k !== 'rover')]
          : def;
    // (on another world: the city's numbers in the top bar, the dock and ☰, only for a mayor with a city)
    this.root.classList.toggle('has-city', city);
    // research shows once the city has reached the university (it can only watch before that)
    const uni = s?.unlocked?.includes('university') ?? false;
    // space stays a secret until the city builds a spaceport (or has flown, or has a base on the Moon)
    const space = (s?.built?.spaceport ?? 0) > 0 || !!this.state.myMoonBase || this.state.hasMoonBase() || !!this.state.space?.done.length;
    // (my base, once it stands; on Venus, once it is open to us or others' landers are there)
    const landed = this.moon.bar.landed(),
      open = !!this.state.myVenus?.open,
      venus = open || this.state.venusCities.length > 0;
    const shown: Record<DockItem, boolean> = {
      myCity: city,
      farm: !!this.state.farm,
      farmBudget: true,
      farmMarket: true,
      cows: !!this.state.farm?.farm.stalls(0),
      tractors: true,
      myBase: landed,
      myLanders: venus && this.myLanders().length > 0,
      milestones: city,
      research: uni,
      budget: city,
      // (from the city's first trade on)
      market: city && (s?.unlocked?.includes(TRADE_MILESTONE.id) ?? false),
      // (Mars' before its first cargo is down too: its rockets are landed from there)
      base: landed || (this.state.here.world === 'mars' && !!this.state.myBase),
      venus: venus && open,
      rover: this.mars.available,
      missions: space,
      worldStats: true,
      moonStats: true,
      venusStats: venus,
      marsStats: true,
    };
    const here = (k: DockItem): boolean => layout.includes(k) && shown[k];
    for (const k of Object.keys(this.dockEls) as DockItem[]) {
      const [btn, item] = this.dockEls[k];
      btn.classList.toggle('hidden', !here(k));
      if (item !== this.homeItem) item.classList.toggle('hidden', !here(k));
    }
    const home = layout.find((k) => k.startsWith('my') && here(k));
    this.homeItem.classList.toggle('hidden', !home);
    if (home) {
      const [ico, label] = HOME_ITEM[home as keyof typeof HOME_ITEM];
      if (this.homeItem.textContent !== label) this.homeItem.replaceChildren(uiIcon(ico, 1), label);
    }
    // (in the world's order, ☰'s too; what isn't the world's after it, hidden)
    const order = layout.join();
    if (order !== this.dockOrder) {
      this.dockOrder = order;
      const rest = (Object.keys(this.dockEls) as DockItem[]).filter((k) => !layout.includes(k));
      this.dock.append(...[...layout, ...rest].map((k) => this.dockEls[k][0]));
      const items = [...new Set([...layout, ...rest].map((k) => this.dockEls[k][1]))];
      this.homeItem.parentElement?.querySelector('.menu-brand')?.after(...items);
    }
    this.lookOfBase();
    if (landed) this.refreshBaseBtn();
    for (const e of [this.venusBtn, this.venusItem, this.menuBtn]) e.classList.toggle('news', layout.includes('venus') && venus && this.venus.hasNews);
    this.dock.classList.toggle('hidden', !this.dock.querySelector('.dock-btn:not(.hidden)'));
    // the Moon base's news (the Missions panel, the alerts) needs my base: ask once there's a spaceport or a base
    if (space && this.state.myMoonBase === undefined && !this.askedMoonBase) this.askedMoonBase = this.actions.askMoonBase();
    // (and whether Venus is open to it, for the worlds menu)
    if (space && this.state.myVenus === undefined && !this.askedVenus) this.askedVenus = this.actions.askVenus();
    // (and my rover on Mars)
    if (space && this.state.myMars === undefined && !this.askedMars) this.askedMars = this.actions.askMars();
  }
  private askedMoonBase = false;
  private askedVenus = false;
  private askedMars = false;
  private askedMarsBase = false;
  /** The dock's Base (and ☰'s) on Mars: My base, with a house (Dec 21, the user: as the Moon's, the Rover's icon its
   *  own); elsewhere Base. */
  private lookOfBase(): void {
    const mars = this.state.here.world === 'mars';
    if (mars === this.baseMars) return;
    this.baseMars = mars;
    const [ico, label]: [UiIcon, string] = mars ? ['base', copy.topbar.topBar.myBase] : ['control', copy.topbar.topBar.base];
    this.baseBtn.replaceChildren(uiIcon(ico, 1.5), el('span', { class: 'dock-label' }, label));
    this.baseItem.replaceChildren(uiIcon(ico, 1), label);
  }
  private baseMars = false;
  /** The dock's Base (and ☰'s): how my base is doing, in its title and a mark under it (its verdict). */
  private refreshBaseBtn(): void {
    const mars = this.state.here.world === 'mars';
    const b = this.state.baseShown;
    const v = baseVerdict(b?.life ?? null, b?.stranded ?? null, Date.now() + this.state.serverOffset, !mars);
    for (const e of [this.baseBtn, this.baseItem]) {
      e.classList.toggle('mb-warn', v.level === 'warn');
      e.classList.toggle('mb-bad', v.level === 'bad');
      e.title = (mars ? copy.topbar.baseBtn.yourMarsBase : copy.topbar.baseBtn.yourMoonBase)(v.text.replace(/^\P{L}+/u, ''));
    }
  }
  /** My city's landers on Venus, while its map is open to us and on the screen. */
  private myLanders(): VenusLanderInfo[] {
    const { me, here, venusLanders } = this.state;
    return here.def.arrivals === 'venus' && me && this.state.canLookAt() ? venusLanders.filter((l) => l.ownerId === me.id) : [];
  }
  private landerSeen: LanderSeen = { n: 0, newest: 0 };
  /** Fly to my newest lander; again, to the one before it, and round. */
  private toNextLander(): boolean {
    const next = nextLander(this.myLanders(), this.landerSeen);
    if (!next) return false;
    this.landerSeen = next.seen;
    this.venus.visit(next.lander);
    return true;
  }
  /** My rover where it was last seen, on Mars' map (open to us, as my landers on Venus'). */
  private myRoverAt(): { x: number; y: number } | null {
    const m = this.state.myMars;
    // (on the ground: working, parked for good after its survey, or lost where it stopped)
    const down = m?.stage === 'ground' || m?.stage === 'parked' || m?.stage === 'lost';
    return this.state.here.world === 'mars' && this.state.canLookAt() && down && m?.last ? m.last : null;
  }
  /** Fly to my rover. */
  private toMyRover(): boolean {
    const at = this.myRoverAt();
    if (!at) return false;
    goToWorld('mars', false, { x: at.x + 0.5, y: at.y + 0.5, zoom: Math.max(this.renderer.cam.zoom, 2) });
    return true;
  }
  /** The dock's Rover: the panel open, and the map on my rover. */
  private openRover(): void {
    this.mars.show(); // (centred on it: Dec 21, the user)
  }
  /** My survey's report (its news, my site clicked): on Mars, in its card. */
  private openSurvey(): void {
    if (this.state.here.world !== 'mars') this.mars.show();
    this.survey.show();
  }
  /** G: my base, my landers or my rover, with their world on the screen, else my city (wherever we are). */
  goHome(): void {
    if (this.state.farming) return this.toCity();
    if (this.toNextLander() || this.toMyRover()) return;
    if (this.state.here.world === 'moon' && this.moon.bar.landed()) goToWorld('moon', true);
    else if (this.state.hasCity) goToWorld('earth', true);
  }
  private toCity(): void {
    if (this.state.farming) this.farmUi?.toCity();
    else goToWorld('earth', true);
  }
  /** Go to a tile, on whichever world. */
  private goToPlace({ world, x, y }: Place, zoom = 2): void {
    goToWorld(world, false, { x: x + 0.5, y: y + 0.5, zoom });
  }
  /** ... on the Earth (my city's news, the World panel's cities). */
  private goToEarthTile(x: number, y: number, zoom = 2): void {
    this.goToPlace({ world: 'earth', x, y }, zoom);
  }
  /** Where a click on news takes us: what it opens (the Mars rover's survey report, its panel; a craft, followed while
   *  it flies), else where it happened (`at`). */
  openNews(msg: string, what: ToastOpen | undefined, at: Place | undefined): void {
    goToNews(what, at, {
      report: () => this.openSurvey(),
      baseLevels: () => this.roverYard.openLevel(BASE_LEVELS[0].id),
      follow: (id, tell) => this.flightFollower?.follow(id, tell) ?? false,
      ship: (id) => this.shipFollower?.follow(id) ?? false,
      goTo: (p) => this.goToNewsPlace(msg, p),
    });
  }
  /** A toast that opens something (its news') when clicked, or goes where it happened. */
  toastOpens(t: HTMLElement, what: ToastOpen, at?: Place): void {
    t.classList.add('clickable');
    t.setAttribute('role', 'button');
    t.onclick = () => {
      this.openNews(t.textContent ?? '', what, at);
      this.dismissToast(t);
    };
  }
  /** Where news happened; a fire's, to the fire burning now (firespot.ts). */
  private goToNewsPlace(msg: string, at: Place): void {
    if (at.world !== 'earth' || !isFireNews(msg)) return this.goToPlace(at);
    const seen = !!this.renderer.map.getChunk(Math.floor(at.x / CHUNK), Math.floor(at.y / CHUNK));
    const f = fireSpot(at, this.burningTiles(), seen);
    this.goToEarthTile(f.x, f.y);
  }
  /** Mark the dock button whose dialog is open. */
  private watchDock(): void {
    const pairs: [HTMLButtonElement, HTMLElement][] = [
      [this.worldBtn, this.leaderboard],
      [this.moonStatsBtn, this.moon.stats.root],
      [this.venusStatsBtn, this.venusStats.root],
      [this.marsStatsBtn, this.marsStats.root],
      [this.venusBtn, this.venus.root],
      [this.marsBtn, this.mars.root],
      [this.msBtn, this.milestones],
      [this.researchBtn, this.research],
      [this.budgetBtn, this.budgetPanel],
      [this.baseBtn, this.moon.base.root],
      [this.missionsBtn, this.launchPanel.root],
      [this.marketBtn, this.market.root],
    ];
    for (const [btn, panel] of pairs) {
      const sync = (): void => {
        const open = this.panels.isOpen(panel);
        btn.classList.toggle('on', open);
        btn.setAttribute('aria-pressed', String(open));
      };
      sync();
      new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ['class'] });
    }
  }

  /** What needs the mayor now (the alert pill beside the 🔔): fires, buildings without power, brownouts, the lifeline or
   *  abandoning a broke city, my Moon base in trouble. */
  private refreshAlerts(): void {
    const s = this.state.stats,
      out: Alert[] = [];
    const fires = s?.fires ?? 0;
    if (fires > 0)
      out.push({
        id: 'fire',
        icon: '🔥',
        short: String(fires),
        text: copy.topbar.alerts.firesBurningInYourCity(fires),
        level: 'bad',
        act: { label: copy.topbar.alerts.goThere, run: () => this.nextFire() },
      });
    const unpowered = s?.unpowered ?? 0;
    if (unpowered > 0)
      out.push({
        id: 'power',
        icon: '⚡',
        short: String(unpowered),
        text: copy.topbar.alerts.buildingsHaveNoPower(unpowered),
        level: 'warn',
        act: { label: copy.topbar.alerts.goThere, run: () => this.nextUnpowered() },
      });
    const brownout = s?.brownout ?? 0;
    if (brownout > 0)
      out.push({
        id: 'brownout',
        icon: '🔌',
        short: String(brownout),
        text: copy.topbar.alerts.brownouts(brownout),
        level: 'warn',
        act: { label: copy.topbar.alerts.energy, run: () => this.toggleEnergy() },
      });
    const smog = s?.smog ?? 0;
    if (smog >= SMOG_ALERT_SHARE)
      out.push({
        id: 'smog',
        icon: '🏭',
        short: `${Math.round(smog * 100)}%`,
        text: copy.topbar.alerts.residentsInSmog(Math.round(smog * 100)),
        level: 'warn',
        act: {
          label: copy.topbar.alerts.mapView(OVERLAY_INFO.pollution.name),
          run: () => {
            this.autoOverlay = null;
            this.setOverlay('pollution');
          },
        },
      });
    if (s?.lifelineAvailable)
      out.push({
        id: 'lifeline',
        icon: '🛟',
        text: copy.topbar.alerts.yourCityNearlyBroke,
        level: 'warn',
        act: { label: copy.topbar.alerts.lifeline, run: () => this.toggleLifeline() },
      });
    const canAbandon = this.state.hasCity && (s?.funds ?? Infinity) < ABANDON_MAX_FUNDS && (s?.debt ?? 0) > 0;
    if (canAbandon)
      out.push({
        id: 'abandon',
        icon: '🏳',
        text: copy.topbar.alerts.yourCityBrokeAndAlready,
        level: 'bad',
        act: { label: copy.topbar.alerts.abandon, run: () => this.toggleMayor('abandon') },
      });
    const b = this.state.myMoonBase;
    if (b) {
      const m = b.inFlight[0];
      // (there, the "Land here" button asks for it)
      if (m && this.state.moonLanderWaiting() && !this.state.baseHere)
        out.push({
          id: 'moon-site',
          icon: '🌙',
          text: copy.topbar.alerts.landerOrbitingMoon(m.n),
          level: 'warn',
          act: { label: copy.topbar.alerts.goThere, run: () => goToWorld('moon', true) },
        });
      const v = baseVerdict(b.life, b.stranded, Date.now() + this.state.serverOffset);
      if (v.level === 'bad' || v.level === 'warn')
        out.push({
          id: 'moon-base',
          icon: '🌙',
          text: copy.topbar.alerts.moonBase(v.text.replace(/^\P{L}+/u, '')),
          level: v.level,
          act: { label: copy.topbar.alerts.base, run: () => this.moon.base.toggle() },
        });
    }
    // solar storms coming or on (my Mars base is heard only once asked for)
    if (this.state.myBase === undefined && !this.askedMarsBase && this.state.flares.some((f) => f.hits.some((h) => h.world === 'mars')))
      this.askedMarsBase = this.actions.askMarsBase();
    out.push(
      ...stormAlerts(this.state, {
        look: this.stormLook,
        // (its panel opens where it is; the Moon's from the Earth too)
        base: (w) => ((this.state.here.world === 'mars') === (w === 'mars') ? this.moon.base.toggle() : goToWorld(w, true)),
      }),
    );
    out.unshift(...this.asteroidAlert());
    this.alerts.set(out);
  }

  private asteroidTick: ReturnType<typeof setInterval> | undefined;
  /** The asteroid on its way (asteroid.ts): when it hits, and how many rockets have hit it. */
  private asteroidAlert(): Alert[] {
    const a = this.state.asteroid,
      left = a ? a.hitsAt - Date.now() - this.state.asteroidOffset : 0;
    if (!a || a.end || left <= 0) return [];
    // (minutes and more: without the seconds)
    const when = fmtDuration(left < 5 * 60_000 ? left : Math.floor(left / 60_000) * 60_000);
    return [
      {
        id: 'asteroid',
        icon: '☄️',
        text: copy.asteroid.alert(a.city, when, asteroidHits(a), a.need),
        level: a.ownerId === this.state.me?.id ? 'bad' : 'warn',
        act: { label: copy.asteroid.show, run: () => this.goToEarthTile(a.x, a.y, 1) },
      },
    ];
  }

  private refreshStats(): void {
    const s = this.state.stats;
    this.funds.textContent = fmtMoney(this.state.funds);
    this.funds.classList.toggle('bad', this.state.funds < 0);
    this.refreshPopulation();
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
    this.budgetText.textContent = copy.topbar.stats.lastMonthOwes(net, fmtMoney(Math.abs(net)), debt, fmtMoney(debt));
    if (!this.canRetire() && this.monumentPanel) this.panels.close(this.monumentPanel);
    if (this.mayorPanel && !this.mayorPanel.classList.contains('hidden')) this.refreshMayorStart();
    if (!s?.lifelineAvailable && this.lifelinePanel) this.panels.close(this.lifelinePanel);
    this.budgetText.classList.toggle('bad', net < 0);
    this.budgetText.classList.toggle('hidden', !s);
    if (!this.state.hasCity && this.budgetPanel) this.panels.close(this.budgetPanel);
    // milestones are a city's: none to show before the first plot
    if (!this.state.hasCity) this.panels.close(this.milestones);
    this.refreshDock();
    this.refreshBudget();
    const neighbours = s?.neighbours ?? 0,
      railLinks = s?.railLinks ?? 0;
    this.neighbourText.textContent = copy.topbar.stats.neighboursAndRailLinks(neighbours, railLinks);
    this.neighbourText.classList.toggle('hidden', neighbours <= 0 && railLinks <= 0);
    const imp = s?.powerImported ?? 0,
      sup = (s?.powerSupply ?? 0) + imp, // bought power is one more source
      dem = s?.powerDemand ?? 0;
    this.powerText.textContent = `⚡ ${fmtPowerPair(dem, sup)}`;
    this.powerText.title = copy.topbar.stats.powerInUseCapacityIt(fmtPower(dem), fmtPower(sup), imp, fmtPower(imp));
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
      this.crimeText.title = copy.topbar.stats.crime(
        crimeWord(crime),
        Math.round(crime * 100),
        Math.round(CRIME_DRAG * bite * 100),
        Math.round(CRIME_TAX_LOSS * bite * 100),
        ['', copy.topbar.stats.landValueStep, copy.topbar.stats.twoLandValueSteps, copy.topbar.stats.threeLandValueSteps][crimeLandValueLoss(crime)],
        police,
        POLICE_HELP,
      );
    this.refreshFacilities(s?.facilities);
    // traffic
    const traffic = Math.max(0, Math.min(1, s?.traffic ?? 0));
    const busy = s?.trafficBusy,
      jammed = s?.trafficJammed;
    const word = trafficLabel(traffic, busy, jammed);
    const snowy = (s?.snowyRoads ?? 0) > 0;
    this.trafficWord.textContent = word ? copy.topbar.stats.traffic(snowy, word) : '';
    // the meter: the share of roads with traffic, full at a third of them (old servers: the average density)
    const meter = busy === undefined ? traffic : Math.min(1, busy * 3);
    this.trafficFill.style.width = `${Math.round(meter * 100)}%`;
    this.trafficFill.className = `fill ${word}`;
    // only while it is a problem (moderate or heavy): light traffic is just a city at work
    this.trafficText.classList.toggle('hidden', word === '' || word === 'light');
    const share = busy === undefined || jammed === undefined ? '' : copy.topbar.stats.nowYourRoadsBusy(Math.round(busy * 100), Math.round(jammed * 100));
    this.trafficText.title = (snowy ? copy.topbar.stats.snowOnRoads(TRAFFIC_HELP) : TRAFFIC_HELP) + share;
  }

  /** Second line of the power widget: what we buy/sell over the borders and what it costs/earns. */
  private refreshPowerTrade(imported: number, exported: number, net: number): void {
    const t = this.tradeText;
    t.replaceChildren();
    const money = (n: number) => copy.topbar.powerTrade.mo(n, Math.abs(Math.round(n)));
    if (imported > 0) {
      // the importer's share of the net figure; when both flows exist, split by price
      const cost = exported > 0 ? -imported * POWER_PRICE_PER_UNIT : Math.min(net, 0);
      t.append(el('div', { class: 'paying', text: copy.topbar.powerTrade.buying(fmtPower(imported), money(cost)) }));
    }
    if (exported > 0) {
      const income = imported > 0 ? exported * POWER_PRICE_PER_UNIT : Math.max(net, 0);
      t.append(el('div', { class: 'income', text: copy.topbar.powerTrade.selling(fmtPower(exported), money(income)) }));
    }
    t.classList.toggle('hidden', imported <= 0 && exported <= 0);
  }

  /** The date: a farm's own for a farmer, as it stands still while they are away. */
  private dateNow(): string {
    const { farm, farming, time } = this.state;
    if (!farm || !farming) return fmtDate(time.year, time.month);
    const { day } = farm.farm.s;
    return fmtDate(Math.floor(day / FARM_YEAR), Math.floor((day % FARM_YEAR) / FARM_MONTH));
  }
  private refreshTime(): void {
    this.date.textContent = this.dateNow();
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
        if (cost) cost.textContent = built ? copy.toolbar.tools.built : priceLabel(id);
        btn.title = built
          ? copy.toolbar.tools.observatoryYourCityAlreadyHas
          : copy.toolbar.tools.observatory(priceLabel(id), TOOLS[id].hotkey.toUpperCase(), SCIENCE_MILESTONE.benefits.join('. '));
        continue;
      }
      if (id === 'moonrockmuseum') {
        // unlocked by the Moon base milestone (lunar.ts); hidden until then
        const unlocked = st?.unlocked?.includes(MOONBASE_MILESTONE.id) ?? false,
          built = (st?.built?.moonrockmuseum ?? 0) >= 1;
        btn.classList.toggle('hidden', !unlocked);
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost) cost.textContent = built ? copy.toolbar.tools.built : priceLabel(id);
        btn.title = built
          ? copy.toolbar.tools.moonRockMuseumBuilt
          : copy.toolbar.tools.moonRockMuseumHelp(priceLabel(id), MOONBASE_MILESTONE.benefits.join('. '));
        continue;
      }
      if (id === 'missioncontrol') {
        // unlocked by the Mars base milestone (marsmilestone.ts); hidden until then
        const unlocked = st?.unlocked?.includes(MARSBASE_MILESTONE.id) ?? false,
          built = (st?.built?.missioncontrol ?? 0) >= 1;
        btn.classList.toggle('hidden', !unlocked);
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost) cost.textContent = built ? copy.toolbar.tools.built : priceLabel(id);
        btn.title = built
          ? copy.toolbar.tools.missionControlBuilt
          : copy.toolbar.tools.missionControlHelp(priceLabel(id), Math.round(MISSION_IND_TAX_BOOST * 100));
        continue;
      }
      if (id === 'asteroidstone') {
        // a city's whose rocket helped push an asteroid away (asteroid.ts); hidden until then
        const built = (st?.built?.asteroidstone ?? 0) >= 1;
        btn.classList.toggle('hidden', !(st?.unlocked?.includes(id) ?? false));
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost) cost.textContent = built ? copy.toolbar.tools.built : priceLabel(id);
        btn.title = `${TOOLS[id].name} — ${priceLabel(id)}.`;
        continue;
      }
      if (id === 'helibase' || id === 'groundstation' || id === 'depot') {
        // the fourth Venus lander's (venus.ts), the solar watch probe's (sunwatch.ts), the Mars rover's drive's
        // (depot.ts); hidden until then
        const unlocked = st?.unlocked?.includes(id === 'depot' ? DEPOT_MILESTONE.id : id) ?? false;
        btn.classList.toggle('hidden', !unlocked);
        btn.title = `${TOOLS[id].name} — ${priceLabel(id)}.${TOOLS[id].tradeoff ? ` ${TOOLS[id].tradeoff}` : ''}`;
        continue;
      }
      if (id === 'terminal') {
        // unlocked by the city's first trade (terminal.ts); hidden until then
        const built = (st?.built?.terminal ?? 0) >= 1;
        btn.classList.toggle('hidden', !(st?.unlocked?.includes(TRADE_MILESTONE.id) ?? false));
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost) cost.textContent = built ? copy.toolbar.tools.built : priceLabel(id);
        btn.title = `${TOOLS[id].name} — ${priceLabel(id)}. ${TOOLS[id].tradeoff}`;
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
          next = nextMilestone(peak, this.state.science?.pool ?? Infinity);
        const isNext = !reached && (!next || next.pop > u.pop!);
        // the spaceport, its population reached but the Moon not found yet: shown locked, saying how to find it
        const toFind = !unlocked && id === 'spaceport' && u.pop !== undefined && reached;
        btn.classList.toggle('hidden', !(unlocked || toFind) || !this.researched(id) || !(reached || isNext));
        btn.classList.toggle('locked', !reached || toFind);
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost)
          cost.textContent = toFind
            ? copy.toolbar.tools.findMoon
            : !reached
              ? copy.toolbar.tools.pop(fmtCompact(u.pop!))
              : built
                ? copy.toolbar.tools.built
                : priceLabel(id);
        btn.title = toFind
          ? copy.toolbar.tools.unlocksWhenYourCityDiscovers(TOOLS[id].name)
          : !reached
            ? copy.toolbar.tools.unlocksAtPeople(TOOLS[id].name, u.pop!, TOOLS[id].tradeoff)
            : built
              ? copy.toolbar.tools.spaceportYourCityAlreadyHas
              : `${TOOLS[id].name} — ${priceLabel(id)} (${TOOLS[id].hotkey.toUpperCase()}). ${TOOLS[id].tradeoff}`;
        continue;
      }
      if (id === 'grandcentral') {
        // unlocked by a rail link to another mayor's city rather than by population; hidden until then
        const unlocked = st?.unlocked?.includes(id) ?? false,
          built = (st?.built?.grandcentral ?? 0) >= 1;
        btn.classList.toggle('hidden', !unlocked);
        btn.classList.toggle('built', built);
        const cost = btn.querySelector('.cost');
        if (cost) cost.textContent = built ? copy.toolbar.tools.built : priceLabel(id);
        btn.title = built
          ? copy.toolbar.tools.grandCentralBuilt
          : copy.toolbar.tools.grandCentralHelp(priceLabel(id), TOOLS[id].hotkey.toUpperCase(), GRAND_CENTRAL.benefits.slice(0, 2).join('. '));
        continue;
      }
      if (!isMilestoneTool(id)) {
        // a plain tool that needs research (wind, solar): shown locked only while it is being researched and the
        // city has a university to help; otherwise hidden until the world has it. (A space age one, the fusion
        // plant: hidden until then, and until the city has its milestone, the helium 3 one.)
        if (techFor(id)) {
          const ready = this.researched(id),
            locked = toolHidden(id, st?.unlocked ?? []);
          btn.classList.toggle('hidden', locked || (!ready && (!this.researchingNow(id) || isSpaceTech(techFor(id)!))));
          btn.classList.toggle('locked', !ready);
          const cost = btn.querySelector('.cost');
          if (cost) cost.textContent = ready ? priceLabel(id) : this.researchLock(id).label;
          btn.title = ready
            ? `${TOOLS[id].name} — ${priceLabel(id)}${TOOLS[id].hotkey ? ` (${TOOLS[id].hotkey.toUpperCase()})` : ''}${TOOLS[id].tradeoff ? `. ${TOOLS[id].tradeoff}` : ''}`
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
      const pool = this.state.science?.pool ?? Infinity;
      const shown =
        !milestoneSecret(id, pool) &&
        (isSeasonal(id) ? (st?.inSeason?.includes(id) ?? false) : unlocked || nextMilestone(st?.peakPop ?? 0, pool)?.building === id);
      const waiting = techFor(id) && !this.researched(id) ? this.researchLock(id) : null;
      // a locked one shows only if each of its locks is one being worked on: the next milestone, the research now
      btn.classList.toggle('hidden', !shown || (!!waiting && !this.researchingNow(id)));
      btn.classList.toggle('locked', !unlocked || !!waiting);
      btn.classList.toggle('built', atMax);
      const cost = btn.querySelector('.cost');
      if (cost)
        cost.textContent = !unlocked ? copy.toolbar.tools.pop(fmtCompact(m.pop)) : waiting ? waiting.label : atMax ? copy.toolbar.tools.built : priceLabel(id);
      btn.title = !unlocked
        ? copy.toolbar.tools.unlocksAtPeopleAnd(m.name, m.pop, waiting?.text, m.benefits.join('. '))
        : waiting
          ? `${m.name}: ${waiting.text}.`
          : atMax
            ? copy.toolbar.tools.yourCityAlreadyHasOne(m.name)
            : `${m.name} — ${priceLabel(id)}${TOOLS[id].hotkey ? ` (${TOOLS[id].hotkey.toUpperCase()})` : ''}. ${TOOLS[id].tradeoff ?? `${m.benefits.join('. ')}.`}`;
    }
    this.layoutToolGroups();
  }

  // ---------- lifeline ----------
  /** Asks returning players (from their second visit, once) to join the Discord for news of world resets and updates. */
  private buildDiscordInvite(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.mayorPanel.discordInvite.close }, '×');
    close.onclick = () => this.panels.close(this.discordInvite);
    const join = el(
      'a',
      { class: 'btn primary', href: DISCORD_URL, target: '_blank', rel: 'noopener noreferrer' },
      discordIcon(),
      el('span', {}, copy.mayorPanel.discordInvite.joinDiscord),
    );
    join.addEventListener('click', () => this.panels.close(this.discordInvite));
    const later = el('button', { class: 'btn', type: 'button' }, copy.mayorPanel.discordInvite.maybeLater);
    later.onclick = () => this.panels.close(this.discordInvite);
    this.discordInvite = el(
      'div',
      { id: 'discordInvite', class: 'panel card hidden' },
      close,
      el('h2', { text: copy.mayorPanel.discordInvite.welcomeBack }),
      el('p', {
        text: copy.mayorPanel.discordInvite.joinGlobalcityDiscordGetNotified,
      }),
      el('p', { text: copy.mayorPanel.discordInvite.itsAlsoWhereNeighboursMeet }),
      el('div', { class: 'row' }, join, later),
    );
    this.panels.register(this.discordInvite);
    this.root.append(this.discordInvite);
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
      const busy = !this.state.me || this.panels.held || this.panels.anyOpen(this.discordInvite);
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
    const kinds = Array.from({ length: DISASTER_KINDS }, (_, kind) => kind)
      .filter(isDisaster)
      .map((kind) => {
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
    const close = el('button', { class: 'btn ghost round close', title: copy.mayorPanel.lifeline.close }, '×');
    close.onclick = () => this.panels.close(this.lifelinePanel);
    const take = el('button', { class: 'btn primary', type: 'button' }, copy.mayorPanel.lifeline.takeLifeline(fmtMoney(LIFELINE_AMOUNT)));
    take.onclick = () => {
      this.actions.lifeline();
      this.panels.close(this.lifelinePanel);
    };
    const later = el('button', { class: 'btn', type: 'button' }, copy.mayorPanel.lifeline.notNow);
    later.onclick = () => this.panels.close(this.lifelinePanel);
    this.lifelinePanel = el(
      'div',
      { id: 'lifeline', class: 'panel card hidden' },
      close,
      el('h2', { text: copy.mayorPanel.lifeline.lifeline }),
      el('p', {
        text: copy.mayorPanel.lifeline.yourCityHasLessThan(fmtMoney(LIFELINE_MAX_FUNDS), fmtMoney(LIFELINE_AMOUNT)),
      }),
      el(
        'ul',
        { class: 'ms-benefits' },
        el('li', { text: copy.mayorPanel.lifeline.noInterest }),
        el('li', { text: copy.mayorPanel.lifeline.repaidAutomaticallyFromEachMonths(Math.round(LIFELINE_REPAY_SHARE * 100)) }),
        el('li', { text: copy.mayorPanel.lifeline.nothingTakenInMonthsThat }),
        el('li', {
          text: copy.mayorPanel.lifeline.newCities(LIFELINE_EARLY_PEAK_POP, fmtMoney(LIFELINE_MAX_DEBT)),
        }),
        el('li', { text: copy.mayorPanel.lifeline.biggerCities }),
      ),
      el('div', { class: 'row' }, take, later),
    );
    this.panels.register(this.lifelinePanel);
    this.root.append(this.lifelinePanel);
  }
  private buildMonument(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.mayorPanel.monument.close }, '×');
    close.onclick = () => this.panels.close(this.monumentPanel);
    const go = el('button', { class: 'btn primary', type: 'button' }, copy.mayorPanel.monument.makeItMonumentAndStart);
    go.onclick = () => {
      this.actions.monument();
      this.panels.close(this.monumentPanel);
    };
    const later = el('button', { class: 'btn', type: 'button' }, copy.mayorPanel.monument.keepPlaying);
    later.onclick = () => this.panels.close(this.monumentPanel);
    this.monumentCity = el('p');
    this.monumentPanel = el(
      'div',
      { id: 'monument', class: 'panel card hidden' },
      close,
      el('h2', { text: copy.mayorPanel.monument.makeYourCityMonument }),
      this.monumentCity,
      el(
        'ul',
        { class: 'ms-benefits' },
        el('li', { text: copy.mayorPanel.monument.cityStaysOnMapForever }),
        el('li', { text: copy.mayorPanel.monument.itFrozen }),
        el('li', { text: copy.mayorPanel.monument.itLeavesLeaderboard }),
        el('li', { text: copy.mayorPanel.monument.youStartOverWithAnd(fmtMoney(STARTING_FUNDS)) }),
        el('li', { text: copy.mayorPanel.monument.thisCannotBeUndone }),
      ),
      el('div', { class: 'row' }, go, later),
    );
    this.panels.register(this.monumentPanel);
    this.root.append(this.monumentPanel);
  }
  private readonly farmStartRow = el('div', { class: 'row' });
  private buildMayor(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.mayorPanel.mayor.close, type: 'button' }, '×');
    close.onclick = () => this.panels.close(this.mayorPanel);
    this.mayorName = el('input', { type: 'text', maxlength: String(MAX_MAYOR_NAME), autocomplete: 'off', spellcheck: 'false' });
    this.mayorCity = el('input', { type: 'text', maxlength: String(MAX_CITY_NAME), autocomplete: 'off', spellcheck: 'false' });
    this.mayorCityRow = el('label', { class: 'mp-field' }, el('span', { text: copy.mayorPanel.mayor.cityName }), this.mayorCity);
    const save = el('button', { class: 'btn primary', type: 'submit' }, copy.mayorPanel.mayor.save);
    const cancel = el('button', { class: 'btn', type: 'button' }, copy.mayorPanel.mayor.close);
    cancel.onclick = () => this.panels.close(this.mayorPanel);
    const form = el(
      'form',
      { class: 'mp-form' },
      el('label', { class: 'mp-field' }, el('span', { text: copy.mayorPanel.mayor.mayorName }), this.mayorName),
      this.mayorCityRow,
      el('div', { class: 'row' }, save, cancel),
    );
    form.onsubmit = (e) => {
      e.preventDefault();
      this.saveMayor();
    };

    const startFarm = el('button', { class: 'btn start-farm', type: 'button' }, uiIcon('farm', 1), copy.farm.bar.start);
    startFarm.onclick = () => {
      this.panels.close(this.mayorPanel);
      this.setStartAs('farm');
      this.toast(copy.farm.start.pick, 'info');
    };
    this.farmStartRow.append(startFarm);
    this.mayorStartText = el('p');
    this.mayorAbandonBtn = el('button', { class: 'btn danger', type: 'button' }, copy.mayorPanel.mayor.abandonMyCity);
    this.mayorAbandonBtn.onclick = () => this.showAbandonConfirm(true);
    this.mayorRetireBtn = el('button', { class: 'btn hidden', type: 'button' }, copy.mayorPanel.mayor.makeItMonument);
    this.mayorRetireBtn.onclick = () => this.toggleMonument(); // (closes this one)
    this.mayorConfirmList = el('ul', { class: 'ms-benefits' });
    this.mayorConfirmBtn = el('button', { class: 'btn danger', type: 'button' }, copy.mayorPanel.mayor.yesAbandonIt);
    this.mayorConfirmBtn.onclick = () => {
      if (!this.actions.abandon()) {
        this.toast(copy.mayorPanel.mayor.notConnectedTryAgainIn, 'error');
        return;
      }
      this.abandonedAt = Date.now();
      this.panels.close(this.mayorPanel);
    };
    const keep = el('button', { class: 'btn', type: 'button' }, copy.mayorPanel.mayor.keepMyCity);
    keep.onclick = () => this.showAbandonConfirm(false);
    this.mayorMonumentBtn = el('button', { class: 'btn hidden', type: 'button' }, copy.mayorPanel.mayor.retireItAsMonumentInstead);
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
      el('h3', { text: copy.mayorPanel.mayor.startOver }),
      this.mayorStartText,
      el('div', { class: 'row' }, this.mayorAbandonBtn, this.mayorRetireBtn),
      this.mayorConfirm,
    );

    this.resume = new ResumePart(this.net, {
      leaving: (farm) =>
        this.state.hasCity ? this.state.cityName || copy.mayorPanel.mayorStart.yourCity : farm ? copy.farm.label(this.state.me?.name ?? '') : null,
      open: () => this.openResume(),
      toast: (msg, kind) => void this.toast(msg, kind),
    });
    this.mayorPanel = el(
      'div',
      { id: 'mayorPanel', class: 'panel card hidden' },
      close,
      el('h2', { text: copy.mayorPanel.mayor.mayor }),
      form,
      this.farmStartRow,
      this.mayorStart,
      this.resume.root,
      soundSwitch(),
      lowGraphicsSwitch(),
    );
    this.panels.register(this.mayorPanel, { onClose: () => this.resume.reset() });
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

  /** The mayor dialog, at the place for a code from another device. */
  private openResume(): void {
    if (this.panels.isOpen(this.mayorPanel)) this.panels.close(this.mayorPanel);
    this.toggleMayor('mayor');
    this.resume.input.focus();
    this.resume.root.scrollIntoView({ block: 'nearest' });
  }

  private saveMayor(): void {
    const name = this.mayorName.value.trim(),
      city = this.mayorCity.value.trim();
    const curName = this.state.me?.name ?? this.net.identity.name ?? '',
      curCity = this.state.cityName;
    if (!name) {
      this.toast(copy.mayorPanel.saveMayor.yourMayorNeedsName, 'error');
      this.mayorName.focus();
      return;
    }
    let ok = true;
    if (name !== curName) ok = this.actions.rename(name) && ok;
    if (curCity && city && city !== curCity) ok = this.actions.renameCity(city) && ok;
    if (!ok) {
      this.toast(copy.mayorPanel.saveMayor.notConnectedTryAgainIn, 'error');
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
    return (this.state.stats?.population ?? 0) >= MONUMENT_MIN_POP && this.state.hasCity;
  }

  /** The "Start over" part of the mayor dialog: only with a city, and worded for a broke city or a healthy one. */
  private refreshMayorStart(): void {
    const owned = this.state.cityPlots,
      s = this.state.stats,
      city = this.state.cityName || copy.mayorPanel.mayorStart.yourCity;
    this.mayorStart.classList.toggle('hidden', owned === 0);
    if (owned === 0) return;
    const funds = s?.funds ?? 0,
      debt = s?.debt ?? 0;
    const canRetire = this.canRetire();
    this.mayorStartText.textContent =
      funds < ABANDON_MAX_FUNDS && debt > 0
        ? copy.mayorPanel.mayorStart.hasRunOutMoneyAnd(city, fmtMoney(debt))
        : copy.mayorPanel.mayorStart.stuckOrWantBuildSomewhere(city, canRetire ? MONUMENT_MIN_POP : null);
    this.mayorConfirmBtn.textContent = copy.mayorPanel.mayorStart.yesAbandonMyCity(this.state.cityName);
    this.mayorMonumentBtn.classList.toggle('hidden', !canRetire);
    this.mayorRetireBtn.classList.toggle('hidden', !canRetire || !this.mayorConfirm.classList.contains('hidden'));
    const plots = owned === 1 ? copy.mayorPanel.mayorStart.yourPlotReleased : copy.mayorPanel.mayorStart.allYourPlotsReleased(owned);
    this.mayorConfirmList.replaceChildren(
      el('li', { text: copy.mayorPanel.mayorStart.withEverythingYouBuiltStill(plots) }),
      el('li', {
        text: copy.mayorPanel.mayorStart.youStartOverWith(fmtMoney(STARTING_FUNDS), funds, STARTING_FUNDS, fmtMoney(funds), debt),
      }),
      el('li', { text: copy.mayorPanel.mayorStart.youCantClaimYourOld(ABANDON_RECLAIM_DAYS) }),
      el('li', { text: copy.mayorPanel.mayorStart.milestonesStartAgainFromZero }),
      el('li', { text: copy.mayorPanel.mayorStart.thisCannotBeUndone }),
    );
  }

  private toggleMonument(): void {
    if (this.panels.isOpen(this.monumentPanel)) {
      this.panels.close(this.monumentPanel);
      return;
    }
    const s = this.state.stats,
      city = this.state.cityName || copy.mayorPanel.monument.yourCity;
    this.monumentCity.textContent = copy.mayorPanel.monument.hasPeople(city, s?.population ?? 0);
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
  /** look at the Sun from a world a solar storm hits (main.ts; null: no space view here) */
  stormLook: ((from: WorldId) => void) | null = null;
  /** follow a flight in the space view, as a double-click on it there does (set by main.ts where there is one) */
  flightFollower: { follow(id: string, tell?: boolean): boolean; locked(): boolean } | null = null;
  /** follow goods on their way: their train or ship (followship.ts; set by main.ts) */
  shipFollower: { follow(id: string): boolean } | null = null;
  private overlayTileMode: boolean | null = null;
  private buildOverlayBar(): void {
    const btns = OVERLAY_MODES.map((m) => {
      const info = OVERLAY_INFO[m];
      const b = el(
        'button',
        { class: 'btn ov-btn', type: 'button', 'data-mode': m, title: copy.toolbar.overlayBar.mapViewNamed(info.name), 'aria-pressed': String(m === 'none') },
        `${info.icon} ${m === 'none' ? copy.toolbar.overlayBar.normal : info.name}`,
      );
      b.onclick = () => {
        this.autoOverlay = null;
        this.setOverlay(m);
      };
      return b;
    });
    this.overlayLegend = el('div', { class: 'ov-legend hidden' });
    this.overlayBody = el(
      'div',
      { class: 'ov-body hidden', id: 'ovBody' },
      el('div', { class: 'ov-buttons', role: 'group', 'aria-label': copy.toolbar.overlayBar.mapViewLabel }, ...btns),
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
        title: copy.toolbar.overlayBar.mapViews,
      },
      copy.toolbar.overlayBar.mapViewTitle,
    );
    this.overlayToggle.onclick = () => this.setOverlayOpen(this.overlayBody.classList.contains('hidden'));
    // zoomed out the map views don't apply: the corner holds the weather switch instead
    this.weatherBtn = el(
      'button',
      {
        class: 'btn ov-toggle hidden',
        type: 'button',
        title: copy.toolbar.overlayBar.cloudsOnWorldMap,
      },
      copy.toolbar.overlayBar.weather,
    );
    this.weatherBtn.onclick = () => {
      this.renderer.weather.setEnabled(!this.renderer.weather.enabled);
      this.refreshWeatherBtn();
    };
    this.globeBtn = el(
      'button',
      { class: 'btn ov-toggle globe-btn hidden', type: 'button', title: copy.toolbar.overlayBar.seeWorldAsGlobe },
      copy.toolbar.overlayBar.globe,
    );
    this.globeBtn.onclick = () => this.setGlobeShown(this.onGlobeToggle?.() ?? false);
    this.overlayBar = el(
      'div',
      { id: 'overlays', class: 'panel' },
      el('div', { class: 'ov-row' }, this.globeBtn, this.weatherBtn),
      this.overlayToggle,
      this.overlayBody,
    );
    this.root.append(this.overlayBar);
    this.refreshViews();
    this.setOverlayOpen(this.viewsOpen());
    this.refreshWeatherBtn();
    this.refreshOverlayMode();
    this.renderer.on('camera', () => this.refreshOverlayMode());
    // (low graphics has no clouds: no Weather switch)
    onLowGraphics(() => {
      this.overlayTileMode = null;
      this.refreshOverlayMode();
    });
  }
  /** Map views on this world: a city's where there can be a city, the ground's on Venus (style.css hides the menu's button
   *  elsewhere; this keeps its buttons and V from showing there too). */
  private hasViews(): boolean {
    const { def } = this.state.here;
    return def.home === 'city' || def.views === 'ground';
  }
  /** The next map view (V). */
  private cycleOverlay(): void {
    if (!this.hasViews()) return;
    if (this.state.here.def.views === 'ground' && this.overlayToggle.classList.contains('hidden')) return;
    const modes = viewsOf(this.state.here.def).filter((m) => m !== 'routes' || this.routesView);
    const i = modes.indexOf(this.renderer.overlay.mode);
    this.autoOverlay = null;
    this.setOverlay(modes[(i + 1) % modes.length]);
  }
  /** The map views of the world on the screen, and no other's. */
  private refreshViews(): void {
    const { def } = this.state.here,
      views = viewsOf(def);
    this.root.dataset.views = def.views; // (style.css: no city's views where there can be no city)
    for (const b of this.overlayBar.querySelectorAll<HTMLButtonElement>('.ov-btn')) {
      const m = b.dataset.mode as OverlayMode;
      b.classList.toggle('hidden', !views.includes(m) || (m === 'routes' && !this.routesView));
    }
    this.overlayToggle.title = def.views === 'ground' ? copy.toolbar.overlayBar.mapViewsVenus : copy.toolbar.overlayBar.mapViews;
  }
  /** Zoomed in: the map view menu; zoomed out: the weather switch. In space, whatever the flat map's zoom (a flight
   *  followed from the Missions dialog leaves it zoomed in), never the map views. */
  private refreshOverlayMode(): void {
    const tile = (this.renderer.isTileMode() || this.renderer.passing) && !this.globeOpen; // (passing: no switches for a second or two)
    if (tile === this.overlayTileMode) return;
    this.overlayTileMode = tile;
    const { def } = this.state.here;
    // on the globe they follow what it looks at: Globe for a world with a flat map, Weather for the Earth (and its
    // clouds there need my weather satellite); following a craft, neither
    const focus = this.globeOpen ? this.globeFocus : this.state.here.world;
    // (the ground's show at every zoom, and on its globe; a city's only where there can be one: not on the Moon)
    const views = this.hasViews() && (tile || (def.views === 'ground' && !this.flatLocked && focus === this.state.here.world));
    this.weatherBtn.classList.toggle(
      'hidden',
      tile || lowGraphics() || (!this.globeOpen && !def.weather) || (this.globeOpen && (focus !== 'earth' || !this.hasWeatherSat())),
    );
    this.globeBtn.classList.toggle('hidden', tile || !this.onGlobeToggle || !this.globeUnlocked || this.flatLocked || !isWorldId(focus));
    this.overlayToggle.classList.toggle('hidden', !views);
    this.overlayBody.classList.toggle('hidden', !views || this.overlayToggle.getAttribute('aria-expanded') !== 'true');
    this.overlayBar.classList.toggle('open', views && this.overlayToggle.getAttribute('aria-expanded') === 'true');
    // (nothing in it, following a craft: no empty box in the corner)
    this.overlayBar.classList.toggle(
      'hidden',
      [this.weatherBtn, this.globeBtn, this.overlayToggle].every((b) => b.classList.contains('hidden')),
    );
  }
  /** The globe view is there before your first city, and after that comes with an observatory: a city that has one
   *  standing sees the 🌐 Globe button. */
  get globeUnlocked(): boolean {
    return !this.state.hasCity || this.state.spaceOpen;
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
  /** On a world where nothing of mine has landed yet: the globe only, no Globe button to leave it by. */
  private flatLocked = false;
  setFlatLocked(locked: boolean): void {
    if (locked === this.flatLocked) return;
    this.flatLocked = locked;
    this.overlayTileMode = null;
    this.refreshOverlayMode();
  }
  /** What the globe looks at: a body, or null while it follows a craft. */
  private globeFocus: BodyId | null = null;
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
    this.venus.setGlobe(on);
    this.mars.setGlobe(on);
    this.root.classList.toggle('in-space', on); // (no tools, demand or minimap out there: style.css)
    // a toggle, like Weather beside it: lit while the globe is open, pressed again for the flat map
    this.globeBtn.classList.toggle('active', on);
    this.globeBtn.setAttribute('aria-pressed', String(on));
    this.globeBtn.title = on ? copy.toolbar.globeShown.backFlatMap : copy.toolbar.globeShown.seeWorldAsGlobe;
    this.overlayTileMode = null;
    this.refreshOverlayMode();
  }
  /** what had the focus as we went into the cockpit */
  private cockpitFocus: HTMLElement | null = null;
  /** In a lander's cockpit nothing of the page shows or can be reached but what is marked data-cockpit (style.css), no
   *  dialog opens, and no toast comes up, then or afterwards; out of it all is as it was. */
  setCockpit(on: boolean): void {
    document.body.classList.toggle('in-cockpit', on);
    setCockpitKeys(on);
    if (on === this.panels.held) return;
    this.panels.held = on;
    const a = document.activeElement;
    if (on) {
      this.cockpitFocus = a instanceof HTMLElement && a !== document.body ? a : null;
      this.cockpitFocus?.blur();
      return;
    }
    if (this.cockpitFocus?.isConnected && (!a || a === document.body)) this.cockpitFocus.focus({ preventScroll: true });
    this.cockpitFocus = null;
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
    this.overlayBar.querySelector<HTMLElement>('.ov-btn[data-mode="routes"]')?.classList.toggle('hidden', !on || this.state.here.def.views !== 'city');
    if (!on && this.renderer.overlay.mode === 'routes') this.setOverlay('none');
  }

  private setOverlayOpen(open: boolean): void {
    this.overlayBody.classList.toggle('hidden', !open);
    this.overlayToggle.setAttribute('aria-expanded', String(open));
    this.overlayBar.classList.toggle('open', open);
    this.keepViewsOpen(open);
    this.refreshOverlayToggle();
  }
  /** The map views' menu, open or shut as last left (a farm's too). */
  viewsOpen(): boolean {
    try {
      return localStorage.getItem('globalcity.mapViewOpen') === '1';
    } catch {
      return false;
    }
  }
  keepViewsOpen(open: boolean): void {
    try {
      localStorage.setItem('globalcity.mapViewOpen', open ? '1' : '0');
    } catch {
      /* ignore */
    }
  }
  private refreshOverlayToggle(): void {
    const m = this.renderer.overlay.mode,
      info = OVERLAY_INFO[m];
    const open = !this.overlayBody.classList.contains('hidden');
    this.overlayToggle.textContent = `${m === 'none' ? copy.toolbar.overlayBar.mapViewTitle : `${info.icon} ${info.name}`} ${open ? '▴' : '▾'}`;
    this.overlayToggle.classList.toggle('active', m !== 'none');
  }
  /** Turn the map view off; false when it was already off. */
  clearOverlay(): boolean {
    if (this.renderer.overlay.mode === 'none') return false;
    this.autoOverlay = null;
    this.setOverlay('none');
    return true;
  }

  private anyHeliBase(): boolean {
    for (const _ of this.renderer.customs.ofKind('helibase')) return true;
    return false;
  }

  /** another map view is on (main.ts: the globe has it too) */
  onView: (() => void) | null = null;
  setOverlay(m: OverlayMode): void {
    this.renderer.overlay.setMode(m);
    for (const b of this.overlayBar.querySelectorAll<HTMLButtonElement>('.ov-btn')) {
      const on = b.dataset.mode === m;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const info = OVERLAY_INFO[m];
    const note = m === 'fire' ? copy.overlays.overlayInfo.fire.note(this.renderer.overlay.fireRangeOf(this.state.me?.id)) : info.note;
    this.overlayLegend.replaceChildren(
      ...[...info.legend, ...(m === 'fire' && this.anyHeliBase() ? [HELI_BASE_KEY] : [])].map((l) =>
        el('span', { class: 'ov-key' }, el('i', { style: `background:${l.color}` }), l.label),
      ),
      ...(note ? [el('p', { class: 'ov-note', text: note })] : []),
    );
    this.overlayLegend.classList.toggle('hidden', m === 'none');
    this.refreshOverlayToggle();
    if (m !== 'none' && !this.renderer.isTileMode() && this.state.here.def.views === 'city') this.toast(copy.toolbar.overlay.zoomInSeeMapView, 'info');
    this.renderer.invalidate();
    this.onView?.();
  }

  // ---------- Moon bases (moonui.ts) ----------
  /** the spaceport's missions */
  private launchPanel!: LaunchPanel;
  /** the rover test yard's practice panel (roveryard.ts) */
  roverYard!: RoverYardPanel;
  /** a Moon module's dialog */
  private modulePanel!: ModulePanel;
  /** the Moon: its toolbar, my base's panel and the Moon stats (the dock's My base, Base and Moon stats) */
  /** my landers on Venus, beside its map */
  venus!: VenusPanel;
  mars!: MarsPanel;
  /** the goods market, opened from my seaport or Grand Central */
  market!: MarketPanel;
  private venusStats!: VenusStats;
  private marsStats!: MarsStats;
  private survey!: SurveyPanel;
  private moon!: { bar: MoonToolbar; base: BasePanel; stats: MoonStats };
  private buildMoon(): void {
    const toast = (msg: string, kind: ToastKind): HTMLElement => this.toast(msg, kind);
    this.launchPanel = new LaunchPanel(this.state, this.actions, this.panels, {
      canFollow: () => !!this.flightFollower,
      locked: () => this.flightFollower?.locked() ?? false,
      follow: (id, tell) => this.flightFollower?.follow(id, tell),
      toSea: (x, y) => this.goToEarthTile(x, y, 2),
      toVenus: () => this.venus.show(),
      toMars: () => this.mars.show(),
      mayor: () => this.net.identity,
      toast,
    });
    this.venus = new VenusPanel(this.state, this.actions, this.renderer, this.sheet);
    this.mars = new MarsPanel(this.state, this.actions, this.renderer);
    this.roverYard = new RoverYardPanel(gameYard(this.state, this.actions), this.panels);
    // (the Mars panel's program tried in the yard's sandbox first)
    this.mars.onSandbox = (text) => this.roverYard.openSandbox(text);
    const bar = new MoonToolbar(this.state, this.actions, this.renderer, this.icons);
    toolGrip(bar.root, () => this.measureOverlay());
    const mods = (this.modulePanel = new ModulePanel(this.state, this.actions, this.panels, toast));
    const base = new BasePanel(this.state, this.actions, this.panels, (m) => {
      if (this.state.baseHere) this.actions.flyToTile(m.x + 1, m.y + 1, Math.max(this.renderer.cam.zoom, 2));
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
      (b) => this.launchPanel.openRescue(b.id),
    );
    this.moon = { bar, base, stats };
    this.market = new MarketPanel({
      state: this.state,
      panels: this.panels,
      send: (m) => this.net.send(m),
      shipments: () => ({ list: this.renderer.tradeLayer.list, now: this.renderer.tradeLayer.now() }),
      follow: (id) => this.shipFollower?.follow(id) ?? false,
      mapTiles: () => this.renderer.mapTiles,
    });
    this.venusStats = new VenusStats(this.state, this.panels);
    this.marsStats = new MarsStats(this.state, this.panels, () => this.net.send({ t: 'marsStats' }));
    this.survey = new SurveyPanel(this.state, this.actions, this.renderer, this.panels);
    this.mars.onSurvey = () => this.openSurvey();
    this.venus.onChange = () => this.refreshDock();
    this.mars.onChange = () => this.refreshDock();
    this.mars.onCard = (card, x, y) => this.showCard(card, x, y);
    // (20 s before a command reaches the rover: a toast with a button that takes the map there; a click anywhere on it too)
    this.mars.onHeadsUp = (msg, label, go) => {
      const t = this.toast(msg, 'info', 20_000);
      t.classList.add('clickable');
      t.append(' ', el('button', { class: 'btn small primary', type: 'button' }, label));
      t.onclick = () => {
        go();
        this.dismissToast(t);
      };
    };
    bar.openBase = () => base.toggle();
    // (on Mars: the base's own part in the Base panel; it and a machine's panel share the right side, one at a time)
    base.extra = () => (this.state.here.world === 'mars' ? this.mars.baseSection() : []);
    base.onOpen = () => this.mars.close();
    this.mars.onOpen = () => this.panels.close(base.root);
    const hud = new MoonHud(this.state, () => base.toggle());
    this.baseEnergy = new BaseEnergy(this.state, this.panels, (x, y, aside) => {
      const zoom = Math.max(this.renderer.cam.zoom, 2);
      this.actions.flyToTile(x - aside / (TILE_PX * zoom), y, zoom);
    });
    hud.onEnergy = () => this.baseEnergy?.toggle();
    hud.render();
    // (its crew, in place of my population: style.css)
    const [crew, ...rest] = hud.stats;
    this.dateStat.before(crew);
    this.dateStat.after(...rest);
    this.root.append(
      this.launchPanel.root,
      this.roverYard.root,
      bar.root,
      base.root,
      mods.root,
      hud.box,
      this.baseEnergy.root,
      stats.root,
      this.venus.root,
      this.mars.root,
      this.market.root,
      this.venusStats.root,
      this.marsStats.root,
      this.survey.root,
    );
    this.backBtn.after(bar.landBtn);
    bar.refresh();
  }

  // ---------- budget ----------
  private buildBudget(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.cityPanels.budget.close }, '×');
    close.onclick = () => this.panels.close(this.budgetPanel);
    this.budgetTable = el('table', { class: 'budget-table' });
    this.budgetPanel = el('div', { id: 'budgetPanel', class: 'panel card hidden' }, close, el('h2', { text: copy.cityPanels.budget.budget }), this.budgetTable);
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
    this.budgetTable.replaceChildren(...budgetRows(b, s?.debt ?? 0, this.state.time.year, past));
    this.budgetTable.title = copy.cityPanels.budget.taxesWhatHomesAndJobs;
  }

  // ---------- milestones ----------
  private buildResearch(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.progress.research.close }, '×');
    close.onclick = () => this.panels.close(this.research);
    this.researchBody = el('div', { class: 'ms-rows' });
    this.researchBell = new PushBell(
      'research',
      copy.progress.research.researchNotifications,
      () => this.net.identity,
      (msg, kind) => this.toast(msg, kind),
    );
    this.research = el(
      'div',
      { id: 'research', class: 'panel card hidden' },
      close,
      el('h2', { text: copy.progress.research.research }),
      el('p', {
        class: 'muted',
        text: copy.progress.research.everyCityWithUniversityContributes,
      }),
      this.researchBell.root,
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
    const close = el('button', { class: 'btn ghost round close', title: copy.cityPanels.cityHistory.close }, '×');
    close.onclick = () => this.panels.close(this.historyPanel);
    this.historyList = el('datalist', { id: 'historyCities' });
    this.historyPick = el('input', {
      type: 'search',
      class: 'ch-pick',
      list: 'historyCities',
      placeholder: copy.cityPanels.cityHistory.findCity,
      'aria-label': copy.cityPanels.cityHistory.city,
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
      el('h2', { text: copy.cityPanels.cityHistory.cityHistory }),
      this.historyPick,
      this.historyList,
      this.historyBody,
      el('p', { class: 'muted ch-hint', text: copy.cityPanels.cityHistory.orClickCityWithQuery }),
    );
    this.panels.register(this.historyPanel);
    this.root.append(this.historyPanel);
  }
  toggleCityHistory(): void {
    if (this.panels.isOpen(this.historyPanel)) {
      this.panels.close(this.historyPanel);
      return;
    }
    this.historyBody.replaceChildren(el('p', { class: 'muted', text: copy.cityPanels.cityHistory.loading }));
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
      this.historyBody.replaceChildren(el('p', { class: 'muted', text: copy.cityPanels.cityHistory.noCityYet }));
      return;
    }
    const last = c.history[c.history.length - 1];
    const name = c.cityName || copy.cityPanels.cityHistory.unnamed;
    const head = el(
      'div',
      { class: 'ch-head' },
      el('strong', { text: name }),
      el('span', { class: 'muted', text: copy.cityPanels.cityHistory.people(c.mayor, last?.[1] ?? 0, last?.[2] ?? 0) }),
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
        el('h3', { text: copy.cityPanels.cityHistory.population }),
        cityPopulationChart(pop, name, fmtCompact),
        el('h3', { text: copy.cityPanels.cityHistory.funds }),
        cityFundsChart(funds, income, name),
        ...(c.rates?.length ? [el('h3', { text: copy.cityPanels.cityHistory.crimeTrafficSchoolsAndParks }), ratesChart(c.rates, name)] : []),
        ...(c.co2?.length ? [el('h3', { text: copy.cityPanels.cityHistory.coYear }), co2Chart(c.co2, copy.cityPanels.cityHistory.sCoYear(name))] : []),
      ),
      energy: el('div', { class: 'ch-view', role: 'tabpanel' }, ...this.cityEnergyView(c, rangeButtons)),
      budget: el('div', { class: 'ch-view', role: 'tabpanel' }, ...this.cityBudgetView(c)),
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
      const b = el('button', { class: 'btn world-tab', type: 'button', role: 'tab' }, HISTORY_TAB_LABELS[t]);
      b.onclick = () => select(t);
      btns.set(t, b);
      tabs.append(b);
    }
    select(this.historyTab);
    this.historyBody.replaceChildren(head, tabs, ...HISTORY_TABS.map((t) => views[t]));
  }
  /** the City history dialog's tab (kept as cities are picked) */
  private historyTab: HistoryTab = 'history';
  /** The City history dialog's Energy tab: the Energy panel's content for that city, power now and over time. */
  private cityEnergyView(c: NonNullable<Extract<ServerMsg, { t: 'cityHistory' }>['city']>, range: () => HTMLElement): HTMLElement[] {
    const chart = c.power?.length
      ? [el('div', { class: 'en-chart' }, el('h3', { text: copy.cityPanels.cityEnergyView.overTime }), range(), powerChart(c.power, fmtPower))]
      : [];
    if (!c.energy) return [el('p', { class: 'muted', text: copy.cityPanels.cityEnergyView.noEnergyFiguresFromThis }), ...chart];
    const { meter, table, facts } = energyDetails(c.energy);
    return [meter, ...(table ? [table] : []), ...chart, facts];
  }

  /** The City history dialog's Budget tab: the Budget panel's table for that city (nothing from old servers). */
  private cityBudgetView(c: NonNullable<Extract<ServerMsg, { t: 'cityHistory' }>['city']>): HTMLElement[] {
    if (!c.budget) return [];
    const past = window.matchMedia('(max-width: 760px)').matches ? 1 : 2;
    const rows = budgetRows(c.budget, c.debt ?? 0, this.state.time.year, past);
    return [el('table', { class: 'budget-table', title: copy.cityPanels.budget.taxesWhatHomesAndJobs }, ...rows)];
  }

  // ---------- energy (the power line in the city panel, or Shift+E) ----------
  private energyPanel!: HTMLElement;
  /** (kept as the content is redrawn: the dialog is labelled by it) */
  private readonly energyTitle = el('h2', { text: copy.common.ui.energy });
  private buildEnergy(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.cityPanels.energy.close }, '×');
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
  /** the Energy panel on the Moon and Mars: a base's */
  private baseEnergy: BaseEnergy | null = null;
  toggleEnergy(): void {
    // (on a world with my base: its own)
    if (this.state.here.world === 'moon' || this.state.here.world === 'mars') return void this.baseEnergy?.toggle();
    if (this.panels.isOpen(this.energyPanel)) {
      this.panels.close(this.energyPanel);
      return;
    }
    if (!this.state.hasCity) return;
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
      el('h3', { text: copy.cityPanels.energyHistory.overTime }),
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
    const box = el('div', { class: 'graph-range', role: 'group', 'aria-label': copy.welcome.rangePicker.timeRange });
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
    const close = el('button', { class: 'btn ghost round close', title: copy.cityPanels.emissions.close }, '×');
    close.onclick = () => this.panels.close(this.emissionsPanel);
    this.emissionsBody = el('div');
    this.emissionsPanel = el(
      'div',
      { id: 'emissionsPanel', class: 'panel card hidden' },
      close,
      el('h2', { text: copy.cityPanels.emissions.emissions }),
      this.emissionsBody,
    );
    this.panels.register(this.emissionsPanel);
    this.root.append(this.emissionsPanel);
  }
  toggleEmissions(): void {
    if (this.panels.isOpen(this.emissionsPanel)) {
      this.panels.close(this.emissionsPanel);
      return;
    }
    this.emissionsBody.replaceChildren(el('p', { class: 'muted', text: copy.cityPanels.emissions.loading }));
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
        el('td', {}, el('strong', { text: c.cityName || copy.cityPanels.emissions.unnamed }), el('span', { class: 'muted', text: ` ${c.mayor}` })),
        el('td', { class: 'num', text: fmtMt(c.mt) }),
        el('td', { class: 'num', text: share(c.mt) }),
      ),
    );
    if (msg.mine && msg.mine.rank > msg.top.length) {
      const name = this.state.me?.cityName || copy.cityPanels.emissions.myCity;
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
      ? el(
          'table',
          { class: 'budget-table em-table' },
          el(
            'tr',
            {},
            ...['#', copy.cityPanels.emissions.city, copy.cityPanels.emissions.co, copy.cityPanels.emissions.share].map((h) => el('th', { text: h })),
          ),
          ...rows,
        )
      : el('p', { class: 'muted', text: copy.cityPanels.emissions.nobodyHasEmittedAnythingYet });
    const now = this.state.stats?.co2Sources;
    const mine = now
      ? el(
          'dl',
          { class: 'en-facts' },
          el('dt', { text: copy.cityPanels.emissions.total }),
          el('dd', { text: copy.cityPanels.emissions.year(fmtMt(now.coal + now.industry + now.traffic)) }),
          ...(['coal', 'industry', 'traffic'] as Co2Source[]).flatMap((k) => [el('dt', { text: CO2_NAMES[k] }), el('dd', { text: fmtMt(now[k]) })]),
        )
      : null;
    this.emissionsBody.replaceChildren(
      el('h3', { text: copy.cityPanels.emissions.worldCoYear }),
      this.rangePicker(this.emissionsRange, (r) => {
        this.emissionsRange = r;
        this.net.send({ t: 'emissions', ...rangeField(r) });
      }),
      co2Chart(msg.world, copy.cityPanels.emissions.worldCoYear),
      el('h3', { text: copy.cityPanels.emissions.mostEmitted(EMISSIONS_TOP_YEARS) }),
      top,
      ...(mine ? [el('h3', { text: copy.cityPanels.emissions.myCityNow }), mine] : []),
    );
  }

  // ---------- how time works (the date in the top bar) ----------
  /** (kept as the content is redrawn: the dialog is labelled by it) */
  private readonly timeTitle = el('h2', { text: copy.common.ui.timeInGlobalcity });
  private buildTime(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.topbar.time.close }, '×');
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
    const mins = (m: number): string => (m === 2.5 ? copy.topbar.time.n2Minutes : copy.topbar.time.minuteS(m));
    const sciPerHour = Math.round((3_600_000 / TICK_MS) * scienceAt(1)).toLocaleString('en-US');
    const row = (icon: string, title: string, text: string): HTMLElement =>
      el('div', { class: 'tm-row' }, el('span', { class: 'tm-ico' }, icon), el('div', {}, el('strong', { text: title }), el('div', { class: 'muted', text })));
    const rows = [
      row('🌗', copy.topbar.time.dayAndNight, copy.topbar.time.realSun),
      row('❄️', copy.topbar.time.seasons, copy.topbar.time.realMonth),
      row('🌧️', copy.topbar.time.weather, copy.topbar.time.realClouds),
      row('💤', copy.topbar.time.whenYouAway, copy.topbar.time.afterYouLeave(mins(CITY_FREEZE_MS / 60_000))),
      row('🔬', copy.topbar.time.research, copy.topbar.time.countedInRealTime(sciPerHour)),
    ];
    const close = this.timePanel.querySelector('.close')!;
    this.timePanel.replaceChildren(
      close,
      this.timeTitle,
      el(
        'div',
        { class: 'tm-clock' },
        el('div', { class: 'tm-now', text: this.dateNow() }),
        el('p', {}, copy.topbar.time.gameTimeRunsFast(dayS, mins(monthMin), mins(yearMin), yearsPerDay, START_YEAR)),
      ),
      el('h3', { text: copy.topbar.time.onRealClock }),
      el('p', { class: 'muted', text: copy.topbar.time.everythingElseKeepsRealTime }),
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
        this.state.here.ownsChunk(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK)),
      );
      if (mine) this.net.send({ t: 'query', x: mine.x + 1, y: mine.y + 1 });
    }
    this.refreshResearch();
    void this.researchBell.refresh();
  }

  private refreshResearch(): void {
    if (!this.research || this.research.classList.contains('hidden')) return;
    const sci = this.state.science;
    if (!sci) {
      this.researchBody.replaceChildren(el('p', { class: 'muted', text: copy.progress.research.waitingForServer }));
      return;
    }
    const summary = el(
      'div',
      { class: 'rs-summary' },
      sciAmount(sci.pool),
      copy.progress.research.soFar,
      sciAmount(sci.perHour),
      copy.progress.research.hourFromFundedUniversitY(sci.universities),
    );
    const next = TECHS.find((t) => sci.pool < t.cost);
    const row = (t: TechDef): HTMLElement => {
      const done = sci.pool >= t.cost;
      const prev = TECHS[TECHS.indexOf(t) - 1]?.cost ?? 0;
      const pct = done ? 100 : Math.max(0, Math.min(100, ((sci.pool - prev) / (t.cost - prev)) * 100));
      let icon: HTMLElement;
      if (t.picture) icon = el('img', { class: 'ms-icon', src: versioned(`/assets/ui/${t.picture}.png`), alt: '' });
      else this.icons.paint((icon = el('canvas', { class: 'ms-icon' })), techIcon(t), 72);
      const unlocks = techUnlocksFor(t, this.state.space);
      const status = done
        ? el('div', {
            class: 'ms-status ready',
            text: t.tools.length ? copy.progress.research.researchedEveryCityCanBuild : copy.progress.research.researchedOpenEveryCity,
          })
        : el(
            'div',
            { class: 'ms-progress' },
            el('div', { class: 'ms-bar' }, el('div', { class: 'ms-fill', style: `width:${pct.toFixed(1)}%` })),
            t === next
              ? el('span', { class: 'ms-status locked' }, sciAmount(t.cost - sci.pool), copy.progress.research.go(estimateText(t.cost, sci)))
              : el('span', {
                  class: 'ms-status locked',
                  text: copy.progress.research.afterAtTodaysRate(TECHS[TECHS.indexOf(t) - 1].name.toLowerCase(), estimateText(t.cost, sci)),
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
          ...(unlocks ? [el('div', { class: 'ms-meta', text: copy.progress.research.unlocks(unlocks) })] : []),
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
      : el('p', { class: 'muted', text: copy.progress.research.nobodyYet });
    const uni = this.researchUni ? [this.researchUniRow(this.researchUni)] : [];
    // the research under way and the one after it (what is done needs no row; what is further off can wait; a secret
    // one, the space techs after spaceflight, not before what it waits for is researched)
    const at = next ? TECHS.indexOf(next) : TECHS.length;
    const techRows = TECHS.slice(at, at + 2)
      .filter((t) => techShown(t, sci.pool))
      .map(row);
    if (!techRows.length) techRows.push(el('p', { class: 'muted', text: copy.progress.research.everyTechnologyHasBeenResearched }));
    this.researchBody.replaceChildren(...uni, summary, ...techRows, el('h3', { text: copy.progress.research.topContributors }), top);
  }

  private buildMilestones(): void {
    const close = el('button', { class: 'btn ghost round close', title: copy.progress.milestones.close }, '×');
    close.onclick = () => this.panels.close(this.milestones);
    this.msRows = el('div', { class: 'ms-rows' });
    this.milestones = el(
      'div',
      { id: 'milestones', class: 'panel card hidden' },
      close,
      el('h2', { text: copy.progress.milestones.milestones }),
      el('p', { class: 'muted', text: copy.progress.milestones.asYourCityGrowsIt }),
      this.msRows,
    );
    this.panels.register(this.milestones);
    this.root.append(this.milestones);
  }
  toggleMilestones(): void {
    if (!this.panels.toggle(this.milestones)) return;
    this.refreshMilestones();
    this.actions.askVenus(); // (venusRow)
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
      if (MILESTONE_BUILDINGS[b].afterResearch) return false; // (a secret till then: buried power lines)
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
        ? { cls: 'done', text: copy.progress.milestones.builtOnePerCity }
        : waiting
          ? { cls: 'locked', text: copy.progress.milestones.reachedIt(waiting.text) }
          : unlocked
            ? { cls: 'ready', text: copy.progress.milestones.unlockedBuildItFromToolbar }
            : { cls: 'locked', text: copy.progress.milestones.morePeople(m.pop - peak) };
      const pct = Math.max(0, Math.min(100, (peak / m.pop) * 100));
      const t = TOOLS[m.tool];
      return el(
        'div',
        { class: `ms-row ${status.cls}`, 'data-ms': b },
        this.msIcon(b),
        el(
          'div',
          { class: 'ms-body' },
          el('div', { class: 'ms-head' }, el('strong', { text: m.name }), el('span', { class: 'chip', text: copy.progress.milestones.people(m.pop) })),
          el('ul', { class: 'ms-benefits' }, ...m.benefits.map((x) => el('li', { text: x }))),
          el('div', { class: 'ms-meta muted', text: copy.progress.milestones.tiles(fmtMoney(t.cost), t.w ?? t.size, t.h ?? t.size) }),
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
    const tag = (r: HTMLDivElement, id: string): HTMLDivElement => ((r.dataset.ms = id), r);
    rows.unshift(tag(this.grandCentralRow(), 'grandcentral'));
    // a base on the Moon: once the city has a spaceport to launch from (or has its base); then one at a time: its
    // first helium 3, then fusion power
    const has = (id: string): boolean => st?.unlocked?.includes(id) ?? false;
    const moon: HTMLDivElement[] = [];
    if ((st?.built?.spaceport ?? 0) > 0 || has(MOONBASE_MILESTONE.id)) moon.push(tag(this.moonBaseRow(), MOONBASE_MILESTONE.id));
    if (has(MOONBASE_MILESTONE.id) || has(HELIUM3_MILESTONE.id)) moon.push(tag(this.helium3Row(), HELIUM3_MILESTONE.id));
    if (has(HELIUM3_MILESTONE.id) || has(FUSION_MILESTONE.id)) moon.push(tag(this.fusionRow(), FUSION_MILESTONE.id));
    // a first trade: once the city has a station or a port to trade from
    if ((st?.built?.grandcentral ?? 0) > 0 || (st?.built?.seaport ?? 0) > 0 || has(TRADE_MILESTONE.id)) rows.unshift(tag(this.tradeRow(), TRADE_MILESTONE.id));
    const venus = this.venusRow();
    // the rover to Mars: once its mission shows in the Launch panel (or the city has the milestone)
    const rover = this.state.space?.cant && 'marsrover' in this.state.space.cant;
    const mars = rover || has(ROVER_LAUNCH_MILESTONE.id) ? [tag(this.roverRow(), ROVER_LAUNCH_MILESTONE.id)] : [];
    if (has(DEPOT_MILESTONE.id)) mars.push(tag(this.depotRow(), DEPOT_MILESTONE.id)); // (no word of it till then)
    // the Mars base: once its crew rocket shows in the Launch panel (or the city has the milestone)
    // (its steps before it, in order, with it)
    // (or the survey complete, the repair depot: a city with no spaceport yet sees them too, Dec 22)
    if ((this.state.space?.cant && 'marscrew' in this.state.space.cant) || has(DEPOT_MILESTONE.id) || has(MARSBASE_MILESTONE.id))
      mars.push(
        ...MARS_STEPS.map((m, i) => tag(this.marsStepRow(i), m.id)),
        tag(this.marsBaseRow(), MARSBASE_MILESTONE.id),
        ...MARS_PEOPLE.map((m) => tag(this.marsPeopleRow(m), m.id)),
      );
    rows.unshift(...moon, ...mars, ...(venus ? [tag(venus, VENUS_MILESTONE.id)] : []));
    // the discoveries: hidden until reached (they count towards the city's milestones all the same)
    for (const d of DISCOVERIES) if (st?.unlocked?.includes(d.id)) rows.unshift(tag(this.discoveryRow(d), d.id));
    if (st?.unlocked?.includes('university')) rows.unshift(tag(this.scienceMilestoneRow(), SCIENCE_MILESTONE.id)); // research needs a university first
    // what is still to unlock first (not reached yet, or reached but waiting on research or people), in the same order;
    // then what the city has, the latest first (stats.unlocked is in the order it got them)
    const pending = (r: HTMLElement): boolean => r.classList.contains('locked') || r.querySelector('.ms-status.locked') !== null;
    const got = (r: HTMLElement): number => st?.unlocked?.indexOf(r.dataset.ms ?? '') ?? -1;
    const done = rows.filter((r) => !pending(r)).sort((a, b) => got(b) - got(a)); // stable: ties keep the panel order
    this.msRows.replaceChildren(...rows.filter(pending), ...done);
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
              text: built ? copy.progress.scienceMilestoneRow.builtOnePerCity : copy.progress.scienceMilestoneRow.unlockedBuildObservatoryFromToolbar,
            })
          : el(
              'div',
              { class: 'ms-progress' },
              el('div', { class: 'ms-bar' }, el('div', { class: 'ms-fill', style: `width:${((have / M.need) * 100).toFixed(1)}%` })),
              have > 0
                ? el('span', { class: 'ms-status locked' }, sciAmount(Math.floor(have)), copy.progress.scienceMilestoneRow.of, sciAmount(M.need))
                : el('span', { class: 'ms-status locked', text: M.unlock }),
            ),
      ),
    );
  }

  /** A discovery's row (discover.ts), once reached: a line for each building it unlocked (one waiting on research, the
   *  spaceport, only once researched: space stays a secret till then), or what it is. */
  private discoveryRow(d: DiscoveryDef): HTMLDivElement {
    const st = this.state.stats,
      peak = st?.peakPop ?? 0;
    const shown = d.unlocks.filter((u) => this.researched(u.tool));
    const line = (text: string, i = 0): HTMLElement => el('ul', { class: 'ms-benefits', ...(i ? { style: 'margin-top:10px' } : {}) }, el('li', { text }));
    const isBuilt = (tool: ToolId): boolean => tool === 'spaceport' && (st?.built?.spaceport ?? 0) >= 1;
    const parts = shown.flatMap((u, i) => {
      const t = TOOLS[u.tool];
      const status = isBuilt(u.tool)
        ? { cls: 'done', text: copy.progress.discoveryRow.builtOnePerCity }
        : u.pop !== undefined && peak < u.pop
          ? { cls: 'locked', text: copy.progress.milestones.morePeople(u.pop - peak) }
          : null;
      return [
        line(u.line, i),
        el('div', { class: 'ms-meta muted', text: copy.progress.discoveryRow.tiles(fmtMoney(t.cost), toolW(t), toolH(t)) }),
        ...(status ? [el('div', { class: `ms-status ${status.cls}`, text: status.text })] : []),
      ];
    });
    if (!shown.length && d.line) parts.push(line(d.line));
    const c = el('canvas', { class: 'ms-icon' });
    this.icons.paint(c, shown[0]?.tool ?? 'observatory', 72); // (found with the observatory's globe)
    return el(
      'div',
      { class: `ms-row ${shown.every((u) => isBuilt(u.tool)) ? 'done' : 'ready'}` },
      c,
      el(
        'div',
        { class: 'ms-body' },
        el('div', { class: 'ms-head' }, el('strong', { text: d.name }), el('span', { class: 'chip', text: copy.progress.discoveryRow.discovery(d.icon) })),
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
      ? { cls: 'done', text: copy.progress.moonBaseRow.builtOnePerCity }
      : unlocked
        ? { cls: 'ready', text: copy.progress.moonBaseRow.unlockedBuildMoonRockMuseum }
        : { cls: 'locked', text: copy.progress.moonBaseRow.launchFromYourSpaceport(MOONBASE_MILESTONE.unlock) };
    const c = el('canvas', { class: 'ms-icon' });
    this.icons.paint(c, 'moonrockmuseum', 72);
    return el(
      'div',
      { class: `ms-row ${status.cls}` },
      c,
      el(
        'div',
        { class: 'ms-body' },
        el('div', { class: 'ms-head' }, el('strong', { text: MOONBASE_MILESTONE.name }), el('span', { class: 'chip', text: copy.progress.moonBaseRow.moon })),
        el('ul', { class: 'ms-benefits' }, ...MOONBASE_MILESTONE.benefits.map((x) => el('li', { text: x }))),
        el('div', { class: 'ms-meta muted', text: copy.progress.moonBaseRow.tiles(fmtMoney(t.cost), toolW(t), toolH(t)) }),
        el('div', { class: `ms-status ${status.cls}`, text: status.text }),
      ),
    );
  }

  /** The Mars base milestone's row (marsmilestone.ts): won when the city's Mars base can first take a crew. */
  private marsBaseRow(): HTMLDivElement {
    const st = this.state.stats;
    const t = TOOLS.missioncontrol,
      M = copy.marsBase.milestone;
    const unlocked = st?.unlocked?.includes(MARSBASE_MILESTONE.id) ?? false,
      built = (st?.built?.missioncontrol ?? 0) >= 1;
    const status: { cls: 'locked' | 'ready' | 'done'; text: string } = built
      ? { cls: 'done', text: M.built }
      : unlocked
        ? { cls: 'ready', text: M.unlocked }
        : { cls: 'locked', text: MARSBASE_MILESTONE.unlock };
    return this.goalRow((c) => this.icons.paint(c, 'missioncontrol', 72), MARSBASE_MILESTONE.name, copy.marsRover.milestone.chip, status.cls, [
      el('ul', { class: 'ms-benefits' }, ...MARSBASE_MILESTONE.benefits.map((x) => el('li', { text: x }))),
      el('div', { class: 'ms-meta muted', text: copy.progress.milestones.tiles(fmtMoney(t.cost), toolW(t), toolH(t)) }),
      el('div', { class: `ms-status ${status.cls}`, text: status.text }),
    ]);
  }
  /** A Mars step's row (marsmilestone.ts MARS_STEPS): an achievement, as Fusion power's, shown by the module it's about. */
  private marsStepRow(i: number): HTMLDivElement {
    const M = MARS_STEPS[i],
      mod = (['solar', 'fuelplant', 'tank'] as const satisfies readonly ModuleId[])[i];
    const done = this.state.stats?.unlocked?.includes(M.id) ?? false;
    const parts = !done
      ? [el('div', { class: 'ms-status locked', text: M.unlock })]
      : [el('ul', { class: 'ms-benefits' }, el('li', { text: M.unlock })), el('div', { class: 'ms-status done', text: copy.progress.goalRow.reached })];
    return this.goalRow(marsModuleArt(mod), M.name, copy.marsRover.milestone.chip, done ? 'done' : 'locked', parts);
  }
  /** A step of the Mars population ladder's row (marsmilestone.ts MARS_PEOPLE), shown by the module it unlocks. */
  private marsPeopleRow(m: MarsPeopleStep): HTMLDivElement {
    const done = this.state.stats?.unlocked?.includes(m.id) ?? false;
    return this.goalRow(marsModuleArt(m.module), m.name, copy.marsRover.milestone.chip, done ? 'ready' : 'locked', [
      el('ul', { class: 'ms-benefits' }, ...m.benefits.map((x) => el('li', { text: x }))),
      el('div', { class: `ms-status ${done ? 'ready' : 'locked'}`, text: done ? m.unlocked : m.unlock }),
    ]);
  }
  /** The helium 3 milestone's row (helium3.ts). What it unlocks, the fusion plant, only once it's earned: a secret till
   *  then. */
  private helium3Row(): HTMLDivElement {
    const M = HELIUM3_MILESTONE,
      t = TOOLS.fusion;
    const done = this.state.stats?.unlocked?.includes(M.id) ?? false;
    const parts = !done
      ? [this.goalStatus(M.unlock, 'he3')]
      : [
          el('ul', { class: 'ms-benefits' }, el('li', { text: copy.progress.goalRow.unlocksFusionPlant })),
          el('div', { class: 'ms-meta muted', text: copy.progress.milestones.tiles(fmtMoney(t.cost), toolW(t), toolH(t)) }),
          ...(this.researched('fusion')
            ? []
            : [el('div', { class: 'ms-status locked', text: copy.progress.milestones.reachedIt(this.researchLock('fusion').text) })]),
        ];
    // (the mine as the Moon's own panels show it, on the Moon's ground)
    return this.goalRow((c) => paintMoonToolIcon(c, 'he3mine', 72), M.name, copy.progress.moonBaseRow.moon, done ? 'ready' : 'locked', parts);
  }
  /** The rover milestone's row (discover.ts): what it unlocks, the Rover Test Yard, only once it's earned. */
  private roverRow(): HTMLDivElement {
    const t = TOOLS.roveryard;
    const done = this.state.stats?.unlocked?.includes(ROVER_LAUNCH_MILESTONE.id) ?? false;
    const parts = !done
      ? [el('div', { class: 'ms-status locked', text: ROVER_LAUNCH_MILESTONE.unlock })]
      : [
          el('ul', { class: 'ms-benefits' }, el('li', { text: copy.marsRover.milestone.unlocksYard })),
          el('div', { class: 'ms-meta muted', text: copy.progress.milestones.tiles(fmtMoney(t.cost), toolW(t), toolH(t)) }),
        ];
    return this.goalRow(
      (c) => this.icons.paint(c, 'roveryard', 72),
      ROVER_LAUNCH_MILESTONE.name,
      copy.marsRover.milestone.chip,
      done ? 'ready' : 'locked',
      parts,
    );
  }
  /** The repair depot's milestone's row (depot.ts): shown once earned. */
  private depotRow(): HTMLDivElement {
    const t = TOOLS.depot;
    const parts = [
      el('ul', { class: 'ms-benefits' }, el('li', { text: copy.depot.milestone.unlocksDepot })),
      el('div', { class: 'ms-meta muted', text: copy.progress.milestones.tiles(fmtMoney(t.cost), toolW(t), toolH(t)) }),
    ];
    return this.goalRow((c) => this.icons.paint(c, 'depot', 72), DEPOT_MILESTONE.name, copy.marsRover.milestone.chip, 'ready', parts);
  }
  /** The first trade's milestone's row (terminal.ts). */
  private tradeRow(): HTMLDivElement {
    const t = TOOLS.terminal,
      st = this.state.stats;
    const cls = (st?.built?.terminal ?? 0) > 0 ? 'done' : st?.unlocked?.includes(TRADE_MILESTONE.id) ? 'ready' : 'locked';
    const parts: HTMLElement[] = [
      el('ul', { class: 'ms-benefits' }, el('li', { text: copy.market.milestone.unlocksTerminal })),
      el('div', { class: 'ms-meta muted', text: copy.progress.milestones.tiles(fmtMoney(t.cost), toolW(t), toolH(t)) }),
    ];
    if (cls === 'locked') parts.push(el('div', { class: 'ms-status locked', text: TRADE_MILESTONE.unlock }));
    if (cls === 'done') parts.push(el('div', { class: 'ms-status done', text: copy.progress.goalRow.reached }));
    return this.goalRow((c) => this.icons.paint(c, 'terminal', 72), TRADE_MILESTONE.name, copy.market.milestone.chip, cls, parts);
  }
  /** The fusion power milestone's row: an achievement, it unlocks nothing. */
  private fusionRow(): HTMLDivElement {
    const M = FUSION_MILESTONE;
    const done = this.state.stats?.unlocked?.includes(M.id) ?? false;
    const parts = !done
      ? [this.goalStatus(M.unlock, 'fusion')]
      : [el('ul', { class: 'ms-benefits' }, el('li', { text: M.unlock })), el('div', { class: 'ms-status done', text: copy.progress.goalRow.reached })];
    return this.goalRow((c) => this.icons.paint(c, 'fusion', 72), M.name, copy.progress.goalRow.power, done ? 'done' : 'locked', parts);
  }
  /** What Venus brought my city's fire stations; of another's, nothing (it would give away what's to be had there). */
  private fireStationRows(info: { x: number; y: number; tile: number; powered: boolean }): HTMLElement[] {
    const claim = this.state.here.claimAt(Math.floor(info.x / CHUNK), Math.floor(info.y / CHUNK));
    if (!isFireStationTile(info.tile) || !claim || claim.ownerId !== this.state.me?.id) return [];
    return fireStationRows(claim.fireLevel ?? 0, info.powered).map((r) => el('div', { class: `qrow${r.on ? ' good' : ''}`, text: r.text }));
  }
  /** Venus' milestone (venus.ts), a step for each request: nothing of it before the city's first ship got there, nor of
   *  what is still to come (venusmilestone.ts). */
  private venusRow(): HTMLDivElement | null {
    const M = VENUS_MILESTONE,
      v = venusProgress(this.state.myVenus, this.state.stats?.unlocked?.includes(M.id) ?? false);
    if (!v) return null;
    const cls = v.done ? 'done' : 'locked';
    return this.goalRow((c) => paintLanderIcon(c, 72), M.name, copy.venusMissions.milestone.chip, cls, [
      el('div', { class: `ms-status ${cls}`, text: M.unlock }),
      el(
        'div',
        { class: 'ms-steps' },
        ...v.steps.map((s) => el('div', s.on ? { class: 'on' } : {}, el('div', { class: 'ms-bar' }, el('div', { class: 'ms-fill' })), `${s.pct}%`)),
      ),
      ...(v.rewards.length
        ? [el('ul', { class: 'ms-benefits' }, ...v.rewards.map((r) => el('li', {}, `${r.name}: `, el('span', { class: 'muted', text: r.does }))))]
        : []),
      ...(v.done ? [el('div', { class: 'ms-status done', text: copy.progress.goalRow.reached })] : []),
    ]);
  }
  /** What to do to reach a goal, and the research it needs while the world is still at it. */
  private goalStatus(unlock: string, tech: string): HTMLElement {
    const waits = !hasTech(tech, this.state.science?.pool ?? Infinity);
    return el('div', { class: 'ms-status locked', text: waits ? copy.progress.goalRow.waits(unlock, this.techLock(techById(tech)!).text) : unlock });
  }
  private goalRow(paint: (c: HTMLCanvasElement) => void, name: string, chip: string, cls: 'locked' | 'ready' | 'done', parts: HTMLElement[]): HTMLDivElement {
    const c = el('canvas', { class: 'ms-icon' });
    paint(c);
    return el(
      'div',
      { class: `ms-row ${cls}` },
      c,
      el('div', { class: 'ms-body' }, el('div', { class: 'ms-head' }, el('strong', { text: name }), el('span', { class: 'chip', text: chip })), ...parts),
    );
  }

  /** Grand Central's row in the milestones panel: unlocked by a rail link, not by population. */
  private grandCentralRow(): HTMLDivElement {
    const st = this.state.stats;
    const t = TOOLS.grandcentral;
    const unlocked = st?.unlocked?.includes('grandcentral') ?? false,
      built = (st?.built?.grandcentral ?? 0) >= 1;
    const status = built
      ? { cls: 'done', text: copy.progress.grandCentralRow.builtOnePerCity }
      : unlocked
        ? { cls: 'ready', text: copy.progress.grandCentralRow.unlockedClickYourEastWest }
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
        el(
          'div',
          { class: 'ms-head' },
          el('strong', { text: copy.progress.grandCentralRow.grandCentral }),
          el('span', { class: 'chip', text: copy.progress.grandCentralRow.railLink }),
        ),
        el('ul', { class: 'ms-benefits' }, ...GRAND_CENTRAL.benefits.map((x) => el('li', { text: x }))),
        el('div', { class: 'ms-meta muted', text: copy.progress.grandCentralRow.tiles(fmtMoney(t.cost), t.w, t.h) }),
        el('div', { class: `ms-status ${status.cls}`, text: status.text }),
      ),
    );
  }

  /** ... and my farm's lots, bought the same way. */
  private refreshLots(f: FarmModel): void {
    const owned = f.farm.s.lots.length,
      most = f.lotsMax,
      lot = this.farmUi?.forSale() ?? null,
      B = copy.welcome.claimButtons;
    this.plots.textContent = `${owned}/${most}`;
    this.plots.classList.toggle('bad', owned >= most);
    this.plotsStat.classList.remove('hidden');
    this.plotsStat.title = B.plotsClaimed(most);
    this.claimBtn.classList.toggle('hidden', lot === null);
    this.findBtn.classList.add('hidden');
    if (lot === null) return;
    const cost = f.farm.lotPrice(lot),
      label = B.claimPlot(owned + 1, fmtMoney(cost));
    this.claimBtn.textContent = label;
    this.claimBtn.disabled = this.state.funds < cost;
    this.claimBtn.title = this.claimBtn.disabled ? B.notEnoughFunds(owned + 1, fmtMoney(cost)) : label;
  }
  private refreshClaimButtons(): void {
    if (this.state.farming && this.state.farm) return this.refreshLots(this.state.farm);
    const owned = this.state.cityPlots;
    this.plots.textContent = `${owned}/${MAX_CHUNKS_PER_PLAYER}`;
    this.plots.classList.toggle('bad', owned >= MAX_CHUNKS_PER_PLAYER);
    this.plotsStat.classList.toggle('hidden', !this.state.me);
    this.plotsStat.title =
      owned >= MAX_CHUNKS_PER_PLAYER
        ? copy.welcome.claimButtons.yourCityHasReachedMaximum(MAX_CHUNKS_PER_PLAYER)
        : copy.welcome.claimButtons.plotsClaimed(MAX_CHUNKS_PER_PLAYER);
    const tileMode = this.renderer.isTileMode() && !this.renderer.tracking;
    let showClaim = false,
      showFind = false;
    let findTitle = copy.welcome.claimButtons.findRandomFreePlotSomewhere;
    if (tileMode && this.state.me) {
      const { cx, cy } = this.renderer.centerChunk();
      // Same land rule as the server (a founding plot needs much more land than an extra one). Hint only: an
      // unloaded chunk counts as fine and the server has the final say.
      const minLand = minLandToClaim(owned);
      const tiles = this.renderer.map.getChunk(cx, cy);
      const land = tiles ? chunkLandCount(tiles) : Infinity;
      if (this.state.here.canClaim(cx, cy) && land < minLand) {
        if (owned === 0) {
          showFind = true;
          findTitle = copy.welcome.claimButtons.tooLittleLandHereFor(minLand, land);
        }
      } else if (this.state.here.canClaim(cx, cy)) {
        showClaim = true;
        const cost = claimCost(owned);
        this.claimBtn.textContent = owned === 0 ? copy.welcome.claimButtons.claimThisPlot : copy.welcome.claimButtons.claimPlot(owned + 1, fmtMoney(cost));
        this.claimBtn.disabled = this.state.funds < cost;
        this.claimBtn.title = this.claimBtn.disabled
          ? copy.welcome.claimButtons.notEnoughFunds(owned + 1, fmtMoney(cost))
          : copy.welcome.claimButtons.claimChunk(cx, cy);
      }
    }
    // (a farm: on any plot nobody has; the server says no to those with too little land)
    if (this.startAs === 'farm') {
      const { cx, cy } = this.renderer.centerChunk();
      showClaim = tileMode && !!this.state.me && !this.state.farm && this.state.here.world === 'earth' && !this.state.here.claimAt(cx, cy);
      showFind = false;
      this.claimBtn.textContent = copy.farm.start.here;
      this.claimBtn.disabled = false;
      this.claimBtn.title = '';
    }
    // no city yet: a way to one is always there (zoomed out and on the globe too), Claim here or Find one elsewhere
    if (owned === 0 && this.state.me && !showClaim) showFind = true;
    this.claimBtn.classList.toggle('hidden', !showClaim);
    this.findBtn.classList.toggle('hidden', !showFind);
    this.findBtn.title = findTitle;
  }

  private refreshWelcome(): void {
    const owned = this.state.cityPlots;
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
          this.toast(copy.welcome.welcome.youFounded(city), 'success'); // (renaming, from the top bar or the city hall, goes unadvertised)
        } else if (!this.welcome.classList.contains('hidden')) {
          this.toast(copy.welcome.welcome.plotClaimedHappyBuilding, 'success');
        }
      }
      this.hide(this.welcome);
      return;
    }
    if (!this.state.me || !this.state.stats) return; // wait for the server to say what I have
    this.sawNoPlots = true;
    const show = (!welcomed || owned === 0) && this.state.farm === null && !this.welcomeDismissed && this.welcomeMode !== 'pick';
    this.welcome.classList.toggle('hidden', !show);
  }

  // ---------- behaviours ----------
  private farmCenter(): void {
    const { x, y } = this.renderer.cam;
    if (!this.actions.farm({ op: 'found', x: Math.floor(x), y: Math.floor(y) })) this.toast(copy.welcome.claimCenter.notConnectedCannotClaimRight, 'error');
  }
  private claimCenter(): void {
    const { cx, cy } = this.renderer.centerChunk();
    if (!this.actions.claim(cx, cy)) this.toast(copy.welcome.claimCenter.notConnectedCannotClaimRight, 'error');
  }

  private findRandom(): void {
    if (this.actions.findRandom(this.startAs === 'farm')) this.setWelcomeStatus(copy.welcome.findRandom.lookingForFreePlotSomewhere);
    else this.toast(copy.welcome.findRandom.notConnectedTryAgainIn, 'error');
  }

  private useMyLocation(): void {
    if (!('geolocation' in navigator)) {
      this.setWelcomeStatus(copy.welcome.useMyLocation.geolocationNotAvailableInThis, true);
      return;
    }
    this.welcomeMode = 'locating';
    this.setWelcomeStatus(copy.welcome.useMyLocation.locatingYou);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { x, y } = lonLatToTile(pos.coords.longitude, pos.coords.latitude);
        const { cx, cy } = chunkOf(x, y);
        this.actions.flyToChunk(cx, cy, 1, 900);
        this.welcomeMode = 'idle';
        const claim = this.state.here.claimAt(cx, cy);
        if (claim) {
          this.setWelcomeStatus(copy.welcome.useMyLocation.plotAtYourLocationBelongs(claim.ownerName), true);
        } else {
          this.setWelcomeStatus(this.startAs === 'farm' ? copy.farm.start.foundYou : copy.welcome.useMyLocation.foundYou);
          this.welcomeDismissed = true;
          setTimeout(() => this.hide(this.welcome), 1500);
        }
      },
      (err) => {
        this.welcomeMode = 'idle';
        const why =
          err.code === err.PERMISSION_DENIED
            ? copy.welcome.useMyLocation.permissionDenied
            : err.code === err.POSITION_UNAVAILABLE
              ? copy.welcome.useMyLocation.positionUnavailable
              : copy.welcome.useMyLocation.timedOut;
        this.setWelcomeStatus(copy.welcome.useMyLocation.couldNotGetYourLocation(why), true);
      },
      { timeout: 10_000, maximumAge: 600_000 },
    );
  }

  private pickOnMap(): void {
    this.welcomeMode = 'pick';
    this.hide(this.welcome);
    if (this.renderer.isTileMode()) this.renderer.showWorld();
    this.toast(this.startAs === 'farm' ? copy.farm.start.zoomIn : copy.welcome.pickOnMap.doubleClickAnywhereOnWorld, 'info');
  }

  private setWelcomeStatus(text: string, bad = false): void {
    this.welcomeStatus.textContent = text;
    this.welcomeStatus.classList.toggle('bad', bad);
    this.show(this.welcome);
  }

  /** Handle the server's answer to findRandom. */
  onFreeSpot(cx: number | null, cy: number | null): void {
    if (cx === null || cy === null) {
      const msg = copy.welcome.freeSpot.noFreePlotLeftAnywhere;
      this.setWelcomeStatus(msg, true);
      this.toast(msg, 'error');
      return;
    }
    this.actions.flyToChunk(cx, cy, 1, 900);
    this.welcomeDismissed = true;
    this.hide(this.welcome);
    this.toast(this.startAs === 'farm' ? copy.farm.start.found : copy.welcome.freeSpot.foundFreePlotPressClaim, 'success');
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

  /** The top bar's two populations, mine and everyone's: of the world on the screen. */
  private refreshPopulation(): void {
    const w = this.state.here.world,
      { mine, total, places } = this.state.populationHere(),
      c = copy.worldPanel.worldPop;
    this.pop.textContent = mine.toLocaleString('en-US');
    this.worldPop.textContent = fmtCompact(total);
    this.worldPopStat.title =
      w === 'moon'
        ? c.moonPopulation(total, places)
        : w === 'mars'
          ? c.marsPopulation(total, places)
          : w === 'venus'
            ? c.venusPopulation
            : c.worldPopulation(total, places);
    if (w === this.popWorld) return;
    this.popWorld = w;
    this.worldPopIco.replaceChildren(w === 'earth' ? '🌍' : worldIcon(w));
  }
  private popWorld: WorldId = 'earth';

  private refreshLeaderboard(): void {
    if (!this.isLeaderboardOpen()) return;
    const mons = this.state.monuments;
    // old servers don't send monuments: no tab then
    const monTab = this.worldTabBtns.get('monuments')!;
    monTab.classList.toggle('hidden', mons === null);
    monTab.replaceChildren(...tabLabel(copy.worldPanel.leaderboard.monumentsTab(mons?.length ?? 0)));
    const onMon = this.worldTab === 'monuments';
    if (onMon) {
      this.monRows.replaceChildren(
        ...(mons?.length
          ? mons.map((m, i) => this.monumentRow(m, i + 1))
          : [
              el('div', {
                class: 'lb-empty muted',
                text: copy.worldPanel.leaderboard.noMonumentsYet(MONUMENT_MIN_POP),
              }),
            ]),
      );
      return;
    }
    const me = this.state.me;
    const entries = this.state.leaderboard;
    const rows: HTMLElement[] = entries.map((e, i) => this.leaderboardRow(e, i + 1, !!me && e.id === me.id));
    if (!rows.length) {
      rows.push(
        el('div', {
          class: 'lb-empty muted',
          text: this.state.leaderboardAt ? copy.worldPanel.leaderboard.noCitiesYetBeFirst : copy.worldPanel.leaderboard.loading,
        }),
      );
    }
    this.lbRows.replaceChildren(...rows);
    const m = this.state.leaderboardMe;
    if (m) {
      this.lbMe.textContent = copy.worldPanel.leaderboard.yourRank(m.rank, m.population);
      this.lbMe.classList.remove('muted');
    } else {
      this.lbMe.textContent = copy.worldPanel.leaderboard.notRankedYetBuildSomething;
      this.lbMe.classList.add('muted');
    }
    const w = this.state.here.population();
    this.lbWorld.textContent = copy.worldPanel.leaderboard.worldPopulation(w.total, w.cities);
  }

  /** A city's Visit in the World panel: go to its plot. */
  private visitChunk(cx: number, cy: number): void {
    this.goToEarthTile(cx * CHUNK + CHUNK / 2, cy * CHUNK + CHUNK / 2, 1);
  }

  private monumentRow(m: MonumentEntry, rank: number): HTMLElement {
    const city = m.cityName || copy.mayorPanel.monumentRow.sCity(m.name);
    const visit = visitButton(copy.mayorPanel.monumentRow.fly(city, m.cx, m.cy), () => {
      this.visitChunk(m.cx, m.cy);
      this.closeWorld();
    });
    const sw = lbSwatch(m.color);
    const name = el(
      'span',
      { class: 'name' },
      el('span', { class: 'city', text: city }),
      el('span', { class: 'mayor muted', text: copy.mayorPanel.monumentRow.by(m.name) }),
    );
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
    const visit = visitButton(copy.worldPanel.leaderboardRow.flySCity(city, e.name, e.cx, e.cy), () => {
      this.visitChunk(e.cx, e.cy);
      this.closeWorld();
    });
    const sw = lbSwatch(e.color);
    // city first (bold), mayor beneath (muted); without a city name the mayor takes the bold slot
    const mayor = mine ? copy.worldPanel.leaderboardRow.you(e.name) : e.name;
    // a green dot before the mayor while they are playing
    const who = (cls: string) =>
      e.online
        ? el('span', { class: cls }, el('span', { class: 'online', title: copy.worldPanel.leaderboardRow.onlineNow }), mayor)
        : el('span', { class: cls, text: mayor });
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
    const mine = this.state.here.myChunks().sort((a, b) => a.cy - b.cy || a.cx - b.cx);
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
      goToWorld('earth', true);
      return false;
    }
    const f = fires[this.fireCycle % fires.length];
    this.fireCycle++;
    this.goToEarthTile(f.x, f.y);
    return true;
  }

  /** A zone: why it isn't growing, one reason a line, and why it is shrinking (the server's QueryInfo.growth). */
  private growthRows(info: QueryInfo): HTMLElement[] {
    const g = info.growth;
    if (!g) return [];
    const label = (w: ZoneWhy): string => copy.query.zoneWhy[w];
    return [
      // (a full zone is done growing, not held back: just 'Full')
      ...(g.stuck.some((w) => w !== 'full') ? [el('div', { class: 'qrow muted', text: copy.query.query.notGrowing })] : []),
      ...g.stuck.map((w) => el('div', { class: `qrow${w === 'full' ? '' : ' bad'}`, text: label(w) })),
      ...g.shrink.map((w) => el('div', { class: 'qrow bad', text: copy.query.query.shrinking(label(w)) })),
    ];
  }

  /** Fly to the next of your buildings without power (the server's list, stats.unpoweredAt; cycles). */
  nextUnpowered(): boolean {
    const all = this.state.stats?.unpoweredAt ?? [];
    if (!all.length) {
      goToWorld('earth', true);
      return false;
    }
    const b = all[this.powerCycle % all.length];
    this.powerCycle++;
    this.goToEarthTile(b.x, b.y);
    return true;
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
    const annClose = el('button', { class: 'btn ghost round', title: copy.common.banners.dismiss, type: 'button' }, '×');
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
      el('span', { class: 'banner-text' }, copy.common.banners.newVersionGlobalcityAvailable),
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
      const btn = el('button', { class: 'btn primary', type: 'button' }, copy.common.updateBanner.reload);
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
    const build = (this.touchBuild = el('button', { class: 'primary', type: 'button' }, copy.toolbar.touchBar.build));
    const cancel = el('button', { type: 'button' }, copy.toolbar.touchBar.cancel);
    build.addEventListener('click', () => this.onTouchBuild());
    cancel.addEventListener('click', () => this.onTouchCancel());
    this.touchBar = el('div', { id: 'touchbar', class: 'hidden' }, this.touchWhat, build, cancel);
  }
  /** Touch aimed a build tool at a tile (null = hide). Tap the same tile again or press its button. */
  setTouchTarget(tile: { x: number; y: number } | null): void {
    this.touchTile = tile;
    if (!tile) {
      if (!this.touchPlan) this.touchBar.classList.add('hidden');
      return;
    }
    const t = TOOLS[this.state.tool],
      moon = this.state.here.def.home === 'base',
      cost = this.state.farming && this.state.farm ? this.state.farm.price(t.id, [tile]) : t.cost;
    // (nothing costs money on the Moon)
    this.touchWhat.textContent = moon ? moonToolName(t.id) : `${t.name}${cost ? ` · ${fmtMoney(cost)}` : ''}`;
    this.touchBuild.textContent = touchVerb(t.id, moon);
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
      zone = ZONE_TOOLS.has(plan.tool),
      moon = this.state.here.def.home === 'base';
    const what = zone ? copy.toolbar.touchPlan.zoneS(plan.count) : copy.toolbar.touchPlan.tileS(plan.count);
    // the server can charge more (bridges, clearing trees), so the cost is an estimate
    this.touchWhat.textContent = plan.count
      ? copy.toolbar.touchPlan.plan(moon ? moonToolName(t.id) : t.name, what, plan.cost && !moon ? fmtMoney(plan.cost) : '')
      : copy.toolbar.touchPlan.onlyOnYourOwnPlots;
    this.touchBuild.textContent = touchVerb(t.id, moon);
    this.touchBuild.disabled = plan.count === 0;
    this.touchBar.classList.remove('hidden');
  }

  toast(msg: string, kind: ToastKind = 'info', ms = TOAST_MS, at?: Place, big = false): HTMLElement {
    if (this.panels.held) return el('div'); // (in a cockpit: not shown)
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
      if (at) this.toastGoes(last.el, msg, at); // (to where it happened this time)
      return last.el;
    }
    const t = el('div', { class: `toast ${kind}${big ? ' big' : ''}`, text: msg });
    t.onclick = () => this.dismissToast(t); // (a click puts any toast away; one with a place goes there too)
    if (at) this.toastGoes(t, msg, at);
    this.toasts.append(t);
    while (this.toasts.children.length > 5) this.toasts.firstElementChild?.remove();
    const timer = setTimeout(() => this.dismissToast(t), ms);
    this.lastToast = { msg, kind, el: t, at: now, timer };
    return t;
  }

  private toastGoes(t: HTMLElement, msg: string, at: Place): void {
    t.classList.add('clickable');
    t.setAttribute('role', 'button');
    t.title = copy.common.toast.clickGoTile(at.x, at.y);
    t.onclick = () => {
      this.goToNewsPlace(msg, at);
      this.dismissToast(t);
    };
  }

  private dismissToast(t: HTMLElement): void {
    t.classList.add('out');
    setTimeout(() => t.remove(), 300);
  }

  // ---------- query popover ----------
  queryPendingAt(cssX: number, cssY: number): void {
    this.queryPos = { x: cssX, y: cssY };
  }

  showQuery(info: QueryInfo): void {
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
    const mod = this.renderer.customs.at(info.x, info.y);
    if (mod && this.modulePanel.open(mod.kind, mod.x, mod.y, this.ownerLine(info))) {
      this.hideQuery();
      return;
    }
    // an outline on my Mars base opens its dialog: how its building comes along
    if (!mod && this.modulePanel.openPlan(info.x, info.y)) {
      this.hideQuery();
      return;
    }
    // my rover test yard opens its practice panel (others' show their card)
    if (mod?.kind === 'roveryard' && info.owner && info.owner.id === this.state.me?.id) {
      this.hideQuery();
      this.roverYard.open();
      return;
    }
    // my seaport or Grand Central opens the goods market (others' show their card)
    if (info.owner && info.owner.id === this.state.me?.id && (mod?.kind === 'grandcentral' || isTerminal(mod?.kind) || isSeaport(info.tile & LOMASK))) {
      this.hideQuery();
      this.market.open();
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
    const q = this.query,
      here = this.state.here.def;
    q.replaceChildren(
      el('div', { class: 'qname', text: info.name }),
      el('div', { class: 'qrow', text: copy.query.query.tile(info.x, info.y, info.tile) }),
      ...(here.grid && !info.farmer && info.name !== CUSTOM_BUILDINGS.crater.name && info.name !== CUSTOM_BUILDINGS.asteroidstone.name
        ? [el('div', { class: `qrow ${info.powered ? 'good' : 'bad'}`, text: info.powered ? copy.query.query.powered : copy.query.query.unpowered })]
        : []),
      el('div', { class: 'qrow', text: this.ownerLine(info) }),
      ...(info.zonePop !== undefined
        ? [
            el('div', {
              class: 'qrow',
              text: (info.zoneKind === 'com' || info.zoneKind === 'ind' ? copy.query.zone.jobs : copy.query.zone.residents)(info.zonePop),
            }),
          ]
        : []),
      ...(info.route
        ? [
            el('div', {
              class: `qrow ${info.route === 'ok' ? 'good' : 'bad'}`,
              text:
                info.route === 'ok'
                  ? copy.query.query.routeJobsHomes(info.routeBy === 'walk', info.routeBy === 'bike', info.routeByTrain, info.zoneKind === 'res')
                  : info.route === 'noRoad'
                    ? copy.query.query.noRoad
                    : info.route === 'noJobs'
                      ? copy.query.query.noRouteJobs
                      : copy.query.query.noRouteHomes,
            }),
          ]
        : []),
      ...this.growthRows(info),
      ...this.landerRows(info.x, info.y),
      ...this.richPatchRows(info.x, info.y),
      ...this.fireStationRows(info),
      ...this.heliBaseRow(info),
      ...this.missionControlRow(info),
      ...this.spaceportRow(info),
      ...(info.elev !== undefined ? [el('div', { class: 'qrow', text: here.elevation(info.elev) })] : []),
      ...this.plantRow(info),
      ...[...(info.farmer ? [] : this.weatherRows(info.x, info.y)), ...here.surface(info.x, info.y, info.elev, info.rough)].map((r) =>
        el('div', { class: `qrow${r.muted ? ' muted' : ''}`, text: r.text, ...(r.title ? { title: r.title } : {}) }),
      ),
      ...this.turbineRow(info.x, info.y, id, !!info.power),
      ...this.farmOfferRows(info),
    );
    if (info.owner) (q.firstElementChild as HTMLElement).style.color = info.owner.color;
    if (id >= CITYHALLBASE && id <= LASTCITYHALL && info.owner && info.owner.id === this.state.me?.id) {
      const rename = el('button', { class: 'btn', type: 'button' }, copy.query.query.renameCity);
      rename.onclick = () => {
        this.hideQuery();
        this.toggleMayor('city');
      };
      q.append(el('div', { class: 'qrow qactions' }, rename));
    }
    if (here.wire && id >= POWERBASE && id <= LASTPOWER) q.append(el('div', { class: 'qrow', text: here.wire }));
    // my spaceport: its Missions dialog (what's under way, and what to launch, is all there)
    if (info.owner && info.owner.id === this.state.me?.id && this.renderer.customs.at(info.x, info.y)?.kind === 'spaceport') {
      const go = el('button', { class: 'btn primary', type: 'button' }, copy.query.query.missions);
      go.onclick = () => {
        this.hideQuery();
        this.launchPanel.toggle();
      };
      q.append(el('div', { class: 'qrow qactions' }, go));
      this.actions.askMoonBase();
    }
    this.placeQuery();
  }

  /** What is in the landing square of a tile of Venus: the volcano at work, what lies there, and whose landers came down
   *  there and how long they lasted. */
  private landerRows(x: number, y: number): HTMLElement[] {
    const { map } = copy.venusMissions,
      { venusSmoke: s } = this.state;
    return [
      ...(s && Math.abs(x + 0.5 - s.x) < VENUS_SQUARE && Math.abs(y + 0.5 - s.y) < VENUS_SQUARE ? [map.volcano] : []),
      ...venusOn(x, y),
      ...landedRows(this.renderer.venusLayer.in(x, y)),
    ].map((text) => el('div', { class: 'qrow', text }));
  }
  /** The rich patches the Moon's rovers marked on a tile (rover.ts Deposit), and what they're good for. */
  private richPatchRows(x: number, y: number): HTMLElement[] {
    if (this.state.here.def.home !== 'base') return [];
    return this.renderer
      .moonRoverBases()
      .flatMap((b) => b.survey?.deposits ?? [])
      .filter((d) => d.x === x && d.y === y)
      .map((d) => el('div', { class: 'qrow', text: copy.query.query.richPatch(d.kind === 'ice', Math.round(RICH_BONUS * 100)) }));
  }
  /** Mars mission control's card: its city's industry pays more tax while it has power. */
  private missionControlRow(info: QueryInfo): HTMLElement[] {
    if (this.renderer.customs.at(info.x, info.y)?.kind !== 'missioncontrol') return [];
    const Q = copy.query.query;
    return [
      el('div', {
        class: `qrow ${info.powered ? 'good' : 'bad'}`,
        text: info.powered ? Q.missionControl(Math.round(MISSION_IND_TAX_BOOST * 100)) : Q.missionControlNoPower,
      }),
    ];
  }
  /** A fire helicopter base's card: is its helicopter home? Kept up to date while the card is open. */
  private heliBaseRow(info: QueryInfo): HTMLElement[] {
    const b = this.renderer.customs.at(info.x, info.y);
    if (b?.kind !== 'helibase') return [];
    const row = el('div', { class: 'qrow' });
    const show = (): void => {
      const out = this.renderer.fireHelis.out(b.x + 1, b.y + 1),
        { home, out: away, noPower } = copy.venus.base;
      row.textContent = out ? away : info.powered ? home : noPower;
      row.classList.toggle('good', !out && info.powered);
      row.classList.toggle('bad', !out && !info.powered);
    };
    show();
    const timer = setInterval(() => (row.isConnected ? show() : clearInterval(timer)), 500);
    return [row];
  }
  /** A spaceport's card, while it waits for its next rocket: how long. Kept up to date while the card is open. */
  private spaceportRow(info: QueryInfo): HTMLElement[] {
    if (this.renderer.customs.at(info.x, info.y)?.kind !== 'spaceport' || !this.state.rocketWait(info.owner?.id)) return [];
    const row = el('div', { class: 'qrow' });
    const show = (): void => {
      const ms = this.state.rocketWait(info.owner?.id);
      if (ms) row.textContent = rocketArrives(ms);
      else row.remove();
    };
    show();
    const timer = setInterval(() => (row.isConnected ? show() : clearInterval(timer)), 500);
    return [row];
  }
  /** Whose land a queried tile is. */
  /** Another's farm: my city's offer for it (the server says no where the city doesn't border it). */
  private farmOfferRows(info: QueryInfo): HTMLElement[] {
    const { state, actions } = this,
      cx = Math.floor(info.x / CHUNK),
      cy = Math.floor(info.y / CHUNK),
      c = state.here.claimAt(cx, cy),
      O = copy.farm.offer;
    if (!c?.farm || state.here.ownsFarm(cx, cy) || !state.hasCity || !state.here.isAdjacentToMine(cx, cy)) return [];
    const had = state.farmOffers.find((o) => o.cx === cx && o.cy === cy);
    const row = el('div', { class: 'qrow qactions farm-offer' });
    const form = (): void => {
      const least = claimCost(state.cityPlots),
        amount = el('input', { type: 'number', min: String(least), step: '1000', value: String(had?.price ?? least), 'aria-label': O.amount });
      const send = el('button', { class: 'btn primary', type: 'submit' }, O.send),
        f = el('form', { class: 'farm-offer' }, el('label', {}, el('span', { class: 'muted small', text: O.amount }), amount), send);
      f.onsubmit = (e) => {
        e.preventDefault();
        actions.farm({ op: 'offer', cx, cy, price: Number(amount.value) });
        this.hideQuery();
      };
      row.replaceChildren(f);
      if (this.queryTimer) clearTimeout(this.queryTimer); // (it stays while it is filled in)
      this.queryTimer = null;
      amount.focus();
      amount.select();
    };
    const make = el('button', { class: 'btn', type: 'button' }, O.make);
    make.onclick = form;
    if (had) {
      const take = el('button', { class: 'btn', type: 'button' }, O.withdraw);
      take.onclick = () => {
        actions.farm({ op: 'withdraw', cx, cy });
        this.hideQuery();
      };
      row.append(el('span', { text: O.yours(fmtMoney(had.price)) }), take);
    } else row.append(make);
    return [row];
  }
  private ownerLine(info: QueryInfo): string {
    if (info.farmer) return copy.farm.label(info.farmer);
    const { here } = this.state,
      c = here.claimAt(Math.floor(info.x / CHUNK), Math.floor(info.y / CHUNK));
    const who = c ? { name: c.ownerName, cityName: c.cityName } : info.owner;
    return who ? here.def.owned(`${who.cityName ? `${who.cityName} — ` : ''}${who.name}`) : here.def.free;
  }

  /** A university: the science it makes, and (for its own mayor) the funding to choose from. */
  /** The university clicked last (its query), shown on top of the research panel until the panel closes. */
  private researchUni: QueryInfo | null = null;
  /** The clicked university in the research panel: whose it is, the science it makes, and (its mayor's) funding. */
  private researchUniRow(info: QueryInfo): HTMLElement {
    const r = info.research!;
    const whose = info.owner ? `${info.owner.cityName ? `${info.owner.cityName} — ` : ''}${info.owner.name}` : '';
    return el('div', { class: 'rs-uni' }, el('strong', { text: copy.progress.researchUniRow.university(whose) }), ...this.researchRows(info, r));
  }
  private researchRows(info: QueryInfo, r: NonNullable<QueryInfo['research']>): HTMLElement[] {
    const rows: HTMLElement[] = [
      info.powered
        ? el('div', { class: 'qrow' }, sciAmount(r.perHour), copy.progress.researchRows.hourForWorld)
        : el('div', { class: 'qrow', text: copy.progress.researchRows.noScienceWithoutPower }),
    ];
    if (info.owner?.id !== this.state.me?.id) return rows;
    const buttons = FUNDING_LEVELS.map((f) => {
      const b = el('button', { class: `btn small${f === r.funding ? ' active' : ''}`, type: 'button', 'aria-pressed': String(f === r.funding) }, `${f * 100}%`);
      b.onclick = () => this.net.send({ t: 'fund', x: info.x, y: info.y, funding: f });
      return b;
    });
    rows.push(
      el('div', { class: 'qrow' }, copy.progress.researchRows.researchFunding),
      el('div', { class: 'qrow qactions rs-funding' }, ...buttons),
      el('div', {
        class: 'qrow muted',
        text: r.funding > 0 ? copy.progress.researchRows.year(fmtMoney(r.costPerYear)) : copy.progress.researchRows.noResearch,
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
        title: coal ? copy.query.plantRow.coalPlantBurns : '',
        text: copy.query.plantRow.making(fmtPowerPair(p.now, p.max), p.max, Math.round((p.now / p.max) * 100)),
      }),
      ...(p.he3
        ? [
            el('div', {
              class: `qrow ${he3Out(p.he3) ? 'bad' : ''}`,
              title: copy.query.plantRow.eachFusionPlantBurnsHelium(fmtHe3(FUSION_BURN_KG_DAY)),
              text: `⚛ ${he3Out(p.he3) ? HE3_OUT : copy.query.plantRow.helium3(he3Text(p.he3))}`,
            }),
          ]
        : []),
    ];
  }

  /** On a wind turbine or wind farm: what the wind lets it make right now (windShare, the wind the server reads there),
   *  or that it is too calm, and from what wind it turns (`told`: the plant's output is shown already, by plantRow). */
  private turbineRow(x: number, y: number, id: number, told = false): HTMLElement[] {
    const offshore = id >= OFFSHOREBASE && id <= LASTOFFSHORE,
      farm = id >= WINDBASE && id <= LASTWIND;
    const peak = offshore ? OFFSHORE_PEAK : farm ? WIND_PEAK : this.renderer.customs.at(x, y)?.kind === 'windturbine' ? WIND_TURBINE_PEAK : 0;
    const wind = peak ? this.renderer.sky.windAt(x, y) : null;
    if (wind === null) return [];
    const share = windShare(wind, offshore);
    const kmh = Math.round(wind * 3.6),
      needs = Math.ceil(windCutIn(offshore) * 3.6);
    return [
      share > 0
        ? el('div', {
            class: 'qrow good',
            text: told ? copy.query.turbineRow.windKmH(kmh) : copy.query.turbineRow.windKmH2(kmh, fmtPower(Math.round(peak * share))),
          })
        : el('div', {
            class: 'qrow bad',
            text: wind > 20 ? copy.query.turbineRow.stormKmHShutDown(kmh) : copy.query.turbineRow.tooCalm(kmh, needs),
          }),
    ];
  }

  /** The weather at a tile right now, in words: sky, rain or snow, temperature (nothing where there is none). */
  private weatherRows(x: number, y: number): Row[] {
    const wx = this.renderer.sky;
    const w = wx.at(x, y);
    if (w.temp === null) return [];
    const mmh = precipMmH(w.precip);
    const strength = mmh < 2.5 ? copy.toolbar.weatherRows.light : mmh < 7.6 ? copy.toolbar.weatherRows.moderate : copy.toolbar.weatherRows.heavy;
    const sky =
      mmh >= 0.1
        ? w.snow
          ? copy.toolbar.weatherRows.snow(strength)
          : copy.toolbar.weatherRows.rain(strength)
        : w.cloud < 0.1
          ? copy.toolbar.weatherRows.clear
          : w.cloud < 0.35
            ? copy.toolbar.weatherRows.mostlyClear
            : w.cloud < 0.65
              ? copy.toolbar.weatherRows.partlyCloudy
              : w.cloud < 0.9
                ? copy.toolbar.weatherRows.mostlyCloudy
                : copy.toolbar.weatherRows.overcast;
    const c = Math.round(w.temp);
    const at = wx.validAt;
    const when = at ? new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : copy.toolbar.weatherRows.now;
    const kmh = Math.round(Math.hypot(w.windU, w.windV) * 3.6);
    const cm = Math.round(w.snowDepth * 100);
    const extra = [cm >= 1 ? copy.toolbar.weatherRows.cmSnowOnGround(cm) : '', kmh >= 5 ? copy.toolbar.weatherRows.windKmH(kmh) : '']
      .filter(Boolean)
      .join(', ');
    return [{ text: `${sky}, ${c} °C`, title: copy.toolbar.weatherRows.realWeatherHereAt(when) }, ...(extra ? [{ text: extra, muted: true }] : [])];
  }

  /** A trade train or ship: whose goods, where to, and when they get there. */
  showShipment(s: Shipment, cssX: number, cssY: number): void {
    const T = copy.market,
      good = GOODS[s.good],
      now = this.renderer.tradeLayer.now(),
      at = shipmentAt(s, now);
    this.showCard(
      {
        title: at?.leg.mode === 'rail' ? T.train : T.ship,
        color: TRADE_COLOR,
        rows: [
          { text: T.from(s.fromCity) },
          { text: T.to(s.toCity) },
          { text: T.carrying(good.fmt(s.kg), good.name) },
          { text: T.arrivesIn(fmtDuration(shipmentArrives(s) - now)), muted: true },
        ],
      },
      cssX,
      cssY,
    );
  }

  /** A passenger train: from where, to where, and when it is there. */
  showPassengerTrain(l: PassengerLine, cssX: number, cssY: number): void {
    const T = copy.market,
      at = passengerAt(l, this.renderer.passengerLayer.now());
    if (!at) return;
    this.showCard(
      {
        title: T.passengerTrain,
        color: PASSENGER_COLOR,
        rows: [{ text: T.from(at.from.cityName) }, { text: T.to(at.to.cityName) }, { text: T.arrivesIn(fmtDuration(at.left)), muted: true }],
      },
      cssX,
      cssY,
    );
  }

  /** Where a plane or ship is going, where from, and what it carries (cargo is cosmetic, the same for everyone). */
  showVehicle(v: Extract<Hit, { kind: 'plane' | 'ship' }>, cssX: number, cssY: number): void {
    this.queryPos = { x: cssX, y: cssY };
    const city = (x: number, y: number): { text: string; color: string } => {
      const { cx, cy } = chunkOf(((Math.round(x) % WORLD_W) + WORLD_W) % WORLD_W, Math.round(y));
      const c = this.state.here.claims.get(chunkKey(cx, cy));
      return c ? { text: c.cityName ? `${c.cityName} (${c.ownerName})` : c.ownerName, color: c.color } : { text: copy.query.vehicle.unknownPort, color: '' };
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
      const f = v.ref,
        load = flightLoad(f.key);
      q.replaceChildren(
        el('div', { class: 'qname', text: copy.query.vehicle.flight(load.flight) }),
        row(copy.query.vehicle.from, city(f.fromX, f.fromY)),
        row(copy.query.vehicle.to, city(f.toX, f.toY)),
        el('div', { class: 'qrow', text: copy.query.vehicle.carryingPassengersAndT(load.passengers, load.freightT, load.freight) }),
        el('div', { class: 'qrow muted', text: copy.query.vehicle.landsIn(eta(f.progress, f.duration)) }),
      );
    } else {
      const s = v.ref,
        cargo = shipCargo(s.key);
      q.replaceChildren(
        el('div', { class: 'qname', text: `🚢 ${cargo.kind}` }),
        row(copy.query.vehicle.from, city(s.from.x, s.from.y)),
        row(copy.query.vehicle.to, city(s.to.x, s.to.y)),
        el('div', { class: 'qrow', text: copy.query.vehicle.carrying(cargo.amount, cargo.unit, cargo.goods) }),
        el('div', { class: 'qrow muted', text: copy.query.vehicle.docksIn(eta(s.progress, s.duration)) }),
      );
    }
    this.placeQuery();
  }

  /** A mission's craft on the map (flightcard.ts): whose, and when it is down. */
  showFlight(id: string, cssX: number, cssY: number): void {
    const { list, offset } = this.renderer.flights(),
      f = list.find((x) => x.id === id),
      card = f && flightCard(f, Date.now() + offset);
    if (card) this.showCard(card, cssX, cssY);
  }

  /** A card of something on the map (flightcard.ts) as the Query tool's, at (cssX, cssY). */
  showCard(card: FlightCard, cssX: number, cssY: number): void {
    this.queryPos = { x: cssX, y: cssY };
    const name = el('div', { class: 'qname', text: card.title });
    name.style.color = card.color;
    this.query.replaceChildren(name, ...card.rows.map((r) => el('div', { class: `qrow${r.muted ? ' muted' : ''}`, text: r.text })));
    this.placeQuery();
  }

  private placeQuery(): void {
    const q = this.query;
    q.classList.remove('hidden');
    const pad = 12;
    const w = q.offsetWidth,
      h = q.offsetHeight;
    const x = Math.min(window.innerWidth - w - pad, this.queryPos.x + 14);
    const y = Math.min(window.innerHeight - this.venus.sheetHeight - h - pad, this.queryPos.y + 14);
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
      this.drawMini();
    });
  }

  /** what the corner map was last drawn from: its images, the world, the view's outline */
  private miniFrom: unknown[] = [];

  /** Draw the corner map, when something on it changed: as the camera moves that is when the view's outline is a pixel
   *  further, every few dozen frames. */
  private drawMini(): void {
    const c = this.mini;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = 256,
      cssH = 128;
    // real-time night over the corner map too
    const { night } = this.renderer;
    night.update();
    const sx = cssW / WORLD_W,
      sy = cssH / WORLD_H;
    let view: [number, number, number, number] | null = null;
    if (!this.renderer.passing) {
      const v = this.renderer.viewRect();
      const x0 = Math.max(0, v.x0 * sx),
        y0 = Math.max(0, v.y0 * sy);
      const x1 = Math.min(cssW, v.x1 * sx),
        y1 = Math.min(cssH, v.y1 * sy);
      view = [Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.max(2, Math.round(x1 - x0) - 1), Math.max(2, Math.round(y1 - y0) - 1)];
    }
    const from = [this.minimap.image, night.canvas, night.version, this.state.here, dpr, `${view}`];
    if (!this.miniDirty && from.every((v, i) => v === this.miniFrom[i])) return;
    this.miniDirty = false;
    this.miniFrom = from;
    if (c.width !== cssW * dpr) {
      c.width = cssW * dpr;
      c.height = cssH * dpr;
    }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(this.minimap.image, 0, 0, this.minimap.width, this.minimap.height, 0, 0, cssW, cssH);
    g.imageSmoothingEnabled = !night.blocky;
    g.drawImage(night.canvas, 0, 0, cssW, cssH);
    g.imageSmoothingEnabled = false;
    // claimed chunks as tiny dots
    for (const cl of this.state.here.claims.values()) {
      g.fillStyle = withAlpha(cl.color, 0.9);
      g.fillRect(cl.cx * CHUNK * sx, cl.cy * CHUNK * sy, Math.max(1.5, CHUNK * sx), Math.max(1.5, CHUNK * sy));
    }
    // own city
    const mine = this.state.here.myCentroid();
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
    if (!view) return;
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 1;
    g.strokeRect(...view);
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
      this.toast(copy.welcome.unclaim.yourPlot(prev.cx, prev.cy), 'error', TOAST_MS, {
        world: this.state.here.world,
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
  return copy.cityPanels.he3Text.inStock(fmtHe3(h.kg), burn, fmtDays(h.kg / burn), fmtHe3(burn));
}
/** Its fusion plants have none left, so they make no power: only its Moon base's landers bring more. */
const he3Out = (h: He3Stats): boolean => h.plants > 0 && h.kg <= 0;
const HE3_OUT = copy.cityPanels.he3Out;

const fmtDays = (d: number): string =>
  d >= 2 ? copy.common.fmtDays.days(Math.floor(d)) : d >= 1 / 24 ? `${Math.round(d * 24)} h` : `${Math.max(1, Math.round(d * 1440))} min`;

/** The budget screen's rows (my city's Budget panel, any city's in the City history dialog): the last `past` completed
 *  years, then the year so far (the clock's `year`: a city without land never gets its book stamped). */
function budgetRows(b: Budget, debt: number, year: number, past: number): HTMLElement[] {
  const cols: { y: BudgetYear; head: string }[] = [
    ...b.years.slice(-past).map((y) => ({ y, head: String(y.year) })),
    { y: b.current, head: copy.cityPanels.budget.soFar(year) },
  ];
  const money = (n: number, sign: 1 | -1 = 1): HTMLElement => {
    const v = n * sign;
    return el('td', { class: `num ${v < 0 ? 'bad' : v > 0 ? 'good' : 'muted'}`, text: n === 0 ? '—' : `${v < 0 ? '−' : '+'}${fmtMoney(Math.abs(v))}` });
  };
  // a blank cell: a figure that year's books don't have (the taxes by part, before they were kept)
  const row = (cls: string, label: string, get: (y: BudgetYear) => number | undefined, sign: 1 | -1 = 1): HTMLElement =>
    el(
      'tr',
      { class: cls },
      el('td', { text: label }),
      ...cols.map((c) => {
        const n = get(c.y);
        return n === undefined ? el('td', { class: 'num muted' }) : money(n, sign);
      }),
    );
  const any = (get: (y: BudgetYear) => number | undefined): boolean => cols.some((c) => (get(c.y) ?? 0) !== 0);
  const rows = [
    el('tr', { class: 'head' }, el('th', { text: '' }), ...cols.map((c) => el('th', { text: c.head }))),
    row('income', copy.cityPanels.budget.taxes, (y) => y.taxes),
  ];
  // where the taxes come from, each part only when some year has it (they add up to the taxes)
  for (const k of TAX_PARTS) {
    const get = (y: BudgetYear): number | undefined => (y.taxBy ? (y.taxBy[k] ?? 0) : undefined);
    if (any(get)) rows.push(row('detail', TAX_PART_LABELS[k], get));
  }
  rows.push(
    row('sub', copy.cityPanels.budget.upkeep, (y) => budgetTotals(y).upkeep, -1),
    row('detail', copy.cityPanels.budget.roads, (y) => y.roads, -1),
    row('detail', copy.cityPanels.budget.rail, (y) => y.rail, -1),
    row('detail', copy.cityPanels.budget.powerPlants, (y) => y.power, -1),
    row('detail', copy.cityPanels.budget.services, (y) => y.services, -1),
  );
  if (any((y) => y.heliports ?? 0)) rows.push(row('detail', copy.cityPanels.budget.heliports, (y) => y.heliports ?? 0, -1));
  if (any((y) => y.depots ?? 0)) rows.push(row('detail', copy.cityPanels.budget.depots, (y) => y.depots ?? 0, -1));
  if (any((y) => y.research ?? 0)) rows.push(row('sub', copy.cityPanels.budget.research, (y) => y.research ?? 0, -1));
  if (any((y) => budgetTotals(y).trade)) rows.push(row('income', copy.cityPanels.budget.powerTrade, (y) => budgetTotals(y).trade));
  if (any((y) => y.repaid) || debt > 0) rows.push(row('sub', copy.cityPanels.budget.lifelineRepayment, (y) => y.repaid, -1));
  // below the operating result: one-off money (building, land, loans, gifts), each row only when it happened
  const extras: [string, (y: BudgetYear) => number, 1 | -1][] = [
    [copy.cityPanels.budget.goodsTrade, (y) => budgetTotals(y).goods, 1],
    [copy.cityPanels.budget.construction, (y) => y.construction, -1],
    [copy.cityPanels.budget.newPlots, (y) => y.plots, -1],
    [copy.cityPanels.budget.lifelineTaken, (y) => y.lifeline, 1],
    [copy.cityPanels.budget.gifts, (y) => y.gifts, 1],
  ];
  const shown = extras.filter(([, get]) => any(get));
  rows.push(
    row(
      shown.length ? 'subtotal' : 'total',
      shown.length ? copy.cityPanels.budget.operatingResult : copy.cityPanels.budget.net,
      (y) => budgetTotals(y).operating,
    ),
  );
  for (const [label, get, sign] of shown) rows.push(row(sign < 0 ? 'sub' : 'income', label, get, sign));
  if (shown.length) rows.push(row('total', copy.cityPanels.budget.net, (y) => budgetTotals(y).net));
  return rows;
}

/** The Energy panel's content for a city's power now (CityEnergy: my stats, or any city's from cityHistory): the
 *  in-use meter, the plants table (null without plants) and the facts list (clean share, trade, CO2, last year). */
function energyDetails(e: CityEnergy): { meter: HTMLElement; table: HTMLElement | null; facts: HTMLElement } {
  const sup = e.powerSupply,
    dem = e.powerDemand;
  const money = (n: number): string => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
  const SOURCE: Record<PowerSourceKind, { name: string; peak: number; upkeep: number; clean: boolean; weather?: string }> = {
    coal: { name: copy.cityPanels.energyDetails.coal, peak: COAL_POWER, upkeep: UPKEEP_COAL, clean: false },
    nuclear: { name: copy.cityPanels.energyDetails.nuclear, peak: NUCLEAR_POWER, upkeep: UPKEEP_NUCLEAR, clean: true },
    wind: { name: copy.cityPanels.energyDetails.wind, peak: WIND_PEAK, upkeep: UPKEEP_WIND, clean: true, weather: 'wind' },
    offshore: { name: copy.cityPanels.energyDetails.offshoreWind, peak: OFFSHORE_PEAK, upkeep: UPKEEP_OFFSHORE, clean: true, weather: 'wind' },
    solar: { name: copy.cityPanels.energyDetails.solarFarms, peak: SOLAR_PEAK, upkeep: UPKEEP_SOLAR, clean: true, weather: 'sun' },
    tidal: { name: copy.cityPanels.energyDetails.tidal, peak: TIDAL_PEAK, upkeep: UPKEEP_TIDAL, clean: true, weather: 'tide' },
    fusion: { name: copy.cityPanels.energyDetails.fusion, peak: FUSION_POWER, upkeep: UPKEEP_FUSION, clean: true },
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
    el('div', { class: 'en-use-text' }, el('strong', { text: fmtPower(dem) }), copy.cityPanels.energyDetails.inUse(fmtPower(all))),
    el(
      'div',
      { class: 'meter en-meter', role: 'img', 'aria-label': copy.cityPanels.energyDetails.percentInUse(Math.round(use * 100)) },
      el('span', { class: `fill ${short ? 'bad' : ''}`, style: `width:${Math.round(use * 100)}%` }),
    ),
    el('p', {
      class: short ? 'bad' : 'muted',
      text: short
        ? copy.cityPanels.energyDetails.shortSomeZonesHaveNo(fmtPower(dem - all))
        : all > 0
          ? copy.cityPanels.energyDetails.spare(fmtPower(all - dem))
          : copy.cityPanels.energyDetails.noPowerPlants,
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
          ? el('span', { class: 'en-tag bad', text: copy.cityPanels.energyDetails.noHelium3 })
          : el('span', { class: `en-tag ${d.clean ? 'good' : 'bad'}`, text: d.clean ? copy.cityPanels.energyDetails.clean : copy.cityPanels.energyDetails.co }),
      ),
      el('td', { class: 'num', text: String(x.count) }),
      el('td', {
        class: 'num',
        title: d.weather
          ? copy.cityPanels.energyDetails.sunlightTidalStreamWindNow(d.weather === 'sun', d.weather === 'tide', Math.round((x.mw / Math.max(1, most)) * 100))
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
        el('td', {}, copy.cityPanels.energyDetails.bought, el('span', { class: 'en-tag', text: copy.cityPanels.energyDetails.neighbours })),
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
        el(
          'tr',
          {},
          ...[
            copy.cityPanels.energyDetails.plant,
            copy.cityPanels.energyDetails.count,
            copy.cityPanels.energyDetails.output,
            copy.cityPanels.energyDetails.max,
            copy.cityPanels.energyDetails.share,
            copy.cityPanels.energyDetails.costYr,
          ].map((h) => el('th', { text: h })),
        ),
        ...rows,
      )
    : null;
  const last = e.lastYear;
  const list: [string, string, string?][] = [];
  if (sup > 0) list.push([copy.cityPanels.energyDetails.cleanTitle, `${Math.round((clean / sup) * 100)}%`]);
  list.push([
    copy.cityPanels.energyDetails.trade,
    imp || exp ? copy.cityPanels.energyDetails.buyingSellingLastMonth(fmtPower(imp), fmtPower(exp), net, money(net)) : 'none',
  ]);
  if (e.he3) list.push(out ? [copy.cityPanels.energyDetails.helium3, HE3_OUT, 'bad'] : [copy.cityPanels.energyDetails.helium3, he3Text(e.he3)]);
  const coalCo2 = e.coalCo2 ?? 0;
  if (coalCo2 > 0) list.push([copy.cityPanels.energyDetails.co, copy.cityPanels.energyDetails.yearFromCoal(fmtMt(coalCo2))]);
  if (last) list.push([`${last.year}`, copy.cityPanels.energyDetails.runningCosts(money(last.power), money(last.powerSold), money(last.powerBought))]);
  const facts = el('dl', { class: 'en-facts' }, ...list.flatMap(([k, v, c]) => [el('dt', { text: k }), el('dd', { text: v, ...(c ? { class: c } : {}) })]));
  return { meter, table, facts };
}
