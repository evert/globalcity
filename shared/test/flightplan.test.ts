// Flight plans (flightplan.ts): the Moon base landers' way out and home, from the spaceport to the Moon where it is
// when they get there, and from the Moon to the splashdown spot where it is when they come down. Checked for many
// launch times (the Moon all round its orbit), spaceports, splashdown spots and flight speeds: the way is unbroken,
// the craft is always on the path drawn, its ends are right, and it bends smoothly with no loops.
import { describe, it, expect } from 'vitest';
import {
  missionHours,
  EARTH_KM,
  FLIGHT_H,
  HOME_H,
  LUNAR_ORBIT_KM,
  MOON_R_KM,
  PARKING_ORBIT_KM,
  FLIGHT_MS,
  HOME_MS,
  arcPoint,
  lunarAt,
  lunarCoastPath,
  lunarCoasting,
  lunarEntry,
  lunarPlan,
  lunarPole,
  lunarTime,
  makeTrack,
  moonFromEarthKm,
  trackAt,
  trackPath,
  type LunarPlan,
} from '../src/index.ts';

type V = readonly number[];
const sub = (a: V, b: V): number[] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V): number[] => a.map((v) => v / len(a));
const cross = (a: V, b: V): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const P = [0, 1, 0]; // (the Earth's pole: skyUnit's y)
const clock = (t: number): number => t;
const moon = (t: number): number[] => moonFromEarthKm(t);

/** A repeatable stream of numbers in [0, 1). */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const randomUnit = (r: () => number): number[] => {
  const z = 2 * r() - 1,
    a = 2 * Math.PI * r();
  return [Math.sqrt(1 - z * z) * Math.cos(a), z, Math.sqrt(1 - z * z) * Math.sin(a)];
};

/** The turn (degrees) at each inner point of a path, skipping points closer than `minKm` to the last. */
function turns(path: readonly V[], minKm = 1): number[] {
  const pts: V[] = [];
  for (const p of path) if (!pts.length || len(sub(p, pts[pts.length - 1])) > minKm) pts.push(p);
  const out: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = sub(pts[i], pts[i - 1]),
      b = sub(pts[i + 1], pts[i]);
    out.push((Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b))))) * 180) / Math.PI);
  }
  return out;
}
/** How far `p` is from the nearest segment of `path`. */
function offPath(p: V, path: readonly V[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      ab = sub(path[i], a),
      k = Math.max(0, Math.min(1, dot(sub(p, a), ab) / Math.max(1e-9, dot(ab, ab))));
    best = Math.min(best, len(sub(p, [a[0] + ab[0] * k, a[1] + ab[1] * k, a[2] + ab[2] * k])));
  }
  return best;
}

const OUTWARD = { from: { on: 'earth' }, to: { on: 'moon' } } as const,
  HOMEWARD = { from: { on: 'moon' }, to: { on: 'earth' } } as const;
interface Case {
  plan: LunarPlan;
  launchAt: number;
  arriveAt: number;
  speed: number;
  pad: number[] | null;
  splash: number[] | null;
  site: number[] | null;
}
/** Flights out and home at many times, places and speeds (the edge cases among them: a spaceport or a splashdown spot
 *  right under the Moon or opposite it, none known). */
function cases(home: boolean): Case[] {
  const r = rng(home ? 7 : 3);
  const out: Case[] = [];
  const year = Date.UTC(2026, 0, 1);
  for (let i = 0; i < 60; i++) {
    const speed = [1, 10, 2000][i % 3];
    const launchAt = Math.round(year + r() * 365 * 86_400_000);
    const arriveAt = launchAt + Math.round((home ? HOME_MS : FLIGHT_MS) / speed);
    let spot: number[] | null = randomUnit(r);
    // (when it matters: the Moon at the coast's Moon end)
    const tMoon = launchAt + ((home ? FLIGHT_H.land - FLIGHT_H.loi : FLIGHT_H.loi) * (arriveAt - launchAt)) / (home ? HOME_H : FLIGHT_H.land);
    const m = norm(moon(tMoon));
    if (i % 10 === 4) spot = m;
    if (i % 10 === 5) spot = m.map((v) => -v);
    if (i % 10 === 6) spot = norm(m.map((v, k) => v + [1e-5, 0, 0][k]));
    if (i % 10 === 7) spot = null;
    const pad = home ? null : spot,
      splash = home ? spot : null;
    // (two in three with a landing spot: anywhere on the Moon)
    const site = i % 3 === 2 ? null : randomUnit(r);
    out.push({
      plan: lunarPlan({ launchAt, arriveAt, ...(home ? HOMEWARD : OUTWARD) }, { pole: P, pad, splash, site, clock }),
      launchAt,
      arriveAt,
      speed,
      pad,
      splash,
      site,
    });
  }
  return out;
}

/** Where the craft of case `c` is at server time `t`, and its flight hour then. */
const craftAt = (c: Case, t: number): { h: number; p: number[] } => {
  const h = missionHours({ ...c, from: c.plan.from, to: c.plan.to }, t);
  return { h, p: lunarAt(c.plan, h, moon(t)) };
};

describe('the arc', () => {
  it('goes from one end to the other, level at both, sweeping round evenly', () => {
    const a = { e1: [1, 0, 0], e2: [0, 1, 0], n: [0, 0, 1], r0: 7000, r1: 380_000, sweep: Math.PI, z0: 0, z1: 1000 };
    expect(len(sub(arcPoint(a, 0), [7000, 0, 0]))).toBeLessThan(1e-6);
    expect(len(sub(arcPoint(a, 1), [-380_000, 0, 1000]))).toBeLessThan(1e-6);
    const r = (s: number): number => Math.hypot(arcPoint(a, s)[0], arcPoint(a, s)[1]);
    // (level at the ends: hardly moving out over the last thousandth, against the last tenth)
    expect(r(0.001) - r(0)).toBeLessThan(1);
    expect((r(1) - r(0.999)) / 0.001).toBeLessThan((r(1) - r(0.99)) / 0.01 / 5);
    for (let s = 0.01; s <= 1; s += 0.01) expect(r(s)).toBeGreaterThan(r(s - 0.01));
  });
});

describe('a track', () => {
  // a straight way past a world moving across it
  const pts = Array.from({ length: 101 }, (_, i) => [i * 10, 0, 0]);
  const t = pts.map((_, i) => 1000 + i * 10);
  const world = (tt: number): number[] => [1000, (tt - 2000) * 0.5, 0];
  const w = pts.map((_, i) => Math.max(0, (i - 50) / 50));
  const tr = makeTrack(pts, t, [{ w, at: world }]);
  it('arrives where the world is when the craft gets there, and leaves where it was', () => {
    expect(len(sub(trackAt(tr, 2000), world(2000)))).toBeLessThan(1e-9);
    expect(len(sub(trackAt(tr, 1000), [0, 0, 0]))).toBeLessThan(1e-9);
    // half way along it has half the world's move by then
    expect(trackAt(tr, 1800)[1]).toBeCloseTo(((1800 - 2000) * 0.5 * 30) / 50, 6);
  });
  it('draws the way through the craft, flown and ahead, and moves the way flown on with the world it reached', () => {
    const v = trackPath(tr, 1500, [world(1500)]);
    expect(v.flown[v.flown.length - 1]).toEqual(v.ahead[0]);
    expect(len(sub(v.ahead[0], trackAt(tr, 1500)))).toBeLessThan(1e-9);
    const after = trackPath(tr, 2500, [world(2500)]);
    expect(after.ahead).toEqual([]);
    expect(len(sub(after.flown[after.flown.length - 1], world(2500)))).toBeLessThan(1e-9);
  });
});

for (const home of [false, true]) {
  describe(home ? 'a lander flying home' : 'a lander flying out', () => {
    const all = cases(home);

    it(home ? 'lifts off from the Moon and splashes down at its spot' : 'lifts off from its spaceport and lands on the Moon', () => {
      for (const c of all) {
        const start = craftAt(c, c.launchAt).p,
          end = craftAt(c, c.arriveAt).p;
        if (home) {
          expect(Math.abs(len(sub(start, moon(c.launchAt))) - MOON_R_KM)).toBeLessThan(1);
          expect(Math.abs(len(end) - EARTH_KM)).toBeLessThan(1);
          if (c.site) expect(len(sub(norm(sub(start, moon(c.launchAt))), c.site)) * MOON_R_KM).toBeLessThan(1);
          if (c.splash) expect(len(sub(norm(end), c.splash)) * EARTH_KM).toBeLessThan(5);
        } else {
          expect(Math.abs(len(start) - EARTH_KM)).toBeLessThan(1);
          if (c.pad) expect(len(sub(norm(start), c.pad)) * EARTH_KM).toBeLessThan(1);
          expect(Math.abs(len(sub(end, moon(c.arriveAt))) - MOON_R_KM)).toBeLessThan(1);
          if (c.site) expect(len(sub(norm(sub(end, moon(c.arriveAt))), c.site)) * MOON_R_KM).toBeLessThan(1);
        }
      }
    });

    it('meets the Moon where it is when it gets there, 111 km up in its orbit', () => {
      for (const c of all) {
        const t = home ? lunarTime(c.plan, FLIGHT_H.land - FLIGHT_H.loi) : lunarTime(c.plan, FLIGHT_H.loi);
        expect(Math.abs(len(sub(craftAt(c, t).p, moon(t))) - LUNAR_ORBIT_KM)).toBeLessThan(1);
        expect(Math.abs(len(sub(craftAt(c, t + 1).p, moon(t + 1))) - LUNAR_ORBIT_KM)).toBeLessThan(20);
        expect(Math.abs(len(sub(craftAt(c, t - 1).p, moon(t - 1))) - LUNAR_ORBIT_KM)).toBeLessThan(20);
      }
    });

    it('turns its pole steadily, always square to its way round the Moon there', () => {
      for (const c of all) {
        let last = lunarPole(c.plan, 0);
        for (let h = 0.1; h < FLIGHT_H.land - 3; h += 0.1) {
          const p = lunarPole(c.plan, h);
          expect(dot(p, last)).toBeGreaterThan(0.998);
          last = p;
        }
        const h = home ? 2 : FLIGHT_H.descent - 1;
        const t = lunarTime(c.plan, h);
        const a = sub(lunarAt(c.plan, h, moon(t)), moon(t)),
          b = sub(lunarAt(c.plan, h + 0.05, moon(t)), moon(t));
        expect(dot(norm(cross(a, b)), lunarPole(c.plan, h))).toBeGreaterThan(0.9999);
      }
    });

    it('never jumps: from one moment to the next no faster than its fastest burn', () => {
      for (const c of all) {
        const n = 4000,
          dt = (c.arriveAt - c.launchAt) / n;
        let last = craftAt(c, c.launchAt).p;
        for (let i = 1; i <= n; i++) {
          const p = craftAt(c, c.launchAt + i * dt).p;
          // km/s at the real pace, the Moon's own pace (~1 km/s, at the sky's) on top
          const kmS = len(sub(p, last)) / ((dt / 1000) * c.speed);
          expect(kmS).toBeLessThan(12.5 + 1.1 * c.speed);
          last = p;
        }
      }
    });

    it('stays above the ground and the air till it comes down', () => {
      for (const c of all) {
        const n = 2000;
        for (let i = 0; i <= n; i++) {
          const t = c.launchAt + ((c.arriveAt - c.launchAt) * i) / n;
          const { h, p } = craftAt(c, t);
          if (home && lunarEntry(c.plan, h)) continue;
          if (!home && h < FLIGHT_H.tli) continue;
          expect(len(p)).toBeGreaterThan(PARKING_ORBIT_KM - 1);
          expect(len(sub(p, moon(t)))).toBeGreaterThan(MOON_R_KM - 1);
        }
      }
    });

    it('is always on the path drawn, which never jumps as time goes by', () => {
      for (const c of all) {
        for (let k = 1; k < 40; k++) {
          const t = c.launchAt + ((c.arriveAt - c.launchAt) * k) / 40;
          const { h, p } = craftAt(c, t);
          if (!lunarCoasting(c.plan, h)) continue;
          const v = lunarCoastPath(c.plan, t, moon(t));
          expect(len(sub(v.ahead[0], p))).toBeLessThan(1e-6);
          expect(len(sub(v.flown[v.flown.length - 1], p))).toBeLessThan(1e-6);
          // and the points drawn either side hug the way itself
          const without = [...v.flown.slice(0, -1), ...v.ahead.slice(1)];
          expect(offPath(p, without)).toBeLessThan(0.002 * len(p) + 30);
          // a second later every point is where it was, near enough
          const t2 = t + 1000,
            v2 = lunarCoastPath(c.plan, t2, moon(t2));
          const w2 = [...v2.flown.slice(0, -1), ...v2.ahead.slice(1)];
          expect(w2.length).toBe(without.length);
          for (let i = 0; i < w2.length; i++) expect(len(sub(w2[i], without[i]))).toBeLessThan(2);
        }
        // in lunar orbit, the way flown still leads into it, where the Moon is now
        const tOrbit = home ? c.launchAt + 1 : lunarTime(c.plan, FLIGHT_H.descent);
        const v = lunarCoastPath(c.plan, tOrbit, moon(tOrbit)),
          end = home ? v.ahead[0] : v.flown[v.flown.length - 1];
        expect(Math.abs(len(sub(end, moon(tOrbit))) - LUNAR_ORBIT_KM)).toBeLessThan(1);
      }
    });

    it('bends smoothly, with no loops: going round the Earth one way, out (or in) all the way', () => {
      for (const c of all)
        for (const h of [1, 5, 30, 60, 74, 78]) {
          const t = lunarTime(c.plan, h);
          const v = lunarCoastPath(c.plan, t, moon(t));
          const path = [...v.flown.slice(0, -1), ...v.ahead.slice(1)];
          const most = Math.max(...turns(path));
          expect(most).toBeLessThan(8);
          // round the Earth, the angle about the flight's pole only grows (till the Moon's pull takes over)
          const pole = c.plan.pole;
          let lastA = -Infinity,
            lastR = home ? Infinity : 0;
          const x0 = norm(path[0].map((x, k) => x - dot(path[0], pole) * pole[k])),
            y0 = cross(pole, x0);
          let wound = 0,
            prev = 0;
          for (const p of path) {
            if (len(sub(p, moon(t))) < 70_000) continue;
            let a = Math.atan2(dot(p, y0), dot(p, x0));
            while (a < prev - Math.PI) a += 2 * Math.PI;
            prev = a;
            wound = a;
            // (a hair back far out at the real pace, where the Moon's own way round carries what is near it)
            expect(a).toBeGreaterThanOrEqual(lastA - (c.speed < 10 ? 0.01 : 1e-9));
            lastA = a;
            const r = len(p);
            if (home) expect(r).toBeLessThanOrEqual(lastR + 1);
            else expect(r).toBeGreaterThanOrEqual(lastR - 1);
            lastR = r;
          }
          expect(wound).toBeLessThan(2 * Math.PI);
        }
    });

    if (home)
      it('comes down on the same way round as it came in, straight on into the air', () => {
        for (const c of all) {
          const coastEnd = FLIGHT_H.land - FLIGHT_H.tli;
          const a = lunarAt(c.plan, coastEnd - 0.003, [0, 0, 0]),
            b = lunarAt(c.plan, coastEnd, [0, 0, 0]),
            e = lunarAt(c.plan, coastEnd + 0.003, [0, 0, 0]);
          const u = norm(sub(b, a)),
            w = norm(sub(e, b));
          expect((Math.acos(Math.min(1, dot(u, w))) * 180) / Math.PI).toBeLessThan(5);
          // and the way down goes about as far round as the capsule goes at the coast's speed, slowing in the air
          const entry = lunarEntry(c.plan, coastEnd)!;
          expect(Math.acos(dot(norm(entry.from), entry.to))).toBeLessThan((32 * Math.PI) / 180);
        }
      });
  });
}
