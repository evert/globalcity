import { describe, expect, it } from 'vitest';
import { AHEAD, boot, parse, step, type Dir } from '../src/rovervm.ts';
import {
  AIR_APART,
  AIR_SAMPLES,
  GOAL_FAR,
  MARS_H,
  MARS_TILE_KM,
  MARS_W,
  POLE_ROWS,
  SITE_NEAR,
  airAt,
  daylightH,
  goalsFor,
  goalsMet,
  groundShare,
  hillHeight,
  groundAt,
  heatShieldAt,
  iceAt,
  inGoal,
  landable,
  landingGoals,
  landingWhy,
  marsApart,
  marsPlaces,
  reachable,
  steep,
  offMap,
  marsGround,
  noProgress,
  sunAt,
  sunPower,
  wrapX,
  type Heights,
  type MarsGoal,
  type MarsGoalKind,
  type MarsPlace,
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
    expect(n[AHEAD.rock]).toBeGreaterThan(80);
    expect(n[AHEAD.sand]).toBeGreaterThan(20);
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
  const goals = goalsFor(hills, landing.x, landing.y)!;
  const far = (g: MarsGoal): number => Math.hypot(g.x - landing.x, g.y - landing.y);
  it('are the same for the same tile, and differ elsewhere', () => {
    expect(goalsFor(hills, landing.x, landing.y)).toEqual(goals);
    expect(goalsFor(hills, landing.x + 50, landing.y)).not.toEqual(goals);
  });
  it('lie as far off as they should, on clear ground, out of reach of a row of FWDs', () => {
    expect(goals.map((g) => g.kind).sort()).toEqual(['air', 'photo', 'shield', 'site']);
    for (const g of goals) {
      if (g.kind === 'air') continue;
      for (let dy = 0; dy < g.h; dy++) for (let dx = 0; dx < g.w; dx++) expect(landable(hills, g.x + dx, g.y + dy)).toBe(true);
      if (g.kind === 'site') continue;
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
  it('put the base site where it lands: with the landing tile in it, or a few tiles off; none with no room', () => {
    // (on clear ground, with the landing tile in it; a rock or two by it: the nearest clear 4x4 within SITE_NEAR)
    let holds = 0,
      refused = 0;
    for (let k = 0; k < 200; k++) {
      const x = 1300 + k * 17,
        y = 1600;
      if (!landable(hills, x, y)) continue;
      const g = landingGoals(hills, x, y);
      if (!g) {
        refused++;
        continue;
      }
      if (
        inGoal(
          g.find((q) => q.kind === 'site')!,
          x,
          y,
        )
      )
        holds++;
      const s = g.find((q) => q.kind === 'site')!;
      expect(Math.max(s.x - x, x - (s.x + 3), 0)).toBeLessThanOrEqual(SITE_NEAR);
      expect(Math.max(s.y - y, y - (s.y + 3), 0)).toBeLessThanOrEqual(SITE_NEAR);
      for (const o of g)
        if (o !== s && o.kind !== 'air') for (let dy = 0; dy < o.h; dy++) for (let dx = 0; dx < o.w; dx++) expect(inGoal(s, o.x + dx, o.y + dy)).toBe(false);
    }
    expect(holds).toBeGreaterThan(3);
    expect(refused).toBeGreaterThan(0);
    // (a hollow 3 tiles across, cliffs round it: no room for a base)
    const x = [2000, 2001, 2002, 2003, 2004, 2005].find((q) => landable(flat, q, 2000))!;
    const hollow: Heights = { at: (qx, qy) => (Math.max(Math.abs(qx - x), Math.abs(qy - 2000)) <= 1 ? 0 : 3000) };
    expect(landable(hollow, x, 2000)).toBe(true);
    expect(landingGoals(hollow, x, 2000)).toBeNull();
  });
  it('are met by the right step', () => {
    const done = new Set<MarsGoalKind>();
    const p = noProgress();
    const met = (op: string, x: number, y: number, dir: Dir = 0, at = 0): MarsGoalKind[] => goalsMet(hills, goals, done, p, { op, x, y, dir, at });
    const g = (k: MarsGoalKind): MarsGoal => goals.find((x) => x.kind === k)!;
    // the heat shield: a photo from a tile beside it, facing it
    const sh = g('shield');
    expect(met('PIC', sh.x, sh.y, 0)).toEqual([]);
    expect(met('PIC', sh.x - 1, sh.y, 3)).toEqual([]);
    expect(met('FWD', sh.x - 1, sh.y, 1)).toEqual([]);
    expect(met('PIC', sh.x - 1, sh.y, 1)).toEqual(['shield']);
    // (a rover landed before Dec 19 keeps its long drive: the flag, driven onto)
    const flag: MarsGoal = { kind: 'far', x: 50, y: 1500, w: 1, h: 1 };
    expect(goalsMet(hills, [flag], done, p, { op: 'FWD', x: 50, y: 1500, dir: 1, at: 0 })).toEqual(['far']);
    expect(goalsMet(hills, [flag], done, p, { op: 'LFT', x: 50, y: 1500, dir: 1, at: 0 })).toEqual([]);
    // the site: all 25 tiles (5x5, a landing pad's size: Dec 22)
    const site = g('site');
    expect([site.w, site.h]).toEqual([5, 5]);
    let last: MarsGoalKind[] = [];
    for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) last = met('DRL', site.x + dx, site.y + dy);
    expect(last).toEqual(['site']);
    expect(inGoal(site, site.x + 5, site.y)).toBe(false);
    // (a site of before, 4x4: all 16)
    const old: MarsGoal = { ...site, w: 4, h: 4 },
      q = { site: 0, air: [] as [number, number][] };
    for (let dy = 0; dy < 4; dy++)
      for (let dx = 0; dx < 4; dx++) last = goalsMet(hills, [old], new Set(), q, { op: 'DRL', x: old.x + dx, y: old.y + dy, dir: 1, at: 0 });
    expect(last).toEqual(['site']);
    // the photo: from its place, facing the hill
    const photo = g('photo');
    expect(met('PIC', photo.x, photo.y, ((photo.facing! + 1) % 4) as Dir)).toEqual([]);
    expect(met('PIC', photo.x, photo.y, photo.facing!)).toEqual(['photo']);
    // air: AIR_SAMPLES samples, each AIR_APART from every one counted before (x wrapping), day or night alike
    const y = 1500;
    expect(met('AIR', 5, y)).toEqual([]);
    expect(p.air.length).toBe(1);
    expect(met('AIR', 5 + AIR_APART - 1, y)).toEqual([]);
    expect(met('AIR', MARS_W - 9, y + 3)).toEqual([]); // (wrapped round: 14 tiles west, 3 south)
    expect(p.air.length).toBe(1);
    expect(met('AIR', 5 + AIR_APART, y, 0, 1)).toEqual([]);
    expect(met('AIR', 5 + AIR_APART, y + AIR_APART - 1)).toEqual([]);
    expect(p.air.length).toBe(2);
    expect(met('AIR', 5 - AIR_APART, y)).toEqual(['air']);
    expect(p.air).toEqual([
      [5, y],
      [5 + AIR_APART, y],
      [MARS_W + 5 - AIR_APART, y],
    ]);
    expect(AIR_SAMPLES).toBe(3);
  });
});

describe('Dead ends', () => {
  /** Every tile reachable from (x, y) by the rover's moves, filled over the whole map band (no bound, a Set). */
  const fill = (h: Heights, x: number, y: number, r: number): Set<number> => {
    const seen = new Set([x * 8192 + y]),
      q = [[x, y]];
    while (q.length) {
      const [ax, ay] = q.pop()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const bx = wrapX(ax + dx),
          by = ay + dy;
        const key = bx * 8192 + by;
        if (Math.abs(bx - x) > r || Math.abs(by - y) > r || offMap(by) || seen.has(key) || steep(h, ax, ay, bx, by)) continue;
        seen.add(key);
        q.push([bx, by]);
      }
    }
    return seen;
  };
  /** A plain with a cliff-walled pocket 20 tiles across round (2000, 2000). */
  const pocket: Heights = {
    at: (x, y) => {
      const d = Math.max(Math.abs(x - 2000), Math.abs(y - 2000));
      return d === 10 ? 3000 : 0;
    },
  };
  it('refuses a landing walled in, takes one on an open plain', () => {
    expect(landable(pocket, 2000, 2000)).toBe(true);
    expect(reachable(pocket, 2000, 2000).size).toBe(19 * 19);
    expect(landingGoals(pocket, 2000, 2000)).toBeNull();
    expect(landingGoals(flat, 2000, 2000)?.length).toBe(4);
    expect(landingGoals(flat, 2000, 2000, [])?.length).toBe(4);
    // (outside the pocket, the same plain is open)
    expect(landingGoals(pocket, 2100, 2000)?.length).toBe(4);
  });
  it('puts every goal where the rover can drive to', () => {
    // canyons: walls a cliff high across the hills, with gaps
    const canyons: Heights = {
      at: (x, y) => hills.at(x, y) + ((x % 40 === 0 && y % 50 > 6) || (y % 35 === 0 && x % 45 > 8) ? 2500 : 0),
    };
    let accepted = 0,
      refused = 0;
    for (let k = 0; k < 24; k++) {
      const x = 1000 + k * 37,
        y = 1400 + ((k * 53) % 300);
      if (!landable(canyons, x, y)) continue;
      const goals = landingGoals(canyons, x, y);
      if (!goals) {
        refused++;
        continue;
      }
      accepted++;
      const can = fill(canyons, x, y, 150);
      for (const g of goals) {
        if (g.kind === 'air') continue;
        for (let dy = 0; dy < g.h; dy++) for (let dx = 0; dx < g.w; dx++) expect(can.has(wrapX(g.x + dx) * 8192 + g.y + dy)).toBe(true);
        if (g.hill) expect(can.has(g.hill.x * 8192 + g.hill.y)).toBe(true);
      }
    }
    expect(accepted).toBeGreaterThan(5);
    expect(accepted + refused).toBeGreaterThan(10);
  });
  it('is quick enough for every pick', () => {
    const t0 = performance.now();
    for (let k = 0; k < 10; k++) landingGoals(hills, 1200 + k * 11, 1500);
    expect((performance.now() - t0) / 10).toBeLessThan(50);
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
    // (no level has Wait since Battery was dropped, Dec 21: the panel doesn't list it as locked)
    expect(unlockedBy('WAIT')).toBe(0);
  });
  it('is a few minutes of light away', () => {
    const ms = lightMs(Date.UTC(2026, 11, 18));
    expect(ms).toBeGreaterThan(3 * 60_000);
    expect(ms).toBeLessThan(23 * 60_000);
  });
});

describe('Survey readings', () => {
  const T = Date.UTC(2027, 2, 1, 6);
  it('reads the air: thinner up high, the same at the same place and time', () => {
    const low: Heights = { at: () => -4000 },
      high: Heights = { at: () => 8000 };
    const a = airAt(low, 3000, 2000, T);
    expect(airAt(low, 3000, 2000, T)).toEqual(a);
    expect(a.pa).toBeGreaterThan(800);
    expect(airAt(high, 3000, 2000, T).pa).toBeLessThan(400);
    expect(a.c).toBeGreaterThan(-130);
    expect(a.c).toBeLessThan(40);
    expect(a.dust).toBeGreaterThanOrEqual(0.3);
    expect(a.dust).toBeLessThanOrEqual(1.2);
  });
  it('counts the hours of sun over a sol: about half at the equator, none in polar night', () => {
    const eq = daylightH(3000, MARS_H / 2, T);
    expect(eq).toBeGreaterThan(9);
    expect(eq).toBeLessThan(16);
    const north = daylightH(3000, POLE_ROWS + 2, T),
      south = daylightH(3000, MARS_H - POLE_ROWS - 3, T);
    expect(Math.min(north, south)).toBeLessThan(eq);
  });
  it('measures the ground surveyed and the hill', () => {
    const flat: Heights = { at: () => 0 };
    const goals = goalsFor(flat, 2000, 2000)!;
    expect(groundShare(flat, 2000, 2000, goals)).toEqual(expect.objectContaining({ rock: expect.any(Number), sand: expect.any(Number) }));
    const hilly: Heights = { at: (x, y) => ((x * 7 + y * 13) % 11) * 40 };
    const at = [3000, 3010, 3020, 3030, 3040].find((x) => goalsFor(hilly, x, 2000))!;
    const g = goalsFor(hilly, at, 2000)!.find((q) => q.kind === 'photo')!;
    expect(hillHeight(hilly, g)).toBe(hilly.at(g.hill!.x, g.hill!.y) - hilly.at(g.x, g.y));
  });
});

describe('A drive with a reason', () => {
  /** A crater 12 tiles round (its middle at cx, cy): a floor 900 m down, a rim 300 m up, walls no step too steep. */
  const R = 12;
  const crater = (cx: number, cy: number, base: Heights = flat): Heights => ({
    at: (x, y) => {
      const d = Math.hypot(x - cx, y - cy) / R;
      const v = d < 0.6 ? -900 : d < 1 ? -900 + 1200 * ((d - 0.6) / 0.4) : d < 1.6 ? 300 * (1 - (d - 1) / 0.6) : 0;
      return Math.round(v) + base.at(x, y);
    },
  });
  /** A dry channel from x 1900 east to 2040 along y 2000, 3 tiles wide, 400 m deep, its floor falling 8 m a tile. */
  const channel = (base: Heights = flat): Heights => ({
    at: (x, y) => base.at(x, y) + (x >= 1900 && x <= 2040 && Math.abs(y - 2000) <= 1 ? -400 - 8 * (x - 1900) : 0),
  });
  const places: MarsPlace[] = [
    { name: 'Testa', kind: 'crater', x: 2000, y: 2000, km: 2 * R * MARS_TILE_KM },
    { name: 'Test Vallis', kind: 'vallis', x: 1970, y: 2000, km: 140 * MARS_TILE_KM },
  ];
  const near = (g: MarsGoal, x: number, y: number): number => marsApart(g.x, g.y, x, y);

  it('reads the craters and valleys of places.json', () => {
    const rows: [string, number, number, number, string][] = [
      ['Gusev', 8090, 2378, 500_070, 'Crater'],
      ['Nirgal Vallis', 3147, 2688, 3_721_000, 'Vallis'],
      ['Olympus Mons', 1, 2, 3, 'Mons'],
    ];
    const got = marsPlaces(rows);
    expect(got.map((q) => [q.name, q.kind])).toEqual([
      ['Gusev', 'crater'],
      ['Nirgal Vallis', 'vallis'],
    ]);
    expect(got[0].km).toBeCloseTo(158, 0);
    expect(got[1].km).toBeCloseTo(610, 0);
  });
  it('photographs into a crater from its rim, named when it has a name, found in the heights when not', () => {
    const h = crater(2000, 2000);
    const x = 2050,
      y = 2000;
    const goals = landingGoals(h, x, y, places)!;
    const rim = goals.find((g) => g.kind === 'rim')!;
    expect(rim.name).toBe('Testa');
    expect(goals.some((g) => g.kind === 'shield')).toBe(false);
    // (on the rim, nearest the landing, in range, facing the middle)
    expect(near(rim, 2000, 2000)).toBeGreaterThan(R * 0.6);
    expect(near(rim, 2000, 2000)).toBeLessThan(R * 1.4);
    expect(near(rim, x, y)).toBeGreaterThanOrEqual(GOAL_FAR.rim[0]);
    expect(near(rim, x, y)).toBeLessThanOrEqual(GOAL_FAR.rim[1]);
    expect(rim.facing).toBe(3);
    expect(rim.depthM).toBeGreaterThan(1000);
    expect(reachable(h, x, y).has(rim.x, rim.y)).toBe(true);
    expect(landable(h, rim.x, rim.y)).toBe(true);
    // (a photo from there facing in; not facing away)
    const p = noProgress();
    expect(goalsMet(h, goals, new Set(), p, { op: 'PIC', x: rim.x, y: rim.y, dir: 1, at: 0 })).toEqual([]);
    expect(goalsMet(h, goals, new Set(), p, { op: 'PIC', x: rim.x, y: rim.y, dir: rim.facing!, at: 0 })).toEqual(['rim']);
    // unnamed: the same bowl, found in the heights
    const plain = landingGoals(h, x, y, [])!.find((g) => g.kind === 'rim')!;
    expect(plain.name).toBeUndefined();
    expect(near(plain, 2000, 2000)).toBeLessThan(R * 1.5);
    // too close to drive to (inside it), or too far: none
    expect(landingGoals(crater(2000 + 200, 2000), x, y, places)!.some((g) => g.kind === 'rim')).toBe(false);
  });
  it('drills where an old riverbed ends, downhill', () => {
    const h = channel();
    const x = 1960,
      y = 2025;
    const goals = landingGoals(h, x, y, places)!;
    const river = goals.find((g) => g.kind === 'river')!;
    expect(river.name).toBe('Test Vallis');
    expect(Math.abs(river.y - 2000)).toBeLessThanOrEqual(1);
    // (its low end: as far east as it goes in range, clear and in reach)
    const d = near(river, x, y);
    expect(d).toBeGreaterThanOrEqual(GOAL_FAR.river[0]);
    expect(d).toBeLessThanOrEqual(GOAL_FAR.river[1]);
    expect(river.x).toBeGreaterThan(x);
    expect(d).toBeGreaterThan(GOAL_FAR.river[1] - 3);
    expect(reachable(h, x, y).has(river.x, river.y)).toBe(true);
    expect(landable(h, river.x, river.y)).toBe(true);
    const p = noProgress();
    expect(goalsMet(h, goals, new Set(), p, { op: 'DRL', x: river.x - 3, y: river.y, dir: 1, at: 0 })).toEqual([]);
    expect(goalsMet(h, goals, new Set(), p, { op: 'DRL', x: river.x, y: river.y, dir: 1, at: 0 })).toEqual(['river']);
    // unnamed without the names
    expect(landingGoals(h, x, y, [])!.find((g) => g.kind === 'river')!.name).toBeUndefined();
    // a crater and a riverbed both in range: the riverbed alone
    const both = landingGoals(crater(2000, 2080, h), x, y + 20, places)!;
    expect(both.filter((g) => g.kind === 'rim' || g.kind === 'river').map((g) => g.kind)).toEqual(['river']);
  });
  it('falls back on the heat shield with neither in range', () => {
    for (const [hh, x, y] of [
      [flat, 3000, 2000],
      [hills, 1200, 1500],
      [crater(2000, 2000), 2300, 2000],
    ] as const) {
      const goals = landingGoals(hh, x, y, places)!;
      expect(goals.some((g) => g.kind === 'rim' || g.kind === 'river')).toBe(false);
      const sh = goals.find((g) => g.kind === 'shield')!;
      const reach = reachable(hh, x, y);
      expect(reach.has(sh.x, sh.y)).toBe(true);
      expect([0, 1, 2, 3].some((k) => reach.has(sh.x + [0, 1, 0, -1][k], sh.y + [-1, 0, 1, 0][k]))).toBe(true);
      expect(near(sh, x, y)).toBeGreaterThan(GOAL_FAR.shield[0] - 10);
      expect(near(sh, x, y)).toBeLessThan(GOAL_FAR.shield[1] + 10);
    }
  });
  it('drops the heat shield on clear ground, never a rock or sand, the same for everyone', () => {
    // (rocky ground: up to 30% rocks; many landings on it)
    const rocky: Heights = { at: (x, y) => hills.at(x, y) + ((x * 7 + y * 13) % 5) * 40 };
    let n = 0,
      beside = 0;
    for (let k = 0; k < 60; k++) {
      const x = 1200 + k * 11,
        y = 1450 + ((k * 17) % 120);
      if (!landable(rocky, x, y)) continue;
      const s = heatShieldAt(rocky, x, y);
      if (!s) continue;
      n++;
      expect(groundAt(rocky, s.x, s.y), `${x},${y}`).toBe(AHEAD.clear);
      expect(heatShieldAt(rocky, x, y)).toEqual(s);
      if ([0, 1, 2, 3].some((d) => groundAt(rocky, s.x + [0, 1, 0, -1][d], s.y + [-1, 0, 1, 0][d]) === AHEAD.rock)) beside++;
    }
    expect(n).toBeGreaterThan(20);
    // (rocks there are all round: some shields lie beside one, none on one)
    expect(beside).toBeGreaterThan(0);
  });
  it('are the same for the same tile', () => {
    const h = crater(2000, 2080, channel());
    for (const [x, y] of [
      [1960, 2025],
      [2050, 2000],
      [3000, 2000],
    ])
      expect(landingGoals(h, x, y, places)).toEqual(landingGoals(h, x, y, places));
    expect(landingGoals(h, 1960, 2025, places)).not.toEqual(landingGoals(h, 1990, 2025, places));
  });
  it('puts each found goal where the rover can drive to, on rough ground too', () => {
    const rough: Heights = { at: (x, y) => hills.at(x, y) + crater(1300, 1500).at(x, y) + channel().at(x - 600, y + 500) };
    let found = 0;
    for (let k = 0; k < 20; k++) {
      const x = 1240 + k * 7,
        y = 1460 + ((k * 13) % 90);
      const goals = landingGoals(rough, x, y, places);
      if (!goals) continue;
      const reach = reachable(rough, x, y);
      for (const g of goals.filter((q) => q.kind === 'rim' || q.kind === 'river' || q.kind === 'shield')) {
        found++;
        expect(reach.has(g.x, g.y)).toBe(true);
      }
    }
    expect(found).toBeGreaterThan(5);
  });

  it("says why a rover can't land, and nothing where it can", () => {
    const seen = new Set<string>();
    for (const h of [flat, hills])
      for (let k = 0; k < 150; k++) {
        const x = 100 + ((k * 97) % 7000),
          y = k < 10 ? k : 300 + ((k * 61) % 3400);
        const why = landingWhy(h, x, y);
        expect(why === null, `${x},${y}`).toBe(landingGoals(h, x, y) !== null);
        if (why) seen.add(why);
      }
    expect(seen.has('pole')).toBe(true);
    expect(seen.has('rock') || seen.has('sand')).toBe(true);
  });
});
