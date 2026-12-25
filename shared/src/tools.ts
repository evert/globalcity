import { copy } from './copy/index.ts';
import * as T from './tiles.ts';
import { isResearched } from './science.ts';
import { DISCOVERIES, ROVER_LAUNCH_MILESTONE } from './discover.ts';
import { DEPOT_MILESTONE } from './depot.ts';
import { ROOMS, isRoomId, type DomeId, type RoomId } from './dome.ts';
import { MARS_BASE } from './baseworld.ts';
import { MARSBASE_MILESTONE, MARS_PEOPLE, MARS_STEPS, STEEL_MILESTONE, SUSTAINED_MILESTONE } from './marsmilestone.ts';
import { STACK_FRAMES, TERMINAL_H, TERMINAL_KINDS, TERMINAL_W, TRADE_MILESTONE, terminalRailRow } from './terminal.ts';
import {
  CRATE_HOLDS,
  canisterKind,
  crateKind,
  defOf,
  isCanisterHolds,
  MARS_ONLY_MODULES,
  MODULES,
  MOONBASE_MILESTONE,
  STATION_SIDES,
  stationKind,
  type CrateHolds,
  type ModuleId,
  type StationSide,
} from './lunar.ts';
import { stationSize } from './marsstation.ts';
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
import type { LineId } from './workshop.ts';
import { VENUS_LANDERS } from './venus.ts';
import { IMPACT } from './asteroid.ts';
import { FUSION_BURN_KG_DAY, FUSION_MILESTONE, HELIUM3_MILESTONE } from './helium3.ts';

export type ToolId =
  | 'query'
  | 'bulldozer'
  | 'road'
  | 'track'
  | FarmToolId
  | 'rail'
  | 'wire'
  | 'pipe'
  | 'buried'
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
  | 'missioncontrol'
  | 'helibase'
  | 'groundstation'
  | 'asteroidstone'
  | 'roveryard'
  | 'depot'
  | 'terminal'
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
  | `moon_canister_${CrateHolds}`
  | 'mars_lander'
  | 'mars_lander_crew'
  | 'mars_pad'
  | `mars_station_${StationSide}`
  | `mars_room_${RoomId}`
  | `moon_crate_${ModuleId}`
  | 'moon_dish'
  | 'moon_garage'
  | 'moon_pad'
  | 'moon_solar'
  | 'moon_battery'
  | 'moon_fuelplant'
  | 'moon_store'
  | 'moon_workshop'
  | `moon_${DomeId}`
  | 'moon_airplant'
  | 'moon_freight'
  | 'moon_soilmine'
  | 'moon_smelter';

/** A farmer's own tools: what they do is asked of the server as a farm's order (farmmsg.ts FarmOp), not as a build. */
export const FARM_TOOL_IDS = ['field', 'pasture', 'unfield', 'lot', 'silo', 'cowbarn', 'pump'] as const;
export type FarmToolId = (typeof FARM_TOOL_IDS)[number];
export const isFarmTool = (id: ToolId): id is FarmToolId => (FARM_TOOL_IDS as readonly string[]).includes(id);

export interface ToolDef {
  id: ToolId;
  name: string;
  cost: number;
  /** footprint side in tiles; 1 for single-tile tools */
  size: 1 | 2 | 3 | 4 | 5 | 6 | 8 | 9;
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
  /** hidden from each city until it has this milestone (its id in the city's unlocked list): no button, no hotkey, and the
   *  server refuses it (toolHidden) */
  milestone?: string;
  hotkey: string;
  /** representative tile id used for the toolbar icon */
  icon: number;
}

// Costs follow SimCity Classic / Micropolis.
type MarsKind = 'mars_lander' | 'mars_lander_crew' | 'mars_pad';
/** Mars's own landers and pad: kind, size, the module it is. */
const MARS_KINDS: readonly [MarsKind, number, ModuleId][] = [
  ['mars_lander', 3, 'lander'],
  ['mars_lander_crew', 3, 'lander'],
  ['mars_pad', 5, 'pad'],
];
export const TOOLS: Record<ToolId, ToolDef> = {
  query: { id: 'query', name: copy.buildings.tools.query.name, cost: 0, size: 1, hotkey: 'q', icon: T.FOUNTAIN },
  bulldozer: { id: 'bulldozer', name: copy.buildings.tools.bulldozer.name, cost: 1, size: 1, hotkey: 'b', icon: T.RUBBLE },
  road: {
    id: 'road',
    name: copy.buildings.tools.road.name,
    cost: 10,
    size: 1,
    hotkey: 'r',
    icon: T.ROADS,
    tradeoff: copy.buildings.tools.road.tradeoff(gameYearAmount(UPKEEP_ROAD)),
  },
  // a farm's dirt track (farm.ts): no city has it (applyBuildRules)
  track: { id: 'track', name: copy.farm.tools.track, cost: 2, size: 1, hotkey: '', icon: T.DIRT },
  field: { id: 'field', name: copy.farm.tools.field, cost: 0, size: 1, hotkey: '', icon: T.DIRT },
  pasture: { id: 'pasture', name: copy.farm.tools.pasture, cost: 0, size: 1, hotkey: '', icon: T.DIRT },
  unfield: { id: 'unfield', name: copy.farm.tools.unfield, cost: 0, size: 1, hotkey: '', icon: T.DIRT },
  lot: { id: 'lot', name: copy.farm.tools.lot, cost: 0, size: 1, hotkey: '', icon: T.DIRT },
  silo: { id: 'silo', name: copy.farm.tools.silo, cost: 60_000, size: 2, custom: 'farmsilo', hotkey: '', icon: T.DIRT },
  cowbarn: { id: 'cowbarn', name: copy.farm.tools.cowbarn, cost: 70_000, size: 2, w: 3, h: 2, custom: 'farmcowbarn', hotkey: '', icon: T.DIRT },
  pump: { id: 'pump', name: copy.farm.tools.pump, cost: 45_000, size: 1, custom: 'farmpump', hotkey: '', icon: T.DIRT },
  // Paints bike lanes on a road, or lays a road with them (the road's cost on top): green, orange in most of Europe,
  // blue in Japan (bikelanes.ts)
  bikelane: {
    id: 'bikelane',
    name: copy.buildings.tools.bikelane.name,
    cost: 25,
    size: 1,
    hotkey: '7',
    icon: T.BIKE_GREEN_BASE + (T.ROADS - T.ROADBASE),
    tradeoff: copy.buildings.tools.bikelane.tradeoff(gameYearAmount(UPKEEP_BIKE_LANE), gameYearAmount(UPKEEP_ROAD), BIKE_TRIP_MAX, BIKE_LAND_VALUE_RANGE),
  },
  rail: { id: 'rail', name: copy.buildings.tools.rail.name, cost: 20, size: 1, hotkey: 't', icon: T.LHRAIL },
  wire: { id: 'wire', name: copy.buildings.tools.wire.name, cost: 5, size: 1, hotkey: 'i', icon: T.LHPOWER },
  // (Mars bases only: marspipe.ts)
  pipe: { id: 'pipe', name: copy.moonBuildings.pipe.name, cost: 0, size: 1, hotkey: '', icon: T.DIRT },
  // on bare ground only; anything can be built on it after (researched: science.ts)
  buried: { id: 'buried', name: copy.buildings.tools.buried.name, cost: 15, size: 1, hotkey: '', icon: T.BURIEDBASE + 10 },
  park: { id: 'park', name: copy.buildings.tools.park.name, cost: 10, size: 1, hotkey: 'p', icon: T.WOODS },
  residential: { id: 'residential', name: copy.buildings.tools.residential.name, cost: 100, size: 3, base: T.RESBASE, hotkey: '1', icon: T.FREEZ },
  commercial: { id: 'commercial', name: copy.buildings.tools.commercial.name, cost: 100, size: 3, base: T.COMBASE, hotkey: '2', icon: T.COMCLR },
  industrial: { id: 'industrial', name: copy.buildings.tools.industrial.name, cost: 100, size: 3, base: T.INDBASE, hotkey: '3', icon: T.INDCLR },
  fire: { id: 'fire', name: copy.buildings.tools.fire.name, cost: 500, size: 3, base: T.FIRESTBASE, hotkey: 'f', icon: T.FIRESTATION },
  police: { id: 'police', name: copy.buildings.tools.police.name, cost: 500, size: 3, base: T.POLICESTBASE, hotkey: 'l', icon: T.POLICESTATION },
  coal: { id: 'coal', name: copy.buildings.tools.coal.name, cost: 3000, size: 4, base: T.COALBASE, hotkey: 'c', icon: T.POWERPLANT },
  nuclear: { id: 'nuclear', name: copy.buildings.tools.nuclear.name, cost: 50000, size: 4, base: T.NUCLEARBASE, hotkey: 'n', icon: T.NUCLEAR },
  stadium: { id: 'stadium', name: copy.buildings.tools.stadium.name, cost: 50_000, size: 4, base: T.STADIUMBASE, hotkey: 'm', icon: T.STADIUM },
  seaport: { id: 'seaport', name: copy.buildings.tools.seaport.name, cost: 3000, size: 4, base: T.PORTBASE, hotkey: 'o', icon: T.PORT },
  airport: { id: 'airport', name: copy.buildings.tools.airport.name, cost: 10000, size: 6, base: T.AIRPORTBASE, hotkey: 'j', icon: T.AIRPORT },
  cityhall: { id: 'cityhall', name: copy.buildings.tools.cityhall.name, cost: 6000, size: 4, base: T.CITYHALLBASE, hotkey: 'u', icon: T.CITYHALL },
  school: { id: 'school', name: copy.buildings.tools.school.name, cost: 1500, size: 3, base: T.SCHOOLBASE, hotkey: 'e', icon: T.SCHOOL },
  // one turbine on a 2x2 lot (CUSTOM_BUILDINGS.windturbine), placed many times; old cities keep their 4x4 tile farms
  windfarm: {
    id: 'windfarm',
    name: copy.buildings.tools.windfarm.name,
    cost: 400,
    size: 3,
    w: 2,
    h: 2,
    custom: 'windturbine',
    hotkey: 'z',
    icon: T.CUSTOMCENTRE,
  },
  offshore: { id: 'offshore', name: copy.buildings.tools.offshore.name, cost: 4000, size: 4, base: T.OFFSHOREBASE, hotkey: 'x', icon: T.OFFSHORE },
  solar: { id: 'solar', name: copy.buildings.tools.solar.name, cost: 2500, size: 4, w: 4, h: 4, custom: 'solar', hotkey: '5', icon: T.CUSTOMCENTRE },
  university: {
    id: 'university',
    name: copy.buildings.tools.university.name,
    cost: 8000,
    size: 5,
    w: 5,
    h: 4,
    custom: 'university',
    hotkey: 'y',
    icon: T.CUSTOMCENTRE,
  },
  grandcentral: {
    id: 'grandcentral',
    name: copy.buildings.tools.grandcentral.name,
    cost: 25000,
    size: 6,
    w: 6,
    h: 3,
    custom: 'grandcentral',
    hot: { x: 2, y: 2 },
    hotkey: 'k',
    icon: T.CUSTOMCENTRE,
  },
  observatory: {
    id: 'observatory',
    name: copy.buildings.tools.observatory.name,
    cost: 7000,
    size: 4,
    w: 4,
    h: 4,
    custom: 'observatory',
    hotkey: '6',
    icon: T.CUSTOMCENTRE,
  },
  // A 2x2 park (BIG_PARKS): not in the toolbar; the park tool lays one for a 2x2 box and now and then in a big one.
  // `size` only says it isn't a single tile (its footprint is w x h, anchored at its south-east tile).
  bigpark: { id: 'bigpark', name: copy.buildings.tools.bigpark.name, cost: 40, size: 3, w: 2, h: 2, custom: 'park_formal', hotkey: '', icon: T.WOODS },
  christmastree: {
    id: 'christmastree',
    name: copy.buildings.tools.christmastree.name,
    cost: 500,
    size: 4,
    w: 2,
    h: 4,
    custom: 'christmastree',
    hotkey: '4',
    icon: T.CUSTOMCENTRE,
  },
  // unlocked by the discovery milestones (discover.ts): going to the Moon, going to Mars
  tidal: { id: 'tidal', name: copy.buildings.tools.tidal.name, cost: 8000, size: 4, w: 4, h: 3, custom: 'tidal', hotkey: '9', icon: T.CUSTOMCENTRE },
  spaceport: {
    id: 'spaceport',
    name: copy.buildings.tools.spaceport.name,
    cost: 1_000_000,
    size: 9,
    w: 9,
    h: 9,
    custom: 'spaceport',
    hotkey: '0',
    icon: T.CUSTOMCENTRE,
    tradeoff: copy.buildings.tools.spaceport.tradeoff,
  },
  // runs on helium 3 (helium3.ts): researched after Helium 3 mining, and a secret until the city has mined some
  fusion: {
    id: 'fusion',
    name: copy.buildings.tools.fusion.name,
    cost: 400_000,
    size: 6,
    w: 6,
    h: 6,
    custom: 'fusion',
    milestone: HELIUM3_MILESTONE.id,
    hotkey: '8',
    icon: T.CUSTOMCENTRE,
  },
  // the Moon base milestone's reward (lunar.ts)
  moonrockmuseum: {
    id: 'moonrockmuseum',
    name: copy.buildings.tools.moonrockmuseum.name,
    cost: 20_000,
    size: 4,
    w: 4,
    h: 4,
    custom: 'moonrockmuseum',
    hotkey: '',
    icon: T.CUSTOMCENTRE,
  },
  // the Mars base milestone's reward (marsmilestone.ts): its city's industry pays more tax (sim.ts)
  missioncontrol: {
    id: 'missioncontrol',
    name: copy.buildings.tools.missioncontrol.name,
    cost: 30_000, // (the museum's $20,000 for 4×4, by its footprint)
    size: 6,
    w: 6,
    h: 4,
    custom: 'missioncontrol',
    hotkey: '',
    icon: T.CUSTOMCENTRE,
  },
  // the fourth Venus lander's reward (venus.ts fireHelicopters)
  helibase: {
    id: 'helibase',
    name: copy.buildings.tools.helibase.name,
    cost: 250_000,
    size: 4,
    w: 4,
    h: 4,
    custom: 'helibase',
    hotkey: '',
    icon: T.CUSTOMCENTRE,
    tradeoff: copy.buildings.tools.helibase.tradeoff,
  },
  // the solar watch probe's (sunwatch.ts): hidden until it is in place
  groundstation: {
    id: 'groundstation',
    name: copy.buildings.tools.groundstation.name,
    cost: 20_000,
    size: 3,
    w: 2,
    h: 2,
    custom: 'groundstation',
    hotkey: '',
    icon: T.CUSTOMCENTRE,
  },
  // a city's whose rocket hit an asteroid that then missed the Earth (asteroid.ts): hidden until then
  asteroidstone: {
    id: 'asteroidstone',
    name: copy.buildings.tools.asteroidstone.name,
    cost: 5_000, // (the museum's $20,000 for 4×4, by its footprint)
    size: 3,
    w: 2,
    h: 2,
    custom: 'asteroidstone',
    hotkey: '',
    icon: T.CUSTOMCENTRE,
  },
  // practice for the city's Mars rover (roveryard.ts): researched with Mars rovers, and a secret until 10 minutes after
  // the city's first rover lifted off (discover.ts ROVER_LAUNCH_MILESTONE)
  roveryard: {
    id: 'roveryard',
    name: copy.buildings.tools.roveryard.name,
    cost: 25_000,
    size: 5,
    w: 5,
    h: 3,
    custom: 'roveryard',
    milestone: ROVER_LAUNCH_MILESTONE.id,
    hotkey: '',
    icon: T.CUSTOMCENTRE,
    tradeoff: copy.buildings.tools.roveryard.tradeoff,
  },
  // the reward for the city's Mars rover's drive (depot.ts): its robot crews rebuild what disasters knock down; a
  // secret till then
  depot: {
    id: 'depot',
    name: copy.buildings.tools.depot.name,
    cost: 250_000,
    size: 4,
    w: 4,
    h: 4,
    custom: 'depot',
    milestone: DEPOT_MILESTONE.id,
    hotkey: '',
    icon: T.CUSTOMCENTRE,
    tradeoff: copy.buildings.tools.depot.tradeoff,
  },
  // unlocked by a city's first trade; which kind stands there is the coast's to say (terminal.ts)
  terminal: {
    id: 'terminal',
    name: copy.buildings.tools.terminal.name,
    cost: 250_000,
    size: 8,
    w: TERMINAL_W,
    h: TERMINAL_H,
    custom: 'terminal_s',
    milestone: TRADE_MILESTONE.id,
    hot: { x: 3, y: 2 },
    hotkey: '',
    icon: T.CUSTOMCENTRE,
    tradeoff: copy.buildings.tools.terminal.tradeoff,
  },
  ...moduleTools(),
};
/** The Moon base's modules as tools (lunar.ts MODULES): free to place, from what has landed. */
type ModuleTool =
  | MarsKind
  | `mars_station_${StationSide}`
  | `mars_room_${RoomId}`
  | `moon_${ModuleId}`
  | `moon_canister_${CrateHolds}`
  | `moon_crate_${ModuleId}`;
function moduleTools(): Record<ModuleTool, ToolDef> {
  const out = {} as Record<ModuleTool, ToolDef>;
  // (a 1x1 is placed where it's clicked: footprintOrigin)
  const size = (w: number, h: number): ToolDef['size'] => (w === 1 && h === 1 ? 1 : w === 4 && h === 4 ? 4 : w === 5 && h === 5 ? 5 : 3);
  for (const m of Object.values(MODULES)) {
    const id = `moon_${m.id}` as const;
    out[id] = { id, name: m.name, cost: 0, size: size(m.w, m.h), w: m.w, h: m.h, custom: id, hotkey: '', icon: T.CUSTOMCENTRE };
  }
  // (a supply canister of each contents: the server puts them down, moonbases.ts stow; never the toolbar's)
  for (const holds of CRATE_HOLDS) {
    const id = canisterKind(holds);
    out[id] = { ...out.moon_canister, id, custom: id };
  }
  // (a dome's rooms: dome.ts; put up inside one, marsbase.ts)
  for (const r of Object.values(ROOMS)) {
    const id = roomTool(r.id);
    out[id] = { id, name: copy.moonBuildings.rooms[r.id].name, cost: 0, size: size(r.w, r.h), w: r.w, h: r.h, hotkey: '', icon: T.CUSTOMCENTRE };
  }
  // Mars's landers and pads (bigger than the Moon's: baseworld.ts MARS_BASE), and its crates: the server puts them down
  for (const [id, w, of] of MARS_KINDS) out[id] = { ...out[`moon_${of}`], id, size: size(w, w), w, h: w, custom: id };
  // (a freight station at a dome's gate: the station's own tool puts it there, marsstation.ts gateAt)
  for (const side of STATION_SIDES) {
    const id = stationKind(side);
    out[id] = { ...out.moon_freight, id, ...stationSize(side), custom: id };
  }
  for (const m of Object.values(MODULES)) {
    const id = crateKind(m.id);
    out[id] = { ...out.moon_canister, id, name: defOf(m.id, MARS_BASE).name, custom: id };
  }
  return out;
}
/** The tool of a room in a dome, and the room a tool is. */
export function roomTool<R extends RoomId>(id: R): `mars_room_${R}` {
  return `mars_room_${id}`;
}
export const roomOfTool = (tool: ToolId): RoomId | null => {
  const id = tool.startsWith('mars_room_') ? tool.slice(10) : '';
  return isRoomId(id) ? id : null;
};
/** The tool a line is laid with (workshop.ts), and the line a tool lays; null: none. */
export const LINE_TOOL: Record<LineId, 'wire' | 'rail' | 'pipe'> = { cable: 'wire', track: 'rail', pipe: 'pipe' };
export const lineOfTool = (tool: ToolId): LineId | null => (tool === 'wire' ? 'cable' : tool === 'rail' ? 'track' : tool === 'pipe' ? 'pipe' : null);
/** The tool of a Moon base module. */
export const moduleTool = (id: ModuleId): ToolId => `moon_${id}`;

export const TOOL_ORDER: ToolId[] = [
  'query',
  'bulldozer',
  'road',
  'bikelane',
  'rail',
  'wire',
  'buried',
  'park',
  'residential',
  'commercial',
  'industrial',
  'fire',
  'helibase',
  'depot',
  'police',
  'christmastree',
  'asteroidstone',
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
  'groundstation',
  'moonrockmuseum',
  'missioncontrol',
  'roveryard',
  'stadium',
  'seaport',
  'airport',
  'spaceport',
  'grandcentral',
  'terminal',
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
TOOLS.coal.tradeoff = copy.buildings.tools.coal.tradeoff(fmtPower(COAL_POWER));
TOOLS.nuclear.tradeoff = copy.buildings.tools.nuclear.tradeoff(fmtPower(NUCLEAR_POWER), TOOLS.nuclear.cost);
TOOLS.windfarm.tradeoff = copy.buildings.tools.windfarm.tradeoff(fmtPower(WIND_POWER), fmtPower(WIND_TURBINE_PEAK));
TOOLS.offshore.tradeoff = copy.buildings.tools.offshore.tradeoff(fmtPower(OFFSHORE_POWER));
TOOLS.tidal.tradeoff = copy.buildings.tools.tidal.tradeoff(fmtPower(TIDAL_POWER), fmtPower(TIDAL_PEAK));
TOOLS.fusion.tradeoff = copy.buildings.tools.fusion.tradeoff(fmtPower(FUSION_POWER), FUSION_BURN_KG_DAY);
TOOLS.solar.tradeoff = copy.buildings.tools.solar.tradeoff(fmtPower(SOLAR_PEAK));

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
  | 'offshore'
  | 'buried';
export interface MilestoneDef {
  name: string;
  tool: ToolId;
  pop: number;
  max?: number;
  benefits: string[];
  /** the news when a city reaches it, after "15,000 people!" (whole sentences) */
  news: string;
  centres: number[];
  /** a secret until the world has researched it: not in the toolbar, the Milestones panel or the count of milestones
   *  before then, and never the next step while it waits (buried power lines) */
  afterResearch?: boolean;
  /** the name mid-sentence, when it isn't simply the name in lower case (a proper noun) */
  lower?: string;
  /** seasonal: it can only be built in these months (0 = January, UTC); `seasonName` names them for the UI */
  months?: number[];
  seasonName?: string;
}
export const MILESTONE_BUILDINGS: Record<MilestoneBuilding, MilestoneDef> = {
  fire: {
    name: copy.buildings.milestoneBuildings.fire.name,
    tool: 'fire',
    news: copy.buildings.milestoneBuildings.fire.news,
    pop: 15_000,
    centres: [T.FIRESTATION],
    benefits: [
      copy.buildings.milestoneBuildings.fire.benefits.firesCanBreakOutFrom,
      copy.buildings.milestoneBuildings.fire.benefits.protects12TilesAroundIt,
      copy.buildings.milestoneBuildings.fire.benefits.needsPower,
    ],
  },
  christmastree: {
    name: copy.buildings.milestoneBuildings.christmastree.name,
    lower: copy.buildings.milestoneBuildings.christmastree.lower,
    tool: 'christmastree',
    news: copy.buildings.milestoneBuildings.christmastree.news,
    pop: 20_000,
    centres: [],
    months: [11],
    seasonName: copy.buildings.milestoneBuildings.christmastree.seasonName,
    benefits: [
      copy.buildings.milestoneBuildings.christmastree.benefits.lotsWithinTilesGainLand(CHRISTMAS_TREE_RANGE),
      copy.buildings.milestoneBuildings.christmastree.benefits.canOnlyBeBuiltIn,
      copy.buildings.milestoneBuildings.christmastree.benefits.itsLightsGlowAtNight,
      copy.buildings.milestoneBuildings.christmastree.benefits.needsPower,
    ],
  },
  police: {
    name: copy.buildings.milestoneBuildings.police.name,
    tool: 'police',
    news: copy.buildings.milestoneBuildings.police.news,
    pop: 30_000,
    centres: [T.POLICESTATION],
    benefits: [copy.buildings.milestoneBuildings.police.benefits.covers14Tiles, copy.buildings.milestoneBuildings.police.benefits.needsPower],
  },
  cityhall: {
    name: copy.buildings.milestoneBuildings.cityhall.name,
    tool: 'cityhall',
    news: copy.buildings.milestoneBuildings.cityhall.news,
    pop: 75_000,
    max: 1,
    centres: [T.CITYHALL],
    benefits: [
      copy.buildings.milestoneBuildings.cityhall.benefits.n10TaxIncome,
      copy.buildings.milestoneBuildings.cityhall.benefits.crime40LowerAcrossCity,
      copy.buildings.milestoneBuildings.cityhall.benefits.onePerCity,
      copy.buildings.milestoneBuildings.cityhall.benefits.needsPower,
    ],
  },
  school: {
    name: copy.buildings.milestoneBuildings.school.name,
    tool: 'school',
    news: copy.buildings.milestoneBuildings.school.news,
    pop: 50_000,
    centres: [T.SCHOOL],
    benefits: [
      copy.buildings.milestoneBuildings.school.benefits.lotsWithinTilesGainLand(SCHOOL_RANGE),
      copy.buildings.milestoneBuildings.school.benefits.needsPower,
    ],
  },
  bikelane: {
    name: copy.buildings.milestoneBuildings.bikelane.name,
    lower: copy.buildings.milestoneBuildings.bikelane.lower,
    tool: 'bikelane',
    news: copy.buildings.milestoneBuildings.bikelane.news,
    pop: 65_000,
    centres: [],
    benefits: [
      copy.buildings.milestoneBuildings.bikelane.benefits.peopleWhoseTripWorkOr(BIKE_TRIP_MAX),
      copy.buildings.milestoneBuildings.bikelane.benefits.lotsWithinTilesGainLand(BIKE_LAND_VALUE_RANGE),
      copy.buildings.milestoneBuildings.bikelane.benefits.yearTileKeepUp(gameYearAmount(UPKEEP_BIKE_LANE), gameYearAmount(UPKEEP_ROAD)),
    ],
  },
  seaport: {
    name: copy.buildings.milestoneBuildings.seaport.name,
    tool: 'seaport',
    news: copy.buildings.milestoneBuildings.seaport.news,
    pop: 100_000,
    centres: [T.PORT],
    benefits: [
      copy.buildings.milestoneBuildings.seaport.benefits.industryPaysMoreTax(Math.round(SEAPORT_IND_TAX_BOOST * 100)),
      copy.buildings.milestoneBuildings.seaport.benefits.mustTouchWater,
      copy.buildings.milestoneBuildings.seaport.benefits.somePollution,
      copy.buildings.milestoneBuildings.seaport.benefits.needsPower,
    ],
  },
  nuclear: {
    name: copy.buildings.milestoneBuildings.nuclear.name,
    tool: 'nuclear',
    news: copy.buildings.milestoneBuildings.nuclear.news,
    pop: 150_000,
    centres: [T.NUCLEAR],
    benefits: [
      copy.buildings.milestoneBuildings.nuclear.benefits.clean(fmtPower(NUCLEAR_POWER)),
      copy.buildings.milestoneBuildings.nuclear.benefits.needsWorldHaveResearchedNuclear,
      copy.buildings.milestoneBuildings.nuclear.benefits.meltsDownIfItCatches,
      copy.buildings.milestoneBuildings.nuclear.benefits.build(TOOLS.nuclear.cost),
    ],
  },
  university: {
    name: copy.buildings.milestoneBuildings.university.name,
    tool: 'university',
    news: copy.buildings.milestoneBuildings.university.news,
    pop: 200_000,
    max: 1,
    centres: [],
    benefits: [
      copy.buildings.milestoneBuildings.university.benefits.lotsWithin12TilesGain,
      copy.buildings.milestoneBuildings.university.benefits.industrialDemandBoost,
      copy.buildings.milestoneBuildings.university.benefits.reducesNeedForPolice,
      copy.buildings.milestoneBuildings.university.benefits.nuclearPlantsMeltDownHalf,
      copy.buildings.milestoneBuildings.university.benefits.onePerCity,
      copy.buildings.milestoneBuildings.university.benefits.needsPower,
    ],
  },
  stadium: {
    name: copy.buildings.milestoneBuildings.stadium.name,
    tool: 'stadium',
    news: copy.buildings.milestoneBuildings.stadium.news,
    pop: 250_000,
    centres: [T.STADIUM, T.FULLSTADIUM],
    benefits: [
      copy.buildings.milestoneBuildings.stadium.benefits.residentialDemandBoost,
      copy.buildings.milestoneBuildings.stadium.benefits.hostsFootballGames,
      copy.buildings.milestoneBuildings.stadium.benefits.needsPower,
    ],
  },
  airport: {
    name: copy.buildings.milestoneBuildings.airport.name,
    tool: 'airport',
    news: copy.buildings.milestoneBuildings.airport.news,
    pop: 500_000,
    centres: [T.AIRPORT],
    benefits: [
      copy.buildings.milestoneBuildings.airport.benefits.commercialDemandBoostOnceAnother,
      copy.buildings.milestoneBuildings.airport.benefits.planesFlyBetweenYourCity,
      copy.buildings.milestoneBuildings.airport.benefits.somePollution,
      copy.buildings.milestoneBuildings.airport.benefits.needsPower,
    ],
  },
  offshore: {
    name: copy.buildings.milestoneBuildings.offshore.name,
    tool: 'offshore',
    news: copy.buildings.milestoneBuildings.offshore.news,
    pop: 300_000,
    centres: [T.OFFSHORE],
    benefits: [
      copy.buildings.milestoneBuildings.offshore.benefits.aboutCleanPowerFromSteadier(fmtPower(OFFSHORE_POWER)),
      copy.buildings.milestoneBuildings.offshore.benefits.mustBePlacedEntirelyOn,
      copy.buildings.milestoneBuildings.offshore.benefits.connectItShoreWithUnderwater,
      copy.buildings.milestoneBuildings.offshore.benefits.yearRun(gameYearAmount(UPKEEP_OFFSHORE)),
    ],
  },
  buried: {
    name: copy.buildings.milestoneBuildings.buried.name,
    lower: copy.buildings.milestoneBuildings.buried.lower,
    tool: 'buried',
    news: copy.buildings.milestoneBuildings.buried.news,
    pop: 350_000,
    centres: [],
    afterResearch: true,
    benefits: [copy.buildings.milestoneBuildings.buried.benefits.bareGroundOnly, copy.buildings.milestoneBuildings.buried.benefits.buildOnIt],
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
  'buried',
  'airport',
];
/** Seasonal buildings (the Christmas tree) unlock with population like the rest, but they are not milestones: a city
 *  can't be held back from all its milestones by the time of year. */
export const isSeasonal = (b: MilestoneBuilding): boolean => MILESTONE_BUILDINGS[b].months !== undefined;
/** The milestones proper: the population ladder without the seasonal buildings. */
export const MILESTONE_LADDER: readonly MilestoneBuilding[] = MILESTONE_ORDER.filter((b) => !isSeasonal(b));
/** Milestones not won by population: Grand Central (a rail link), contributing to science (science.ts), the hidden
 *  discoveries of the Moon and Mars (discover.ts), a base on the Moon (lunar.ts) and on Mars with its steps and its
 *  people (marsmilestone.ts), its first helium 3 and the city's first fusion power (helium3.ts), its first rover to Mars (discover.ts). Venus' (venus.ts) counts by its steps,
 *  where its landers can fly. */
export const SPECIAL_MILESTONES: readonly string[] = [
  'grandcentral',
  'science',
  ...DISCOVERIES.map((d) => d.id),
  MOONBASE_MILESTONE.id,
  ...MARS_STEPS.map((s) => s.id),
  MARSBASE_MILESTONE.id,
  ...MARS_PEOPLE.map((s) => s.id),
  STEEL_MILESTONE.id,
  SUSTAINED_MILESTONE.id,
  HELIUM3_MILESTONE.id,
  FUSION_MILESTONE.id,
  ROVER_LAUNCH_MILESTONE.id,
  DEPOT_MILESTONE.id,
  TRADE_MILESTONE.id,
];
/** Everything the Milestones panel lists: the population ladder plus the special milestones. */
export const MILESTONE_TOTAL = MILESTONE_LADDER.length + SPECIAL_MILESTONES.length;
/** Is milestone building b still a secret (MilestoneDef.afterResearch) with this much science in the world's pool? */
export const milestoneSecret = (b: MilestoneBuilding, sciencePool: number): boolean =>
  !!MILESTONE_BUILDINGS[b].afterResearch && !isResearched(MILESTONE_BUILDINGS[b].tool, sciencePool);
/** Percentage of milestones a city has unlocked, from its unlocked list (ladder, grandfathered and the specials). A
 *  step that also needs research (bike lanes, nuclear, offshore wind: science.ts) only counts once the world's
 *  research pool `sciencePool` has it: until then the city can't build it either. `venus`: how many of its requests on
 *  Venus it has answered, each a milestone; null where the landers don't fly (a setting), and none of them counts. */
export const milestonePercent = (unlocked: readonly string[], sciencePool: number, venus: number | null = null): number =>
  Math.round(
    (100 *
      (new Set(
        unlocked.filter(
          (b) => SPECIAL_MILESTONES.includes(b) || ((MILESTONE_LADDER as readonly string[]).includes(b) && isResearched(b as ToolId, sciencePool)),
        ),
      ).size +
        Math.min(venus ?? 0, VENUS_LANDERS.length))) /
      (MILESTONE_TOTAL - MILESTONE_LADDER.filter((b) => milestoneSecret(b, sciencePool)).length + (venus === null ? 0 : VENUS_LANDERS.length)),
  );
/** Is tool `id` still hidden from a city with these milestones (ToolDef.milestone: the fusion plant)? */
export const toolHidden = (id: ToolId, unlocked: readonly string[]): boolean => {
  const m = TOOLS[id].milestone;
  return m !== undefined && !unlocked.includes(m);
};
export const isMilestoneTool = (t: ToolId): t is MilestoneBuilding => t in MILESTONE_BUILDINGS;
/** A tool's name for more than one ("Nuclear power plants", "Roads with bike lanes"). */
export const toolPlural = (t: ToolId): string => (t === 'bikelane' ? copy.buildings.toolPlural.roadsWithBikeLanes : `${TOOLS[t].name}s`);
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
/** The next milestone above a peak population, or null when all are reached (seasonal buildings aren't milestones, nor
 *  one still a secret with this much science in the world's pool: milestoneSecret). */
export function nextMilestone(peakPop: number, sciencePool = Infinity): { building: MilestoneBuilding; pop: number } | null {
  const b = MILESTONE_LADDER.find((k) => peakPop < MILESTONE_BUILDINGS[k].pop && !milestoneSecret(k, sciencePool));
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
  university: { name: copy.buildings.customBuildings.university.name, w: 5, h: 4, image: '/assets/buildings/university.png', biomeArt: true },
  observatory: {
    name: copy.buildings.customBuildings.observatory.name,
    w: 4,
    h: 4,
    image: '/assets/buildings/observatory.png',
    nightFrames: 2,
    nightFrameMs: 700,
    biomeArt: true,
  },
  // 2x2 parks (art/prototype/parks/parks.py), laid by the park tool (the bigpark tool, BIG_PARKS)
  park_formal: { name: copy.buildings.customBuildings.park_formal.name, w: 2, h: 2, image: '/assets/buildings/park_formal.png', noPower: true, biomeArt: true },
  park_pond: { name: copy.buildings.customBuildings.park_pond.name, w: 2, h: 2, image: '/assets/buildings/park_pond.png', noPower: true, biomeArt: true },
  park_playground: {
    name: copy.buildings.customBuildings.park_playground.name,
    w: 2,
    h: 2,
    image: '/assets/buildings/park_playground.png',
    noPower: true,
    biomeArt: true,
  },
  park_japanese: {
    name: copy.buildings.customBuildings.park_japanese.name,
    w: 2,
    h: 2,
    image: '/assets/buildings/park_japanese.png',
    noPower: true,
    biomeArt: true,
  },
  park_community: {
    name: copy.buildings.customBuildings.park_community.name,
    w: 2,
    h: 2,
    image: '/assets/buildings/park_community.png',
    noPower: true,
    biomeArt: true,
  },
  park_bandstand: {
    name: copy.buildings.customBuildings.park_bandstand.name,
    w: 2,
    h: 2,
    image: '/assets/buildings/park_bandstand.png',
    noPower: true,
    biomeArt: true,
  },
  grandcentral: {
    name: copy.buildings.customBuildings.grandcentral.name,
    w: 6,
    h: 3,
    image: '/assets/buildings/grandcentral.png',
    frames: 8,
    frameMs: 500,
    railRow: 2,
  },
  christmastree: { name: copy.buildings.customBuildings.christmastree.name, w: 2, h: 4, image: '/assets/buildings/christmastree.png' },
  solar: { name: copy.buildings.customBuildings.solar.name, w: 4, h: 4, image: '/assets/buildings/solar.png', biomeArt: 'ground' },
  // a turning rotor (art/prototype/utilities/wind_turbine.py), in the colours of the land under it
  windturbine: {
    name: copy.buildings.customBuildings.windturbine.name,
    w: 2,
    h: 2,
    image: '/assets/buildings/windturbine.png',
    frames: 4,
    frameMs: 150,
    biomeArt: 'ground',
  },
  // a farm's (farm.ts): put down by the farm's rules, by no tool (art: art/prototype/farm)
  farmhouse: { name: copy.farm.buildings.home, w: 4, h: 3, image: '/assets/farm/yard_red.png', noPower: true, biomeArt: true },
  farmsilo: { name: copy.farm.buildings.silo, w: 2, h: 2, image: '/assets/farm/silo.png', noPower: true, biomeArt: true },
  farmcowbarn: { name: copy.farm.buildings.cowbarn, w: 3, h: 2, image: '/assets/farm/cowbarn.png', noPower: true, biomeArt: true },
  farmpump: { name: copy.farm.buildings.pump, w: 1, h: 1, image: '/assets/farm/pump.png', frames: 4, frameMs: 200, noPower: true, biomeArt: true },
  tidal: { name: copy.buildings.customBuildings.tidal.name, w: 4, h: 3, image: '/assets/buildings/tidal.png', nightFrames: 1, biomeArt: 'ground' },
  fusion: {
    name: copy.buildings.customBuildings.fusion.name,
    w: 6,
    h: 6,
    image: '/assets/buildings/fusion.png',
    nightFrames: 2,
    nightFrameMs: 700,
    biomeArt: 'ground',
  },
  // the rocket on its pad is a sprite of its own (client/src/rockets.ts)
  spaceport: {
    name: copy.buildings.customBuildings.spaceport.name,
    w: 9,
    h: 9,
    image: '/assets/buildings/spaceport.png',
    nightFrames: 2,
    nightFrameMs: 700,
    biomeArt: true,
  },
  moonrockmuseum: {
    name: copy.buildings.customBuildings.moonrockmuseum.name,
    w: 4,
    h: 4,
    image: '/assets/buildings/moonrockmuseum.png',
    nightFrames: 1,
    biomeArt: true,
  },
  // its dish's beacon blinks at night (art/prototype/missioncontrol)
  missioncontrol: {
    name: copy.buildings.customBuildings.missioncontrol.name,
    w: 6,
    h: 4,
    image: '/assets/buildings/missioncontrol.png',
    nightFrames: 2,
    nightFrameMs: 700,
    biomeArt: true,
  },
  // (the helicopter on its pad is a picture of its own, drawn over it while it's home: client/src/renderer.ts)
  helibase: {
    name: copy.buildings.customBuildings.helibase.name,
    w: 4,
    h: 4,
    image: '/assets/buildings/helibase.png',
    nightFrames: 3,
    nightFrameMs: 700,
    biomeArt: true,
  },
  // its dish's beacon blinks at night (art/prototype/groundstation)
  groundstation: {
    name: copy.buildings.customBuildings.groundstation.name,
    w: 2,
    h: 2,
    image: '/assets/buildings/groundstation.png',
    nightFrames: 2,
    nightFrameMs: 700,
    biomeArt: true,
  },
  // the rover test yard (art/prototype/mars/roveryard.py): its panel is client/src/roveryard.ts
  // (art/prototype/terrain/asteroidstone.py)
  asteroidstone: {
    name: copy.buildings.customBuildings.asteroidstone.name,
    w: 2,
    h: 2,
    image: '/assets/buildings/asteroidstone.png',
    nightFrames: 1,
    noPower: true,
    biomeArt: true,
  },
  // an asteroid's (asteroid.ts IMPACT; art/prototype/terrain/crater.py): no tool builds one, and none clears it
  crater: {
    name: copy.buildings.customBuildings.crater.name,
    w: IMPACT.crater,
    h: IMPACT.crater,
    image: '/assets/buildings/crater.png',
    noPower: true,
    biomeArt: 'ground',
  },
  roveryard: {
    name: copy.buildings.customBuildings.roveryard.name,
    w: 5,
    h: 3,
    image: '/assets/buildings/roveryard.png',
    nightFrames: 2,
    nightFrameMs: 700,
    noPower: true,
    biomeArt: true,
  },
  // the repair depot (art/prototype/mars/depot.py): its crews (crew.png) are drawn by client/src/crews.ts, parked in its
  // bays while home
  depot: {
    name: copy.buildings.customBuildings.depot.name,
    w: 4,
    h: 4,
    image: '/assets/buildings/depot.png',
    nightFrames: 2,
    nightFrameMs: 700,
    biomeArt: true,
  },
  // the container terminal (art/prototype/vehicles/terminal.py): client/src/tradecraft.ts draws its crane over the ship
  ...Object.fromEntries(
    TERMINAL_KINDS.map((k) => [
      k,
      {
        name: copy.buildings.tools.terminal.name,
        w: TERMINAL_W,
        h: TERMINAL_H,
        image: `/assets/buildings/${k}.png`,
        frames: STACK_FRAMES,
        railRow: terminalRailRow(k),
      },
    ]),
  ),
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
    // (Mars's own: art/prototype/mars/modules)
    battery: 2,
    fuelplant: 2,
    workshop: 2,
    dome7: 1,
    dome11: 1,
    airplant: 1,
    freight: 1,
    soilmine: 1,
    smelter: 1,
  };
  // moving while they run: frames in the -work strip (art/prototype/moon/moonbase.py WORK_FRAMES; the
  // workshop's: art/prototype/mars/modules/new.py SHOP_FRAMES)
  const work: Partial<Record<ModuleId, number>> = { he3mine: 8, workshop: 64, airplant: 4, soilmine: 64, smelter: 16 };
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
  // (Mars's own modules: their Mars pictures; its landers and pad; its crates, all alike)
  for (const id of MARS_ONLY_MODULES) out[`moon_${id}`] = { ...out[`moon_${id}`], image: `/assets/buildings/mars_${id}.png` };
  for (const [kind, w, of] of MARS_KINDS)
    out[kind] = { ...out[`moon_${of}`], w, h: w, image: `/assets/buildings/${kind}.png`, ...(night[of] ? { nightFrames: night[of], nightFrameMs: 700 } : {}) };
  for (const side of STATION_SIDES)
    out[stationKind(side)] = { ...out.moon_freight, oldSizes: undefined, ...stationSize(side), image: `/assets/buildings/${stationKind(side)}.png` };
  for (const m of Object.values(MODULES))
    out[crateKind(m.id)] = { name: defOf(m.id, MARS_BASE).name, w: 1, h: 1, image: '/assets/buildings/mars_crate.png', noPower: true };
  // a supply canister: a kind for each contents, each in its colours (moon_canister itself: the water one's picture)
  // (steel's and glass's: only on Mars, their Mars pictures)
  for (const holds of CRATE_HOLDS)
    out[canisterKind(holds)] = {
      ...out.moon_canister,
      image: `/assets/buildings/${isCanisterHolds(holds) ? canisterKind(holds) : `mars_canister_${holds}`}.png`,
    };
  out.moon_canister = { ...out.moon_canister, image: `/assets/buildings/${canisterKind('water')}.png` };
  return out;
}

/**
 * Grand Central: a landmark station on an east-west rail line, one per city. It unlocks the first time the
 * city's rail network reaches another mayor's city. Its bottom row is real rail, so trains run through it.
 */
export const GRAND_CENTRAL = {
  unlock: copy.buildings.grandCentral.unlock,
  benefits: [
    copy.buildings.grandCentral.benefits.homesAndBusinessesWithin20,
    copy.buildings.grandCentral.benefits.railLinkedNeighboursBring50,
    copy.buildings.grandCentral.benefits.builtOverEastWestRail,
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
