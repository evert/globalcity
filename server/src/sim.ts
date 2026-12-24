// Simulation: one tick = one simulation step (a game month is STEPS_PER_MONTH of them), run for every active
// city (player with built tiles).
// Rules are a readable simplification of Micropolis (power scan, zone growth, RCI valves, taxes),
// plus cross-border power trading, fire (doFire/fireZone), rail-link demand,
// abandonment (idle cities' plots are released, buildings intact, for others to claim), traffic (makeTraffic),
// special buildings (stadium/airport demand, seaport industry taxes, police vs crime) and ambient animation flags
// (coal/industrial smoke, stadium games, airport radar, nuclear swirl; the client cycles ANIMBIT tiles).

import { settings } from './settings.ts';
import {
  plainRoadId,
  roadSetOf,
  type RoadSet,
  isBikeRoad,
  isLevelCrossing,
  type PowerSourceKind,
  activeVoyages,
  BIKE_SHARE,
  BIKE_TRIP_MAX,
  WALK_TRIP_MAX,
  BIKE_LAND_VALUE_RANGE,
  UPKEEP_BIKE_LANE,
  bikeWeather,
  CHUNK,
  DEMAND_SMOOTHING,
  COAL_POWER,
  NUCLEAR_POWER,
  POWER_PRICE_PER_UNIT,
  UPKEEP_ROAD,
  UPKEEP_RAIL,
  UPKEEP_STATION,
  UPKEEP_COAL,
  UPKEEP_NUCLEAR,
  STEPS_PER_MONTH,
  CITYHALL_JOBS,
  OBSERVATORY_JOBS,
  UNPOWERED_LIST,
  fmtPower,
  POLICESTATION,
  FIRE_SPREAD_P,
  WILDFIRE_SPREAD_P,
  WILDFIRE_BURNOUT_P,
  BURNTBASE,
  LASTBURNT,
  isBurntKind,
  isResearched,
  CUSTOM_BUILDINGS,
  facilityStrength,
  isParkLike,
  isCustomTile,
  inTen,
  PARK_BUILDINGS,
  PARK_REACH,
  UNIVERSITY_SCHOOL_RANGE,
  PARKS_FROM,
  SCHOOLS_FROM,
  FACILITY_DRAG,
  FACILITY_ENOUGH,
  facilityShortfall,
  FACILITY_GRACE_MONTHS,
  FACILITY_SHOW_WITHOUT,
  FACILITY_NAG_MONTHS,
  FACILITY_SCHOOL_CAP,
  FACILITY_PARK_CAP,
  RES_DECLINE_YEARS,
  resDeclineStrength,
  FACILITY_WARN_AHEAD,
  FIRE_BURNOUT_P,
  FIRE_BURNOUT_P_COVERED,
  FIRE_COVER_RANGE_MAX,
  fireHelicopters,
  fireSensors,
  fireStationRange,
  heliportRange,
  wildfireGear,
  FIRE_OUTBREAK_BASE_P,
  FIRE_OWNER_ONLINE_MS,
  DISASTER_JOIN_GRACE_MS,
  FIRE_PREVENTED_P,
  ABANDON_IDLE_DAYS,
  ABANDON_FREE_DAYS,
  SMALL_CITY_MAX_ITEMS,
  RAIL_LINK_BOOST,
  RAIL_LINK_MAX,
  TRAFFIC_MAX_STEPS,
  TRAFFIC_ADD,
  TRAFFIC_DECAY,
  TRAFFIC_LIGHT,
  TRAFFIC_HEAVY,
  TRAFFIC_RAIL_SHARE,
  TRAFFIC_RAIL_REACH,
  STADIUM_RES_BOOST,
  AIRPORT_COM_BOOST,
  POLICE_RANGE,
  LTRFBASE,
  HTRFBASE,
  LOMASK,
  ZONEBIT,
  CONDBIT,
  PWRBIT,
  ANIMBIT,
  BULLBIT,
  BURNBIT,
  BLBNCNBIT,
  BNCNBIT,
  DIRT,
  RUBBLE,
  FIRE,
  LASTFIRE,
  WOODS2,
  WOODS5,
  FOUNTAIN,
  PARKBASE,
  LASTPARK,
  FREEZ,
  RZB,
  HOUSE,
  RESBASE,
  COMCLR,
  CZB,
  COMBASE,
  INDCLR,
  IZB,
  INDBASE,
  POWERPLANT,
  FIRESTATION,
  HRAILROAD,
  VRAILROAD,
  COALBASE,
  STADIUM,
  FULLSTADIUM,
  STADIUMBASE,
  FULLSTADIUMBASE,
  PORT,
  AIRPORT,
  COAL_SMOKE,
  IND_SMOKE,
  STADIUM_GAME,
  NUKE_SWIRL,
  AIRPORT_RADAR,
  roadPiece,
  trafficTile,
  resBuildingCenter,
  comBuildingCenter,
  indBuildingCenter,
  resZonePop,
  comZonePop,
  indZonePop,
  displayPopulation,
  isRoad,
  isRail,
  isWire,
  isTree,
  isWater,
  isIndZone,
  isComZone,
  findRoute,
  railJoined,
  type RouteResult,
  type RouteZone,
  ROUTE_FAILS_TO_DECLINE,
  isHouse,
  isRubble,
  chunkKey,
  parseChunkKey,
  inWorld,
  clamp,
  HOSPITAL,
  CHURCH,
  HOSPITALBASE,
  CHURCHBASE,
  type ClaimInfo,
  type Demand,
  type GameTime,
  CITYHALL,
  UPKEEP_CITYHALL,
  MILESTONE_BUILDINGS,
  milestoneUnlocksFor,
  isSeasonal,
  inSeason,
  lotHash,
  CRIME_DRAG,
  CRIME_TAX_LOSS,
  crimeBite,
  crimeLevel,
  crimeLandValueLoss,
  WINDFARM,
  OFFSHORE,
  SCHOOL,
  WIND_PEAK,
  WIND_TURBINE_PEAK,
  UPKEEP_WIND_TURBINE,
  OFFSHORE_PEAK,
  SOLAR_PEAK,
  WIND_TYPICAL_SHARE,
  COAL_FIXED_SHARE,
  COAL_REF_LOAD,
  coalMt,
  OFFSHORE_TYPICAL_SHARE,
  TYPICAL_CLOUD,
  UPKEEP_SOLAR,
  windShare,
  solarShare,
  snowOnRoads,
  SNOW_TRAFFIC,
  subsolarPoint,
  sunElevation,
  UPKEEP_WIND,
  UPKEEP_OFFSHORE,
  UPKEEP_SCHOOL,
  SCHOOL_RANGE,
  milestoneForCentre,
  pollutionSource,
  pollutionAt,
  POLLUTION_HIGH,
  POLLUTION_SEVERE,
  POLLUTION_MAX_RADIUS,
  SMOG_FROM_PEAK,
  NUCLEAR,
  MILESTONE_ORDER,
  CHRISTMAS_TREE_RANGE,
  CUSTOMCENTRE,
  UPKEEP_UNIVERSITY,
  RESEARCH_COST,
  SCIENCE_MILESTONE,
  scienceAt,
  TECHS,
  type TechDef,
  UNIVERSITY_RANGE,
  OBSERVATORY_RANGE,
  UPKEEP_OBSERVATORY,
  UPKEEP_MUSEUM,
  UPKEEP_MISSION_CONTROL,
  UPKEEP_HELIBASE,
  UPKEEP_DEPOT,
  UPKEEP_TERMINAL,
  GOODS,
  TERMINAL_W,
  isTerminal,
  openWater,
  terminalBerth,
  terminalRailRow,
  terminalSide,
  stacksOf,
  type TerminalKind,
  depotOf,
  MUSEUM_RANGE,
  MUSEUM_COM_BOOST,
  UNIVERSITY_POLICE_FACTOR,
  UNIVERSITY_IND_BOOST,
  GRAND_CENTRAL_RANGE,
  GRAND_CENTRAL_RAIL_BOOST,
  UPKEEP_GRANDCENTRAL,
  addGood,
  TIDAL_PEAK,
  UPKEEP_TIDAL,
  FUSION_POWER,
  UPKEEP_FUSION,
  FUSION_BURN_KG_DAY,
  HELIUM3_MILESTONE,
  UPKEEP_SPACEPORT,
  SPACEPORT_IND_BOOST,
  SPACEPORT_COM_BOOST,
  SPACEPORT_NOISE_RANGE,
  SPACEPORT_DANGER_RANGE,
  tideShare,
  discoveryOf,
  DISCOVERIES,
  type DiscoveryDef,
  type DiscoveryUnlock,
  type WorldId,
  RADTILE,
  RADIATION_REACH,
  zoneSizeForCenter,
  copy,
  tileToLonLat,
  POWERBASE,
  RAILVPOWERH,
  HROADPOWER,
  VROADPOWER,
  type FlareInfo,
} from '@globalcity/shared';
import { type World, type ChunkIndex } from './world.ts';
import { GridTrips } from './gridtrip.ts';
import type { AirportInfo, PortInfo, ActiveDisaster, NewsAt, QueryInfo, ToastOpen, ZoneWhy } from '@globalcity/shared';
import type { Players, PlayerRecord } from './players.ts';
import type { Weather } from './weather.ts';
import {
  unlockedOf,
  refreshMilestoneStats,
  seasonMonth,
  earn,
  spend,
  repayLifeline,
  closeYear,
  budgetStats,
  taxParts,
  bookTaxParts,
  atCity,
} from './players.ts';
import { ShippingPlanner } from './shipping.ts';
import { zoneKind, isPlantCenter, countHouses, plopZone, findZoneCenter, isBuildingTile, isNuclearTile, clearFootprint } from './zones.ts';
import { applyBuild, waterNear, SEAPORT_WATER_RANGE } from './tools.ts';
import { chance, randInt, log } from './util.ts';
import { cityRates, type History } from './history.ts';
import { Drawbridges, closeSavedBridges } from './drawbridges.ts';
import { Disasters } from './disasters.ts';
import { FireHelis } from './firehelis.ts';
import { Depots, type DepotSite } from './depots.ts';
import { Elevation } from './elevation.ts';
import { config } from './config.ts';
import { ClimateSurvey } from './climate.ts';
import { addToInbox } from './inbox.ts';
import { builtEmissions } from '@globalcity/shared';

/** Tax multiplier: tuned so a town of ~20 full R, 8 C, 8 I zones earns ~$2600 per game year. */
/** Growth odds per tick: one house step / one density step, scaled by demand (0..1). */
const HOUSE_GROW_P = 0.6;
const DENSITY_GROW_P = 0.25;
const NO_SERVICE_SHRINK_P = 1 / 8;
const NEG_DEMAND_SHRINK_P = 1 / 32;
/** Each home lot is checked for smog (stats.smog) and decline once in this many game months, on a step of its own. */
const RES_CHECK_MONTHS = 3;
/** A home taller than its block allows (facilities.ts RES_DECLINE_YEARS) loses a floor at this chance each check. */
const RES_DECLINE_P = RES_CHECK_MONTHS / (12 * RES_DECLINE_YEARS);
const POWER_FILL_CAP = 200_000;
/** A count of 0 for every milestone building (so a destroyed one reads 0, not missing). */
const zeroBuilt = (): Record<string, number> =>
  Object.fromEntries(
    [...MILESTONE_ORDER, 'grandcentral', 'observatory', 'tidal', 'spaceport', 'moonrockmuseum', 'missioncontrol', 'asteroidstone'].map((b) => [b, 0]),
  );
/** Zones powered by one plant, by its centre tile id. */
/** test servers: every mayor counts as online (seen every step), so no city freezes and disasters strike anywhere */
const ALL_ONLINE = process.env.ALL_ONLINE === '1';
/** STEPS_PER_MONTH can be overridden too (tests use 1: a month per step, as before the slower calendar). */
const STEPS = Number(process.env.STEPS_PER_MONTH) || STEPS_PER_MONTH;
/** Rail networks are recomputed at most this often (in ticks) when only zones next to track changed. */
const RAIL_RECOMPUTE_TICKS = 5;
/** Random outbreak probability per city per tick never exceeds this, however big the city. */
const FIRE_OUTBREAK_MAX_P = 0.05;
/** Rail network BFS: total rail tiles visited per rebuild. */
const RAIL_FILL_CAP = 500_000;
/** A rail-linked city counts at least this fraction of RAIL_LINK_BOOST even while it has no population yet. */
const RAIL_LINK_MIN_SCALE = 0.1;
/** Displayed population at which a rail-linked city gives the full RAIL_LINK_BOOST. */
const RAIL_LINK_FULL_POP = 2000;
/** Stadium cadence (Micropolis doSpecialZone): an empty powered stadium starts a game with p = 1/32 per tick, a full one empties with p = 1/8. */
const STADIUM_GAME_P = 1 / 32;
const STADIUM_EMPTY_P = 1 / 8;
/**
 * Road pieces that get traffic variants: the 11 plain shapes plus the two road/wire crossings (pieces 2..14).
 * Bridges (0, 1) never carry traffic (Micropolis doRoad handles them as drawbridges) and piece 15 (BRWH) is not a road.
 */
const TRAFFIC_PIECE_MIN = 2,
  TRAFFIC_PIECE_MAX = 14;
/** Density -> traffic level 0/1/2. */
const trafficLevelFor = (d: number): 0 | 1 | 2 => (d >= TRAFFIC_HEAVY ? 2 : d >= TRAFFIC_LIGHT ? 1 : 0);
/** Current traffic level of a road tile id. */
const tileTrafficLevel = (id: number): 0 | 1 | 2 => {
  const r = plainRoadId(id); // bike-lane roads mirror the plain ones
  return r < LTRFBASE ? 0 : r < HTRFBASE ? 1 : 2;
};
/** What everyone else is told when p's city reaches a milestone (`what`: "reached 15,000 people"). */
export const milestoneNews = (p: PlayerRecord, what: string): SimToast => ({
  playerId: '*',
  except: p.id,
  kind: 'info',
  msg: copy.cityEvents.milestoneNews.msg.sCity(p.cityName, p.name, what),
  ...atCity(p),
});

/** Chebyshev distance between tile index i and (x,y). */
const chebyshev = (i: number, x: number, y: number, w: number): number => {
  const sx = i % w,
    sy = (i - sx) / w;
  return Math.max(Math.abs(sx - x), Math.abs(sy - y));
};

/** `playerId` '*': for everyone playing, except `except`. News for one mayor is also kept in their inbox (inbox.ts),
 *  unless `passing` (a status of the moment: power trade starting, a fire going out). */
export interface SimToast {
  playerId: string;
  msg: string;
  kind: 'info' | 'error' | 'success';
  /** where it happened: a click on it goes there (after `open`'s craft, while that flies) */
  at?: NewsAt;
  except?: string;
  big?: boolean;
  passing?: boolean;
  /** only for mayors whose city has this milestone (its id): what it's about is a secret from the others */
  needs?: string;
  /** news from space (launches, landings, the bases): only for mayors with the observatory or in space (net.ts hearsSpace) */
  space?: boolean;
  /** only for mayors who have reached the Moon (true) or haven't (false): moonbases.ts moonUnlocked */
  moon?: boolean;
  /** what a click on it opens first: the Mars rover's survey report, a craft to follow */
  open?: ToastOpen;
}

export interface TickResult {
  time: GameTime;
  /** the disasters on the go, when that list changed this tick */
  disasters: ActiveDisaster[] | null;
  /** claims whose pop or idleDays changed this tick */
  claimsChanged: ClaimInfo[];
  /** per-player notifications produced by this tick (fire, power trade) */
  toasts: SimToast[];
  /** chunks released this tick because their owner abandoned the city */
  unclaimed: { cx: number; cy: number }[];
  /** technologies the world's research reached this tick (science.ts) */
  breakthroughs: TechDef[];
}

export interface SimOptions {
  /** random fire outbreaks and disasters (default true; tests turn them off) */
  randomFires?: boolean;
  /** the world's hazard map (hazards.bin, a byte per chunk): which disasters can strike where */
  hazards?: Uint8Array;
  /** tile elevations (floods only rise over low land) */
  elevation?: Elevation;
  /** the shipping water grid of an earlier sim on this world (devReset: it is the same, and slow to build) */
  shippingWater?: Uint8Array;
  /** the real weather (weather.ts): wind and solar output, snowy roads, floods after heavy rain */
  weather?: Weather;
  /** where every city's month goes, for the graphs (history.db) */
  history?: History;
  /** where the repair depots keep what is to be rebuilt (depots.ts), if anywhere */
  depotsFile?: string;
}

interface PowerScan {
  /** tile index -> connected to some plant's grid (has(i) is a stamp lookup, no per-tick allocation) */
  grid: { has(i: number): boolean };
  /** zone centres browned out this tick */
  brownout: Set<number>;
}

/** One city's share of a connected power grid. */
interface GridCity {
  p: PlayerRecord;
  supply: number;
  /** of supply: what the clean plants (wind, sun, nuclear) make, and the coal plants could */
  clean: number;
  coalCap: number;
  /** one of its fusion plants makes power here */
  fusion?: boolean;
  zones: number[];
  bought: number;
  /** power sold to the grid's other cities */
  sold: number;
}

interface TradeBook {
  /** $ net per player this tick (positive = income), fractional */
  net: Map<string, number>;
  /** $ committed by importers this tick across grids, for the "must be able to pay" cap */
  spent: Map<string, number>;
  buyFrom: Map<string, Set<string>>;
  sellTo: Map<string, Set<string>>;
}

/** Count a power plant of `kind` making `mw` now in the city's counters; returns `mw`. */
function addSource(c: CityCounters, kind: PowerSourceKind, mw: number, peak: number, upkeep: number): number {
  const e = (c.sources[kind] ??= { count: 0, mw: 0, max: 0, upkeep: 0 });
  e.count++;
  e.mw += mw;
  e.max += peak;
  e.upkeep += upkeep;
  return mw;
}

interface CityCounters {
  /** buildings (zones included) that need power and have had none for config.unpoweredWarnSteps, and where (the first
   *  UNPOWERED_LIST of them) */
  unpowered: number;
  unpoweredAt: { x: number; y: number }[];
  /** jobs in the powered city hall and observatory (CITYHALL_JOBS), in shop and factory worker units */
  civicJobs: number;
  R: number;
  C: number;
  I: number;
  zones: number;
  rci: number;
  plants: number;
  supply: number;
  demand: number;
  stations: number;
  resZones: number;
  civic: number;
  /** yearly upkeep of what stands, by budget line */
  upkeep: { roads: number; rail: number; power: number; services: number; heliports: number; depots: number; research: number };
  /** power plants by kind: how many, and the power they make now */
  sources: Partial<Record<PowerSourceKind, { count: number; mw: number; max: number; upkeep: number }>>;
  police: number;
  stadium: number;
  seaport: number;
  airport: number;
  spaceport: number;
  museum: number;
  /** powered Mars mission controls (the Mars base milestone's reward): industry pays more tax */
  mission: number;
  roads: number;
  /** milestone buildings standing (powered or not), and powered city halls */
  /** milestone buildings standing by id (powered or not), and powered city halls */
  built: Record<string, number>;
  hall: number;
  /** coal plants, industrial zones, and residents (zone units) near rail: the city's CO2 (stats.co2) */
  coal: number;
  indZones: number;
  railR: number;
  university: number;
}

/**
 * Deterministic per-lot randomness in [0,1): the same zone always gets the same answer, so its
 * character (land-value jitter, how tall it may grow, industrial style) is stable across ticks and
 * restarts, while neighbouring lots differ. Without this every zone converges on the same sprite.
 */
/** Tallest building this lot will grow (SimCity cities are a mix of low-rise and towers). */
function maxDensity(kind: 'res' | 'com' | 'ind', x: number, y: number): number {
  const h = lotHash(x, y, 2);
  if (kind === 'res') return h < 0.15 ? 1 : h < 0.45 ? 2 : 3;
  if (kind === 'com') return h < 0.15 ? 1 : h < 0.4 ? 2 : h < 0.7 ? 3 : 4;
  return h < 0.2 ? 1 : h < 0.5 ? 2 : 3;
}
/** Roughly one hospital or church per this many residential zones. */
const CIVIC_PER_RES_ZONES = 6;
const CIVIC_P = 0.05;

/** How a zone's people make their trips: on foot, by bike or by car (Sim.findTripMode). */
type TripMode = 'walk' | 'bike' | 'car';

const roadLike = (v: number): boolean => {
  const id = v & LOMASK;
  return isRoad(v) || id === HRAILROAD || id === VRAILROAD;
};
/** Transport access for zone growth, as in Micropolis' RoadTest: any road or rail tile (power lines don't count). */
const transportLike = (v: number): boolean => isRoad(v) || isRail(v);
/** A powered fire station (or fire heliport, which covers as one): its centre (tile index), and how far it reaches (tiles). */
interface FireStation {
  i: number;
  range: number;
}
const isFireTile = (v: number): boolean => {
  const id = v & LOMASK;
  return id >= FIRE && id <= LASTFIRE;
};
const isParkTile = (v: number): boolean => {
  const id = v & LOMASK;
  return (id >= WOODS2 && id <= WOODS5) || id === FOUNTAIN || (id >= PARKBASE && id <= LASTPARK);
};
const rubbleTile = (): number => (RUBBLE + randInt(3)) | BULLBIT;
/** Tiles a rail network "serves": any multi-tile zone/building tile or a house. */
const zoneLike = (v: number): boolean => isBuildingTile(v) || isHouse(v);
const fireTile = (): number => (FIRE + randInt(LASTFIRE - FIRE)) | ANIMBIT; // no BULLBIT/BURNBIT/CONDBIT: fire can't be dozed and breaks wires

export class Sim {
  /** the city's satellites (launches.ts, set by game.ts): a communications satellite's tax bonus, a weather
   *  satellite's storm warnings */
  space: { taxBonus(id: string): number; warned(id: string): boolean } | null = null;
  tickCount = 0;
  private readonly randomFires: boolean;
  private readonly queue = new Int32Array(POWER_FILL_CAP + 4);
  private readonly lastPop = new Map<string, number>();
  /** $ net from power trading this tick per city, booked by cityStep's monthly settlement */
  private readonly tradeNet = new Map<string, number>();
  /** last announced trade partner sets (sorted ids joined), so toasts only fire on change */
  private readonly tradePartners = new Map<string, { buy: string; sell: string }>();
  /** helium 3 (he3Step): each city's fusion plants' share of their burn this tick (0: no power) */
  private readonly fusionFuel = new Map<string, number>();
  private lastHe3At = 0;
  /** cities told their fusion plants ran out (told again only after they had some) */
  private readonly he3Out = new Set<string>();
  /** chunks that contain at least one fire tile (kept small; fire processing only scans these) */
  readonly fireChunks = new Set<ChunkIndex>();
  /** fire tile indices that burn down to dirt (trees, parks) instead of rubble */
  private readonly fireToDirt = new Set<number>();
  /** burning tiles that were woods: they burn out to burnt woods (BURNTBASE), which grows back */
  private readonly fireToBurnt = new Set<number>();
  /** tiles ignited since the last fire step: they burn for at least one full tick before spreading/burning out */
  private readonly freshFires = new Set<number>();
  /** cities a wildfire broke out in: until when (ms) its fires surge (WILDFIRE_SURGE_MS) */
  private readonly wildfireUntil = new Map<string, number>();
  /** players whose stats.fires was > 0 last tick */
  private readonly burning = new Set<string>();
  /** powered fire station centres (tile indices) collected during this tick's city steps */
  private stations: FireStation[] = [];
  /** the powered fire helicopter bases (centre tiles), found with them */
  private heliBases: number[] = [];
  /** the repair depots found this step (depots.ts) */
  private depotSites: DepotSite[] = [];
  /** the repair depots' crews (depots.ts) */
  readonly depots: Depots;
  /** the fire helicopters (the last Venus lander's) */
  readonly helis: FireHelis;
  /** powered airports found during the current tick, swapped into `airports` at the end of it */
  private airportsNext: AirportInfo[] = [];
  /** powered airports as of the last tick (published to clients for inter-city flights) */
  airports: AirportInfo[] = [];
  /** powered seaports with water nearby, collected during the tick */
  private seaportsNext: PortInfo[] = [];
  /** sea routes between seaports (ships sail them, see shared/ships.ts) */
  readonly shipping: ShippingPlanner;
  readonly drawbridges = new Drawbridges();
  readonly disasters: Disasters;
  /** metres above sea level per tile (the world generator's elevation.bin) */
  readonly elevation: Elevation;
  /** the real weather, when the server has it (wind and solar output, snowy roads, floods after heavy rain) */
  readonly weather: Weather | null;
  private disastersVersion = 0;
  /** powered police station centres: last tick's list (read by landValue) and the one being collected */
  private police: number[] = [];
  private nextPolice: number[] = [];
  /** each police station's reach (doubled in a city with a powered university), parallel to `police` */
  private policeRange: number[] = [];
  private nextPoliceRange: number[] = [];
  /** cities with a powered university: last tick's set (read when collecting police stations) and the one being collected */
  private uniCities = new Set<string>();
  private nextUniCities = new Set<string>();
  /** powered school centres (last tick / this tick), for land value */
  private schools: number[] = [];
  private nextSchools: number[] = [];
  private universities: number[] = [];
  private nextUniversities: number[] = [];
  /** powered observatories (the science milestone's landmark): land value around them */
  private observatories: number[] = [];
  private nextObservatories: number[] = [];
  /** powered Moon rock museums (the Moon base milestone's reward): land value around them */
  private museums: number[] = [];
  private nextMuseums: number[] = [];
  /** spaceports (their middles), powered or not: launch noise around them */
  private spaceports: number[] = [];
  private nextSpaceports: number[] = [];
  /** powered Christmas tree centres (last tick / this tick), for land value */
  private xmasTrees: number[] = [];
  private nextXmasTrees: number[] = [];
  /** powered Grand Central centres (tile index) and the cities that have one, from the last tick */
  private grandCentrals: number[] = [];
  private nextGrandCentrals: number[] = [];
  private gcCities = new Set<string>();
  private nextGcCities = new Set<string>();
  /** crime level of the city whose step is running (last tick's stats.crime) */
  private curCrime = 0;
  /** peak population of the city whose step is running: a small city feels no smog (SMOG_FROM_PEAK) */
  private curPeak = 0;
  // Traffic (simplified makeTraffic): per-chunk density maps for claimed chunks only, created lazily.
  private readonly density = new Map<ChunkIndex, Uint8Array>();
  /** claimed chunks whose road tiles were normalised to their density since boot (persisted traffic variants reset) */
  private readonly trafficSeen = new Set<ChunkIndex>();
  /** road tiles per city counted in this tick's city step (denominator of stats.traffic) */
  private readonly roadCount = new Map<string, number>();
  /** per city: hospitals+churches and residential zones seen last tick (drives civic building placement) */
  private civic = new Map<string, { civic: number; resZones: number }>();
  private toasts: SimToast[] = [];
  /** last broadcast idleDays per player, so 'claims' refreshes when it changes */
  private readonly lastIdle = new Map<string, number>();
  /** ...and of how high the containers stand at its terminal (none: 0) */
  private readonly lastStacks = new Map<string, number>();
  // Rail networks (rebuilt only when a rail/zone tile or the claims change).
  private readonly railQueue = new Int32Array(RAIL_FILL_CAP + 4);
  /** rail tile index -> network id */
  private railComp = new Map<number, number>();
  /** goes up as the track's connected pieces are worked out anew */
  trackVersion = 0;
  /** network id -> ids of cities with a zone tile 4-adjacent to the network */
  private compCities: Set<string>[] = [];
  /** city id -> networks it is on */
  private cityComps = new Map<string, Set<number>>();
  private railVersion = -1;
  private railComputedAt = -Infinity;

  private readonly history: History | null;

  constructor(
    private readonly world: World,
    private readonly players: Players,
    opts: SimOptions = {},
  ) {
    this.gridStamp = new Uint8Array(world.W * world.H);
    this.players.seedHistories();
    // the climate's starting numbers: trees counted once (then kept up to date) and one full survey, at boot
    const t0 = performance.now();
    const trees = world.treeCount(),
      t1 = performance.now();
    const e = this.climateSurvey.sweep(world, players.claims.keys(), this.railServedAt, this.coalWeight),
      t2 = performance.now();
    this.players.measureClimate(builtEmissions(e.coal, e.industry, e.residents, e.railResidents), trees);
    log(
      `Climate: ${trees.toLocaleString('en-US')} tree tiles counted in ${Math.round(t1 - t0)} ms; ${players.claims.size} plots surveyed in ${Math.round(t2 - t1)} ms (each step surveys 1/${STEPS * 12} of that)`,
    );
    this.randomFires = opts.randomFires ?? true;
    this.helis = new FireHelis({
      W: world.W,
      burning: (x, y) => inWorld(x, y, world.W, world.H) && isFireTile(world.tiles[y * world.W + x]),
      putOut: (x, y) => this.burnOut(x, y),
    });
    this.depots = new Depots(
      {
        world,
        ownerAt: (x, y) => this.players.ownerOf(Math.floor(x / CHUNK), Math.floor(y / CHUNK))?.id,
        city: (id) => {
          const p = this.players.players.get(id);
          if (!p) return null;
          const frozen = this.frozen.has(id);
          return { working: !frozen && !p.monument && p.chunks.length > 0, frozen, funds: p.funds, zones: depotOf(p.marsDone, !!p.marsDepot).zones };
        },
        bounds: (id) => {
          const plots = (this.players.players.get(id)?.chunks ?? []).map(parseChunkKey);
          if (!plots.length) return null;
          const xs = plots.map((c) => c.cx),
            ys = plots.map((c) => c.cy);
          return { x0: Math.min(...xs) * CHUNK, y0: Math.min(...ys) * CHUNK, x1: (Math.max(...xs) + 1) * CHUNK - 1, y1: (Math.max(...ys) + 1) * CHUNK - 1 };
        },
        build: (id, lay, x, y) => {
          const p = this.players.players.get(id);
          return !!p && applyBuild({ world: this.world, players: this.players }, p, lay, x, y, { ignoreMilestones: true }).ok;
        },
      },
      opts.depotsFile ?? null,
    );
    this.elevation = opts.elevation ?? new Elevation(null);
    this.weather = opts.weather ?? null;
    this.history = opts.history ?? null;
    this.disasters = new Disasters(world, players, opts.hazards ?? new Uint8Array(this.world.CX * this.world.CY), this.elevation, {
      ignite: (x, y) => this.ignite(x, y),
      wrecked: (x, y) => this.depots.wrecked(x, y),
      wildfire: (id, until) => this.wildfireUntil.set(id, until),
      isFrozen: (id) => this.frozen.has(id),
      poweredUniversity: (id) => this.uniCities.has(id),
      weatherAt: (x, y) => this.weather?.at(x, y, this.world.W, this.world.H) ?? null,
      warned: (id) => this.space?.warned(id) ?? false,
      ...(this.history ? { log: this.history } : {}),
    });
    this.seedFireChunks();
    // Saved chunks may hold traffic tiles from before the restart; density starts at 0, so redraw them plain.
    for (const ci of world.loaded) {
      this.applyTrafficLevels(ci, null);
      this.trafficSeen.add(ci);
    }
    // Milestones must not depend on a city being simulated (frozen cities skip ticks): derive peak
    // population, standing milestone buildings and grandfathering for every city straight from the save.
    for (const p of players.players.values())
      if (p.chunks.length > 0) {
        this.initMilestones(p);
        // what its discoveries unlock that it could build when the server stopped is no news (from before the
        // spaceport's news when its population came after the Moon, Dec 18 2026; or a restart before its city's step)
        this.takeDiscoveryUnlocks(p);
      }
    this.shipping = new ShippingPlanner(world, opts.shippingWater);
    // Seed ports and airports from the save (frozen cities are not scanned until their mayor returns).
    const seed: PortInfo[] = [];
    for (const p of players.players.values())
      for (const key of p.chunks) {
        const { cx, cy } = parseChunkKey(key);
        for (let dy = 0; dy < CHUNK; dy++)
          for (let dx = 0; dx < CHUNK; dx++) {
            const x = cx * CHUNK + dx,
              y = cy * CHUNK + dy,
              v = world.tiles[y * this.world.W + x];
            if (v & ZONEBIT && (v & LOMASK) === PORT && v & PWRBIT && waterNear(world, x - 1, y - 1, 4, SEAPORT_WATER_RANGE))
              seed.push({ x, y, ownerId: p.id });
            if ((v & LOMASK) === CUSTOMCENTRE && v & PWRBIT) {
              const kind = world.buildings.at(x, y)?.kind,
                quay = isTerminal(kind) ? this.quayOf(p.id, kind, x - 1, y - 1) : null;
              if (quay) seed.push(quay);
            }
            if (v & ZONEBIT && (v & LOMASK) === AIRPORT && v & PWRBIT) this.airports.push({ x, y, ownerId: p.id });
          }
      }
    this.shipping.setPorts(seed.sort((a, b) => a.y - b.y || a.x - b.x));
    this.shipping.step(Infinity); // the whole route map at boot (a few ms per port, a second or two in all): no re-dealt ships after a restart
    // bridges a save left open close (the ships that opened them are elsewhere now)
    const closed = closeSavedBridges(world, [...players.claims.keys()].map(parseChunkKey));
    if (closed) log(`drawbridges: ${closed} left open in the save closed`);
    this.airports.sort((a, b) => a.y - b.y || a.x - b.x);
  }

  get time(): GameTime {
    return this.players.time;
  }

  /** The quay of the container terminal at (x0, y0), as a port of city `ownerId`; null with no open water by it (inland,
   *  or the sea frozen). */
  private quayOf(ownerId: string, kind: TerminalKind, x0: number, y0: number): PortInfo | null {
    const side = terminalSide(kind),
      at = side && terminalBerth(side, x0, y0, openWater(this.world));
    return at && { x: at.x, y: at.y, ownerId, terminal: { side, close: at.close, x: x0 + (TERMINAL_W >> 1), y: y0 + terminalRailRow(kind) } };
  }

  /** Count standing milestone buildings in p's plots, grandfather any that predate unlocking, refresh stats. */
  initMilestones(p: PlayerRecord): void {
    const tiles = this.world.tiles;
    const built = zeroBuilt();
    for (const key of p.chunks) {
      const { cx, cy } = parseChunkKey(key);
      for (let dy = 0; dy < CHUNK; dy++) {
        const row = (cy * CHUNK + dy) * this.world.W + cx * CHUNK;
        for (let dx = 0; dx < CHUNK; dx++) {
          const v = tiles[row + dx];
          if (!(v & ZONEBIT)) continue;
          const id = v & LOMASK;
          const mb = id === CUSTOMCENTRE ? this.world.buildings.at(cx * CHUNK + dx, cy * CHUNK + dy)?.kind : milestoneForCentre(id);
          if (mb && mb in built) built[mb]++;
          if (mb && isTerminal(mb)) built.terminal = (built.terminal ?? 0) + 1; // (what the city may hold: cityHolds)
        }
      }
    }
    p.peakPop = Math.max(p.peakPop ?? 0, p.stats.population ?? 0);
    p.stats.built = built;
    for (const [b, n] of Object.entries(p.stats.built)) if (n > 0 && !unlockedOf(p).includes(b)) (p.grandfathered ??= []).push(b);
    refreshMilestoneStats(p);
  }

  /**
   * Power grid membership as a reusable stamp per world tile: tile i is on a grid this tick when
   * gridStamp[i] === gridEpoch. Replaces a Set of hundreds of thousands of indices that was rebuilt
   * every tick (slow, and a steady source of garbage-collection pauses).
   */
  private readonly gridStamp: Uint8Array; // (a byte per tile of this world, set in the constructor)
  /** when each mayor playing now came online (ms; a server start counts as coming online): disasters wait a while */
  private readonly onlineSince = new Map<string, number>();
  /** cities with radiation (a meltdown's fallout) on their land at their last step: their zones check for it nearby */
  private readonly radiated = new Set<string>();
  /** wall-clock time of the last fadeFallout pass; 0 until the first, which also lists the fallout an older save didn't */
  private lastFade = 0;
  /** ids of cities frozen this tick (mayor away >= CITY_FREEZE_MS) */
  readonly frozen = new Set<string>();
  /** power grids tripped by a solar storm (gridtrip.ts), and the storms: the flares shown and whose solar watch probe
   *  is in place (game.ts; none: no storms) */
  readonly gridTrips = new GridTrips();
  storms: { flares: () => readonly FlareInfo[]; watching: (id: string) => boolean } | null = null;
  /** the cities whose grid is out this tick */
  private gridOut = new Set<string>();
  /** the city being stepped has its grid out: its zones are held as they are (decide) */
  private zonesHeld = false;
  /** per city, this check round's (RES_CHECK_MONTHS) home lots so far: residents, and those of them in smog (stats.smog) */
  private smogTally = new Map<string, { res: number; smog: number }>();
  /** wall-clock time of the last regrowth pass (rubble turning back into landscape) */
  private lastRegrow = Date.now();
  isFrozen(id: string): boolean {
    return this.frozen.has(id);
  }
  private gridEpoch = 0;

  /** PROFILE_TICK=1: per-phase tick timings, logged as averages/max every 30 ticks. */
  private readonly profile = process.env.PROFILE_TICK === '1';
  private prof = new Map<string, { sum: number; max: number }>();
  private profMark = 0;
  private lap(name: string): void {
    if (!this.profile) return;
    const now = performance.now(),
      dt = now - this.profMark;
    this.profMark = now;
    const e = this.prof.get(name) ?? { sum: 0, max: 0 };
    e.sum += dt;
    e.max = Math.max(e.max, dt);
    this.prof.set(name, e);
  }
  private profReport(): void {
    if (!this.profile || this.tickCount % 30 !== 0) return;
    const parts = [...this.prof].map(([k, e]) => `${k} ${(e.sum / 30).toFixed(1)}/${e.max.toFixed(0)}`);
    log(`tick profile (avg/max ms over 30 ticks): ${parts.join(' | ')}`);
    this.prof.clear();
  }

  /** science made this tick, and by how many universities */
  private scienceTick = 0;
  private scienceUnis = 0;
  private lastScienceAt = 0;
  /** the pool when breakthroughs were last looked for (-1: not yet) */
  private sciencePoolSeen = -1;
  /** the world's research rate, science per real hour (smoothed over several minutes), and the universities making it */
  sciencePerHour = 0;
  scienceUniversities = 0;

  /** Tell everyone else playing that p's city reached a milestone (`what`: "reached 15,000 people"; what it unlocks is
   *  only for its mayor). */
  private announceMilestone(p: PlayerRecord, what: string): void {
    this.toasts.push(milestoneNews(p, what));
  }

  /**
   * p went to another world from the Earth's sky (discover.ts): the discovery milestone, the first time. Returns the
   * discovery when it's new (between ticks: the caller tells its mayor, on the page they're on, and everyone else).
   */
  discover(p: PlayerRecord, world: WorldId): DiscoveryDef | null {
    const d = discoveryOf(world);
    if (!d || p.monument || p.discovered?.includes(d.id)) return null;
    (p.discovered ??= []).push(d.id);
    refreshMilestoneStats(p);
    this.players.dirty = true;
    return d;
  }

  /**
   * The buildings p's discoveries unlock (discover.ts) that it can build now (its peak population, the world's research)
   * and hasn't been told of: marked told (p.announced, one entry per building, so bounded), returned. The discovery's
   * own news names those it unlocks at once (net.ts); the rest come in its city's step, when the last of them is met.
   */
  takeDiscoveryUnlocks(p: PlayerRecord): DiscoveryUnlock[] {
    const out: DiscoveryUnlock[] = [];
    for (const d of DISCOVERIES) {
      if (!p.discovered?.includes(d.id)) continue;
      for (const u of d.unlocks) {
        const id = `discovery:${u.tool}`;
        if (p.announced?.includes(id)) continue;
        if (u.pop !== undefined && (p.peakPop ?? 0) < u.pop) continue;
        if (!isResearched(u.tool, this.players.science)) continue;
        (p.announced ??= []).push(id);
        this.players.dirty = true;
        out.push(u);
      }
    }
    return out;
  }

  /** One university's science this tick: into the world's pool, credited to its mayor and city (the science milestone,
   *  announced when reached). */
  creditScience(p: PlayerRecord, s: number): void {
    this.players.science += s;
    p.science = (p.science ?? 0) + s;
    const before = p.citySci ?? 0;
    p.citySci = before + s;
    p.stats.science = Math.floor(p.citySci);
    this.scienceTick += s;
    this.scienceUnis++;
    if (before < SCIENCE_MILESTONE.need && p.citySci >= SCIENCE_MILESTONE.need) {
      refreshMilestoneStats(p);
      this.players.dirty = true;
      if (!p.monument)
        this.toasts.push({
          playerId: p.id,
          kind: 'success',
          msg: copy.cityEvents.creditScience.yourUniversitiesHavePutScience(SCIENCE_MILESTONE.need),
          ...atCity(p),
        });
      if (!p.monument) this.announceMilestone(p, copy.cityEvents.creditScience.putScienceIntoWorldsResearch(SCIENCE_MILESTONE.need));
    }
  }

  tick(): TickResult {
    this.tickCount++;
    this.pruneRoutes();
    this.pruneUnpowered();
    if (this.sciencePoolSeen < 0) this.sciencePoolSeen = this.players.science; // a loaded save's techs are no news
    this.scienceTick = 0;
    this.scienceUnis = 0;
    this.profMark = performance.now();
    if (ALL_ONLINE) {
      const now = Date.now();
      for (const p of this.players.players.values()) if (!p.monument && p.chunks.length > 0) p.lastSeen = now;
    }
    const t = this.players.time;
    t.step = (t.step ?? 0) + 1;
    let newMonth = false;
    if (t.step >= STEPS) {
      t.step = 0;
      t.month++;
      newMonth = true;
    }
    if (t.month >= 12) {
      t.month = 0;
      t.year++;
    }
    const newYear = newMonth && t.month === 0;
    // the climate survey takes a slice of the plots every step; each year uses its last full sweep
    this.climateSurvey.step(this.world, () => this.players.claims.keys(), STEPS * 12, this.railServedAt, this.coalWeight);
    if (newYear) {
      this.players.recordPopulation();
      const e = this.climateSurvey.last!;
      this.players.recordClimate(builtEmissions(e.coal, e.industry, e.residents, e.railResidents), this.world.treeCount());
    }
    this.players.progress = true; // time, funds and stats moved on: saved at a bounded pace (persist.ts)
    this.toasts = [];
    this.stations = [];
    this.heliBases = [];
    this.depotSites = [];
    this.police = this.nextPolice;
    this.policeRange = this.nextPoliceRange;
    this.uniCities = this.nextUniCities;
    this.schools = this.nextSchools;
    this.nextSchools = [];
    this.universities = this.nextUniversities;
    this.nextUniversities = [];
    this.observatories = this.nextObservatories;
    this.nextObservatories = [];
    this.museums = this.nextMuseums;
    this.nextMuseums = [];
    this.spaceports = this.nextSpaceports;
    this.nextSpaceports = [];
    this.xmasTrees = this.nextXmasTrees;
    this.nextXmasTrees = [];
    this.grandCentrals = this.nextGrandCentrals;
    this.nextGrandCentrals = [];
    this.gcCities = this.nextGcCities;
    this.nextGcCities = new Set();
    this.nextPolice = [];
    this.nextPoliceRange = [];
    this.nextUniCities = new Set();

    // 0. Abandonment: idle owners' plots are released (buildings and all) for others to claim.
    const now = Date.now();
    const unclaimed: { cx: number; cy: number }[] = [];
    const abandoned = new Set<string>();
    const idleChanged = new Set<string>();
    for (const p of this.players.players.values()) {
      if (p.chunks.length === 0) {
        this.lastIdle.delete(p.id);
        continue;
      }
      if (p.monument) continue; // monuments are never released
      const idle = this.players.idleDays(p, now);
      const small = now - p.lastSeen >= config.smallCityReleaseMs && this.builtItems(p, SMALL_CITY_MAX_ITEMS) < SMALL_CITY_MAX_ITEMS;
      if (settings.releaseIdleCities && (idle >= ABANDON_FREE_DAYS || small)) {
        const released = this.players.release(p);
        unclaimed.push(...released);
        this.clearReleased(released);
        this.lastIdle.delete(p.id);
        this.lastPop.delete(p.id);
        p.notice = small ? copy.cityEvents.tick.yourPlotWasReleasedBecause(SMALL_CITY_MAX_ITEMS) : copy.cityEvents.tick.yourCityWasReleasedAfter(idle);
        addToInbox(p, { msg: p.notice, kind: 'info' }); // (and kept, after it is shown)
        log(
          small
            ? `${p.name}'s city ${p.cityName || '(unnamed)'} had under ${SMALL_CITY_MAX_ITEMS} things built and its mayor was away ${Math.round((now - p.lastSeen) / 60_000)} min: released ${released.length} chunk(s)`
            : `${p.name}'s city ${p.cityName || '(unnamed)'} abandoned for ${idle} days: released ${released.length} chunk(s)`,
        );
        continue;
      }
      if (idle >= ABANDON_IDLE_DAYS) abandoned.add(p.id);
      if (this.lastIdle.get(p.id) !== idle) {
        this.lastIdle.set(p.id, idle);
        idleChanged.add(p.id);
      }
    }
    this.lap('abandon');
    this.fadeFallout(now);
    this.lap('fallout');
    // Cities whose mayor is away are frozen: they skip growth, traffic and the budget entirely
    // (cheap, and an unattended city can't decline or go bankrupt). Their energy runs on (powerScan): their plants
    // power their own zones and sell the surplus to neighbours, paid; they never buy.
    this.frozen.clear();
    for (const p of this.players.players.values()) {
      if (p.chunks.length > 0 && (p.monument || now - p.lastSeen >= config.cityFreezeMs)) this.frozen.add(p.id); // monuments stay frozen for good
    }
    if (now - this.lastRegrow >= config.regrowMs) {
      this.lastRegrow = now;
      this.regrow();
      this.lap('regrow');
    }
    // 1. Neighbourhood: rail networks, neighbour counts and rail demand for every running city with land.
    this.updateRailNetworks();
    this.lap('rail');
    for (const p of this.players.players.values()) if (p.chunks.length > 0 && !this.frozen.has(p.id)) this.neighbourhoodStep(p, abandoned);
    this.lap('neighbours');

    const withLand = [...this.players.players.values()].filter((p) => p.active && p.chunks.length > 0);
    const cities = withLand.filter((p) => !this.frozen.has(p.id));
    this.he3Step(withLand, now);
    this.stormTrips(cities, now);
    const power = this.powerScan(cities, withLand);
    this.lap('power');
    const claimsChanged: ClaimInfo[] = [];
    for (const p of cities) {
      this.cityStep(p, power, newMonth);
      const stacks = p.stats.built?.terminal ? stacksOf(p.goods) : 0;
      if (this.lastPop.get(p.id) !== p.stats.population || (this.lastStacks.get(p.id) ?? 0) !== stacks) {
        this.lastPop.set(p.id, p.stats.population);
        if (stacks) this.lastStacks.set(p.id, stacks);
        else this.lastStacks.delete(p.id);
        idleChanged.delete(p.id);
        claimsChanged.push(...this.players.claimInfosOf(p));
      }
    }
    // a frozen city's month closes too (cityStep's does it for a running one): what it made is its power sold
    if (newMonth)
      for (const p of withLand)
        if (this.frozen.has(p.id) && !p.monument) {
          p.stats.lastIncome = p.yearIncome;
          p.yearIncome = 0;
        }
    // universities in cities whose mayor is away keep researching for the world (unpaid: a frozen city pays no
    // upkeep), as their power plants keep running; a monument's don't: a retired city takes no part in research
    for (const b of this.world.buildings.list()) {
      if (b.kind !== 'university') continue;
      const owner = this.players.ownerOf(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK));
      if (!owner || owner.monument || !this.frozen.has(owner.id) || !(this.world.get(b.x + 1, b.y + 1) & PWRBIT)) continue;
      const s = scienceAt(b.funding ?? 1) * config.researchSpeed;
      if (s > 0) this.creditScience(owner, s);
    }
    for (const id of idleChanged) {
      const p = this.players.players.get(id);
      if (p && p.chunks.length > 0) claimsChanged.push(...this.players.claimInfosOf(p));
    }
    // New year: every city's books close (after this month's settlement, which the sidebar's "last year" also
    // includes), running or not: construction is spent by frozen cities too.
    // (every year goes into history.db; the save keeps the last few, for the budget screen)
    if (newYear)
      for (const p of this.players.players.values())
        if (p.yearBook || p.budgetHistory) {
          const closed = closeYear(p, t.year - 1);
          this.history?.recordYear(p.id, closed, p.funds);
        }
    // every city's month for the graphs (history.db), frozen ones too: they stay flat, earning only the power they
    // sold (a monument nothing)
    if (newMonth && this.history) {
      const rows = [];
      for (const p of this.players.players.values())
        if (p.chunks.length > 0)
          rows.push({
            mayor: p.id,
            population: p.stats.population,
            funds: p.funds,
            income: p.monument ? 0 : p.stats.lastIncome,
            supply: p.stats.powerSupply,
            demand: p.stats.powerDemand,
            sources: p.stats.powerSources ?? [],
            co2: p.stats.co2Sources,
            rates: cityRates(p.stats),
          });
      this.history.recordMonth(t.year + t.month / 12, rows);
    }
    // The budget in the stats, for every city with land but monuments (a frozen city's has the power it sold).
    for (const p of this.players.players.values()) if (p.chunks.length > 0 && !p.monument) p.stats.budget = budgetStats(p, t.year);
    this.lap('cities');
    this.trafficStep(cities);
    this.lap('traffic');
    this.helis.arrive(this.tickCount);
    this.fireStep();
    this.sendHelis();
    this.depots.step(this.tickCount, Date.now(), this.depotSites);
    this.lap('fire');
    // natural disasters, only in cities whose mayor is playing right now, and has been for a while (DISASTER_JOIN_GRACE_MS)
    const playing = cities.filter((p) => now - p.lastSeen < FIRE_OWNER_ONLINE_MS);
    const ids = new Set(playing.map((p) => p.id));
    for (const id of this.onlineSince.keys()) if (!ids.has(id)) this.onlineSince.delete(id);
    for (const p of playing) if (!this.onlineSince.has(p.id)) this.onlineSince.set(p.id, now);
    const grace = config.disasterEveryMs ? 0 : DISASTER_JOIN_GRACE_MS; // (testing: none)
    this.disasters.step(
      playing.filter((p) => now - this.onlineSince.get(p.id)! >= grace),
      now,
      this.randomFires,
    );
    this.toasts.push(...this.disasters.takeToasts());
    const disasters = this.disasters.version !== this.disastersVersion ? this.disasters.active() : null;
    this.disastersVersion = this.disasters.version;
    this.lap('disasters');
    this.profReport();
    // Frozen cities aren't scanned, so keep their airports from last time (planes still fly to them).
    const keepAirports = this.airports.filter((q) => this.frozen.has(q.ownerId) && this.players.players.get(q.ownerId)?.chunks.length);
    this.airports = [...this.airportsNext, ...keepAirports].sort((a, b) => a.y - b.y || a.x - b.x);
    this.airportsNext = [];
    // Frozen cities aren't scanned, so keep their ports from last time (ships still visit them).
    const keep = this.shipping.ports.filter((q) => this.frozen.has(q.ownerId) && this.players.players.get(q.ownerId)?.chunks.length);
    this.shipping.setPorts([...this.seaportsNext, ...keep].sort((a, b) => a.y - b.y || a.x - b.x));
    this.seaportsNext = [];
    this.shipping.step();
    // drawbridges open for the ships near them, and close behind them
    this.drawbridges.step(this.world, activeVoyages(this.shipping.ports, this.shipping.routes, Date.now()));
    // research: the rate (a slow average, so one tick's frozen cities don't swing the estimate) and breakthroughs
    const nowMs = Date.now();
    if (this.lastScienceAt > 0) {
      const inst = (this.scienceTick / Math.max(1, nowMs - this.lastScienceAt)) * 3_600_000;
      this.sciencePerHour = this.sciencePerHour === 0 ? inst : this.sciencePerHour + (inst - this.sciencePerHour) * 0.02;
    }
    this.lastScienceAt = nowMs;
    this.scienceUniversities = this.scienceUnis;
    const breakthroughs = TECHS.filter((tech) => this.sciencePoolSeen < tech.cost && this.players.science >= tech.cost);
    this.sciencePoolSeen = this.players.science;
    return { time: { ...t }, disasters, claimsChanged, toasts: this.toasts, unclaimed, breakthroughs };
  }

  /**
   * Nature returns: each rubble tile has REGROW_P chance of turning back into the landscape that was there
   * before anyone built. Only chunks that were ever built on can hold rubble; chunks of cities whose mayor is
   * playing right now are left alone (they may be clearing land to build on).
   */
  private regrow(): void {
    const tiles = this.world.tiles;
    let n = 0;
    for (const [ci, orig] of this.world.pristine) {
      const { cx, cy } = this.world.coords(ci);
      const owner = this.players.claims.get(chunkKey(cx, cy));
      // in a city in play only burnt woods grow back (its mayor clears rubble); elsewhere all rubble does
      const inPlay = owner !== undefined && !this.frozen.has(owner);
      for (let dy = 0; dy < CHUNK; dy++) {
        const row = (cy * CHUNK + dy) * this.world.W + cx * CHUNK;
        for (let dx = 0; dx < CHUNK; dx++) {
          const v = tiles[row + dx];
          if (!isRubble(v) || (inPlay && !isBurntKind(v & LOMASK)) || !chance(config.regrowP)) continue;
          const was = orig[dy * CHUNK + dx];
          if (isRubble(was)) continue;
          this.world.set(cx * CHUNK + dx, cy * CHUNK + dy, was);
          n++;
        }
      }
    }
    if (n) log(`regrow: ${n} rubble tile(s) turned back into landscape`);
  }

  /** Released plots: drop their traffic maps and redraw their roads plain (shared by idle release and abandon). */
  clearReleased(chunks: { cx: number; cy: number }[]): void {
    for (const u of chunks) {
      const ci = this.world.ci(u.cx, u.cy);
      this.density.delete(ci);
      this.applyTrafficLevels(ci, null);
    }
    this.lastDensityChunk = -1;
    this.lastDensityArr = null;
  }

  /**
   * Things the mayor built, counting each zone/building once (its centre) and each road, rail, power
   * line or park tile once. Stops counting at `cap` (callers only need "fewer than cap?").
   */
  private builtItems(p: PlayerRecord, cap: number): number {
    const tiles = this.world.tiles;
    let n = 0;
    for (const key of p.chunks) {
      const { cx, cy } = parseChunkKey(key);
      for (let dy = 0; dy < CHUNK; dy++) {
        const row = (cy * CHUNK + dy) * this.world.W + cx * CHUNK;
        for (let dx = 0; dx < CHUNK; dx++) {
          const v = tiles[row + dx];
          if (v & ZONEBIT || isRoad(v) || isRail(v) || isWire(v) || isParkTile(v)) {
            if (++n >= cap) return n;
          }
        }
      }
    }
    return n;
  }

  // -------------------------------------------------------------------------
  // 1. Neighbourhood. Counts the neighbours (cities owning a chunk 8-adjacent to mine). Cities linked by
  //    rail to my zones add commercial (and half as much residential) demand. Abandoned ones count for nothing.
  // -------------------------------------------------------------------------
  private neighbourhoodStep(p: PlayerRecord, abandoned: Set<string>): void {
    const s = p.stats;
    s.neighbours = this.players.neighboursOf(p).size;
    const linked = new Set<string>();
    for (const comp of this.cityComps.get(p.id) ?? []) for (const id of this.compCities[comp]) if (id !== p.id) linked.add(id);
    let rail = 0;
    for (const id of linked) {
      const q = this.players.players.get(id);
      if (!q || q.chunks.length === 0 || abandoned.has(id)) continue;
      rail += RAIL_LINK_BOOST * clamp(q.stats.population / RAIL_LINK_FULL_POP, RAIL_LINK_MIN_SCALE, 1);
    }
    s.railLinks = linked.size;
    const boost = this.gcCities.has(p.id) ? GRAND_CENTRAL_RAIL_BOOST : 1; // a powered Grand Central
    s.railDemand = round4(Math.min(RAIL_LINK_MAX * boost, rail * boost));
    if (linked.size > 0 && !p.railLinked) {
      p.railLinked = true;
      this.players.dirty = true;
      refreshMilestoneStats(p);
      this.toasts.push({
        playerId: p.id,
        kind: 'success',
        ...atCity(p),
        msg: copy.cityEvents.neighbourhoodStep.yourRailReaches(
          [...linked]
            .map((id) => {
              const q = this.players.players.get(id);
              return q?.cityName || q?.name || 'a neighbour';
            })
            .sort()
            .join(', '),
        ),
      });
      this.announceMilestone(p, copy.cityEvents.neighbourhoodStep.linkedItsRailAnotherCity);
    }
  }

  /**
   * Rebuild rail networks if a rail/zone tile or the claims changed: BFS over 4-adjacent rail tiles
   * (crossings included) seeded from rail in claimed chunks, capped at RAIL_FILL_CAP tiles in total.
   * A city is "on" a network when a network tile touches one of its zone tiles or houses.
   */
  private updateRailNetworks(): void {
    const w = this.world;
    if (!w.railDirty && this.railVersion === this.players.claimsVersion) return;
    // Rail links only feed a demand bonus, so recomputing at most every RAIL_RECOMPUTE_TICKS is plenty
    // (busy cities change zones next to track nearly every tick).
    if (this.tickCount - this.railComputedAt < RAIL_RECOMPUTE_TICKS && this.railVersion === this.players.claimsVersion) return;
    this.railComputedAt = this.tickCount;
    w.railDirty = false;
    this.railVersion = this.players.claimsVersion;
    this.trackVersion++;
    this.railComp = new Map();
    this.compCities = [];
    this.cityComps = new Map();
    const tiles = w.tiles;
    const queue = this.railQueue;
    let total = 0;
    const fill = (start: number): void => {
      const comp = this.compCities.length;
      const cities = new Set<string>();
      this.compCities.push(cities);
      let head = 0,
        tail = 0;
      queue[tail++] = start;
      total++;
      this.railComp.set(start, comp);
      while (head < tail) {
        const i = queue[head++];
        const x = i % this.world.W,
          y = (i - x) / this.world.W;
        const visit = (j: number): void => {
          const v = tiles[j];
          if (isRail(v)) {
            if (total < RAIL_FILL_CAP && !this.railComp.has(j) && railJoined(w, x, y, j % w.W, Math.floor(j / w.W))) {
              this.railComp.set(j, comp);
              queue[tail++] = j;
              total++;
            }
          } else if (zoneLike(v)) {
            const owner = this.ownerAt(j);
            if (owner) cities.add(owner.id);
          }
        };
        if (y > 0) visit(i - this.world.W);
        if (x < this.world.W - 1) visit(i + 1);
        if (y < this.world.H - 1) visit(i + this.world.W);
        if (x > 0) visit(i - 1);
      }
      for (const id of cities) {
        let set = this.cityComps.get(id);
        if (!set) {
          set = new Set();
          this.cityComps.set(id, set);
        }
        set.add(comp);
      }
    };
    for (const key of this.players.claims.keys()) {
      const { cx, cy } = parseChunkKey(key);
      const x0 = cx * CHUNK,
        y0 = cy * CHUNK;
      for (let dy = 0; dy < CHUNK && total < RAIL_FILL_CAP; dy++) {
        let i = (y0 + dy) * this.world.W + x0;
        for (let dx = 0; dx < CHUNK; dx++, i++) if (isRail(tiles[i]) && !this.railComp.has(i)) fill(i);
      }
    }
  }

  /** The connected track tile (x, y) is part of (a number of this rebuild's), or undefined where there is none. */
  trackAt(x: number, y: number): number | undefined {
    return this.railComp.get(y * this.world.W + x);
  }
  /** The cities (ids) on the track tile (x, y) is part of. */
  trackCities(x: number, y: number): string[] {
    const comp = this.trackAt(x, y);
    return comp === undefined ? [] : [...this.compCities[comp]];
  }

  /** Number of cities on the rail network containing tile (x,y); 0 if it is not (known) rail. */
  railCitiesAt(x: number, y: number): number {
    const comp = this.railComp.get(y * this.world.W + x);
    return comp === undefined ? 0 : this.compCities[comp].size;
  }

  // -------------------------------------------------------------------------
  // 1. Power: flood fill from every plant through CONDBIT tiles (whole world, so neighbouring
  //    cities share grids). Per grid, each city's own plants cover its own zones first; cities
  //    with a surplus sell to cities with a deficit at POWER_PRICE_PER_UNIT per zone-unit per
  //    month (importers must be able to pay). Unmet zones are randomly browned out.
  //    A frozen city (its mayor away) takes part as well, but never buys: its zones beyond its own
  //    supply go without, so it can't lose money while nobody watches; what it sells it is paid here.
  //    A monument's zones are left as they were; its plants feed the grid, unpaid.
  // -------------------------------------------------------------------------
  /** A solar storm at the Earth trips the grids of cities under the aurora band (gridtrip.ts): only those being
   *  played, and for a while, as disasters strike (DISASTER_JOIN_GRACE_MS). Sets gridOut for this tick. */
  private stormTrips(cities: PlayerRecord[], now: number): void {
    if (!this.storms) return;
    const grace = config.disasterEveryMs ? 0 : DISASTER_JOIN_GRACE_MS;
    const playing = [];
    for (const p of cities) {
      if (p.monument || !p.chunks.length || now - p.lastSeen >= FIRE_OWNER_ONLINE_MS) continue;
      const since = this.onlineSince.get(p.id);
      if (since === undefined || now - since < grace) continue;
      const { cx, cy } = parseChunkKey(p.chunks[0]);
      playing.push({ id: p.id, ...tileToLonLat((cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK, this.world.W, this.world.H) });
    }
    const lines = (id: string): number => {
      const p = this.players.players.get(id);
      let n = 0;
      if (p)
        this.forEachChunkTile(p, (i) => {
          const k = this.world.tiles[i] & LOMASK;
          if ((k >= POWERBASE && k <= RAILVPOWERH) || k === HROADPOWER || k === VROADPOWER) n++;
        });
      return n;
    };
    for (const id of this.gridTrips.step(now, this.storms.flares(), playing, lines, this.storms.watching))
      log(`Solar storm: ${this.players.players.get(id)?.cityName ?? id}'s power grid tripped`);
    this.gridOut.clear();
    if (this.gridTrips.any) for (const p of cities) if (this.gridTrips.out(p.id, now)) this.gridOut.add(p.id);
  }

  private powerScan(cities: PlayerRecord[], seedCities: PlayerRecord[] = cities): PowerScan {
    const tiles = this.world.tiles;
    // next epoch; on wrap-around clear the stamps (every 255 ticks, a single 32 MB fill)
    if (++this.gridEpoch > 255) {
      this.gridStamp.fill(0);
      this.gridEpoch = 1;
    }
    const stamp = this.gridStamp,
      epoch = this.gridEpoch;
    const grid = { has: (i: number): boolean => stamp[i] === epoch };
    const brownout = new Set<number>();
    const queue = this.queue;
    const book: TradeBook = { net: new Map(), spent: new Map(), buyFrom: new Map(), sellTo: new Map() };
    // the cities settled here: the running ones and the frozen ones with a mayor (not monuments)
    const idle = seedCities.filter((p) => this.frozen.has(p.id) && !p.monument);
    const settled = idle.length > 0 ? [...cities, ...idle] : cities;
    for (const p of settled) {
      p.stats.powerImported = 0;
      p.stats.powerExported = 0;
      p.stats.powerTradeNet = 0;
      p.stats.brownout = 0;
    }

    const fill = (start: number): void => {
      const plants: number[] = [];
      const zones: number[] = [];
      let head = 0,
        tail = 0;
      queue[tail++] = start;
      stamp[start] = epoch;
      while (head < tail) {
        const i = queue[head++];
        const v = tiles[i];
        if (v & ZONEBIT) {
          if (this.isPlant(i, v)) plants.push(i);
          else zones.push(i);
        }
        if (tail >= POWER_FILL_CAP) continue;
        const x = i % this.world.W;
        let j: number;
        if (i >= this.world.W) {
          j = i - this.world.W;
          if (stamp[j] !== epoch && tiles[j] & CONDBIT) {
            stamp[j] = epoch;
            queue[tail++] = j;
          }
        }
        if (x < this.world.W - 1) {
          j = i + 1;
          if (stamp[j] !== epoch && tiles[j] & CONDBIT) {
            stamp[j] = epoch;
            queue[tail++] = j;
          }
        }
        if (i < this.world.W * (this.world.H - 1)) {
          j = i + this.world.W;
          if (stamp[j] !== epoch && tiles[j] & CONDBIT) {
            stamp[j] = epoch;
            queue[tail++] = j;
          }
        }
        if (x > 0) {
          j = i - 1;
          if (stamp[j] !== epoch && tiles[j] & CONDBIT) {
            stamp[j] = epoch;
            queue[tail++] = j;
          }
        }
      }
      this.settleGrid(plants, zones, brownout, book);
    };

    // Seed fills from every plant in every active city (frozen ones and monuments too).
    for (const p of seedCities) {
      if (this.gridOut.has(p.id)) continue; // (a grid a solar storm tripped: out, gridtrip.ts)
      this.forEachChunkTile(p, (i) => {
        if (this.isPlant(i, tiles[i]) && !grid.has(i)) fill(i);
      });
    }
    // Apply PWRBIT to the settled cities' tiles (only changed tiles are written -> broadcast): a frozen city's zones
    // browned out look unpowered. (A pass over its plots, as the seeding above already makes.) A browned-out building
    // loses power on its whole footprint, not just its centre, so none of it stays lit at night.
    const dark = brownout.size > 0 ? this.footprintsOf(brownout) : brownout;
    for (const p of settled) {
      const out = this.gridOut.has(p.id);
      this.forEachChunkTile(p, (i, x, y) => {
        const v = tiles[i];
        const want = !out && (v & CONDBIT) !== 0 && grid.has(i) && !dark.has(i);
        if (want !== ((v & PWRBIT) !== 0)) this.world.set(x, y, v ^ PWRBIT);
      });
    }
    // each city's coal load this tick (dispatch, settleGrid); cities without a coal plant on a grid drop out
    for (const p of settled) {
      const u = this.coalUseNext.get(p.id);
      if (u && u.cap > 0) this.coalLoad.set(p.id, u.out / u.cap);
      else this.coalLoad.delete(p.id);
    }
    this.coalUseNext.clear();
    // Hand each city its net from power trading (cityStep books it with the month's taxes and upkeep) and
    // announce new trade relationships. A frozen city (no cityStep) is paid for what it sold here, and isn't told:
    // its partners are noted quietly (it only sells), so a returning mayor hears only of what changes from then on.
    for (const p of settled) {
      const net = book.net.get(p.id) ?? 0;
      const away = this.frozen.has(p.id);
      if (away) {
        if (net > 0) p.yearIncome += earn(p, 'powerSold', net);
      } else this.tradeNet.set(p.id, net);
      if (net !== 0) p.stats.powerTradeNet = Math.round(net);
      const buy = sortedKey(book.buyFrom.get(p.id));
      const sell = sortedKey(book.sellTo.get(p.id));
      let prev = this.tradePartners.get(p.id);
      if (!prev) {
        prev = { buy: '', sell: '' };
        this.tradePartners.set(p.id, prev);
      }
      if (buy !== prev.buy) {
        prev.buy = buy;
        if (buy && !away)
          this.toasts.push({
            playerId: p.id,
            kind: 'info',
            passing: true,
            msg: copy.cityEvents.powerScan.buyingPowerFrom(fmtPower(p.stats.powerImported), this.names(book.buyFrom.get(p.id)!)),
          });
      }
      if (sell !== prev.sell) {
        prev.sell = sell;
        if (sell && !away)
          this.toasts.push({
            playerId: p.id,
            kind: 'info',
            passing: true,
            msg: copy.cityEvents.powerScan.sellingPower(fmtPower(p.stats.powerExported), this.names(book.sellTo.get(p.id)!)),
          });
      }
    }
    return { grid, brownout };
  }

  /** Every tile of the buildings whose centres are given (a centre at footprint offset (1,1)). */
  private footprintsOf(centres: Set<number>): Set<number> {
    const W = this.world.W,
      tiles = this.world.tiles,
      out = new Set<number>();
    for (const i of centres) {
      out.add(i);
      const x = i % W,
        y = (i - x) / W;
      let x0 = x - 1,
        y0 = y - 1,
        w = 0,
        h = 0;
      if (isCustomTile(tiles[i])) {
        const b = this.world.buildings.at(x, y);
        if (b) ({ x: x0, y: y0, w, h } = b);
      } else w = h = zoneSizeForCenter(tiles[i]);
      for (let ty = Math.max(0, y0); ty < Math.min(this.world.H, y0 + h); ty++)
        for (let tx = Math.max(0, x0); tx < Math.min(W, x0 + w); tx++) out.add(ty * W + tx);
    }
    return out;
  }

  /** Economics of one connected grid: own supply first, then surplus sold pro-rata to deficits that can pay. */
  private settleGrid(plants: number[], zones: number[], brownout: Set<number>, book: TradeBook): void {
    const tiles = this.world.tiles;
    const byId = new Map<string, GridCity>();
    const cityOf = (i: number): GridCity | null => {
      const p = this.ownerAt(i);
      if (!p) return null;
      let c = byId.get(p.id);
      if (!c) {
        c = { p, supply: 0, clean: 0, coalCap: 0, zones: [], bought: 0, sold: 0 };
        byId.set(p.id, c);
      }
      return c;
    };
    for (const i of plants) {
      const c = cityOf(i);
      if (!c) continue;
      const mw = this.plantOutput(i, tiles[i]);
      c.supply += mw;
      if ((tiles[i] & LOMASK) === POWERPLANT) c.coalCap += mw;
      else c.clean += mw;
      if (mw > 0 && !c.p.fusionPower && this.isFusion(i, tiles[i])) c.fusion = true;
    }
    for (const i of zones) {
      const c = cityOf(i);
      if (c?.p.monument) continue; // a monument's zones neither draw power nor pay
      if (c) c.zones.push(i);
      else brownout.add(i); // zone on unclaimed land: nobody to bill
    }
    const cs = [...byId.values()];
    // (a city's own plants power its own zones first)
    for (const c of cs) if (c.fusion && c.zones.length > 0) this.firstFusion(c.p);
    const exporters = cs.filter((c) => c.supply > c.zones.length);
    const importers = cs.filter((c) => c.supply < c.zones.length && !this.frozen.has(c.p.id)); // (a frozen city never buys)
    const surplus = exporters.map((c) => c.supply - c.zones.length);
    const deficit = importers.map((c) => c.zones.length - c.supply);
    const traded = Math.min(sum(surplus), sum(deficit));
    if (traded > 0) {
      const offered = apportion(traded, deficit);
      let bought = 0;
      importers.forEach((c, k) => {
        const spent = book.spent.get(c.p.id) ?? 0;
        const affordable = Math.max(0, Math.floor((c.p.funds - spent) / POWER_PRICE_PER_UNIT));
        c.bought = Math.min(offered[k], affordable);
        if (c.bought <= 0) return;
        const cost = c.bought * POWER_PRICE_PER_UNIT;
        bought += c.bought;
        book.spent.set(c.p.id, spent + cost);
        book.net.set(c.p.id, (book.net.get(c.p.id) ?? 0) - cost);
        c.p.stats.powerImported += c.bought;
      });
      if (bought > 0) {
        const sold = apportion(bought, surplus);
        exporters.forEach((c, k) => {
          if (sold[k] <= 0) return;
          c.sold = sold[k];
          if (c.p.monument) return; // a monument's power is used, but it keeps no books
          book.net.set(c.p.id, (book.net.get(c.p.id) ?? 0) + sold[k] * POWER_PRICE_PER_UNIT);
          c.p.stats.powerExported += sold[k];
          for (const imp of importers) {
            if (imp.bought <= 0) continue;
            addTo(book.sellTo, c.p.id, imp.p.id);
            addTo(book.buyFrom, imp.p.id, c.p.id);
          }
        });
      }
    }
    // Dispatch: what each city's plants deliver (its own zones and what it sells) comes from wind, sun and nuclear
    // first; coal makes the rest, burning (and emitting) only that much (coalLoad, a monument's kept as it was).
    for (const c of cs) {
      if (c.p.monument || c.coalCap <= 0) continue;
      const delivered = Math.min(c.supply, c.zones.length) + c.sold;
      const u = this.coalUseNext.get(c.p.id) ?? { cap: 0, out: 0 };
      u.cap += c.coalCap;
      u.out += Math.min(c.coalCap, Math.max(0, delivered - c.clean));
      this.coalUseNext.set(c.p.id, u);
    }
    // Brownout: zones beyond own supply + bought units lose power this tick (random pick, as Micropolis). In a frozen
    // city the same ones do, tick after tick (the last found), so its plots don't flicker to be sent and saved.
    for (const c of cs) {
      const powered = Math.min(c.supply, c.zones.length) + c.bought;
      const z = c.zones;
      if (z.length > powered) c.p.stats.brownout = (c.p.stats.brownout ?? 0) + z.length - powered;
      if (this.frozen.has(c.p.id)) {
        for (let k = powered; k < z.length; k++) brownout.add(z[k]);
        continue;
      }
      for (let excess = z.length - powered; excess > 0; excess--) {
        const k = randInt(z.length - 1);
        brownout.add(z[k]);
        z[k] = z[z.length - 1];
        z.pop();
      }
    }
  }

  /** p's own fusion plant powers its zones: the fusion power milestone, for good. Its mayor hears, away or not, and the
   *  mayors who know of fusion (the plant is a secret from the others: helium3.ts). */
  private firstFusion(p: PlayerRecord): void {
    if (p.fusionPower || p.monument) return;
    p.fusionPower = true;
    refreshMilestoneStats(p);
    this.players.dirty = true;
    log(`${p.name} (${p.cityName}) reached the fusion power milestone`);
    this.toasts.push({ playerId: p.id, kind: 'success', big: true, msg: copy.cityEvents.firstFusion.yourCityRunsOnFusion, ...atCity(p) });
    this.toasts.push({ ...milestoneNews(p, copy.cityEvents.firstFusion.poweredItsCity), needs: HELIUM3_MILESTONE.id });
  }

  private names(ids: Set<string>): string {
    return [...ids]
      .map((id) => this.players.players.get(id)?.name ?? copy.cityEvents.names.neighbour)
      .sort()
      .join(', ');
  }

  /** Owner of the chunk containing tile index i. */
  private ownerAt(i: number): PlayerRecord | undefined {
    const x = i % this.world.W,
      y = (i - x) / this.world.W;
    return this.players.ownerOf(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
  }

  /**
   * A meltdown's fallout fades back to bare ground in real time, in frozen cities too and on plots since released:
   * on each plot it fell on (players.fallout), each tile after config.radiationMeanMs on average. The first pass
   * adds the plots with fallout an older save didn't list.
   */
  private fadeFallout(now: number): void {
    const fallout = this.players.fallout;
    if (this.lastFade === 0) {
      for (const ci of this.world.pristine.keys()) {
        const { cx, cy } = this.world.coords(ci);
        const key = chunkKey(cx, cy);
        if (!fallout.has(key) && this.world.chunkView(cx, cy).some((v) => (v & LOMASK) === RADTILE)) fallout.set(key, now);
      }
      if (fallout.size) {
        log(`fallout on ${fallout.size} plot(s)`);
        this.players.dirty = true;
      }
      this.lastFade = now;
    }
    const dt = Math.max(0, now - this.lastFade);
    this.lastFade = now;
    const p = 1 - Math.exp(-dt / config.radiationMeanMs);
    for (const key of fallout.keys()) {
      const { cx, cy } = parseChunkKey(key);
      let remaining = 0;
      for (let dy = 0; dy < CHUNK; dy++) {
        const y = cy * CHUNK + dy;
        for (let dx = 0; dx < CHUNK; dx++) {
          const x = cx * CHUNK + dx;
          if ((this.world.tiles[y * this.world.W + x] & LOMASK) !== RADTILE) continue;
          if (chance(p)) this.world.set(x, y, DIRT);
          else remaining++;
        }
      }
      if (remaining === 0) {
        fallout.delete(key);
        this.players.dirty = true;
      }
    }
  }

  private forEachChunkTile(p: PlayerRecord, fn: (i: number, x: number, y: number) => void): void {
    for (const key of p.chunks) {
      const { cx, cy } = parseChunkKey(key);
      const x0 = cx * CHUNK,
        y0 = cy * CHUNK;
      for (let dy = 0; dy < CHUNK; dy++) {
        const y = y0 + dy;
        let i = y * this.world.W + x0;
        for (let dx = 0; dx < CHUNK; dx++, i++) fn(i, x0 + dx, y);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2-5. Zones, demand, taxes, stats for one city.
  // -------------------------------------------------------------------------
  private cityStep(p: PlayerRecord, power: PowerScan, newMonth: boolean): void {
    const tiles = this.world.tiles;
    // (a grid a solar storm tripped: its zones neither grow nor decline while it's out, gridtrip.ts)
    this.zonesHeld = this.gridOut.has(p.id);
    // snow on the city's roads (real weather, at its first plot) slows its drives: more traffic on the roads
    const first = p.chunks[0] ? parseChunkKey(p.chunks[0]) : null;
    const wx = first ? this.weather?.at((first.cx + 0.5) * CHUNK, (first.cy + 0.5) * CHUNK, this.world.W, this.world.H) : null;
    const snowy = wx ? snowOnRoads(wx.snowDepth, wx.snowing) : 0;
    p.stats.snowyRoads = round4(snowy);
    this.trafficAdd = Math.round(TRAFFIC_ADD * (1 + SNOW_TRAFFIC * snowy));
    // the share of short trips on bike lanes made by bike, in today's weather
    this.bikeShare = BIKE_SHARE * (wx ? bikeWeather(wx) : 1);
    p.stats.bikeShare = round4(this.bikeShare);
    p.stats.bikeSet = this.players.bikeSetOf(p);
    const c: CityCounters = {
      unpowered: 0,
      unpoweredAt: [],
      civicJobs: 0,
      R: 0,
      C: 0,
      I: 0,
      zones: 0,
      rci: 0,
      plants: 0,
      supply: 0,
      demand: 0,
      stations: 0,
      upkeep: { roads: 0, rail: 0, power: 0, services: 0, heliports: 0, depots: 0, research: 0 },
      sources: {},
      resZones: 0,
      civic: 0,
      police: 0,
      stadium: 0,
      seaport: 0,
      airport: 0,
      spaceport: 0,
      museum: 0,
      mission: 0,
      roads: 0,
      built: zeroBuilt(),
      hall: 0,
      coal: 0,
      indZones: 0,
      railR: 0,
      university: 0,
    };
    const demand = p.stats.demand;
    const prev = this.civic.get(p.id) ?? { civic: 0, resZones: 0 };
    const wantCivic = prev.civic < Math.floor(prev.resZones / CIVIC_PER_RES_ZONES);
    const cityPop = p.stats.population;
    this.curCrime = p.stats.crime;
    this.curPeak = p.peakPop ?? 0;
    // facilities (facilities.ts): how hard residents' expectations bite now, and the homes (by residents) with each
    const peak = p.peakPop ?? 0;
    const { judge, parkStrength, schoolStrength, schoolsMet, parksMet } = this.facilitiesOf(p);
    let homes = 0,
      homesSchool = 0,
      homesPark = 0;
    // residents checked for smog at home this step, and those in it (stats.smog)
    const t = this.players.time,
      checkStep = (t.month % RES_CHECK_MONTHS) * STEPS + (t.step ?? 0),
      smogFelt = this.curPeak >= SMOG_FROM_PEAK,
      declineP = RES_DECLINE_P * resDeclineStrength(peak), // (none in a new or small city)
      parkCapped = declineP > 0; // (FACILITY_PARK_CAP: only where homes decline too, and there for every home without one)
    let smogRes = 0,
      smogIn = 0;
    // homes (by residents) within reach of a police station, for the crime level (crime.ts)
    let allHomes = 0,
      homesPolice = 0;
    // radiation tiles on its land (this step), and whether there were any last step (zones check beside them)
    let radiation = 0;
    const radiatedBefore = this.radiated.has(p.id);

    const range = fireStationRange(p.fireLevel ?? 0);
    this.forEachChunkTile(p, (i, x, y) => {
      const v = tiles[i];
      if ((v & ZONEBIT) === 0) {
        // a meltdown's fallout (it fades in fadeFallout)
        if ((v & LOMASK) === RADTILE) {
          radiation++;
          return;
        }
        // yearly upkeep for infrastructure (roads, rail); charged monthly below
        if (isRoad(v)) {
          c.upkeep.roads += isBikeRoad(v) ? UPKEEP_BIKE_LANE : UPKEEP_ROAD;
          c.roads++;
        } else if (isRail(v)) c.upkeep.rail += UPKEEP_RAIL;
        return;
      }
      const kind = zoneKind(v);
      const powered = (v & PWRBIT) !== 0;
      if (kind === 'coal') {
        // it stands ready with all of its power, but burns (and costs fuel) only what the grid needs of it
        const load = this.coalLoadOf(p);
        const upkeep = UPKEEP_COAL * (COAL_FIXED_SHARE + (1 - COAL_FIXED_SHARE) * load);
        c.plants++;
        c.coal++;
        c.supply += COAL_POWER;
        addSource(c, 'coal', COAL_POWER * load, COAL_POWER, upkeep);
        c.upkeep.power += upkeep;
        this.animateCoal(x, y, powered && load > 0);
        return;
      }
      if (kind === 'nuclear') {
        c.plants++;
        c.supply += NUCLEAR_POWER;
        addSource(c, 'nuclear', NUCLEAR_POWER, NUCLEAR_POWER, UPKEEP_NUCLEAR);
        c.upkeep.power += UPKEEP_NUCLEAR;
        c.built.nuclear = (c.built.nuclear ?? 0) + 1;
        this.animateNuclear(x, y, powered);
        return;
      }
      if (kind === 'wind') {
        c.plants++;
        c.supply += addSource(c, 'wind', this.plantOutput(i, v), WIND_PEAK, UPKEEP_WIND);
        c.upkeep.power += UPKEEP_WIND;
        c.built.windfarm = (c.built.windfarm ?? 0) + 1;
        return;
      }
      if (kind === 'offshore') {
        c.plants++;
        c.supply += addSource(c, 'offshore', this.plantOutput(i, v), OFFSHORE_PEAK, UPKEEP_OFFSHORE);
        c.upkeep.power += UPKEEP_OFFSHORE;
        c.built.offshore = (c.built.offshore ?? 0) + 1;
        return;
      }
      if (this.isPlant(i, v)) {
        // a plant on the custom layer (a solar farm, a wind turbine): a plant, not a consumer
        c.plants++;
        if (this.world.buildings.at(x, y)?.kind === 'fusion') {
          c.supply += addSource(c, 'fusion', this.plantOutput(i, v), FUSION_POWER, UPKEEP_FUSION);
          c.upkeep.power += UPKEEP_FUSION;
          c.built.fusion = (c.built.fusion ?? 0) + 1;
          return;
        }
        if (this.world.buildings.at(x, y)?.kind === 'tidal') {
          c.supply += addSource(c, 'tidal', this.plantOutput(i, v), TIDAL_PEAK, UPKEEP_TIDAL);
          c.upkeep.power += UPKEEP_TIDAL;
          c.built.tidal++;
          return;
        }
        if (this.world.buildings.at(x, y)?.kind === 'windturbine') {
          c.supply += addSource(c, 'wind', this.plantOutput(i, v), WIND_TURBINE_PEAK, UPKEEP_WIND_TURBINE);
          c.upkeep.power += UPKEEP_WIND_TURBINE;
          c.built.windfarm = (c.built.windfarm ?? 0) + 1;
          return;
        }
        c.supply += addSource(c, 'solar', this.plantOutput(i, v), SOLAR_PEAK, UPKEEP_SOLAR);
        c.upkeep.power += UPKEEP_SOLAR;
        c.built.solar = (c.built.solar ?? 0) + 1;
        return;
      }
      c.zones++;
      if (power.grid.has(i)) c.demand++;
      if (powered) this.unpoweredSince.delete(i);
      else if ((v & LOMASK) !== CUSTOMCENTRE || !CUSTOM_BUILDINGS[this.world.buildings.at(x, y)?.kind ?? '']?.noPower) {
        // without power: it counts once it has gone without for a while (a new build waits for its line)
        let u = this.unpoweredSince.get(i);
        if (!u) this.unpoweredSince.set(i, (u = { since: this.tickCount, seen: 0 }));
        u.seen = this.tickCount;
        if (this.tickCount - u.since >= config.unpoweredWarnSteps) {
          c.unpowered++;
          if (c.unpoweredAt.length < UNPOWERED_LIST) c.unpoweredAt.push({ x, y });
        }
      }
      if (kind === 'other') {
        const id = v & LOMASK;
        if (id === HOSPITAL || id === CHURCH) c.civic++;
        if (id === FIRESTATION || id === POLICESTATION) c.upkeep.services += UPKEEP_STATION;
        if (id === FIRESTATION && powered) {
          c.stations++;
          this.stations.push({ i, range });
        }
        if (id === POLICESTATION && powered) {
          c.police++;
          this.nextPolice.push(i);
          this.nextPoliceRange.push(POLICE_RANGE * (this.uniCities.has(p.id) ? UNIVERSITY_POLICE_FACTOR : 1));
        }
        const mb = id === CUSTOMCENTRE ? this.world.buildings.at(x, y)?.kind : milestoneForCentre(id);
        if (mb && mb in c.built) c.built[mb]++;
        if (mb === 'university') {
          const funding = this.world.buildings.at(x, y)?.funding ?? 1;
          c.upkeep.services += UPKEEP_UNIVERSITY;
          c.upkeep.research += RESEARCH_COST * funding; // its own budget line
          if (powered) {
            c.university++;
            this.nextUniversities.push(i);
            this.nextUniCities.add(p.id);
            // research: into the world's pool, credited to this mayor
            const s = scienceAt(funding) * config.researchSpeed;
            if (s > 0) this.creditScience(p, s);
          }
        }
        if (mb === 'christmastree' && powered) this.nextXmasTrees.push(i);
        if (mb === 'observatory') {
          c.upkeep.services += UPKEEP_OBSERVATORY;
          if (powered) {
            this.nextObservatories.push(i);
            c.civicJobs += OBSERVATORY_JOBS;
          }
        }
        if (mb === 'moonrockmuseum') {
          c.upkeep.services += UPKEEP_MUSEUM;
          if (powered) {
            c.museum++;
            this.nextMuseums.push(i);
          }
        }
        if (mb === 'missioncontrol') {
          c.upkeep.services += UPKEEP_MISSION_CONTROL;
          if (powered) c.mission++;
        }
        if (mb === 'helibase') {
          c.upkeep.heliports += UPKEEP_HELIBASE;
          if (powered) {
            this.heliBases.push(i);
            c.stations++;
            this.stations.push({ i, range: heliportRange(p.fireLevel ?? 0) });
          }
        }
        if (mb && isTerminal(mb)) {
          c.built.terminal = (c.built.terminal ?? 0) + 1;
          c.upkeep.services += UPKEEP_TERMINAL;
          const quay = powered ? this.quayOf(p.id, mb, x - 1, y - 1) : null;
          if (quay) this.seaportsNext.push(quay);
        }
        if (mb === 'depot') {
          c.upkeep.depots += UPKEEP_DEPOT;
          this.depotSites.push({ ownerId: p.id, i: i - this.world.W - 1, powered });
        }
        if (mb === 'spaceport') {
          c.upkeep.services += UPKEEP_SPACEPORT;
          const sp = CUSTOM_BUILDINGS.spaceport; // its middle (the centre tile is (1, 1) of the footprint)
          this.nextSpaceports.push(i + ((sp.w >> 1) - 1) + ((sp.h >> 1) - 1) * this.world.W);
          if (powered) c.spaceport++;
        }
        if (mb === 'grandcentral') {
          c.upkeep.services += UPKEEP_GRANDCENTRAL;
          if (powered) {
            this.nextGrandCentrals.push(i);
            this.nextGcCities.add(p.id);
          }
        }
        if (id === SCHOOL) {
          c.upkeep.services += UPKEEP_SCHOOL;
          if (powered) this.nextSchools.push(i);
        }
        // the rover test yard teaches the children around it as a school does (it needs no power)
        if (mb === 'roveryard') this.nextSchools.push(i);
        if (id === STADIUM || id === FULLSTADIUM) {
          if (powered) c.stadium++;
          this.animateStadium(x, y, v);
        } else if (id === PORT) {
          if (powered && waterNear(this.world, x - 1, y - 1, 4, SEAPORT_WATER_RANGE)) {
            c.seaport++;
            this.seaportsNext.push({ x, y, ownerId: p.id });
          }
        } else if (id === AIRPORT) {
          if (powered) {
            c.airport++;
            this.airportsNext.push({ x, y, ownerId: p.id });
          }
          this.animateAirport(x, y, powered);
        } else if (id === CITYHALL) {
          c.upkeep.services += UPKEEP_CITYHALL;
          if (powered) {
            c.hall++;
            c.civicJobs += CITYHALL_JOBS;
          }
        }
        return;
      }
      c.rci++;
      // transport: with the route check, a route to jobs or homes (routeAccess); else a road within 2 tiles
      const road = config.routeCheck ? this.routeAccess(i, x, y, kind) : this.hasRoadAccess(x, y);
      // radiation beside it (a meltdown's fallout): no services, so nobody moves in and the people there leave
      const served = powered && road && !(radiatedBefore && this.radiationNear(x, y));
      if (powered && road && Math.random() < this.tripChance(x, y, v, kind, this.tripMode(i, x, y, kind))) this.drive(x, y);
      switch (kind) {
        case 'res':
          c.resZones++;
          {
            const school = judge && this.schoolNear(x, y);
            const park = judge && this.parkNear(x, y);
            const noSchool = schoolStrength > 0 && !school && !schoolsMet,
              noPark = parkStrength > 0 && !park && !parksMet,
              parkCap = parkCapped && parkStrength > 0 && !park; // (FACILITY_ENOUGH or not)
            // once every RES_CHECK_MONTHS (each lot on its own step of them): the smog at home, and a home taller than
            // its block allows now may lose a floor (RES_DECLINE_YEARS)
            let shrinkTo = 3,
              inSmog = false;
            const checkNow = checkStep === Math.floor(lotHash(x, y, 5) * STEPS * RES_CHECK_MONTHS);
            if (checkNow) {
              const smogCap = smogFelt ? this.smogCapFor(this.smogAt(x, y)) : 3;
              inSmog = smogCap < 3;
              if (smogCap < 3 && chance(declineP)) shrinkTo = smogCap;
              if (parkCap && chance(declineP * parkStrength)) shrinkTo = Math.min(shrinkTo, FACILITY_PARK_CAP);
              if (noSchool && chance(declineP * schoolStrength)) shrinkTo = Math.min(shrinkTo, FACILITY_SCHOOL_CAP);
            }
            const units = this.stepRes(x, y, v, served, demand.r, wantCivic, noSchool, noPark, shrinkTo, parkCap);
            if (checkNow && smogFelt) {
              smogRes += units;
              if (inSmog) smogIn += units;
            }
            if (judge) {
              // weighted by residents (+1: a lot zoned for homes counts before anyone lives there)
              homes += units + 1;
              if (school) homesSchool += units + 1;
              if (park) homesPark += units + 1;
            }
            allHomes += units + 1;
            if (this.police.length && this.policeCovers(x, y)) homesPolice += units + 1;
            c.R += units;
            if (units > 0 && this.railServedAt(x, y)) c.railR += units;
          }
          break;
        case 'com':
          c.C += this.stepCom(x, y, v, served, demand.c);
          break;
        case 'ind':
          c.indZones++;
          c.I += this.stepInd(x, y, v, served, demand.i, cityPop);
          this.animateInd(x, y);
          break;
      }
    });
    this.zonesHeld = false;
    this.roadCount.set(p.id, c.roads);
    if (radiation > 0) this.radiated.add(p.id);
    else this.radiated.delete(p.id);

    this.civic.set(p.id, { civic: c.civic, resZones: c.resZones });
    if (c.zones === 0 && c.plants === 0) p.active = false;

    // 3. RCI valves (simplified setValves). Zone-unit pops: R ~16-40 per full res zone, C/I 1-5, so jobs = (C+I)*8;
    //    the city hall and the observatory have jobs too.
    const jobs = (c.C + c.I + c.civicJobs) * 8;
    let r = clamp((jobs + 16 - c.R) / 64, -1, 1);
    if (c.R < 50) r = Math.max(r, 0.3); // external market: a fresh city always grows
    let cd = clamp((c.R / 8 - c.C * 2) / 16, -1, 1);
    if (c.C < 4 && c.R > 0) cd = Math.max(cd, 0.2);
    let id = clamp((c.R / 8 - c.I * 2 + 4) / 16, -1, 1);
    if (c.I < 6) id = Math.max(id, 0.3);
    // Rail links (commercial, half of it residential).
    // Special buildings (powered; one of each counts): a stadium draws residents, an airport attracts commerce.
    // (A seaport near water doesn't add demand: it makes industry pay more tax, see the budget below.)
    const rail = p.stats.railDemand;
    r = clamp(r + rail / 2 + (c.stadium > 0 ? STADIUM_RES_BOOST : 0), -1, 1);
    // homes without a school or a park nearby put people off moving in (facilities.ts)
    const schoolShare = homes > 0 ? homesSchool / homes : 1,
      parkShare = homes > 0 ? homesPark / homes : 1;
    r = clamp(r - FACILITY_DRAG * (schoolStrength * facilityShortfall(schoolShare) + parkStrength * facilityShortfall(parkShare)), -1, 1);
    // crime (crime.ts): from the population, less with a city hall and police near homes; high, it puts people off.
    // None until the city can build police stations (their milestone).
    const crime = unlockedOf(p).includes('police') ? crimeLevel(displayPopulation(c.R, c.C, c.I), c.hall > 0, allHomes > 0 ? homesPolice / allHomes : 0) : 0,
      bite = crimeBite(crime);
    r = clamp(r - CRIME_DRAG * bite, -1, 1);
    // An airport only helps once there is somewhere to fly: another mayor's powered airport (last tick's list).
    const connected = c.airport > 0 && this.airports.some((a) => a.ownerId !== p.id);
    // a spaceport's aerospace jobs: industry and commerce
    const space = c.spaceport > 0;
    cd = clamp(cd + rail + (connected ? AIRPORT_COM_BOOST : 0) + (space ? SPACEPORT_COM_BOOST : 0) + (c.museum > 0 ? MUSEUM_COM_BOOST : 0), -1, 1);
    id = clamp(id + (c.university > 0 ? UNIVERSITY_IND_BOOST : 0) + (space ? SPACEPORT_IND_BOOST : 0), -1, 1);
    // Smoothed: the bars (and growth, which reads them next tick) drift towards the target instead of jumping.
    // A city with nobody living or working in it yet starts at its target, so a new mayor sees demand at once.
    const was = p.stats.demand,
      fresh = c.R + c.C + c.I === 0 || !was;
    const ease = (from: number, to: number): number => Math.round((from + (to - from) * DEMAND_SMOOTHING) * 1000) / 1000;
    const newDemand: Demand = fresh ? { r: round2(r), c: round2(cd), i: round2(id) } : { r: ease(was.r, r), c: ease(was.c, cd), i: ease(was.i, id) };

    // 4. Budget: this step's share (1/12) of the per-12-steps taxes and upkeep, and the power scan's trade, through the
    //    ledger (one line each). A lifeline is repaid from a surplus month. (Only running cities get here:
    //    a city whose mayor is away is frozen, see tick().)
    //    The first seaport near water makes industry pay SEAPORT_IND_TAX_BOOST more (its exports); a powered Mars
    //    mission control, MISSION_IND_TAX_BOOST more of that.
    //    The taxes are booked by part too (taxParts: each zone's, the city hall's, the satellite's, crime's).
    const { total: yearlyTaxes, parts: taxBy } = taxParts(
      { R: c.R, C: c.C, I: c.I, civicJobs: c.civicJobs, seaport: c.seaport > 0, mission: c.mission > 0 },
      c.hall > 0,
      CRIME_TAX_LOSS * bite,
      this.space?.taxBonus(p.id) ?? 0,
    );
    const yearlyUpkeep = Object.values(c.upkeep).reduce((s, v) => s + v, 0);
    const trade = this.tradeNet.get(p.id) ?? 0;
    this.tradeNet.delete(p.id);
    let moved = earn(p, 'taxes', yearlyTaxes / 12);
    if (yearlyTaxes > 0) bookTaxParts(p, taxBy, 1 / 12);
    for (const k of ['roads', 'rail', 'power', 'services', 'heliports', 'depots', 'research'] as const) moved -= spend(p, k, c.upkeep[k] / 12);
    moved += trade > 0 ? earn(p, 'powerSold', trade) : trade < 0 ? -spend(p, 'powerBought', -trade) : 0;
    const { repaid, cleared } = repayLifeline(p, (yearlyTaxes - yearlyUpkeep) / 12 + trade);
    if (cleared) this.toasts.push({ playerId: p.id, kind: 'success', msg: copy.cityEvents.cityStep.lifelineRepaidInFull });
    // the sidebar's figure: what the city made over the last game month
    p.yearIncome += moved - repaid;
    if (newMonth) {
      p.stats.lastIncome = p.yearIncome;
      p.yearIncome = 0;
    }

    // 5. Stats.
    const s = p.stats;
    s.funds = p.funds;
    s.resPop = c.R;
    s.comPop = c.C;
    s.indPop = c.I;
    s.population = displayPopulation(c.R, c.C, c.I);
    s.powerSupply = c.supply;
    s.powerDemand = c.demand;
    s.powerSources = (Object.entries(c.sources) as [PowerSourceKind, { count: number; mw: number; max: number; upkeep: number }][]).map(([kind, v]) => ({
      kind,
      count: v.count,
      mw: Math.round(v.mw),
      max: Math.round(v.max),
      upkeep: v.upkeep,
    }));
    // the city's own CO2 a year, by source: its coal at the load it burns, its industry, its residents' car trips
    {
      const e = builtEmissions(0, c.indZones, c.R * 20, c.railR * 20);
      const coal = coalMt(c.coal, this.coalLoadOf(p));
      s.co2 = round4(coal + e.industry + e.traffic);
      s.co2Sources = { coal: round4(coal), industry: round4(e.industry), traffic: round4(e.traffic) };
    }
    s.demand = newDemand;
    s.chunks = p.chunks.length;
    s.fireStations = c.stations;
    s.policeStations = c.police;
    s.unpowered = c.unpowered;
    s.unpoweredAt = c.unpoweredAt;
    // the share of residents in smog, over RES_CHECK_MONTHS of checks (each home lot once)
    if (smogFelt) {
      const tally = this.smogTally.get(p.id) ?? { res: 0, smog: 0 };
      tally.res += smogRes;
      tally.smog += smogIn;
      if (newMonth && t.month % RES_CHECK_MONTHS === 0) {
        s.smog = tally.res > 0 ? round4(tally.smog / tally.res) : 0;
        this.smogTally.delete(p.id);
      } else this.smogTally.set(p.id, tally);
    } else {
      delete s.smog;
      this.smogTally.delete(p.id);
    }
    s.specials = { stadium: c.stadium, seaport: c.seaport, airport: connected ? c.airport : 0 };
    s.crime = round4(crime);
    if (bite > 0) this.crimeNews(p);
    if (judge) {
      s.facilities = { school: round4(schoolShare), park: round4(parkShare), schoolStrength: round4(schoolStrength), parkStrength: round4(parkStrength) };
      this.facilityNews(p, peak, schoolShare, parkShare, schoolStrength, parkStrength, newMonth);
    } else delete s.facilities;
    // Milestones: peak population, what stands, and grandfathering. Buildings that exist without having
    // been unlocked can only predate milestones (placement requires an unlock), so they are grandfathered.
    p.peakPop = Math.max(p.peakPop ?? 0, s.population);
    s.built = c.built;
    s.cityHall = c.hall;
    for (const [b, n] of Object.entries(s.built)) {
      if (n > 0 && !unlockedOf(p).includes(b)) (p.grandfathered ??= []).push(b);
    }
    refreshMilestoneStats(p);
    for (const b of milestoneUnlocksFor(p.peakPop)) {
      if ((p.announced ?? []).includes(b)) continue;
      // a seasonal building (the Christmas tree) isn't a milestone: it is announced when its season comes
      if (isSeasonal(b) && !inSeason(MILESTONE_BUILDINGS[b].tool, seasonMonth())) continue;
      // a building that waits on research (the nuclear plant) is news only once the world has researched it
      if (!isResearched(MILESTONE_BUILDINGS[b].tool, this.players.science)) continue;
      (p.announced ??= []).push(b);
      if ((p.grandfathered ?? []).includes(b)) continue; // they already have one
      const m = MILESTONE_BUILDINGS[b];
      this.toasts.push({
        playerId: p.id,
        kind: 'success',
        msg: isSeasonal(b) ? copy.cityEvents.cityStep.its(m.seasonName, m.news) : copy.cityEvents.cityStep.people(m.pop, m.news),
        ...atCity(p),
      });
      if (!isSeasonal(b)) this.announceMilestone(p, copy.cityEvents.cityStep.reachedPeople(m.pop));
    }
    // the buildings its discoveries unlock that waited on its population or the world's research (the spaceport)
    for (const u of this.takeDiscoveryUnlocks(p)) {
      if ((p.grandfathered ?? []).includes(u.tool) || (s.built?.[u.tool] ?? 0) > 0) continue; // they already have one
      this.toasts.push({ playerId: p.id, kind: 'success', msg: u.pop !== undefined ? copy.cityEvents.cityStep.people(u.pop, u.news) : u.news, ...atCity(p) });
    }

    // 6. Random fire outbreak: p = BASE * sqrt(zones/30), capped; bigger cities burn more often.
    // Only while the owner is around (every client message touches lastSeen; pings every 20 s).
    // (No fires at all before the city reaches the fire station milestone.)
    if (this.randomFires && c.rci > 0 && Date.now() - p.lastSeen < FIRE_OWNER_ONLINE_MS && unlockedOf(p).includes('fire')) {
      const pOut = Math.min(FIRE_OUTBREAK_MAX_P, FIRE_OUTBREAK_BASE_P * Math.sqrt(c.rci / 30));
      if (chance(pOut)) this.outbreak(p);
    }
  }

  // -------------------------------------------------------------------------
  // Fire (simplified Micropolis doFire / fireZone). Fire tiles are FIRE..LASTFIRE | ANIMBIT.
  // Each tick, every burning tile may ignite burnable 4-neighbours (BURNBIT, inside a claimed
  // chunk so wildfires never roam the uninhabited world) and may burn out into rubble (trees and
  // parks into dirt). A powered fire station within FIRE_STATION_RANGE halves spread (quarters it
  // with 2+) and makes burn-out much likelier. Fire crosses chunk borders into neighbours' cities.
  // -------------------------------------------------------------------------

  /**
   * On boot, find chunks with fire tiles in saved cities so an interrupted fire keeps burning,
   * and reset every player's stats.fires to the real count (the saved value may be stale).
   */
  private seedFireChunks(): void {
    for (const p of this.players.players.values()) p.stats.fires = 0;
    for (const [key, id] of this.players.claims) {
      const { cx, cy } = parseChunkKey(key);
      const n = this.fireTilesIn(cx, cy).length;
      if (n === 0) continue;
      this.fireChunks.add(this.world.ci(cx, cy));
      const p = this.players.players.get(id);
      if (p) {
        p.stats.fires += n;
        this.burning.add(id);
      }
    }
  }

  /** Tile indices of all fire tiles in a chunk. */
  private fireTilesIn(cx: number, cy: number): number[] {
    const tiles = this.world.tiles;
    const x0 = cx * CHUNK,
      y0 = cy * CHUNK;
    const out: number[] = [];
    for (let dy = 0; dy < CHUNK; dy++) {
      let i = (y0 + dy) * this.world.W + x0;
      for (let dx = 0; dx < CHUNK; dx++, i++) if (isFireTile(tiles[i])) out.push(i);
    }
    return out;
  }

  /**
   * Set tile (x,y) on fire if it is burnable. A tile of a multi-tile building takes the whole
   * building with it (Micropolis fireZone): the footprint turns to rubble, the hit tile burns.
   * Returns false for water, dirt, rubble, fire, a nuclear plant (fire-proof: a fire never melts it down, only an
   * earthquake or a tornado, or bad luck, disasters.ts), a fusion plant or a spaceport (fire-proof too) and anything
   * else without BURNBIT.
   */
  ignite(x: number, y: number): boolean {
    if (!inWorld(x, y, this.world.W, this.world.H)) return false;
    const w = this.world;
    const v = w.get(x, y);
    if ((v & BURNBIT) === 0 || isFireTile(v) || isNuclearTile(v)) return false;
    const kind = isBuildingTile(v) ? w.buildings.at(x, y)?.kind : undefined;
    if (kind === 'fusion' || kind === 'spaceport') return false;
    const i = y * this.world.W + x;
    this.depots.wrecked(x, y);
    if (isBuildingTile(v)) {
      const z = findZoneCenter(w, x, y);
      if (z) clearFootprint(w, z, () => rubbleTile()); // the ignited tile becomes fire below
    } else if (isTree(v)) {
      this.fireToBurnt.add(i);
    } else if (isParkTile(v)) {
      this.fireToDirt.add(i);
    }
    w.set(x, y, fireTile());
    this.freshFires.add(i);
    this.fireChunks.add(this.world.ci(Math.floor(x / CHUNK), Math.floor(y / CHUNK)));
    return true;
  }

  /** Radiation (a meltdown's fallout) within RADIATION_REACH of (x, y)? */
  private radiationNear(x: number, y: number): boolean {
    const R = RADIATION_REACH;
    for (let yy = Math.max(0, y - R); yy <= Math.min(this.world.H - 1, y + R); yy++)
      for (let xx = x - R; xx <= x + R; xx++) if (xx >= 0 && xx < this.world.W && (this.world.tiles[yy * this.world.W + xx] & LOMASK) === RADTILE) return true;
    return false;
  }

  /** Random outbreak in city p: prefer a zone tile or house, else any burnable tile. */
  private outbreak(p: PlayerRecord): void {
    const tiles = this.world.tiles;
    const preferred: number[] = [];
    const other: number[] = [];
    this.forEachChunkTile(p, (i) => {
      const v = tiles[i];
      if ((v & BURNBIT) === 0 || isFireTile(v) || isNuclearTile(v)) return;
      if (isBuildingTile(v) || isHouse(v)) preferred.push(i);
      else other.push(i);
    });
    const pool = preferred.length > 0 ? preferred : other;
    if (pool.length === 0) return;
    const i = pool[randInt(pool.length - 1)];
    const x = i % this.world.W,
      y = (i - x) / this.world.W;
    // Inside a powered fire station's range most outbreaks are caught before they start. With the Venus landers' sensors
    // none starts at all in range of the city's own (nor takes a building that stands partly in range); they are all in
    // the list by now, found in this step of the city.
    const sensors = fireSensors(p.fireLevel ?? 0);
    const z = sensors && isBuildingTile(tiles[i]) ? findZoneCenter(this.world, x, y) : null;
    const near = (s: FireStation): boolean => {
      if (!z) return chebyshev(s.i, x, y, this.world.W) <= s.range;
      const sx = s.i % this.world.W,
        sy = (s.i - sx) / this.world.W;
      return chebyshev(s.i, clamp(sx, z.cx - 1, z.cx + z.w - 2), clamp(sy, z.cy - 1, z.cy + z.h - 2), this.world.W) <= s.range;
    };
    const inReach = this.stations.filter(near);
    if (sensors && inReach.some((s) => this.ownerAt(s.i) === p)) return;
    if (inReach.length > 0 && chance(FIRE_PREVENTED_P)) return;
    if (this.ignite(x, y)) this.toasts.push({ playerId: p.id, kind: 'error', msg: copy.cityEvents.outbreak.fireBlazeBrokeOutIn, at: { x, y } });
  }

  /**
   * Spread and burn out every fire tile in every chunk known to contain fire; update stats.fires.
   * Two phases (collect, then process), and tiles ignited since the last step are only counted, not
   * processed, so every fire burns for at least one full tick. stats.fires counts the tiles still
   * burning after this step, so "The fire is out" arrives with the last rubble tile.
   */
  private fireStep(): void {
    const tiles = this.world.tiles;
    const R = FIRE_COVER_RANGE_MAX;
    const firesByPlayer = new Map<string, number>();
    const countFor = (x: number, y: number, n: number): void => {
      const owner = this.players.ownerOf(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
      if (owner) firesByPlayer.set(owner.id, (firesByPlayer.get(owner.id) ?? 0) + n);
    };
    const trySpread = (x: number, y: number, p: number): void => {
      if (!inWorld(x, y, this.world.W, this.world.H)) return;
      const v = tiles[y * this.world.W + x];
      if ((v & BURNBIT) === 0 || isFireTile(v) || isNuclearTile(v) || !chance(p)) return;
      const owner = this.players.ownerOf(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
      if (!owner) return; // no wildfires on unclaimed land
      if (this.frozen.has(owner.id)) return; // nor into a frozen city (its mayor is away)
      if (!unlockedOf(owner).includes('fire')) return; // nor into a city too small to have fire stations
      if (this.ignite(x, y)) countFor(x, y, 1);
    };
    const now = Date.now();
    for (const [id, until] of this.wildfireUntil) if (until <= now) this.wildfireUntil.delete(id);
    const work: { ci: ChunkIndex; fires: number[] }[] = [];
    for (const ci of this.fireChunks) {
      const { cx, cy } = this.world.coords(ci);
      const all = this.fireTilesIn(cx, cy);
      if (all.length === 0) {
        this.fireChunks.delete(ci);
        continue;
      }
      const fires = all.filter((i) => !this.freshFires.has(i));
      if (fires.length < all.length) countFor(cx * CHUNK, cy * CHUNK, all.length - fires.length);
      if (fires.length > 0) work.push({ ci, fires });
    }
    this.freshFires.clear();
    for (const { ci, fires } of work) {
      const { cx, cy } = this.world.coords(ci);
      const x0 = cx * CHUNK,
        y0 = cy * CHUNK;
      // Powered fire stations close enough to cover any tile of this chunk; none while a wildfire surges there (but
      // with the Venus landers' gear).
      const owner = this.players.ownerOf(cx, cy);
      const surging = !!owner && this.wildfireUntil.has(owner.id);
      const near =
        surging && !wildfireGear(owner.fireLevel ?? 0)
          ? []
          : this.stations.filter((s) => {
              const sx = s.i % this.world.W,
                sy = (s.i - sx) / this.world.W;
              return sx >= x0 - R && sx < x0 + CHUNK + R && sy >= y0 - R && sy < y0 + CHUNK + R;
            });
      let surviving = 0;
      for (const i of fires) {
        const x = i % this.world.W,
          y = (i - x) / this.world.W;
        let cover = 0;
        for (const s of near) {
          const sx = s.i % this.world.W,
            sy = (s.i - sx) / this.world.W;
          if (Math.max(Math.abs(sx - x), Math.abs(sy - y)) <= s.range) cover++;
        }
        const surge = surging && cover === 0; // (covered in a surge: by stations with the gear)
        const spreadP = surge ? WILDFIRE_SPREAD_P : cover >= 2 ? FIRE_SPREAD_P / 4 : cover === 1 ? FIRE_SPREAD_P / 2 : FIRE_SPREAD_P;
        trySpread(x, y - 1, spreadP);
        trySpread(x + 1, y, spreadP);
        trySpread(x, y + 1, spreadP);
        trySpread(x - 1, y, spreadP);
        if (chance(surge ? WILDFIRE_BURNOUT_P : cover > 0 ? FIRE_BURNOUT_P_COVERED : FIRE_BURNOUT_P)) {
          this.burnOut(x, y);
        } else {
          surviving++;
        }
      }
      if (surviving > 0) countFor(x0, y0, surviving);
    }
    for (const [id, n] of firesByPlayer) {
      const p = this.players.players.get(id);
      if (p) p.stats.fires = n;
      this.burning.add(id);
    }
    for (const id of [...this.burning]) {
      if (firesByPlayer.has(id)) continue;
      this.burning.delete(id);
      const p = this.players.players.get(id);
      if (!p) continue;
      p.stats.fires = 0;
      this.toasts.push({ playerId: id, kind: 'success', msg: copy.cityEvents.fireStep.fireOut, passing: true });
    }
  }

  /** The fire on tile (x, y) is out: rubble is left, or burnt woods, or bare ground where a park was. */
  private burnOut(x: number, y: number): void {
    const i = y * this.world.W + x;
    const toDirt = this.fireToDirt.delete(i),
      toBurnt = this.fireToBurnt.delete(i);
    this.world.set(x, y, toBurnt ? (BURNTBASE + randInt(LASTBURNT - BURNTBASE)) | BULLBIT : toDirt ? DIRT : rubbleTile());
  }

  /** The fire helicopters, on to what still burns in the cities that have them (a frozen city's stay home). */
  private sendHelis(): void {
    const cities = new Map<string, { id: string; fires: number[]; bases: number[] }>();
    for (const ci of this.fireChunks) {
      const { cx, cy } = this.world.coords(ci);
      const owner = this.players.ownerOf(cx, cy);
      if (!owner || this.frozen.has(owner.id) || !fireHelicopters(owner.fireLevel ?? 0)) continue;
      const fires = this.fireTilesIn(cx, cy);
      if (!fires.length) continue;
      const c = cities.get(owner.id);
      if (c) c.fires.push(...fires);
      else cities.set(owner.id, { id: owner.id, fires, bases: [] });
    }
    if (cities.size)
      for (const i of this.heliBases) {
        const owner = this.players.ownerOf(Math.floor((i % this.world.W) / CHUNK), Math.floor(i / this.world.W / CHUNK));
        if (owner) cities.get(owner.id)?.bases.push(i);
      }
    this.helis.send(this.tickCount, Date.now(), [...cities.values()]);
  }

  // -------------------------------------------------------------------------
  // Routes (config routeCheck): Micropolis' makeTraffic asks whether a zone's people can get where they need to go;
  // this answers it with a search instead of a random drive. A zone needs a road or rail tile touching it (on one of
  // the 12 tiles along its sides), and within ROUTE_BUDGET of road from there (a rail tile costs RAIL_ROUTE_COST of
  // one, so rail goes four times as far; road and rail connect where they touch or cross) a zone of the kind it needs,
  // right beside the road or track: homes need jobs (shops, industry, or almost any other building: routes.ts
  // isJobsTile), shops and industry need homes. Routes may run through other mayors' cities. Each zone is checked every routeCheckEvery ticks (staggered); one
  // with no road or rail is unserviced at once, one with no route only after ROUTE_FAILS_TO_DECLINE checks in a row.
  // -------------------------------------------------------------------------
  /** per zone centre (world index): its last route (null: not checked yet), failed checks in a row, and when */
  private readonly routes = new Map<number, { result: RouteResult | null; fails: number; at: number }>();

  /** per building centre (world index) without power: since when (tick), and when last seen so */
  private readonly unpoweredSince = new Map<number, { since: number; seen: number }>();

  /** Forget the buildings without power no city step has seen for a month (gone, or their city frozen). */
  private pruneUnpowered(): void {
    if (this.tickCount % STEPS_PER_MONTH !== 0) return;
    for (const [i, u] of this.unpoweredSince) if (this.tickCount - u.seen > STEPS_PER_MONTH) this.unpoweredSince.delete(i);
  }

  /** Forget routes and trip modes no zone has asked about for two intervals (zones gone, cities frozen), so the caches
   *  stay bounded. */
  private pruneRoutes(): void {
    const every = Math.max(1, Math.round(config.routeCheckEvery));
    if (this.tickCount % every !== 0) return;
    for (const [k, e] of this.tripModes) if (this.tickCount - e.at > 2 * every) this.tripModes.delete(k);
    if (!config.routeCheck) {
      this.routes.clear();
      return;
    }
    for (const [i, r] of this.routes) if (this.tickCount - r.at > 2 * every) this.routes.delete(i);
  }

  /** each city's coal load (0..1): what its coal plants burn of what they could, from the last power scan (dispatch,
   *  settleGrid), a frozen city's too; a monument keeps its last. A city not yet measured counts at COAL_REF_LOAD. */
  private readonly coalLoad = new Map<string, number>();
  private readonly coalUseNext = new Map<string, { cap: number; out: number }>();
  coalLoadOf(p: PlayerRecord | string): number {
    return this.coalLoad.get(typeof p === 'string' ? p : p.id) ?? COAL_REF_LOAD;
  }
  /** Climate survey: a coal plant in plot `key` counts as this many plants at the reference load (its city's load). */
  private readonly coalWeight = (key: string): number => {
    const { cx, cy } = parseChunkKey(key);
    const owner = this.players.ownerOf(cx, cy);
    return (owner ? this.coalLoadOf(owner) : COAL_REF_LOAD) / COAL_REF_LOAD;
  };

  /** per zone centre (world index): how its trips are made (tripMode), and when that was checked */
  private readonly tripModes = new Map<number, { mode: TripMode; at: number }>();
  /** this city step's share of bike-able trips made by bike (BIKE_SHARE in today's weather) */
  private bikeShare = BIKE_SHARE;

  /** How the trips of the zone centred at (x, y) are made (findTripMode). Checked as often as routes, route check or
   *  not; a new zone goes by car until its first check. */
  private tripMode(i: number, x: number, y: number, kind: 'res' | 'com' | 'ind'): TripMode {
    const every = Math.max(1, Math.round(config.routeCheckEvery));
    let t = this.tripModes.get(i);
    if (!t) {
      t = { mode: 'car', at: this.tickCount - every + 1 + (i % every) };
      this.tripModes.set(i, t);
    }
    if (this.tickCount - t.at >= every) {
      t.mode = this.findTripMode(x, y, kind);
      t.at = this.tickCount;
    }
    return t.mode;
  }

  /** How the trips of the zone centred at (x, y) can be made: on foot when jobs or homes are WALK_TRIP_MAX road tiles
   *  away or less (any road, one touching the zone to start), by bike within BIKE_TRIP_MAX along roads with bike lanes
   *  only, else by car (shared findRoute each time). */
  findTripMode(x: number, y: number, kind: RouteZone): TripMode {
    const get = (tx: number, ty: number): number => this.world.get(tx, ty);
    const onFoot = (v: number): boolean => isRoad(v) || isLevelCrossing(v);
    const onBike = (v: number): boolean => isBikeRoad(v) || isLevelCrossing(v);
    if (findRoute(get, x, y, kind, { way: onFoot, budget: WALK_TRIP_MAX, w: this.world.W, h: this.world.H, buildingAt: this.buildingKindAt }) === 'ok')
      return 'walk';
    if (findRoute(get, x, y, kind, { way: onBike, budget: BIKE_TRIP_MAX, w: this.world.W, h: this.world.H, buildingAt: this.buildingKindAt }) === 'ok')
      return 'bike';
    return 'car';
  }

  /** Is the zone centred at (x, y) (world index i) served: power aside, can its people get to work or to customers? */
  private routeAccess(i: number, x: number, y: number, kind: 'res' | 'com' | 'ind'): boolean {
    const every = Math.max(1, Math.round(config.routeCheckEvery));
    let r = this.routes.get(i);
    if (!r) {
      // a zone seen for the first time (a new zone, or every zone after a restart) gets the benefit of the doubt
      // until its first check, some time in the next interval, so a whole world's zones aren't checked on one tick
      r = { result: null, fails: 0, at: this.tickCount - every + 1 + (i % every) };
      this.routes.set(i, r);
    }
    if (this.tickCount - r.at >= every) {
      const result = this.findRoute(x, y, kind);
      r.fails = result === 'ok' ? 0 : r.fails + 1;
      r.result = result;
      r.at = this.tickCount;
    }
    return this.routeOk(i);
  }
  /** Does the zone centred at tile i count as having a route, by its last check (a zone not checked yet does)? */
  private routeOk(i: number): boolean {
    const r = this.routes.get(i);
    return !r || (r.result !== 'noRoad' && r.fails < ROUTE_FAILS_TO_DECLINE);
  }

  /** the kind of custom building covering (x, y), for findRoute (its JOB_BUILDINGS) */
  private readonly buildingKindAt = (x: number, y: number): string | undefined => this.world.buildings.at(x, y)?.kind;

  /** The route from the zone centred at (x, y) (shared findRoute). */
  findRoute(x: number, y: number, kind: RouteZone): RouteResult {
    return findRoute((tx, ty) => this.world.get(tx, ty), x, y, kind, { w: this.world.W, h: this.world.H, buildingAt: this.buildingKindAt });
  }

  /** For Query: how the zone at (x, y) is doing for routes, while the route check is on (undefined otherwise). */
  routeStatus(x: number, y: number): 'ok' | 'noRoad' | 'noJobs' | 'noHomes' | undefined {
    if (!config.routeCheck) return undefined;
    const z = findZoneCenter(this.world, x, y);
    if (!z) return undefined;
    const kind = zoneKind(this.world.get(z.cx, z.cy));
    if (kind !== 'res' && kind !== 'com' && kind !== 'ind') return undefined;
    const result = this.routes.get(z.cy * this.world.W + z.cx)?.result ?? this.findRoute(z.cx, z.cy, kind);
    if (result === 'ok') return 'ok';
    if (result === 'noRoad') return 'noRoad';
    return kind === 'res' ? 'noJobs' : 'noHomes';
  }

  /** For Query: does the route from the zone at (x, y) ride a train on the way (findRoute's `out.rail`, now)? */
  routeByTrain(x: number, y: number): boolean {
    const z = findZoneCenter(this.world, x, y);
    if (!z) return false;
    const kind = zoneKind(this.world.get(z.cx, z.cy));
    if (kind !== 'res' && kind !== 'com' && kind !== 'ind') return false;
    const out = { rail: false };
    return (
      findRoute((tx, ty) => this.world.get(tx, ty), z.cx, z.cy, kind, { out, w: this.world.W, h: this.world.H, buildingAt: this.buildingKindAt }) === 'ok' &&
      out.rail
    );
  }

  /** For Query: how the trips of the zone at (x, y) are made, now (findTripMode); undefined off a zone. */
  routeMode(x: number, y: number): TripMode | undefined {
    const z = findZoneCenter(this.world, x, y);
    if (!z) return undefined;
    const kind = zoneKind(this.world.get(z.cx, z.cy));
    return kind === 'res' || kind === 'com' || kind === 'ind' ? this.findTripMode(z.cx, z.cy, kind) : undefined;
  }

  /** Road or rail within the 7x7 box around a zone centre (Micropolis lets rail connect zones too). */
  private hasRoadAccess(x: number, y: number): boolean {
    const w = this.world;
    for (let dy = -3; dy <= 3; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= this.world.H) continue;
      for (let dx = -3; dx <= 3; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= this.world.W) continue;
        if (transportLike(w.get(xx, yy))) return true;
      }
    }
    return false;
  }

  /** Grow (true) / shrink (false) / nothing (null) decision shared by all zone kinds. */
  private decide(serviced: boolean, demand: number, growP: number, x: number, y: number): boolean | null {
    if (this.zonesHeld) return null;
    if (!serviced) return chance(NO_SERVICE_SHRINK_P) ? false : null;
    // next to a launch pad nobody wants to live or work: no growth, and it empties as at strongly negative demand
    if (this.spaceports.length && this.spaceports.some((o) => chebyshev(o, x, y, this.world.W) <= SPACEPORT_DANGER_RANGE))
      return chance(NEG_DEMAND_SHRINK_P) ? false : null;
    // At zero/negative demand allow a trickle of growth (10% of ticks act as if demand were 0.1).
    const d = demand > 0 ? demand : chance(0.1) ? 0.1 : 0;
    if (d > 0) return chance(growP * d) ? true : null;
    if (demand <= -0.5) return chance(NEG_DEMAND_SHRINK_P) ? false : null;
    return null;
  }

  /**
   * Land value 0..3 (cheap heuristic standing in for Micropolis' land-value map):
   * +1 nearby park/woods/water (7x7), +1 no industry within 12 tiles, +1 commerce within 8 tiles.
   * A city below SMOG_FROM_PEAK feels no industry or smog.
   */
  private landValue(x: number, y: number): number {
    const w = this.world;
    const smog = this.curPeak >= SMOG_FROM_PEAK;
    let value = 0;
    outer: for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const xx = x + dx,
          yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= this.world.W || yy >= this.world.H) continue;
        const v = w.get(xx, yy);
        const id = v & LOMASK;
        if (isTree(v) || isWater(v) || (id >= 40 && id <= 43)) {
          value++;
          break outer;
        }
      }
    }
    let industry = false,
      commerce = false,
      bikes = false;
    let pollution = 0;
    for (let dy = -12; dy <= 12; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= this.world.H) continue;
      for (let dx = -12; dx <= 12; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= this.world.W) continue;
        const v = w.get(xx, yy);
        if (isIndZone(v)) industry = true;
        if (!commerce && Math.abs(dx) <= 8 && Math.abs(dy) <= 8 && isComZone(v)) commerce = true;
        if (!bikes && Math.abs(dx) <= BIKE_LAND_VALUE_RANGE && Math.abs(dy) <= BIKE_LAND_VALUE_RANGE && isBikeRoad(v)) bikes = true;
        const src = smog ? pollutionSource(v) : null;
        if (src) pollution += pollutionAt(src, Math.max(Math.abs(dx), Math.abs(dy)));
      }
    }
    if (!industry || !smog) value++;
    if (commerce) value++;
    if (bikes) value++; // a road with bike lanes nearby
    if (pollution >= POLLUTION_HIGH) value--; // smog: coal plants, factories, heavy traffic, airports, seaports
    if (pollution >= POLLUTION_SEVERE) value--; // heavy smog, close to a coal plant
    if (this.schools.some((sc) => chebyshev(sc, x, y, this.world.W) <= SCHOOL_RANGE)) value++; // a powered school nearby
    if (this.universities.some((u) => chebyshev(u, x, y, this.world.W) <= UNIVERSITY_RANGE)) value++; // a powered university nearby
    if (this.xmasTrees.some((t) => chebyshev(t, x, y, this.world.W) <= CHRISTMAS_TREE_RANGE)) value++; // a lit Christmas tree nearby
    if (this.observatories.some((o) => chebyshev(o, x, y, this.world.W) <= OBSERVATORY_RANGE)) value++; // a powered observatory nearby
    if (this.museums.some((o) => chebyshev(o, x, y, this.world.W) <= MUSEUM_RANGE)) value++; // a powered Moon rock museum nearby
    if (this.spaceports.some((o) => chebyshev(o, x, y, this.world.W) <= SPACEPORT_NOISE_RANGE)) value -= 2; // launch noise
    // High crime (crime.ts) hurts lots outside the reach of a powered police station: one step, two when severe.
    const loss = crimeLandValueLoss(this.curCrime);
    if (loss && !this.policeCovers(x, y)) value -= loss;
    // per-lot jitter so a street of identical conditions still shows different buildings
    const h = lotHash(x, y, 1);
    if (h < 0.25) value--;
    else if (h > 0.75) value++;
    return clamp(value, 0, 3);
  }

  /** Pollution at (x,y) from every source within POLLUTION_MAX_RADIUS (shared formula, as in the overlay). */
  private smogAt(x: number, y: number): number {
    const w = this.world,
      R = POLLUTION_MAX_RADIUS;
    let p = 0;
    for (let dy = -R; dy <= R; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= this.world.H) continue;
      for (let dx = -R; dx <= R; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= this.world.W) continue;
        const src = pollutionSource(w.get(xx, yy));
        if (src) p += pollutionAt(src, Math.max(Math.abs(dx), Math.abs(dy)));
      }
    }
    return p;
  }

  /** Is there a school for the home at (x,y): a powered elementary school or university nearby (facilities.ts)? */
  private schoolNear(x: number, y: number): boolean {
    const W = this.world.W;
    return this.schools.some((sc) => chebyshev(sc, x, y, W) <= SCHOOL_RANGE) || this.universities.some((u) => chebyshev(u, x, y, W) <= UNIVERSITY_SCHOOL_RANGE);
  }

  /** A park, standing woods or water within PARK_REACH of (x, y): what residents expect near home (facilities.ts). */
  private parkNear(x: number, y: number): boolean {
    const w = this.world;
    for (let yy = Math.max(0, y - PARK_REACH); yy <= Math.min(w.H - 1, y + PARK_REACH); yy++)
      for (let xx = Math.max(0, x - PARK_REACH); xx <= Math.min(w.W - 1, x + PARK_REACH); xx++) {
        const v = w.get(xx, yy);
        if (isParkLike(v) || (isCustomTile(v) && PARK_BUILDINGS.has(w.buildings.at(xx, yy)?.kind ?? ''))) return true;
      }
    return false;
  }

  /** Facilities news for the mayor (facilities.ts): a warning before each expectation, word when it starts, and now
   *  and then a complaint while many homes go without. Counts the game months past the first threshold. */
  private facilityNews(p: PlayerRecord, peak: number, school: number, park: number, schoolStrength: number, parkStrength: number, newMonth: boolean): void {
    const told = (p.announced ??= []);
    const say = (id: string, msg: string): void => {
      if (told.includes(id)) return;
      told.push(id);
      this.toasts.push({ playerId: p.id, kind: 'info', msg });
    };
    const pct = (share: number): string => `${Math.round(share * 100)}%`;
    const PARK_TEXT = copy.cityEvents.facilityNews.park(PARK_REACH),
      SCHOOL_TEXT = copy.cityEvents.facilityNews.poweredSchoolNearHome(SCHOOL_RANGE, UNIVERSITY_SCHOOL_RANGE);
    if (peak < PARKS_FROM) say('facilities:parks-soon', copy.cityEvents.facilityNews.parkSoon(PARKS_FROM, PARK_TEXT));
    else say('facilities:parks', copy.cityEvents.facilityNews.yourResidentsNowExpectHome(PARK_TEXT, pct(park)));
    if (peak >= SCHOOLS_FROM - FACILITY_WARN_AHEAD && peak < SCHOOLS_FROM)
      say('facilities:schools-soon', copy.cityEvents.facilityNews.schoolSoon(SCHOOLS_FROM, SCHOOL_TEXT));
    else if (peak >= SCHOOLS_FROM) say('facilities:schools', copy.cityEvents.facilityNews.yourResidentsNowExpect(SCHOOL_TEXT, pct(school)));
    if (!newMonth || peak < PARKS_FROM) return;
    p.facilityMonths = (p.facilityMonths ?? 0) + 1;
    if (p.facilityMonths % FACILITY_NAG_MONTHS !== 0) return;
    // the worse of the two, if residents feel it
    const gaps = [
      { what: 'school', share: school, strength: schoolStrength },
      { what: copy.cityEvents.facilityNews.parkWoodsOrWater, share: park, strength: parkStrength },
    ].filter((g) => g.strength > 0 && 1 - g.share > FACILITY_SHOW_WITHOUT);
    const worst = gaps.sort((a, b) => a.share - b.share)[0];
    if (worst) this.toasts.push({ playerId: p.id, kind: 'info', msg: copy.cityEvents.facilityNews.residentsComplain(inTen(1 - worst.share), worst.what) });
  }

  /** Word for the mayor, once, when crime first bites (crime.ts). */
  private crimeNews(p: PlayerRecord): void {
    const told = (p.announced ??= []);
    if (told.includes('crime:bites')) return;
    told.push('crime:bites');
    this.toasts.push({
      playerId: p.id,
      kind: 'info',
      msg: copy.cityEvents.crimeNews.crimeHurtingYourCity,
    });
  }

  /** How a city's residents' expectations (facilities.ts) bite now: whether its homes are judged at all, each
   *  expectation's strength, and whether the city covered enough of its homes last step to hold none back. */
  private facilitiesOf(p: PlayerRecord): { judge: boolean; parkStrength: number; schoolStrength: number; schoolsMet: boolean; parksMet: boolean } {
    const peak = p.peakPop ?? 0;
    const grace = Math.min(1, (p.facilityMonths ?? 0) / FACILITY_GRACE_MONTHS);
    const covered = p.stats.facilities;
    return {
      judge: peak >= PARKS_FROM - FACILITY_WARN_AHEAD,
      parkStrength: facilityStrength(peak, PARKS_FROM) * grace,
      schoolStrength: facilityStrength(peak, SCHOOLS_FROM) * grace,
      schoolsMet: (covered?.school ?? 0) >= FACILITY_ENOUGH,
      parksMet: (covered?.park ?? 0) >= FACILITY_ENOUGH,
    };
  }

  /** For Query: why the zone at (x, y) isn't growing now (`stuck`), and why it is shrinking, by the checks its step
   *  makes (decide, stepRes, the monthly decline in cityStep), worked out for this one lot. Undefined off a city's zone. */
  zoneGrowth(x: number, y: number): QueryInfo['growth'] {
    const w = this.world;
    const z = findZoneCenter(w, x, y);
    if (!z) return undefined;
    const v = w.get(z.cx, z.cy),
      kind = zoneKind(v);
    if (kind !== 'res' && kind !== 'com' && kind !== 'ind') return undefined;
    const p = this.players.ownerOf(Math.floor(z.cx / CHUNK), Math.floor(z.cy / CHUNK));
    if (!p) return undefined;
    const i = z.cy * w.W + z.cx,
      id = v & LOMASK;
    const stuck: ZoneWhy[] = [],
      shrink: ZoneWhy[] = [];
    // a tripped grid holds every zone (decide)
    if (this.gridOut.has(p.id)) return { stuck: ['gridDown'], shrink };
    // not served (decide): nobody moves in, and the lot empties
    if ((v & PWRBIT) === 0) stuck.push('noPower');
    if (!(config.routeCheck ? this.routeOk(i) : this.hasRoadAccess(z.cx, z.cy))) stuck.push(config.routeCheck ? 'noRoute' : 'noRoad');
    if (this.radiated.has(p.id) && this.radiationNear(z.cx, z.cy)) stuck.push('radiation');
    if (stuck.length) return { stuck, shrink: stuck.slice() };
    if (this.spaceports.length && this.spaceports.some((o) => chebyshev(o, z.cx, z.cy, w.W) <= SPACEPORT_DANGER_RANGE))
      return { stuck: ['launchPad'], shrink: ['launchPad'] };
    const demand = p.stats.demand?.[kind === 'res' ? 'r' : kind === 'com' ? 'c' : 'i'] ?? 0;
    let full = false;
    if (kind === 'res' && id !== FREEZ) {
      const density = Math.floor((id - RZB) / 9) % 4;
      const f = this.facilitiesOf(p),
        peak = p.peakPop ?? 0;
      const noSchool = f.schoolStrength > 0 && !(f.judge && this.schoolNear(z.cx, z.cy)) && !f.schoolsMet,
        parkCap = resDeclineStrength(peak) > 0 && f.parkStrength > 0 && !(f.judge && this.parkNear(z.cx, z.cy));
      const smogCap = peak >= SMOG_FROM_PEAK ? this.smogCapFor(this.smogAt(z.cx, z.cy)) : 3;
      full = density >= maxDensity('res', z.cx, z.cy);
      if (full) stuck.push('full');
      else {
        if (density >= smogCap) stuck.push('smog');
        if (noSchool && density >= FACILITY_SCHOOL_CAP) stuck.push('noSchool');
        if (parkCap && density >= FACILITY_PARK_CAP) stuck.push('noPark');
      }
      if (resDeclineStrength(peak) > 0) {
        if (density > smogCap) shrink.push('smog');
        if (noSchool && density > FACILITY_SCHOOL_CAP) shrink.push('noSchool');
        if (parkCap && density > FACILITY_PARK_CAP) shrink.push('noPark');
      }
    } else if (kind === 'com' && id !== COMCLR) {
      full = Math.floor((id - CZB) / 9) % 5 >= maxDensity('com', z.cx, z.cy);
      if (full) stuck.push('full');
    } else if (kind === 'ind' && id !== INDCLR) {
      full = Math.floor((id - IZB) / 9) % 4 >= maxDensity('ind', z.cx, z.cy);
      if (full) stuck.push('full');
    }
    // (at zero demand or less, only now and then a trickle; strongly negative, lots empty)
    if (!full && demand <= 0) stuck.push('lowDemand');
    if (demand <= -0.5) shrink.push('lowDemand');
    return { stuck, shrink };
  }

  /** Smog caps how tall homes grow: one step in smog, none in heavy smog (not in a small city). Taller ones already
   *  there come down to it over the years (RES_DECLINE_YEARS, in cityStep). */
  private resSmogCap(x: number, y: number): number {
    if (this.curPeak < SMOG_FROM_PEAK) return 3;
    return this.smogCapFor(this.smogAt(x, y));
  }
  /** The density cap (0..3) for homes at smog level `p` (smogAt). */
  private smogCapFor(p: number): number {
    return p >= POLLUTION_SEVERE ? 0 : p >= POLLUTION_HIGH ? 1 : 3;
  }

  /** Is (x,y) within reach (Chebyshev) of a police station that was powered last tick? A university doubles the reach. */
  private policeCovers(x: number, y: number): boolean {
    for (let k = 0; k < this.police.length; k++) if (chebyshev(this.police[k], x, y, this.world.W) <= this.policeRange[k]) return true;
    return false;
  }

  // -------------------------------------------------------------------------
  // Traffic (simplified Micropolis makeTraffic). Every serviced R/C/I zone sends one drive per tick: a
  // random walk of up to TRAFFIC_MAX_STEPS along roads (no U-turns except at dead ends) that adds
  // TRAFFIC_ADD to each road tile it crosses. Density lives in per-chunk Uint8Arrays for claimed chunks
  // only; every tick it decays by TRAFFIC_DECAY and road tiles are redrawn as plain/light/heavy pieces
  // (traffic tiles carry ANIMBIT; the client steps them through ANI_TILE). Destinations are ignored.
  // -------------------------------------------------------------------------

  /** Add TRAFFIC_ADD (saturating) to the density of road tile (x,y) if its chunk is claimed (maps are created lazily). */
  /** Is tile i a fusion plant's centre? */
  private isFusion(i: number, v: number): boolean {
    return (v & LOMASK) === CUSTOMCENTRE && this.world.buildings.at(i % this.world.W, Math.floor(i / this.world.W))?.kind === 'fusion';
  }
  /** Is tile i a power plant's centre: a tile plant, or a solar farm or wind turbine on the custom layer? */
  private isPlant(i: number, v: number): boolean {
    if (isPlantCenter(v)) return true;
    if ((v & ZONEBIT) === 0 || (v & LOMASK) !== CUSTOMCENTRE) return false;
    const kind = this.world.buildings.at(i % this.world.W, Math.floor(i / this.world.W))?.kind;
    return kind === 'solar' || kind === 'windturbine' || kind === 'tidal' || kind === 'fusion';
  }

  /**
   * Helium 3, before the power scan: each city's fusion plants burn FUSION_BURN_KG_DAY a real day each from its own
   * stock (PlayerRecord.goods: flown home from its Moon base, or bought), and make power only as far as they got it
   * (fusionFuel): none once it's gone. A frozen city (mayor away) burns too: its plants run on, using its
   * stock, as the Moon bases do. (Bounded: a city's stock never grows past what a container terminal holds.)
   */
  private he3Step(cities: PlayerRecord[], now: number): void {
    const dt = this.lastHe3At > 0 ? Math.min(60_000, Math.max(0, now - this.lastHe3At)) : 0; // (after a long pause: a minute's)
    this.lastHe3At = now;
    const plants = new Map<string, number>();
    for (const b of this.world.buildings.list()) {
      if (b.kind !== 'fusion') continue;
      const owner = this.players.ownerOf(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK));
      if (owner) plants.set(owner.id, (plants.get(owner.id) ?? 0) + 1);
    }
    this.fusionFuel.clear();
    const burnEach = (FUSION_BURN_KG_DAY * dt) / 86_400_000;
    for (const p of cities) {
      const n = plants.get(p.id) ?? 0,
        burn = n * burnEach,
        had = p.goods?.he3 ?? 0;
      // (one with helium 3, or with a plant on a plot it took over, has the milestone that unlocks them: no news)
      if (!p.helium3 && (n > 0 || had > 0)) {
        p.helium3 = true;
        refreshMilestoneStats(p);
        this.players.dirty = true;
      }
      const fuel = n === 0 ? 0 : burn > 0 ? Math.min(1, had / burn) : had > 0 ? 1 : 0;
      this.fusionFuel.set(p.id, fuel);
      const left = Math.min(GOODS.he3.terminalMax, Math.max(0, had - burn));
      if (had !== left) {
        p.goods = addGood(p.goods, 'he3', left - had);
        this.players.dirty = true;
      }
      const kg = p.goods?.he3 ?? 0;
      p.stats.he3 = n > 0 || kg > 0 ? { kg: Math.round(kg * 1e6) / 1e6, plants: n, fuel: round4(fuel) } : undefined;
      // news when its plants run dry (again only after they had some)
      if (n > 0 && burn > 0 && had === 0) {
        if (!this.he3Out.has(p.id)) {
          this.he3Out.add(p.id);
          this.toasts.push({
            playerId: p.id,
            kind: 'error',
            msg: copy.cityEvents.he3Step.yourFusionPlantPlantsOut(n),
          });
        }
      } else if (fuel > 0) this.he3Out.delete(p.id);
    }
  }

  /** The sun's position, recomputed at most once a minute. */
  private sun = { at: -Infinity, sub: subsolarPoint(0) };
  private subsolar(now: number): { lat: number; lon: number } {
    if (now - this.sun.at >= 60_000) this.sun = { at: now, sub: subsolarPoint(now) };
    return this.sun.sub;
  }
  /** The sun's height at a tile now, degrees (below 0: night). */
  sunAt(x: number, y: number): number {
    const lat = 90 - (y / this.world.H) * 180,
      lon = (x / this.world.W) * 360 - 180;
    return this.weather?.override?.sun ?? sunElevation(lat, lon, this.subsolar(Date.now()));
  }

  /** What the plant centred at tile i makes right now, MW: coal and nuclear always the same, wind and solar from the
   *  weather there (weatherpower.ts), tidal from the Moon (tides.ts). */
  plantOutput(i: number, v: number): number {
    const id = v & LOMASK;
    if (id === POWERPLANT) return COAL_POWER;
    if (id === NUCLEAR) return NUCLEAR_POWER;
    const x = i % this.world.W,
      y = Math.floor(i / this.world.W);
    const w = this.weather?.at(x, y, this.world.W, this.world.H) ?? null;
    if (id === WINDFARM) return Math.round(WIND_PEAK * (w ? windShare(w.wind, false) : WIND_TYPICAL_SHARE));
    if (id === OFFSHORE) return Math.round(OFFSHORE_PEAK * (w ? windShare(w.wind, true) : OFFSHORE_TYPICAL_SHARE));
    if (id === CUSTOMCENTRE && this.world.buildings.at(x, y)?.kind === 'windturbine')
      return Math.round(WIND_TURBINE_PEAK * (w ? windShare(w.wind, false) : WIND_TYPICAL_SHARE));
    if (id === CUSTOMCENTRE && this.world.buildings.at(x, y)?.kind === 'fusion') {
      // as much of its helium 3 burn as its city got this tick (he3Step)
      const owner = this.ownerAt(i);
      return owner ? Math.round(FUSION_POWER * (this.fusionFuel.get(owner.id) ?? 0)) : 0;
    }
    if (id === CUSTOMCENTRE && this.world.buildings.at(x, y)?.kind === 'tidal') {
      // the real tides (tides.ts), on the open sea only: lakes have none
      if (!this.shipping.touchesOcean(Math.floor(x / CHUNK), Math.floor(y / CHUNK))) return 0;
      const lat = 90 - (y / this.world.H) * 180,
        lon = (x / this.world.W) * 360 - 180;
      return Math.round(TIDAL_PEAK * tideShare(lat, lon, Date.now()));
    }
    if (id === CUSTOMCENTRE && this.world.buildings.at(x, y)?.kind === 'solar') {
      return Math.round(SOLAR_PEAK * solarShare(this.sunAt(x, y), w ? w.cloud : TYPICAL_CLOUD));
    }
    return 0;
  }

  /** The power plant centred at (x, y): what it makes now (coal: what its city's grid draws of it) and at most. Null
   *  where there is no plant; nothing made on unclaimed land. */
  plantPower(x: number, y: number): QueryInfo['power'] | null {
    if (!inWorld(x, y, this.world.W, this.world.H)) return null;
    const i = y * this.world.W + x,
      v = this.world.tiles[i];
    if (!this.isPlant(i, v)) return null;
    const id = v & LOMASK,
      kind = id === CUSTOMCENTRE ? this.world.buildings.at(x, y)?.kind : undefined;
    const max =
      id === POWERPLANT
        ? COAL_POWER
        : id === NUCLEAR
          ? NUCLEAR_POWER
          : id === WINDFARM
            ? WIND_PEAK
            : id === OFFSHORE
              ? OFFSHORE_PEAK
              : kind === 'windturbine'
                ? WIND_TURBINE_PEAK
                : kind === 'tidal'
                  ? TIDAL_PEAK
                  : kind === 'fusion'
                    ? FUSION_POWER
                    : SOLAR_PEAK;
    const owner = this.ownerAt(i);
    if (!owner) return { now: 0, max };
    const now = id === POWERPLANT ? Math.round(COAL_POWER * this.coalLoadOf(owner)) : this.plantOutput(i, v);
    return kind === 'fusion' && owner.stats.he3 ? { now, max, he3: owner.stats.he3 } : { now, max };
  }

  /** Dev hook (DEV_HOOKS=1): add `amount` traffic density to road tile (x,y). Returns false off-road / unclaimed. */
  devTraffic(x: number, y: number, amount: number): boolean {
    if (!isRoad(this.world.get(x, y))) return false;
    const n = Math.ceil(amount / TRAFFIC_ADD);
    for (let i = 0; i < n; i++) this.addDensity(x, y);
    return this.lastDensityArr !== null;
  }

  private addDensity(x: number, y: number): void {
    const cx = Math.floor(x / CHUNK),
      cy = Math.floor(y / CHUNK);
    const ci = this.world.ci(cx, cy);
    let arr: Uint8Array | null | undefined;
    if (ci === this.lastDensityChunk) arr = this.lastDensityArr; // consecutive steps mostly stay in one chunk
    else {
      arr = this.density.get(ci);
      if (!arr) {
        if (this.players.ownerOf(cx, cy)) {
          arr = new Uint8Array(CHUNK * CHUNK);
          this.density.set(ci, arr);
        } else arr = null; // unclaimed land: no map
      }
      this.lastDensityChunk = ci;
      this.lastDensityArr = arr;
    }
    if (!arr) return;
    const k = (y - cy * CHUNK) * CHUNK + (x - cx * CHUNK);
    arr[k] = Math.min(255, arr[k] + this.trafficAdd);
  }
  private lastDensityChunk = -1;
  /** density a drive adds per road tile in the city being stepped (more on snowy roads) */
  private trafficAdd = TRAFFIC_ADD;
  private lastDensityArr: Uint8Array | null = null;

  /** One drive from a road tile next to the 3x3 zone centred at (x,y). */
  /**
   * Odds that a serviced zone makes a road trip this tick: bigger buildings make more trips
   * (houses ~0.1, full residential 0.2..0.5, commerce/industry 0.1..0.5), and rail within
   * TRAFFIC_RAIL_REACH tiles carries TRAFFIC_RAIL_SHARE of them instead of the road.
   */
  private tripChance(x: number, y: number, v: number, kind: string, mode: TripMode = 'car'): number {
    // `mode` (tripMode): a zone that walks adds no traffic; one that can bike, this.bikeShare of its trips off the road
    if (mode === 'walk') return 0;
    const id = v & LOMASK;
    let p: number;
    if (kind === 'res') p = id === FREEZ ? 0.1 : resZonePop(id) / 80;
    else if (kind === 'com') p = id === COMCLR ? 0 : comZonePop(id) / 10;
    else p = id === INDCLR ? 0 : indZonePop(id) / 8;
    if (p > 0 && this.railServedAt(x, y)) p *= 1 - TRAFFIC_RAIL_SHARE;
    if (p > 0 && mode === 'bike') p *= 1 - this.bikeShare;
    return p;
  }

  /** A zone centred at (x, y) is rail-served: track within TRAFFIC_RAIL_REACH, or a powered Grand Central near. */
  private readonly railServedAt = (x: number, y: number): boolean =>
    this.railNear(x, y) || this.grandCentrals.some((g) => chebyshev(g, x, y, this.world.W) <= GRAND_CENTRAL_RANGE);
  private readonly climateSurvey = new ClimateSurvey();

  private railNear(x: number, y: number): boolean {
    const w = this.world;
    const r = TRAFFIC_RAIL_REACH;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue; // the zone's own footprint
        const tx = x + dx,
          ty = y + dy;
        if (inWorld(tx, ty, this.world.W, this.world.H) && isRail(w.get(tx, ty))) return true;
      }
    return false;
  }

  private drive(x: number, y: number): void {
    const w = this.world;
    // Start on a random road tile touching the footprint (the ring at Chebyshev distance 2 from the centre),
    // else one a tile further out (distance 3), the limit hasRoadAccess accepts.
    const starts: number[] = [];
    for (let r = 2; r <= 3 && starts.length === 0; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tx = x + dx,
            ty = y + dy;
          if (inWorld(tx, ty, this.world.W, this.world.H) && roadLike(w.get(tx, ty))) starts.push(ty * this.world.W + tx);
        }
      }
    }
    if (starts.length === 0) return;
    const start = starts[randInt(starts.length - 1)];
    let cx = start % this.world.W,
      cy = (start - cx) / this.world.W;
    let dir = -1; // 0 N, 1 E, 2 S, 3 W
    const DX = [0, 1, 0, -1],
      DY = [-1, 0, 1, 0];
    for (let step = 0; step < TRAFFIC_MAX_STEPS; step++) {
      if (isRoad(w.get(cx, cy))) this.addDensity(cx, cy);
      const back = dir < 0 ? -1 : (dir + 2) & 3;
      let n = 0;
      const opts = [0, 0, 0, 0];
      for (let d = 0; d < 4; d++) {
        if (d === back) continue;
        const nx = cx + DX[d],
          ny = cy + DY[d];
        if (inWorld(nx, ny, this.world.W, this.world.H) && roadLike(w.get(nx, ny))) opts[n++] = d;
      }
      let d: number;
      if (n > 0) d = opts[randInt(n - 1)];
      else if (back >= 0 && inWorld(cx + DX[back], cy + DY[back], this.world.W, this.world.H) && roadLike(w.get(cx + DX[back], cy + DY[back]))) d = back; // dead end: turn around
      else return;
      cx += DX[d];
      cy += DY[d];
      dir = d;
    }
  }

  /**
   * After the city steps: decay every density map, redraw road tiles whose traffic level changed, drop
   * maps that reached zero, and publish stats.traffic. Claimed chunks are normalised once after boot so
   * traffic variants restored from a save fall back to plain roads (their density is 0).
   */
  private trafficStep(cities: PlayerRecord[]): void {
    for (const key of this.players.claims.keys()) {
      const { cx, cy } = parseChunkKey(key);
      const ci = this.world.ci(cx, cy);
      if (this.trafficSeen.has(ci)) continue;
      this.trafficSeen.add(ci);
      if (!this.density.has(ci)) this.applyTrafficLevels(ci, null);
    }
    this.lastDensityChunk = -1;
    this.lastDensityArr = null; // maps may be deleted below
    const sums = new Map<string, number>(),
      busy = new Map<string, number>(),
      jammed = new Map<string, number>();
    for (const [ci, arr] of this.density) {
      let max = 0,
        sum = 0,
        nBusy = 0,
        nJammed = 0;
      for (let k = 0; k < arr.length; k++) {
        const d = arr[k];
        if (d === 0) continue;
        const nd = Math.floor(d * TRAFFIC_DECAY);
        arr[k] = nd;
        sum += nd;
        if (nd > max) max = nd;
        if (nd >= TRAFFIC_LIGHT) nBusy++;
        if (nd >= TRAFFIC_HEAVY) nJammed++;
      }
      this.applyTrafficLevels(ci, arr);
      if (max === 0) {
        this.density.delete(ci);
        continue;
      }
      const { cx, cy } = this.world.coords(ci);
      const owner = this.players.ownerOf(cx, cy);
      if (owner) {
        sums.set(owner.id, (sums.get(owner.id) ?? 0) + sum);
        busy.set(owner.id, (busy.get(owner.id) ?? 0) + nBusy);
        jammed.set(owner.id, (jammed.get(owner.id) ?? 0) + nJammed);
      }
    }
    for (const p of cities) {
      const roads = this.roadCount.get(p.id) ?? 0;
      p.stats.traffic = roads > 0 ? round4((sums.get(p.id) ?? 0) / (roads * 255)) : 0;
      // (density on rail tiles isn't drawn as traffic, but rail is rarely driven on: counted against roads only)
      p.stats.trafficBusy = roads > 0 ? round4(Math.min(1, (busy.get(p.id) ?? 0) / roads)) : 0;
      p.stats.trafficJammed = roads > 0 ? round4(Math.min(1, (jammed.get(p.id) ?? 0) / roads)) : 0;
    }
  }

  /** Redraw every traffic-capable road tile of chunk ci at the level its density (0 if `arr` is null) calls for. */
  private applyTrafficLevels(ci: ChunkIndex, arr: Uint8Array | null): void {
    const tiles = this.world.tiles;
    const { cx, cy } = this.world.coords(ci);
    const x0 = cx * CHUNK,
      y0 = cy * CHUNK;
    for (let dy = 0; dy < CHUNK; dy++) {
      let i = (y0 + dy) * this.world.W + x0;
      for (let dx = 0; dx < CHUNK; dx++, i++) {
        const v = tiles[i];
        if (!isRoad(v)) continue;
        const id = v & LOMASK;
        const piece = roadPiece(id);
        if (piece === null || piece < TRAFFIC_PIECE_MIN || piece > TRAFFIC_PIECE_MAX) continue;
        const want = trafficLevelFor(arr ? arr[dy * CHUNK + dx] : 0);
        const set = roadSetOf(id) as RoadSet; // bike lanes stay
        if (tileTrafficLevel(id) === want && (want === 0 || id === trafficTile(piece, want, 0, set))) continue;
        let flags = v & ~LOMASK & ~ANIMBIT;
        if (want > 0) flags |= ANIMBIT;
        this.world.set(x0 + dx, y0 + dy, trafficTile(piece, want, 0, set) | flags);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Ambient animation flags (Micropolis doSpecialZone / coalSmoke / setSmoke). The server only decides
  // which cells hold an animated tile; the client cycles ANIMBIT tiles through ANI_TILE. Tiles are
  // written only when they change. PWRBIT is carried over so the power scan does not fight these writes.
  // -------------------------------------------------------------------------

  /** Coal plant: four smoke stacks (ANIMBIT|CONDBIT|PWRBIT|BURNBIT) while powered, plain footprint tiles otherwise. */
  private animateCoal(x: number, y: number, powered: boolean): void {
    const w = this.world;
    for (const s of COAL_SMOKE) {
      const tx = x + s.dx,
        ty = y + s.dy;
      const want = powered ? s.tile | ANIMBIT | CONDBIT | PWRBIT | BURNBIT : (COALBASE + (s.dy + 1) * 4 + (s.dx + 1)) | BNCNBIT;
      if (w.get(tx, ty) !== want) w.set(tx, ty, want);
    }
  }

  /** Nuclear plant: the swirl cell animates while powered. */
  private animateNuclear(x: number, y: number, powered: boolean): void {
    const w = this.world;
    const tx = x + NUKE_SWIRL.dx,
      ty = y + NUKE_SWIRL.dy;
    const old = w.get(tx, ty);
    const want = (powered ? NUKE_SWIRL.tile | ANIMBIT : NUKE_SWIRL.still) | BNCNBIT | (old & PWRBIT);
    if (old !== want) w.set(tx, ty, want);
  }

  /** Airport: the radar dish spins while powered. */
  private animateAirport(x: number, y: number, powered: boolean): void {
    const w = this.world;
    const tx = x + AIRPORT_RADAR.dx,
      ty = y + AIRPORT_RADAR.dy;
    const old = w.get(tx, ty);
    const want = (powered ? AIRPORT_RADAR.on | ANIMBIT : AIRPORT_RADAR.off) | BNCNBIT | (old & PWRBIT);
    if (old !== want) w.set(tx, ty, want);
  }

  /**
   * Industrial building: the variants that have chimneys show smoke while powered (setSmoke). Called after
   * the zone step, so a building that just grew (plopZone writes the still footprint) gets its smoke back.
   */
  private animateInd(x: number, y: number): void {
    const w = this.world;
    const v = w.get(x, y);
    const id = v & LOMASK;
    if (id < IZB) return; // empty zone
    const e = IND_SMOKE[((id - IZB) >> 3) & 7];
    if (!e.animates) return;
    const powered = (v & PWRBIT) !== 0;
    for (const s of [e.a, e.b]) {
      const tx = x + s.dx,
        ty = y + s.dy;
      const old = w.get(tx, ty);
      const want = (powered ? s.on | ANIMBIT : s.off) | BNCNBIT | (old & PWRBIT);
      if (old !== want) w.set(tx, ty, want);
    }
  }

  /** Stadium: a powered empty stadium starts a game (full stadium + two animated cells) with STADIUM_GAME_P; a full one empties with STADIUM_EMPTY_P. */
  private animateStadium(x: number, y: number, v: number): void {
    const id = v & LOMASK;
    if (id === STADIUM) {
      if ((v & PWRBIT) === 0 || !chance(STADIUM_GAME_P)) return;
      this.drawStadium(x, y, FULLSTADIUMBASE);
      for (const g of STADIUM_GAME) {
        const tx = x + g.dx,
          ty = y + g.dy;
        this.world.set(tx, ty, g.tile | ANIMBIT | BNCNBIT | (this.world.get(tx, ty) & PWRBIT));
      }
    } else if (id === FULLSTADIUM && chance(STADIUM_EMPTY_P)) {
      this.drawStadium(x, y, STADIUMBASE);
    }
  }

  /** Redraw the 4x4 stadium footprint around centre (x,y) from `base` (Micropolis drawStadium), keeping PWRBIT. */
  private drawStadium(x: number, y: number, base: number): void {
    const w = this.world;
    let t = base;
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 2; dx++, t++) {
        const old = w.get(x + dx, y + dy);
        let nv = t | BNCNBIT | (old & PWRBIT);
        if (dx === 0 && dy === 0) nv |= ZONEBIT | BULLBIT;
        if (old !== nv) w.set(x + dx, y + dy, nv);
      }
    }
  }

  // ---- residential ----
  /** A residential lot's step. `noSchool`, `noPark`: its residents expect one nearby and there is none (facilities.ts):
   *  no school, it grows no taller than FACILITY_SCHOOL_CAP; no park, its new buildings get one step less land value,
   *  and with `parkCap` (a big city) it grows no taller than FACILITY_PARK_CAP. A building taller than `shrinkTo` loses a floor (it declines as at no
   *  demand), unless the city's zones are held. */
  private stepRes(
    x: number,
    y: number,
    v: number,
    serviced: boolean,
    demand: number,
    wantCivic = false,
    noSchool = false,
    noPark = false,
    shrinkTo = 3,
    parkCap = false,
  ): number {
    const w = this.world;
    const id = v & LOMASK;
    const valueHere = (): number => Math.max(0, this.landValue(x, y) - (noPark ? 1 : 0));
    if (id === FREEZ) {
      const houses = countHouses(w, x, y);
      const action = this.decide(serviced, demand, HOUSE_GROW_P, x, y);
      if (action === true) {
        const value = valueHere();
        if (houses < 8) {
          this.placeHouse(x, y, value);
          return houses + 1;
        }
        // 8 houses -> first full residential building (pop 16).
        const centre = resBuildingCenter(0, value);
        plopZone(w, x, y, centre - 4);
        return resZonePop(centre);
      }
      if (action === false && houses > 0) {
        this.removeHouse(x, y);
        return houses - 1;
      }
      return houses;
    }
    const density = Math.floor((id - RZB) / 9) % 4;
    const value = Math.floor((id - RZB) / 36);
    const action = density > shrinkTo && !this.zonesHeld ? false : this.decide(serviced, demand, DENSITY_GROW_P, x, y);
    if (action === true && wantCivic && density >= 1 && Math.random() < CIVIC_P) {
      // Micropolis sprinkles hospitals and churches into growing residential areas.
      plopZone(w, x, y, lotHash(x, y, 3) < 0.5 ? HOSPITALBASE : CHURCHBASE);
      return 0;
    }
    if (
      action === true &&
      density < maxDensity('res', x, y) &&
      !(noSchool && density >= FACILITY_SCHOOL_CAP) &&
      !(parkCap && density >= FACILITY_PARK_CAP) &&
      density < this.resSmogCap(x, y)
    ) {
      const centre = resBuildingCenter(density + 1, valueHere());
      plopZone(w, x, y, centre - 4);
      return resZonePop(centre);
    }
    if (action === false) {
      if (density > 0) {
        const centre = resBuildingCenter(density - 1, value);
        plopZone(w, x, y, centre - 4);
        return resZonePop(centre);
      }
      // Lowest building -> back to an empty zone full of houses (Micropolis doResOut at pop 16).
      plopZone(w, x, y, RESBASE);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (dx || dy) w.set(x + dx, y + dy, (HOUSE + value * 3 + randInt(2)) | BLBNCNBIT | (w.get(x + dx, y + dy) & PWRBIT));
        }
      return 8;
    }
    return resZonePop(id);
  }

  private placeHouse(x: number, y: number, value: number): void {
    const w = this.world;
    const free: number[] = [];
    for (let k = 0; k < 9; k++) {
      if (k === 4) continue;
      const id = w.get(x + (k % 3) - 1, y + Math.floor(k / 3) - 1) & LOMASK;
      if (id >= RESBASE && id <= RESBASE + 8) free.push(k);
    }
    if (free.length === 0) return;
    const k = free[randInt(free.length - 1)];
    const hx = x + (k % 3) - 1,
      hy = y + Math.floor(k / 3) - 1;
    // Micropolis buildHouse: house id = HOUSE + value*3 + random(0..2)
    w.set(hx, hy, (HOUSE + value * 3 + randInt(2)) | BLBNCNBIT | (w.get(hx, hy) & PWRBIT));
  }

  private removeHouse(x: number, y: number): void {
    const w = this.world;
    const houses: number[] = [];
    for (let k = 0; k < 9; k++) {
      if (k !== 4 && isHouse(w.get(x + (k % 3) - 1, y + Math.floor(k / 3) - 1))) houses.push(k);
    }
    if (houses.length === 0) return;
    const k = houses[randInt(houses.length - 1)];
    const hx = x + (k % 3) - 1,
      hy = y + Math.floor(k / 3) - 1;
    w.set(hx, hy, (RESBASE + k) | BNCNBIT | (w.get(hx, hy) & PWRBIT));
  }

  // ---- commercial ----
  private stepCom(x: number, y: number, v: number, serviced: boolean, demand: number): number {
    const w = this.world;
    const id = v & LOMASK;
    const action = this.decide(serviced, demand, DENSITY_GROW_P, x, y);
    if (id === COMCLR) {
      if (action === true) {
        const centre = comBuildingCenter(0, this.landValue(x, y));
        plopZone(w, x, y, centre - 4);
        return comZonePop(centre);
      }
      return 0;
    }
    const density = Math.floor((id - CZB) / 9) % 5;
    const value = Math.floor((id - CZB) / 45);
    if (action === true && density < maxDensity('com', x, y)) {
      const centre = comBuildingCenter(density + 1, this.landValue(x, y));
      plopZone(w, x, y, centre - 4);
      return comZonePop(centre);
    }
    if (action === false) {
      if (density === 0) {
        plopZone(w, x, y, COMBASE);
        return 0;
      }
      const centre = comBuildingCenter(density - 1, value);
      plopZone(w, x, y, centre - 4);
      return comZonePop(centre);
    }
    return comZonePop(id);
  }

  // ---- industrial ----
  private stepInd(x: number, y: number, v: number, serviced: boolean, demand: number, cityPop: number): number {
    const w = this.world;
    const id = v & LOMASK;
    // Micropolis: industrial "value" is really city size; mix the two sprite sets per lot once the city is big.
    const value = cityPop > 500 && lotHash(x, y, 4) < 0.5 ? 1 : 0;
    const action = this.decide(serviced, demand, DENSITY_GROW_P, x, y);
    if (id === INDCLR) {
      if (action === true) {
        const centre = indBuildingCenter(0, value);
        plopZone(w, x, y, centre - 4);
        return indZonePop(centre);
      }
      return 0;
    }
    const density = Math.floor((id - IZB) / 9) % 4;
    if (action === true && density < maxDensity('ind', x, y)) {
      const centre = indBuildingCenter(density + 1, value);
      plopZone(w, x, y, centre - 4);
      return indZonePop(centre);
    }
    if (action === false) {
      if (density === 0) {
        plopZone(w, x, y, INDBASE);
        return 0;
      }
      const centre = indBuildingCenter(density - 1, value);
      plopZone(w, x, y, centre - 4);
      return indZonePop(centre);
    }
    return indZonePop(id);
  }
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round4 = (n: number): number => Math.round(n * 10000) / 10000;

const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
const sortedKey = (ids: Set<string> | undefined): string => (ids && ids.size > 0 ? [...ids].sort().join(',') : '');
function addTo(m: Map<string, Set<string>>, k: string, v: string): void {
  let s = m.get(k);
  if (!s) {
    s = new Set();
    m.set(k, s);
  }
  s.add(v);
}

/**
 * Split an integer `total` across `weights` proportionally (largest-remainder rounding).
 * Requires total <= sum(weights); then no share exceeds its weight.
 */
function apportion(total: number, weights: number[]): number[] {
  const w = sum(weights);
  if (total <= 0 || w <= 0) return weights.map(() => 0);
  const exact = weights.map((x) => (x * total) / w);
  const out = exact.map(Math.floor);
  let rem = total - sum(out);
  const order = exact.map((e, k) => k).sort((a, b) => exact[b] - out[b] - (exact[a] - out[a]));
  for (let k = 0; rem > 0 && k < order.length; k++, rem--) out[order[k]]++;
  return out;
}
