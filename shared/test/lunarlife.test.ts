// Life on a Moon base (lunarlife.ts): the stocks, the night, the fuel cells.
import { describe, it, expect } from 'vitest';
import {
  GOODS,
  advanceLife,
  CREW_FOOD_KG_DAY,
  CREW_O2_KG_DAY,
  CREW_WATER_KG_DAY,
  forecastLife,
  lifeCaps,
  lifeFlows,
  lifeRates,
  habitatCrew,
  workersAt,
  lunarSurface,
  nextSunChange,
  newLifeModule,
  LIFE_STEP_MS,
  LAB_RESEARCHERS_MAX,
  NO_STOCKS,
  HE3_KG_DAY,
  ICE_KG_DAY,
  HE3_STORE_KG,
  RICH_BONUS,
  touches,
  MODULES,
  MODULE_IDS,
  moduleMinWorkers,
  SHED_ORDER,
  TANK_KG,
  FC_KWH_PER_KG_H2,
  tankVent,
  canisterVent,
  canisterChange,
  CANISTER_KG,
  CANISTERS_MAX,
  canisterKind,
  canisterOfKind,
  moduleOfKind,
  placedKind,
  type CanisterHolds,
  type TankHolds,
  type LifeBase,
  type LifeModule,
  type LifeStocks,
  type ModuleId,
} from '../src/index.ts';

const DAY = 86_400_000;
/** A week of oxygen, water and food for `crew`. */
const week = (crew: number): LifeStocks => ({
  ...NO_STOCKS,
  water: 7 * crew * CREW_WATER_KG_DAY,
  oxygen: 7 * crew * CREW_O2_KG_DAY,
  food: 7 * crew * CREW_FOOD_KG_DAY,
});
/** The lab, the mines and the garage: off at night here, as their mayor would set them (they'd run on by default). */
const DAY_ONLY: readonly ModuleId[] = ['lab', 'icemine', 'he3mine', 'garage'];
const mods = (...ids: ModuleId[]) => ids.map((id): LifeModule => ({ ...newLifeModule(id), ...(DAY_ONLY.includes(id) ? { night: false } : {}) }));
/** A base with its crew put to work, as few to a module as run it (one; a mine's shift of three), as far as they go:
 *  the fuel cell plants first, then the ice mines, hydroponics, labs and garages (the mayor's choice in the game). */
const base = (crew: number, ...ids: ModuleId[]): LifeBase => {
  const modules = mods(...ids);
  let left = crew;
  for (const id of ['fuelcell', 'icemine', 'hydroponics', 'lab', 'garage'] as ModuleId[])
    for (const m of modules) {
      const n = Math.max(1, moduleMinWorkers(id));
      if (m.id === id && left >= n) {
        m.workers = n;
        left -= n;
      }
    }
  return { lat: 0, lon: 0, crew, modules };
};
const plus = (a: LifeStocks, b: Partial<LifeStocks>): LifeStocks => ({
  ...a,
  ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, a[k as keyof LifeStocks]! + v!])),
});

/** The first sunrise at (0, 0) after Jan 1 2027, on the step grid. */
const SUNRISE = (() => {
  let c = nextSunChange(0, 0, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(0, 0, c.at);
  return c.at;
})();

/** A first base: habitat, fuel cell plant, ice mine (it comes on a later lander, once the rover finds ice), four
 *  solar arrays (the mine's shift of three draws 15 kW), a pad. */
const STARTER: ModuleId[] = ['habitat', 'fuelcell', 'icemine', 'solar', 'solar', 'solar', 'solar', 'pad'];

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
    const s0 = plus(week(4), { food: 300 });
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
    const r = advanceLife(b, plus(week(4), { oxygen: 50, water: 50, food: 200 }), SUNRISE, SUNRISE + 20 * DAY);
    expect(r.ranOut).toBe('power');
    expect(lunarSurface(0, 0, r.at - LIFE_STEP_MS).sunUp).toBe(false);
    expect(r.at - SUNRISE).toBeGreaterThan(13 * DAY);
    expect(r.at - SUNRISE).toBeLessThan(16 * DAY);
  });

  it('without making oxygen runs out of it when its week of it is up', () => {
    const r = advanceLife(base(4, 'habitat', 'solar'), plus(week(4), { water: 100, food: 200 }), SUNRISE, SUNRISE + 14 * DAY);
    expect(r.ranOut).toBe('oxygen');
    expect((r.at - SUNRISE) / DAY).toBeCloseTo(7, 1);
  });

  it('a starter base lives through a whole lunar day and night, with two at the ice mine', () => {
    const b = base(4, ...STARTER);
    // (one digs too little to fill the tanks by dusk)
    const one = advanceLife(b, plus(week(4), { food: 500 }), SUNRISE, SUNRISE + 30 * DAY);
    expect(one.ranOut).toBe('power');
    expect((one.at - SUNRISE) / DAY).toBeGreaterThan(20);
    b.modules.find((m) => m.id === 'icemine')!.workers = 2;
    const s0 = plus(week(4), { food: 500 });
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
    const r = advanceLife(b, plus(week(6), { food: 800 }), SUNRISE, SUNRISE + 30 * DAY);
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
    const b = base(0, 'habitat', 'icemine', ...Array<ModuleId>(5).fill('solar'), 'tank', 'tank');
    b.crew = 3;
    b.modules[1].workers = 3;
    expect(lifeFlows(b, NO_STOCKS, true).loadKw).toBe(5 + 15);
    const day = advanceLife(b, plus(week(3), {}), SUNRISE, SUNRISE + DAY);
    b.modules[1].workers = 1;
    const one = advanceLife(b, plus(week(3), {}), SUNRISE, SUNRISE + DAY);
    expect(day.stocks.water - one.stocks.water).toBeCloseTo(2 * ICE_KG_DAY, 0);
    b.crew = 2;
    b.modules[1].workers = 3;
    expect(lifeFlows(b, NO_STOCKS, true).loadKw, 'only 2 there').toBe(5 + 10);
  });

  it('a mine runs with a shift of 3 or more, up to 9: with fewer it stops, and its crew go on to other work', () => {
    expect([MODULES.icemine.workers, moduleMinWorkers('icemine'), MODULES.he3mine.workers, moduleMinWorkers('he3mine')]).toEqual([3, 1, 9, 3]);
    expect([moduleMinWorkers('lab'), moduleMinWorkers('garage'), moduleMinWorkers('solar')]).toEqual([1, 1, 0]);
    const b = base(0, 'habitat', 'he3mine', 'lab', ...Array<ModuleId>(10).fill('solar'), 'tank', 'tank');
    b.crew = 12;
    const at = (mine: number, lab: number, crew = 12) => {
      b.modules[1].workers = mine;
      b.modules[2].workers = lab;
      b.crew = crew;
      return lifeFlows(b, NO_STOCKS, true);
    };
    for (const w of [1, 2]) {
      const f = at(w, 0);
      expect(f.unstaffed, `${w}: not enough to run`).toContain(1);
      expect(f.workers[1]).toBe(0);
      expect(f.loadKw, 'it draws nothing').toBe(5);
    }
    expect(at(3, 0).running).toContain(1);
    expect(at(9, 0)).toMatchObject({ loadKw: 5 + 72, workers: [0, 9, 0, ...Array(12).fill(0)] });
    // 9 make three times what the old most (3) did
    const nine = advanceLife({ ...b, crew: 12 }, plus(week(12), { food: 100 }), SUNRISE, SUNRISE + DAY);
    at(3, 0);
    const three = advanceLife({ ...b, crew: 12 }, plus(week(12), { food: 100 }), SUNRISE, SUNRISE + DAY);
    b.modules[1].workers = 9;
    expect(nine.stocks.he3 - three.stocks.he3).toBeCloseTo(6 * HE3_KG_DAY, 1);
    // the crew falls short (some live in a lander, say): the lab, before the mine in STAFF_ORDER, takes its three,
    // and the one left can't run the mine, so it stands
    at(3, 3);
    const short = b;
    expect(workersAt(short, 2)).toEqual([0, 0, 2, ...Array(12).fill(0)]);
    expect(workersAt(short, 4), 'the mine stops').toEqual([0, 0, 3, ...Array(12).fill(0)]);
    expect(workersAt(short, 6)).toEqual([0, 3, 3, ...Array(12).fill(0)]);
  });

  it('starts every module that takes crew running at night', () => {
    for (const id of MODULE_IDS) if (MODULES[id].workers) expect(newLifeModule(id), id).toMatchObject({ on: true, night: true });
    expect(newLifeModule('dish').night).toBe(false);
  });

  it('switches modules off for the night by their setting', () => {
    const b = base(4, 'habitat', 'fuelcell', 'icemine', 'lab', 'hydroponics');
    const full = lifeCaps(b.modules);
    const f = lifeFlows(b, full, false);
    expect(f.running.map((i) => b.modules[i].id).sort()).toEqual(['fuelcell', 'habitat', 'hydroponics']);
    expect(f.loadKw).toBe(11);
    expect(f.fuelCellKw).toBe(11);
    expect(f.shed).toEqual([]);
  });

  it("sheds load the plant can't carry, lab before hydroponics", () => {
    const b = base(4, 'habitat', 'fuelcell', 'hydroponics', 'lab', 'lab');
    b.modules.forEach((m) => (m.night = true));
    const f = lifeFlows(b, lifeCaps(b.modules), false); // 5 + 6 + 3 + 3 = 17 kW, the plant gives 15
    expect(f.shed.map((i) => b.modules[i].id)).toEqual(['lab']);
    expect(f.fuelCellKw).toBe(14);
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
  it('says which supply runs out first at the rate they go now, and when the sun sets', () => {
    const b = base(4, 'habitat', 'solar');
    const s = { ...NO_STOCKS, oxygen: 200, water: 100, food: 36 };
    const fc = forecastLife(b, s, SUNRISE + DAY);
    // (4 crew eat 1.8 kg a day each)
    expect(fc.runsOut?.resource).toBe('food');
    expect((fc.runsOut!.at - SUNRISE - DAY) / DAY).toBeCloseTo(5, 6);
    expect(fc.sunChange.sunUp).toBe(false);
    expect(forecastLife(b, { ...s, oxygen: 9000, water: 9000, food: 9000 }, SUNRISE + DAY).runsOut, 'not within a lunar day').toBeNull();
  });
  it('knows nothing of the night to come, nor of the power: that’s the mayor’s to see', () => {
    // bays that feed all by day, and stand still by night for want of power
    const plain = base(8, 'habitat', 'hydroponics', 'fuelcell', 'solar', 'solar', 'solar', 'solar', 'solar', 'solar');
    const jobs: Partial<Record<ModuleId, number>> = { hydroponics: 3, fuelcell: 1 };
    const b = { ...plain, modules: plain.modules.map((m) => ({ ...m, workers: jobs[m.id] ?? 0 })), seats: 8 };
    const s: LifeStocks = { ...NO_STOCKS, water: 1500, oxygen: 1500, hydrogen: 5, food: 100 };
    const dusk = nextSunChange(0, 0, SUNRISE).at;
    // (a plant busy splitting water is no shortage of it: it stops by itself)
    expect(lifeRates(b, s, dusk - DAY).water).toBeLessThan(0);
    expect(lifeFlows(b, s, true).splitKw).toBeGreaterThan(0);
    expect(forecastLife(b, s, dusk - DAY).runsOut).toBeNull();
    const r = advanceLife(b, s, dusk - DAY, dusk + 14 * DAY);
    expect(r.ranOut ?? r.lander, 'it does go wrong').not.toBeNull();
    // after dark, food goes down, and it says so
    expect(forecastLife(b, s, dusk + DAY).runsOut?.resource).toBe('food');
  });

  it("counts the lab's hours", () => {
    const r = advanceLife(base(2, 'habitat', 'fuelcell', 'lab', 'solar', 'solar'), plus(week(2), { food: 100 }), SUNRISE, SUNRISE + DAY);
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
      return advanceLife(b, plus(week(crew), { food: 100 }), SUNRISE, SUNRISE + 2 * 3_600_000).labHours;
    };
    expect(hours(1)).toBeCloseTo(2, 5);
    expect(hours(3), 'three researchers do three times the work').toBeCloseTo(6, 5);
    expect(hours(5), 'a lab takes three').toBeCloseTo(6, 5);
    expect(hours(3, 3, 3, 3)).toBeCloseTo(2 * LAB_RESEARCHERS_MAX, 5);
    expect(hours(3, 3, 3, 3, 3), 'no more than twelve count').toBeCloseTo(2 * LAB_RESEARCHERS_MAX, 5);
  });
});

describe('power grids', () => {
  const on = (id: Parameters<typeof newLifeModule>[0], grid: number) => ({ ...newLifeModule(id), grid, workers: id === 'lab' ? 1 : id === 'icemine' ? 3 : 0 });
  it('each grid powers only its own modules', () => {
    const b = { lat: 0, lon: 0, crew: 4, modules: [on('habitat', 1), on('solar', 1), on('lab', 2), on('icemine', 2)] };
    const f = lifeFlows(b, lifeCaps(b.modules), true);
    expect(f.running).toEqual([0, 1]);
    expect(f.dark.sort()).toEqual([2, 3]);
    expect(f.powerOut).toBe(false);
    expect(f.wasteKw, 'the 5 spare kW stay on grid 1').toBeCloseTo(5, 6);
  });
  it('each grid’s power, when asked for: its own made and used, adding up to the base’s', () => {
    const b = { lat: 0, lon: 0, crew: 4, modules: [on('habitat', 1), on('solar', 1), on('lab', 2), on('icemine', 2), on('solar', 3)] };
    const plain = lifeFlows(b, lifeCaps(b.modules), true);
    expect([plain.grids, plain.sun], 'only when asked').toEqual([undefined, undefined]);
    const f = lifeFlows(b, lifeCaps(b.modules), true, false, true);
    expect(f.grids!.map((g) => g.modules)).toEqual([[0, 1], [2, 3], [4]]);
    expect(f.grids!.map((g) => g.lit)).toEqual([true, false, true]);
    expect(f.grids![0].load).toBeCloseTo(5, 6);
    expect(f.grids![0].waste).toBeCloseTo(5, 6);
    expect(f.grids![2].waste).toBeCloseTo(10, 6);
    for (const k of ['load', 'solar', 'waste'] as const) expect(f.grids!.reduce((t, g) => t + g[k], 0)).toBeCloseTo(f[`${k}Kw`], 6);
    expect(f.sun).toBe(1);
  });
  it('a habitat with nothing powering its grid just doesn’t work: the power hasn’t run out', () => {
    const b = { lat: 0, lon: 0, crew: 4, modules: [on('habitat', 1), on('solar', 2), on('solar', 2)] };
    const f = lifeFlows(b, lifeCaps(b.modules), true);
    expect(f.dark).toEqual([0]);
    expect(f.running).toEqual([1, 2]);
    expect(f.powerOut).toBe(false);
    // (as with no habitat placed yet: the crew stays in the lander, and lives on its stocks)
    const r = advanceLife(b, plus(week(4), { food: 100 }), SUNRISE, SUNRISE + 3 * DAY);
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
  it('keeps a small module running when a bigger one shed after it leaves room', () => {
    const b = base(7, 'habitat', 'fuelcell', 'hydroponics', 'hydroponics');
    b.modules.forEach((m) => (m.night = true));
    b.modules[2].workers = 3; // 18 kW
    b.modules[3].workers = 1; // 6 kW: shed first, but fits once the big bay is off
    const f = lifeFlows(b, lifeCaps(b.modules), false);
    expect(f.shed).toEqual([2]);
    expect(f.fuelCellKw).toBe(MODULES.habitat.kw + MODULES.hydroponics.kw);
  });

  it('sheds the habitats last, after every other module', () => {
    const b = base(5, 'habitat', 'habitat', 'fuelcell', 'icemine');
    b.modules[3].workers = 3;
    b.modules.forEach((m) => (m.night = true));
    // 5 + 5 + 15 = 25 kW at night, the plant gives 15: the ice mine goes, not a habitat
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
    const b = base(4, 'habitat', 'fuelcell', 'fuelcell', 'lab', 'dish', 'garage', 'solar', 'solar', 'solar', 'solar', 'solar');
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

describe('hydrogen from the Earth', () => {
  it('comes by the 100 kg as the other supplies do, and burns only with oxygen the base has', () => {
    expect([GOODS.hydrogen.landerMax, GOODS.water.landerMax]).toEqual([100, 100]);
    const b = { ...base(4, 'habitat', 'fuelcell'), seats: 4 };
    const night = nextSunChange(0, 0, SUNRISE).at + DAY;
    // 100 kg of oxygen: the plant burns what the crew would have breathed for a month in two days
    const r = advanceLife(b, { ...NO_STOCKS, water: 100, food: 100, oxygen: 100, hydrogen: 100 }, night, night + 10 * DAY);
    expect(r.ranOut).toBe('oxygen');
    expect((r.at - night) / DAY).toBeLessThan(2.5);
    expect(r.stocks.hydrogen).toBeGreaterThan(80);
  });
});

describe('the helium 3 mine', () => {
  it('fills the base’s helium 3 stock by its workers, by day, up to what its tanks hold', () => {
    const b = base(0, 'habitat', 'he3mine', 'solar', 'solar', 'solar', 'solar');
    b.crew = 4;
    b.modules[1].workers = 4;
    expect(MODULES.he3mine.tech).toBe('he3');
    expect(lifeFlows(b, NO_STOCKS, true).loadKw, '8 kW a worker').toBe(5 + 32);
    expect(lifeCaps(b.modules).he3).toBe(HE3_STORE_KG);
    expect(lifeCaps([...b.modules, b.modules[1]]).he3, 'the base’s, however many mines').toBe(HE3_STORE_KG);
    // (its tanks: under a week of a full shift's digging)
    expect(HE3_STORE_KG / (MODULES.he3mine.workers * HE3_KG_DAY)).toBeCloseTo(5.6, 1);
    const start = plus(week(4), { food: 200, water: 200 });
    const day = advanceLife(b, start, SUNRISE, SUNRISE + DAY);
    expect(day.ranOut).toBeNull();
    expect(day.stocks.he3).toBeCloseTo(4 * HE3_KG_DAY, 6);
    // a long while: never more than the tanks hold (nothing at the base uses it)
    const full = advanceLife(b, { ...start, he3: HE3_STORE_KG - 0.1 }, SUNRISE, SUNRISE + DAY);
    expect(full.stocks.he3).toBe(HE3_STORE_KG);
  });

  it('on a helium 3-rich patch (rover.ts) digs RICH_BONUS more', () => {
    const b = base(0, 'habitat', 'he3mine', 'solar', 'solar', 'solar');
    b.crew = 3;
    b.modules[1].workers = 2;
    const start = plus(week(3), { food: 200, water: 200 });
    const plain = advanceLife(b, start, SUNRISE, SUNRISE + DAY).stocks.he3;
    const rich = { ...b, modules: b.modules.map((m) => (m.id === 'he3mine' ? { ...m, rich: true } : m)) };
    expect(advanceLife(rich, start, SUNRISE, SUNRISE + DAY).stocks.he3).toBeCloseTo(plain * (1 + RICH_BONUS), 6);
  });

  it('is the first to shed when power falls short, and idles at night by default', () => {
    expect(SHED_ORDER[0]).toBe('he3mine');
    const b = base(0, 'habitat', 'he3mine', 'solar');
    b.crew = 3;
    b.modules[1].workers = 3;
    const f = lifeFlows(b, NO_STOCKS, false);
    expect(f.running.map((i) => b.modules[i].id)).not.toContain('he3mine');
  });

  it('no mine, no room for it: a base without one holds none', () => {
    expect(lifeCaps(mods(...STARTER)).he3).toBe(0);
  });
});

describe('living in the lander', () => {
  /** a base with `crew`, its modules given `workers` each (as the mayor set them) */
  const staffed = (crew: number, ...ms: [ModuleId, number][]): LifeBase => ({
    lat: 0,
    lon: 0,
    crew,
    modules: ms.map(([id, w]) => Object.assign(newLifeModule(id), { workers: w })),
  });
  const ids = (b: LifeBase, is: number[]) => is.map((i) => b.modules[i].id);

  it('the crew the habitats with power can’t house lives in the lander, and doesn’t work: the least needed stop first', () => {
    // 12 crew, room for 10; all 12 given work
    const b = staffed(
      12,
      ['habitat', 0],
      ['lab', 3],
      ['icemine', 3],
      ['hydroponics', 3],
      ['fuelcell', 1],
      ['garage', 1],
      ...Array.from({ length: 6 }, (): [ModuleId, number] => ['solar', 0]),
    );
    const f = lifeFlows(b, lifeCaps(b.modules), true);
    expect(f).toMatchObject({ room: 10, housed: 10, inLander: 2, powerOut: false });
    expect(f.workers.reduce((a, w) => a + w, 0)).toBe(10);
    // (fuel cell plant, ice mine, hydroponics, the lab, then the garage: its driver stops)
    expect(f.workers).toEqual([0, 3, 3, 3, 1, 0, ...Array(6).fill(0)]);
    expect(workersAt(b), 'as far as the crew goes, all 12').toEqual([0, 3, 3, 3, 1, 1, ...Array(6).fill(0)]);
  });

  it('with no habitat, or none with power, no one works: the modules have no workers', () => {
    const b = staffed(4, ['icemine', 3], ['fuelcell', 1], ['solar', 0], ['solar', 0]);
    const f = lifeFlows(b, lifeCaps(b.modules), true);
    expect(f).toMatchObject({ room: 0, housed: 0, inLander: 4, powerOut: false });
    expect(ids(b, f.unstaffed).sort()).toEqual(['fuelcell', 'icemine']);
    // a habitat on a grid of its own, nothing to power it: the same
    const dark = { ...b, modules: [...b.modules.map((m) => ({ ...m, grid: 1 })), { ...newLifeModule('habitat'), grid: 2 }] };
    expect(lifeFlows(dark, lifeCaps(dark.modules), true)).toMatchObject({ housed: 0, inLander: 4, workers: [0, 0, 0, 0, 0] });
    // placed where the arrays reach it: they move in and go to work
    const lit = { ...b, modules: [...b.modules, newLifeModule('habitat')] };
    const f2 = lifeFlows(lit, lifeCaps(lit.modules), true);
    expect(f2).toMatchObject({ housed: 4, inLander: 0, unstaffed: [] });
    expect(f2.workers).toEqual([3, 1, 0, 0, 0]);
  });

  it('is live: a habitat dark at night sends its crew to the lander, and they work again at sunrise', () => {
    // the habitat on the solar arrays alone; the lab day and night, on a charged plant of its own
    const b = staffed(3, ['habitat', 0], ['solar', 0], ['solar', 0], ['lab', 2], ['fuelcell', 1]);
    b.modules.forEach((m, i) => (m.grid = i < 3 ? 1 : 2));
    b.modules[3].night = true;
    b.seats = 4;
    const s = plus(week(3), { food: 100, hydrogen: 100, oxygen: 900 });
    expect(lifeFlows(b, s, true)).toMatchObject({ housed: 3, workers: [0, 0, 0, 2, 1] });
    const night = lifeFlows(b, s, false);
    expect(night).toMatchObject({ shed: [0], housed: 0, inLander: 3, powerOut: false, workers: [0, 0, 0, 0, 0] });
    expect(ids(b, night.unstaffed).sort()).toEqual(['fuelcell', 'lab']);
    // a day either side of sunset: the lab works only while the habitat has power
    const sunset = nextSunChange(0, 0, SUNRISE).at;
    const r = advanceLife(b, s, sunset - DAY, sunset + DAY);
    expect(r.ranOut).toBeNull();
    expect(r.lander).toBe(sunset);
    expect(r.labHours).toBeCloseTo(2 * 24, 5);
  });

  it('the power runs out only when the crew fits in neither the habitats still running nor the landers', () => {
    // one habitat on a plant with empty tanks, at night: shut down for power
    const b = staffed(4, ['habitat', 0], ['fuelcell', 1], ['solar', 0]);
    expect(lifeFlows(b, NO_STOCKS, false), 'no lander to go to').toMatchObject({ shed: [0], inLander: 4, powerOut: true });
    expect(lifeFlows({ ...b, seats: 4 }, NO_STOCKS, false), 'a lander seats them').toMatchObject({ inLander: 4, powerOut: false });
    expect(lifeFlows({ ...b, crew: 5, seats: 4 }, NO_STOCKS, false), 'one too many').toMatchObject({ powerOut: true });
    // and so a starter base that lands at night with empty fuel cells waits in its lander for the sun
    const r = advanceLife({ ...b, seats: 4 }, plus(week(4), { water: 200 }), SUNRISE - 3 * DAY, SUNRISE + DAY);
    expect(r.ranOut).toBeNull();
  });

  it('a fuel cell plant’s worker brings its habitat’s power back, even from the lander', () => {
    // a habitat on a plant alone, charged, at night: no one works there till someone's given the plant
    const b = staffed(3, ['habitat', 0], ['fuelcell', 0]);
    const s = { ...NO_STOCKS, hydrogen: 50, oxygen: 500, water: 100, food: 50 };
    expect(lifeFlows(b, s, false)).toMatchObject({ shed: [0], housed: 0 });
    b.modules[1].workers = 1;
    expect(lifeFlows(b, s, false)).toMatchObject({ shed: [], housed: 3, workers: [0, 1], fuelCellKw: 5 });
  });

  it('fills the habitats with power in order', () => {
    const b = staffed(14, ['habitat', 0], ['habitat', 0], ['habitat', 0], ['solar', 0], ['solar', 0]);
    b.modules[0].grid = 1; // (on its own, dark)
    const f = lifeFlows(b, NO_STOCKS, true);
    expect(habitatCrew(b, f)).toEqual([0, 10, 4, 0, 0]);
  });

  it('a habitat switched off draws nothing and houses no one: its crew goes to the others that run, then the landers', () => {
    const b = staffed(12, ['habitat', 0], ['habitat', 0], ['lab', 3], ['solar', 0], ['solar', 0]);
    expect(lifeFlows(b, NO_STOCKS, true)).toMatchObject({ room: 20, housed: 12, loadKw: 19, idle: 9 });
    b.modules[0].on = false;
    const f = lifeFlows(b, NO_STOCKS, true);
    expect(f).toMatchObject({ room: 10, housed: 10, inLander: 2, loadKw: 14, idle: 7, shed: [], dark: [], powerOut: false });
    expect(habitatCrew(b, f)).toEqual([0, 10, 0, 0, 0]);
    // (on, one runs by night whatever its night setting: there's no such switch on it)
    const night = staffed(2, ['habitat', 0], ['fuelcell', 1]);
    night.modules[0].night = false;
    expect(lifeFlows(night, { ...NO_STOCKS, hydrogen: 50, oxygen: 500 }, false)).toMatchObject({ running: [0, 1], housed: 2 });
  });

  it('a habitat that’s off counts as off in the night as it’s lived, in pieces or in one go', () => {
    // two habitats on one plant: off, the second leaves the fuel cells that much more for the night
    const s: LifeStocks = { ...NO_STOCKS, water: 400, oxygen: 1500, hydrogen: 100, food: 1500 };
    const b = { ...staffed(4, ['habitat', 0], ['habitat', 0], ['fuelcell', 1], ['solar', 0], ['solar', 0]), seats: 4 };
    const off = { ...b, modules: b.modules.map((m, i) => (i === 1 ? { ...m, on: false } : m)) };
    const dusk = nextSunChange(0, 0, SUNRISE).at;
    const kwh = (x: LifeBase) => (s.hydrogen - advanceLife(x, s, dusk, dusk + DAY).stocks.hydrogen) * FC_KWH_PER_KG_H2;
    expect(kwh(b)).toBeCloseTo(240, 5);
    expect(kwh(off)).toBeCloseTo(120, 5);
    // the first is cut off by night (a grid of its own): the crew is in the lander from dusk, the other one being off
    const apart = { ...off, modules: off.modules.map((m, i) => ({ ...m, grid: i === 0 || i === 3 ? 1 : 2 })) };
    const whole = advanceLife(apart, s, dusk - DAY, dusk + DAY);
    expect(whole).toMatchObject({ lander: dusk, ranOut: null });
    let at = dusk - DAY,
      st = s;
    for (const h of [5, 1.5, 17, 24.5]) {
      const r = advanceLife(apart, st, at, at + h * 3_600_000);
      st = r.stocks;
      at = r.at;
    }
    expect(at).toBe(dusk + DAY);
    for (const k of Object.keys(st) as (keyof LifeStocks)[]) expect(st[k], k).toBeCloseTo(whole.stocks[k]!, 9);
    // without the seats it's the power running out at dusk
    const none = { ...apart, seats: 0 };
    const end = advanceLife(none, s, dusk - DAY, dusk + DAY);
    expect(end.ranOut).toBe('power');
  });
});

describe('rates', () => {
  it('say how each stock changes now, kg an hour: the same step the base lives by', () => {
    const b = base(4, ...STARTER);
    const s = plus(week(4), { food: 300, water: 600 });
    const day = lifeRates(b, s, SUNRISE + 2 * 3_600_000);
    // the crew eats 4 × 1.8 kg a day; nothing grows food
    expect(day.food).toBeCloseTo((-4 * 1.8) / 24, 9);
    // by day spare sun splits water: hydrogen and oxygen up (the ice mine digs more water than that takes)
    expect(day.hydrogen).toBeGreaterThan(0);
    expect(day.oxygen).toBeGreaterThan(0);
    expect(day.he3).toBe(0);
    const t = SUNRISE + 2 * 3_600_000;
    const r1 = advanceLife(b, s, t, t + LIFE_STEP_MS),
      r2 = advanceLife(b, r1.stocks, t + LIFE_STEP_MS, t + 2 * LIFE_STEP_MS);
    for (const k of ['water', 'oxygen', 'hydrogen', 'food'] as const) expect(day[k] * (LIFE_STEP_MS / 3_600_000)).toBeCloseTo(r2.stocks[k] - r1.stocks[k], 9);
  });

  it('are 0 for a full store, and in standby', () => {
    const b = base(4, ...STARTER);
    const full = lifeCaps(b.modules);
    // (tanks full by day: nothing burns, no more hydrogen goes in; what the crew breathes is split back)
    const day = lifeRates(b, full, SUNRISE + DAY);
    expect(day.hydrogen).toBe(0);
    expect(day.oxygen).toBeCloseTo(0, 9);
    expect(Object.values(lifeRates(base(0, ...STARTER), full, SUNRISE + DAY))).toEqual([0, 0, 0, 0, 0]);
  });

  it('at night the fuel cells burn hydrogen and give water back', () => {
    const b = base(4, ...STARTER);
    const night = lifeRates(b, plus(lifeCaps(b.modules), { water: -500 }), nextSunChange(0, 0, SUNRISE).at + DAY);
    expect(night.hydrogen).toBeCloseTo(-5 / 18, 9); // the habitat's 5 kW
    expect(night.water).toBeCloseTo((5 / 18) * 9 * 0.95 - (4 * 0.5) / 24, 9);
  });
});

describe('storage tanks', () => {
  const tank = (holds?: TankHolds) => ({ ...newLifeModule('tank'), ...(holds ? { holds } : {}) });

  it('add to the stock each one holds: nothing till it is picked', () => {
    const plain = lifeCaps(mods('habitat', 'fuelcell'));
    expect(lifeCaps([...mods('habitat', 'fuelcell'), tank(), tank()]), 'none picked: no room').toEqual(plain);
    const caps = lifeCaps([...mods('habitat', 'fuelcell'), tank(), tank('water'), tank('oxygen'), tank('hydrogen'), tank('hydrogen')]);
    expect(caps.water - plain.water).toBe(TANK_KG.water);
    expect(caps.oxygen - plain.oxygen).toBeCloseTo(TANK_KG.oxygen, 9);
    expect(caps.hydrogen - plain.hydrogen).toBeCloseTo(2 * TANK_KG.hydrogen, 9);
    expect(caps.food).toBe(plain.food);
    // (a tank of hydrogen is about 2,000 kWh in the fuel cells)
    expect(TANK_KG.hydrogen * FC_KWH_PER_KG_H2).toBe(2160);
    expect(MODULES.tank).toMatchObject({ w: 2, h: 2, tonnes: 2.5, packable: true, unique: false, kw: 0, workers: 0 });
  });

  it('a tank on its own is a store: no power, no work, and the base runs with it', () => {
    const b = base(2, 'habitat', 'solar', 'solar');
    b.modules = [...b.modules, tank('oxygen')];
    const f = lifeFlows(b, lifeCaps(b.modules), true);
    expect(f.loadKw).toBe(MODULES.habitat.kw);
    expect(f.running).toContain(3);
  });

  it('vents what the other stores can’t hold of what it held', () => {
    const ms = [...mods('habitat'), tank('water')];
    const caps = lifeCaps(ms); // 500 kg of water in the habitat, 1,000 in the tank
    expect(tankVent({ ...NO_STOCKS, water: 1200 }, caps, 'water'), '700 kg over the habitat’s 500').toBe(700);
    expect(tankVent({ ...NO_STOCKS, water: 400 }, caps, 'water'), 'the habitat holds it all').toBe(0);
    expect(tankVent({ ...NO_STOCKS, water: 1500 }, caps, 'water'), 'full').toBe(1000);
    // (cargo over the caps: only the tank's share goes, the rest keeps as ever)
    expect(tankVent({ ...NO_STOCKS, water: 2500 }, caps, 'water')).toBe(1000);
  });
});

describe('supply canisters', () => {
  const can = (contents: CanisterHolds) => ({ ...newLifeModule('canister'), contents });

  it('are 1x1, never packed, and add their size to their stock in lifeCaps; the life steps leave them out', () => {
    expect(MODULES.canister).toMatchObject({ w: 1, h: 1, tonnes: 0, packable: false, unique: false, kw: 0, workers: 0 });
    const ms = [...mods('habitat'), can('water'), can('oxygen'), can('oxygen'), can('hydrogen'), can('food')];
    const plain = lifeCaps(mods('habitat'));
    const caps = lifeCaps(ms);
    expect(caps.water - plain.water).toBe(CANISTER_KG.water);
    expect(caps.oxygen - plain.oxygen).toBeCloseTo(2 * CANISTER_KG.oxygen, 9);
    expect(caps.hydrogen - plain.hydrogen).toBe(CANISTER_KG.hydrogen);
    expect(caps.food - plain.food).toBe(CANISTER_KG.food);
    expect(lifeCaps(ms, false)).toEqual(plain);
    // (a tank's worth to the tile: a quarter of a tank, so a tank is never the worse store)
    expect(CANISTER_KG.water * 4).toBe(TANK_KG.water);
    expect(CANISTER_KG.hydrogen * 4).toBe(TANK_KG.hydrogen);
    expect(CANISTERS_MAX).toBe(40);
  });

  it('have a kind for each contents, all of them the canister module', () => {
    expect(canisterKind('food')).toBe('moon_canister_food');
    expect(moduleOfKind('moon_canister_food')).toBe('canister');
    expect(canisterOfKind('moon_canister_oxygen')).toBe('oxygen');
    expect(canisterOfKind('moon_canister_he3')).toBeNull();
    expect(canisterOfKind('moon_tank')).toBeNull();
    expect(placedKind({ id: 'canister', contents: 'hydrogen' })).toBe('moon_canister_hydrogen');
    expect(placedKind({ id: 'tank' })).toBe('moon_tank');
  });

  it('only run down: production fills the stores, not them', () => {
    // an ice mine at work (its shift of three), the water over the habitat's 500 in a canister: it makes nothing till the water is below
    const b = base(3, 'habitat', 'icemine', 'solar', 'solar', 'solar', 'solar');
    b.modules = [...b.modules, can('water')];
    const s = { ...NO_STOCKS, water: 600, oxygen: 100, food: 100 };
    const r = advanceLife(b, s, SUNRISE + DAY, SUNRISE + DAY + 6 * 3_600_000);
    expect(r.stocks.water).toBeLessThan(600);
    expect(lifeRates(b, { ...s, water: 400 }, SUNRISE + DAY).water, 'below the stores: the mine fills them').toBeGreaterThan(0);
  });

  it('vent their share when taken up: what the other stores and canisters can’t hold', () => {
    const caps = lifeCaps([...mods('habitat'), can('water'), can('water')]); // 500 + 2 x 250
    expect(canisterVent({ ...NO_STOCKS, water: 900 }, caps, 'water')).toBe(150);
    expect(canisterVent({ ...NO_STOCKS, water: 1000 }, caps, 'water')).toBe(250);
    expect(canisterVent({ ...NO_STOCKS, water: 700 }, caps, 'water')).toBe(0);
  });

  it('change with the stocks: one for each canister’s worth or part over the caps, as room allows; empty ones go', () => {
    const caps = lifeCaps(mods('habitat')); // water 500, oxygen 100, food 1,000
    const over = canisterChange({ ...NO_STOCKS, water: 1001, oxygen: 100, food: 1250 }, caps, {}, 10);
    expect(over.add).toEqual({ water: 3, oxygen: 0, hydrogen: 0, food: 1 });
    expect(over.vent).toEqual({ water: 0, oxygen: 0, hydrogen: 0, food: 0 });
    // (room for two: water first, the rest vented)
    const tight = canisterChange({ ...NO_STOCKS, water: 1001, food: 1250 }, caps, {}, 2);
    expect(tight.add).toMatchObject({ water: 2, food: 0 });
    expect(tight.vent.water).toBeCloseTo(1, 9);
    expect(tight.vent.food).toBe(250);
    // three water canisters: the stock falls, and they go one by one
    const with3 = lifeCaps([...mods('habitat'), can('water'), can('water'), can('water')]);
    const left = (water: number) => canisterChange({ ...NO_STOCKS, water }, with3, { water: 3 }, 0).remove.water;
    expect(left(1100)).toBe(0);
    expect(left(1000)).toBe(1);
    expect(left(760)).toBe(1);
    expect(left(750)).toBe(2);
    expect(left(500)).toBe(3);
    expect(left(0)).toBe(3);
    // (in line: nothing to do)
    expect(canisterChange({ ...NO_STOCKS, water: 400 }, caps, {}, 10).add.water).toBe(0);
  });
});

describe('a rich patch (rover.ts)', () => {
  it('an ice mine on or beside one digs RICH_BONUS more; the rest of the base as ever', () => {
    const b = base(4, 'habitat', 'fuelcell', 'icemine', 'solar', 'solar', 'solar');
    b.modules[2].workers = 3; // (the fewest a mine runs with)
    const start = plus(week(4), { food: 200, water: 100 });
    const plain = advanceLife(b, start, SUNRISE, SUNRISE + DAY);
    const rich = advanceLife({ ...b, modules: b.modules.map((m) => (m.id === 'icemine' ? { ...m, rich: true } : m)) }, start, SUNRISE, SUNRISE + DAY);
    expect(rich.stocks.water + rich.stocks.hydrogen * 9 - (plain.stocks.water + plain.stocks.hydrogen * 9)).toBeCloseTo(3 * ICE_KG_DAY * RICH_BONUS, 0);
    expect(rich.stocks.food).toBeCloseTo(plain.stocks.food, 6);
  });

  it('touches a footprint standing on it or beside it, corners too, and nothing further', () => {
    const m = { x: 10, y: 20, w: 3, h: 3 };
    for (const [x, y] of [
      [10, 20],
      [12, 22],
      [9, 19],
      [13, 23],
      [13, 21],
    ])
      expect(touches(m, { x, y }), `${x},${y}`).toBe(true);
    for (const [x, y] of [
      [8, 20],
      [14, 21],
      [11, 24],
      [11, 18],
    ])
      expect(touches(m, { x, y }), `${x},${y}`).toBe(false);
  });
});
