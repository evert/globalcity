// An asteroid's way in space and the rockets to it (docs/asteroid.md): pushed off, it passes the Earth when it would have
// hit, and goes on out past Neptune in one smooth line; a rocket's place and its ground meet as the flight arrives.
import { describe, it, expect } from 'vitest';
import {
  ASTEROID_EDGE_AU,
  ASTEROID_MISS_KM,
  ASTEROID_OUT_MS,
  ASTEROID_WARN_MS,
  AU_KM,
  EARTH_KM,
  MOON_R_KM,
  asteroidPath,
  asteroidTrip,
  bodyAt,
  orbitAt,
  orbitPlan,
  type AsteroidInfo,
  type FlightInfo,
} from '@globalcity/shared';
import { ROCK_KM, hitPoint, itHits, rockFrame, rockGround, unpushed } from '../src/rockflight.ts';
import { bakeRock, rockRadius } from '../src/rockmap.ts';

const DAY = 86_400_000,
  T0 = Date.UTC(2026, 11, 24);
const same = (t: number): number => t;
const len = (v: readonly number[]): number => Math.hypot(v[0], v[1], v[2]);
const sub = (a: readonly number[], b: readonly number[]): number[] => a.map((v, i) => v - b[i]);
/** One found at `foundAt`, pushed off at share `push` of its warning. */
function rock(o: { x?: number; y?: number; foundAt?: number; warn?: number; push?: number; out?: number } = {}): AsteroidInfo {
  const { x = 9000, y = 3000, foundAt = T0, warn = ASTEROID_WARN_MS, push = 0.6, out = ASTEROID_OUT_MS } = o,
    hitsAt = foundAt + warn;
  return {
    id: 1,
    foundAt,
    hitsAt,
    lastAt: hitsAt - 1,
    x,
    y,
    ownerId: 'a',
    city: 'Alfa',
    need: 1,
    hits: [],
    end: 'missed',
    pushedAt: foundAt + warn * push,
    goneAt: hitsAt + out,
  };
}
/** where it is, and where from the Earth */
const at = (a: AsteroidInfo) => {
  const p = asteroidPath(a);
  return { sun: (t: number) => p.at(t, bodyAt('earth', t)), earth: (t: number) => sub(p.at(t, bodyAt('earth', t)), bodyAt('earth', t)) };
};

describe('an asteroid pushed off its way', () => {
  const some = [
    rock(),
    rock({ x: 2000, y: 1500, foundAt: T0 + 5.3 * DAY, push: 0.5 }),
    rock({ x: 14000, y: 6000, foundAt: T0 + 170.4 * DAY, push: 0.95 }),
    rock({ warn: 8 * 60_000, push: 0.5, out: (ASTEROID_OUT_MS * 10) / 5000 }),
  ];

  it('is nearest the Earth when it would have hit, and well clear of it', () => {
    for (const a of some) {
      const w = at(a);
      expect(len(w.earth(a.hitsAt))).toBeCloseTo(ASTEROID_MISS_KM, 0);
      expect(len(at({ ...a, end: undefined, pushedAt: undefined, goneAt: undefined }).earth(a.hitsAt)), 'as it would have').toBeCloseTo(EARTH_KM, 0);
      for (let k = 0; k <= 400; k++) {
        const t = a.pushedAt! + (a.hitsAt - a.pushedAt!) * (k / 200);
        expect(len(w.earth(t))).toBeGreaterThan(ASTEROID_MISS_KM - 1);
      }
    }
  });

  it('never goes near the Moon, wherever that is', () => {
    let least = Infinity;
    for (let d = 0; d < 29; d++)
      for (const [x, y] of [
        [1000, 2500],
        [9000, 4000],
      ]) {
        const a = rock({ x, y, foundAt: T0 + d * DAY, push: 0.3 }),
          w = at(a);
        for (let k = 0; k <= 150; k++) {
          const t = a.pushedAt! + ((a.hitsAt + DAY - a.pushedAt!) * k) / 150;
          least = Math.min(least, len(sub(w.sun(t), bodyAt('moon', t))));
        }
      }
    expect(least).toBeGreaterThan(MOON_R_KM * 10);
  });

  it('bends off and goes on without a jump, in place or speed', () => {
    for (const a of some) {
      const w = at(a),
        turned = a.hitsAt + (a.goneAt! - a.hitsAt) * 0.05,
        dt = (a.hitsAt - a.foundAt) / 20_000,
        speed = (t: number, by: number): number[] => sub(w.earth(t + by), w.earth(t)).map((v) => v / by);
      for (const t of [a.pushedAt!, a.hitsAt, turned]) {
        const before = speed(t, -dt),
          after = speed(t, dt);
        expect(len(sub(after, before)) / len(before), `at ${(t - a.foundAt) / (a.hitsAt - a.foundAt)}`).toBeLessThan(0.02);
      }
    }
  });

  it('goes out past Neptune, further all the time once past the sun, and about as far each day', () => {
    for (const a of some) {
      const w = at(a),
        far = (u: number): number => len(w.sun(a.hitsAt + (a.goneAt! - a.hitsAt) * u)) / AU_KM;
      expect(far(1)).toBeCloseTo(ASTEROID_EDGE_AU, 3);
      expect(far(1)).toBeGreaterThan(30.4); // (as far as Neptune ever is)
      for (let k = 0; k < 100; k++) expect(far(k / 100), 'never close to the sun').toBeGreaterThan(0.6);
      for (let k = 6; k < 100; k++) expect(far((k + 1) / 100)).toBeGreaterThan(far(k / 100));
      expect((far(1) - far(0.9)) / (far(0.5) - far(0.4))).toBeCloseTo(1, 1);
    }
  });

  it('is where it is whoever asks, and whenever: its numbers and the time alone', () => {
    const a = some[0],
      t = a.hitsAt + 9 * DAY;
    expect(at(JSON.parse(JSON.stringify(a)) as AsteroidInfo).sun(t)).toEqual(at(a).sun(t));
  });
});

describe('a rocket to an asteroid', () => {
  it('is on its ground as it gets there: any warning, any launch', () => {
    for (const warn of [4 * 60_000, 8 * 60_000, 15 * 60_000, DAY / 2, ASTEROID_WARN_MS])
      for (const share of [0.02, 0.3, 0.6, 0.85]) {
        const a: AsteroidInfo = { ...rock({ warn }), end: undefined, pushedAt: undefined, goneAt: undefined };
        const launchAt = a.foundAt + warn * share,
          arriveAt = launchAt + asteroidTrip(a, launchAt)!;
        const f = { id: 'f', kind: 'asteroid', launchAt, arriveAt, leaveAt: null, endAt: null, rock: 1 } as unknown as FlightInfo;
        const plan = orbitPlan(f, [0, 1, 0], [1, 0, 0], null, null),
          way = unpushed(a, same);
        plan.meet = hitPoint(f, plan, way, same);
        // (as the space view draws them: the rock by its path, hit or not)
        for (const now of [a, { ...a, end: 'missed', pushedAt: arriveAt, goneAt: a.hitsAt + ASTEROID_OUT_MS } as AsteroidInfo]) {
          const gap = sub(orbitAt(f, plan, arriveAt).pos, asteroidPath(now).near(arriveAt)),
            d = len(gap);
          expect(d, 'on its ground').toBeLessThanOrEqual(ROCK_KM);
          expect(d, 'not in its middle').toBeGreaterThan(ROCK_KM * 0.45);
          expect(d).toBeCloseTo(
            rockGround(
              gap.map((v) => v / d),
              arriveAt,
            ),
            6,
          );
        }
        // (and closing in till then)
        const near = (t: number): number => len(sub(orbitAt(f, plan, t).pos, way.near(t)));
        expect(near(arriveAt - 1000)).toBeGreaterThan(near(arriveAt - 500));
        expect(near(arriveAt - 500)).toBeGreaterThan(near(arriveAt));
      }
  });

  it('hits it unless that was pushed off before', () => {
    const a = rock(),
      f = { arriveAt: a.pushedAt! };
    expect(itHits(f, a), 'the one that pushed it').toBe(true);
    expect(itHits({ arriveAt: a.pushedAt! - 1 }, a)).toBe(true);
    expect(itHits({ arriveAt: a.pushedAt! + 1 }, a)).toBe(false);
    expect(itHits(f, undefined)).toBe(false);
  });
});

describe('its shape', () => {
  it('fits in its ball, everywhere, and faces outwards', () => {
    const work = bakeRock(128);
    let r = work.next();
    while (!r.done) r = work.next();
    const [{ w, h, px }] = r.value;
    let least = 1,
      most = 0;
    for (let i = 0; i < w * h; i++) {
      least = Math.min(least, px[i * 4 + 3]);
      most = Math.max(most, px[i * 4 + 3]);
    }
    expect(most).toBeLessThanOrEqual(1);
    expect(most).toBeGreaterThan(0.85);
    expect(least).toBeGreaterThan(0.4);
    expect(rockRadius(1, 0, 0)).toBeGreaterThan(rockRadius(0, 0, 1));
    expect(r.value.at(-1)).toMatchObject({ w: 1, h: 1 });
  });
  it('turns about its own axis', () => {
    const F = rockFrame(12_345);
    for (const i of [0, 3, 6]) expect(len(F.slice(i, i + 3))).toBeCloseTo(1, 9);
    expect(F.slice(3, 6)).toEqual(rockFrame().slice(3, 6));
  });
});
