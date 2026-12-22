// Dust on a Moon base's solar arrays (lunardust.ts) and what it does to the base's life (lunarlife.ts).
import { describe, it, expect } from 'vitest';
import {
  BLAST_REACH,
  DUST_MAX,
  LIFE_STEP_MS,
  advanceLife,
  blasted,
  dustLook,
  dustTrouble,
  lifeCaps,
  lifeFlows,
  mineDust,
  moveDust,
  newLifeModule,
  nextSunChange,
  tilesApart,
  toClean,
  type LifeBase,
  type LifeModule,
  type ModuleId,
} from '../src/index.ts';

const DAY = 86_400_000;
const PLACE = { lat: 5, lon: 20 };
const SUNRISE = (() => {
  let c = nextSunChange(PLACE.lat, PLACE.lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(PLACE.lat, PLACE.lon, c.at);
  return c.at;
})();
/** The lab, the mines and the garage: off at night here, as their mayor would set them (they'd run on by default). */
const DAY_ONLY: readonly ModuleId[] = ['lab', 'icemine', 'he3mine', 'garage'];
const mod = (id: ModuleId, o: Partial<LifeModule> = {}): LifeModule => ({ ...newLifeModule(id), ...(DAY_ONLY.includes(id) ? { night: false } : {}), ...o });
const arrays = (n: number, dust?: number): LifeModule[] => Array.from({ length: n }, () => mod('solar', dust === undefined ? {} : { dust }));
/** 12 crew, `free` of them with no job: 2 habitats, 2 fuel cell plants, a bay, a lab, an ice mine and `n` arrays. */
const base = (free: number, n = 8, dust?: number): LifeBase => ({
  ...PLACE,
  crew: 12,
  seats: 12,
  modules: [
    ...[mod('habitat'), mod('habitat'), mod('fuelcell', { workers: 1 }), mod('fuelcell', { workers: 1 })],
    ...[mod('hydroponics', { workers: 3, night: false }), mod('icemine', { workers: 3 }), mod('lab', { workers: 3 })],
    ...(free ? [] : [mod('garage', { workers: 1 })]),
    ...arrays(n, dust),
  ],
});
const full = (b: LifeBase) => ({ ...lifeCaps(b.modules), food: 2000, he3: 0 });
const dustOf = (b: LifeBase, dust: number[]) => dust.filter((_, i) => b.modules[i].id === 'solar');

describe('dust on the solar arrays', () => {
  it('gathers about 1% a day, slower as it builds up, never to the cap', () => {
    const after = (days: number) => {
      const d = [0];
      for (let i = 0; i < days * 144; i++) moveDust(d, 1 / 6, 0);
      return d[0];
    };
    expect(after(1)).toBeCloseTo(0.0099, 4);
    expect(after(7)).toBeCloseTo(0.064, 3);
    expect(after(30)).toBeCloseTo(0.211, 3);
    expect(after(365)).toBeLessThanOrEqual(DUST_MAX);
    expect(after(365)).toBeGreaterThan(0.39);
  });
  it('is thrown by landings: the most beside the pad, nothing from 8 tiles, twice as far without a pad', () => {
    expect([0, 2, 4, 6, 8, 30].map((t) => +blasted(0, t, true).toFixed(4))).toEqual([0.1, 0.075, 0.05, 0.025, 0, 0]);
    expect([0, 8, 16].map((t) => +blasted(0, t, false).toFixed(4))).toEqual([0.1, 0.05, 0]);
    expect(blasted(0.2, 0, true)).toBeCloseTo(0.25, 9);
    expect(blasted(0.2, 9, true)).toBe(0.2);
    let d = 0;
    for (let i = 0; i < 500; i++) d = blasted(d, 0, true);
    expect(d).toBeLessThanOrEqual(DUST_MAX);
    const pad = { x: 10, y: 10, w: 4, h: 4 };
    expect(tilesApart(pad, { x: 14, y: 11, w: 2, h: 2 })).toBe(0);
    expect(tilesApart(pad, { x: 22, y: 11, w: 2, h: 2 })).toBe(BLAST_REACH);
    expect(tilesApart(pad, { x: 5, y: 2, w: 2, h: 2 })).toBe(6);
  });
  it('is thrown by helium 3 mines at work: the most beside one, nothing from 8 tiles', () => {
    expect([0, 4, 8, 20].map((t) => +mineDust(t).toFixed(4))).toEqual([0.03, 0.015, 0, 0]);
    const b = base(0, 12);
    const at = b.modules.length;
    const run = (mine: Partial<LifeModule>) => {
      const modules = b.modules.map((m, i) => (i === at - 1 ? { ...m, mines: [{ mine: at, dust: mineDust(0) }] } : m));
      // (nobody free to clean)
      const c = { ...b, crew: 12 + (mine.workers ?? 3), modules: [...modules, mod('he3mine', { workers: 3, night: true, ...mine })] };
      const r = advanceLife(c, full(c), SUNRISE, SUNRISE + DAY / 4);
      return dustOf(c, r.dust);
    };
    // (only the last array is in its reach)
    const [far, near] = run({}).slice(-2);
    expect(far).toBeCloseTo(0.0025, 4);
    expect(near).toBeCloseTo(0.01, 3);
    for (const idle of [{ on: false }, { workers: 2 }]) {
      const [a, c] = run(idle).slice(-2);
      expect(c).toBe(a);
    }
  });
  it('looks clean, dusty, then very dusty', () => {
    expect([0, 0.049, 0.05, 0.19, 0.2, 0.4].map(dustLook)).toEqual([0, 0, 1, 1, 2, 2]);
  });
  it('is cleaned an array at a time: the dustiest, the first of equals, and that one till it’s done', () => {
    expect(toClean([0, 0, 0])).toBe(-1);
    expect(toClean([0.1, 0.2, 0.2])).toBe(1);
    expect(toClean([0.1, 0.2, 0.2], 0)).toBe(0);
    expect(toClean([0, 0.2, 0.2], 0)).toBe(1);
    const d = [0.06, 0.1, 0.1, 0.05];
    const seen: number[] = [];
    let k = -1;
    for (let i = 0; i < 12 * 144; i++) {
      k = moveDust(d, 1 / 6, 1, k);
      if (Math.max(...d) > 0.01 && seen.at(-1) !== k) seen.push(k);
    }
    // (none left half done; after that none gets to 1% again)
    expect(seen).toEqual([1, 2, 0, 3]);
    expect(Math.max(...d)).toBeLessThan(0.001);
  });
});

describe('a base and its dust', () => {
  it('takes its share of the power, by day', () => {
    const b = base(0, 8, 0.25);
    expect(lifeFlows(b, full(b), true).solarKw).toBeCloseTo(60, 9);
    expect(lifeFlows(b, full(b), false).solarKw).toBe(0);
  });
  it('is cleaned by the crew with a home and no job only', () => {
    const idle = (b: LifeBase, sun = true) => lifeFlows(b, full(b), sun).idle;
    expect(idle(base(1))).toBe(1);
    expect(idle(base(0))).toBe(0);
    // (work that stands still for the night is still a job)
    expect(idle(base(0), false)).toBe(0);
    // (no habitat: everyone lives in the landers)
    const homeless = { ...base(1), modules: arrays(8, 0.2) };
    expect(idle(homeless)).toBe(0);
    // (one habitat's power gone: ten housed, with eleven jobs)
    const b = base(1);
    const one = { ...b, modules: b.modules.map((m, i) => (i === 0 ? { ...m, grid: 9 } : m)) };
    expect(idle(one)).toBe(0);
    const go = (c: LifeBase) => dustOf(c, advanceLife(c, full(c), SUNRISE, SUNRISE + 0.625 * DAY).dust).reduce((t, d) => t + d, 0);
    const all = 8 * 0.2;
    expect(go(base(0, 8, 0.2))).toBeGreaterThan(all);
    // (15 hours: one cleans 40 points, two 80, and 8 arrays at 20% gather about 3)
    const one15 = go(base(1, 8, 0.2));
    expect(all - one15).toBeGreaterThan(0.3);
    expect(all - one15).toBeLessThan(0.4);
    const two = { ...base(1, 8, 0.2), crew: 13 };
    expect(one15 - go(two)).toBeGreaterThan(0.35);
  });
  it('keeps 64 arrays clean with one free, for good', () => {
    const b = base(1, 64);
    const r = advanceLife(b, full(b), SUNRISE, SUNRISE + 60 * DAY);
    expect(r.ranOut).toBeNull();
    expect(Math.max(...r.dust)).toBeLessThan(0.001);
  });
  it('comes out the same in one go and in pieces, dust, work and all', () => {
    const b = base(1, 10, 0.12);
    const to = SUNRISE + 25 * DAY;
    const once = advanceLife(b, full(b), SUNRISE, to);
    for (const step of [LIFE_STEP_MS, 7 * LIFE_STEP_MS, 5 * DAY]) {
      let c = b,
        s = full(b),
        t = SUNRISE;
      while (t < to) {
        const r = advanceLife(c, s, t, Math.min(to, t + step));
        // (as the server keeps it: through JSON)
        const kept = JSON.parse(JSON.stringify(r)) as typeof r;
        c = { ...c, modules: c.modules.map((m, i) => (m.id === 'solar' ? { ...m, dust: kept.dust[i] } : m)), cleaning: kept.cleaning };
        s = kept.stocks as typeof s;
        t = r.at;
      }
      expect(s).toEqual(once.stocks);
      expect(c.modules.map((m) => m.dust ?? 0)).toEqual(once.dust);
      expect(c.cleaning).toBe(once.cleaning);
    }
    expect(
      b.modules.every((m) => m.id !== 'solar' || m.dust === 0.12),
      'the base given is left alone',
    ).toBe(true);
  });
  it('leaves a base in standby as it is', () => {
    const b = { ...base(0, 3, 0.1), crew: 0 };
    expect(dustOf(b, advanceLife(b, full(b), SUNRISE, SUNRISE + 9 * DAY).dust)).toEqual([0.1, 0.1, 0.1]);
  });
  it('is known ahead as what brings the trouble, for the news to a mayor who’s away', () => {
    const b = base(0, 8, 0.36);
    const low = { ...full(b), hydrogen: 100, oxygen: 1200 };
    const at = dustTrouble(b, low, SUNRISE)!;
    expect(at).not.toBeNull();
    // (the simulation, step by step, gets there then)
    const before = advanceLife(b, low, SUNRISE, at),
      after = advanceLife(b, low, SUNRISE, at + LIFE_STEP_MS);
    expect(before.lander).toBeNull();
    expect(after.lander).toBe(at);
    // (clean, or with crew to clean it, the base gets through)
    expect(dustTrouble(base(0), low, SUNRISE)).toBeNull();
    expect(dustTrouble({ ...base(1, 8, 0.36), crew: 15 }, low, SUNRISE)).toBeNull();
    // (trouble that clean arrays have too isn't the dust's)
    const hungry = { ...low, food: 60 };
    expect(dustTrouble(b, hungry, SUNRISE)).toBeNull();
  });
});
