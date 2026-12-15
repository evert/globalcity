// Life on a Moon base (lunarlife.ts): the stocks, the night, the fuel cells.
import { describe, it, expect } from 'vitest';
import {
  advanceLife,
  crewKit,
  forecastLife,
  lifeCaps,
  lifeFlows,
  supplyKg,
  CHARGE_KWH_PER_TONNE,
  lunarSurface,
  nextSunChange,
  newLifeModule,
  LIFE_STEP_MS,
  LAB_RESEARCHERS_MAX,
  NO_STOCKS,
  HE3_KG_DAY,
  HE3_MINE_STORE_KG,
  MODULES,
  SHED_ORDER,
  type LifeBase,
  type LifeStocks,
  type ModuleId,
} from '../src/index.ts';

const DAY = 86_400_000;
const mods = (...ids: ModuleId[]) => ids.map(newLifeModule);
/** A base with its crew put to work one to a module, as far as they go: the fuel cell plants first, then the control
 *  centre, the ice mines, hydroponics and labs (the mayor's choice in the game). */
const base = (crew: number, ...ids: ModuleId[]): LifeBase => {
  const modules = mods(...ids);
  let left = crew;
  for (const id of ['fuelcell', 'control', 'icemine', 'hydroponics', 'lab'] as ModuleId[])
    for (const m of modules)
      if (m.id === id && left > 0) {
        m.workers = 1;
        left--;
      }
  return { lat: 0, lon: 0, crew, modules };
};
const plus = (a: LifeStocks, b: Partial<LifeStocks>): LifeStocks => ({
  ...a,
  ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, a[k as keyof LifeStocks] + v!])),
});

/** The first sunrise at (0, 0) after Jan 1 2027, on the step grid. */
const SUNRISE = (() => {
  let c = nextSunChange(0, 0, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(0, 0, c.at);
  return c.at;
})();

/** A first base that fits on one 30 t lander: habitat, fuel cell plant, ice mine, three solar arrays, a pad. */
const STARTER: ModuleId[] = ['habitat', 'fuelcell', 'icemine', 'solar', 'solar', 'solar', 'pad'];

describe('the clock', () => {
  it('starts the tests at sunrise', () => {
    expect(lunarSurface(0, 0, SUNRISE).sunUp).toBe(true);
    expect(lunarSurface(0, 0, SUNRISE - 2 * LIFE_STEP_MS).sunUp).toBe(false);
  });
});

describe('a base', () => {
  it('in standby (no crew) uses and makes nothing', () => {
    const s = { water: 100, oxygen: 50, hydrogen: 5, food: 30, he3: 2 };
    const r = advanceLife(base(0, ...STARTER), s, SUNRISE, SUNRISE + 40 * DAY);
    expect(r).toMatchObject({ stocks: s, ranOut: null, labHours: 0 });
  });

  it('comes out the same advanced in pieces as in one go', () => {
    const b = base(4, ...STARTER);
    const s0 = plus(crewKit(4), { food: 300 });
    const whole = advanceLife(b, s0, SUNRISE, SUNRISE + 20 * DAY);
    let s = s0,
      t = SUNRISE;
    for (let k = 1; k <= 97; k++) {
      const r = advanceLife(b, s, t, SUNRISE + (k * 20 * DAY) / 97 + 1234);
      s = r.stocks;
      t = r.at;
    }
    const last = advanceLife(b, s, t, SUNRISE + 20 * DAY);
    for (const k of ['water', 'oxygen', 'hydrogen', 'food'] as const) expect(last.stocks[k]).toBeCloseTo(whole.stocks[k], 6);
  });

  it('without a fuel cell plant runs out of power at sunset', () => {
    const b = base(4, 'habitat', 'solar');
    const r = advanceLife(b, plus(crewKit(4), { oxygen: 50, water: 50, food: 200 }), SUNRISE, SUNRISE + 20 * DAY);
    expect(r.ranOut).toBe('power');
    expect(lunarSurface(0, 0, r.at - LIFE_STEP_MS).sunUp).toBe(false);
    expect(r.at - SUNRISE).toBeGreaterThan(13 * DAY);
    expect(r.at - SUNRISE).toBeLessThan(16 * DAY);
  });

  it('without making oxygen runs out of it when the crew kit does', () => {
    const r = advanceLife(base(4, 'habitat', 'solar'), plus(crewKit(4), { water: 100, food: 200 }), SUNRISE, SUNRISE + 14 * DAY);
    expect(r.ranOut).toBe('oxygen');
    expect((r.at - SUNRISE) / DAY).toBeCloseTo(7, 1);
  });

  it('a starter base lives through a whole lunar day and night', () => {
    const b = base(4, ...STARTER);
    const s0 = plus(crewKit(4), { food: 500 });
    let s = s0,
      t = SUNRISE,
      lowest = Infinity;
    while (t < SUNRISE + 30 * DAY) {
      const r = advanceLife(b, s, t, t + DAY / 4);
      expect(r.ranOut).toBeNull();
      s = r.stocks;
      t = r.at;
      if (!lunarSurface(0, 0, t).sunUp) lowest = Math.min(lowest, s.hydrogen);
    }
    // it got through the night with something left, but not much: the night is the test
    expect(lowest).toBeGreaterThan(0);
    expect(lowest).toBeLessThan(lifeCaps(b.modules).hydrogen / 2);
    expect(s.food).toBeLessThan(s0.food);
  });

  it('the same base with the lab and hydroponics left on all night runs dry', () => {
    const b = base(6, ...STARTER, 'lab', 'hydroponics', 'solar', 'solar');
    b.modules.forEach((m) => (m.night = true));
    const r = advanceLife(b, plus(crewKit(6), { food: 800 }), SUNRISE, SUNRISE + 30 * DAY);
    // the plant puts out 15 kW at most: the lab is shut down at once, then the hydroponics when the tanks run low
    const night = SUNRISE + 16 * DAY;
    expect(r.ranOut).toBe('power');
    expect(r.at).toBeGreaterThan(night);
  });
});

describe('flows', () => {
  it('runs only the modules the crew was put to work in', () => {
    const b = base(1, 'habitat', 'fuelcell', 'icemine', 'solar');
    const f = lifeFlows(b, NO_STOCKS, true);
    expect(f.running.map((i) => b.modules[i].id).sort()).toEqual(['fuelcell', 'habitat', 'solar']);
    expect(f.unstaffed.map((i) => b.modules[i].id)).toEqual(['icemine']);
  });

  it('more workers make more, and draw more power; never more workers than crew', () => {
    const b = base(0, 'habitat', 'icemine', 'solar', 'solar', 'solar');
    b.crew = 3;
    b.modules[1].workers = 3;
    expect(lifeFlows(b, NO_STOCKS, true).loadKw).toBe(5 + 15);
    const day = advanceLife(b, plus(crewKit(3), {}), SUNRISE, SUNRISE + DAY);
    b.modules[1].workers = 1;
    const one = advanceLife(b, plus(crewKit(3), {}), SUNRISE, SUNRISE + DAY);
    expect(day.stocks.water - one.stocks.water).toBeCloseTo(200, 0);
    b.crew = 2;
    b.modules[1].workers = 3;
    expect(lifeFlows(b, NO_STOCKS, true).loadKw, 'only 2 there').toBe(5 + 10);
  });

  it('switches modules off for the night by their setting', () => {
    const b = base(4, 'habitat', 'fuelcell', 'icemine', 'lab', 'control');
    const full = lifeCaps(b.modules);
    const f = lifeFlows(b, full, false);
    expect(f.running.map((i) => b.modules[i].id).sort()).toEqual(['control', 'fuelcell', 'habitat']);
    expect(f.loadKw).toBe(7);
    expect(f.fuelCellKw).toBe(7);
    expect(f.shed).toEqual([]);
  });

  it("sheds load the plant can't carry, lab before hydroponics", () => {
    const b = base(4, 'habitat', 'fuelcell', 'hydroponics', 'lab', 'control');
    b.modules.forEach((m) => (m.night = true));
    const f = lifeFlows(b, lifeCaps(b.modules), false); // 5 + 6 + 3 + 2 = 16 kW, the plant gives 15
    expect(f.shed.map((i) => b.modules[i].id)).toEqual(['lab']);
    expect(f.fuelCellKw).toBe(13);
    expect(f.powerOut).toBe(false);
  });

  it('splits spare solar into the tanks by day, keeping water back to drink', () => {
    const b = base(4, 'habitat', 'fuelcell', 'solar', 'solar');
    const f = lifeFlows(b, { ...NO_STOCKS, water: 1000, oxygen: 20 }, true);
    expect(f.solarKw).toBe(20);
    expect(f.splitKw).toBe(15); // 20 kW of sun less the habitat's 5
    const dry = lifeFlows(b, { ...NO_STOCKS, water: 4, oxygen: 20 }, true); // 2 days of drinking is 4 kg
    expect(dry.splitKw).toBe(0);
    expect(dry.wasteKw).toBe(15);
  });

  it('keeps splitting while either tank has room: the other vents what it can’t take', () => {
    const b = base(4, 'habitat', 'fuelcell', 'solar', 'solar');
    const caps = lifeCaps(b.modules);
    // (oxygen over the tanks' size, say from cargo: the hydrogen still fills, and the oxygen stays at what it was)
    const o2Full = { ...NO_STOCKS, water: 1000, oxygen: caps.oxygen + 500, hydrogen: 10 };
    expect(lifeFlows(b, o2Full, true).splitKw).toBe(15);
    const r = advanceLife(b, o2Full, SUNRISE + DAY, SUNRISE + DAY + 3_600_000); // (by day)
    expect(r.stocks.hydrogen).toBeGreaterThan(10);
    expect(r.stocks.oxygen).toBeLessThanOrEqual(o2Full.oxygen);
    // (both full: nothing to split into)
    const bothFull = { ...NO_STOCKS, water: 1000, oxygen: caps.oxygen + 500, hydrogen: caps.hydrogen };
    expect(lifeFlows(b, bothFull, true).splitKw).toBe(0);
  });
});

describe('the forecast', () => {
  it('says what runs out first, and when the sun sets', () => {
    const b = base(4, 'habitat', 'solar');
    const fc = forecastLife(b, plus(crewKit(4), { oxygen: 200, water: 100, food: 200 }), SUNRISE + DAY);
    expect(fc.runsOut?.resource).toBe('power');
    expect(fc.sunChange.sunUp).toBe(false);
    expect(Math.abs(fc.sunChange.at - fc.runsOut!.at)).toBeLessThan(LIFE_STEP_MS * 2);
  });

  it("counts the lab's hours", () => {
    const r = advanceLife(base(2, 'habitat', 'fuelcell', 'lab', 'solar', 'solar'), plus(crewKit(2), { food: 100 }), SUNRISE, SUNRISE + DAY);
    expect(r.labHours).toBeCloseTo(24, 5);
  });

  it("counts each researcher's hours, up to LAB_RESEARCHERS_MAX at a base", () => {
    /** two hours of a sunlit base with labs staffed so */
    const hours = (...staff: number[]): number => {
      const crew = staff.reduce((a, b) => a + b, 0);
      const b: LifeBase = {
        lat: 0,
        lon: 0,
        crew,
        modules: mods('habitat', 'habitat', ...staff.map(() => 'lab' as const), ...Array<ModuleId>(8).fill('solar')),
      };
      b.modules.filter((m) => m.id === 'lab').forEach((m, i) => (m.workers = staff[i]));
      return advanceLife(b, plus(crewKit(crew), { food: 100 }), SUNRISE, SUNRISE + 2 * 3_600_000).labHours;
    };
    expect(hours(1)).toBeCloseTo(2, 5);
    expect(hours(3), 'three researchers do three times the work').toBeCloseTo(6, 5);
    expect(hours(5), 'a lab takes three').toBeCloseTo(6, 5);
    expect(hours(3, 3, 3, 3)).toBeCloseTo(2 * LAB_RESEARCHERS_MAX, 5);
    expect(hours(3, 3, 3, 3, 3), 'no more than twelve count').toBeCloseTo(2 * LAB_RESEARCHERS_MAX, 5);
  });
});

describe('power grids', () => {
  const on = (id: Parameters<typeof newLifeModule>[0], grid: number) => ({ ...newLifeModule(id), grid, workers: id === 'lab' || id === 'icemine' ? 1 : 0 });
  it('each grid powers only its own modules', () => {
    const b = { lat: 0, lon: 0, crew: 4, modules: [on('habitat', 1), on('solar', 1), on('lab', 2), on('icemine', 2)] };
    const f = lifeFlows(b, lifeCaps(b.modules), true);
    expect(f.running).toEqual([0, 1]);
    expect(f.dark.sort()).toEqual([2, 3]);
    expect(f.powerOut).toBe(false);
    expect(f.wasteKw, 'the 5 spare kW stay on grid 1').toBeCloseTo(5, 6);
  });
  it('a habitat with nothing powering its grid just doesn’t work: the power hasn’t run out', () => {
    const b = { lat: 0, lon: 0, crew: 4, modules: [on('habitat', 1), on('solar', 2), on('solar', 2)] };
    const f = lifeFlows(b, lifeCaps(b.modules), true);
    expect(f.dark).toEqual([0]);
    expect(f.running).toEqual([1, 2]);
    expect(f.powerOut).toBe(false);
    // (as with no habitat placed yet: the crew stays in the lander, and lives on its stocks)
    const r = advanceLife(b, plus(crewKit(4), { food: 100 }), SUNRISE, SUNRISE + 3 * DAY);
    expect(r.ranOut).toBeNull();
    const one = { ...b, modules: b.modules.map((m) => ({ ...m, grid: 1 })) };
    expect(lifeFlows(one, lifeCaps(one.modules), true).running).toEqual([0, 1, 2]);
  });
  it('a habitat shut down for power: the crew moves to those still running, and runs out only when they don’t fit', () => {
    // grid 1: a habitat on a fuel cell plant; grid 2: a habitat on solar alone, dark at night
    const ms = [{ ...on('habitat', 1) }, { ...on('fuelcell', 1), workers: 1 }, on('solar', 1), on('habitat', 2), on('solar', 2)];
    const b = { lat: 0, lon: 0, crew: 4, modules: ms };
    const night = lifeFlows(b, lifeCaps(ms), false);
    expect(night.shed).toEqual([3]);
    expect(night.running.filter((i) => ms[i].id === 'habitat')).toEqual([0]);
    expect(night.powerOut, '4 crew fit in one habitat').toBe(false);
    expect(lifeFlows({ ...b, crew: 12 }, lifeCaps(ms), false).powerOut, '12 don’t').toBe(true);
    expect(lifeFlows({ ...b, crew: 12 }, lifeCaps(ms), true).powerOut, 'by day both run').toBe(false);
    // the plant's tanks run dry: no habitat has power, and it has run out for any crew
    const dry = lifeFlows(b, NO_STOCKS, false);
    expect(dry.shed.sort()).toEqual([0, 3]);
    expect(dry.powerOut).toBe(true);
  });
  it('sheds the habitats last, after every other module', () => {
    const b = base(4, 'habitat', 'habitat', 'fuelcell', 'control', 'icemine');
    b.modules.forEach((m) => (m.night = true));
    // 5 + 5 + 2 + 5 = 17 kW at night, the plant gives 15: the ice mine goes, not a habitat
    const f = lifeFlows(b, lifeCaps(b.modules), false);
    expect(f.shed.map((i) => b.modules[i].id)).toEqual(['icemine']);
    expect(f.powerOut).toBe(false);
  });
});

describe('fuel cell plant modes', () => {
  /** a habitat and a staffed plant in `mode`, with `solar` arrays */
  const plant = (mode: 'auto' | 'hydrogen' | 'power' | undefined, solar: number): LifeBase => {
    const b = base(4, 'habitat', 'fuelcell', ...Array<ModuleId>(solar).fill('solar'));
    b.modules[1].mode = mode;
    return b;
  };
  const stocks = { ...NO_STOCKS, water: 1000, oxygen: 50, hydrogen: 20, food: 100 };
  it('auto (as an old save has it): splits spare sun by day, makes power at night', () => {
    for (const mode of [undefined, 'auto'] as const) {
      expect(lifeFlows(plant(mode, 2), stocks, true)).toMatchObject({ splitKw: 15, fuelCellKw: 0, powerOut: false });
      expect(lifeFlows(plant(mode, 2), stocks, false)).toMatchObject({ splitKw: 0, fuelCellKw: 5, powerOut: false });
    }
  });
  it('make hydrogen: splits by day, and never burns, not even for the habitat at night', () => {
    expect(lifeFlows(plant('hydrogen', 2), stocks, true)).toMatchObject({ splitKw: 15, fuelCellKw: 0, wasteKw: 0 });
    const night = lifeFlows(plant('hydrogen', 2), stocks, false);
    expect(night).toMatchObject({ fuelCellKw: 0, shed: [0], powerOut: true });
    // (by day, short of sun, it doesn't make up the difference either)
    expect(lifeFlows(plant('hydrogen', 0), stocks, true)).toMatchObject({ fuelCellKw: 0, powerOut: true });
  });
  it('make power: burns when short, and never splits: the spare sun goes to waste, the water stays', () => {
    expect(lifeFlows(plant('power', 2), stocks, true)).toMatchObject({ splitKw: 0, wasteKw: 15 });
    expect(lifeFlows(plant('power', 2), stocks, false)).toMatchObject({ fuelCellKw: 5, powerOut: false });
    expect(lifeFlows(plant('power', 0), stocks, true), 'by day, short of sun').toMatchObject({ fuelCellKw: 5, powerOut: false });
    const day = advanceLife(plant('power', 2), stocks, SUNRISE, SUNRISE + DAY);
    expect(day.ranOut).toBeNull();
    expect(day.stocks.water, 'only the crew drank').toBeCloseTo(1000 - 4 * 0.5, 6);
    expect(day.stocks.hydrogen).toBe(20);
  });
  it('counts each plant on a grid by what its mode lets it do', () => {
    const b = base(4, 'habitat', 'fuelcell', 'fuelcell', 'lab', 'control', 'solar', 'solar', 'solar', 'solar', 'solar');
    b.modules[1].mode = 'hydrogen';
    b.modules[2].mode = 'power';
    b.modules.forEach((m) => (m.night = true));
    // by day 50 kW of sun, 10 drawn: one plant splits, up to its 30 kW
    expect(lifeFlows(b, stocks, true)).toMatchObject({ splitKw: 30, wasteKw: 10 });
    // at night 10 kW drawn: one plant burns, up to its 15 kW
    expect(lifeFlows(b, stocks, false)).toMatchObject({ fuelCellKw: 10, shed: [] });
    b.modules[2].mode = 'hydrogen';
    expect(lifeFlows(b, stocks, false).powerOut, 'neither burns').toBe(true);
  });
});

describe('fuel cell charge', () => {
  it('is hydrogen and the oxygen to burn it: 2,000 kWh a tonne', () => {
    const kg = supplyKg('charge', 1);
    expect(kg.hydrogen! + kg.oxygen!).toBeCloseTo(1000, 6);
    expect(kg.oxygen! / kg.hydrogen!).toBeCloseTo(8, 6);
    expect(CHARGE_KWH_PER_TONNE).toBeCloseTo(2000, 6);
    expect(supplyKg('water', 2)).toEqual({ water: 2000 });
  });
});

describe('the helium 3 mine', () => {
  it('fills the base’s helium 3 stock by its workers, by day, up to what its tanks hold', () => {
    const b = base(0, 'habitat', 'he3mine', 'solar', 'solar', 'solar');
    b.crew = 3;
    b.modules[1].workers = 2;
    expect(MODULES.he3mine.tech).toBe('he3');
    expect(lifeFlows(b, NO_STOCKS, true).loadKw, '8 kW a worker').toBe(5 + 16);
    expect(lifeCaps(b.modules).he3).toBe(HE3_MINE_STORE_KG);
    const start = plus(crewKit(3), { food: 200, water: 200 });
    const day = advanceLife(b, start, SUNRISE, SUNRISE + DAY);
    expect(day.ranOut).toBeNull();
    expect(day.stocks.he3).toBeCloseTo(2 * HE3_KG_DAY, 6);
    // a long while: never more than the tanks hold (nothing at the base uses it)
    const full = advanceLife(b, { ...start, he3: HE3_MINE_STORE_KG - 0.1 }, SUNRISE, SUNRISE + DAY);
    expect(full.stocks.he3).toBe(HE3_MINE_STORE_KG);
  });

  it('is the first to shed when power falls short, and idles at night by default', () => {
    expect(SHED_ORDER[0]).toBe('he3mine');
    const b = base(0, 'habitat', 'he3mine', 'solar');
    b.crew = 1;
    b.modules[1].workers = 1;
    const f = lifeFlows(b, NO_STOCKS, false);
    expect(f.running.map((i) => b.modules[i].id)).not.toContain('he3mine');
  });

  it('no mine, no room for it: a base without one holds none', () => {
    expect(lifeCaps(mods(...STARTER)).he3).toBe(0);
  });
});
