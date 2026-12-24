// Where no good is ever lost (Mars, baseworld.ts landerHolds): what is in the supply crates, what can't be taken up or
// switched for want of room elsewhere, and the oxygen in two parts.
import { describe, expect, it } from 'vitest';
import {
  CRATES_EACH,
  CRATE_HOLDS,
  MARS_BASE,
  MOON_BASE,
  canisterKind,
  canisterOfKind,
  emptyLoses,
  forecastLife,
  inCrates,
  lifeCaps,
  newModuleOn,
  noRoomWithout,
  noStocks,
  oxygenParts,
  type LifeStocks,
  type Stores,
} from '../src/index.ts';

type Mod = Stores['modules'][number];
const stocks = (s: Partial<LifeStocks>): LifeStocks => ({ ...noStocks(MARS_BASE), ...s });
const base = (modules: Mod[], s: Partial<LifeStocks>, more: Partial<Stores> = {}): Stores => ({ modules, stocks: stocks(s), world: MARS_BASE, ...more });

describe('supply crates', () => {
  const hab: Mod = { id: 'habitat' },
    tank: Mod = { id: 'tank', holds: 'water' },
    water: Mod = { id: 'canister', contents: 'water' },
    glass: Mod = { id: 'canister', contents: 'glass' };
  const cap = lifeCaps([hab, tank], false, MARS_BASE).water;

  it('hold what is over the stores, but not what is still on a lander', () => {
    expect(inCrates(base([hab, tank], { water: cap + 9 }))).toEqual({});
    expect(inCrates(base([hab, tank, water], { water: cap + 900 }, { aboard: { water: 500 } }))).toEqual({ water: 400 });
    expect(inCrates(base([hab, tank, water, glass], { water: cap }, { goods: { glass: 7 } }))).toEqual({ glass: 7 });
  });

  it('a module goes only when the other stores have room for what it holds', () => {
    const at = (m: Mod, s: Partial<LifeStocks>, more: Partial<Stores> = {}) => noRoomWithout(base([hab, tank, water, glass], s, more), m);
    expect(at(tank, { water: cap })).toEqual(['water']);
    expect(at(hab, { water: cap, food: 5, oxygen: 5 })).toEqual(['water', 'oxygen', 'food']);
    expect(at(tank, { water: 10 })).toEqual([]);
    expect(at(tank, { water: 500 }, { aboard: { water: 500 } }), 'all of it on a lander').toEqual([]);
    expect(at(water, { water: cap })).toEqual([]);
    expect(at(water, { water: cap + 1 })).toEqual(['water']);
    expect(at(glass, {}, { goods: { glass: 1 } })).toEqual(['glass']);
    expect(at(tank, {}, { goods: { glass: 1 } })).toEqual([]);
  });

  it('emptying a tank throws away what the others can’t take, and leaves what is in crates and on landers', () => {
    const size = MARS_BASE.tankKg.water!;
    const lost = (kg: number, aboard = 0) => emptyLoses(base([hab, tank, water], { water: kg }, { aboard: { water: aboard } }), tank);
    expect(lost(cap)).toBe(size);
    expect(lost(cap - size)).toBe(0);
    expect(lost(cap - size + 7)).toBe(7);
    expect(lost(cap + 900), 'crates').toBe(size);
    expect(lost(cap + 900, 900), 'a lander').toBe(size);
    expect(emptyLoses(base([hab, { id: 'tank' }], { water: 900 }), { id: 'tank' })).toBe(0);
  });

  it('come in a kind and a size for each good, few enough to stay bounded', () => {
    for (const k of CRATE_HOLDS) {
      expect(canisterOfKind(canisterKind(k))).toBe(k);
      expect(MARS_BASE.crateKg[k]).toBeGreaterThan(0);
    }
    expect(CRATES_EACH * CRATE_HOLDS.length).toBeLessThan(60);
  });
});

describe('oxygen in two parts', () => {
  it('the crew’s air is what is over their fuel home; the Moon’s is all air', () => {
    const o2 = MARS_BASE.returnFuel!.oxygen;
    expect(oxygenParts(9000, 4, MARS_BASE)).toEqual({ air: 9000 - 4 * o2, home: 4 * o2 });
    expect(oxygenParts(147, 1, MARS_BASE)).toEqual({ air: 0, home: 147 });
    expect(oxygenParts(500, 0, MARS_BASE)).toEqual({ air: 500, home: 0 });
    expect(oxygenParts(500, 4, MOON_BASE)).toEqual({ air: 500, home: 0 });
  });

  it('the warning goes by the air', () => {
    const modules = [newModuleOn('habitat', MARS_BASE)];
    const t = Date.UTC(2027, 0, 10, 12);
    const runs = (oxygen: number) => forecastLife({ lat: 0, lon: 0, crew: 4, modules, world: MARS_BASE }, stocks({ oxygen, water: 9e5, food: 9e5 }), t).runsOut;
    const need = 4 * MARS_BASE.returnFuel!.oxygen;
    expect(runs(need)).toEqual({ resource: 'oxygen', at: t });
    const at = runs(need + 4 * 0.84 * 5)!.at;
    expect((at - t) / 86_400_000).toBeCloseTo(5, 1);
  });
});
