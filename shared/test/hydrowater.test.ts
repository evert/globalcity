// Hydroponics bays use water (lunarlife.ts HYDRO_WATER_KG_DAY): down to the crew's reserve and no further, what a fuel
// cell plant leaves them, and the forecast of when they stop.
import { describe, it, expect } from 'vitest';
import {
  advanceLife,
  copy,
  CREW_FOOD_KG_DAY,
  CREW_WATER_KG_DAY,
  forecastLife,
  HYDRO_FEEDS,
  HYDRO_WATER_KG_DAY,
  ICE_KG_DAY,
  LIFE_STEP_MS,
  lifeCaps,
  lifeFlows,
  lifeRates,
  newLifeModule,
  nextSunChange,
  NO_STOCKS,
  splitKeeps,
  WATER_RESERVE_DAYS,
  type LifeBase,
  type LifeModule,
  type LifeStocks,
  type ModuleId,
} from '../src/index.ts';

const DAY = 86_400_000;
const SUNRISE = (() => {
  let c = nextSunChange(0, 0, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(0, 0, c.at);
  return c.at;
})();
const SUNSET = nextSunChange(0, 0, SUNRISE).at;
/** The lab, the mines and the garage: off at night here, as their mayor would set them (they'd run on by default). */
const DAY_ONLY: readonly ModuleId[] = ['lab', 'icemine', 'he3mine', 'garage'];
const m = (id: ModuleId, workers = 0, o: Partial<LifeModule> = {}): LifeModule => ({
  ...newLifeModule(id),
  ...(DAY_ONLY.includes(id) ? { night: false } : {}),
  workers,
  ...o,
});
const suns = (k: number) => Array.from({ length: k }, () => m('solar'));
const base = (crew: number, ...modules: LifeModule[]): LifeBase => ({ lat: 0, lon: 0, crew, modules });
const has = (o: Partial<LifeStocks>): LifeStocks => ({ ...NO_STOCKS, oxygen: 500, food: 300, ...o });
const reserve = (crew: number) => crew * CREW_WATER_KG_DAY * WATER_RESERVE_DAYS;
const STEP_DAYS = LIFE_STEP_MS / DAY;

describe('a hydroponics bay’s water', () => {
  it('is so much a day for each worker, and the food as before', () => {
    expect(copy.moonBuildings.modules.hydroponics.blurb).toBe(
      `Grows food. Each worker feeds ${HYDRO_FEEDS} crew and uses ${HYDRO_WATER_KG_DAY} kg of water a day`,
    );
    for (const w of [1, 2, 3]) {
      const r = advanceLife(base(6, m('habitat'), m('hydroponics', w), ...suns(3)), has({ water: 200 }), SUNRISE, SUNRISE + DAY);
      expect(200 - r.stocks.water).toBeCloseTo(w * HYDRO_WATER_KG_DAY + 6 * CREW_WATER_KG_DAY, 6);
      expect(r.stocks.food).toBeCloseTo(300 + (w * HYDRO_FEEDS - 6) * CREW_FOOD_KG_DAY, 6);
    }
  });

  it('is none when it’s off, without workers, unpowered, shut down or dark at night', () => {
    const none = (b: LifeBase, from = SUNRISE) => {
      const r = advanceLife({ ...b, seats: 20 }, has({ water: 200, hydrogen: 50 }), from, from + DAY);
      expect(200 - r.stocks.water).toBeCloseTo(6 * CREW_WATER_KG_DAY, 6);
      expect(r.dry).toBeNull();
    };
    none(base(6, m('habitat'), m('hydroponics', 3, { on: false }), ...suns(3)));
    none(base(6, m('habitat'), m('hydroponics', 0), ...suns(3)));
    none(base(6, m('habitat', 0, { grid: 1 }), m('solar', 0, { grid: 1 }), m('hydroponics', 3, { grid: 2 })));
    none(base(6, m('habitat'), m('hydroponics', 3), m('solar')), SUNRISE); // 23 kW of 10
    none(base(6, m('habitat'), m('hydroponics', 3, { night: false }), ...suns(3)), SUNSET + DAY);
  });

  it('stops at the crew’s reserve: it draws no power, its workers wait, the crew drinks on', () => {
    const b = base(6, m('habitat'), m('hydroponics', 3), ...suns(3));
    const s = has({ water: reserve(6) + 9 }); // half a day of 18 kg
    const r = advanceLife(b, s, SUNRISE, SUNRISE + 2 * DAY);
    expect(r.ranOut).toBeNull();
    expect((r.dry! - SUNRISE) / DAY).toBeCloseTo(0.5, 1);
    // (never under the reserve for a bay: from there down only the crew drinks)
    expect(r.stocks.water).toBeGreaterThan(reserve(6) - 1.5 * 6 * CREW_WATER_KG_DAY - 0.2);
    const f = lifeFlows(b, r.stocks, true);
    expect(f).toMatchObject({ dry: [1], shed: [], unstaffed: [], loadKw: 5 });
    expect(f.workers[1]).toBe(3);
    expect(lifeRates(b, r.stocks, SUNRISE + 2 * DAY).water).toBeCloseTo((-6 * CREW_WATER_KG_DAY) / 24, 9);
    // once it has stopped it stays so: no turning on and off
    let t = r.dry!,
      q = advanceLife(b, s, SUNRISE, t).stocks;
    for (; t < SUNRISE + 2 * DAY; t += LIFE_STEP_MS) {
      expect(lifeFlows(b, q, true).dry).toEqual([1]);
      q = advanceLife(b, q, t, t + LIFE_STEP_MS).stocks;
    }
  });

  it('starts again by itself when there’s water', () => {
    const b = base(6, m('habitat'), m('hydroponics', 3), ...suns(3));
    expect(lifeFlows(b, has({ water: reserve(6) }), true).running).not.toContain(1);
    expect(lifeFlows(b, has({ water: reserve(6) + 100 }), true)).toMatchObject({ dry: [], bays: { share: 1, short: false } });
    // an ice miner put to work keeps it going, from the next step on
    const mine = base(6, m('habitat'), m('hydroponics', 3), m('icemine', 1), ...suns(4));
    const r = advanceLife(mine, has({ water: 0.5 }), SUNRISE, SUNRISE + DAY);
    expect(r.dry, 'dry at first').toBe(SUNRISE);
    // (it stood still the hours the ice took to fill the crew's reserve)
    expect(r.stocks.water).toBeGreaterThan(ICE_KG_DAY - 15 - 3 + 0.5);
    expect(r.stocks.water).toBeLessThan(ICE_KG_DAY - 15 - 3 + 0.5 + 2);
    expect(lifeFlows(mine, r.stocks, true).dry).toEqual([]);
  });

  it('several share the last of it alike, in any order, and run on steadily on a trickle', () => {
    const bays = (...w: number[]) => base(12, m('habitat'), m('habitat'), ...w.map((k) => m('hydroponics', k)), ...suns(6));
    const left = has({ water: reserve(12) + 12 * CREW_WATER_KG_DAY * STEP_DAYS + 0.1 });
    const a = advanceLife(bays(3, 1), left, SUNRISE, SUNRISE + LIFE_STEP_MS);
    expect(lifeFlows(bays(3, 1), left, true).bays).toEqual({ share: expect.closeTo(0.1 / (20 * STEP_DAYS), 6), short: true });
    expect(a.stocks).toEqual(advanceLife(bays(1, 3), left, SUNRISE, SUNRISE + LIFE_STEP_MS).stocks);
    expect(a.stocks.water).toBeCloseTo(reserve(12), 9);
    expect(a.stocks.food - left.food).toBeCloseTo((0.1 / HYDRO_WATER_KG_DAY) * HYDRO_FEEDS * CREW_FOOD_KG_DAY - 12 * CREW_FOOD_KG_DAY * STEP_DAYS, 9);
    expect(lifeFlows(bays(3, 1), a.stocks, true).dry, 'then all of them stop').toEqual([2, 3]);
    // ten full bays on one miner's ice: more than it digs, so they slow down, and none stops
    const many = base(
      40,
      ...Array.from({ length: 4 }, () => m('habitat')),
      m('icemine', 1),
      ...Array.from({ length: 10 }, () => m('hydroponics', 3)),
      ...suns(21),
    );
    let s = has({ water: reserve(40), food: 100, oxygen: 1000 }),
      t = SUNRISE;
    s = advanceLife(many, s, t, (t += DAY)).stocks;
    for (let k = 0; k < 50; k++) {
      const f = lifeFlows(many, s, true);
      expect(f.dry).toEqual([]);
      expect(f.bays.share).toBeCloseTo((ICE_KG_DAY - 40 * CREW_WATER_KG_DAY) / 150, 6);
      s = advanceLife(many, s, t, (t += LIFE_STEP_MS)).stocks;
    }
  });

  it('is only for the food its stores have room for', () => {
    const b = base(6, m('habitat'), m('hydroponics', 3), ...suns(3));
    const r = advanceLife(b, has({ water: 400, food: lifeCaps(b.modules).food }), SUNRISE, SUNRISE + DAY);
    // it grows what the crew eats: a worker's water for each 4
    expect(400 - r.stocks.water - 6 * CREW_WATER_KG_DAY).toBeCloseTo((6 / HYDRO_FEEDS) * HYDRO_WATER_KG_DAY, 0);
  });
});

describe('with a fuel cell plant', () => {
  it('splitting leaves the bays at work two days of water, as it does the crew', () => {
    const b = base(6, m('habitat'), m('fuelcell', 1), m('hydroponics', 3), ...suns(6));
    expect(splitKeeps(6, 3)).toBe(6 + 30);
    expect(lifeFlows(b, has({ water: 36 }), true).splitKw).toBe(0);
    expect(lifeFlows(b, has({ water: 200 }), true).splitKw).toBe(30);
    // it takes the rest within a couple of days, then the bay goes on for two
    const r = advanceLife(b, has({ water: 200 }), SUNRISE, SUNRISE + 4 * DAY);
    const split = advanceLife(
      { ...b, modules: b.modules.map((q) => (q.id === 'hydroponics' ? { ...q, on: false } : q)) },
      has({ water: 200 }),
      SUNRISE,
      SUNRISE + DAY,
    );
    expect(split.stocks.hydrogen).toBeGreaterThan(10);
    expect((r.dry! - SUNRISE) / DAY).toBeGreaterThan(2);
    expect((r.dry! - SUNRISE) / DAY).toBeLessThan(4);
    expect(r.ranOut, 'the crew still has its reserve').toBeNull();
  });

  it('two at the ice mine keep both going: the bay never waits', () => {
    // (and a seventh, with no job, to keep the dust off the solar arrays)
    const b = base(7, m('habitat'), m('fuelcell', 1), m('hydroponics', 3, { night: false }), m('icemine', 2), ...suns(6));
    const r = advanceLife(b, has({ water: 200 }), SUNRISE, SUNRISE + 90 * DAY);
    expect(r).toMatchObject({ ranOut: null, dry: null });
  });

  it('at night the water the fuel cells give back starts a dry bay again', () => {
    const b = base(6, m('habitat'), m('fuelcell', 1), m('hydroponics', 1), ...suns(2));
    const s = has({ water: reserve(6), hydrogen: 100, oxygen: 1000 });
    expect(lifeFlows(b, s, false).dry).toEqual([2]);
    const r = advanceLife(b, s, SUNSET + DAY, SUNSET + DAY + 3 * LIFE_STEP_MS);
    expect(lifeFlows(b, r.stocks, false)).toMatchObject({ dry: [], bays: { share: 1, short: false } });
  });
});

describe('the forecast', () => {
  it('says when the bays stop and the water runs out, at the rate it goes now', () => {
    // (the tanks full: nothing to split into)
    const b = base(6, m('habitat'), m('fuelcell', 1), m('hydroponics', 3), ...suns(5));
    const caps = lifeCaps(b.modules);
    const s = has({ water: 250, hydrogen: caps.hydrogen, oxygen: caps.oxygen + 500 });
    const fc = forecastLife(b, s, SUNRISE);
    const day = -lifeRates(b, s, SUNRISE).water * 24;
    expect(day).toBeGreaterThan(15);
    expect(fc.runsOut?.resource).toBe('water');
    expect((fc.runsOut!.at - SUNRISE) / DAY).toBeCloseTo(250 / day, 6);
    expect(fc.toDry!).toBeLessThan(fc.runsOut!.at);
    let dry = SUNRISE;
    for (let q = s; !lifeFlows(b, q, true).dry.length; dry += LIFE_STEP_MS) q = advanceLife(b, q, dry, dry + LIFE_STEP_MS).stocks;
    expect(Math.abs(dry - fc.toDry!)).toBeLessThan(DAY / 4);
    // once dry it's now, not ahead
    const then = forecastLife(b, advanceLife(b, s, SUNRISE, dry).stocks, dry);
    expect(then.now.dry).toEqual([2]);
    expect(then.toDry).toBeNull();
  });
});
