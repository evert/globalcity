// A dome's life support (docs/mars-colony.md, "Life support"): its air, which fills it, leaks and is breathed; its own
// water and food; how long they last; who may move in and who must go; and how long it has lived on what Mars makes.
// Pure: the server keeps a DomeLife for each dome and moves people. Every number is a default to confirm.
import { DOMES, ROOMS, domeJobs, type DomeId, type DomeRoom } from './dome.ts';
import { CREW_FOOD_KG_DAY, CREW_O2_KG_DAY } from './lunarlife.ts';
import { SOL_H } from './baseworld.ts';

/** What a dome keeps and lives on. */
export type DomeStock = 'air' | 'water' | 'food';
export const DOME_STOCKS: readonly DomeStock[] = ['air', 'water', 'food'];

/** Of its air, what a dome loses a day, people or not. */
export const DOME_LEAK_DAY = 0.02;
/** Water a person in a dome uses a day, kg, drinking and washing, most of it caught again (the crew's 0.5 is drinking). */
export const DOME_WATER_KG_DAY = 10;
/** Under this much of its air nobody new moves in; under this much everyone goes, till it is full again. */
export const AIR_CLOSED = 0.9,
  AIR_LEAVE = 0.8;
/** With fewer days of water or food than this nobody new moves in; with fewer than this people go. */
export const DAYS_CLOSED = 2,
  DAYS_LEAVE = 1;
/** Sols on nothing from the Earth that make a dome sustained. */
export const SUSTAINED_SOLS = 5;

/** The air plant: at full power, kg of air a day; the oxygen in a kg of it, from the base's tanks (the rest is Mars' own
 *  nitrogen and argon); and the air it holds for the train, kg. */
export const AIR_PLANT = { w: 3, h: 3, cost: { steel: 9, glass: 0 }, kw: 30, airDay: 1_200, oxygen: 0.25, holds: 1_000 } as const;

/** A stock, and how much of it came from the Earth. What Mars made is used first, so Earth's is touched only when that
 *  is not enough: a reserve flown in and left alone takes nothing from a base that keeps itself. */
export interface Kept {
  kg: number;
  earth: number;
}
const tidy = (v: number): number => (v < 1e-9 ? 0 : v);
export const kept = (kg = 0, earth = 0): Kept => ({ kg, earth: Math.min(kg, earth) });
/** `kg` taken out of `k`, as far as it goes: what is left, and what was got. */
export function takeKept(k: Kept, kg: number): { left: Kept; got: Kept } {
  const got = Math.max(0, Math.min(k.kg, kg)),
    earth = tidy(got - (k.kg - k.earth));
  return { left: { kg: tidy(k.kg - got), earth: tidy(k.earth - earth) }, got: { kg: got, earth } };
}
export const addKept = (a: Kept, b: Kept): Kept => ({ kg: a.kg + b.kg, earth: a.earth + b.earth });

/** `hours` of an air plant with `power` (0 to 1) of what it draws, `room` kg for its air and the base's spare `oxygen`:
 *  the air it makes, and the oxygen left. Air out of the Earth's oxygen counts as the Earth's. */
export function airMade(oxygen: Kept, power: number, room: number, hours: number): { air: Kept; oxygen: Kept } {
  const most = Math.max(0, Math.min(room, (AIR_PLANT.airDay * power * hours) / 24));
  const { left, got } = takeKept(oxygen, most * AIR_PLANT.oxygen);
  return { air: { kg: got.kg / AIR_PLANT.oxygen, earth: got.earth / AIR_PLANT.oxygen }, oxygen: left };
}

export interface DomeLife {
  stock: Record<DomeStock, Kept>;
  /** it has been full of air since it was last without: people can live there */
  open: boolean;
  /** hours it has kept its people with nothing from the Earth and nothing short, up to SUSTAINED_SOLS */
  alone: number;
}
/** A dome just built: empty. */
export const newDomeLife = (): DomeLife => ({ stock: { air: kept(), water: kept(), food: kept() }, open: false, alone: 0 });
/** What a dome holds of `k`, kg: its air when full, its stores of the others. */
export const domeHolds = (dome: DomeId, k: DomeStock): number => DOMES[dome].holds[k];

/** What a dome makes and uses of a stock a day, kg, as its panel shows it. */
export interface DomeFlow {
  made: number;
  used: number;
}
/** ... with `people` living there and `workers` in its greenhouses; `air`: kg in it (absent: full), which is what leaks. */
export function domeFlows(
  dome: DomeId,
  rooms: readonly DomeRoom[],
  people: number,
  workers: number,
  air = domeHolds(dome, 'air'),
): Record<DomeStock, DomeFlow> {
  const jobs = domeJobs(rooms),
    at = jobs ? Math.min(1, workers / jobs) : 0;
  const farm = (k: DomeStock): number => at * rooms.reduce((n, r) => n + ROOMS[r.id][k], 0);
  return {
    air: { made: farm('air'), used: air * DOME_LEAK_DAY + people * CREW_O2_KG_DAY },
    water: { made: 0, used: people * DOME_WATER_KG_DAY + farm('water') },
    food: { made: farm('food'), used: people * CREW_FOOD_KG_DAY },
  };
}

/** How many days a dome's own stock lasts with no train (Infinity: it makes as much as it uses); air: till it is too
 *  thin to stay. */
export function daysLeft(dome: DomeId, life: DomeLife, rooms: readonly DomeRoom[], people: number, workers: number): Record<DomeStock, number> {
  const flows = domeFlows(dome, rooms, people, workers, life.stock.air.kg);
  const days = (k: DomeStock): number => {
    const net = flows[k].used - flows[k].made,
      has = life.stock[k].kg - (k === 'air' ? AIR_LEAVE * domeHolds(dome, k) : 0);
    return net <= 1e-9 ? Infinity : Math.max(0, has) / net;
  };
  return { air: days('air'), water: days('water'), food: days('food') };
}

/** Beds people may move into now: none while it fills, or is short of something. */
export function bedsOpen(dome: DomeId, life: DomeLife, rooms: readonly DomeRoom[], people: number, workers: number): number {
  const beds = rooms.reduce((n, r) => n + ROOMS[r.id].beds, 0);
  if (!life.open || life.stock.air.kg < AIR_CLOSED * domeHolds(dome, 'air')) return 0;
  // (as many as it would still keep that long: 0 to all of them)
  let n = Math.max(0, beds - people);
  const lasts = (more: number): boolean => {
    const d = daysLeft(dome, life, rooms, people + more, workers);
    return d.water >= DAYS_CLOSED && d.food >= DAYS_CLOSED;
  };
  while (n > 0 && !lasts(n)) n--;
  return n;
}
/** People who must go to a bed elsewhere: all without air, else as many as leave the rest DAYS_LEAVE of water and food.
 *  With no bed for them they stay, under the base's own rules. */
export function mustLeave(dome: DomeId, life: DomeLife, rooms: readonly DomeRoom[], people: number, workers: number): number {
  if (!life.open) return people;
  let stay = people;
  while (stay > 0) {
    const d = daysLeft(dome, life, rooms, stay, workers);
    if (d.water >= DAYS_LEAVE && d.food >= DAYS_LEAVE) break;
    stay--;
  }
  return people - stay;
}

/** The dome `hours` later (a life step), with no train; and what its people went short of. The people drink before the
 *  greenhouses do, and a greenhouse grows no more than there is room for. */
export function domeStep(
  dome: DomeId,
  life: DomeLife,
  rooms: readonly DomeRoom[],
  people: number,
  workers: number,
  hours: number,
): { life: DomeLife; short: DomeStock[] } {
  const day = hours / 24,
    short: DomeStock[] = [];
  let earth = 0;
  const { air, water, food } = life.stock;
  const use = (k: DomeStock, from: Kept, kg: number): Kept => {
    const { left, got } = takeKept(from, kg);
    if (got.kg < kg - 1e-6) short.push(k);
    earth += got.earth;
    return left;
  };
  const flows = domeFlows(dome, rooms, people, workers, air.kg),
    drink = people * DOME_WATER_KG_DAY * day,
    thirst = flows.water.used * day - drink;
  let w = use('water', water, drink);
  const roomFor = domeHolds(dome, 'food') - food.kg + flows.food.used * day;
  const grows = flows.food.made > 0 ? Math.min(1, thirst > 0 ? w.kg / thirst : 1, Math.max(0, roomFor) / (flows.food.made * day)) : 0;
  const drunk = takeKept(w, thirst * grows);
  w = drunk.left;
  earth += drunk.got.earth;
  // (out of the Earth's water: the Earth's food)
  const share = drunk.got.kg > 0 ? drunk.got.earth / drunk.got.kg : 0,
    grown = flows.food.made * day * grows;
  const f = use('food', addKept(food, kept(grown, grown * share)), flows.food.used * day);
  const a = use('air', addKept(air, kept(flows.air.made * day * grows)), flows.air.used * day);
  const full = domeHolds(dome, 'air');
  const airNow = a.kg > full ? takeKept(a, a.kg - full).left : a;
  const open = life.open ? airNow.kg >= AIR_LEAVE * full : airNow.kg >= full * 0.999;
  const alone = people > 0 && open && !short.length && earth < 1e-6 ? Math.min(SUSTAINED_SOLS * SOL_H, life.alone + hours) : 0;
  return { life: { stock: { air: airNow, water: w, food: f }, open, alone }, short };
}
/** Has it lived SUSTAINED_SOLS on what Mars makes? */
export const isSustained = (life: Pick<DomeLife, 'alone'>): boolean => life.alone >= SUSTAINED_SOLS * SOL_H - 1e-6;

/** A saved dome's life, whatever is in the save. */
export function cleanDomeLife(dome: DomeId, v: unknown): DomeLife {
  const o = (v ?? {}) as Partial<DomeLife>,
    n = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, x) : 0);
  const of = (k: DomeStock): Kept => kept(Math.min(domeHolds(dome, k), n(o.stock?.[k]?.kg)), n(o.stock?.[k]?.earth));
  return { stock: { air: of('air'), water: of('water'), food: of('food') }, open: o.open === true, alone: Math.min(SUSTAINED_SOLS * SOL_H, n(o.alone)) };
}
