// A Moon base in a solar storm (lunarlife.ts, flares.ts; docs/solar-storms.md): the dose, sheltering, grounding, healing.
import { describe, it, expect } from 'vitest';
import {
  advanceLife,
  crewJobs,
  crewLuck,
  crewLeaving,
  doseFor,
  DOSE_HEAL,
  DOSE_IN,
  DOSE_LIMIT,
  DOSE_OUT,
  DOSE_SPREAD,
  groundedOf,
  lifeFlows,
  LIFE_STEP_MS,
  NIGHT_DOSE,
  newLifeModule,
  nextSunChange,
  NO_STOCKS,
  stepDose,
  stormOn,
  stormsOn,
  type FlareHit,
  type LifeBase,
  type LifeStocks,
  type ModuleId,
} from '../src/index.ts';

const H = 3_600_000,
  DAY = 24 * H;
const SUNRISE = (() => {
  let c = nextSunChange(0, 0, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(0, 0, c.at);
  return c.at;
})();
const FULL: LifeStocks = { ...NO_STOCKS, water: 1500, oxygen: 100, food: 1000, hydrogen: 100 };
/** Habitat, fuel cell plant (1), ice mine (3), lab (1), four arrays: a crew of `crew`. */
function base(crew: number, extra: Partial<LifeBase> = {}, mine: 'work' | 'shelter' = 'work'): LifeBase {
  const ids: ModuleId[] = ['habitat', 'fuelcell', 'icemine', 'lab', 'solar', 'solar', 'solar', 'solar'];
  const modules = ids.map(newLifeModule);
  modules[1].workers = 1;
  modules[2].workers = 3;
  modules[2].storm = mine;
  modules[3].workers = 1;
  return { lat: 0, lon: 0, crew, modules, ...extra };
}
const day = SUNRISE + 2 * DAY; // (well into the lunar day)
const storm: [number, number] = [day, day + 6 * H];

describe('the dose', () => {
  it('goes to each at their own rate; everyone below the limit heals a little', () => {
    const d = [100, 0, 700, 50];
    stepDose(d, [0, DOSE_OUT, 0, DOSE_IN], 1);
    const heal = DOSE_HEAL / 24;
    expect(d[1]).toBeCloseTo(DOSE_OUT - heal);
    expect(d[3]).toBeCloseTo(50 + DOSE_IN - heal);
    expect(d[0]).toBeCloseTo(100 - heal);
    expect(d[2]).toBe(700);
  });
  it('heals by DOSE_HEAL a day, down to 0, but not while grounded', () => {
    const d = [5, 30, DOSE_LIMIT + 1];
    for (let h = 0; h < 48; h++) stepDose(d, [], 1);
    expect(d[0]).toBe(0);
    expect(d[1]).toBeCloseTo(30 - 2 * DOSE_HEAL);
    expect(d[2]).toBe(DOSE_LIMIT + 1);
  });
  it('as many as the crew: those who come start at 0, last', () => {
    expect(doseFor([300, 10], 3)).toEqual([300, 10, 0]);
    expect(doseFor(undefined, 2)).toEqual([0, 0]);
  });
});

describe('who works where', () => {
  const mods = (mine: number, lab: number) => [
    { id: 'icemine' as const, workers: mine },
    { id: 'lab' as const, workers: lab },
  ];
  it('everyone keeps their job, whatever their dose', () => {
    expect(crewJobs([500, 400, 300, 0, 10], [0, 0, 0, -1, 1], mods(3, 1))).toEqual([0, 0, 0, -1, 1]);
  });
  it('one worker fewer: the highest dose goes; one more: the lowest dose of the jobless comes, never the grounded', () => {
    const dose = [500, 400, 300, 20, 10, DOSE_LIMIT];
    const off = crewJobs(dose, [0, 0, 0, -1, -1, -1], mods(2, 0));
    expect(off).toEqual([-1, 0, 0, -1, -1, -1]);
    expect(crewJobs(dose, off, mods(3, 0))).toEqual([-1, 0, 0, -1, 0, -1]);
    expect(crewJobs([DOSE_LIMIT, 5], undefined, mods(3, 0))).toEqual([-1, 0]);
  });
  it('doses from before jobs were kept: the lowest get the most needed work', () => {
    expect(crewJobs([0, 100, 200, 300, 400], undefined, mods(3, 1))).toEqual([0, 0, 0, 1, -1]);
  });
  it('those who leave: the jobless first, the grounded before them all, then from the least needed work', () => {
    const dose = [500, 400, 300, 20, 10, DOSE_LIMIT],
      jobs = [0, 0, 0, 1, -1, -1];
    expect(crewLeaving(dose, jobs, mods(3, 1), 4)).toEqual([5, 4, 3, 0]);
  });
});

describe('a base in a storm', () => {
  it('takes NIGHT_DOSE of it by lunar night, hour by hour at its own sun: a storm across sunset mixes', () => {
    const sunset = nextSunChange(0, 0, SUNRISE).at;
    const night = sunset + 2 * DAY;
    /** the dose a 6-hour storm from `t0` leaves, all told, and what it would be at the rates of the flows then */
    const run = (t0: number) => advanceLife(base(6, { storms: [[t0, t0 + 6 * H]] }), FULL, t0, t0 + 6 * H).dose.reduce((t, d) => t + d, 0);
    const rate = (sunUp: boolean) => {
      const f = lifeFlows(base(6), FULL, sunUp, true);
      return f.outside * DOSE_OUT + f.inside * DOSE_IN;
    };
    const healed = (6 * DOSE_HEAL * 6) / 24;
    expect(rate(false), 'some crew still at work by night').toBeGreaterThan(0);
    const d = run(day),
      n = run(night);
    expect(d).toBeGreaterThan(6 * rate(true) * (1 - DOSE_SPREAD) - healed - 1e-9);
    expect(n).toBeLessThanOrEqual(6 * rate(false) * NIGHT_DOSE * (1 + DOSE_SPREAD) + 1e-9);
    expect(n).toBeGreaterThanOrEqual(6 * rate(false) * NIGHT_DOSE * (1 - DOSE_SPREAD) - healed);
    // across sunset: three hours of day, three of night (to a step)
    // (each of the crew takes DOSE_SPREAD more or less: so does the sum, at most)
    const x = run(sunset - 3 * H);
    const step = LIFE_STEP_MS / H;
    const mixed = 3 * rate(true) + 3 * rate(false) * NIGHT_DOSE;
    expect(x).toBeLessThan((mixed + step * rate(true)) * (1 + DOSE_SPREAD));
    expect(x).toBeGreaterThan(mixed - step * rate(true) - healed);
  });

  it('has no storm outside its times', () => {
    expect(stormOn({ storms: [storm] }, storm[0] - 1)).toBe(false);
    expect(stormOn({ storms: [storm] }, storm[0])).toBe(true);
    expect(stormOn({ storms: [storm] }, storm[1])).toBe(false);
    expect(stormOn({}, storm[0])).toBe(false);
  });

  it('working through it: the miners take DOSE_OUT, the lab and plant DOSE_IN, the same people all along', () => {
    const b = base(6, { storms: [storm] });
    const r = advanceLife(b, FULL, storm[0] - H, storm[1] + H);
    const near = (d: number, rate: number, i: number) => {
      const all = 6 * rate * crewLuck(b, storm[0], i);
      expect(d).toBeLessThanOrEqual(all + 1e-9);
      expect(d).toBeGreaterThanOrEqual(all - (DOSE_HEAL * 8) / 24);
    };
    r.jobs.forEach((m, i) => (m < 0 ? expect(r.dose[i]).toBe(0) : near(r.dose[i], m === 2 ? DOSE_OUT : DOSE_IN, i)));
    expect(r.jobs.filter((m) => m === 2)).toHaveLength(3);
    expect(r.grounded).toBeNull();
  });

  it('each takes a bit more or less than the next at the same work, the same all through a storm, another in the next', () => {
    const next: [number, number] = [storm[1] + DAY, storm[1] + DAY + 6 * H];
    const b = base(6, { storms: [storm, next] });
    const luck = (at: number) => Array.from({ length: 200 }, (_, i) => crewLuck(b, at, i));
    const now = luck(storm[0]);
    now.forEach((x) => expect(Math.abs(x - 1)).toBeLessThanOrEqual(DOSE_SPREAD));
    expect(Math.max(...now) - Math.min(...now)).toBeGreaterThan(1.8 * DOSE_SPREAD);
    expect(now.reduce((t, x) => t + x, 0) / now.length).toBeCloseTo(1, 1);
    expect(luck(storm[1] - 1)).toEqual(now);
    expect(luck(next[0])).not.toEqual(now);
    expect(crewLuck(b, storm[1], 0), 'no storm').toBe(1);
  });

  it('a storm made stronger partway: twice the dose from then on, none of it before', () => {
    const half = storm[0] + 3 * H;
    const hit = { world: 'earth' as const, start: storm[0], end: storm[1] };
    const run = (hits: FlareHit[]) =>
      advanceLife(base(6, { storms: stormsOn([{ id: 1, at: 0, lon: 0, lat: 0, half: 9, hits }], 'earth') }), FULL, storm[0] - H, storm[1] + H).dose;
    const usual = run([hit]),
      strong = run([{ ...hit, strength: { by: 2, from: half } }]);
    usual.forEach((d, i) => {
      if (!d) return expect(strong[i]).toBe(0);
      const rate = d > 100 ? DOSE_OUT : DOSE_IN;
      expect(strong[i] - d).toBeCloseTo(3 * rate * crewLuck(base(6, { storms: [storm] }), storm[0], i), 6);
    });
    expect(run([{ ...hit, strength: { by: 2, from: storm[0] - H } }]).filter((d) => d > 500)).toHaveLength(3);
  });

  it('grounds the miners in their third storm, and no one takes over', () => {
    const storms = [0, 3, 6].map((d): [number, number] => [day + d * DAY, day + d * DAY + 6 * H]);
    const b = base(8, { storms });
    expect(advanceLife(b, FULL, day, storms[2][0]).grounded).toBeNull();
    const r = advanceLife(b, { ...FULL, water: 5000, oxygen: 1000, food: 5000 }, day, storms[2][1]);
    expect(groundedOf(r.dose)).toBe(3);
    expect(r.workers[2]).toBe(0);
    expect(r.dose.filter((d) => d === 0).length, 'the jobless took none').toBe(3);
  });

  it('crew living in a lander take DOSE_IN, the same ones all along', () => {
    const b = base(6, { storms: [storm], seats: 8 });
    const modules = b.modules.map((m) => (m.id === 'habitat' ? { ...m, on: false } : m));
    const r = advanceLife({ ...b, modules }, FULL, storm[0], storm[1]);
    r.dose.forEach((d) => expect(d).toBeGreaterThan(6 * DOSE_IN * (1 - DOSE_SPREAD) - DOSE_HEAL));
    r.dose.forEach((d) => expect(d).toBeLessThanOrEqual(6 * DOSE_IN * (1 + DOSE_SPREAD)));
  });

  it('a mine switched off in a storm: its crew take nothing, and keep their jobs', () => {
    const b = base(6, { storms: [storm] });
    const modules = b.modules.map((m) => (m.id === 'icemine' ? { ...m, on: false } : m));
    const r = advanceLife({ ...b, modules }, FULL, storm[0], storm[1]);
    expect(r.workers[2]).toBe(3);
    r.jobs.forEach((m, i) => m === 2 && expect(r.dose[i]).toBe(0));
  });

  it('sheltering: the mine stands still and its crew take nothing; no one cleans', () => {
    const b = base(6, { storms: [storm] }, 'shelter');
    const f = lifeFlows(b, FULL, true, true);
    expect(f.running).not.toContain(2);
    expect(f.outside).toBe(0);
    expect(f.inside).toBe(2);
    expect(f.cleaners).toBe(0);
    expect(lifeFlows(b, FULL, true, false).running).toContain(2);
    const r = advanceLife(b, FULL, storm[0], storm[1]);
    // (less what they heal meanwhile: at most everyone's DOSE_HEAL for 6 hours)
    const total = r.dose.reduce((t, d) => t + d, 0);
    expect(total).toBeLessThanOrEqual(6 * 2 * DOSE_IN);
    expect(total).toBeGreaterThanOrEqual(6 * 2 * DOSE_IN - (6 * DOSE_HEAL * 6) / 24);
    // (and it digs no water meanwhile)
    const worked = advanceLife(base(6, { storms: [storm] }), FULL, storm[0], storm[1]);
    expect(worked.stocks.water).toBeGreaterThan(r.stocks.water);
  });

  it('grounds crew over the limit: they stop work, and no one free takes over', () => {
    const b = base(8, { storms: [storm], dose: [DOSE_LIMIT - 5, 0, 0, 0, 0, 0, 0, 0], jobs: [2, 2, 2, 1, 3, -1, -1, -1] });
    const r = advanceLife(b, FULL, storm[0], storm[1]);
    expect(r.grounded).toBe(storm[0]);
    expect(groundedOf(r.dose)).toBe(1);
    expect(r.jobs).toEqual([-1, 2, 2, 1, 3, -1, -1, -1]);
    expect(r.workers[2]).toBe(2);
    const modules = b.modules.map((m, i) => ({ ...m, workers: r.workers[i] }));
    expect(lifeFlows({ ...b, modules, dose: r.dose }, FULL, true, false).idle, 'the free crew stay free till given work').toBe(3);
  });

  it('a mine short of its shift stops, and lets the rest of its crew go', () => {
    const b = base(8, { storms: [storm], dose: [DOSE_LIMIT - 5, 0, 0, 0, 0, 0, 0, 0], jobs: [2, 2, 2, 1, 3, -1, -1, -1] });
    const modules = [...b.modules];
    modules[2] = { ...newLifeModule('he3mine'), workers: 3 };
    for (let i = 0; i < 8; i++) modules.push(newLifeModule('solar'));
    const r = advanceLife({ ...b, modules }, FULL, storm[0], storm[1]);
    expect(r.jobs).toEqual([-1, -1, -1, 1, 3, -1, -1, -1]);
    expect(r.workers[2]).toBe(0);
    expect(r.dose[1], 'out one step only').toBeLessThan(DOSE_OUT);
  });

  it('comes out the same advanced in pieces as in one go', () => {
    // (one miner is grounded on the way)
    const b = base(6, { storms: [storm, [storm[1] + 2 * DAY, storm[1] + 2 * DAY + 6 * H]], dose: [200, 0, 0, 0, 0, 0], jobs: [2, 2, 2, 1, 3, -1] });
    const end = storm[1] + 4 * DAY;
    const whole = advanceLife(b, FULL, storm[0] - DAY, end);
    let s = FULL,
      t = storm[0] - DAY,
      dose = b.dose,
      jobs = b.jobs,
      modules = b.modules;
    for (let k = 1; k <= 41; k++) {
      const r = advanceLife({ ...b, dose, jobs, modules }, s, t, storm[0] - DAY + ((end - storm[0] + DAY) * k) / 41 + 777);
      s = r.stocks;
      t = r.at;
      dose = r.dose;
      jobs = r.jobs;
      modules = modules.map((m, i) => ({ ...m, workers: r.workers[i], dust: r.dust[i] }));
    }
    const last = advanceLife({ ...b, dose, jobs, modules }, s, t, end);
    expect(whole.grounded).not.toBeNull();
    expect(last.jobs).toEqual(whole.jobs);
    expect(last.workers).toEqual(whole.workers);
    last.dose.forEach((d, i) => expect(d).toBeCloseTo(whole.dose[i], 6));
  });

  it('a base in standby takes no dose', () => {
    const r = advanceLife(base(0, { storms: [storm] }), FULL, storm[0], storm[1]);
    expect(r.dose).toEqual([]);
    expect(LIFE_STEP_MS).toBeGreaterThan(0);
  });
});
