import * as T from './tiles.ts';
import { isResearched } from './science.ts';
import { DISCOVERIES } from './discover.ts';
import { CANISTER_HOLDS, canisterKind, MODULES, MOONBASE_MILESTONE, type CanisterHolds, type ModuleId } from './lunar.ts';
import {
  UPKEEP_OFFSHORE,
  CHRISTMAS_TREE_RANGE,
  gameYearAmount,
  fmtPower,
  UPKEEP_ROAD,
  UPKEEP_BIKE_LANE,
  BIKE_TRIP_MAX,
  BIKE_LAND_VALUE_RANGE,
  SCHOOL_RANGE,
  SEAPORT_IND_TAX_BOOST,
} from './constants.ts';
import {
  WIND_PEAK,
  WIND_TURBINE_PEAK,
  OFFSHORE_PEAK,
  SOLAR_PEAK,
  WIND_TYPICAL_SHARE,
  OFFSHORE_TYPICAL_SHARE,
  SOLAR_TYPICAL_SHARE,
  TIDAL_PEAK,
  TIDAL_TYPICAL_SHARE,
} from './weatherpower.ts';
import { FUSION_BURN_KG_DAY } from './helium3.ts';

export type ToolId =
  | 'query'
  | 'bulldozer'
  | 'road'
  | 'rail'
  | 'wire'
  | 'park'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'fire'
  | 'police'
  | 'coal'
  | 'nuclear'
  | 'stadium'
  | 'seaport'
  | 'airport'
  | 'cityhall'
  | 'school'
  | 'windfarm'
  | 'offshore'
  | 'university'
  | 'grandcentral'
  | 'christmastree'
  | 'observatory'
  | 'solar'
  | 'bigpark'
  | 'bikelane'
  | 'tidal'
  | 'fusion'
  | 'spaceport'
  | 'moonrockmuseum'
  // the Moon base's modules (lunar.ts): placed on the Moon from what landed, never from the toolbar
  | 'moon_lander'
  | 'moon_habitat'
  | 'moon_control'
  | 'moon_lab'
  | 'moon_hydroponics'
  | 'moon_icemine'
  | 'moon_he3mine'
  | 'moon_fuelcell'
  | 'moon_tank'
  | 'moon_canister'
  | `moon_canister_${CanisterHolds}`
  | 'moon_dish'
  | 'moon_garage'
  | 'moon_pad'
  | 'moon_solar';

export interface ToolDef {
  id: ToolId;
  name: string;
  cost: number;
  /** footprint side in tiles; 1 for single-tile tools */
  size: 1 | 3 | 4 | 5 | 6 | 8 | 9;
  /** non-square footprints (custom-building layer): width and height in tiles; default size x size */
  w?: number;
  h?: number;
  /** custom-building layer kind (drawn as one image, see CUSTOM_BUILDINGS) */
  custom?: string;
  /** one sentence on what you get and what it costs you, for the toolbar tooltip (power plants) */
  tradeoff?: string;
  /** the footprint tile under the cursor (default (1,1), Micropolis' hot spot); Grand Central uses its rail row */
  hot?: { x: number; y: number };
  /** first tile id of the building footprint (row-major), for multi-tile tools */
  base?: number;
  hotkey: string;
  /** representative tile id used for the toolbar icon */
  icon: number;
}

// Costs follow SimCity Classic / Micropolis.
export const TOOLS: Record<ToolId, ToolDef> = {
  query: { id: 'query', name: 'Query', cost: 0, size: 1, hotkey: 'q', icon: T.FOUNTAIN },
  bulldozer: { id: 'bulldozer', name: 'Bulldozer', cost: 1, size: 1, hotkey: 'b', icon: T.RUBBLE },
  road: {
    id: 'road',
    name: 'Road',
    cost: 10,
    size: 1,
    hotkey: 'r',
    icon: T.ROADS,
    tradeoff: `$10 a tile to build, $${gameYearAmount(UPKEEP_ROAD)} a year a tile to keep up`,
  },
  // Paints bike lanes on a road, or lays a road with them (the road's cost on top): green, orange in most of Europe,
  // blue in Japan (bikelanes.ts)
  bikelane: {
    id: 'bikelane',
    name: 'Road with bike lanes',
    cost: 25,
    size: 1,
    hotkey: '7',
    icon: T.BIKE_GREEN_BASE + (T.ROADS - T.ROADBASE),
    tradeoff:
      `$25 a tile to paint the lanes on a road ($35 laid new), $${gameYearAmount(UPKEEP_BIKE_LANE)} a year a tile to keep up ` +
      `(a road: $${gameYearAmount(UPKEEP_ROAD)}). Trips of ${BIKE_TRIP_MAX} tiles or less on bike lanes mostly go by bike, ` +
      `and lots within ${BIKE_LAND_VALUE_RANGE} tiles gain land value`,
  },
  rail: { id: 'rail', name: 'Rail', cost: 20, size: 1, hotkey: 't', icon: T.LHRAIL },
  wire: { id: 'wire', name: 'Power line', cost: 5, size: 1, hotkey: 'i', icon: T.LHPOWER },
  park: { id: 'park', name: 'Park', cost: 10, size: 1, hotkey: 'p', icon: T.WOODS },
  residential: { id: 'residential', name: 'Residential zone', cost: 100, size: 3, base: T.RESBASE, hotkey: '1', icon: T.FREEZ },
  commercial: { id: 'commercial', name: 'Commercial zone', cost: 100, size: 3, base: T.COMBASE, hotkey: '2', icon: T.COMCLR },
  industrial: { id: 'industrial', name: 'Industrial zone', cost: 100, size: 3, base: T.INDBASE, hotkey: '3', icon: T.INDCLR },
  fire: { id: 'fire', name: 'Fire station', cost: 500, size: 3, base: T.FIRESTBASE, hotkey: 'f', icon: T.FIRESTATION },
  police: { id: 'police', name: 'Police station', cost: 500, size: 3, base: T.POLICESTBASE, hotkey: 'l', icon: T.POLICESTATION },
  coal: { id: 'coal', name: 'Coal power plant', cost: 3000, size: 4, base: T.COALBASE, hotkey: 'c', icon: T.POWERPLANT },
  nuclear: { id: 'nuclear', name: 'Nuclear plant', cost: 50000, size: 4, base: T.NUCLEARBASE, hotkey: 'n', icon: T.NUCLEAR },
  stadium: { id: 'stadium', name: 'Stadium', cost: 50_000, size: 4, base: T.STADIUMBASE, hotkey: 'm', icon: T.STADIUM },
  seaport: { id: 'seaport', name: 'Seaport', cost: 3000, size: 4, base: T.PORTBASE, hotkey: 'o', icon: T.PORT },
  airport: { id: 'airport', name: 'Airport', cost: 10000, size: 6, base: T.AIRPORTBASE, hotkey: 'j', icon: T.AIRPORT },
  cityhall: { id: 'cityhall', name: 'City hall', cost: 6000, size: 4, base: T.CITYHALLBASE, hotkey: 'u', icon: T.CITYHALL },
  school: { id: 'school', name: 'Elementary school', cost: 1500, size: 3, base: T.SCHOOLBASE, hotkey: 'e', icon: T.SCHOOL },
  // one turbine on a 2x2 lot (CUSTOM_BUILDINGS.windturbine), placed many times; old cities keep their 4x4 tile farms
  windfarm: { id: 'windfarm', name: 'Wind turbine', cost: 400, size: 3, w: 2, h: 2, custom: 'windturbine', hotkey: 'z', icon: T.CUSTOMCENTRE },
  offshore: { id: 'offshore', name: 'Offshore wind farm', cost: 4000, size: 4, base: T.OFFSHOREBASE, hotkey: 'x', icon: T.OFFSHORE },
  solar: { id: 'solar', name: 'Solar farm', cost: 2500, size: 4, w: 4, h: 4, custom: 'solar', hotkey: '5', icon: T.CUSTOMCENTRE },
  university: { id: 'university', name: 'University', cost: 8000, size: 5, w: 5, h: 4, custom: 'university', hotkey: 'y', icon: T.CUSTOMCENTRE },
  grandcentral: {
    id: 'grandcentral',
    name: 'Grand Central',
    cost: 25000,
    size: 6,
    w: 6,
    h: 3,
    custom: 'grandcentral',
    hot: { x: 2, y: 2 },
    hotkey: 'k',
    icon: T.CUSTOMCENTRE,
  },
  observatory: { id: 'observatory', name: 'Observatory', cost: 7000, size: 4, w: 4, h: 4, custom: 'observatory', hotkey: '6', icon: T.CUSTOMCENTRE },
  // A 2x2 park (BIG_PARKS): not in the toolbar; the park tool lays one for a 2x2 box and now and then in a big one.
  // `size` only says it isn't a single tile (its footprint is w x h, anchored at its south-east tile).
  bigpark: { id: 'bigpark', name: 'Park', cost: 40, size: 3, w: 2, h: 2, custom: 'park_formal', hotkey: '', icon: T.WOODS },
  christmastree: { id: 'christmastree', name: 'Christmas tree', cost: 500, size: 4, w: 2, h: 4, custom: 'christmastree', hotkey: '4', icon: T.CUSTOMCENTRE },
  // unlocked by the discovery milestones (discover.ts): going to the Moon, going to Mars
  tidal: { id: 'tidal', name: 'Tidal power plant', cost: 8000, size: 4, w: 4, h: 3, custom: 'tidal', hotkey: '9', icon: T.CUSTOMCENTRE },
  spaceport: { id: 'spaceport', name: 'Spaceport', cost: 1_000_000, size: 9, w: 9, h: 9, custom: 'spaceport', hotkey: '0', icon: T.CUSTOMCENTRE },
  // runs on helium 3 (helium3.ts): researched after Helium 3 mining
  fusion: { id: 'fusion', name: 'Fusion power plant', cost: 400_000, size: 6, w: 6, h: 6, custom: 'fusion', hotkey: '8', icon: T.CUSTOMCENTRE },
  // the Moon base milestone's reward (lunar.ts)
  moonrockmuseum: {
    id: 'moonrockmuseum',
    name: 'Moon rock museum',
    cost: 20_000,
    size: 4,
    w: 4,
    h: 4,
    custom: 'moonrockmuseum',
    hotkey: '',
    icon: T.CUSTOMCENTRE,
  },
  ...moduleTools(),
};
/** The Moon base's modules as tools (lunar.ts MODULES): free to place, from what has landed. */
function moduleTools(): Record<`moon_${ModuleId}` | `moon_canister_${CanisterHolds}`, ToolDef> {
  const out = {} as Record<`moon_${ModuleId}` | `moon_canister_${CanisterHolds}`, ToolDef>;
  // (a 1x1 is placed where it's clicked: footprintOrigin)
  const size = (w: number, h: number): ToolDef['size'] => (w === 1 && h === 1 ? 1 : w === 4 && h === 4 ? 4 : 3);
  for (const m of Object.values(MODULES)) {
    const id = `moon_${m.id}` as const;
    out[id] = { id, name: m.name, cost: 0, size: size(m.w, m.h), w: m.w, h: m.h, custom: id, hotkey: '', icon: T.CUSTOMCENTRE };
  }
  // (a supply canister of each contents: the server puts them down, moonbases.ts stow; never the toolbar's)
  for (const holds of CANISTER_HOLDS) {
    const id = canisterKind(holds);
    out[id] = { ...out.moon_canister, id, custom: id };
  }
  return out;
}
/** The tool of a Moon base module. */
export const moduleTool = (id: ModuleId): ToolId => `moon_${id}`;

export const TOOL_ORDER: ToolId[] = [
  'query',
  'bulldozer',
  'road',
  'bikelane',
  'rail',
  'wire',
  'park',
  'residential',
  'commercial',
  'industrial',
  'fire',
  'police',
  'christmastree',
  'coal',
  'nuclear',
  'windfarm',
  'offshore',
  'solar',
  'tidal',
  'fusion',
  'school',
  'university',
  'observatory',
  'moonrockmuseum',
  'stadium',
  'seaport',
  'airport',
  'spaceport',
  'grandcentral',
  'cityhall',
];

/** Extra costs for special placements. */
export const BRIDGE_COST = 50; // road over water
export const UNDERWATER_WIRE_COST = 25;
export const UNDERWATER_RAIL_COST = 100;
export const AUTO_BULLDOZE_COST = 1; // per tree/rubble tile removed when building over it

/**
 * For multi-tile tools the hot-spot (the tile the user clicks) is at offset (1,1)
 * from the top-left of the footprint, for every size (Micropolis convention).
 * Returns the top-left tile of the footprint.
 */
/** Footprint width and height in tiles. */
export const toolW = (t: ToolDef): number => t.w ?? t.size;
export const toolH = (t: ToolDef): number => t.h ?? t.size;

export function footprintOrigin(tool: ToolDef, x: number, y: number): { x0: number; y0: number } {
  if (tool.hot) return { x0: x - tool.hot.x, y0: y - tool.hot.y };
  if (tool.size === 1) return { x0: x, y0: y };
  return { x0: x - 1, y0: y - 1 };
}

/** Power produced per plant, in units of one zone's need (1 unit = 1 MW, see fmtPower). */
// Power per plant, in zones served. (Micropolis used 700 / 2000; GlobalCity cities grow much larger, so
// plants are smaller and there are clean alternatives.)
export const COAL_POWER = 400;
export const NUCLEAR_POWER = 1200;
// Wind and solar follow the real weather (weatherpower.ts): these are what they make on a typical day.
export const WIND_POWER = Math.round(WIND_TURBINE_PEAK * WIND_TYPICAL_SHARE); // one turbine: wind's price is land, you need many of them
export const WIND_FARM_POWER = Math.round(WIND_PEAK * WIND_TYPICAL_SHARE); // an old 4x4 farm
export const OFFSHORE_POWER = Math.round(OFFSHORE_PEAK * OFFSHORE_TYPICAL_SHARE); // bigger turbines than on land, dearer to build and keep, but it takes no land
export const SOLAR_POWER = Math.round(SOLAR_PEAK * SOLAR_TYPICAL_SHARE); // averaged over day and night
export const TIDAL_POWER = Math.round(TIDAL_PEAK * TIDAL_TYPICAL_SHARE); // averaged over a month of tides
/** A fusion plant with its helium 3 (helium3.ts), MW: two and a half nuclear plants on a 6x6 lot. */
export const FUSION_POWER = 3000;
/** Power each plant makes (typical, for wind and solar), for labels. */
export const PLANT_OUTPUT: Partial<Record<ToolId, number>> = {
  coal: COAL_POWER,
  nuclear: NUCLEAR_POWER,
  windfarm: WIND_POWER,
  offshore: OFFSHORE_POWER,
  solar: SOLAR_POWER,
  tidal: TIDAL_POWER,
  fusion: FUSION_POWER,
};
/** Plants whose output follows the weather (labels say "about"). */
export const WEATHER_PLANTS: ReadonlySet<ToolId> = new Set<ToolId>(['windfarm', 'offshore', 'solar', 'tidal']);
// The trade-off of each plant, one sentence each (toolbar tooltips).
TOOLS.coal.tradeoff = `Cheap power, ${fmtPower(COAL_POWER)}, but its smog drags down land value for a dozen tiles around.`;
TOOLS.nuclear.tradeoff = `${fmtPower(NUCLEAR_POWER)} of clean power, if you can find the $${TOOLS.nuclear.cost.toLocaleString('en-US')} up front.`;
TOOLS.windfarm.tradeoff = `Clean and cheap to run, but it follows the real wind: about ${fmtPower(WIND_POWER)} on a typical day, up to ${fmtPower(WIND_TURBINE_PEAK)} in a gale, little in a calm.`;
TOOLS.offshore.tradeoff = `About ${fmtPower(OFFSHORE_POWER)} of clean power in the steadier sea wind: dearer than turbines on land, but takes no usable land!`;
TOOLS.tidal.tradeoff = `Clean power from the real Moon's tides, about ${fmtPower(TIDAL_POWER)} and up to ${fmtPower(TIDAL_PEAK)}: most between high and low water, none at slack water. On the coast of the open sea.`;
TOOLS.fusion.tradeoff = `${fmtPower(FUSION_POWER)} of clean power, steady, but only while it has helium 3: ${FUSION_BURN_KG_DAY} kg a day, flown home from your Moon base. Without it, it stops.`;
TOOLS.solar.tradeoff = `Clean power from the real sun: up to ${fmtPower(SOLAR_PEAK)} at noon under a clear sky, less under clouds, nothing at night.`;

// ---- Milestones ----
// Special buildings unlock when the city's peak population reaches their threshold; unlocks are permanent. (Wind and
// solar farms have no milestone: the world's research unlocks them for every town, big or small, science.ts.)
// `max` limits how many a city may have (city hall: one); a destroyed one can always be rebuilt. Cities that
// already had a building before it was unlocked keep it (grandfathered, counts as unlocked).
export type MilestoneBuilding =
  | 'fire'
  | 'christmastree'
  | 'police'
  | 'bikelane'
  | 'cityhall'
  | 'school'
  | 'seaport'
  | 'nuclear'
  | 'university'
  | 'stadium'
  | 'airport'
  | 'offshore';
export interface MilestoneDef {
  name: string;
  tool: ToolId;
  pop: number;
  max?: number;
  benefits: string[];
  /** the news when a city reaches it, after "15,000 people!" (whole sentences) */
  news: string;
  centres: number[];
  /** the name mid-sentence, when it isn't simply the name in lower case (a proper noun) */
  lower?: string;
  /** seasonal: it can only be built in these months (0 = January, UTC); `seasonName` names them for the UI */
  months?: number[];
  seasonName?: string;
}
export const MILESTONE_BUILDINGS: Record<MilestoneBuilding, MilestoneDef> = {
  fire: {
    name: 'Fire station',
    tool: 'fire',
    news: 'You can build a fire station now.',
    pop: 15_000,
    centres: [T.FIRESTATION],
    benefits: [
      'Fires can break out from this size on',
      'Protects 12 tiles around it: most fires there never start, the rest spread slower and burn out sooner',
      'Needs power',
    ],
  },
  christmastree: {
    name: 'Christmas tree',
    lower: 'Christmas tree',
    tool: 'christmastree',
    news: 'You can put up a Christmas tree. People love living near one.',
    pop: 20_000,
    centres: [],
    months: [11],
    seasonName: 'December',
    benefits: [`Lots within ${CHRISTMAS_TREE_RANGE} tiles gain land value`, 'Can only be built in December', 'Its lights glow at night', 'Needs power'],
  },
  police: {
    name: 'Police station',
    tool: 'police',
    news: 'You can build a police station now. It keeps crime down.',
    pop: 30_000,
    centres: [T.POLICESTATION],
    benefits: ['Covers 14 tiles: less crime for the homes there, and no crime penalty on land value', 'Needs power'],
  },
  cityhall: {
    name: 'City hall',
    tool: 'cityhall',
    news: 'You gained City status and can build a city hall. It brings in 10% more taxes.',
    pop: 75_000,
    max: 1,
    centres: [T.CITYHALL],
    benefits: ['+10% tax income', 'Crime 40% lower across the city', 'One per city', 'Needs power'],
  },
  school: {
    name: 'Elementary school',
    tool: 'school',
    news: 'You can build an elementary school now. People like to live close to one.',
    pop: 50_000,
    centres: [T.SCHOOL],
    benefits: [`Lots within ${SCHOOL_RANGE} tiles gain land value`, 'Needs power'],
  },
  bikelane: {
    name: 'Road with bike lanes',
    lower: 'road with bike lanes',
    tool: 'bikelane',
    news: 'You can build bike lanes now. Bike lanes take cars off the road for short commutes and increase land value.',
    pop: 65_000,
    centres: [],
    benefits: [
      'Lay it new, or paint the lanes on a road you have',
      `People whose trip to work or home runs on bike lanes for ${BIKE_TRIP_MAX} tiles or less mostly cycle (fewer in rain, snow and cold), off the roads`,
      `Lots within ${BIKE_LAND_VALUE_RANGE} tiles gain land value`,
      `$${gameYearAmount(UPKEEP_BIKE_LANE).toLocaleString('en-US')} a year a tile to keep up, three times a road's $${gameYearAmount(UPKEEP_ROAD).toLocaleString('en-US')}`,
    ],
  },
  seaport: {
    name: 'Seaport',
    tool: 'seaport',
    news: 'You can build a seaport now. It boosts industrial productivity and tax income.',
    pop: 100_000,
    centres: [T.PORT],
    benefits: [
      `Industry pays ${Math.round(SEAPORT_IND_TAX_BOOST * 100)}% more tax; only one seaport counts`,
      'Must be within 6 tiles of water',
      'Some pollution',
      'Needs power',
    ],
  },
  nuclear: {
    name: 'Nuclear plant',
    tool: 'nuclear',
    news: 'You can build a nuclear plant now: clean power, day and night, whatever the weather.',
    pop: 150_000,
    centres: [T.NUCLEAR],
    benefits: [
      `${fmtPower(NUCLEAR_POWER)} of clean, steady power: enough for a big city, day and night, whatever the weather`,
      'Needs the world to have researched nuclear fission (🔬 Research)',
      'Melts down if it catches fire or an earthquake or tornado brings it down, and very rarely by itself: radiation for hours all round it (keep a fire station near)',
      `$${TOOLS.nuclear.cost.toLocaleString('en-US')} to build`,
    ],
  },
  university: {
    name: 'University',
    tool: 'university',
    news: 'You can build a university now. It lets you take part in world research projects.',
    pop: 200_000,
    max: 1,
    centres: [],
    benefits: [
      'Lots within 12 tiles gain land value',
      'Industrial demand boost (research jobs)',
      'Reduces need for police',
      'Nuclear plants melt down half as often',
      'One per city',
      'Needs power',
    ],
  },
  stadium: {
    name: 'Stadium',
    tool: 'stadium',
    news: 'You can build a stadium now. It boosts residential demand.',
    pop: 250_000,
    centres: [T.STADIUM, T.FULLSTADIUM],
    benefits: ['Residential demand boost', 'Hosts football games', 'Needs power'],
  },
  airport: {
    name: 'Airport',
    tool: 'airport',
    news: 'You can build an airport now. It boosts commercial demand once another city has one too.',
    pop: 500_000,
    centres: [T.AIRPORT],
    benefits: ['Commercial demand boost once another mayor has an airport', 'Planes fly between your city and theirs', 'Some pollution', 'Needs power'],
  },
  offshore: {
    name: 'Offshore wind farm',
    tool: 'offshore',
    news: 'You can build offshore wind farms now: clean power from the steadier sea wind.',
    pop: 300_000,
    centres: [T.OFFSHORE],
    benefits: [
      `About ${fmtPower(OFFSHORE_POWER)} of clean power from the steadier sea wind, on water you can't build on anyway`,
      'Must be placed entirely on water',
      'Connect it to shore with an underwater power line',
      `$${gameYearAmount(UPKEEP_OFFSHORE).toLocaleString('en-US')} a year to run`,
    ],
  },
};
/** Every building unlocked by population, in order, seasonal ones included (MILESTONE_LADDER: the milestones proper). */
export const MILESTONE_ORDER: readonly MilestoneBuilding[] = [
  'fire',
  'christmastree',
  'police',
  'school',
  'bikelane',
  'cityhall',
  'seaport',
  'nuclear',
  'university',
  'stadium',
  'offshore',
  'airport',
];
/** Seasonal buildings (the Christmas tree) unlock with population like the rest, but they are not milestones: a city
 *  can't be held back from all its milestones by the time of year. */
export const isSeasonal = (b: MilestoneBuilding): boolean => MILESTONE_BUILDINGS[b].months !== undefined;
/** The milestones proper: the population ladder without the seasonal buildings. */
export const MILESTONE_LADDER: readonly MilestoneBuilding[] = MILESTONE_ORDER.filter((b) => !isSeasonal(b));
/** Milestones not won by population: Grand Central (a rail link), contributing to science (science.ts), the hidden
 *  discoveries of the Moon and Mars (discover.ts), and a base on the Moon (lunar.ts). */
export const SPECIAL_MILESTONES: readonly string[] = ['grandcentral', 'science', ...DISCOVERIES.map((d) => d.id), MOONBASE_MILESTONE.id];
/** Everything the Milestones panel lists: the population ladder plus the special milestones. */
export const MILESTONE_TOTAL = MILESTONE_LADDER.length + SPECIAL_MILESTONES.length;
/** Percentage of milestones a city has unlocked, from its unlocked list (ladder, grandfathered and the specials). A
 *  step that also needs research (bike lanes, nuclear, offshore wind: science.ts) only counts once the world's
 *  research pool `sciencePool` has it: until then the city can't build it either. */
export const milestonePercent = (unlocked: readonly string[], sciencePool: number): number =>
  Math.round(
    (100 *
      new Set(
        unlocked.filter(
          (b) => SPECIAL_MILESTONES.includes(b) || ((MILESTONE_LADDER as readonly string[]).includes(b) && isResearched(b as ToolId, sciencePool)),
        ),
      ).size) /
      MILESTONE_TOTAL,
  );
export const isMilestoneTool = (t: ToolId): t is MilestoneBuilding => t in MILESTONE_BUILDINGS;
/** A tool's name for more than one ("Nuclear power plants", "Roads with bike lanes"). */
export const toolPlural = (t: ToolId): string => (t === 'bikelane' ? 'Roads with bike lanes' : `${TOOLS[t].name}s`);
/** A milestone building's name mid-sentence ("a fire station", "a Christmas tree"). */
export const milestoneLower = (m: MilestoneDef): string => m.lower ?? m.name.toLowerCase();
/** Is this tool in season in month `month` (0 = January)? True for every tool that isn't seasonal. */
export function inSeason(t: ToolId, month: number): boolean {
  const m = isMilestoneTool(t) ? MILESTONE_BUILDINGS[t].months : undefined;
  return !m || m.includes(month);
}
/** The seasonal tools that can be built in month `month` (0 = January). */
export const seasonalInSeason = (month: number): ToolId[] =>
  MILESTONE_ORDER.filter((b) => MILESTONE_BUILDINGS[b].months?.includes(month)).map((b) => MILESTONE_BUILDINGS[b].tool);
/** Buildings unlocked by a peak population, seasonal ones included (not counting grandfathered ones). */
export const milestoneUnlocksFor = (peakPop: number): MilestoneBuilding[] => MILESTONE_ORDER.filter((b) => peakPop >= MILESTONE_BUILDINGS[b].pop);
/** The next milestone above a peak population, or null when all are reached (seasonal buildings aren't milestones). */
export function nextMilestone(peakPop: number): { building: MilestoneBuilding; pop: number } | null {
  const b = MILESTONE_LADDER.find((k) => peakPop < MILESTONE_BUILDINGS[k].pop);
  return b ? { building: b, pop: MILESTONE_BUILDINGS[b].pop } : null;
}
/** Which milestone building has this centre tile id (or null). */
export function milestoneForCentre(id: number): MilestoneBuilding | null {
  for (const b of MILESTONE_ORDER) if (MILESTONE_BUILDINGS[b].centres.includes(id)) return b;
  return null;
}

// ---- Custom-building layer ----
/** A custom building's strip of frames while it works (CustomDef.workFrames): its image's path, -work.png. */
export const workImage = (def: CustomDef): string => def.image.replace(/\.png$/, '-work.png');
/** Buildings drawn as one image over a w x h footprint. image: path under client/public. */
export interface CustomDef {
  name: string;
  w: number;
  h: number;
  image: string;
  /** animated: the image is `frames` frames side by side, each shown for `frameMs` */
  frames?: number;
  frameMs?: number;
  /** blinking night lights: the night image (<image>-night.png) is `nightFrames` frames side by side, each shown
   *  for `nightFrameMs` */
  nightFrames?: number;
  nightFrameMs?: number;
  /** moving while it works: <image>-work.png is `workFrames` whole images side by side, each shown for
   *  `workFrameMs`, drawn in place of the image while the building works (workImage). Only a Moon module of the
   *  page's own base says it does, while it runs; the rest, and one that's stopped, show the image, still. */
  workFrames?: number;
  workFrameMs?: number;
  /** a footprint row that is real rail (trains run through it); it stays when the building is removed */
  railRow?: number;
  /** needs no power (a park): no unpowered bolt, and its night lights (lamps) are on regardless */
  noPower?: boolean;
  /** drawn in the colours of the biome it stands in (shared/src/biomeart.ts): true, its lawn like the park tiles';
   *  'ground', on bare ground, which becomes the biome's ground like a bare land tile (wind turbines, solar) */
  biomeArt?: boolean | 'ground';
  /** the footprints it had before it was resized (a Moon mine's), oldest first: saved ones without a size of their
   *  own are the first, ones saved with an old size keep it (server/src/buildings.ts), till their world grows them
   *  or takes them up (moonbases.ts) */
  oldSizes?: readonly { w: number; h: number }[];
}
/** The 2x2 parks the bigpark tool lays; a build's `variant` picks one (else it is random). */
export const BIG_PARKS = ['park_formal', 'park_pond', 'park_playground', 'park_japanese', 'park_community', 'park_bandstand'] as const;
export const CUSTOM_BUILDINGS: Record<string, CustomDef> = {
  university: { name: 'University', w: 5, h: 4, image: '/assets/buildings/university.png', biomeArt: true },
  observatory: { name: 'Observatory', w: 4, h: 4, image: '/assets/buildings/observatory.png', nightFrames: 2, nightFrameMs: 700, biomeArt: true },
  // 2x2 parks (art/prototype/parks/parks.py), laid by the park tool (the bigpark tool, BIG_PARKS)
  park_formal: { name: 'Formal garden', w: 2, h: 2, image: '/assets/buildings/park_formal.png', noPower: true, biomeArt: true },
  park_pond: { name: 'Pond park', w: 2, h: 2, image: '/assets/buildings/park_pond.png', noPower: true, biomeArt: true },
  park_playground: { name: 'Playground', w: 2, h: 2, image: '/assets/buildings/park_playground.png', noPower: true, biomeArt: true },
  park_japanese: { name: 'Japanese garden', w: 2, h: 2, image: '/assets/buildings/park_japanese.png', noPower: true, biomeArt: true },
  park_community: { name: 'Community garden', w: 2, h: 2, image: '/assets/buildings/park_community.png', noPower: true, biomeArt: true },
  park_bandstand: { name: 'Bandstand', w: 2, h: 2, image: '/assets/buildings/park_bandstand.png', noPower: true, biomeArt: true },
  grandcentral: { name: 'Grand Central', w: 6, h: 3, image: '/assets/buildings/grandcentral.png', frames: 8, frameMs: 500, railRow: 2 },
  christmastree: { name: 'Christmas tree', w: 2, h: 4, image: '/assets/buildings/christmastree.png' },
  solar: { name: 'Solar farm', w: 4, h: 4, image: '/assets/buildings/solar.png', biomeArt: 'ground' },
  // a turning rotor (art/prototype/utilities/wind_turbine.py), in the colours of the land under it
  windturbine: { name: 'Wind turbine', w: 2, h: 2, image: '/assets/buildings/windturbine.png', frames: 4, frameMs: 150, biomeArt: 'ground' },
  tidal: { name: 'Tidal power plant', w: 4, h: 3, image: '/assets/buildings/tidal.png', nightFrames: 1, biomeArt: 'ground' },
  fusion: { name: 'Fusion power plant', w: 6, h: 6, image: '/assets/buildings/fusion.png', nightFrames: 2, nightFrameMs: 700, biomeArt: 'ground' },
  // the rocket on its pad is a sprite of its own (client/src/rockets.ts)
  spaceport: { name: 'Spaceport', w: 9, h: 9, image: '/assets/buildings/spaceport.png', nightFrames: 2, nightFrameMs: 700, biomeArt: true },
  moonrockmuseum: { name: 'Moon rock museum', w: 4, h: 4, image: '/assets/buildings/moonrockmuseum.png', nightFrames: 1, biomeArt: true },
  ...moduleBuildings(),
};
/** The Moon base's modules (art/prototype/moon/moonbase.py): drawn on see-through ground, so they stand on the plot's
 *  own regolith; no power on the Moon's grid (they make and keep their own). */
function moduleBuildings(): Record<string, CustomDef> {
  // night lights: frames in the -night strip (two: a blinking beacon)
  const night: Partial<Record<ModuleId, number>> = {
    lander: 2,
    habitat: 2,
    control: 2,
    dish: 2,
    lab: 1,
    hydroponics: 1,
    icemine: 1,
    he3mine: 2,
    garage: 1,
    fuelcell: 1,
    pad: 1,
  };
  // moving while they run: frames in the -work strip (art/prototype/moon/moonbase.py WORK_FRAMES)
  const work: Partial<Record<ModuleId, number>> = { he3mine: 8 };
  const out: Record<string, CustomDef> = {};
  for (const m of Object.values(MODULES))
    out[`moon_${m.id}`] = {
      name: m.name,
      w: m.w,
      h: m.h,
      image: `/assets/buildings/moon_${m.id}.png`,
      noPower: true,
      ...(m.oldSizes ? { oldSizes: m.oldSizes } : {}),
      ...(night[m.id] ? { nightFrames: night[m.id], nightFrameMs: 700 } : {}),
      ...(work[m.id] ? { workFrames: work[m.id], workFrameMs: 200 } : {}),
    };
  // a supply canister: a kind for each contents, each in its colours (moon_canister itself: the water one's picture)
  for (const holds of CANISTER_HOLDS) out[canisterKind(holds)] = { ...out.moon_canister, image: `/assets/buildings/${canisterKind(holds)}.png` };
  out.moon_canister = { ...out.moon_canister, image: `/assets/buildings/${canisterKind('water')}.png` };
  return out;
}

/**
 * Grand Central: a landmark station on an east-west rail line, one per city. It unlocks the first time the
 * city's rail network reaches another mayor's city. Its bottom row is real rail, so trains run through it.
 */
export const GRAND_CENTRAL = {
  unlock: "Connect your rail network to another mayor's city",
  benefits: [
    'Homes and businesses within 20 tiles count as served by rail: fewer car trips',
    'Rail-linked neighbours bring 50% more demand',
    'Built over an east-west rail line: the track stays, and trains run through',
  ],
};
/** A placed custom building: kind and footprint top-left. */
export interface CustomBuilding {
  kind: string;
  x: number;
  y: number;
  /** a university's research funding (science.ts FUNDING_LEVELS); absent = 1 */
  funding?: number;
}
