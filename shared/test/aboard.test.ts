// Goods still aboard the landers (lunarlife.ts LifeBase.aboard, Mars): what a step makes goes into the stores first,
// the landers fill what room is left, and what is used comes out of the stores.
import { describe, expect, it } from 'vitest';
import {
  CREW_WATER_KG_DAY,
  LIFE_STEP_MS,
  MARS_BASE,
  advanceLife,
  forecastLife,
  lifeCaps,
  lifeRates,
  newModuleOn,
  noStocks,
  type LifeBase,
  type LifeModule,
  type LifeStocks,
  type ModuleId,
} from '../src/index.ts';

const T0 = Math.floor(Date.UTC(2027, 0, 10, 12) / LIFE_STEP_MS) * LIFE_STEP_MS;
const H = 3_600_000;
/** Noon and midnight alike: the batteries last. */
const on = (id: ModuleId, more: Partial<LifeModule> = {}): LifeModule => ({ ...newModuleOn(id, MARS_BASE), ...more });
const base = (modules: LifeModule[], crew: number, aboard: LifeBase['aboard']): LifeBase => ({ lat: 0, lon: 0, crew, modules, aboard, world: MARS_BASE });
const stocks = (s: Partial<LifeStocks>): LifeStocks => ({ ...noStocks(MARS_BASE), ...s });
const POWER = Array.from({ length: 20 }, () => on('battery'));
const KWH = 20 * MARS_BASE.battery.kwh;

describe('goods aboard the landers', () => {
  it('fill the free tanks beside a working ice mine, then stay; both top them up as water is used, nothing lost', () => {
    const mods = [...POWER, on('habitat'), on('icemine'), on('tank', { holds: 'water' })];
    const cap = lifeCaps(mods, false, MARS_BASE).water;
    // the tanks empty, a lander with more than they hold
    const start = stocks({ water: cap + 2000, oxygen: 100, food: 1000, kwh: KWH });
    const one = advanceLife(base(mods, 0, { water: cap + 2000 }), start, T0, T0 + LIFE_STEP_MS);
    const made = one.stocks.water - start.water;
    expect(made, 'the mine digs').toBeGreaterThan(0);
    expect(one.stocks.water - one.aboard!.water!, 'the tanks full').toBeCloseTo(cap, 6);
    expect(one.aboard!.water, 'the rest still aboard, the mine’s in first').toBeCloseTo(2000 + made, 6);
    // full: the mine makes nothing, the lander keeps its own
    const two = advanceLife({ ...base(mods, 0, one.aboard) }, one.stocks, one.at, one.at + 6 * H);
    expect(two.stocks.water).toBeCloseTo(one.stocks.water, 6);
    expect(two.aboard!.water).toBeCloseTo(one.aboard!.water!, 6);
    // crew drink: the mine keeps up with them, so the lander hardly gives any
    const three = advanceLife(base(mods, 8, two.aboard), two.stocks, two.at, two.at + 6 * H);
    expect(three.stocks.water).toBeGreaterThan(two.stocks.water - (8 * CREW_WATER_KG_DAY) / 100);
    expect(three.stocks.water - three.aboard!.water!).toBeLessThanOrEqual(cap + 1e-6);
    // the mine off: the lander tops the tanks up
    const off = mods.map((m) => (m.id === 'icemine' ? { ...m, on: false } : m));
    const four = advanceLife(base(off, 8, three.aboard), three.stocks, three.at, three.at + 24 * H);
    const drunk = 8 * CREW_WATER_KG_DAY;
    expect(four.stocks.water).toBeCloseTo(three.stocks.water - drunk, 3);
    expect(four.aboard!.water).toBeCloseTo(three.aboard!.water! - drunk, 1);
  });

  it('feed a crew whose stores hold none of it, till they run out', () => {
    // (no habitat: no food store at all)
    const mods = [...POWER];
    const b = { ...base(mods, 4, { food: 72 }), seats: 8 };
    const s = stocks({ food: 72, water: 500, oxygen: 8000, kwh: KWH });
    const day = advanceLife(b, s, T0, T0 + 24 * H);
    expect(day.ranOut).toBeNull();
    expect(day.aboard!.food).toBeCloseTo(72 - 4 * 1.8, 3);
    expect(day.aboard!.food).toBeCloseTo(day.stocks.food, 6);
    expect(lifeRates(b, s, T0).food).toBeCloseTo((-4 * 1.8) / 24, 6);
    expect(forecastLife(b, s, T0).runsOut).toMatchObject({ resource: 'food' });
    const out = advanceLife(b, s, T0, T0 + 11 * 24 * H);
    expect(out.ranOut).toBe('food');
    expect((out.at - T0) / H / 24).toBeCloseTo(10, 1);
    expect(out.aboard?.food).toBeUndefined();
  });

  it('comes out the same in pieces as in one go', () => {
    const mods = [...POWER, on('habitat'), on('icemine'), on('fuelplant'), on('tank', { holds: 'oxygen' }), on('tank', { holds: 'methane' })];
    const aboard = { water: 3000, oxygen: 9000, food: 1500 };
    const s = stocks({ water: 3200, oxygen: 9050, food: 1700, kwh: KWH });
    const all = advanceLife(base(mods, 4, aboard), s, T0, T0 + 30 * H);
    let at = { stocks: s, aboard: aboard as LifeBase['aboard'], t: T0 };
    for (let i = 0; i < 30; i++) {
      const r = advanceLife(base(mods, 4, at.aboard), at.stocks, at.t, at.t + H);
      at = { stocks: r.stocks, aboard: r.aboard, t: r.at };
    }
    for (const k of ['water', 'oxygen', 'food', 'methane'] as const) {
      expect(at.stocks[k], k).toBeCloseTo(all.stocks[k]!, 6);
      expect(at.aboard?.[k] ?? 0, k).toBeCloseTo(all.aboard?.[k] ?? 0, 6);
    }
  });
});
