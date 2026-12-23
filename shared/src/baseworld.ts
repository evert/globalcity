// One base engine for every world (docs/base-engine.md). A base on the Moon and one on Mars are the same thing: modules
// from lunar.ts placed in the world's custom-building layer, power cable on its tiles, life stepped by lunarlife.ts.
// What differs between the worlds is here, as parameters: which modules a world has and how they differ there, the sun,
// whether a base runs with no crew, what the crew must keep to fly home. The Moon's numbers are the defaults: a world
// that leaves a field out has the Moon's.
import { lunarSurface, marsSubsolarPoint, sunElevation } from './sun.ts';
import { copy } from './copy/index.ts';
import {
  BARE_CRASH_ODDS,
  CABLE,
  LANDER_SEATS,
  LAUNCH_COST,
  MODULE_IDS,
  PAYLOAD_PER_LAUNCH,
  STORE_HOLDS,
  STORE_KG,
  TANK_KG,
  type CargoId,
  type CrateHolds,
  type MachineId,
  type Manifest,
  type ModuleDef,
  type ModuleId,
  type ScrapInto,
  type StoreHolds,
  type TankHolds,
} from './lunar.ts';
import { SPACE_GOOD_IDS, type GoodDef, type GoodId, type MaterialId } from './goods.ts';
import type { ShopId } from './workshop.ts';
import type { FlareWorld } from './flares.ts';

/** A world with bases. */
export type BaseWorldId = 'moon' | 'mars';

export interface BaseWorld {
  id: BaseWorldId;
  /** the modules there, in the toolbar's order (MODULES has every world's) */
  modules: readonly ModuleId[];
  /** how a module differs here from MODULES (lunar.ts): footprint, draw, workers, night setting */
  defs: Partial<Record<ModuleId, Partial<ModuleDef>>>;
  /** a module's custom-building kind here when not moon_<id> (moduleKind): one of another footprint */
  kinds: Partial<Record<ModuleId, string>>;
  /** the sun at (lat, lon) at `ms`: 0 (night) to 1 (overhead). The Moon's is on or off */
  sun(lat: number, lon: number, ms: number): number;
  /** a base with no crew stands still (the Moon's standby); false: what needs no crew runs on */
  standby: boolean;
  /** whose solar storms hit it (flares.ts) */
  storms: FlareWorld;
  /** what a storage tank can hold, and how much of each (kg) */
  tankHolds: readonly TankHolds[];
  tankKg: Partial<Record<TankHolds, number>>;
  /** what a store (for solids) can hold, and how much of each (in the good's unit); none: the world has no stores */
  storeHolds: readonly StoreHolds[];
  storeKg: Partial<Record<StoreHolds, number>>;
  /** a lander keeps the goods it brought that the stores have no room for (lunarlife.ts LifeBase.aboard); false: they
   *  go into supply canisters */
  landerHolds: boolean;
  /** (landerHolds) a supply crate's size, of what a lander still held when its crew left on it, in the good's unit; one
   *  more than CRATES_EACH would take goes in the last */
  crateKg: Partial<Record<CrateHolds, number>>;
  /** what a scrapped lander can become */
  scrap: readonly ScrapInto[];
  /** water an ice mine digs a day (kg), for each worker there; or, one that takes none, for each mine */
  iceKgDay: number;
  /** water an ice mine holds itself (kg) */
  mineHoldsKg: number;
  /** a battery: kWh it holds, kW it takes or gives at most */
  battery: { kwh: number; kw: number };
  /** a fuel plant at work, a day (kg): the water it takes, the methane and oxygen it makes */
  plant: { water: number; methane: number; oxygen: number };
  /** the stocks besides the Moon's (lunarlife.ts LifeStocks): Mars's methane and the batteries' charge (kWh) */
  extraStocks: readonly ('methane' | 'kwh')[];
  /** when power runs short, what is shut down first (the habitats only after them all) */
  shedOrder: readonly ModuleId[];
  /** the fuel a crew member needs to fly home, held back from breathing (kg); null: the landers bring their own */
  returnFuel: { methane: number; oxygen: number } | null;
  /** the chance a lander with no free pad, coming down on the bare ground, crashes (the Moon's: config.bareCrashOdds,
   *  lunar.ts BARE_CRASH_ODDS); the base's first lander never does */
  bareCrashOdds: number;
  /** down to this many days of a supply, a lander of `batch` flies home, then the next if still so; null: only when
   *  a supply is out (the Moon's) */
  evac: { days: number; batch: number } | null;
  /** a lander's (a cargo rocket's) payload, tonnes */
  payloadT: number;
  /** a crew lander's seats (one flying home seats as many) */
  crewSeats: number;
  /** what a crew rocket carries besides its crew, tonnes (the Moon's: none, its crew ride in a cargo lander) */
  crewPayloadT: number;
  /** days of water, oxygen and food a crew rocket brings each crew member, free and besides its payload */
  crewSupplyDays: number;
  /** a launch's price, and what each thing it carries adds (cable: by the tile). Goods come from the city's stock, or
   *  free (goods.ts) */
  launchPrice: number;
  prices: Partial<Record<CargoId, number>>;
  /** the goods a lander brings (goods.ts: the base's supplies first), and how they differ here from GOODS: the most a
   *  lander takes and the packing list's step, and the most a base holds, each in the good's unit */
  goods: readonly GoodId[];
  goodCaps: Partial<Record<GoodId, Pick<GoodDef, 'landerMax' | 'packStep' | 'baseMax'>>>;
  /** what a workshop makes there, and the materials each takes, tonnes (workshop.ts) */
  recipes: Partial<Record<ShopId, Record<MaterialId, number>>>;
  /** the machines a lander brings (marsbase.ts) */
  machines: readonly MachineId[];
  /** fixed loads for a lander, in the order a base needs them (missions.ts MissionDef.kit: the Base Building
   *  rockets); each within payloadT */
  kits?: readonly Manifest[];
}

/** The most supply crates of one good a base's ground has (BaseWorld.crateKg). */
export const CRATES_EACH = 8;

/** When power runs short on the Moon, modules are shut down in this order; habitats only after them all (lunarlife.ts). */
export const MOON_SHED_ORDER: readonly ModuleId[] = ['he3mine', 'garage', 'dish', 'lab', 'icemine', 'hydroponics'];

/** The Moon: every number as it was. */
export const MOON_BASE: BaseWorld = {
  id: 'moon',
  modules: MODULE_IDS,
  defs: {},
  kinds: {},
  sun: (lat, lon, ms) => (lunarSurface(lat, lon, ms).sunUp ? 1 : 0),
  standby: true,
  storms: 'earth',
  tankHolds: ['water', 'oxygen', 'hydrogen'],
  tankKg: TANK_KG,
  storeHolds: [],
  storeKg: {},
  landerHolds: false,
  crateKg: {},
  scrap: ['tank'],
  iceKgDay: 50,
  mineHoldsKg: 0,
  battery: { kwh: 0, kw: 0 },
  plant: { water: 0, methane: 0, oxygen: 0 },
  extraStocks: [],
  shedOrder: MOON_SHED_ORDER,
  returnFuel: null,
  bareCrashOdds: BARE_CRASH_ODDS,
  evac: null,
  payloadT: PAYLOAD_PER_LAUNCH,
  crewSeats: LANDER_SEATS,
  crewPayloadT: 0,
  crewSupplyDays: 0,
  launchPrice: LAUNCH_COST,
  prices: {},
  goods: SPACE_GOOD_IDS,
  goodCaps: {},
  recipes: {},
  machines: [],
};

/** A Mars sol, hours. */
export const SOL_H = 24.6597;
/** What a sol's worth is a day. */
const perDay = (perSol: number): number => (perSol * 24) / SOL_H;

/** What a cargo rocket to Mars takes of each supply, kg. */
const MARS_SUPPLY_CAP = { landerMax: 10_000, packStep: 1_000 };
/** Seats in a Mars crew lander. */
const MARS_CREW_SEATS = 8;
/** ... and of each of the workshop's materials, tonnes: as much as it lifts. */
const MARS_MATERIAL_CAP = { landerMax: 30, packStep: 1 };
/** What a Mars storage tank holds of each (kg). */
const MARS_TANK_KG = { water: 5_000, oxygen: 8_000, methane: 2_000 } as const;
/** Mars (docs/mars-colony.md): rovers build it before crew come, so what needs no crew runs with none; the sun rises and
 *  sets each sol and a battery keeps the night's power; the ice mine and the fuel plant fill the tanks with the crew's
 *  fuel home. A modest base (8 arrays, a battery, an ice mine, a fuel plant, tanks) fills a crew's fuel in about a day,
 *  at any site (Dec 20). Every number a default to confirm. */
export const MARS_BASE: BaseWorld = {
  id: 'mars',
  modules: ['lander', 'habitat', 'lab', 'hydroponics', 'icemine', 'fuelplant', 'battery', 'tank', 'store', 'workshop', 'pad', 'solar', 'canister'],
  defs: {
    // (the Mars landers are bigger: a 3x3 lander on a 5x5 pad, standing at (1, 1) on it as the Moon's)
    lander: { w: 3, h: 3, blurb: copy.marsBase.landerSeats(MARS_CREW_SEATS) },
    pad: { w: 5, h: 5 },
    // (the ice mine digs with no crew, day and night while it has power)
    icemine: { w: 5, h: 5, tonnes: 8, kw: 10, workers: 0, nightOn: true },
    tank: { tonnes: 1.5, blurb: copy.moonBuildings.modules.tankMethane(MARS_TANK_KG.water, MARS_TANK_KG.oxygen, MARS_TANK_KG.methane) },
  },
  kinds: { lander: 'mars_lander', pad: 'mars_pad' },
  sun: (lat, lon, ms) => {
    const e = sunElevation(lat, lon, marsSubsolarPoint(ms));
    return e > 0 ? Math.sin((e * Math.PI) / 180) : 0;
  },
  standby: false,
  storms: 'mars',
  tankHolds: ['water', 'oxygen', 'methane'],
  tankKg: MARS_TANK_KG,
  storeHolds: STORE_HOLDS,
  storeKg: STORE_KG,
  landerHolds: true,
  // (as a canister: a quarter of a tank or a store)
  crateKg: { water: 1_250, oxygen: 2_000, hydrogen: 30, food: 750, steel: 5, glass: 5 },
  scrap: ['tank', 'store', 'steel'],
  iceKgDay: perDay(10_000),
  mineHoldsKg: 500,
  battery: { kwh: 200, kw: 50 },
  plant: { water: perDay(9_000), methane: perDay(4_000), oxygen: perDay(16_000) },
  extraStocks: ['methane', 'kwh'],
  shedOrder: ['workshop', 'lab', 'fuelplant', 'icemine', 'hydroponics'],
  returnFuel: { methane: 500, oxygen: 1_750 },
  // (1 in 10: Dec 21, the user, so a base with no pad yet can still be supplied)
  bareCrashOdds: 0.1,
  // (a full crew lander at a time: one flying home with fewer would leave the rest without one)
  evac: { days: 3, batch: 8 },
  // (a cargo rocket: 30 t for $4M, what it carries on top (20 t till Dec 22, the user: a base that fills a crew's fuel
  // home fits in two); a first useful base, ~34 t, two rockets, ~$13.5M: Dec 20)
  payloadT: 30,
  // (Dec 22, the user: a crew rocket seats 8, brings 14 days of supplies for them (a week first) and 10 t of cargo)
  crewSeats: MARS_CREW_SEATS,
  crewPayloadT: 10,
  crewSupplyDays: 14,
  launchPrice: 4_000_000,
  prices: {
    // (Dec 21: the one machine, the robot's price)
    rover: 500_000,
    solar: 200_000,
    battery: 400_000,
    icemine: 1_000_000,
    fuelplant: 1_500_000,
    tank: 150_000,
    store: 150_000,
    workshop: 3_000_000,
    pad: 300_000,
    habitat: 2_000_000,
    lab: 2_000_000,
    hydroponics: 1_500_000,
    cable: 1_000,
  },
  // (no hydrogen: Mars's fuel is methane. Free from the Earth, as on the Moon (Dec 22); 10 t of each a rocket, by the
  // tonne, as when they were packed in 1 t units)
  // (steel and glass, for the workshop: out of the city's stock)
  goods: ['water', 'oxygen', 'food', 'steel', 'glass'],
  goodCaps: { water: MARS_SUPPLY_CAP, oxygen: MARS_SUPPLY_CAP, food: MARS_SUPPLY_CAP, steel: MARS_MATERIAL_CAP, glass: MARS_MATERIAL_CAP },
  // (each weighs what the module does; the lander isn't made there. Dec 22: defaults to confirm)
  recipes: {
    habitat: { steel: 9, glass: 1 },
    lab: { steel: 7, glass: 1 },
    hydroponics: { steel: 2, glass: 4 },
    icemine: { steel: 8, glass: 0 },
    fuelplant: { steel: 6, glass: 0 },
    battery: { steel: 3, glass: 0 },
    tank: { steel: 1.5, glass: 0 },
    store: { steel: 2, glass: 0 },
    workshop: { steel: 11, glass: 1 },
    pad: { steel: 3, glass: 0 },
    solar: { steel: 0.5, glass: 1 },
    // (a tile of it)
    cable: { steel: CABLE.tonnesPerTile, glass: 0 },
  },
  machines: ['rover'],
  kits: [
    // (Dec 22, the user: what makes the crew's fuel, first, on the base's landing zone (the drilled site); then power for
    // the night and the crew's habitat. The survey rover joins the first as a second. No pad in it: the drilled base site becomes
    // one; two more solar arrays instead, Dec 22, the user)
    { rover: 1, icemine: 1, fuelplant: 1, solar: 8, tank: 2 },
    { rover: 1, battery: 1, habitat: 1, solar: 2, cable: 20, water: 3_000, oxygen: 3_000, food: 3_000 },
  ],
};

export const BASE_WORLDS: Record<BaseWorldId, BaseWorld> = { moon: MOON_BASE, mars: MARS_BASE };
export const isBaseWorldId = (v: unknown): v is BaseWorldId => v === 'moon' || v === 'mars';
/** World w's base def: the Moon's for a world with none of its own. */
export const baseWorldOf = (w: unknown): BaseWorld => (isBaseWorldId(w) ? BASE_WORLDS[w] : MOON_BASE);
