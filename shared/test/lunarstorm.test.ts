// A Moon base in a solar storm (lunarlife.ts, flares.ts; docs/solar-storms.md): the dose, sheltering, grounding, healing.
import { describe, it, expect } from 'vitest';
import {
  advanceLife,
  doseFor,
  DOSE_HEAL,
  DOSE_IN,
  DOSE_LIMIT,
  DOSE_OUT,
  groundedOf,
  lifeFlows,
  LIFE_STEP_MS,
  NIGHT_DOSE,
  newLifeModule,
  nextSunChange,
  NO_STOCKS,
  stepDose,
  stormOn,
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
  it('goes to the crew with the least first, outside then inside; the grounded last', () => {
    const d = [100, 0, 700, 50];
    stepDose(d, 1, 1, 1);
    // (the one with none outside, the next inside; the grounded one untouched; everyone below the limit heals a little)
    const heal = DOSE_HEAL / 24;
    expect(d[1]).toBeCloseTo(DOSE_OUT - heal);
    expect(d[3]).toBeCloseTo(50 + DOSE_IN - heal);
    expect(d[0]).toBeCloseTo(100 - heal);
    expect(d[2]).toBe(700);
  });
  it('heals by DOSE_HEAL a day, down to 0, but not while grounded', () => {
    const d = [5, 30, DOSE_LIMIT + 1];
    for (let h = 0; h < 48; h++) stepDose(d, 0, 0, 1);
    expect(d[0]).toBe(0);
    expect(d[1]).toBeCloseTo(30 - 2 * DOSE_HEAL);
    expect(d[2]).toBe(DOSE_LIMIT + 1);
  });
  it('as many as the crew: those who leave take the most, those who come start at 0', () => {
    expect(doseFor([300, 650, 10], 2)).toEqual([10, 300]);
    expect(doseFor([300], 3)).toEqual([0, 0, 300]);
    expect(doseFor(undefined, 2)).toEqual([0, 0]);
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
    expect(d).toBeGreaterThan(6 * rate(true) - healed - 1e-9);
    expect(n).toBeLessThanOrEqual(6 * rate(false) * NIGHT_DOSE + 1e-9);
    expect(n).toBeGreaterThanOrEqual(6 * rate(false) * NIGHT_DOSE - healed);
    // across sunset: three hours of day, three of night (to a step)
    const x = run(sunset - 3 * H);
    const step = LIFE_STEP_MS / H;
    const mixed = 3 * rate(true) + 3 * rate(false) * NIGHT_DOSE;
    expect(x).toBeLessThan(mixed + step * rate(true));
    expect(x).toBeGreaterThan(mixed - step * rate(true) - healed);
  });

  it('has no storm outside its times', () => {
    expect(stormOn({ storms: [storm] }, storm[0] - 1)).toBe(false);
    expect(stormOn({ storms: [storm] }, storm[0])).toBe(true);
    expect(stormOn({ storms: [storm] }, storm[1])).toBe(false);
    expect(stormOn({}, storm[0])).toBe(false);
  });

  it('working through it: the miners take DOSE_OUT, the lab and plant DOSE_IN, shared round the crew', () => {
    const r = advanceLife(base(6, { storms: [storm] }), FULL, storm[0] - H, storm[1] + H);
    const total = r.dose.reduce((t, d) => t + d, 0);
    // (less what they heal meanwhile: at most everyone's DOSE_HEAL for 8 hours)
    expect(total).toBeLessThanOrEqual(6 * (3 * DOSE_OUT + 2 * DOSE_IN));
    expect(total).toBeGreaterThanOrEqual(6 * (3 * DOSE_OUT + 2 * DOSE_IN) - (6 * DOSE_HEAL * 8) / 24);
    // (the outside work rotates: everyone has some, close together)
    expect(Math.max(...r.dose) - Math.min(...r.dose)).toBeLessThan(DOSE_OUT);
    expect(r.grounded).toBeNull();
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

  it('grounds crew over the limit: they stop work, and the mine short of its shift stops', () => {
    // (four crew near the limit, two at 0: the miners rotate onto the high ones once the low ones catch up)
    const b = base(5, { storms: [storm], dose: [DOSE_LIMIT - 5, DOSE_LIMIT - 5, DOSE_LIMIT - 5, 0, 0] });
    const r = advanceLife(b, FULL, storm[0], storm[1]);
    expect(r.grounded).not.toBeNull();
    expect(groundedOf(r.dose)).toBeGreaterThan(0);
    const after = lifeFlows({ ...b, dose: r.dose }, FULL, true, false);
    expect(after.grounded).toBe(groundedOf(r.dose));
    // (5 crew less the grounded can't fill the plant, the mine's 3 and the lab)
    expect(after.workers.reduce((t, w) => t + w, 0)).toBeLessThanOrEqual(5 - after.grounded);
    expect(after.idle).toBe(0);
  });

  it('comes out the same advanced in pieces as in one go', () => {
    const b = base(6, { storms: [storm, [storm[1] + 2 * DAY, storm[1] + 2 * DAY + 6 * H]] });
    const end = storm[1] + 4 * DAY;
    const whole = advanceLife(b, FULL, storm[0] - DAY, end);
    let s = FULL,
      t = storm[0] - DAY,
      dose: number[] | undefined;
    for (let k = 1; k <= 41; k++) {
      const r = advanceLife({ ...b, dose }, s, t, storm[0] - DAY + ((end - storm[0] + DAY) * k) / 41 + 777);
      s = r.stocks;
      t = r.at;
      dose = r.dose;
    }
    const last = advanceLife({ ...b, dose }, s, t, end);
    // (who is who doesn't matter: the doses, as a set)
    const sorted = (d: number[]) => [...d].sort((p, q) => p - q);
    sorted(last.dose).forEach((d, i) => expect(d).toBeCloseTo(sorted(whole.dose)[i], 6));
  });

  it('a base in standby takes no dose', () => {
    const r = advanceLife(base(0, { storms: [storm] }), FULL, storm[0], storm[1]);
    expect(r.dose).toEqual([]);
    expect(LIFE_STEP_MS).toBeGreaterThan(0);
  });
});
