// A dome's life support (domelife.ts): air, its own stores, moving in and out, and living on what Mars makes.
import { describe, expect, it } from 'vitest';
import {
  AIR_LEAVE,
  AIR_PLANT,
  DAYS_LEAVE,
  DOME_LEAK_DAY,
  SOL_H,
  SUSTAINED_SOLS,
  addKept,
  airMade,
  bedsOpen,
  cleanDomeLife,
  daysLeft,
  domeFlows,
  domeHolds,
  domeStep,
  isSustained,
  kept,
  mustLeave,
  newDomeLife,
  takeKept,
  type DomeLife,
  type DomeRoom,
} from '../src/index.ts';

const D = 'dome7' as const,
  FULL = domeHolds(D, 'air'),
  STEP = 1 / 6;
const quarters: DomeRoom[] = [
  { id: 'quarters', x: 2, y: 1 },
  { id: 'quarters', x: 4, y: 2 },
  { id: 'quarters', x: 3, y: 4 },
  { id: 'quarters', x: 1, y: 3 },
];
const farm: DomeRoom[] = [
  { id: 'greenhouse', x: 4, y: 2 },
  { id: 'greenhouse', x: 1, y: 3 },
  { id: 'quarters', x: 3, y: 4 },
];
const full = (earth = 0): DomeLife => ({
  stock: { air: kept(FULL), water: kept(domeHolds(D, 'water'), earth), food: kept(domeHolds(D, 'food'), earth) },
  open: true,
  alone: 0,
});
/** `hours` with no train */
const live = (life: DomeLife, rooms: DomeRoom[], people: number, workers: number, hours: number, each?: (l: DomeLife) => DomeLife) => {
  let l = life;
  const short = new Set<string>();
  for (let t = 0; t < hours - 1e-9; t += STEP) {
    const r = domeStep(D, l, rooms, people, workers, STEP);
    r.short.forEach((s) => short.add(s));
    l = each ? each(r.life) : r.life;
  }
  return { life: l, short: [...short] };
};

describe('goods from the Earth and from Mars', () => {
  it('uses what Mars made first', () => {
    expect(takeKept(kept(10, 4), 5)).toEqual({ left: { kg: 5, earth: 4 }, got: { kg: 5, earth: 0 } });
    expect(takeKept(kept(10, 4), 8)).toEqual({ left: { kg: 2, earth: 2 }, got: { kg: 8, earth: 2 } });
    expect(takeKept(kept(10, 4), 99).got).toEqual({ kg: 10, earth: 4 });
    expect(addKept(kept(1, 1), kept(2))).toEqual({ kg: 3, earth: 1 });
  });
});

describe('the air plant', () => {
  it('makes air of the base’s oxygen, as far as power, oxygen and room go', () => {
    const { air, oxygen } = airMade(kept(8_000), 1, 9_999, 24);
    expect(air.kg).toBeCloseTo(AIR_PLANT.airDay, 9);
    expect(8_000 - oxygen.kg).toBeCloseTo(AIR_PLANT.airDay * AIR_PLANT.oxygen, 9);
    expect(airMade(kept(8_000), 0.5, 9_999, 24).air.kg).toBeCloseTo(AIR_PLANT.airDay / 2, 9);
    expect(airMade(kept(8_000), 1, 100, 24).air.kg).toBeCloseTo(100, 9);
    expect(airMade(kept(10), 1, 9_999, 24).air.kg).toBeCloseTo(10 / AIR_PLANT.oxygen, 9);
    expect(airMade(kept(0), 1, 9_999, 24).air.kg).toBe(0);
  });
  it('makes the Earth’s air of the Earth’s oxygen', () => {
    const { air } = airMade(kept(100, 100), 1, 100, 24);
    expect(air.earth).toBeCloseTo(100, 9);
  });
});

describe('a dome’s air', () => {
  it('opens it once full, and it stays open while it leaks a little', () => {
    const filling = { ...newDomeLife(), stock: { ...newDomeLife().stock, air: kept(FULL * 0.98) } };
    expect(domeStep(D, filling, [], 0, 0, STEP).life.open).toBe(false);
    const open = domeStep(D, { ...filling, stock: { ...filling.stock, air: kept(FULL + 50) } }, [], 0, 0, STEP).life;
    expect(open.open).toBe(true);
    expect(open.stock.air.kg).toBe(FULL);
    expect(live(open, [], 0, 0, 24).life.open).toBe(true);
  });
  it('leaks with nobody there, and is breathed', () => {
    // (a little less as there is less of it)
    expect(live(full(), [], 0, 0, 24).life.stock.air.kg).toBeCloseTo(FULL * Math.exp(-DOME_LEAK_DAY), 0);
    expect(domeFlows(D, quarters, 96, 0).air.used).toBeCloseTo(FULL * DOME_LEAK_DAY + 96 * 0.84, 9);
    expect(domeFlows(D, farm, 24, 4).air.made).toBe(28);
  });
  it('sends everyone away when thin, and takes them back only once full again', () => {
    const thin = { ...full(), stock: { ...full().stock, air: kept(FULL * AIR_LEAVE + 1) } };
    const { life } = live(thin, quarters, 24, 0, 2);
    expect(life.open).toBe(false);
    expect(mustLeave(D, life, quarters, 24, 0)).toBe(24);
    const better = domeStep(D, { ...life, stock: { ...life.stock, air: kept(FULL * 0.95) } }, quarters, 0, 0, STEP).life;
    expect(better.open).toBe(false);
    expect(bedsOpen(D, better, quarters, 0, 0)).toBe(0);
  });
});

describe('moving in and out', () => {
  it('takes as many as its stores keep', () => {
    expect(bedsOpen(D, newDomeLife(), quarters, 0, 0)).toBe(0);
    expect(bedsOpen(D, full(), quarters, 0, 0)).toBe(96);
    expect(bedsOpen(D, full(), quarters, 90, 0)).toBe(6);
    const dry = { ...full(), stock: { ...full().stock, water: kept(400) } };
    expect(bedsOpen(D, dry, quarters, 0, 0)).toBe(20);
    expect(bedsOpen(D, { ...full(), stock: { ...full().stock, air: kept(FULL * 0.85) } }, quarters, 0, 0)).toBe(0);
  });
  it('sends as many away as leaves the rest a day', () => {
    const dry = { ...full(), stock: { ...full().stock, water: kept(400) } };
    expect(mustLeave(D, dry, quarters, 40, 0)).toBe(0);
    expect(mustLeave(D, dry, quarters, 96, 0)).toBe(56);
    expect(daysLeft(D, dry, quarters, 40, 0).water).toBeCloseTo(DAYS_LEAVE, 9);
  });
  it('lasts for ever on food it grows itself', () => {
    expect(daysLeft(D, full(), farm, 24, 4)).toMatchObject({ food: Infinity });
    expect(daysLeft(D, full(), farm, 24, 1).food).toBeLessThan(Infinity);
  });
});

describe('a life step', () => {
  it('runs dry, and says of what', () => {
    const { life, short } = live(full(), quarters, 96, 0, 4 * 24);
    expect(short).toEqual(['water']);
    expect(life.stock.water).toEqual({ kg: 0, earth: 0 });
  });
  it('gives people the water before the greenhouse, which then grows nothing', () => {
    const dry = { ...full(), stock: { ...full().stock, water: kept(24 * 10 * (STEP / 24)), food: kept(100) } };
    const r = domeStep(D, dry, farm, 24, 4, STEP);
    expect(r.short).toEqual([]);
    expect(r.life.stock.food.kg).toBeCloseTo(100 - (24 * 1.8 * STEP) / 24, 6);
  });
  it('never holds more food than it has room for', () => {
    expect(live(full(), farm, 1, 4, 48).life.stock.food.kg).toBeLessThanOrEqual(domeHolds(D, 'food') + 1e-6);
  });
});

describe('a sustained dome', () => {
  const fill =
    (earth: number) =>
    (l: DomeLife): DomeLife => ({
      ...l,
      stock: { ...l.stock, air: kept(FULL), water: kept(3_000, earth), food: kept(1_000, earth) },
    });
  it('has lived its sols on what Mars makes, whatever the Earth’s it keeps', () => {
    const sols = SUSTAINED_SOLS * SOL_H;
    expect(isSustained(live(full(), quarters, 24, 0, sols - 1, fill(500)).life)).toBe(false);
    expect(isSustained(live(full(), quarters, 24, 0, sols, fill(500)).life)).toBe(true);
  });
  it('starts over once it uses the Earth’s, runs short, or is empty', () => {
    const l = { ...full(), alone: 50 };
    expect(domeStep(D, { ...l, stock: { ...l.stock, food: kept(500, 500) } }, quarters, 24, 0, STEP).life.alone).toBe(0);
    expect(domeStep(D, { ...l, stock: { ...l.stock, water: kept(0) } }, quarters, 24, 0, STEP).life.alone).toBe(0);
    expect(domeStep(D, l, quarters, 0, 0, STEP).life.alone).toBe(0);
    expect(domeStep(D, l, quarters, 24, 0, STEP).life.alone).toBeCloseTo(50 + STEP, 9);
  });
  it('counts food grown on the Earth’s water as the Earth’s', () => {
    const l = { ...full(), stock: { ...full().stock, water: kept(3_000, 3_000), food: kept(500) } };
    expect(domeStep(D, l, farm, 0, 4, 1).life.stock.food.earth).toBeGreaterThan(3);
  });
});

it('reads any save', () => {
  expect(cleanDomeLife(D, undefined)).toEqual(newDomeLife());
  expect(cleanDomeLife(D, { stock: { air: { kg: 1e9, earth: -4 }, food: { kg: 'x' } }, open: 1, alone: 1e9 })).toEqual({
    stock: { air: kept(FULL), water: kept(), food: kept() },
    open: false,
    alone: SUSTAINED_SOLS * SOL_H,
  });
  const l = live(full(200), farm, 24, 4, 5).life;
  expect(cleanDomeLife(D, JSON.parse(JSON.stringify(l)))).toEqual(l);
});
