import { describe, expect, it } from 'vitest';
import { AHEAD, boot, parse, step, type Dir } from '../src/rovervm.ts';
import {
  GOAL_FAR,
  MARS_H,
  MARS_W,
  POLE_ROWS,
  goalsFor,
  goalsMet,
  groundAt,
  iceAt,
  inGoal,
  landable,
  marsGround,
  noProgress,
  shallowestOf,
  sunAt,
  sunPower,
  wrapX,
  type Heights,
  type MarsGoal,
  type MarsGoalKind,
} from '../src/marsground.ts';
import { ROVER_MEMORY, lightMs, roverKit, unlockedBy } from '../src/marsrover.ts';

/** Rolling ground: hills a few hundred metres high, a cliff at x = 4000. */
const hills: Heights = { at: (x, y) => Math.round(300 * Math.sin(x / 37) + 200 * Math.cos(y / 23) + (x >= 4000 && x < 4010 ? 2000 : 0)) };
const flat: Heights = { at: () => 0 };

describe('Mars ground', () => {
  it('is the same every time, and has rocks, sand and clear ground', () => {
    const n = { [AHEAD.clear]: 0, [AHEAD.rock]: 0, [AHEAD.sand]: 0, [AHEAD.edge]: 0 };
    for (let y = 1000; y < 1100; y++)
      for (let x = 100; x < 200; x++) {
        const g = groundAt(hills, x, y);
        expect(groundAt(hills, x, y)).toBe(g);
        n[g]++;
      }
    expect(n[AHEAD.clear]).toBeGreaterThan(6000);
    expect(n[AHEAD.rock]).toBeGreaterThan(300);
    expect(n[AHEAD.sand]).toBeGreaterThan(100);
    expect(n[AHEAD.edge]).toBe(0);
  });
  it('has more rocks on rough ground, more sand on smooth', () => {
    const rough: Heights = { at: (x, y) => ((x * 7 + y * 13) % 5) * 150 };
    const count = (h: Heights, what: number): number => {
      let k = 0;
      for (let x = 0; x < 200; x++) for (let y = 2000; y < 2050; y++) if (groundAt(h, x, y) === what) k++;
      return k;
    };
    expect(count(rough, AHEAD.rock)).toBeGreaterThan(count(flat, AHEAD.rock) * 2);
    expect(count(flat, AHEAD.sand)).toBeGreaterThan(count(rough, AHEAD.sand) * 2);
  });
  it('ends at the poles, wraps east and west', () => {
    expect(groundAt(flat, 10, POLE_ROWS - 1)).toBe(AHEAD.edge);
    expect(groundAt(flat, 10, MARS_H - POLE_ROWS)).toBe(AHEAD.edge);
    expect(groundAt(hills, -1, 2000)).toBe(groundAt(hills, MARS_W - 1, 2000));
    expect(wrapX(MARS_W + 3)).toBe(3);
  });
  it('has shallow ice near the poles, deep by the equator', () => {
    const mean = (y: number): number => {
      let s = 0;
      for (let x = 0; x < 100; x++) s += iceAt(flat, x, y);
      return s / 100;
    };
    const polar = mean(POLE_ROWS + 20),
      mid = mean(Math.round(MARS_H * 0.25)),
      equator = mean(MARS_H / 2);
    expect(polar).toBeLessThan(100);
    expect(mid).toBeGreaterThan(polar);
    expect(equator).toBeGreaterThan(1000);
    expect(iceAt(flat, 5, 2000)).toBe(iceAt(flat, 5, 2000));
  });
  it('charges by day, not at night', () => {
    // a day's charges at one place: some hours of sun, some of none, never more than the peak
    let day = 0,
      night = 0;
    for (let h = 0; h < 25; h++) {
      const ms = Date.UTC(2027, 0, 1) + h * 3_600_000;
      const p = sunPower(4000, 2048, ms);
      if (sunAt(4000, 2048, ms) > 0) day++;
      else {
        night++;
        expect(p).toBe(0);
      }
      expect(p).toBeLessThanOrEqual(30);
    }
    expect(day).toBeGreaterThan(8);
    expect(night).toBeGreaterThan(8);
  });
  it('reads a step too steep as the edge', () => {
    const cliff: Heights = { at: (x) => (x >= 4000 ? 2000 : 0) };
    const m = boot({ x: 3999, y: 2000, dir: 1 }, {}, 100);
    const g = marsGround(
      cliff,
      () => m,
      () => 0,
    );
    expect(g.at(4000, 2000)).toBe(AHEAD.edge);
    expect(g.at(3998, 2000)).toBe(groundAt(cliff, 3998, 2000));
    expect(step(parse('LOOK').program, m, g)).not.toBeNull();
    expect(m.regs.L).toBe(AHEAD.edge);
  });
});

describe('Landing goals', () => {
  const landing = { x: 1200, y: 1500 };
  const goals = goalsFor(hills, landing.x, landing.y);
  const far = (g: MarsGoal): number => Math.hypot(g.x - landing.x, g.y - landing.y);
  it('are the same for the same tile, and differ elsewhere', () => {
    expect(goalsFor(hills, landing.x, landing.y)).toEqual(goals);
    expect(goalsFor(hills, landing.x + 50, landing.y)).not.toEqual(goals);
  });
  it('lie as far off as they should, on clear ground, out of reach of a row of FWDs', () => {
    expect(goals.map((g) => g.kind).sort()).toEqual(['air', 'far', 'ice', 'photo', 'site']);
    for (const g of goals) {
      if (g.kind === 'air') continue;
      const [lo, hi] = GOAL_FAR[g.kind];
      expect(far(g)).toBeGreaterThan(lo - 10);
      expect(far(g)).toBeLessThan(hi + 10);
      expect(Math.abs(g.x - landing.x) + Math.abs(g.y - landing.y)).toBeGreaterThan(ROVER_MEMORY);
      for (let dy = 0; dy < g.h; dy++) for (let dx = 0; dx < g.w; dx++) expect(landable(hills, g.x + dx, g.y + dy)).toBe(true);
    }
    const photo = goals.find((g) => g.kind === 'photo')!;
    expect(photo.hill).toBeDefined();
    expect(photo.facing).toBeGreaterThanOrEqual(0);
  });
  it('are met by the right step', () => {
    const done = new Set<MarsGoalKind>();
    const p = noProgress();
    const met = (op: string, x: number, y: number, dir: Dir = 0, at = 0): MarsGoalKind[] => goalsMet(hills, goals, done, p, { op, x, y, dir, at });
    const g = (k: MarsGoalKind): MarsGoal => goals.find((x) => x.kind === k)!;
    // the flag: driven onto
    expect(met('FWD', g('far').x, g('far').y)).toEqual(['far']);
    expect(met('LFT', g('far').x, g('far').y)).toEqual([]);
    // the ice: only its shallowest tile
    const ice = g('ice'),
      best = shallowestOf(hills, ice);
    const other = [0, 1, 2].flatMap((dy) => [0, 1, 2].map((dx) => ({ x: ice.x + dx, y: ice.y + dy }))).find((t) => t.x !== best.x || t.y !== best.y)!;
    expect(met('DRL', other.x, other.y)).toEqual([]);
    expect(met('DRL', best.x, best.y)).toEqual(['ice']);
    // the site: all 16 tiles
    const site = g('site');
    let last: MarsGoalKind[] = [];
    for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) last = met('DRL', site.x + dx, site.y + dy);
    expect(last).toEqual(['site']);
    expect(inGoal(site, site.x + 4, site.y)).toBe(false);
    // the photo: from its place, facing the hill
    const photo = g('photo');
    expect(met('PIC', photo.x, photo.y, ((photo.facing! + 1) % 4) as Dir)).toEqual([]);
    expect(met('PIC', photo.x, photo.y, photo.facing!)).toEqual(['photo']);
    // air: one by day and one by night
    let t = Date.UTC(2027, 0, 1);
    while (sunAt(0, 0, t) <= 0) t += 600_000;
    expect(met('AIR', 0, 0, 0, t)).toEqual([]);
    expect(met('AIR', 0, 0, 0, t + 60_000)).toEqual([]);
    while (sunAt(0, 0, t) > 0) t += 600_000;
    expect(met('AIR', 0, 0, 0, t)).toEqual(['air']);
  });
});

describe('The rover', () => {
  it('drives, turns, drills, takes photos and air samples from the start, and runs what else the yard taught it', () => {
    const none = roverKit([]);
    expect([...none.ops].sort()).toEqual(['AIR', 'DRL', 'FWD', 'LFT', 'PIC', 'RGT']);
    expect(none.regs.size).toBe(0);
    expect(parse('FWD; LFT; RGT; DRL; PIC; AIR', none).error).toBe(-1);
    expect(parse('FWD; @A; JMP @A', none).error).toBe(1);
    expect(parse('BCK', none).error).toBe(0);
    const kit = roverKit([1, 2, 3]);
    expect(parse('@A; FWD; DRL; PIC; AIR; JMP @A', kit).error).toBe(-1);
    expect(parse('LOOK', kit).error).toBe(0);
    expect(unlockedBy('JMP')).toBe(3);
    expect(unlockedBy('LOOK')).toBe(6);
    expect(unlockedBy('WAIT')).toBe(10);
  });
  it('is a few minutes of light away', () => {
    const ms = lightMs(Date.UTC(2026, 11, 18));
    expect(ms).toBeGreaterThan(3 * 60_000);
    expect(ms).toBeLessThan(23 * 60_000);
  });
});
