import type { ActiveDisaster } from './disasters.ts';
import type { HeliLeg } from './fireheli.ts';
import type { AsteroidInfo } from './asteroid.ts';
import type { FlareInfo } from './flares.ts';
import type { CrewLeg } from './depot.ts';
import type { WorldId } from './worlds.ts';
import type { ToolId } from './tools.ts';
import type { ScienceInfo } from './science.ts';
import type { AirportInfo } from './flights.ts';
import type { SantaTree } from './santa.ts';
import type { NewYearCity } from './newyear.ts';
import type { PortInfo, SeaRoute } from './ships.ts';
import type { CustomBuilding } from './tools.ts';
import type { FuelCellMode, Manifest, MoonBaseInfo, MyMoonBase, ScrapInto, StoreHolds, TankHolds } from './lunar.ts';
import type { FlightInfo, MissionKind, SpaceProgram, PadWait } from './missions.ts';
import type { BurstInfo } from './burst.ts';
import type { SplashInfo } from './splash.ts';
import type { LanderSpan, MyVenus, VenusCityInfo, VenusLanderInfo, VenusRecord } from './venuslander.ts';
import type { He3Stats } from './helium3.ts';
import type { GoodId, GoodsStock, MadeStats } from './goods.ts';
import type { PassengerLine } from './passenger.ts';
import type { MarketInfo, Shipment } from './trade.ts';
import type { YardBoard, YardInfo } from './roveryard.ts';
import type { MarsCityInfo, MarsRoverInfo, MarsShield, MarsSite, MarsWreck, MyMarsRover } from './marsrover.ts';
import type { RoverProgram, SandboxMap } from './roversandbox.ts';
import type { MarsMapDelta, MyMarsDelta } from './marsdelta.ts';
import type { MarsBaseInfo, MyMarsBase } from './marsbase.ts';
import type { FarmDay, FarmOp, FarmShow, MyFarm } from './farmmsg.ts';
import { CHUNK } from './constants.ts';

export interface PlayerPublic {
  id: string;
  name: string; // mayor name
  color: string; // css hex
  cityName: string; // '' until the first claim; defaulted from the nearest Natural Earth populated place
}

export interface ClaimInfo {
  cx: number;
  cy: number;
  ownerId: string;
  ownerName: string;
  cityName: string;
  color: string;
  pop: number; // displayed population of the whole city this chunk belongs to
  idleDays: number; // days since the owner was last seen; >= ABANDON_IDLE_DAYS means abandoned, claims released at ABANDON_FREE_DAYS
  /** a retired city kept as a monument: frozen, never released (absent = a normal city) */
  monument?: boolean;
  /** the city's fire level (venus.ts), 1 to 4: its fire stations' look and reach (absent: 0) */
  fireLevel?: number;
  /** the highest rover yard level its mayor has solved (roveryard.ts topLevel), on its yard's roof (absent: 0) */
  yardLevel?: number;
  /** how high the containers stand at its container terminal, 0 to 4 (terminal.ts stacksOf; absent: 0) */
  stacks?: number;
  /** a farm's plot (farm.ts), not a city's: its owner's name, an ownerId of its own (`farm:` and the farmer's id) */
  farm?: true;
}

/** The whole planet at a glance (the world stats dialog). Counted over every claimed plot, refreshed every 30 s. */
export interface WorldStats {
  year: number;
  /** people in every city combined (monuments not included) */
  population: number;
  /** cities with land (not monuments) */
  cities: number;
  monuments: number;
  /** cities whose mayor has been away more than 30 days */
  abandoned: number;
  /** mayors playing right now */
  online: number;
  /** plots claimed, and plots with enough land to claim in the whole world */
  plots: number;
  landPlots: number;
  biggest: { name: string; population: number; cx: number; cy: number } | null;
  /** the city of the mayor who joined last */
  newest: { name: string; at: number; cx: number; cy: number } | null;
  /** tiles of road (incl. traffic), rail and power line, and zones built, across every city */
  roads: number;
  rail: number;
  powerLines: number;
  zones: { res: number; com: number; ind: number };
  /** power plants and the power they supply */
  plants: number;
  powerSupply: number;
  airports: number;
  seaports: number;
  seaRoutes: number;
  /** disasters in the last 24 hours, by kind (Disaster), and those on the go */
  disasters: number[];
  activeDisasters: number;
  /** claimed plots by their commonest biome (Biome); null for a biome this world doesn't have */
  biomes: (number | null)[];
  /** world population over the world's life: [game year, people], oldest first, at most ~500 points (each the
   *  average of its stretch of years; the last is exact). Absent from old servers. */
  history?: [number, number][];
  /** the climate (shared/src/climate.ts); absent from old servers */
  climate?: {
    /** share of the world's power supply from wind, offshore wind and nuclear, 0..1 */
    cleanShare: number;
    /** CO2 the world emits a year (the last survey of what stands, and the forests' last year), megatonnes */
    emissions: number;
    /** ...by source, megatonnes: coal power, industry, car traffic, and forests (negative while they grow back) */
    sources?: { power: number; industry: number; traffic: number; land: number };
    /** CO2 in the air, ppm */
    co2: number;
    /** warming since 1900, degC */
    warming: number;
    /** [game year, warming degC] once a year, like `history` */
    history: [number, number][];
  };
}

export interface GameTime {
  year: number;
  month: number; // 0..11
  /** simulation steps into the month (0..STEPS_PER_MONTH-1); absent in saves from before the slower calendar */
  step?: number;
}

export interface Demand {
  r: number;
  c: number;
  i: number;
} // -1..1

export interface PlayerStats {
  funds: number;
  population: number;
  resPop: number;
  comPop: number;
  indPop: number;
  powerSupply: number; // power units available (1 unit = 1 MW: a zone's need)
  powerDemand: number; // power units needed
  demand: Demand;
  chunks: number; // chunks owned
  lastIncome: number; // funds gained last game month
  // Power trading (per simulation step)
  powerImported: number; // power units bought from neighbours' grids
  powerExported: number; // power units sold to neighbours
  powerTradeNet: number; // $ net from power trade last month (positive = income)
  /** the city's power plants by kind: how many, and the power they make now (absent from old servers) */
  powerSources?: { kind: PowerSourceKind; count: number; mw: number; max?: number; upkeep?: number }[];
  /** its helium 3 (helium3.ts): absent until it has some or has a fusion plant */
  he3?: He3Stats;
  /** the goods its industry makes (goods.ts MADE_GOOD_IDS: steel, hydrogen), each once it has or makes some */
  made?: Partial<Record<GoodId, MadeStats>>;
  /** buildings (zones included) that need power and have had none for a while (UNPOWERED_WARN_STEPS; absent from old
   *  servers), and the centres of the first UNPOWERED_LIST of them */
  unpowered?: number;
  unpoweredAt?: { x: number; y: number }[];
  /** the share (0..1) of its residents whose homes are in smog (POLLUTION_HIGH or more at the lot), sampled over the
   *  last three game months; absent in a city too small to feel smog (SMOG_FROM_PEAK) and from old servers */
  smog?: number;
  /** its buildings on a grid that lose power this step for want of supply (a brownout; absent from old servers) */
  brownout?: number;
  // Fire
  fires: number; // burning tiles in this city right now
  fireStations: number; // powered fire stations and fire heliports
  // Neighbourhood
  neighbours: number; // distinct cities owning a chunk 8-adjacent to one of mine
  railLinks: number; // neighbour cities reachable from my zones over connected rail
  railDemand: number; // commercial demand added by rail links (already included in demand.c)
  // Special buildings
  crime: number; // 0..1 city crime level (crime.ts): past CRIME_FELT it slows residential demand, costs taxes and land value
  /** facilities.ts: the share (0..1) of homes, by residents, with a powered school / a park (woods, water) nearby, and
   *  how hard each expectation bites now (0..1); only from FACILITY_WARN_AHEAD before the first one (old servers: absent) */
  facilities?: { school: number; park: number; schoolStrength: number; parkStrength: number };
  policeStations: number; // powered police stations
  specials: { stadium: number; seaport: number; airport: number }; // powered, counted for demand boosts (seaport: industry taxes)
  traffic: number; // 0..1 average road density in the city
  /** share of the city's short trips on bike lanes made by bike right now (BIKE_SHARE in today's weather; absent from
   *  old servers) */
  bikeShare?: number;
  /** the city's CO2 a year, megatonnes, and by source: its coal at the load it burns, its industry and its residents'
   *  car trips (absent from old servers) */
  co2?: number;
  co2Sources?: { coal: number; industry: number; traffic: number };
  /** the colour of the city's bike lanes (a road set: 1 green, 2 orange, 3 blue; absent from old servers) */
  bikeSet?: number;
  /** shares of the city's road tiles drawn with traffic (light or heavy) and with heavy traffic: the panel's word and
   *  meter (absent from old servers) */
  trafficBusy?: number;
  trafficJammed?: number;
  snowyRoads?: number; // 0..1 how snowy the city's roads are (real weather): drives are slower, traffic heavier
  // Milestones
  peakPop: number; // highest population reached (milestones are based on it)
  nextMilestone: number | null; // population needed for the next unlock (null when all are reached)
  unlocked: string[]; // milestone buildings this city may build (reached or grandfathered), and the special milestones reached, in the order the city got them
  science?: number; // science this city's universities have put into the world's research (the science milestone)
  inSeason?: string[]; // seasonal buildings that can be built this month (absent from old servers)
  built: Record<string, number>; // milestone buildings currently standing, by id (seaport/airport/cityhall)
  cityHall: number; // powered city halls (benefits apply)
  // Lifeline
  debt: number; // lifeline still owed
  lifelineAvailable: boolean; // the city may take a lifeline now
  // Budget (absent from old servers)
  budget?: Budget;
}

/**
 * The budget lines. Every dollar that enters or leaves a city is booked on one of these (the server's
 * `earn` / `spend`), so a year's lines always add up to its funds change.
 */
/** The kinds of power plant (stats.powerSources). */
export type PowerSourceKind = 'coal' | 'nuclear' | 'wind' | 'offshore' | 'solar' | 'tidal' | 'fusion';
export const POWER_KINDS: readonly PowerSourceKind[] = ['coal', 'nuclear', 'wind', 'offshore', 'solar', 'tidal', 'fusion'];
/** A city's CO2 a year in one game month (history), megatonnes, by source. */
export interface Co2Month {
  t: number;
  coal: number;
  industry: number;
  traffic: number;
}
/** How a city's residents fared in one game month (history), shares 0..1: its crime level, the share of its roads
 *  with traffic, and of its homes with a school and with a park nearby (facilities.ts; absent before it was judged). */
export interface RatesMonth {
  t: number;
  crime: number;
  traffic: number;
  school?: number;
  park?: number;
}
/** A city's power in one game month (history): what its zones used and what each kind of plant made, MW. */
export interface PowerMonth {
  t: number;
  used: number;
  made: Partial<Record<PowerSourceKind, number>>;
}

/** A city's power right now, as the Energy panel shows it: its stats' power figures, its coal's CO2 a year (Mt) and
 *  the power lines of its last completed budget year (cityHistory, for any city). */
export type CityEnergy = Pick<PlayerStats, 'powerSupply' | 'powerDemand' | 'powerImported' | 'powerExported' | 'powerTradeNet' | 'powerSources' | 'he3'> & {
  coalCo2?: number;
  lastYear?: Pick<BudgetYear, 'year' | 'power' | 'powerSold' | 'powerBought'>;
};

export const INCOME_LINES = ['taxes', 'powerSold', 'goodsSold', 'lifeline', 'gifts'] as const;
// heliports, depots, goodsSold, goodsBought: their own lines (Dec 21), absent from years before them
export const EXPENSE_LINES = [
  'roads',
  'rail',
  'power',
  'services',
  'heliports',
  'depots',
  'research',
  'powerBought',
  'goodsBought',
  'repaid',
  'construction',
  'plots',
] as const;
export type IncomeLine = (typeof INCOME_LINES)[number];
export type ExpenseLine = (typeof EXPENSE_LINES)[number];
export type MoneyLine = IncomeLine | ExpenseLine;
/** Where the taxes come from: each zone's base tax (homes, shop and factory jobs, civic jobs, a seaport's exports,
 *  Mars mission control's share of industry's), then what the city hall and the comms satellite add and crime costs. */
export const TAX_PARTS = ['res', 'com', 'ind', 'civic', 'port', 'mission', 'hall', 'comms', 'crime'] as const;
export type TaxPart = (typeof TAX_PARTS)[number];
/** A year's taxes by part, signed (crime is negative): they add up to the year's taxes line. */
export type TaxBy = Partial<Record<TaxPart, number>>;
/** One game year of a city's money: every line a positive $ figure (rounded), and the taxes by part (absent from
 *  years booked before parts were kept). */
export type BudgetYear = { year: number; taxBy?: TaxBy } & Record<MoneyLine, number>;
/** A rounded year's tax parts, made to add up to its rounded taxes exactly: the rounding remainder goes on the
 *  biggest part. Absent when there are none. */
export function roundTaxBy(by: TaxBy, taxes: number): TaxBy | undefined {
  const out: TaxBy = {};
  let sum = 0,
    big: TaxPart | undefined;
  for (const k of TAX_PARTS) {
    const raw = by[k] ?? 0;
    if (!raw) continue;
    out[k] = Math.round(raw);
    sum += out[k];
    if (!big || Math.abs(raw) > Math.abs(by[big]!)) big = k;
  }
  if (!big) return undefined;
  out[big]! += taxes - sum;
  for (const k of TAX_PARTS) if (out[k] === 0) delete out[k];
  return out;
}
export function emptyBudgetYear(year: number): BudgetYear {
  const y = { year } as BudgetYear;
  for (const k of [...INCOME_LINES, ...EXPENSE_LINES]) y[k] = 0;
  return y;
}
/** The budget screen: the year so far and the completed years before it (oldest first, the most recent BUDGET_YEARS_SENT). */
export interface Budget {
  current: BudgetYear;
  years: BudgetYear[];
}
export const BUDGET_YEARS_SENT = 5;
/** Builds a socket may send: a burst of this many, refilled at BUILD_RATE_PER_SEC (the server drops the rest, with
 *  a toast). Clients pace themselves just under it (input.ts), so a drag shows all at once and is never dropped. */
export const BUILD_BURST = 90;
export const BUILD_RATE_PER_SEC = 60;
/** Totals of a budget year: upkeep, power trade (sold minus bought), the operating result and the net funds change. */
export function budgetTotals(y: BudgetYear): { upkeep: number; trade: number; goods: number; operating: number; net: number } {
  const upkeep = y.roads + y.rail + y.power + y.services + (y.heliports ?? 0) + (y.depots ?? 0);
  const trade = y.powerSold - y.powerBought;
  const operating = y.taxes - upkeep - (y.research ?? 0) + trade - y.repaid; // research: absent from years before it
  const goods = (y.goodsSold ?? 0) - (y.goodsBought ?? 0); // (sales and purchases, as they come: not the city's running)
  return { upkeep, trade, goods, operating, net: operating + goods - y.construction - y.plots + y.lifeline + y.gifts };
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  cityName: string;
  color: string;
  population: number;
  chunks: number;
  cx: number; // centroid chunk of the city, for "visit"
  cy: number;
  fires: number;
  /** share of milestones unlocked, 0..100 (the population ladder plus Grand Central); absent from old servers */
  milestones?: number;
  /** the mayor is connected now; absent from old servers */
  online?: boolean;
}

/** A city retired as a monument: frozen forever, listed apart from the leaderboard. */
export interface MonumentEntry {
  id: string;
  name: string; // the mayor who built it
  cityName: string;
  color: string;
  population: number; // when it was retired
  chunks: number;
  cx: number; // centroid chunk, for "visit"
  cy: number;
  at: number; // ms epoch when it was retired
}

/** A mayor playing now, and the world they are looking at. */
export interface OnlineMayor {
  id: string;
  name: string;
  cityName: string; // '' without a city
  color: string;
  world: WorldId;
}

/** Where an online player is looking / pointing. */
export interface Presence {
  id: string;
  name: string;
  cityName: string;
  color: string;
  x: number; // camera centre, tiles
  y: number;
  zoom: number;
  cx?: number; // cursor tile, if hovering the map
  cy?: number;
}

export interface QueryInfo {
  x: number;
  y: number;
  tile: number;
  name: string; // human readable e.g. "Residential zone (24 pop)"
  powered: boolean;
  owner?: PlayerPublic;
  /** a farm's land: the farmer's name */
  farmer?: string;
  /** people in this zone on the top bar's scale (residents for homes, jobs for shops and industry) */
  zonePop?: number;
  /** which kind of zone zonePop belongs to (absent from old servers) */
  zoneKind?: 'res' | 'com' | 'ind';
  /** height above sea level in metres (below zero: under the sea; from the world's elevation map) */
  elev?: number;
  /** on Venus: how rough the ground is, 1 to 5 (venusground.ts) */
  rough?: number;
  /** a university: its research funding (science.ts FUNDING_LEVELS), the science it makes an hour at that funding
   *  (0 without power) and what the funding costs a game year */
  research?: { funding: number; perHour: number; costPerYear: number };
  /** a power plant: what it makes now and at most, in power units (fmtPower); absent from old servers. A fusion plant:
   *  its city's helium 3 too */
  power?: { now: number; max: number; he3?: He3Stats };
  /** a zone, while the route check is on (server ROUTE_CHECK): whether its people can get to jobs or customers */
  route?: 'ok' | 'noRoad' | 'noJobs' | 'noHomes';
  /** how that route is made when not by car: on foot (WALK_TRIP_MAX road tiles or less) or by bike (along bike lanes,
   *  BIKE_TRIP_MAX tiles or less) */
  routeBy?: 'walk' | 'bike';
  /** that route rides a train part of the way */
  routeByTrain?: boolean;
  /** a city's zone: why it isn't growing now, and why it is shrinking (the checks its step makes, for this lot; absent
   *  from old servers) */
  growth?: { stuck: ZoneWhy[]; shrink: ZoneWhy[] };
}

/** Why a zone isn't growing or is shrinking (QueryInfo.growth): no power, no road within reach (route check off) or no
 *  route (on), fallout beside it, beside a launch pad, its grid tripped (a solar storm), demand at or below zero, as
 *  tall as the lot gets, smog, no school or no park nearby (facilities.ts). */
export type ZoneWhy = 'noPower' | 'noRoad' | 'noRoute' | 'radiation' | 'launchPad' | 'gridDown' | 'lowDemand' | 'full' | 'smog' | 'noSchool' | 'noPark';

/** A tile on a world: where news happened. */
export interface Place {
  world: WorldId;
  x: number;
  y: number;
}

/** Where news happened, for a click on it to go there: a tile on a world (`world` absent: the Earth, as all news was
 *  before). */
export interface NewsAt {
  x: number;
  y: number;
  world?: WorldId;
}
/** NewsAt as a Place. */
export const newsPlace = (at: NewsAt): Place => ({ world: at.world ?? 'earth', x: at.x, y: at.y });

/** A piece of a mayor's own news kept in their inbox (server inbox.ts): what its toast said, and when (`time`: server
 *  clock ms). What a click on it does: `open` (a craft followed while it flies), else `at` (a tile to go to; the
 *  craft's place once it is gone); `big`: news to notice (a disaster, a breakthrough). */
export interface InboxItem {
  time: number;
  msg: string;
  kind: 'info' | 'error' | 'success';
  at?: NewsAt;
  big?: boolean;
  /** what a click on it opens, before its place */
  open?: ToastOpen;
}
/** What news can open: the Mars rover's survey report (its panel), the rover test yard at its base levels, or a craft to follow (its flight's id, or the
 *  shipment's whose train or ship it is). */
export type ToastOpen = 'marsReport' | 'baseLevels' | { flight: string } | { shipment: string };
/** the same news again this soon after (a second fire) moves its inbox item up to now instead of adding another */
export const INBOX_REPEAT_MS = 10 * 60_000;

// ---------- client -> server (JSON) ----------
export type ClientMsg =
  // v: client build version (absent on old clients); world: the world this page shows (absent: the Earth); earth: on another
  // world's page, the Earth mayor who went there (discover.ts); yard: the rover levels' own page (/rover), the mayor (a
  // new one without id and token) for the rover yard alone, no map and no news (answered with 'yardHello', not
  // 'welcome'; then only ping and the rover yard's messages)
  | { t: 'hello'; id?: string; token?: string; name?: string; v?: string; world?: WorldId; earth?: { id: string; token: string }; yard?: true }
  | { t: 'sub'; chunks: [number, number][] } // replaces the whole subscription set
  | { t: 'claim'; cx: number; cy: number }
  /** test servers (DISASTER_TRIGGER=1): start a disaster now in the city owning chunk cx,cy, or in a random city */
  | { t: 'testDisaster'; kind: number; cx?: number; cy?: number }
  /** seq: the client's counter for this build; when present the server answers with 'built' (absent on old clients);
   *  max: the price the mayor said yes to (BuildOpts.max) */
  | { t: 'build'; tool: ToolId; x: number; y: number; seq?: number; fill?: boolean; variant?: number; max?: number }
  | { t: 'query'; x: number; y: number }
  | { t: 'fund'; x: number; y: number; funding: number } // set the research funding of my university covering (x, y)
  | { t: 'findFree'; cx: number; cy: number } // nearest chunk to (cx,cy) a new city can be founded on
  // a random chunk a new city can be founded on (half land, 45°S-45°N, on the coast if possible), or good farmland (`farm`)
  | { t: 'findRandom'; farm?: true }
  | { t: 'rename'; name: string }
  /** my resume code (resume.ts), made if I have none; fresh: a new one, and my other devices are signed out. Answered
   *  with 'resumeCode' */
  | { t: 'resumeCode'; fresh?: true }
  /** whose code is this? Answered with 'resumed': the page says hello as them from then on */
  | { t: 'resume'; code: string }
  | { t: 'renameCity'; name: string }
  | { t: 'view'; x: number; y: number; zoom: number; cx?: number; cy?: number } // throttled by the client (~4/s)
  | { t: 'leaderboard' } // ask for the current top list
  | { t: 'onlineMayors' } // who is playing now (answered with an 'onlineMayors' message)
  /** ask for the world stats (answered with a 'worldStats' message); `range`: its graphs over the last that many game
   *  years (absent: all of them) */
  | { t: 'worldStats'; range?: number }
  | { t: 'emissions'; range?: number } // the world's CO2 over time and its biggest emitters (the hidden Emissions dialog)
  /** a city's history (the City history dialog, the energy panel): of mayor `id` (default: mine), over the last `range`
   *  game years (absent: all of it); with `list`, every city too */
  | { t: 'cityHistory'; id?: string; list?: boolean; range?: number }
  | { t: 'lifeline' } // take the emergency lifeline loan
  | { t: 'monument' } // retire my city (over MONUMENT_MIN_POP) as a monument and start over
  | { t: 'abandon' } // give up my broke city (owes a lifeline, under ABANDON_MAX_FUNDS): plots released as they stand, start over
  /** my Moon base and whether I can launch (answered with 'myMoonBase'); from the Earth's page or the Moon's */
  | { t: 'moonBase' }
  /** every Moon base and the landers on their way, as they are now (answered with 'moonBases'; the Moon stats) */
  | { t: 'moonBases' }
  /** launch mission `kind` (missions.ts; a Moon base lander unless said): a lander carries `manifest` and `crew`
   *  (lunar.ts: the first goes into lunar orbit and waits for its mayor to pick a plot, 'moonSite'; later ones land at
   *  the base) */
  | { t: 'launch'; kind?: MissionKind; manifest?: Manifest; crew?: number; cargo?: Manifest }
  /** launch a lander from the Earth to another city's Moon base (its id) whose crew is stranded, with supplies or empty */
  | { t: 'rescue'; base: string; manifest: Manifest }
  /** fly my base's parked lander at (x, y) (its pad's, or the lander module's, top-left tile) to such a base */
  | { t: 'moonHop'; base: string; x: number; y: number }
  /** my first lander, waiting in lunar orbit: land it on plot (cx, cy), my base's (Moon page) */
  | { t: 'moonSite'; cx: number; cy: number }
  /** switch my base's module at (x, y) (its top-left tile) on or off, and whether it runs at night */
  | {
      t: 'moonSwitch';
      x: number;
      y: number;
      on?: boolean;
      night?: boolean;
      workers?: number;
      mode?: FuelCellMode;
      holds?: TankHolds | StoreHolds;
      /** (Mars) empty the tank or store, which holds this: basecore.ts emptyTank */
      empty?: TankHolds | StoreHolds;
      storm?: 'work' | 'shelter';
      /** a Mars base's (else the Moon's) */
      world?: 'mars';
    }
  /** send one of my base's parked landers home (freeing its pad), with `crew` of the crew aboard (0..LANDER_SEATS):
   *  the one on the pad, or the lander module, whose top-left tile is (x, y); without them, any. `goods`: how much it
   *  takes; absent: all that was mined there, and none of what came from the Earth */
  | { t: 'moonSendHome'; crew: number; x?: number; y?: number; goods?: GoodsStock; world?: 'mars' }
  /** the goods market (answered with 'market'); offer goods from my stock, take an offer back, buy from one */
  | { t: 'market' }
  | { t: 'marketOffer'; good: GoodId; kg: number; price: number }
  | { t: 'marketCancel'; id: string }
  | { t: 'marketBuy'; id: string; kg: number }
  /** scrap the parked lander on the pad, or the lander module, whose top-left tile is (x, y), `into` one of its
   *  world's (BaseWorld.scrap; absent: a storage tank) */
  | { t: 'moonScrap'; x: number; y: number; into?: ScrapInto; world?: 'mars' }
  /** my work on Venus (answered with 'myVenus'; venuslander.ts) */
  | { t: 'myVenus' }
  /** when my ship is overhead at a tile of Venus, for a plan (answered with 'venusSpot') */
  | { t: 'venusSpot'; x: number; y: number }
  /** my lander number `n`'s record (answered with 'venusRecord') */
  | { t: 'venusRecord'; n: number }
  /** land one of my ship's landers on a tile of Venus, with this pack and these jobs (packFrom, jobsFrom check them) */
  | { t: 'venusDrop'; x: number; y: number; pack: unknown; jobs: unknown; quick?: boolean } // quick: not seen from space, down at once
  /** my rover test yard's solved levels (answered with 'roverYard'; roveryard.ts) */
  | { t: 'roverYard' }
  /** a solution of yard level `level` (the server runs it on every test before it counts; answered with 'roverYard') */
  | { t: 'roverSolve'; level: number; program: string }
  /** yard level `level`'s leaderboard (answered with 'roverBoard': without a board till I have solved it) */
  | { t: 'roverBoard'; level: number }
  /** my best rank on each yard level I have solved (answered with 'roverRanks') */
  | { t: 'roverRanks' }
  /** keep my yard sandbox's map (roversandbox.ts; sent back with 'roverYard') */
  | { t: 'roverSandbox'; map: SandboxMap }
  /** my stored programs (answered with 'roverPrograms'); keep one as `name` (a new one, or over the one so named),
   *  rename one, delete one (each answered with 'roverPrograms' to all my pages, or a toast why not) */
  | { t: 'roverPrograms' }
  | { t: 'roverProgramSave'; name: string; program: string }
  | { t: 'roverProgramRename'; name: string; to: string }
  | { t: 'roverProgramDelete'; name: string }
  /** my rover on Mars (answered with 'marsRover'; marsrover.ts) */
  | { t: 'marsRover' }
  /** the whole Mars map again (answered with 'marsRovers'): a change came that was not from the version this page has */
  | { t: 'marsRovers' }
  /** every city's rover on Mars, as it is now (answered with 'marsStats'; the Mars stats, asked for afresh while it shows) */
  | { t: 'marsStats' }
  /** land my rover, in orbit round Mars, on tile (x, y) of its map */
  | { t: 'roverLand'; x: number; y: number }
  /** send my rover a program; Stop it (each reaches it a light time later) */
  | { t: 'roverUplink'; program: string }
  | { t: 'roverStop' }
  /** claim the base site of my survey report `id` as my city's on Mars (marsrover.ts MarsSite) */
  | { t: 'marsClaim'; id: string }
  /** claim plot (cx, cy) on Mars for my base, one beside it (marsbase.ts claimPlot) */
  | { t: 'marsPlot'; cx: number; cy: number }
  /** my Mars base (answered with 'marsBase'; marsbase.ts) */
  | { t: 'marsBase' }
  /** watch my base's machine `id` in its panel (answered with 'marsMachine', and again as it changes; '': none) */
  | { t: 'marsMachine'; id: string }
  /** send my base's machine `id` a program; Stop it (each reaches it a light time later) */
  | { t: 'baseUplink'; id: string; program: string }
  | { t: 'baseStop'; id: string }
  /** land my rocket `id`, in orbit round Mars, by tile (x, y) (its lander's top-left): on the free pad nearest it, or
   *  (the first) on the bare ground there */
  | { t: 'cargoLand'; id: string; x: number; y: number }
  /** bodies of the solar system I have flown to in space (double-clicked; solar.ts ids): from then on they are named, with their orbits */
  | { t: 'bodiesSeen'; ids: string[] }
  /** I opened the inbox: everything up to `time` (the newest item's) is read */
  | { t: 'inboxSeen'; time: number }
  /** watch another world on this connection (answered with 'watching'): my map messages are of that world from then on.
   *  Not the Earth for a page without a mayor: it says hello again, as a new one */
  | { t: 'watch'; world: WorldId }
  /** my farm (farm.ts), and a city's offers for one */
  | ({ t: 'farm' } & FarmOp)
  | { t: 'ping' };

// ---------- server -> client (JSON) ----------
export type ServerMsg =
  | {
      t: 'welcome';
      player: PlayerPublic & { token: string };
      stats: PlayerStats;
      /** id: which world (absent: the Earth, worlds.ts) */
      world: { w: number; h: number; chunk: number; id?: WorldId };
      /** every world this server has, the Earth first (absent from old servers: the Earth alone); a page can show any */
      worlds?: WorldId[];
      /** this world can only be looked at: the player is a visitor, with no mayor or city here */
      visitor?: true;
      claims: ClaimInfo[];
      online: number;
      time: GameTime;
      /** a test server that lets players start disasters (DISASTER_TRIGGER=1): the client shows its test dialog */
      testDisasters?: boolean;
      /** the admin's releaseIdleCities setting (absent from old servers: on); off, nobody is shown idle or abandoned */
      releaseIdleCities?: boolean;
      /** the route check is on (server ROUTE_CHECK): zones need a route to jobs or homes; the client offers the Routes map view */
      routeCheck?: boolean;
      /** the bodies of the solar system this mayor has found in space (solar.ts ids; absent from old servers) */
      bodiesSeen?: string[];
    }
  /** the answer to 'watch': the world asked for is watched now, nothing of it subscribed yet; what follows of a map
   *  (chunks and tiles don't say which) is of this world, its buildings first. Another world than asked for: it can't be
   *  watched, and nothing changed */
  | { t: 'watching'; world: { w: number; h: number; chunk: number; id?: WorldId }; claims: ClaimInfo[] }
  /** my farm, whole (after hello, and when more than a day changed); null: none. `offers`: cities' for it. `name`: mine,
   *  as starting a farm can change it (farms.ts) */
  | { t: 'myFarm'; farm: MyFarm | null; name?: string }
  /** a day went by on my farm */
  | { t: 'farmDay'; day: FarmDay }
  /** farms in the plots I watch, as they look now beside their tiles */
  | { t: 'farmShow'; list: FarmShow[] }
  /** my city's offers for farms */
  | { t: 'farmOffers'; list: { cx: number; cy: number; price: number }[] }
  | { t: 'settings'; releaseIdleCities: boolean } // an admin changed a setting the client shows (server/src/settings.ts)
  | { t: 'tiles'; u: number[] } // flat triples: x, y, value
  /** answer to a 'build' with a seq: ok = applied, sent after the 'tiles' that carry its changes; not ok = refused or dropped */
  | { t: 'built'; seq: number; ok: boolean }
  | { t: 'claim'; claim: ClaimInfo } // a chunk changed owner
  | { t: 'claims'; claims: ClaimInfo[] } // periodic: pops changed
  | { t: 'stats'; stats: PlayerStats } // the receiving player's own stats
  | { t: 'time'; time: GameTime; online: number }
  | { t: 'freeSpot'; cx: number | null; cy: number | null }
  | { t: 'query'; info: QueryInfo }
  | ({ t: 'science' } & ScienceInfo) // the world's shared research (on welcome, every half minute, at a breakthrough)
  /** `place`: clickable, go there (whichever world is on the screen); `at`: the same for pages from before `place`,
   *  which fly there on the map they show, so only with that world's map; `big`: news to notice (a disaster), shown
   *  larger and longer */
  | { t: 'toast'; msg: string; kind: 'info' | 'error' | 'success'; place?: Place; at?: { x: number; y: number }; big?: boolean; open?: ToastOpen }
  | { t: 'leaderboard'; entries: LeaderboardEntry[]; me?: { rank: number; population: number }; monuments?: MonumentEntry[] } // top cities (and monuments, absent from old servers); also pushed periodically
  | { t: 'presence'; players: Presence[] } // every PRESENCE_INTERVAL_MS, online players except the receiver
  | { t: 'santa'; trees: SantaTree[]; now: number } // Christmas trees Santa visits: empty outside his season (inSantaSeason) or below SANTA_MIN_TREES; `now` = server clock ms
  | { t: 'newYear'; cities: NewYearCity[]; now: number } // cities with New Year's fireworks now or within NEW_YEAR_AHEAD_MS (sent when they change); `now` = server clock ms
  | { t: 'airports'; airports: AirportInfo[]; now: number } // powered airports (sent on welcome and when the set changes); `now` = server clock ms, for flight sync
  | { t: 'unclaim'; cx: number; cy: number } // a chunk was released (abandoned); what was built there stays for the next claimant
  | { t: 'version'; version: string } // current client build on the server (on welcome and whenever a new build lands)
  | { t: 'announce'; id: string; msg: string; level: 'info' | 'warn'; until: number } // admin announcement banner; until = ms epoch
  | { t: 'announceClear' }
  | { t: 'shipping'; ports: PortInfo[]; routes: SeaRoute[]; now: number } // powered seaports + sea routes (on welcome and when they change)
  | { t: 'buildings'; list: CustomBuilding[] } // every custom-layer building (sent on welcome)
  | { t: 'building'; op: 'add' | 'remove'; b: CustomBuilding } // a custom-layer building appeared / went
  | { t: 'worldStats'; stats: WorldStats }
  | { t: 'onlineMayors'; mayors: OnlineMayor[] }
  | {
      t: 'emissions';
      /** every city's CO2 a year added up, by month and source (megatonnes), oldest first, at most ~240 points */
      world: Co2Month[];
      /** the cities that emitted the most in the last EMISSIONS_TOP_YEARS game years, most first (megatonnes) */
      top: { id: string; cityName: string; mayor: string; mt: number }[];
      /** my city's place in that list (1 = the most) and what it emitted, when it emitted anything */
      mine?: { rank: number; mt: number };
      /** everything all cities emitted in those years (megatonnes) */
      total: number;
    }
  | {
      t: 'cityHistory';
      /** the range asked for (absent: all of it) */
      range?: number;
      /** the city asked for (absent when there is none): a point a game month, oldest first, now last: [game year,
       *  population, funds, the month's income (so far, for now)] */
      city?: {
        id: string;
        cityName: string;
        mayor: string;
        history: [number, number, number, number][];
        /** the completed game years in the city's books (budgetHistory), oldest first: [the year's end (year + 1),
         *  funds then (worked back from today's funds through the books: about right), the year's net] */
        years: [number, number, number][];
        /** power by month, oldest first, now last (absent from old servers) */
        power?: PowerMonth[];
        /** CO2 a year by month and source, oldest first, now last (absent from old servers) */
        co2?: Co2Month[];
        /** crime, traffic, schools and parks by month, oldest first, now last (absent from old servers) */
        rates?: RatesMonth[];
        /** its power now, for the Energy tab (absent from old servers) */
        energy?: CityEnergy;
        /** its budget screen, for the Budget tab: at most BUDGET_YEARS_SENT years and the year so far (absent from old servers) */
        budget?: Budget;
        /** its lifeline still owed (absent from old servers) */
        debt?: number;
      };
      /** every city with land, biggest first (when asked with `list`) */
      cities?: { id: string; cityName: string; mayor: string; population: number }[];
    }
  | { t: 'disasters'; list: ActiveDisaster[] } // natural disasters on the go (on welcome, and whenever they change)
  /** the asteroid on its way, or just over, and those that went by on their way out (asteroid.ts): on hello, and when they change */
  | { t: 'asteroid'; asteroid: AsteroidInfo | null; leaving?: AsteroidInfo[]; now: number }
  | { t: 'flares'; list: FlareInfo[]; now: number } // solar flares that have flashed and still show (flares.ts): on hello, and when one flashes or is over
  /** the repair depots' crews' legs as they start (`all`: every one's, on starting to watch; depot.ts); `now` the server clock */
  | { t: 'crews'; legs: CrewLeg[]; now: number; all?: boolean }
  | { t: 'market'; market: MarketInfo }
  /** goods on their way, by train and ship (on welcome and when they change), for those watching the Earth */
  | { t: 'shipments'; list: Shipment[]; now: number }
  /** the passenger trains' lines (passenger.ts), on coming to the Earth's page and when they change */
  | { t: 'passengers'; lines: PassengerLine[]; now: number }
  | { t: 'fireHelis'; legs: HeliLeg[]; now: number; all?: boolean } // fire helicopters' legs as they start (`all`: every one's, on starting to watch); `now` the server clock
  /** every Moon base and the landers on their way (lunar.ts): on welcome and whenever they change; `now` the server clock */
  | { t: 'moonBases'; bases: MoonBaseInfo[]; flights: FlightInfo[]; splashdowns?: SplashInfo[]; pads?: PadWait[]; bursts?: BurstInfo[]; now: number } // `flights`: every flight, the landers too (missions.ts); `splashdowns`: capsules floating at sea (splash.ts); `pads`: the spaceports waiting for their next rocket; `bursts`: rockets just lost on their climb (burst.ts)
  /** my own Moon base (null: none yet), why I can't launch now (null: I can), and why I can't launch a rescue to another
   *  city's base, on asking and when it changes */
  | { t: 'myMoonBase'; base: MyMoonBase | null; cantLaunch: string | null; cantRescue: string | null; space: SpaceProgram | null; now: number }
  /** on Venus' map: every city's landers there, the last to land in each square (`older`: how many more came down there,
   *  by square: its number, row-major), what each city has done, and the volcano that smokes now; on starting to watch it, and when that changes */
  | { t: 'venus'; landers: VenusLanderInfo[]; older: [number, number][]; cities: VenusCityInfo[]; smoke: { x: number; y: number } | null; now: number }
  /** on Venus' map: landers that are new or changed, those that are only counted from now on, and the counts; what their city has done now */
  | { t: 'venusLanders'; landers: VenusLanderInfo[]; gone: number[]; older: [number, number][]; cities: VenusCityInfo[]; now: number }
  /** my own city's work on Venus (null: none yet, or the landers are switched off), on asking and when it changes */
  | { t: 'myVenus'; mine: MyVenus | null }
  /** the answer to a yard hello: the mayor (new or not), my yard, and whether the solutions I send count (false: my
   *  city has no yard) */
  | { t: 'yardHello'; player: { id: string; token: string; name: string; cityName: string }; yard: YardInfo; solve: boolean }
  /** my rover test yard: the levels I have solved (roveryard.ts) */
  | { t: 'roverYard'; yard: YardInfo }
  /** a yard level's leaderboard (no board: not solved by me) */
  | { t: 'roverBoard'; level: number; board?: YardBoard }
  /** by level solved, my best rank on its leaderboard (of its three scores) */
  | { t: 'roverRanks'; ranks: Record<number, number> }
  /** my stored programs (roversandbox.ts), on asking and when they change */
  | { t: 'roverPrograms'; programs: RoverProgram[] }
  /** my rover on Mars as the Earth sees it now (null: none) */
  | { t: 'marsRover'; mine: MyMarsRover | null; now: number; v?: number }
  /** what changed of my rover since the 'marsRover' or change of version `base` (marsdelta.ts) */
  | ({ t: 'marsRoverDelta'; now: number } & MyMarsDelta)
  /** every rover and wreck on Mars, as the Earth sees them now: for those watching its map; then its changes */
  | { t: 'marsRovers'; rovers: MarsRoverInfo[]; wrecks: MarsWreck[]; shields?: MarsShield[]; now: number; v?: number }
  | ({ t: 'marsRoversDelta'; now: number } & MarsMapDelta)
  /** every city's claimed base site on Mars: for those watching its map */
  | { t: 'marsSites'; sites: MarsSite[] }
  /** every city's Mars base (marsbase.ts): for those watching its map */
  | { t: 'marsBases'; bases: MarsBaseInfo[]; now: number; cleared: number[] }
  /** my Mars base as the Earth sees it (null: none) */
  | { t: 'marsBase'; base: MyMarsBase | null; now: number }
  /** my base's machine `id` that this page watches, as its panel shows it (null: gone) */
  | { t: 'marsMachine'; id: string; mine: MyMarsRover | null; now: number }
  /** every city with a rover on Mars or on its way, and what it did there (on asking: the Mars stats) */
  | { t: 'marsStats'; cities: MarsCityInfo[] }
  /** (known: the times my city has recorded that matter there: eruptions; minutes after a touchdown) */
  | { t: 'venusSpot'; x: number; y: number; passes: LanderSpan[]; eruptions: number[] }
  /** one of my landers: on asking, and every minute of its as it works */
  | { t: 'venusRecord'; record: VenusRecord }
  /** my inbox, oldest first, on welcome: `seen` what I have read up to (server clock ms, 0: nothing), `now` the server clock */
  | { t: 'inbox'; items: InboxItem[]; seen: number; now: number }
  /** my resume code; token: with a new one, the key this device goes on with */
  | { t: 'resumeCode'; code: string; token?: string }
  /** whose the code sent is (null: nobody's); farm: I have a farm to leave behind (a page on another world hasn't
   *  heard of it) */
  | { t: 'resumed'; player: { id: string; token: string; name: string; cityName: string } | null; farm?: true }
  /** another device made a new resume code: this one's key no longer opens the mayor (the socket closes) */
  | { t: 'signedOut' }
  | { t: 'inboxItem'; item: InboxItem } // a new item for my inbox (its toast comes too)
  | { t: 'inboxSeen'; seen: number } // I read my inbox up to `seen` (on another of my sockets, too)
  | { t: 'pong' };

// ---------- binary frames (server -> client) ----------
// Full chunk: u8 kind=3, u16 cx, u16 cy, u8 flags, then the CHUNK*CHUNK tile values (kind and flags), all
// little-endian: raw u32 (flags & 1 clear) or runs of (u8 count 1..255, u32 value) when that is smaller. Then, with
// flags & 2, the chunk's landscape and a tile all round it (ringWidth(CHUNK) squared terrain bytes, terrain.ts) as
// runs of (u8 count 1..255, u8 byte): what the client draws the tiles' looks from (looks.ts). Most of the world is
// untouched landscape, so a typical chunk is a few hundred bytes.
export const BIN_CHUNK = 3;
const CHUNK_TILES = CHUNK * CHUNK;

export interface ChunkFrame {
  cx: number;
  cy: number;
  tiles: Uint32Array;
  /** the landscape: the chunk and a tile all round it (ringWidth(CHUNK) square) */
  terrain?: Uint8Array;
}
const RING_BYTES = (CHUNK + 2) * (CHUNK + 2);

export function encodeChunk(cx: number, cy: number, tiles: Uint32Array, terrain?: Uint8Array): ArrayBuffer {
  let runs = 0;
  for (let i = 0; i < CHUNK_TILES;) {
    let j = i + 1;
    while (j < CHUNK_TILES && j - i < 255 && tiles[j] === tiles[i]) j++;
    runs++;
    i = j;
  }
  const rle = runs * 5 < CHUNK_TILES * 4;
  let terrainRuns = 0;
  if (terrain)
    for (let i = 0; i < RING_BYTES;) {
      let j = i + 1;
      while (j < RING_BYTES && j - i < 255 && terrain[j] === terrain[i]) j++;
      terrainRuns++;
      i = j;
    }
  const buf = new ArrayBuffer(6 + (rle ? runs * 5 : CHUNK_TILES * 4) + terrainRuns * 2);
  const dv = new DataView(buf);
  dv.setUint8(0, BIN_CHUNK);
  dv.setUint16(1, cx, true);
  dv.setUint16(3, cy, true);
  dv.setUint8(5, (rle ? 1 : 0) | (terrain ? 2 : 0));
  let o = 6;
  if (rle) {
    for (let i = 0; i < CHUNK_TILES;) {
      let j = i + 1;
      while (j < CHUNK_TILES && j - i < 255 && tiles[j] === tiles[i]) j++;
      dv.setUint8(o, j - i);
      dv.setUint32(o + 1, tiles[i], true);
      o += 5;
      i = j;
    }
  } else {
    for (let i = 0; i < CHUNK_TILES; i++, o += 4) dv.setUint32(o, tiles[i], true);
  }
  if (terrain)
    for (let i = 0; i < RING_BYTES;) {
      let j = i + 1;
      while (j < RING_BYTES && j - i < 255 && terrain[j] === terrain[i]) j++;
      dv.setUint8(o, j - i);
      dv.setUint8(o + 1, terrain[i]);
      o += 2;
      i = j;
    }
  return buf;
}

export function decodeChunk(buf: ArrayBuffer): ChunkFrame | null {
  if (buf.byteLength < 6) return null;
  const dv = new DataView(buf);
  if (dv.getUint8(0) !== BIN_CHUNK) return null;
  const cx = dv.getUint16(1, true),
    cy = dv.getUint16(3, true),
    rle = (dv.getUint8(5) & 1) !== 0,
    withTerrain = (dv.getUint8(5) & 2) !== 0;
  const tiles = new Uint32Array(CHUNK_TILES);
  let o = 6;
  if (rle) {
    for (let i = 0; i < CHUNK_TILES;) {
      if (o + 5 > buf.byteLength) return null;
      const n = dv.getUint8(o),
        v = dv.getUint32(o + 1, true);
      o += 5;
      if (!n || i + n > CHUNK_TILES) return null;
      tiles.fill(v, i, i + n);
      i += n;
    }
  } else {
    if (o + CHUNK_TILES * 4 > buf.byteLength) return null;
    for (let i = 0; i < CHUNK_TILES; i++, o += 4) tiles[i] = dv.getUint32(o, true);
  }
  if (!withTerrain) return o === buf.byteLength ? { cx, cy, tiles } : null;
  const terrain = new Uint8Array(RING_BYTES);
  for (let i = 0; i < RING_BYTES;) {
    if (o + 2 > buf.byteLength) return null;
    const n = dv.getUint8(o);
    o += 2;
    if (!n || i + n > RING_BYTES) return null;
    terrain.fill(dv.getUint8(o - 1), i, i + n);
    i += n;
  }
  return o === buf.byteLength ? { cx, cy, tiles, terrain } : null;
}

/** Deterministic player colour from id. */
export function colorForId(id: string): string {
  const palette = ['#ff5f5f', '#ffb347', '#ffe84d', '#7ddc5c', '#4dd0e1', '#5f8bff', '#b47aff', '#ff7ad9', '#ff9a76', '#9be564'];
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}
