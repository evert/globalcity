// Lunar missions: the spaceport's reward. Once the world has researched Space missions (science.ts), a city with a
// powered spaceport can launch to the Moon: the first lander reaches lunar orbit and lands on the free plot its mayor
// picks there, up to two resupply launches follow, one in flight at a time. Each lander carries what its mayor packed,
// up to PAYLOAD_PER_LAUNCH tonnes; a base gets BASE_PAYLOAD_MAX in all, as many of most modules as fit. On the Moon
// the modules are placed by hand inside the base's plot (the Moon's game in outpost mode: no simulation). Placing
// the core base wins the city the Moon base milestone, which unlocks the Moon rock museum on the Earth.
//
// The flight follows Apollo 11's timeline as far as lunar orbit, then circles the Moon twice (Apollo 11 waited about
// 13 orbits) and lands: launch to landing in 80 h 3 m, the three-day coast worked out here (flightAt) from the Earth's
// and the Moon's gravity on a lander leaving parking orbit, flown MISSION_SPEED times faster. Where it goes, the path
// drawn in the space view, is flightplan.ts's.
import { copy } from './copy/index.ts';
import type { DomeId } from './dome.ts';
import { LIFTOFF_MS, PAD_IGNITE_MS, climbAt, climbMs, liftoffMs } from './liftoff.ts';
import { GOODS, MATERIAL_IDS, SPACE_GOOD_IDS, SUPPLY_IDS, isGoodId, type GoodDef, type GoodId, type GoodsStock } from './goods.ts';
import type { FlightInfo } from './missions.ts';
import type { DustLook } from './lunardust.ts';
import type { LifeStocks, Resource } from './lunarlife.ts';
import type { IceFind, RoverInfo, SurveyInfo } from './rover.ts';
import type { BaseWorld } from './baseworld.ts';
import type { PlotAt } from './plots.ts';
import { homeward, hops, spotOn } from './places.ts';
import { mapUpMs, moonRun } from './routetimes.ts';

/** What a launch costs. */
export const LAUNCH_COST = 2_400_000; // (Dec 15: every mission 20% cheaper; was 3,000,000)
/** A rocket to a city's Mars base, crew or none aboard. (Till Dec 23 $4M with each item's price on top, $8M with crew.) */
export const MARS_LAUNCH_COST = 6_000_000;
/** Tonnes a lander carries, its crew included (CREW_TONNES each). Launches are limited by their cost and the
 *  base's free landing pads: each pad holds one lander (docs/moon-survival.md). */
export const PAYLOAD_PER_LAUNCH = 30;
/** Crew a lander seats, coming and going (a parked lander is the base's lifeboat). */
export const LANDER_SEATS = 4;
/** What each of them weighs, suit and all. */
export const CREW_TONNES = 0.1;
/** A lander to a base with no pad and no lander comes down on the bare ground beside it, and this many of those crash
 *  (the first lander, which brings the base, lands bare but safely). Any other base needs a free pad to launch to. */
export const BARE_CRASH_ODDS = 0.25;
/** What scrapping a parked lander gives the base's cargo: its propellant tank, as a storage tank. */
export const LANDER_SCRAP = { tank: 1 } as const;
/** What a scrapped lander can become (baseworld.ts scrap: a world's): a storage tank, a store, or LANDER_STEEL. */
export type ScrapInto = 'tank' | 'store' | 'steel';
export const isScrapInto = (v: unknown): v is ScrapInto => v === 'tank' || v === 'store' || v === 'steel';
/** Tonnes of steel a scrapped lander gives. */
export const LANDER_STEEL = 5;
/** Crew a habitat houses. */
export const HABITAT_ROOM = 10;
/** The research that allows launches (science.ts): the one that brings the spaceport. */
export const MOON_TECH = 'spaceflight';
/** Science a research lab adds to the world's pool in an hour for each researcher working in it (as many as the lab
 *  takes, MODULES.lab.workers): a university's at standard funding (SCIENCE_PER_STEP, 720 steps an hour)... */
export const LAB_SCIENCE_PER_RESEARCHER = 720;
/** ... and the researchers a base's labs count, all told (four full labs): more crew at research add nothing. */
export const LAB_RESEARCHERS_MAX = 12;

export type ModuleId =
  | 'lander'
  | 'habitat'
  | 'control'
  | 'lab'
  | 'hydroponics'
  | 'icemine'
  | 'he3mine'
  | 'fuelcell'
  | 'tank'
  | 'canister'
  | 'dish'
  | 'garage'
  | 'pad'
  | 'solar'
  // (Mars only: baseworld.ts MARS_BASE)
  | 'battery'
  | 'fuelplant'
  | 'store'
  | 'workshop'
  | DomeId
  | 'airplant'
  | 'freight'
  | 'soilmine'
  | 'smelter';
export interface ModuleDef {
  id: ModuleId;
  name: string;
  /** footprint in tiles */
  w: number;
  h: number;
  /** payload, tonnes */
  tonnes: number;
  /** a base gets just one (the control centre, once it's back in use) */
  unique: boolean;
  /** can be packed on a lander (a lander too: an extra one, EXTRA_LANDER) */
  packable: boolean;
  /** power it draws while it runs, kW (lunarlife.ts; solar arrays make it instead); for one that takes more than one
   *  worker, per worker */
  kw: number;
  /** the most crew that can work there (0: it runs without; 1: it needs one; more: each one adds output) */
  workers: number;
  /** the fewest it runs with (moduleMinWorkers); absent: one, for a module that takes workers */
  minWorkers?: number;
  /** the footprints it had before it was resized, oldest first: a save from before the first gives buildings no
   *  size of their own, so its ones are the first; saves since give theirs (moonbases.ts grows them in place, or
   *  takes them back up) */
  oldSizes?: readonly { w: number; h: number }[];
  /** whether it keeps running at night unless switched (a new module's night setting) */
  nightOn: boolean;
  /** the world's research it needs to be packed (science.ts TECHS id); absent: none */
  tech?: string;
  blurb: string;
}
/** What a storage tank holds (its mayor picks; a new one nothing till then): one of the base's stocks (lunarlife.ts). Methane: on Mars
 *  (baseworld.ts tankHolds). */
export type TankHolds = 'water' | 'oxygen' | 'hydrogen' | 'methane';
export const TANK_HOLDS: readonly TankHolds[] = ['water', 'oxygen', 'hydrogen'];
export const isTankHolds = (v: unknown): v is TankHolds => TANK_HOLDS.includes(v as TankHolds);
/** Every world's (baseworld.ts tankHolds: a world's). */
export const ALL_TANK_HOLDS: readonly TankHolds[] = [...TANK_HOLDS, 'methane'];
export const isAnyTankHolds = (v: unknown): v is TankHolds => ALL_TANK_HOLDS.includes(v as TankHolds);
/** A storage tank's size, kg of what it holds (lunarlife.ts lifeCaps): one vessel, a tonne of water or of oxygen, or
 *  the hydrogen for about 2,000 kWh in the fuel cells (docs/moon-survival.md, Storage tanks). */
export const TANK_KG: Record<Exclude<TankHolds, 'methane'>, number> = { water: 1000, oxygen: 1000, hydrogen: 120 };
/** What a supply canister holds (moonbases.ts stow): one of the base's stocks, as it landed. */
export type CanisterHolds = 'water' | 'oxygen' | 'hydrogen' | 'food';
export const CANISTER_HOLDS: readonly CanisterHolds[] = ['water', 'oxygen', 'hydrogen', 'food'];
export const isCanisterHolds = (v: unknown): v is CanisterHolds => CANISTER_HOLDS.includes(v as CanisterHolds);
/** A supply canister's size, kg: a storage tank's to the tile (a quarter of one), so a tank is never worse; food, a
 *  crate of the same weight (docs/moon-survival.md, Supply canisters). */
export const CANISTER_KG: Record<CanisterHolds, number> = { water: 250, oxygen: 250, hydrogen: 30, food: 250 };
/** What a supply crate can hold: a canister's, and on a world whose landers keep their goods (baseworld.ts landerHolds)
 *  the stores' materials too. */
export type CrateHolds = CanisterHolds | StoreHolds;
export const CRATE_HOLDS: readonly CrateHolds[] = [...CANISTER_HOLDS, 'steel', 'glass'];
export const isCrateHolds = (v: unknown): v is CrateHolds => CRATE_HOLDS.includes(v as CrateHolds);
/** The most supply canisters a base has: what more would hold is vented. */
export const CANISTERS_MAX = 40;
/** What a store for solids holds (baseworld.ts storeHolds: a world's): one of the base's stocks. */
export type StoreHolds = 'food' | 'steel' | 'glass';
export const STORE_HOLDS: readonly StoreHolds[] = ['food', 'steel', 'glass'];
export const isStoreHolds = (v: unknown): v is StoreHolds => STORE_HOLDS.includes(v as StoreHolds);
/** A store's size, of each it can hold, in the good's unit (food kg, steel and glass tonnes; a world's: baseworld.ts
 *  storeKg). */
export const STORE_KG: Record<StoreHolds, number> = { food: 3_000, steel: 20, glass: 20 };
const mod = (d: Omit<ModuleDef, 'kw' | 'workers' | 'nightOn'> & Partial<ModuleDef>): ModuleDef => ({ kw: 0, workers: 0, nightOn: true, ...d });
/** Module `id` as it is on `world` (baseworld.ts: its changes there); left out, the Moon's. */
export const defOf = (id: ModuleId, world?: Pick<BaseWorld, 'defs'>): ModuleDef => {
  const d = world?.defs[id];
  return d ? { ...MODULES[id], ...d } : MODULES[id];
};
/** The fewest workers a module of `id` runs with (0: it takes none). */
export const moduleMinWorkers = (id: ModuleId, world?: Pick<BaseWorld, 'defs'>): number => {
  const d = defOf(id, world);
  return d.workers ? (d.minWorkers ?? 1) : 0;
};
/** A module's draw with `workers` at work there, kW. */
export const moduleKw = (id: ModuleId, workers: number, world?: Pick<BaseWorld, 'defs'>): number => {
  const d = defOf(id, world);
  return d.kw * (d.workers > 1 ? workers : 1);
};
export const MODULES: Record<ModuleId, ModuleDef> = {
  lander: mod({
    id: 'lander',
    name: copy.moonBuildings.modules.lander.name,
    w: 2,
    h: 2,
    // (as cargo, with its tank empty: as heavy as the helium 3 mine, so a launch brings one at most)
    tonnes: 20,
    unique: false,
    packable: true,
    blurb: copy.moonBuildings.modules.lander.blurb,
  }),
  habitat: mod({
    id: 'habitat',
    name: copy.moonBuildings.modules.habitat.name,
    w: 3,
    h: 3,
    tonnes: 10,
    unique: false,
    packable: true,
    kw: 5,
    blurb: copy.moonBuildings.modules.habitat.blurb,
  }),
  // disabled until it does something: not packed, and one placed before stands idle, drawing no power and taking no
  // crew (moonbases.ts frees its worker, and drops any still waiting or on the way)
  control: mod({
    id: 'control',
    name: copy.moonBuildings.modules.control.name,
    w: 3,
    h: 3,
    tonnes: 8,
    unique: true,
    packable: false,
    blurb: copy.moonBuildings.modules.control.blurb,
  }),
  lab: mod({
    id: 'lab',
    name: copy.moonBuildings.modules.lab.name,
    w: 3,
    h: 3,
    tonnes: 8,
    unique: true,
    packable: true,
    kw: 3,
    workers: 3,
    blurb: copy.moonBuildings.modules.lab.blurb(LAB_SCIENCE_PER_RESEARCHER),
  }),
  hydroponics: mod({
    id: 'hydroponics',
    name: copy.moonBuildings.modules.hydroponics.name,
    w: 4,
    h: 2,
    tonnes: 6,
    unique: false,
    packable: true,
    kw: 6,
    workers: 3,
    blurb: copy.moonBuildings.modules.hydroponics.blurb,
  }),
  // the mines: a dig and its plant; the ice mine runs with 1 to 3, the helium 3 mine with a shift of 3 to 9
  // (docs/moon-survival.md, The mines)
  icemine: mod({
    id: 'icemine',
    name: copy.moonBuildings.modules.icemine.name,
    w: 5,
    h: 5,
    oldSizes: [{ w: 3, h: 3 }],
    tonnes: 12,
    unique: false,
    packable: true,
    kw: 5,
    workers: 3,
    blurb: copy.moonBuildings.modules.icemine.blurb,
  }),
  // (lunarlife.ts: HE3_KG_DAY a worker into the base's he3 stock, which the landers fly home: moonbases.ts). Mostly
  // field: helium 3 is a few parts per billion of the topsoil, so the dig is a wide scraped field and the plant small
  he3mine: mod({
    id: 'he3mine',
    name: copy.moonBuildings.modules.he3mine.name,
    w: 8,
    h: 8,
    oldSizes: [
      { w: 3, h: 3 },
      { w: 5, h: 5 },
    ],
    tonnes: 20,
    unique: false,
    packable: true,
    kw: 8,
    workers: 9,
    minWorkers: 3,
    tech: 'he3',
    blurb: copy.moonBuildings.modules.he3mine.blurb,
  }),
  fuelcell: mod({
    id: 'fuelcell',
    name: copy.moonBuildings.modules.fuelcell.name,
    w: 3,
    h: 2,
    tonnes: 5,
    unique: false,
    packable: true,
    workers: 1,
    blurb: copy.moonBuildings.modules.fuelcell.blurb,
  }),
  tank: mod({
    id: 'tank',
    name: copy.moonBuildings.modules.tank.name,
    w: 2,
    h: 2,
    tonnes: 2.5,
    unique: false,
    packable: true,
    blurb: copy.moonBuildings.modules.tank.blurb(TANK_KG.water, TANK_KG.oxygen, TANK_KG.hydrogen),
  }),
  // (never packed: the base puts supplies its stores can't hold into them as they land, moonbases.ts stow)
  canister: mod({
    id: 'canister',
    name: copy.moonBuildings.modules.canister.name,
    w: 1,
    h: 1,
    tonnes: 0,
    unique: false,
    packable: false,
    blurb: copy.moonBuildings.modules.canister.blurb,
  }),
  dish: mod({
    id: 'dish',
    name: copy.moonBuildings.modules.dish.name,
    w: 3,
    h: 3,
    tonnes: 5,
    unique: true,
    packable: true,
    kw: 1,
    nightOn: false,
    blurb: copy.moonBuildings.modules.dish.blurb,
  }),
  garage: mod({
    id: 'garage',
    name: copy.moonBuildings.modules.garage.name,
    w: 3,
    h: 2,
    tonnes: 4,
    unique: false,
    packable: true,
    kw: 1,
    workers: 1,
    blurb: copy.moonBuildings.modules.garage.blurb,
  }),
  pad: mod({
    id: 'pad',
    name: copy.moonBuildings.modules.pad.name,
    w: 4,
    h: 4,
    tonnes: 3,
    unique: false,
    packable: true,
    blurb: copy.moonBuildings.modules.pad.blurb,
  }),
  solar: mod({
    id: 'solar',
    name: copy.moonBuildings.modules.solar.name,
    w: 2,
    h: 2,
    tonnes: 1.5,
    unique: false,
    packable: true,
    blurb: copy.moonBuildings.modules.solar.blurb,
  }),
  // Mars only (baseworld.ts): night power, and the crew's fuel home from the ice mine's water
  battery: mod({
    id: 'battery',
    name: copy.moonBuildings.modules.battery.name,
    w: 3,
    h: 2,
    tonnes: 3,
    unique: false,
    packable: true,
    blurb: copy.moonBuildings.modules.battery.blurb(200),
  }),
  fuelplant: mod({
    id: 'fuelplant',
    name: copy.moonBuildings.modules.fuelplant.name,
    w: 3,
    h: 3,
    tonnes: 6,
    unique: false,
    packable: true,
    kw: 20,
    blurb: copy.moonBuildings.modules.fuelplant.blurb,
  }),
  // (a store for solids: what it holds, and how much, are the world's, baseworld.ts storeHolds, storeKg)
  store: mod({
    id: 'store',
    name: copy.moonBuildings.modules.store.name,
    w: 2,
    h: 2,
    tonnes: 2,
    unique: false,
    packable: true,
    blurb: copy.moonBuildings.modules.store.blurb(STORE_KG.food, STORE_KG.steel),
  }),
  // (makes modules out of steel and glass: workshop.ts; its draw is per worker, 30 kW with its shift of 2)
  workshop: mod({
    id: 'workshop',
    name: copy.moonBuildings.modules.workshop.name,
    w: 4,
    h: 4,
    tonnes: 12,
    unique: false,
    packable: true,
    kw: 15,
    workers: 2,
    minWorkers: 2,
    blurb: copy.moonBuildings.modules.workshop.blurb,
  }),
  // (the workshop's only: too big for a crate, or of no use without a dome. dome.ts; what its rooms draw comes on top)
  dome7: mod({
    id: 'dome7',
    name: copy.moonBuildings.modules.dome7.name,
    w: 7,
    h: 7,
    tonnes: 60,
    unique: false,
    packable: false,
    kw: 3,
    blurb: copy.moonBuildings.modules.dome7.blurb,
  }),
  dome11: mod({
    id: 'dome11',
    name: copy.moonBuildings.modules.dome11.name,
    w: 11,
    h: 11,
    tonnes: 100,
    unique: false,
    packable: false,
    kw: 6,
    blurb: copy.moonBuildings.modules.dome11.blurb(8),
  }),
  // (domelife.ts AIR_PLANT: what it makes)
  airplant: mod({
    id: 'airplant',
    name: copy.moonBuildings.modules.airplant.name,
    w: 3,
    h: 3,
    tonnes: 9,
    unique: false,
    packable: false,
    kw: 30,
    blurb: copy.moonBuildings.modules.airplant.blurb,
  }),
  // (its train comes with it: marsfreight.ts; at a dome's gate it has a kind for each side: marsstation.ts)
  freight: mod({
    id: 'freight',
    name: copy.moonBuildings.modules.freight.name,
    w: 5,
    h: 2,
    oldSizes: [{ w: 3, h: 2 }],
    tonnes: 6,
    unique: false,
    packable: false,
    kw: 2,
    blurb: copy.moonBuildings.modules.freight.blurb,
  }),
  // (marssteel.ts: what they make; each with a loading dock its train runs through, marsstation.ts. Their draw is per
  // worker: 10 and 60 kW with both)
  soilmine: mod({
    id: 'soilmine',
    name: copy.moonBuildings.modules.soilmine.name,
    w: 9,
    h: 9,
    tonnes: 8,
    unique: false,
    packable: false,
    kw: 5,
    workers: 2,
    nightOn: false,
    blurb: copy.moonBuildings.modules.soilmine.blurb,
  }),
  smelter: mod({
    id: 'smelter',
    name: copy.moonBuildings.modules.smelter.name,
    w: 4,
    h: 4,
    tonnes: 20,
    unique: false,
    packable: false,
    kw: 30,
    workers: 2,
    nightOn: false,
    blurb: copy.moonBuildings.modules.smelter.blurb,
  }),
};
/** Modules only Mars has (baseworld.ts): left out of the Moon's lists. */
export const MARS_ONLY_MODULES: readonly ModuleId[] = [
  'battery',
  'fuelplant',
  'store',
  'workshop',
  'dome7',
  'dome11',
  'airplant',
  'freight',
  'soilmine',
  'smelter',
];
/** The Moon's modules (Mars has its own list: baseworld.ts MARS_BASE.modules). */
export const MODULE_IDS = (Object.keys(MODULES) as ModuleId[]).filter((id) => !MARS_ONLY_MODULES.includes(id));
/** Every world's. */
export const ALL_MODULE_IDS = Object.keys(MODULES) as ModuleId[];
/** A lander as cargo: packed on a launch, then placed on a free landing pad, where it's parked like any other. */
export const EXTRA_LANDER = copy.moonBuildings.modules.lander.extra;
/** What a module is called as cargo on `world`: packed, or waiting at the base to be placed. */
export const cargoName = (id: ModuleId, world?: Pick<BaseWorld, 'defs'>): string => (id === 'lander' ? EXTRA_LANDER : defOf(id, world).name);

/** Power cable, by the tile (laid on the Moon with the power line tool; modules that touch share power without it). */
export const CABLE = { id: 'cable', name: copy.moonBuildings.cable.name, tonnesPerTile: 0.05, maxTiles: 600 } as const;
/** The machine a lander brings to Mars (marsbase.ts): a rover, with its arm (Dec 21: the one kind; the robot is gone). */
export type MachineId = 'rover';
/** A machine's weight, tonnes. */
export const MACHINE_TONNES = 1;
/** Anything a lander carries: a module, a kg (the good's unit) of goods (goods.ts: the base's supplies among them), or a
 *  tile's length of power cable; on Mars a machine. */
export type CargoId = ModuleId | GoodId | 'cable' | MachineId;
/** The Moon's (baseworld.ts cargoIdsOf: a world's). */
export const CARGO_IDS: readonly CargoId[] = [...MODULE_IDS, ...SPACE_GOOD_IDS, 'cable'];
/** Every world's. */
export const ALL_CARGO_IDS: readonly CargoId[] = [...ALL_MODULE_IDS, ...SPACE_GOOD_IDS, ...MATERIAL_IDS, 'cable', 'rover'];
const isMachine = (id: string): id is MachineId => id === 'rover';
/** What a world's cargo rules need of it (baseworld.ts). */
type CargoWorld = Pick<BaseWorld, 'defs' | 'modules' | 'goods' | 'goodCaps' | 'machines' | 'payloadT' | 'crewSeats' | 'seatT'>;
/** Good `id` as a lander to `world` takes it: its cap and packing step there (BaseWorld.goodCaps), else GOODS'. */
export const goodOn = (id: GoodId, world?: Pick<BaseWorld, 'goodCaps'>): GoodDef => ({ ...GOODS[id], ...world?.goodCaps[id] });
const cargoTonnes = (id: CargoId, world?: CargoWorld): number =>
  id === 'cable' ? CABLE.tonnesPerTile : isMachine(id) ? MACHINE_TONNES : isGoodId(id) ? (GOODS[id].unit === 't' ? 1 : 0.001) : defOf(id, world).tonnes;
/** The most of `id` a lander to `world` carries. */
const cargoMax = (id: CargoId, world?: CargoWorld): number => (id === 'cable' ? CABLE.maxTiles : isGoodId(id) ? goodOn(id, world).landerMax : 99);
/** What a lander to `world` can carry. */
export const cargoIdsOf = (world: CargoWorld): CargoId[] => [
  ...world.modules.filter((id) => defOf(id, world).packable),
  ...world.goods,
  'cable',
  ...world.machines,
];
/** A manifest for `world` from a message: its cargo's counts (whole, 1..1000; goods by the kg, up to a million), the
 *  rest dropped; null: nothing aboard. (A robot, from a page from before there was only the rover, is a rover:
 *  oldMachines.) */
export function cleanManifest(v: unknown, world: CargoWorld): Manifest | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const m: Manifest = {};
  const ok = (n: unknown, most = 1000): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= most;
  for (const id of cargoIdsOf(world)) {
    const n = (v as Record<string, unknown>)[id];
    if (ok(n, isGoodId(id) ? 1_000_000 : 1000)) m[id] = n;
  }
  const robots = (v as Record<string, unknown>).robot;
  if (world.machines.includes('rover') && ok(robots)) m.rover = Math.min(1000, (m.rover ?? 0) + robots);
  return Object.keys(m).length ? m : null;
}
/** A manifest from before there was only the rover (Dec 21): its robots are rovers. In place; true if it had any. */
export function oldMachines(m: Manifest): boolean {
  const old = m as Manifest & { robot?: number };
  if (old.robot === undefined) return false;
  if (old.robot > 0) m.rover = (m.rover ?? 0) + old.robot;
  delete old.robot;
  return true;
}
export const isModuleId = (v: unknown): v is ModuleId => typeof v === 'string' && Object.hasOwn(MODULES, v);
/** A module's kind in the custom-building layer (CUSTOM_BUILDINGS) and its tool. */
export const moduleKind = (id: ModuleId): string => `moon_${id}`;
/** The module a custom-building kind is, if it is one (a supply canister's kind says what it holds). */
export const moduleOfKind = (kind: string): ModuleId | null => {
  if (canisterOfKind(kind)) return 'canister';
  // (Mars's own landers, cargo and crew, and pads: bigger than the Moon's)
  if (kind === MARS_LANDER_KIND || kind === MARS_CREW_LANDER_KIND) return 'lander';
  if (kind === MARS_PAD_KIND) return 'pad';
  if (isStationKind(kind)) return 'freight';
  const id = kind.startsWith('moon_') ? kind.slice(5) : '';
  return isModuleId(id) ? id : null;
};
/** What the module of custom-building `kind` is called on `world`; undefined: it is none. */
export const moduleNameOn = (kind: string, world?: Pick<BaseWorld, 'defs'>): string | undefined => {
  const id = moduleOfKind(kind);
  return id ? defOf(id, world).name : undefined;
};
/** Mars's parked landers (a cargo lander, a crew lander) and landing pads: kinds of their own. */
export const MARS_LANDER_KIND = 'mars_lander',
  MARS_CREW_LANDER_KIND = 'mars_lander_crew',
  MARS_PAD_KIND = 'mars_pad';
/** The gates of a dome: north, east, south, west. A freight station at one has a kind of its own (marsstation.ts); the
 *  base's is the module's (moduleKind). */
export const STATION_SIDES = ['n', 'e', 's', 'w'] as const;
export type StationSide = (typeof STATION_SIDES)[number];
export const stationKind = (side: StationSide): `mars_station_${StationSide}` => `mars_station_${side}`;
export const isStationKind = (kind: string): boolean => kind === 'moon_freight' || (kind.startsWith('mars_station_') && kind.length === 14);
/** A module set down packed, as cargo on Mars (a crate: a rover or the crew sets it up): its kind. */
export const crateKind = (id: ModuleId): `moon_crate_${ModuleId}` => `moon_crate_${id}`;
/** The module a crate's kind holds, if it is one. */
export const crateOfKind = (kind: string): ModuleId | null => {
  const id = kind.startsWith('moon_crate_') ? kind.slice(11) : '';
  return isModuleId(id) ? id : null;
};
/** A supply canister holding `holds`: its kind in the custom-building layer, one for each, so the map draws each in
 *  its colours. */
export const canisterKind = <K extends CrateHolds>(holds: K): `moon_canister_${K}` => `moon_canister_${holds}`;
/** What the supply canister of custom-building kind `kind` holds, or null if it's none. */
export const canisterOfKind = (kind: string): CrateHolds | null => {
  const h = kind.startsWith('moon_canister_') ? kind.slice(14) : '';
  return isCrateHolds(h) ? h : null;
};
/** A placed module's kind in the custom-building layer: a canister's by what it holds. */
export const placedKind = (m: { id: ModuleId; contents?: CrateHolds }): string =>
  m.id === 'canister' && m.contents ? canisterKind(m.contents) : moduleKind(m.id);
/** What a base needs placed for the Moon base milestone. */
export const CORE_MODULES: readonly ModuleId[] = ['habitat', 'lab', 'hydroponics', 'solar'];

/** The Moon base milestone (a special milestone, like Grand Central): placing the core base on the Moon. */
export const MOONBASE_MILESTONE = {
  id: 'moonbase',
  name: copy.moonBuildings.moonbaseMilestone.name,
  unlock: copy.moonBuildings.moonbaseMilestone.unlock,
  benefits: [
    copy.moonBuildings.moonbaseMilestone.benefits.unlocksMoonRockMuseum,
    copy.moonBuildings.moonbaseMilestone.benefits.commercialDemandBoost,
    copy.moonBuildings.moonbaseMilestone.benefits.onePerCity,
    copy.moonBuildings.moonbaseMilestone.benefits.needsPower,
  ],
} as const;

/** How many of each module, and kg of each good, packed on a lander or waiting on the Moon. */
export type Manifest = Partial<Record<CargoId, number>>;
/** Before supplies were goods (Dec 21), a manifest had them by the packed unit: this many kg each on the Moon (Mars:
 *  OLD_MARS_SUPPLY_UNIT_KG). */
export const OLD_SUPPLY_UNIT_KG = 100;
export const OLD_MARS_SUPPLY_UNIT_KG = 1000;
/** A manifest saved before then, as one now: its supplies (`unitKg` each) in kg. */
export function manifestFromUnits(m: Manifest, unitKg = OLD_SUPPLY_UNIT_KG): Manifest {
  const out: Manifest = { ...m };
  for (const id of SUPPLY_IDS) if (out[id]) out[id] = out[id]! * unitKg;
  return out;
}
/** What a lander packed with `m` and `crew` aboard weighs, tonnes. */
export const manifestTonnes = (m: Manifest, crew = 0, world?: CargoWorld): number =>
  Math.round((world ? ALL_CARGO_IDS : CARGO_IDS).reduce((t, id) => t + (m[id] ?? 0) * cargoTonnes(id, world), crew * (world?.seatT ?? CREW_TONNES)) * 100) /
  100;
export const manifestCount = (m: Manifest, world?: CargoWorld): number => (world ? ALL_CARGO_IDS : CARGO_IDS).reduce((n, id) => n + (m[id] ?? 0), 0);
export function addManifest(a: Manifest, b: Manifest, sign = 1): Manifest {
  const out: Manifest = { ...a };
  for (const id of ALL_CARGO_IDS) {
    const n = (out[id] ?? 0) + sign * (b[id] ?? 0);
    if (n > 0) out[id] = n;
    else delete out[id];
  }
  return out;
}

/** Why manifest `m` with `crew` aboard can't fly to a base, or null when it can. `has`: whether the base has a module
 *  already (placed, landed or on its way), for the ones a base gets just one of. */
export function checkManifest(m: unknown, crew: number, has: (id: ModuleId) => boolean = () => false, world?: CargoWorld): string | null {
  if (!m || typeof m !== 'object') return copy.moonBuildings.checkManifest.packSomethingFirst;
  const counts = m as Record<string, unknown>;
  // (the Moon's: its modules that pack, supplies and cable; another world's: cargoIdsOf)
  const packs = world ? cargoIdsOf(world) : null;
  for (const [k, v] of Object.entries(counts)) {
    if (
      packs
        ? !(packs as string[]).includes(k)
        : k !== 'cable' && !(isGoodId(k) && GOODS[k].landerMax > 0) && (!(MODULE_IDS as string[]).includes(k) || !MODULES[k as ModuleId].packable)
    )
      return copy.moonBuildings.checkManifest.cantBePacked(k);
    if (!Number.isInteger(v) || (v as number) < 0) return copy.moonBuildings.checkManifest.badCount;
    if (isGoodId(k) && (v as number) > goodOn(k, world).landerMax)
      return GOODS[k].unit === 't'
        ? copy.moonBuildings.checkManifest.landerCarriesAtMost(GOODS[k].fmt(goodOn(k, world).landerMax), GOODS[k].name.toLowerCase())
        : copy.moonBuildings.checkManifest.landerCarriesAtMostKg(goodOn(k, world).landerMax, GOODS[k].name.toLowerCase());
    if ((v as number) > cargoMax(k as CargoId, world)) return copy.moonBuildings.checkManifest.badCount;
  }
  const seats = world?.crewSeats ?? LANDER_SEATS;
  if (!Number.isInteger(crew) || crew < 0 || crew > seats) return copy.moonBuildings.checkManifest.landerSeats(seats);
  const man = m as Manifest;
  if (manifestCount(man, world) === 0 && crew === 0) return copy.moonBuildings.checkManifest.packSomethingFirst;
  const tonnes = manifestTonnes(man, crew, world);
  const payload = world?.payloadT ?? PAYLOAD_PER_LAUNCH;
  if (tonnes > payload) return copy.moonBuildings.checkManifest.tooHeavy(payload, tonnes);
  for (const id of world?.modules ?? MODULE_IDS) {
    if (!MODULES[id].unique || !man[id]) continue;
    if (man[id]! > 1 || has(id)) return copy.moonBuildings.checkManifest.baseOnlyGetsOne(defOf(id, world).name.toLowerCase());
  }
  return null;
}

/** What a rescue from the Earth may carry to another city's base: supplies, or nothing. Returns why not, or null. */
export function checkRescueCargo(m: unknown): string | null {
  if (!m || typeof m !== 'object') return null;
  const other = Object.entries(m).find(([k, v]) => v && !(SUPPLY_IDS as readonly string[]).includes(k));
  if (other) return copy.rescue.suppliesOnly;
  return Object.values(m).some((v) => v) ? checkManifest(m, 0) : null;
}

/** What a base's first lander must carry besides checkManifest's rules: the crew that runs the base. Returns why
 *  not, or null. */
export function checkFirstLander(_m: Manifest, crew: number): string | null {
  return crew < 1 ? copy.moonBuildings.checkFirstLander.firstLanderNeedsCrew : null;
}

// ---- the flight ----
const H = 3_600_000;
/** The timeline, hours after launch: trans-lunar injection and lunar orbit insertion as Apollo 11's, then two orbits
 *  of the Moon (LUNAR_ORBIT_H each; Apollo 11 waited 26.7 h) before the powered descent (Apollo 11's 13 minutes) to
 *  touchdown. */
export const FLIGHT_H = { tli: 2.73, loi: 75.83, descent: 79.83, land: 80.05 } as const;
/** Launch to touchdown, at the real pace. */
export const FLIGHT_MS = FLIGHT_H.land * H;
/** A tracking station (Dec 14): a lander launched to a base whose radio dish runs then, or flying home from one,
 *  takes this share of the time (better tracking: a tighter transfer). Fixed at launch (moonbases.ts). */
export const TRACKED_TRIP = 0.9;
/** Launches fly this many times faster than Apollo 11 (the server's default; MISSION_SPEED can change it). */
export const MISSION_SPEED = 10;

/** Where a flight is: out to the Moon, or (flightHomeAt) home from it; 'landed' ends both. */
export type FlightPhase = 'climb' | 'earth-orbit' | 'coast' | 'lunar-orbit' | 'descent' | 'landed' | 'ascent' | 'coast-home' | 'entry' | 'hop';
export const PHASE_NAMES: Record<FlightPhase, string> = {
  climb: copy.moonBuildings.phaseNames.climb,
  'earth-orbit': copy.moonBuildings.phaseNames.earthOrbit,
  coast: copy.moonBuildings.phaseNames.coast,
  'lunar-orbit': copy.moonBuildings.phaseNames.lunarOrbit,
  descent: copy.moonBuildings.phaseNames.descent,
  landed: copy.moonBuildings.phaseNames.landed,
  ascent: copy.moonBuildings.phaseNames.ascent,
  'coast-home': copy.moonBuildings.phaseNames.coastHome,
  entry: copy.moonBuildings.phaseNames.entry,
  hop: copy.moonBuildings.phaseNames.hop,
};

const GM_EARTH = 398600.4,
  GM_MOON = 4902.8,
  MOON_KM = 384_400,
  R0 = 6700,
  GOAL = MOON_KM - 1737.4 - 110,
  DT = 20;
/** The coast, every 10 minutes from trans-lunar injection: distance from the Earth (km) and speed (km/s). A
 *  lander leaving parking orbit on a straight line out, under the Earth's and the Moon's pull, with the speed that
 *  brings it to lunar orbit at Apollo 11's time. */
const COAST: readonly (readonly [number, number])[] = (() => {
  const coastS = (FLIGHT_H.loi - FLIGHT_H.tli) * 3600;
  const fly = (v0: number, keep: [number, number][] | null): number => {
    let r = R0,
      v = v0,
      t = 0;
    keep?.push([r, v]);
    while (t < coastS * 1.5) {
      v += (-GM_EARTH / (r * r) + GM_MOON / ((MOON_KM - r) * (MOON_KM - r))) * DT;
      r += v * DT;
      t += DT;
      if (keep && t % 600 === 0) keep.push([r, v]);
      if (r >= GOAL || v < 0) break;
    }
    return r >= GOAL ? t : Infinity;
  };
  let lo = 10.6,
    hi = 11.2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (fly(mid, null) > coastS) lo = mid;
    else hi = mid;
  }
  const out: [number, number][] = [];
  fly(hi, out);
  return out;
})();

/** The coast at flight hour `h` (between trans-lunar injection and lunar orbit insertion): distance (km) and speed
 *  (km/s), between the table's 10-minute steps. */
function coastAt(h: number): readonly [number, number] {
  const f = Math.max(0, ((h - FLIGHT_H.tli) * 3600) / 600),
    i = Math.min(COAST.length - 1, Math.floor(f)),
    j = Math.min(COAST.length - 1, i + 1),
    t = f - i;
  return [COAST[i][0] + (COAST[j][0] - COAST[i][0]) * t, COAST[i][1] + (COAST[j][1] - COAST[i][1]) * t];
}

export interface FlightState {
  phase: FlightPhase;
  /** distance from the Earth's centre, km */
  km: number;
  /** speed, km/s */
  kmS: number;
  /** 0 at launch, 1 at touchdown, along the way to the Moon (for drawing it between the two) */
  progress: number;
}
/** Where a lander is `ms` after launch, at the real pace (scale a sped-up flight's time before asking). */
export function flightAt(ms: number): FlightState {
  const h = Math.max(0, ms) / H;
  if (h < FLIGHT_H.tli) {
    const f = Math.min(1, h / ASCENT_H);
    return {
      phase: h < ASCENT_H ? 'climb' : 'earth-orbit',
      km: EARTH_KM + (PARK_KM - EARTH_KM) * (1 - (1 - f) * (1 - f)),
      kmS: burnSpeed(h) ?? V_PARK,
      progress: 0,
    };
  }
  if (h < FLIGHT_H.loi) {
    const [r, v] = coastAt(h);
    return { phase: 'coast', km: r, kmS: Math.abs(v), progress: (r - R0) / (GOAL - R0) };
  }
  if (h < FLIGHT_H.descent) return { phase: 'lunar-orbit', km: MOON_KM, kmS: burnSpeed(h) ?? V_LUNAR, progress: 1 };
  if (h < FLIGHT_H.land) return { phase: 'descent', km: MOON_KM, kmS: burnSpeed(h) ?? 0, progress: 1 };
  return { phase: 'landed', km: MOON_KM, kmS: 0, progress: 1 };
}

// ---- the timeline's distances ----
// How far the lander has gone along each part of its way by each flight hour, for the flight plan (flightplan.ts) to
// place it along its path: off the pad and round a parking orbit 185 km up, the long coast out, round the Moon 111 km
// up and down to the surface.
export const EARTH_KM = 6371,
  MOON_R_KM = 1737.4,
  MOON_DIST_KM = MOON_KM;
const PARK_KM = 6563,
  LUNAR_ORBIT_H = 2;
export const LUNAR_ORBIT_KM = MOON_R_KM + 111;
export const PARKING_ORBIT_KM = PARK_KM;
// The speeds the burns go between (km/s): each burn changes the speed steadily (a constant thrust), so the lander
// speeds up off the pad and out of the parking orbit, and slows into lunar orbit and down to the surface.
const ASCENT_H = 0.2,
  BURN_H = 0.1,
  V_PARK = Math.sqrt(GM_EARTH / PARK_KM),
  V_TLI = COAST[0][1],
  V_LOI = Math.abs(coastAt(FLIGHT_H.loi)[1]),
  V_LUNAR = (2 * Math.PI * LUNAR_ORBIT_KM) / (LUNAR_ORBIT_H * 3600);
/** The burns' lengths (flight hours): the climb to orbit, and the others (trans-lunar injection ends at FLIGHT_H.tli,
 *  lunar orbit insertion starts at FLIGHT_H.loi). */
export const FLIGHT_BURN_H = { ascent: ASCENT_H, burn: BURN_H } as const;
/** km flown in `h` hours from speed v0 to v1 at a steady change over `of` hours (`h` held to 0..`of`). */
const ramp = (v0: number, v1: number, h: number, of: number): number => {
  const t = Math.max(0, Math.min(h, of)) * 3600;
  return v0 * t + ((v1 - v0) * t * t) / (2 * of * 3600);
};
/** km along the way from the pad by hour `h` (up to trans-lunar injection). */
export const kmFromPad = (h: number): number =>
  ramp(0, V_PARK, h, ASCENT_H) +
  V_PARK * Math.max(0, Math.min(h, FLIGHT_H.tli - BURN_H) - ASCENT_H) * 3600 +
  ramp(V_PARK, V_TLI, h - (FLIGHT_H.tli - BURN_H), BURN_H);
/** km round the Moon since lunar orbit insertion by hour `h`. */
export const kmRoundMoon = (h: number): number => {
  const t = h - FLIGHT_H.loi;
  return (
    ramp(V_LOI, V_LUNAR, t, BURN_H) +
    V_LUNAR * Math.max(0, Math.min(h, FLIGHT_H.descent) - FLIGHT_H.loi - BURN_H) * 3600 +
    ramp(V_LUNAR, 0, h - FLIGHT_H.descent, FLIGHT_H.land - FLIGHT_H.descent)
  );
};
/** The lander's speed at hour `h` in the burns (km/s), or null between them. */
function burnSpeed(h: number): number | null {
  const lerp = (v0: number, v1: number, f: number): number => v0 + (v1 - v0) * Math.max(0, Math.min(1, f));
  if (h < ASCENT_H) return lerp(0, V_PARK, h / ASCENT_H);
  if (h >= FLIGHT_H.tli - BURN_H && h < FLIGHT_H.tli) return lerp(V_PARK, V_TLI, (h - FLIGHT_H.tli + BURN_H) / BURN_H);
  if (h >= FLIGHT_H.loi && h < FLIGHT_H.loi + BURN_H) return lerp(V_LOI, V_LUNAR, (h - FLIGHT_H.loi) / BURN_H);
  if (h >= FLIGHT_H.descent && h < FLIGHT_H.land) return lerp(V_LUNAR, 0, (h - FLIGHT_H.descent) / (FLIGHT_H.land - FLIGHT_H.descent));
  return null;
}
/** km flown along the coast by hour `h`: the table's speeds, changing steadily over each step. */
const COAST_KM: readonly number[] = (() => {
  const out = [0];
  for (let i = 1; i < COAST.length; i++) out.push(out[i - 1] + ((Math.abs(COAST[i - 1][1]) + Math.abs(COAST[i][1])) / 2) * 600);
  return out;
})();
function coastKm(h: number): number {
  const f = Math.max(0, ((h - FLIGHT_H.tli) * 3600) / 600),
    i = Math.min(COAST.length - 1, Math.floor(f));
  if (i >= COAST.length - 1) return COAST_KM[i] + Math.abs(COAST[i][1]) * (f - i) * 600; // (the table's last step, to the burn)
  return COAST_KM[i] + ramp(Math.abs(COAST[i][1]), Math.abs(COAST[i + 1][1]), (f - i) / 6, 1 / 6);
}
/** The share of the coast (by distance) flown by hour `h`, trans-lunar injection to lunar orbit insertion: fast near
 *  the Earth, slower and slower out to the Moon. */
export const coastShare = (h: number): number => Math.max(0, Math.min(1, coastKm(h) / coastKm(FLIGHT_H.loi)));
/** coastShare's hours, every minute, for coastHour. */
const SHARES: readonly number[] = Array.from({ length: Math.ceil((FLIGHT_H.loi - FLIGHT_H.tli) * 60) + 1 }, (_, i) =>
  coastShare(Math.min(FLIGHT_H.loi, FLIGHT_H.tli + i / 60)),
);
/** The hour the coast reaches share `s` of its way (coastShare's inverse). */
export function coastHour(s: number): number {
  let lo = 0,
    hi = SHARES.length - 1;
  if (s <= 0) return FLIGHT_H.tli;
  if (s >= 1) return FLIGHT_H.loi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (SHARES[mid] <= s) lo = mid;
    else hi = mid;
  }
  const f = (s - SHARES[lo]) / Math.max(1e-12, SHARES[hi] - SHARES[lo]);
  return Math.min(FLIGHT_H.loi, FLIGHT_H.tli + (lo + f) / 60);
}

/** Is the engine burning at flight hour `h`: the climb to orbit, trans-lunar injection (about 6 minutes), lunar orbit
 *  insertion, the descent. */
export function engineBurning(h: number): boolean {
  return burnSpeed(h) !== null;
}

/** A lander with no plot to land on yet (its base's first) stays in lunar orbit from its descent's time on, till its
 *  mayor picks one: its flight hour `h`, held to the last orbit before the descent (the same place round the Moon). */
function heldInOrbit(h: number): number {
  if (h < FLIGHT_H.descent) return h;
  return h - (Math.floor((h - FLIGHT_H.descent) / LUNAR_ORBIT_H) + 1) * LUNAR_ORBIT_H;
}
type Flight = Pick<FlightInfo, 'launchAt' | 'arriveAt' | 'from' | 'to'> & { cx?: number | null };
/** Flight hours (at the real pace) of a mission at `now` (one with no plot yet held in lunar orbit; one flying home:
 *  hours since its liftoff from the Moon). */
export const missionHours = (m: Flight, now: number): number => {
  const span = Math.max(1, m.arriveAt - m.launchAt);
  if (homeward(m)) return ((now - m.launchAt) / span) * HOME_H;
  const h = between(outClock(span), 0, 1, now - m.launchAt);
  return m.cx === null ? heldInOrbit(h) : h;
};
/** When (ms epoch, this mission's own clock) it reaches flight hour `h`. */
export const missionTimeAt = (m: Pick<FlightInfo, 'launchAt' | 'arriveAt' | 'from' | 'to'>, h: number): number =>
  m.launchAt + (homeward(m) ? (h / HOME_H) * (m.arriveAt - m.launchAt) : between(outClock(Math.max(1, m.arriveAt - m.launchAt)), 1, 0, h));
/** How long the climb to orbit of a lander's flight of `span` ms takes (ms). */
const landerClimbMs = (span: number): number => climbMs(span, ASCENT_H / FLIGHT_H.land);
/** A flight out of `span` ms: its time (ms after its launch) by its flight hour. Even, but for the pad, where it stands at
 *  hour 0 till it rises (liftoff.ts), and on a flight so fast that its climb would be over before its rocket has left the
 *  flat map, the climb, which keeps its least. */
function outClock(span: number): readonly (readonly [number, number])[] {
  const climb = landerClimbMs(span),
    off = liftoffMs(climb);
  return [
    [(off * PAD_IGNITE_MS) / LIFTOFF_MS, 0],
    [off, (ASCENT_H * off) / climb],
    [climb, ASCENT_H],
    [span, FLIGHT_H.land],
  ];
}
/** Column `b` of `table` where its column `a` (rising) is `v`: straight between its rows, held to the first, on past the last. */
function between(table: readonly (readonly [number, number])[], a: 0 | 1, b: 0 | 1, v: number): number {
  if (v <= table[0][a]) return table[0][b];
  let i = 1;
  while (i < table.length - 1 && v > table[i][a]) i++;
  const p = table[i - 1],
    q = table[i];
  return p[b] + ((q[b] - p[b]) * (v - p[a])) / Math.max(1e-9, q[a] - p[a]);
}
/** Where a lander's rocket is `t` ms after its launch on its climb, in a flight of `span` ms (liftoff.ts climbAt). */
export const landerClimb = (t: number, span: number): { km: number; along: number } => climbAt(t, landerClimbMs(span), PARK_KM - EARTH_KM);

// ---- the flight home ----
// A lander leaving its base flies the flight out's timeline backwards, as a trajectory can be flown: off the Moon (the
// descent run back), two orbits, then the long coast home, speeding up as it falls to the Earth; at the coast's end
// it plunges into the atmosphere (Apollo 11's entry took about 15 minutes) and splashes down at sea. Its path is its
// own (flightplan.ts): the coast comes in over the side of the Earth its splashdown spot is on.
/** The plunge from the coast's end to the sea, hours. */
export const ENTRY_H = 0.25;
/** Liftoff from the Moon to splashdown, hours at the real pace. */
export const HOME_H = FLIGHT_H.land - FLIGHT_H.tli + ENTRY_H;
export const HOME_MS = HOME_H * H;
/** The hour of the flight out that a flight home is at `r` hours after its liftoff (from the coast's end on, held
 *  there: the entry). */
export const homeOutHour = (r: number): number => Math.max(FLIGHT_H.tli, FLIGHT_H.land - r);
/** Where a lander flying home is `ms` after liftoff from the Moon, at the real pace. */
export function flightHomeAt(ms: number): FlightState {
  const r = Math.max(0, ms) / H,
    coastEnd = FLIGHT_H.land - FLIGHT_H.tli;
  if (r >= HOME_H) return { phase: 'landed', km: EARTH_KM, kmS: 0, progress: 0 };
  if (r >= coastEnd) {
    const f = (r - coastEnd) / ENTRY_H;
    return { phase: 'entry', km: R0 + (EARTH_KM - R0) * f, kmS: V_TLI * (1 - f) * (1 - f), progress: 0 };
  }
  const out = flightAt(homeOutHour(r) * H);
  const phase: FlightPhase =
    out.phase === 'coast'
      ? 'coast-home'
      : out.phase === 'lunar-orbit'
        ? 'lunar-orbit'
        : out.phase === 'earth-orbit' || out.phase === 'climb'
          ? 'entry'
          : 'ascent';
  return { ...out, phase };
}
/** When a mission reaches the Moon (lunar orbit insertion): from then on its mayor can pick the plot it lands on. */
export const arrivesAt = (m: Pick<FlightInfo, 'launchAt' | 'arriveAt' | 'from' | 'to'>): number => missionTimeAt(m, FLIGHT_H.loi);
/** Is this lander waiting in lunar orbit for its mayor to pick a plot? */
export const awaitingSite = (m: Flight, now: number): boolean => m.cx === null && now >= arrivesAt(m);

// ---- a hop to another base ----
/** From liftoff to touchdown at another base on the Moon, at the real pace (an hour at MISSION_SPEED). */
export const HOP_MS = 10 * H;
/** How far through its hop a lander is at `now`: 0 at liftoff, 1 down. */
export const hopShare = (m: Pick<FlightInfo, 'launchAt' | 'arriveAt'>, now: number): number =>
  Math.max(0, Math.min(1, (now - m.launchAt) / Math.max(1, m.arriveAt - m.launchAt)));
/** The top of a hop between spots `apart` radians round the Moon from each other, km up. */
export const hopTopKm = (apart: number): number => Math.max(5, Math.min(100, apart * MOON_R_KM * 0.2));
/** A hop's speed: along the ground at the top, slowest at its ends. */
const HOP_KM_S = 1.6;

/** A mission's flight state at `now`, its time scaled to the real pace (one with no plot yet held in lunar orbit). */
export function missionFlight(m: Flight, now: number): FlightState {
  if (hops(m)) {
    const s = hopShare(m, now);
    return {
      phase: s >= 1 ? 'landed' : s < 0.1 ? 'ascent' : s < 0.9 ? 'hop' : 'descent',
      km: MOON_DIST_KM,
      kmS: HOP_KM_S * Math.sin(Math.PI * s),
      progress: 1,
    };
  }
  const h = missionHours(m, now);
  if (homeward(m)) return flightHomeAt(h * H);
  const f = flightAt(h * H);
  return h < ASCENT_H ? { ...f, km: EARTH_KM + landerClimb(now - m.launchAt, Math.max(1, m.arriveAt - m.launchAt)).km } : f;
}

// ---- the last of the way down, on the Moon's map ----
/** Where a lander stands on the pad at `pad` (top-left tiles, both): in its middle. */
export const onPad = (pad: { x: number; y: number }): { x: number; y: number } => ({ x: pad.x + 1, y: pad.y + 1 });
/** The share of a lander's descent from lunar orbit the Moon's map shows, its end: about 28 s of its 79 at the server's
 *  pace (the rest of it is flown far off to the side, slowing from orbit). */
export const LANDING_SHOWN = 0.35;
/** Where lander `f` comes down on the Moon (its top-left tile), from when the map shows it and when it touches down (ms
 *  epoch, the server's); null for one flying home, or with no place to land yet. */
export function landerDown(f: Pick<FlightInfo, 'kind' | 'launchAt' | 'arriveAt' | 'from' | 'to'>): { x: number; y: number; from: number; at: number } | null {
  const land = spotOn(f.to, 'moon');
  if (!land) return null;
  if (hops(f)) return { ...land, from: f.arriveAt - hopShown(f), at: f.arriveAt };
  const descent = ((f.arriveAt - f.launchAt) * (FLIGHT_H.land - FLIGHT_H.descent)) / FLIGHT_H.land;
  return { ...land, from: f.arriveAt - descent * LANDING_SHOWN, at: f.arriveAt };
}
/** How long the Moon's map shows a hop's start, and its end: as long as it shows a lander from the Earth come down. */
const hopShown = (f: Pick<FlightInfo, 'launchAt' | 'arriveAt'>): number =>
  (((((f.arriveAt - f.launchAt) * FLIGHT_MS) / HOP_MS) * (FLIGHT_H.land - FLIGHT_H.descent)) / FLIGHT_H.land) * LANDING_SHOWN;
/** Where lander `f`, flying home or to another base, lifted off from the Moon (its top-left tile), and when, and till when
 *  the map shows it climb (as long as it shows one come down); null for one flying out, or whose spot isn't known. */
export function landerUp(f: Pick<FlightInfo, 'kind' | 'launchAt' | 'arriveAt' | 'from' | 'to'>): { x: number; y: number; from: number; at: number } | null {
  const up = spotOn(f.from, 'moon');
  if (!up) return null;
  if (!moonRun(f) && !hops(f)) return { ...up, from: f.launchAt, at: f.launchAt + mapUpMs('moon') };
  if (hops(f)) return { ...up, from: f.launchAt, at: f.launchAt + hopShown(f) };
  const ascent = ((f.arriveAt - f.launchAt) * (FLIGHT_H.land - FLIGHT_H.descent)) / HOME_H;
  return { ...up, from: f.launchAt, at: f.launchAt + ascent * LANDING_SHOWN };
}
/** A lander to draw on the Moon's map: its spot (top-left tile), its share of the way down the map shows (1: down), and
 *  how long since its touchdown (ms; below 0: still to come); `up`: lifting off for home, the way down backwards. */
export interface LanderNow {
  id: string;
  x: number;
  y: number;
  down: number;
  age: number;
  up?: true;
}
/** The landers coming down on the Moon or lifting off from it at `now`, and those whose time has come, standing there till the server's next
 *  tick lands them (they then stand on the map as the base's own). */
export function landersNow(flights: readonly FlightInfo[], now: number): LanderNow[] {
  return flights.flatMap((f) => {
    const u = landerUp(f);
    if (u && now >= u.from && now < u.at)
      return [{ id: f.id, x: u.x, y: u.y, down: 1 - (now - u.from) / (u.at - u.from), age: now - u.from, up: true as const }];
    const d = landerDown(f);
    return d && now >= d.from ? [{ id: f.id, x: d.x, y: d.y, down: Math.min(1, (now - d.from) / Math.max(1, d.at - d.from)), age: now - d.at }] : [];
  });
}
/** When the next lander comes into view after `now` (ms epoch), or null. */
export function nextLanding(flights: readonly FlightInfo[], now: number): number | null {
  const from = flights.map((f) => landerDown(f)?.from ?? -Infinity).filter((t) => t > now);
  return from.length ? Math.min(...from) : null;
}

/** A base as everyone sees it (on the Moon's page: its plot and what has landed). */
export interface MoonBaseInfo {
  id: string;
  ownerId: string | null;
  cityName: string;
  mayor: string;
  color: string;
  /** its plot; null while its first lander is on its way or waiting in lunar orbit for its mayor to pick one */
  cx: number | null;
  cy: number | null;
  /** its plots after that one (plots.ts) */
  plots?: PlotAt[];
  /** launches flown (landed or on their way) */
  launches: number;
  /** a milestone reached */
  complete: boolean;
  /** crew living there now (0: standby) */
  crew: number;
  /** its crew is waiting for rescue: what ran out, and when they're lost (ms epoch) */
  stranded: { resource: Resource; until: number } | null;
  /** (while stranded) landing pads no lander stands on or is on its way to */
  padsFree?: number;
  /** (while stranded, and to its mayor always) no free pad, and no room beside the base: a lander to it crashes */
  noRoom?: true;
  /** crew it has lost, all told (a memorial stands there) */
  lost: number;
  /** (the Moon stats; absent from older servers) modules standing there, its parked landers and supply canisters
   *  aside; landers parked */
  modules?: number;
  landers?: number;
  /** where landers stand on its pads (each one's top-left tile), for the other mayors' maps */
  parked?: { x: number; y: number }[];
  /** all told: helium 3 its mines dug, and that landers brought home, kg; its research labs' science */
  he3Mined?: number;
  he3Home?: number;
  science?: number;
  /** ice found near the base (rover.ts): the ice mine is unlocked. Absent: not yet (or an older server) */
  ice?: IceFind;
  /** its rover, while a rover garage stands there */
  rover?: RoverInfo;
  /** what its rover found after the ice (rover.ts): samples, rich patches (marked on the map), its last finds */
  survey?: SurveyInfo;
  /** its dusty solar arrays (lunardust.ts dustLook), each [x, y, look], its top-left tile; absent: all clean */
  dust?: [x: number, y: number, look: DustLook][];
  /** the array its crew is cleaning (its top-left tile), while they do */
  cleaning?: { x: number; y: number };
  /** its modules that need power or crew and aren't running now (MoonModuleInfo.state), each [x, y], its top-left
   *  tile: drawn standing still on every map. Absent: all at work (or an older server) */
  stopped?: [x: number, y: number][];
  /** its modules whose crew shelter in a habitat in a solar storm and would be at work now but for one, each [x, y,
   *  crew], its top-left tile (the walk there and back: cleaner.ts). Absent: none */
  shelter?: [x: number, y: number, crew: number][];
  /** its fuel cell plants and batteries at work, each [x, y, what it does now], its top-left tile: each look its own
   *  (custom.ts MAKING_LOOKS; one a page doesn't know is drawn as idle). Absent: all idle (or an older server) */
  making?: [x: number, y: number, makes: ModuleMakes][];
  /** when a lander last brought it supplies (food, water, oxygen or hydrogen), ms epoch. Absent: not known (or an
   *  older server) */
  suppliedAt?: number;
}
/** What a fuel cell plant makes now: hydrogen (it splits water: oxygen too), or power (it burns the hydrogen). */
export type PlantMakes = 'hydrogen' | 'power';
/** What a module with a look of its own at work does now: a fuel cell plant, or a battery ('empty': no charge, and none
 *  coming). */
export type ModuleMakes = PlantMakes | 'charging' | 'discharging' | 'empty';
/** What a fuel cell plant does (lunarlife.ts): auto (splits water with spare sun, makes power when short: day and
 *  night), only make hydrogen (it never burns, to fill the tanks), or only make power (it never splits, to keep the
 *  water). */
export type FuelCellMode = 'auto' | 'hydrogen' | 'power';
export const FUEL_CELL_MODES: readonly FuelCellMode[] = ['auto', 'hydrogen', 'power'];
export const isFuelCellMode = (v: unknown): v is FuelCellMode => FUEL_CELL_MODES.includes(v as FuelCellMode);

/** A placed module as its base's panel shows it. */
export interface MoonModuleInfo {
  id: ModuleId;
  /** its top-left tile */
  x: number;
  y: number;
  on: boolean;
  night: boolean;
  /** what it's doing now: running, switched off (or off for the night), no one to staff it, shut down for power,
   *  no power at all where it stands (nothing that makes power is linked to it: lay a cable), a hydroponics bay
   *  standing still for want of water */
  /** full: a fuel plant whose methane stores are full (Mars) */
  /** idle: a workshop with nothing to make, or not the materials for it */
  state: 'running' | 'off' | 'unstaffed' | 'shed' | 'dark' | 'dry' | 'storm' | 'full' | 'idle';
  /** a landing pad's lander: parked on it, or on its way to it; a lander module: parked there (always) */
  lander?: 'parked' | 'coming';
  /** crew given work there */
  workers: number;
  /** with no crew free, one more can still be given work here: staffing it (a fuel cell plant by night) gives a
   *  habitat the power to house them */
  hire?: boolean;
  /** a habitat's: the crew living in it */
  crew?: number;
  /** a fuel cell plant's mode (always given for one) */
  mode?: FuelCellMode;
  /** a storage tank's or a store's contents (absent: none picked yet, it holds nothing) */
  holds?: TankHolds | StoreHolds;
  /** a parked lander's goods still aboard (Mars: baseworld.ts landerHolds); absent: none */
  aboard?: GoodsStock;
  /** an outside module's storm switch (lunarlife.ts StormSwitch; always given for one) */
  storm?: 'work' | 'shelter';
  /** the doses of the crew who work there, mSv, least first (absent: none of the base's crew has any) */
  dose?: number[];
  /** in a solar storm, running: what each of them takes now, mSv an hour */
  rate?: number;
  /** a supply canister's contents (always given for one) */
  contents?: CrateHolds;
  /** a running hydroponics bay's: the water it uses now, kg a day, and whether the water isn't enough for all it could
   *  grow */
  water?: number;
  short?: boolean;
  /** a mine on a rich patch of what it digs (rover.ts Deposit): it digs RICH_BONUS more */
  rich?: boolean;
  /** a solar array's: the share of its power lost to dust (lunardust.ts); absent: clean */
  dust?: number;
  /** its power grid: an index into MoonLife.power.grids (absent: an older server) */
  grid?: number;
}
/** Life on a mayor's base (lunarlife.ts), for its panel. */
export interface MoonLife {
  crew: number;
  /** crew in the habitats with no work (crew in a lander can't work) */
  idle: number;
  /** each crew member's dose from solar storms, mSv, least first (flares.ts DOSE_*); absent from older servers */
  dose?: number[];
  /** the crew over DOSE_LIMIT: no work till a lander takes them home */
  grounded?: number;
  /** a solar storm is on: the crew outside, at work inside modules and living in landers, and what each takes now
   *  outside and inside, mSv an hour */
  storm?: { outside: number; modules: number; landers: number; rateOut: number; rateIn: number };
  /** crew who can still be given work: the crew there (not those on their way), as far as the habitats with power
   *  house them (lunarlife.ts cantHire), less the jobs given */
  free: number;
  /** crew the habitats that are on and have power house (HABITAT_ROOM each) */
  room: number;
  /** the crew living in the habitats, and in the parked landers: the habitats with power have no room for them, and
   *  they can't work */
  housed: number;
  inLander: number;
  /** when the hydroponics bays stop for want of water at the rate it goes now, within a lunar day: null if not, or some
   *  stand dry now */
  toDry: number | null;
  /** landers parked there (each a lifeboat of LANDER_SEATS) */
  landers: number;
  /** the seats home in them (a Mars cargo lander has none); absent from older servers: landers x LANDER_SEATS */
  seats?: number;
  pads: number;
  /** pads with no lander on them or on its way */
  padsFree: number;
  /** all the base has, and can hold: what is still aboard the landers too (`aboard`) */
  stocks: LifeStocks;
  caps: LifeStocks;
  /** (Mars) what is in the supply crates by a lander's pad, of those; absent: nothing */
  crated?: GoodsStock;
  /** (Mars) what is still aboard the parked landers, all told, steel and glass too; absent: nothing */
  aboard?: GoodsStock;
  /** how each stock is changing now, kg an hour (below 0: going down); all 0 in standby or while stranded */
  rates: LifeStocks;
  sunUp: boolean;
  sunChange: { sunUp: boolean; at: number };
  /** the first supply to run out at the rate they go now, within a lunar day, and when (lunarlife.ts forecastLife) */
  runsOut: { resource: Resource; at: number } | null;
  /** kW */
  /** battery: kW out of the batteries now, charge: kW into them (a world with batteries: Mars); sun: 0 (night) to 1
   *  (overhead); grids: each power grid's (MoonModuleInfo.grid: its index here). Absent: an older server */
  power: {
    load: number;
    solar: number;
    fuelCell: number;
    split: number;
    waste: number;
    battery?: number;
    charge?: number;
    sun?: number;
    grids?: GridKw[];
  };
  modules: MoonModuleInfo[];
}
/** One power grid's power now, kW (MoonLife.power.grids): its modules' draw, and what feeds it. lit: something on it
 *  makes power. */
export interface GridKw {
  lit: boolean;
  load: number;
  solar: number;
  fuelCell: number;
  battery: number;
  charge: number;
  split: number;
  waste: number;
}
/** A mayor's own base, with what's waiting to be placed (sent to its owner). */
export interface MyMoonBase extends MoonBaseInfo {
  /** landed, not yet placed */
  stock: Manifest;
  /** landers on their way (missions.ts FlightInfo, kind 'lander') */
  inFlight: FlightInfo[];
  /** landers flying home from it */
  homeward: FlightInfo[];
  /** the modules it gets one of (MODULES unique) it has: placed, landed or on their way */
  uniques: ModuleId[];
  /** its radio dish runs now: a lander launched to or from it now takes TRACKED_TRIP of the time */
  tracking: boolean;
  /** goods from the Earth in its store, kg: they stay till a lander takes them (apart from what its mines dug) */
  goods?: GoodsStock;
  /** all it holds of each good, its mines' and what is on its way there with it, kg (at most GOODS baseMax) */
  goodsHeld?: GoodsStock;
  /** life there, once its first lander has landed */
  life: MoonLife | null;
}
