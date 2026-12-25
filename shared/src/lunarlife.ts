// Life on a Moon base (docs/moon-survival.md): the crew breathes, drinks and eats, the modules draw power, and the
// lunar night (the real one, lunarSurface at the base's place) shuts the solar arrays off for 354 hours. The base has
// four stocks, in kg: water, oxygen, hydrogen and food. Its only store of power is the fuel cell plant's tanks: by
// day spare solar power splits water into hydrogen and oxygen; at night the fuel cells burn them back into power and
// water. The crew breathes the same oxygen, so every breath is power the night won't get.
//
// Worked out in fixed steps of STEP_MS on a grid from the epoch, so a base advanced in pieces (a timer, a visit)
// comes out the same as one advanced in one go, and costs the same however long the server runs. Pure: no clock, no
// randomness; the server keeps the stocks and the time they're at.
import { copy } from './copy/index.ts';
import {
  CANISTER_HOLDS,
  defOf,
  CANISTER_KG,
  HABITAT_ROOM,
  LAB_RESEARCHERS_MAX,
  MODULES,
  moduleKw,
  moduleMinWorkers,
  TANK_KG,
  isAnyTankHolds,
  isCanisterHolds,
  type CanisterHolds,
  type CrateHolds,
  type FuelCellMode,
  type ModuleMakes,
  type ModuleId,
  type StoreHolds,
  type TankHolds,
} from './lunar.ts';
import { GOODS, MATERIAL_IDS, type GoodsStock, type MaterialId } from './goods.ts';
import { moveDust } from './lunardust.ts';
import {
  DOSE_HEAL,
  DOSE_IN,
  DOSE_LIMIT,
  DOSE_MAX,
  DOSE_OUT,
  DOSE_SPREAD,
  NIGHT_DOSE,
  STORM_INSIDE,
  STORM_OUTSIDE,
  STORM_WORK_DEFAULT,
  type StormSpan,
} from './flares.ts';
import { hashOf } from './splash.ts';
import { MOON_BASE, MOON_SHED_ORDER, type BaseWorld } from './baseworld.ts';

/** One step: ten minutes. */
export const LIFE_STEP_MS = 10 * 60_000;
const STEP_H = LIFE_STEP_MS / 3_600_000;

// ---- per crew member, per day (NASA's life support baseline, the water after a recycler) ----
export const CREW_O2_KG_DAY = 0.84;
export const CREW_WATER_KG_DAY = 0.5;
export const CREW_FOOD_KG_DAY = 1.8;
/** What `crew` use in `days`, kg of each (whole kg, rounded up): the supplies a crew rocket brings them (baseworld.ts
 *  crewSupplyDays). */
export const crewSupplies = (crew: number, days: number): Record<'water' | 'oxygen' | 'food', number> => ({
  water: Math.ceil(crew * days * CREW_WATER_KG_DAY - 1e-9),
  oxygen: Math.ceil(crew * days * CREW_O2_KG_DAY - 1e-9),
  food: Math.ceil(crew * days * CREW_FOOD_KG_DAY - 1e-9),
});

// ---- the modules' output ----
/** A clean solar array in sunlight, kW... */
export const SOLAR_KW = 10;
/** ... and one with `dust` on it (lunardust.ts). */
export const solarKw = (dust = 0): number => SOLAR_KW * (1 - dust);
/** An ice mine, kg of water a day for each worker there. */
export const ICE_KG_DAY = MOON_BASE.iceKgDay;
/** Crew a hydroponics bay feeds, for each worker there. */
export const HYDRO_FEEDS = 4;
/** Water a running hydroponics bay uses, kg a day for each worker there: lost, or leaving in the food (most of what
 *  the plants take up is caught again from the air). Set for the game's balance, not from a source. */
export const HYDRO_WATER_KG_DAY = 5;
/** A helium 3 mine, kg of helium 3 a day for each worker there (fusion.ts: a fusion plant burns FUSION_BURN_KG_DAY)... */
export const HE3_KG_DAY = 0.5;
/** ... and what a base can hold of it, kg, however many mines it has: its helium 3 waits there for a lander home
 *  (moonbases.ts). Small on purpose (Dec 14): a full shift of 9 fills it in under a week of sun, so the landers home
 *  have to keep coming. */
export const HE3_STORE_KG = GOODS.he3.baseMax ?? 0;
/** A mine on a rich patch its base's rover found (rover.ts Deposit: an ice mine on an ice-rich one, a helium 3 mine on
 *  a helium 3-rich one) digs this much more. */
export const RICH_BONUS = 0.5;

// ---- the fuel cell plant ----
// Splitting a kilogram of water takes about 5.5 kWh and gives 1/9 kg of hydrogen and 8/9 kg of oxygen; a fuel cell
// burning them back gives about 2 kWh (18 kWh a kg of hydrogen) and the kilogram of water.
export const SPLIT_KWH_PER_KG = 5.5;
export const FC_KWH_PER_KG_H2 = 18;
/** Of the water a fuel cell makes, what is caught again (the rest is lost with the purge gas). */
export const FC_WATER_RETURN = 0.95;
/** A plant's tanks, kWh of hydrogen (and the oxygen to burn it, plus a tenth for breathing). */
export const FC_STORE_KWH = 2500;
/** The most a plant puts out (fuel cells) or takes in (splitting), kW. */
export const FC_OUT_KW = 15;
export const FC_IN_KW = 30;

// ---- storage ----
const HAB_WATER_KG = 500,
  FC_WATER_KG = 1500,
  HAB_FOOD_KG = 1000,
  HAB_O2_KG = 100;
/** Water kept for the crew: this many days of their drinking. The hydroponics bays stop at it, and so does splitting. */
export const WATER_RESERVE_DAYS = 2;
/** The water splitting leaves, kg: as many days of the crew's drinking and of what the bays at work (`bayWorkers` in
 *  them) use, so a fuel cell plant can't take a bay's water from one step to the next. */
export const splitKeeps = (crew: number, bayWorkers: number): number => (crew * CREW_WATER_KG_DAY + bayWorkers * HYDRO_WATER_KG_DAY) * WATER_RESERVE_DAYS;

export type Resource = 'oxygen' | 'water' | 'food' | 'power';
export const RESOURCE_NAMES: Record<Resource, string> = {
  oxygen: copy.lunarlife.resourceNames.oxygen,
  water: copy.lunarlife.resourceNames.water,
  food: copy.lunarlife.resourceNames.food,
  power: copy.lunarlife.resourceNames.power,
};

export interface LifeStocks {
  water: number;
  oxygen: number;
  hydrogen: number;
  food: number;
  /** helium 3 mined, waiting for a lander home (nothing at the base uses it) */
  he3: number;
  /** (Mars: baseworld.ts extraStocks) methane from the fuel plants, kg; the batteries' charge, kWh */
  methane?: number;
  kwh?: number;
}
export type LifeStock = keyof LifeStocks;
export const NO_STOCKS: LifeStocks = { water: 0, oxygen: 0, hydrogen: 0, food: 0, he3: 0 };
/** No stocks on `world`: the Moon's, and its own (baseworld.ts extraStocks). */
export const noStocks = (world: BaseWorld = MOON_BASE): LifeStocks => ({ ...NO_STOCKS, ...Object.fromEntries(world.extraStocks.map((k) => [k, 0])) });
/** A stock that may be missing (the Moon has no methane): 0 then. */
export const stockOf = (s: LifeStocks, k: LifeStock): number => s[k] ?? 0;

/** A placed module and its switches: off, and (when on) whether it keeps running at night (a habitat always does). */
export interface LifeModule {
  id: ModuleId;
  on: boolean;
  night: boolean;
  /** crew the mayor put to work there (up to its kind's workers) */
  workers: number;
  /** its power grid: modules on the same one share power (touching, or linked by cable); absent: one grid for all */
  grid?: number;
  /** a fuel cell plant's mode; absent: auto */
  mode?: FuelCellMode;
  /** a storage tank's or a store's contents; absent: none picked yet, it holds nothing */
  holds?: TankHolds | StoreHolds;
  /** a supply canister's contents (always given for one) */
  contents?: CrateHolds;
  /** a mine standing on or beside a rich patch of what it digs (rover.ts): RICH_BONUS more */
  rich?: boolean;
  /** a solar array's dust (lunardust.ts): the share of its power it loses; absent: clean */
  dust?: number;
  /** the helium 3 mines near a solar array (indices into the base's modules), and what each throws on it in a day while
   *  it works (lunardust.ts mineDust) */
  mines?: readonly { mine: number; dust: number }[];
  /** an outside module's (STORM_OUTSIDE) storm switch: its crew work on through a solar storm, or shelter in a habitat
   *  and it stands still; absent: STORM_WORK_DEFAULT */
  storm?: StormSwitch;
  /** a workshop with nothing to work on (workshop.ts shopBusy), an air plant with no room for its air or no oxygen to
   *  spare: it stands still and draws nothing */
  idle?: boolean;
  /** a dome's (dome.ts): what its rooms draw, kW, on top of its own; the people it houses while it runs, those
   *  there and those who may move in */
  kw?: number;
  beds?: number;
  /** ... and those living there */
  people?: number;
}
export type StormSwitch = 'work' | 'shelter';
export const isStormSwitch = (v: unknown): v is StormSwitch => v === 'work' || v === 'shelter';
/** Does module `m` have the storm switch on `world`? (Mars' ice mine digs with no crew: none.) */
export const hasStormSwitch = (id: ModuleId, world: BaseWorld = MOON_BASE): boolean =>
  (STORM_OUTSIDE as readonly ModuleId[]).includes(id) && defOf(id, world).workers > 0;
/** Does module `m` stand still in a solar storm, its crew in a habitat? */
export const shelters = (m: Pick<LifeModule, 'id' | 'storm'>, world?: BaseWorld): boolean =>
  hasStormSwitch(m.id, world) && (m.storm ?? (STORM_WORK_DEFAULT ? 'work' : 'shelter')) === 'shelter';
/** A module of `id` as it's placed: on, with its kind's night setting. */
export const newLifeModule = (id: ModuleId): LifeModule => ({ id, on: true, night: MODULES[id].nightOn, workers: 0 });
/** ... on `world`, with its night setting there. */
export const newModuleOn = (id: ModuleId, world: BaseWorld): LifeModule => ({ id, on: true, night: defOf(id, world).nightOn, workers: 0 });

export interface LifeBase {
  /** where it is (selenographic degrees): when the sun rises and sets there */
  lat: number;
  lon: number;
  crew: number;
  modules: readonly LifeModule[];
  /** seats in the landers parked there (LANDER_SEATS each): where the crew the habitats can't house lives, not
   *  working; absent: none */
  seats?: number;
  /** the solar array the crew is cleaning (an index into `modules`), absent: none begun */
  cleaning?: number;
  /** the solar storms at the Moon (flares.ts: the Earth's), each start and end, ms epoch; absent: none */
  storms?: readonly StormSpan[];
  /** each crew member's dose, mSv (flares.ts DOSE_*), as many as the crew, always in the same order; absent: all 0 */
  dose?: readonly number[];
  /** beside `dose`: the module each works at (an index into `modules`), -1 for none (crewJobs); absent: not said yet */
  jobs?: readonly number[];
  /** the world it stands on (baseworld.ts); absent: the Moon */
  world?: BaseWorld;
  /** helium 3 from the Earth in its store, kg: that much less room for what its mines dig; absent: none */
  he3Kept?: number;
  /** what of its stocks is still aboard the landers there (baseworld.ts landerHolds), all told: it moves into the
   *  stores as they have room, after what is made there. Absent: none */
  aboard?: Aboard;
  /** of the crew, those living on a dome's own air, water and food (domelife.ts), not the base's stocks; absent: none */
  domed?: number;
  /** of the crew with no module to work in, those at work in the domes' greenhouses; absent: none */
  farmers?: number;
}
/** The crew who live on the base's own stocks. */
export const fedByBase = (b: Pick<LifeBase, 'crew' | 'domed'>): number => Math.max(0, b.crew - (b.domed ?? 0));
export type Aboard = Partial<Record<LifeStock, number>>;
/** The world base `b` stands on. */
const worldOf = (b: Pick<LifeBase, 'world'>): BaseWorld => b.world ?? MOON_BASE;

/** Is a solar storm on at the base at `ms`? */
export const stormOn = (base: Pick<LifeBase, 'storms'>, ms: number): boolean => stormBy(base, ms) > 0;
/** The storm's dose there at `ms`, times the usual (0: no storm; of two at once, the stronger). */
export const stormBy = (base: Pick<LifeBase, 'storms'>, ms: number): number =>
  (base.storms ?? []).reduce((most, [a, b, by = 1]) => (a <= ms && ms < b ? Math.max(most, by) : most), 0);
/** The crew over DOSE_LIMIT: grounded, no work and no cleaning. */
export const groundedOf = (dose: readonly number[] | undefined): number => (dose ?? []).filter((d) => d >= DOSE_LIMIT).length;
/** `dose` as many as `crew`, in the same order: the ones who came are last, at 0. (Who leaves: crewLeaving.) */
export const doseFor = (dose: readonly number[] | undefined, crew: number): number[] => Array.from({ length: Math.max(0, crew) }, (_, i) => dose?.[i] ?? 0);

/** Who works where: each of the crew keeps the job they had (`was`: LifeBase.jobs), so the same people take the dose
 *  there. A module with more than its workers lets those with the highest dose go; one with fewer gets the jobless with
 *  the lowest (the most needed modules first). The grounded have no job. */
export function crewJobs(dose: readonly number[], was: readonly number[] | undefined, modules: readonly Pick<LifeModule, 'id' | 'workers'>[]): number[] {
  const jobs = dose.map((d, i) => (d < DOSE_LIMIT && (was?.[i] ?? -1) in modules ? was![i] : -1));
  const order = modules.map((_, i) => i).sort((a, b) => staffRank(modules[a].id) - staffRank(modules[b].id) || a - b);
  const at = (m: number) => jobs.flatMap((j, i) => (j === m ? [i] : [])).sort((a, b) => dose[a] - dose[b] || a - b);
  for (const m of order) for (const i of at(m).slice(Math.max(0, modules[m].workers))) jobs[i] = -1;
  const free = at(-1).filter((i) => dose[i] < DOSE_LIMIT);
  for (const m of order) for (const i of free.splice(0, Math.max(0, modules[m].workers - at(m).length))) jobs[i] = m;
  return jobs;
}

/** Which `n` of the crew leave the base: the jobless first (the grounded, then by dose), then from the least needed
 *  work, the highest dose first. */
export function crewLeaving(dose: readonly number[], jobs: readonly number[], modules: readonly Pick<LifeModule, 'id'>[], n: number): number[] {
  const rank = (i: number) => (jobs[i] < 0 ? STAFF_ORDER.length + 1 : staffRank(modules[jobs[i]].id));
  return dose
    .map((_, i) => i)
    .sort((a, b) => rank(b) - rank(a) || jobs[a] - jobs[b] || dose[b] - dose[a] || b - a)
    .slice(0, Math.max(0, n));
}

/** What each of the crew takes in a storm, mSv an hour (0: safe in a habitat): those at work where they work, and the
 *  last of the others in a lander, as many as the habitats don't house. */
export function crewRates(modules: readonly Pick<LifeModule, 'id'>[], jobs: readonly number[], f: LifeFlows): number[] {
  if (!f.storm) return jobs.map(() => 0);
  const seats = [...f.workers];
  const rates = jobs.map((m) => (m >= 0 && seats[m]-- > 0 ? (f.running.includes(m) ? stormRate(modules[m].id, f.sunUp) : 0) : null));
  let landers = f.inLander;
  for (let i = rates.length - 1; i >= 0; i--) if (rates[i] === null && landers-- > 0) rates[i] = stormRate('lander', f.sunUp);
  return rates.map((r) => (r ?? 0) * (f.stormBy ?? 1));
}
/** Crew member `i`'s share of the usual dose at the base in the storm on at `ms`: 1 give or take DOSE_SPREAD, the same
 *  all through that storm (told by its end: its strength can change partway). */
export function crewLuck(base: Pick<LifeBase, 'storms' | 'lat' | 'lon'>, ms: number, i: number): number {
  const storms = base.storms ?? [];
  let end = storms.reduce((last, [a, b]) => (a <= ms && ms < b ? Math.max(last, b) : last), 0);
  // (made stronger partway, it is two: on to the last one's end)
  for (let next; (next = storms.find(([a, b]) => a === end && b > a));) end = next[1];
  if (!end) return 1;
  // (well mixed: the last step of murmur3)
  let h = hashOf(`${end}:${base.lat}:${base.lon}:${i}`);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return 1 + DOSE_SPREAD * (((h ^ (h >>> 16)) >>> 0) / 2 ** 31 - 1);
}
/** The dose at work in a module of `id` in a storm (or living in a lander), mSv an hour: by lunar night, less. */
export const stormRate = (id: ModuleId, sunUp: boolean): number =>
  ((STORM_OUTSIDE as readonly ModuleId[]).includes(id) ? DOSE_OUT : id === 'lander' || (STORM_INSIDE as readonly ModuleId[]).includes(id) ? DOSE_IN : 0) *
  (sunUp ? 1 : NIGHT_DOSE);

/** A step of `h` hours: each of the crew takes their `rates` (crewRates), then everyone not grounded heals a little. In
 *  place. */
export function stepDose(dose: number[], rates: readonly number[], h: number): void {
  for (let i = 0; i < dose.length; i++) if (rates[i]) dose[i] = Math.min(DOSE_MAX, dose[i] + rates[i] * h);
  for (let i = 0; i < dose.length; i++) if (dose[i] < DOSE_LIMIT && dose[i] > 0) dose[i] = Math.max(0, dose[i] - (DOSE_HEAL * h) / 24);
}

/** Who works first when not everyone given work can (a habitat lost its power): the most needed first. Taking work away
 *  goes the other way (moonbases.ts fitWorkers). */
export const STAFF_ORDER: readonly ModuleId[] = ['fuelcell', 'icemine', 'hydroponics', 'lab', 'he3mine', 'garage', 'workshop', 'soilmine', 'smelter'];
const staffRank = (id: ModuleId): number => {
  const k = STAFF_ORDER.indexOf(id);
  return k < 0 ? STAFF_ORDER.length : k;
};

/** The crew at work on each module: as the mayor put them, as far as `crew` goes (the base's crew; lifeFlows: those
 *  the working habitats house), the most needed modules first (STAFF_ORDER, then the modules' order). A module that
 *  would get fewer than it runs with (moduleMinWorkers: a mine's shift of 3) gets none, and those crew go on to the
 *  next. */
export function workersAt(base: LifeBase, crew = base.crew): number[] {
  const out = base.modules.map(() => 0);
  const order = base.modules.map((_, i) => i).sort((a, b) => staffRank(base.modules[a].id) - staffRank(base.modules[b].id) || a - b);
  let left = crew;
  for (const i of order) {
    const m = base.modules[i];
    const n = Math.max(0, Math.min(m.workers, defOf(m.id, base.world).workers, left));
    out[i] = n >= moduleMinWorkers(m.id, base.world) ? n : 0;
    left -= out[i];
  }
  return out;
}
/** Why `jobs` (one more than now) can't all be given at a base, or null if they can: the workforce is the crew there
 *  (crew on their way get work once they've landed), as far as the habitats with power have `room` for them (crew living in a lander don't work, and
 *  get no work). Taking work away is always fine. The server refuses with it (moonbases.ts setSwitch), and the
 *  module's dialog says it first. */
export function cantHire(jobs: number, crew: number, room: number): string | null {
  if (jobs <= Math.min(crew, room)) return null;
  if (crew <= 0) return copy.lunarlife.cantHire.theresNoCrewAtBase;
  if (jobs > crew) return copy.lunarlife.cantHire.everyoneHasJob;
  return room <= 0 ? copy.lunarlife.cantHire.noOneCanWork : copy.lunarlife.cantHire.habitatsWithPowerHouse(room);
}

/** When power falls short, modules are shut down in this order; habitats only after them all (lifeFlows). */
export const SHED_ORDER: readonly ModuleId[] = MOON_SHED_ORDER;

/** What a base can hold: its stores, and (unless `canisters` is false) its supply canisters, CANISTER_KG each. The
 *  life steps fill only the stores (they pass false): what the canisters hold is cargo the stores had no room for,
 *  and a stock over the stores' caps only runs down, as ever, so the canisters empty first and are never refilled. */
export function lifeCaps(modules: readonly Pick<LifeModule, 'id' | 'holds' | 'contents'>[], canisters = true, world: BaseWorld = MOON_BASE): LifeStocks {
  const n = (id: ModuleId) => modules.filter((m) => m.id === id).length;
  const hab = n('habitat'),
    fc = n('fuelcell');
  const h2 = (fc * FC_STORE_KWH) / FC_KWH_PER_KG_H2;
  const caps: LifeStocks = {
    water: hab * HAB_WATER_KG + fc * FC_WATER_KG,
    oxygen: hab * HAB_O2_KG + h2 * 8 * 1.1,
    hydrogen: h2,
    food: hab * HAB_FOOD_KG,
    he3: n('he3mine') > 0 ? HE3_STORE_KG : 0,
  };
  for (const k of world.extraStocks) caps[k] = 0;
  if (world.mineHoldsKg) caps.water += n('icemine') * world.mineHoldsKg;
  if (world.battery.kwh) caps.kwh = n('battery') * world.battery.kwh;
  // (a tank its mayor hasn't picked a stock for yet holds nothing)
  for (const m of modules) if (m.id === 'tank' && isAnyTankHolds(m.holds)) caps[m.holds] = stockOf(caps, m.holds) + tankKg(m.holds, world);
  // (nor a store for solids; the materials': materialCap)
  caps.food += storesOf(modules, 'food') * (world.storeKg.food ?? 0);
  if (canisters) for (const m of modules) if (m.id === 'canister' && isCanisterHolds(m.contents)) caps[m.contents] += CANISTER_KG[m.contents];
  return caps;
}

const storesOf = (modules: readonly Pick<LifeModule, 'id' | 'holds'>[], holds: StoreHolds): number =>
  modules.filter((m) => m.id === 'store' && m.holds === holds).length;
/** What the stores hold of material `k`, tonnes. */
export const materialCap = (modules: readonly Pick<LifeModule, 'id' | 'holds'>[], k: MaterialId, world: BaseWorld): number =>
  storesOf(modules, k) * (world.storeKg[k] ?? 0);
/** `caps` and what is `aboard` the landers: what the base's stocks can be. */
export function withAboard(caps: LifeStocks, aboard: Aboard | undefined): LifeStocks {
  if (!aboard) return caps;
  const out = { ...caps };
  for (const k of Object.keys(aboard) as LifeStock[]) out[k] = stockOf(caps, k) + aboard[k]!;
  return out;
}

// ---- a world whose landers keep their goods (baseworld.ts landerHolds): no good of the base is ever lost ----
/** What a base has that its stores hold. */
export type Stored = Exclude<LifeStock, 'he3' | 'kwh'> | MaterialId;
const STORED: readonly Stored[] = ['water', 'oxygen', 'hydrogen', 'food', 'methane', ...MATERIAL_IDS];
/** A base's stores, and all it has (`aboard`: the share still on its landers). */
export interface Stores {
  modules: readonly Pick<LifeModule, 'id' | 'holds' | 'contents'>[];
  stocks: LifeStocks;
  goods?: GoodsStock;
  aboard?: GoodsStock;
  world: BaseWorld;
}
const isMaterial = (k: Stored): k is MaterialId => k === 'steel' || k === 'glass';
const storeCaps = ({ modules, world }: Pick<Stores, 'modules' | 'world'>): Record<Stored, number> => {
  const caps = lifeCaps(modules, false, world);
  return Object.fromEntries(STORED.map((k) => [k, isMaterial(k) ? materialCap(modules, k, world) : stockOf(caps, k)])) as Record<Stored, number>;
};
/** What of each the base has off its landers, past what stores with `caps` hold (only those over). */
function overStores(s: Stores, caps: Record<Stored, number>): Partial<Record<Stored, number>> {
  const out: Partial<Record<Stored, number>> = {};
  for (const k of STORED) {
    const off = (isMaterial(k) ? (s.goods?.[k] ?? 0) : stockOf(s.stocks, k)) - (k === 'methane' ? 0 : (s.aboard?.[k] ?? 0));
    if (off - caps[k] > 1e-6) out[k] = off - caps[k];
  }
  return out;
}
/** What the base has off its landers that its stores can't hold: what its supply crates hold, where it has any. */
export const overStored = (s: Stores): Partial<Record<Stored, number>> => overStores(s, storeCaps(s));
/** What is in the base's supply crates, by good. */
export function inCrates(s: Stores): Partial<Record<CrateHolds, number>> {
  const out: Partial<Record<CrateHolds, number>> = {};
  if (!s.modules.some((m) => m.id === 'canister')) return out;
  const over = overStored(s);
  for (const m of s.modules) if (m.contents && over[m.contents]) out[m.contents] = over[m.contents];
  return out;
}
/** What module `m` (one of s.modules) holds that the base's other stores have no room for, were it gone or switched:
 *  then it can't be. Empty: nothing would be lost. */
export function noRoomWithout(s: Stores, m: Stores['modules'][number]): Stored[] {
  const caps = storeCaps(s);
  if (m.id === 'canister') return m.contents && overStores(s, caps)[m.contents] ? [m.contents] : [];
  const rest = storeCaps({ modules: s.modules.filter((q) => q !== m), world: s.world });
  const over = overStores(s, rest);
  return STORED.filter((k) => over[k] && caps[k] - rest[k] > 1e-6);
}

/** What tank or store `m` (one of s.modules) holds that the others can't take: what emptying it throws away. */
export function emptyLoses(s: Stores, m: Stores['modules'][number]): number {
  const k = m.holds;
  if (!k) return 0;
  const rest = storeCaps({ modules: s.modules.filter((q) => q !== m), world: s.world });
  return Math.min(storeCaps(s)[k] - rest[k], overStores(s, rest)[k] ?? 0);
}

/** What leaves the landers for the stores: of `aboard`, as far as `cap` (the stores') has room beside the rest of
 *  `stock`. */
export const unloads = (stock: number, aboard: number, cap: number): number => Math.max(0, Math.min(aboard, cap - (stock - aboard)));

/** What a base's stores hold of what it makes there (lifeCaps, without canisters), beside the goods kept in them (and
 *  what is still aboard the landers, on top). */
export function roomCaps(base: Pick<LifeBase, 'modules' | 'he3Kept' | 'aboard' | 'world'>): LifeStocks {
  const caps = withAboard(lifeCaps(base.modules, false, worldOf(base)), base.aboard);
  return { ...caps, he3: Math.max(0, caps.he3 - (base.he3Kept ?? 0)) };
}

/** What taking up a supply canister of `holds` vents, kg: its share of the stock, as far as the base's other stores
 *  and canisters can't hold it. `caps`: the base's now, the canister's share in them (lifeCaps). */
export function canisterVent(stocks: LifeStocks, caps: LifeStocks, holds: CanisterHolds): number {
  return Math.max(0, Math.min(CANISTER_KG[holds], stocks[holds] - (caps[holds] - CANISTER_KG[holds])));
}

/** How a base's supply canisters should change for its stocks now (moonbases.ts stow): for each stock, the canisters
 *  to put down for what its stores and canisters can't hold (one for each CANISTER_KG or part of it, as far as `room`
 *  canisters go, the stocks in CANISTER_HOLDS' order), what's left over (vented), and the canisters no longer needed:
 *  empty, the stock fitting the rest (stock <= caps - a canister's size). `caps`: with the canisters (lifeCaps);
 *  `have`: the canisters of each there now. */
export function canisterChange(
  stocks: LifeStocks,
  caps: LifeStocks,
  have: Partial<Record<CanisterHolds, number>>,
  room: number,
): { add: Record<CanisterHolds, number>; remove: Record<CanisterHolds, number>; vent: Record<CanisterHolds, number> } {
  const zero = (): Record<CanisterHolds, number> => ({ water: 0, oxygen: 0, hydrogen: 0, food: 0 });
  const add = zero(),
    remove = zero(),
    vent = zero();
  const tiny = 1e-6;
  let left = Math.max(0, room);
  for (const k of CANISTER_HOLDS) {
    const size = CANISTER_KG[k];
    const over = stocks[k] - caps[k];
    if (over > tiny) {
      add[k] = Math.min(left, Math.ceil(over / size - tiny));
      left -= add[k];
      vent[k] = Math.max(0, over - add[k] * size);
      continue;
    }
    let n = have[k] ?? 0,
      cap = caps[k];
    while (n > 0 && stocks[k] <= cap - size + tiny) {
      remove[k]++;
      n--;
      cap -= size;
    }
  }
  return { add, remove, vent };
}

/** What a storage tank holding `holds` vents when it's switched to something else or taken up, kg: what of the
 *  base's stock of it the other stores can't hold (no more than the tank's size: a stock over the caps from cargo
 *  keeps the rest, as ever). `caps`: the base's now, the tank's share in them. */
export function tankVent(stocks: LifeStocks, caps: LifeStocks, holds: TankHolds, world: BaseWorld = MOON_BASE): number {
  return storeVent(stockOf(stocks, holds), stockOf(caps, holds), tankKg(holds, world));
}
/** ... of any store of `size`, with `stock` in the base and `cap` for it, this one's share in it. */
export const storeVent = (stock: number, cap: number, size: number): number => Math.max(0, Math.min(size, stock - (cap - size)));
/** A storage tank's size on `world`, kg of `holds`. */
export const tankKg = (holds: TankHolds, world: BaseWorld = MOON_BASE): number => world.tankKg[holds] ?? (holds === 'methane' ? 0 : TANK_KG[holds]);

/** One power grid's power for a moment (LifeFlows.grids), kW: the modules' draw, and what feeds it. */
export interface GridPower {
  /** its modules (indexes into the base's modules) */
  modules: number[];
  /** something on it makes power (a solar array, a fuel cell plant, a battery) */
  lit: boolean;
  load: number;
  solar: number;
  fuelCell: number;
  battery: number;
  charge: number;
  split: number;
  waste: number;
}

/** How a base runs for a moment: which modules work, the power, the fuel cells. */
export interface LifeFlows {
  sunUp: boolean;
  /** (lifeFlows `detail`) the sun: 0 (night) to 1 (overhead); each power grid's power */
  sun?: number;
  grids?: GridPower[];
  /** modules that run (indexes into the base's modules) */
  running: number[];
  /** switched on (for this time of day) but not running: no one works there (or fewer than it runs with) */
  unstaffed: number[];
  /** switched on but shut down: not enough power */
  shed: number[];
  /** switched on but on a grid with nothing that makes power (no solar array, no fuel cell plant) */
  dark: number[];
  /** hydroponics bays that would run but stand still: the base's water is down to the crew's reserve. They draw no
   *  power; their workers wait there */
  dry: number[];
  /** what the running bays grow, as a share of all they could: less when the food stores have no room for it, or the
   *  water left over the crew's reserve isn't enough for them all (`short`: they share it alike) */
  bays: { share: number; short: boolean };
  /** kW: the modules' draw, the solar arrays' output, the fuel cells' output, the splitting's draw */
  loadKw: number;
  solarKw: number;
  fuelCellKw: number;
  splitKw: number;
  /** spare solar that went nowhere (tanks full, no plant, no water), kW */
  wasteKw: number;
  /** the crew at work on each module (workersAt): no more than the working habitats house */
  workers: number[];
  /** room in the habitats that run (HABITAT_ROOM each) and the domes (LifeModule.beds): one switched off, or with no power (shut down or linked to
   *  nothing), houses no one */
  room: number;
  /** the crew the running habitats house; the rest live in the parked landers, and can't work */
  housed: number;
  inLander: number;
  /** of those housed, the ones with no job: they clean the solar arrays. (Crew given work in a module that stands
   *  still, off for the night, short of water or power or of its shift, have a job.) */
  idle: number;
  /** a solar storm is on: the modules set to shelter stand still, no one cleans */
  storm: boolean;
  /** its dose, times the usual (absent: 1) */
  stormBy?: number;
  /** the idle crew out cleaning the solar arrays (none in a storm) */
  cleaners: number;
  /** the crew over DOSE_LIMIT: they don't work or clean */
  grounded: number;
  /** in a storm: the crew outside (at a running mine, driving the rover), and inside a running work module or a
   *  lander; else 0 */
  outside: number;
  inside: number;
  /** the power ran out for the crew: a habitat linked to power was shut down for want of it, and the crew fits in
   *  neither the habitats still running nor the parked landers' seats (a habitat linked to nothing that makes power
   *  just doesn't work, as one not yet placed: the crew stays in the lander, as when it lands) */
  powerOut: boolean;
  /** (a base with batteries) kW they give, and take of the spare */
  batteryKw?: number;
  chargeKw?: number;
  /** (a base with fuel plants) the running plants and what they make, a share of their all: less as the water over
   *  the crew's reserve, or the methane stores' room, runs short */
  plant?: { n: number; share: number };
  /** fuel plants that would run but stand still: the methane stores are full */
  full?: number[];
}

/** The batteries are as good as empty at this share of what they hold. */
export const BATTERY_EMPTY = 0.01;
/** What each of the base's fuel cell plants and batteries does now, by its index into the base's modules (an idle one
 *  isn't in it), from its flows with their `grids` (lifeFlows `detail`): what its grid does, if a plant's mode lets it. The batteries'
 *  charge (`stocks`) is the whole base's: with next to none of it, those on a grid that charges none are empty. */
export function modulesMaking(
  base: Pick<LifeBase, 'modules' | 'world'>,
  stocks: LifeStocks,
  f: Pick<LifeFlows, 'running' | 'grids'>,
): Map<number, ModuleMakes> {
  const out = new Map<number, ModuleMakes>();
  const mods = base.modules;
  // (a trickle over nothing, which feeds a small module one step and not the next, is empty all the same)
  const empty = stockOf(stocks, 'kwh') <= BATTERY_EMPTY * stockOf(lifeCaps(mods, false, worldOf(base)), 'kwh');
  for (const g of f.grids ?? []) {
    const makes = g.fuelCell > 1e-6 ? 'power' : g.split > 1e-6 ? 'hydrogen' : null;
    const bats = g.charge > 1e-6 ? 'charging' : empty ? 'empty' : g.battery > 1e-6 ? 'discharging' : null;
    if (!makes && !bats) continue;
    for (const i of g.modules) {
      const m = mods[i];
      if (bats && m.id === 'battery') out.set(i, bats);
      if (makes && m.id === 'fuelcell' && f.running.includes(i) && ((m.mode ?? 'auto') === 'auto' || m.mode === makes)) out.set(i, makes);
    }
  }
  return out;
}

/** How the base runs with `stocks` at a moment when the sun is up or not. Each power grid (LifeModule.grid) balances
 *  its own power: its solar arrays and fuel cell plants feed only the modules on it. The stores (water, oxygen,
 *  hydrogen, food) are the whole base's, shared in grid order. `storm`: one is on, or how strong it is (stormBy). */
export function lifeFlows(base: LifeBase, stocks: LifeStocks, sun: boolean | number, storm: boolean | number = false, detail = false): LifeFlows {
  // Only the crew the habitats house works: the server keeps the base's jobs within them (moonbases.ts fitWorkers),
  // but between its checks a habitat can lose power partway through a stretch of steps. So: first the base as if all
  // the crew could work, for which habitats have power (the habitats are shed last, so the crew's work only takes
  // their power on a grid that can't carry them anyway); then, if fewer are housed than work, with only those at work
  // (least needed first to stop, STAFF_ORDER). Less work only frees power, so the habitats that ran still run.
  // (the grounded crew don't work)
  const able = Math.max(0, base.crew - groundedOf(base.dose));
  const all = flowsWith(base, stocks, sun, storm, workersAt(base, able), detail);
  return all.workers.reduce((t, w) => t + w, 0) > all.housed ? flowsWith(base, stocks, sun, storm, workersAt(base, Math.min(able, all.housed)), detail) : all;
}

function flowsWith(base: LifeBase, stocks: LifeStocks, sunLevel: boolean | number, stormK: boolean | number, workers: number[], detail: boolean): LifeFlows {
  const storm = !!stormK;
  // (the sun: how high, 0 at night; the Moon's is all or nothing)
  const sunK = typeof sunLevel === 'number' ? Math.max(0, Math.min(1, sunLevel)) : sunLevel ? 1 : 0;
  const sunUp = sunK > 0;
  const world = worldOf(base);
  const f: LifeFlows = {
    sunUp,
    ...(detail ? { sun: sunK } : {}),
    running: [],
    unstaffed: [],
    shed: [],
    dark: [],
    dry: [],
    bays: { share: 0, short: false },
    loadKw: 0,
    solarKw: 0,
    fuelCellKw: 0,
    splitKw: 0,
    wasteKw: 0,
    workers,
    room: 0,
    housed: 0,
    inLander: 0,
    idle: 0,
    storm,
    ...(typeof stormK === 'number' && storm && stormK !== 1 ? { stormBy: stormK } : {}),
    cleaners: 0,
    grounded: groundedOf(base.dose),
    outside: 0,
    inside: 0,
    powerOut: false,
  };
  if (base.crew <= 0 && world.standby) return f; // standby: nothing runs
  const mods = base.modules,
    fed = fedByBase(base);
  const draw = (i: number): number => moduleKw(mods[i].id, workers[i], world) + (mods[i].kw ?? 0);
  // (a habitat that's off draws nothing and houses no one; on, it runs by night too. A fuel cell plant is always on)
  // (in a storm, a module set to shelter stands still, as one off for the night)
  const wants = mods.map((m) => m.id === 'fuelcell' || (m.on && !m.idle && (m.id === 'habitat' || sunUp || m.night) && !(storm && shelters(m, world))));
  // (the crew walks to any grid)
  const staffed = mods.map((m, i) => defOf(m.id, world).workers === 0 || workers[i] > 0);
  const run = mods.map((_, i) => wants[i] && staffed[i]);
  mods.forEach((_, i) => wants[i] && !staffed[i] && f.unstaffed.push(i));
  const grids = new Map<number, number[]>();
  mods.forEach((m, i) => {
    const g = m.grid ?? 0;
    grids.set(g, [...(grids.get(g) ?? []), i]);
  });
  const makesPower = (on: readonly number[]) => on.some((i) => mods[i].id === 'solar' || mods[i].id === 'fuelcell' || mods[i].id === 'battery');
  // the water over the crew's reserve, after this step's drinking: for the hydroponics bays first, then for splitting
  const water = Math.max(0, stocks.water - fed * CREW_WATER_KG_DAY * WATER_RESERVE_DAYS - (fed * CREW_WATER_KG_DAY * STEP_H) / 24);
  // (with none of it, the bays with power where they stand wait: all of them, so none takes turns with another)
  const bays = [...grids.values()].filter(makesPower).flatMap((on) => on.filter((i) => mods[i].id === 'hydroponics' && run[i]));
  if (water <= 1e-9)
    for (const i of bays) {
      run[i] = false;
      f.dry.push(i);
    }
  // the shared stores, as power: what the fuel cells could give (the hydrogen, and the oxygen left after breathing),
  // and what splitting could take (the water above the reserve and the bays' own, while either tank has room: what the
  // other can't take is vented)
  const cap = withAboard(lifeCaps(mods, false, world), base.aboard);
  const o2 = Math.max(0, stocks.oxygen - (fed * CREW_O2_KG_DAY * STEP_H) / 24);
  let fcLeft = Math.min((stocks.hydrogen * FC_KWH_PER_KG_H2) / STEP_H, (o2 / 8) * (FC_KWH_PER_KG_H2 / STEP_H));
  const spare = Math.max(
    0,
    water -
      splitKeeps(
        0,
        bays.reduce((t, i) => t + workers[i], 0),
      ),
  );
  const o2Room = Math.max(0, cap.oxygen - stocks.oxygen + (fed * CREW_O2_KG_DAY * STEP_H) / 24);
  const h2Room = Math.max(0, cap.hydrogen - stocks.hydrogen);
  let splitLeft = Math.min((spare * SPLIT_KWH_PER_KG) / STEP_H, Math.max((o2Room * 9) / 8, h2Room * 9) * (SPLIT_KWH_PER_KG / STEP_H));
  // the fuel plants with power where they stand: they stand still with no water over the reserve (dry), or with the
  // methane stores full
  const plants = [...grids.values()].filter(makesPower).flatMap((on) => on.filter((i) => mods[i].id === 'fuelplant' && run[i]));
  const methaneRoom = plants.length ? Math.max(0, stockOf(cap, 'methane') - stockOf(stocks, 'methane')) : 0;
  for (const i of plants) {
    if (spare > 1e-9 && methaneRoom > 1e-9) continue;
    run[i] = false;
    (spare > 1e-9 ? (f.full ??= []) : f.dry).push(i);
  }
  // the batteries' charge, and room for more, as power for a step (kW)
  const hasBats = mods.some((m) => m.id === 'battery');
  let batLeft = hasBats ? stockOf(stocks, 'kwh') / STEP_H : 0;
  let batRoom = hasBats ? Math.max(0, stockOf(cap, 'kwh') - stockOf(stocks, 'kwh')) / STEP_H : 0;
  if (hasBats) f.batteryKw = f.chargeKw = 0;
  for (const on of grids.values()) {
    const solar = sunUp ? on.reduce((t, i) => t + (mods[i].id === 'solar' ? solarKw(mods[i].dust) * sunK : 0), 0) : 0;
    // (the plants at work, each as its mode lets it: burning for power, splitting water, or both)
    const cells = (no: FuelCellMode) => on.filter((i) => mods[i].id === 'fuelcell' && run[i] && mods[i].mode !== no).length;
    const sources = makesPower(on);
    const fcMax = Math.min(cells('hydrogen') * FC_OUT_KW, fcLeft);
    // (its batteries give as far as their charge and their rate go)
    const bats = hasBats ? on.filter((i) => mods[i].id === 'battery').length : 0;
    const give = bats ? fcMax + Math.min(bats * world.battery.kw, batLeft) : fcMax;
    const load = () => on.reduce((t, i) => t + (run[i] ? draw(i) : 0), 0);
    let deficit = load() - solar;
    // (the habitats last: life support. A grid with no power at all has every module dark, habitats too)
    const off: number[] = [];
    for (const id of [...world.shedOrder, 'habitat' as const]) {
      for (let k = on.length - 1; k >= 0 && deficit > give + 1e-9; k--) {
        const i = on[k];
        if (mods[i].id !== id || !run[i]) continue;
        run[i] = false;
        off.push(i);
        deficit -= draw(i);
      }
    }
    // then back on, the most needed first, whatever still fits (a big module shed after a small one leaves room)
    if (sources)
      for (let k = off.length - 1; k >= 0; k--) {
        const i = off[k];
        const kw = draw(i);
        if (deficit + kw > give + 1e-9) continue;
        run[i] = true;
        deficit += kw;
        off.splice(k, 1);
      }
    (sources ? f.shed : f.dark).push(...off);
    const g: GridPower | null = detail ? { modules: on, lit: sources, load: load(), solar, fuelCell: 0, battery: 0, charge: 0, split: 0, waste: 0 } : null;
    f.solarKw += solar;
    f.loadKw += load();
    if (deficit > 0) {
      // (the fuel cells first, then the batteries)
      const cell = bats ? Math.min(deficit, fcMax) : deficit;
      f.fuelCellKw += cell;
      fcLeft -= cell;
      if (g) g.fuelCell = cell;
      if (bats) {
        f.batteryKw! += deficit - cell;
        batLeft -= deficit - cell;
        if (g) g.battery = deficit - cell;
      }
    } else {
      // spare solar: split water, as far as the plants and the shared stores allow
      const split = Math.min(-deficit, cells('power') * FC_IN_KW, splitLeft);
      f.splitKw += split;
      splitLeft -= split;
      if (g) g.split = Math.max(0, split);
      if (bats) {
        // (then into the batteries, as far as they take it)
        const charge = Math.min(-deficit - split, bats * world.battery.kw, batRoom);
        f.chargeKw! += charge;
        batRoom -= charge;
        f.wasteKw += -deficit - split - charge;
        if (g) {
          g.charge = charge;
          g.waste = -deficit - split - charge;
        }
      } else {
        f.wasteKw += -deficit - split;
        if (g) g.waste = -deficit - split;
      }
    }
    if (g) (f.grids ??= []).push(g);
  }
  mods.forEach((_, i) => run[i] && f.running.push(i));
  // (the plants that run make what the water and the methane stores' room let them)
  const making = plants.filter((i) => run[i]).length;
  if (making) {
    const k = (making * STEP_H) / 24;
    f.plant = { n: making, share: Math.min(1, spare / (world.plant.water * k), methaneRoom / (world.plant.methane * k)) };
  }
  // (the bays that run grow what the food stores have room for, as far as the water goes)
  const farmers = bays.reduce((t, i) => t + (run[i] ? workers[i] : 0), 0);
  if (farmers > 0) {
    const fits = Math.min(1, Math.max(0, cap.food - stocks.food) / ((farmers * HYDRO_FEEDS * CREW_FOOD_KG_DAY * STEP_H) / 24));
    const thirst = (farmers * fits * HYDRO_WATER_KG_DAY * STEP_H) / 24;
    f.bays = { share: fits * (thirst > water ? water / thirst : 1), short: thirst > water };
  }
  f.room = f.running.reduce((n, i) => n + (mods[i].id === 'habitat' ? HABITAT_ROOM : (mods[i].beds ?? 0)), 0);
  f.housed = Math.min(base.crew, f.room);
  f.inLander = base.crew - f.housed;
  f.idle = Math.max(0, Math.min(f.housed, base.crew - f.grounded) - mods.reduce((t, m) => t + m.workers, 0) - (base.farmers ?? 0));
  f.cleaners = storm ? 0 : f.idle;
  if (storm) {
    const at = (ids: readonly ModuleId[]) => f.running.reduce((t, i) => t + (ids.includes(mods[i].id) ? workers[i] : 0), 0);
    f.outside = at(STORM_OUTSIDE);
    f.inside = at(STORM_INSIDE) + f.inLander;
  }
  // (the crew the habitats can't house moves into the landers, and stops work: the power has run out only when the
  // landers can't seat them either)
  f.powerOut = f.shed.some((i) => mods[i].id === 'habitat') && f.inLander > (base.seats ?? 0);
  return f;
}

/** Who lives in each habitat (by index into the base's modules; 0 for the rest): the running habitats fill up in
 *  the modules' order, HABITAT_ROOM each, with those who don't live in a running dome. */
export function habitatCrew(base: LifeBase, f: LifeFlows): number[] {
  const domes = f.running.reduce((n, i) => n + (base.modules[i].people ?? 0), 0);
  let left = Math.max(0, f.housed - domes);
  return base.modules.map((m, i) => {
    if (m.id !== 'habitat' || !f.running.includes(i)) return 0;
    const n = Math.min(HABITAT_ROOM, left);
    left -= n;
    return n;
  });
}

export interface LifeResult {
  stocks: LifeStocks;
  /** the step time it got to: `to` rounded down to the grid, or the step something ran out */
  at: number;
  ranOut: Resource | null;
  /** hours of research done at the labs: each researcher's (the crew working in a running lab, up to
   *  LAB_RESEARCHERS_MAX at the base) */
  labHours: number;
  /** hours a rover garage ran with its driver: its rover drove (rover.ts; one rover a base, however many garages) */
  roverHours: number;
  /** hours the workshops ran, all told (two at once: twice as many); absent: none */
  shopHours?: number;
  /** the first step on which some of the crew lived in the landers (the habitats couldn't house them), or null */
  lander: number | null;
  /** the first step on which hydroponics bays stood still for want of water, or null */
  dry: number | null;
  /** what is still aboard the landers then (LifeBase.aboard); absent: there was none */
  aboard?: Aboard;
  /** the modules' dust then (0 for all but the solar arrays), and the array being cleaned (LifeBase.cleaning) */
  dust: number[];
  cleaning?: number;
  /** each crew member's dose then (LifeBase.dose, as many as the crew) */
  dose: number[];
  /** the module each works at then (LifeBase.jobs), and each module's workers: those grounded left their work, no one
   *  takes it over, and a mine short of its shift lets the rest go too */
  jobs: number[];
  workers: number[];
  /** the first step on which more of the crew were grounded than at `from`, or null */
  grounded: number | null;
}

const gridFloor = (ms: number) => Math.floor(ms / LIFE_STEP_MS) * LIFE_STEP_MS;
/** The sun at the base at `ms`: 0 (night) to 1 (the Moon's: 0 or 1). */
const sunAt = (base: LifeBase, ms: number): number => worldOf(base).sun(base.lat, base.lon, ms);

/** The next sunrise or sunset at a place after `ms`, to the step grid: found from the sun itself, by the hour and
 *  then to the step (lunarSurface's daysToChange is only a rough guide, off by up to a day). */
export function nextSunChange(lat: number, lon: number, ms: number, world: BaseWorld = MOON_BASE): { sunUp: boolean; at: number } {
  const lit = (t: number): boolean => world.sun(lat, lon, t) > 0;
  const up = lit(ms),
    H = 3_600_000;
  let t = ms;
  for (let i = 0; i < 24 * 31 && lit(t + H) === up; i++) t += H;
  let lo = gridFloor(t),
    hi = gridFloor(t + H) + LIFE_STEP_MS;
  while (hi - lo > LIFE_STEP_MS) {
    const mid = gridFloor((lo + hi) / 2);
    if (mid <= lo || mid >= hi) break;
    if (lit(mid) === up) lo = mid;
    else hi = mid;
  }
  return { sunUp: !up, at: hi };
}

/** One step from `ms` (a grid time) with `stocks`: what they are after it, and what ran out. */
function step(
  base: LifeBase,
  s: LifeStocks,
  ms: number,
  cap: LifeStocks,
): {
  s: LifeStocks;
  ranOut: Resource | null;
  labs: number;
  rover: number;
  inLander: number;
  idle: number;
  dry: boolean;
  running: number[];
  f: LifeFlows;
  aboard?: Aboard;
} {
  const f = lifeFlows(base, s, sunAt(base, ms), stormBy(base, ms));
  const workers = f.workers;
  // (the work done there: a module that takes workers does as much as its workers; one that takes none, one's worth)
  const count = (id: ModuleId) => f.running.reduce((t, i) => t + (base.modules[i].id === id ? workers[i] : 0), 0);
  // (a mine on a rich patch digs more)
  // (a mine that takes no crew, Mars's: one mine's worth)
  const world = worldOf(base);
  const units = (i: number) => (defOf(base.modules[i].id, world).workers ? workers[i] : 1);
  const dug = (id: ModuleId) => f.running.reduce((t, i) => t + (base.modules[i].id === id ? units(i) * (base.modules[i].rich ? 1 + RICH_BONUS : 1) : 0), 0);
  const n = { ...s };
  // made
  // (what a full store can't take is lost: water left in the mine, hydrogen vented; a store already over its cap,
  // say from cargo, keeps what it has)
  const made: Aboard = {};
  const add = (k: LifeStock, kg: number) => {
    const was = n[k]!;
    n[k] = Math.max(was, Math.min(cap[k]!, was + kg));
    if (base.aboard) made[k] = (made[k] ?? 0) + n[k]! - was;
  };
  add('water', (dug('icemine') * world.iceKgDay * STEP_H) / 24);
  const farmed = (count('hydroponics') * f.bays.share * STEP_H) / 24; // workers' days
  add('food', farmed * HYDRO_FEEDS * CREW_FOOD_KG_DAY);
  add('he3', (dug('he3mine') * HE3_KG_DAY * STEP_H) / 24);
  const split = (f.splitKw * STEP_H) / SPLIT_KWH_PER_KG; // kg of water
  n.water -= split;
  add('hydrogen', split / 9);
  add('oxygen', (split * 8) / 9);
  if (f.plant) {
    // (the fuel plants: water into methane and oxygen; what the oxygen stores can't take is vented)
    const k = (f.plant.n * f.plant.share * STEP_H) / 24;
    n.water -= world.plant.water * k;
    add('methane', world.plant.methane * k);
    add('oxygen', world.plant.oxygen * k);
  }
  if (f.batteryKw !== undefined) n.kwh = Math.max(0, Math.min(stockOf(cap, 'kwh'), stockOf(n, 'kwh') + (f.chargeKw! - f.batteryKw) * STEP_H));
  const h2 = (f.fuelCellKw * STEP_H) / FC_KWH_PER_KG_H2;
  n.hydrogen -= h2;
  n.oxygen -= h2 * 8;
  add('water', h2 * 9 * FC_WATER_RETURN);
  // used
  n.water -= farmed * HYDRO_WATER_KG_DAY;
  const per = (fedByBase(base) * STEP_H) / 24;
  n.oxygen -= per * CREW_O2_KG_DAY;
  n.water -= per * CREW_WATER_KG_DAY;
  n.food -= per * CREW_FOOD_KG_DAY;
  let ranOut: Resource | null = f.powerOut ? 'power' : null;
  for (const r of ['oxygen', 'water', 'food'] as const) {
    if (n[r] < -1e-9) ranOut ??= r;
  }
  for (const k of Object.keys(n) as LifeStock[]) n[k] = Math.max(0, n[k]!);
  // (the landers fill what room the stores have once production has; what is used comes out of the stores, and off a
  // lander only what they are short of)
  let aboard: Aboard | undefined;
  if (base.aboard) {
    aboard = {};
    for (const k of Object.keys(base.aboard) as LifeStock[]) {
      const had = base.aboard[k]!;
      const stays = Math.min(n[k]!, had - unloads(s[k]! + (made[k] ?? 0), had, cap[k]! - had));
      if (stays > 1e-6) aboard[k] = stays;
    }
  }
  return {
    s: n,
    ...(aboard ? { aboard } : {}),
    ranOut,
    labs: Math.min(LAB_RESEARCHERS_MAX, count('lab')),
    rover: Math.min(1, count('garage')),
    inLander: f.inLander,
    idle: f.cleaners,
    dry: f.dry.length > 0,
    running: f.running,
    f,
  };
}

/** The base from `from` to `to` (the stocks are as of `from`, a grid time): its stocks then, or when something ran
 *  out (the advance stops there). A crew of 0 (standby) uses and makes nothing, and its arrays gather no dust.
 *  `dustless`: as if the arrays were clean and stayed so (dustTrouble). */
export function advanceLife(base: LifeBase, stocks: LifeStocks, from: number, to: number, dustless = false): LifeResult {
  let s = { ...stocks },
    t = gridFloor(from),
    labHours = 0,
    roverHours = 0,
    shopHours = 0,
    lander: number | null = null,
    dry: number | null = null;
  const end = gridFloor(to);
  // (the solar arrays, copied: their dust moves on with each step)
  const arrays: number[] = [];
  const modules = base.modules.map((m, i) => (m.id === 'solar' ? (arrays.push(i), { ...m, dust: dustless ? 0 : (m.dust ?? 0) }) : { ...m }));
  const now: Omit<LifeBase, 'modules'> & { modules: LifeModule[] } = { ...base, modules };
  const dust = arrays.map((i) => modules[i].dust ?? 0);
  const mined = arrays.some((i) => modules[i].mines?.length);
  let cleaning = base.cleaning === undefined ? -1 : arrays.indexOf(base.cleaning);
  // (the doses move on with each step too: who is grounded changes who works)
  const dose = doseFor(base.dose, base.crew);
  now.dose = dose;
  const jobs = crewJobs(dose, base.jobs, modules);
  const wasGrounded = groundedOf(dose);
  let grounded: number | null = null;
  const done = (at: number, ranOut: Resource | null): LifeResult => ({
    stocks: s,
    at,
    ranOut,
    labHours,
    roverHours,
    ...(shopHours ? { shopHours } : {}),
    lander,
    dry,
    dust: modules.map((m) => m.dust ?? 0),
    ...(cleaning >= 0 ? { cleaning: arrays[cleaning] } : {}),
    ...(now.aboard ? { aboard: now.aboard } : {}),
    dose: [...dose],
    jobs: [...jobs],
    workers: modules.map((m) => m.workers),
    grounded,
  });
  if ((base.crew <= 0 && worldOf(base).standby) || t >= end) return done(Math.max(t, end), null);
  let cap = roomCaps(base);
  for (; t < end; t += LIFE_STEP_MS) {
    const r = step(now, s, t, cap);
    s = r.s;
    if (r.aboard) {
      now.aboard = r.aboard;
      cap = roomCaps(now);
    }
    labHours += r.labs * STEP_H;
    roverHours += r.rover * STEP_H;
    for (const i of r.running) if (modules[i].id === 'workshop') shopHours += STEP_H;
    if (!dustless && arrays.length) {
      const thrown = mined ? arrays.map((i) => (modules[i].mines ?? []).reduce((sum, m) => sum + (r.running.includes(m.mine) ? m.dust : 0), 0)) : undefined;
      cleaning = moveDust(dust, STEP_H, r.idle, cleaning, thrown);
      arrays.forEach((i, k) => (modules[i].dust = dust[k]));
    }
    if (dose.length) {
      const at = t;
      stepDose(
        dose,
        crewRates(modules, jobs, r.f).map((x, i) => (x ? x * crewLuck(base, at, i) : 0)),
        STEP_H,
      );
      // (the grounded leave their work, and no one takes it over: a mine short of its shift stops)
      jobs.forEach((m, i) => {
        if (m < 0 || dose[i] < DOSE_LIMIT) return;
        jobs[i] = -1;
        if (--modules[m].workers >= moduleMinWorkers(modules[m].id, worldOf(base))) return;
        modules[m].workers = 0;
        jobs.forEach((q, k) => q === m && (jobs[k] = -1));
      });
      if (grounded === null && groundedOf(dose) > wasGrounded) grounded = t;
    }
    if (r.inLander > 0) lander ??= t;
    if (r.dry) dry ??= t;
    if (r.ranOut) return done(t + LIFE_STEP_MS, r.ranOut);
  }
  return done(end, null);
}

/** How each stock is changing at `ms`, kg an hour (up, or down if below 0): a step of the base as it runs. A full
 *  store that can't take more, or a base in standby, changes by 0. (The step after the one at `ms`: a store filled
 *  right to the top, say by cargo, first settles to where the step leaves a full one, made then used.) */
export function lifeRates(base: LifeBase, stocks: LifeStocks, ms: number): LifeStocks {
  const t = gridFloor(ms);
  const world = worldOf(base);
  if (base.crew <= 0 && world.standby) return noStocks(world);
  const first = step(base, stocks, t, roomCaps(base)),
    a = first.s;
  const then = first.aboard ? { ...base, aboard: first.aboard } : base;
  const b = step(then, a, t + LIFE_STEP_MS, roomCaps(then)).s;
  const r = noStocks(world);
  for (const k of Object.keys(r) as LifeStock[]) r[k] = (b[k]! - a[k]!) / STEP_H;
  return r;
}

export interface LifeForecast {
  /** the first of the crew's supplies to run out at the rate they go now, and when (null: none within the horizon) */
  runsOut: { resource: Resource; at: number } | null;
  /** the next sunrise or sunset */
  sunChange: { sunUp: boolean; at: number };
  /** the base as it runs now */
  now: LifeFlows;
  /** when the hydroponics bays stop for want of water, at the rate it goes now (null: not within the horizon, or some
   *  stand dry now) */
  toDry: number | null;
}

/** Of a base's crew, those who live in its domes: Mars is their home (Dec 25, the user), so no flight back is kept for them. */
export const settled = (modules: readonly Pick<LifeModule, 'people'>[]): number => modules.reduce((n, m) => n + (m.people ?? 0), 0);
/** The oxygen held back for `crew`'s fuel home, kg (the Moon's landers bring their own: 0). */
export const homeOxygen = (crew: number, world: BaseWorld): number => (world.returnFuel?.oxygen ?? 0) * crew;
/** A base's oxygen in two: what its crew can breathe, and what is held back for their flight home. */
export function oxygenParts(oxygen: number, crew: number, world: BaseWorld): { air: number; home: number } {
  const home = Math.min(oxygen, homeOxygen(crew, world));
  return { air: oxygen - home, home };
}

/** How long the base's supplies last at the rate they go now, up to `horizonMs` (default a lunar day). On purpose no
 *  more than that: it knows nothing of the night to come, nor of the power. Getting through the night is the mayor's
 *  to work out (Dec 16). */
export function forecastLife(base: LifeBase, stocks: LifeStocks, from: number, horizonMs = 30 * 86_400_000, detail = false): LifeForecast {
  const t0 = gridFloor(from);
  const now = lifeFlows(base, stocks, sunAt(base, t0), stormOn(base, t0), detail);
  const rates = lifeRates(base, stocks, t0);
  const world = worldOf(base);
  // (the water a fuel cell plant splits doesn't count: it stops by itself, well above the crew's reserve; nor does a
  // fuel plant's)
  rates.water += now.splitKw / SPLIT_KWH_PER_KG;
  if (now.plant) rates.water += (world.plant.water * now.plant.n * now.plant.share) / 24;
  // (the oxygen for the crew's fuel home isn't theirs to breathe: Mars)
  const reserve = homeOxygen(Math.max(0, base.crew - settled(base.modules)), world);
  /** when `k` is down to `floor` */
  const until = (k: LifeStock, floor = 0): number | null => {
    const rate = stockOf(rates, k);
    if (rate > -1e-6) return null;
    const ms = (Math.max(0, stockOf(stocks, k) - floor) / -rate) * 3_600_000;
    return ms <= horizonMs ? t0 + ms : null;
  };
  let runsOut: LifeForecast['runsOut'] = null;
  for (const resource of ['oxygen', 'water', 'food'] as const) {
    const at = until(resource, resource === 'oxygen' ? reserve : 0);
    if (at !== null && (!runsOut || at < runsOut.at)) runsOut = { resource, at };
  }
  const bays = now.running.some((i) => base.modules[i].id === 'hydroponics');
  return {
    runsOut,
    sunChange: nextSunChange(base.lat, base.lon, t0, worldOf(base)),
    now,
    toDry: bays && !now.dry.length ? until('water', fedByBase(base) * CREW_WATER_KG_DAY * WATER_RESERVE_DAYS) : null,
  };
}

/** When dust on the solar arrays gets the base in trouble (a supply or the power runs out, or crew have to move into the
 *  landers), run forward step by step up to `horizonMs`, where with clean arrays that wouldn't come by then, nor for a
 *  day after, nor in the rest of that night; null: none, or not for the dust. Only for the news to a mayor who may be
 *  away for weeks. No longer told to anyone (Dec 22, the user: players figure it out); kept for tests and tools. */
export function dustTrouble(base: LifeBase, stocks: LifeStocks, from: number, horizonMs = 30 * 86_400_000): number | null {
  if (!base.modules.some((m) => m.id === 'solar')) return null;
  const t0 = gridFloor(from);
  // (crew already living in a lander: no trouble still to come)
  const housed = lifeFlows(base, stocks, sunAt(base, t0), stormOn(base, t0)).inLander === 0;
  const trouble = (q: LifeResult) => (housed ? q.lander : null) ?? (q.ranOut ? q.at : null);
  const at = trouble(advanceLife(base, stocks, t0, t0 + horizonMs));
  if (at === null) return null;
  // (clean arrays have to get it a day further, or through that night: else the night's too long for it anyway)
  const sun = nextSunChange(base.lat, base.lon, at, worldOf(base));
  const through = Math.max(at + 86_400_000, sun.sunUp ? sun.at : 0);
  return trouble(advanceLife(base, stocks, t0, through, true)) === null ? at : null;
}
