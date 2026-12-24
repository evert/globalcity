// The way to another planet (planetflight.ts): a flight climbs from its spaceport to a parking orbit, leaves from there
// and crosses to the planet round the sun. It arrives in its orbit round the planet, where it then stays. A smooth way,
// with no loops, at any time of year and any speed.
import { describe, it, expect } from 'vitest';
import {
  AU_KM,
  EARTH_KM,
  PLANET_ORBIT,
  MISSIONS,
  MISSION_SPEED,
  PARK_ALT_KM,
  RESEARCH_BODIES,
  earthAt,
  flightMsAt,
  planetAt,
  planetOf,
  cruiseStart,
  cruiseView,
  planetProbeAt,
  planetTransfer,
  orbitAt,
  orbitPlan,
  orbitTurn,
  orbitSeed,
  type FlightInfo,
  type PlanetKind,
  tripOf,
} from '../src/index.ts';

const len = (v: readonly number[]): number => Math.hypot(v[0], v[1], v[2]);
const sub = (a: readonly number[], b: readonly number[]): number[] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const clock = (t: number): number => t;
const P = [0, 1, 0];
const pad = [0.5, 0.6, Math.sqrt(1 - 0.25 - 0.36)];

describe('how long it takes', () => {
  const days = (iso: string): number => flightMsAt('mars', Date.parse(iso)) / 86_400_000 / MISSION_SPEED;
  it('goes with how far Mars is at launch; the other missions always take the same', () => {
    expect(days('2026-12-15T15:00:00Z')).toBeCloseTo(3, 1);
    expect(days('2027-02-19T00:00:00Z')).toBeCloseTo(1.9, 1);
    expect(days('2028-05-11T00:00:00Z')).toBeCloseTo(6.9, 1);
    for (const k of ['probe', 'comms', 'lander'] as const) expect(flightMsAt(k, Date.parse('2028-05-11'))).toBe(MISSIONS[k].flightMs);
  });
});

for (const kind of ['mars', 'venusprobe', 'venus'] as const) {
  const planet = planetOf(kind);
  const aboutR = kind === 'mars' ? [0.95, 1.7] : [0.68, 1.05];
  for (const [speed, launchAt] of [
    [1, Date.UTC(2026, 11, 14)],
    [10, Date.UTC(2026, 11, 14)],
    [10, Date.UTC(2027, 1, 19)], // (Mars at its closest)
    [10, Date.UTC(2028, 4, 11)], // (and its furthest, behind the sun)
    [2000, Date.UTC(2026, 11, 14)],
  ]) {
    describe(`to ${kind} at ${speed}x, ${new Date(launchAt).toISOString().slice(0, 10)}`, () => {
      const f: FlightInfo & { kind: PlanetKind } = {
        id: 'mars-1',
        kind,
        ...tripOf(kind),
        ownerId: 'o',
        cityName: 'KeyTown',
        mayor: 'Mayor',
        color: '#f00',
        crew: 0,
        launchAt,
        arriveAt: launchAt + flightMsAt(kind, launchAt) / speed,
        leaveAt: null,
        endAt: null,
      };
      const plan = orbitPlan(f, P, pad);
      const tr = planetTransfer(f, plan, clock);
      const t0 = cruiseStart(f);

      it('climbs to its parking orbit, and leaves from there', () => {
        expect(len(orbitAt(f, plan, f.launchAt).pos)).toBeCloseTo(EARTH_KM, 3);
        expect(len(orbitAt(f, plan, t0).pos)).toBeCloseTo(EARTH_KM + PARK_ALT_KM, 3);
        const start = planetProbeAt(tr, t0, clock);
        expect(len(sub(start, earthAt(t0)))).toBeCloseTo(EARTH_KM + PARK_ALT_KM, 0);
      });

      it('arrives in its orbit round the planet, and stays in it', () => {
        for (const t of [f.arriveAt - 1, f.arriveAt, f.arriveAt + 3_600_000, f.arriveAt + 30 * 86_400_000]) {
          expect(Math.abs(len(sub(planetProbeAt(tr, t, clock), planetAt(planet, t))) - PLANET_ORBIT[kind].orbitKm)).toBeLessThan(50);
        }
      });

      it('goes round the sun between the two orbits, moving on smoothly', () => {
        let last = planetProbeAt(tr, t0, clock);
        const step = (f.arriveAt - t0) / 400;
        let most = 0;
        for (let i = 1; i <= 400; i++) {
          const p = planetProbeAt(tr, t0 + step * i, clock);
          const r = len(p) / AU_KM;
          expect(r).toBeGreaterThan(aboutR[0]);
          expect(r).toBeLessThan(aboutR[1]);
          most = Math.max(most, len(sub(p, last)));
          last = p;
        }
        // (no jumps: each step a small part of the way)
        expect(most).toBeLessThan(Math.max(len(sub(planetAt(planet, f.arriveAt), earthAt(t0))), AU_KM / 2) / 20);
      });

      it('draws its path from where the Earth was as it left to where Mars will be, through the craft', () => {
        const now = t0 + (f.arriveAt - t0) * 0.3;
        const v = cruiseView(tr, now, earthAt(now), clock);
        expect(len(sub(v.at, planetProbeAt(tr, now, clock)))).toBeLessThan(1);
        expect(len(sub(v.flown[v.flown.length - 1], v.at))).toBeLessThan(1);
        expect(len(sub(v.flown[0], earthAt(t0)))).toBeLessThan(EARTH_KM + PARK_ALT_KM + 100);
        expect(len(sub(v.ahead[v.ahead.length - 1], planetAt(planet, tr.t1)))).toBeLessThan(PLANET_ORBIT[kind].orbitKm + 100);
        // before it leaves, from the Earth where it is then
        const early = cruiseView(tr, t0 - 1, earthAt(t0 - 1), clock);
        expect(len(sub(early.ahead[0], earthAt(t0 - 1)))).toBeLessThan(EARTH_KM + PARK_ALT_KM + 100);
      });

      it('bends smoothly, with no loops, and never jumps as time goes by', () => {
        for (let d = 0; d < 26; d++) {
          const at = launchAt + d * 30 * 86_400_000;
          const g = { ...f, launchAt: at, arriveAt: at + flightMsAt(kind, at) / speed };
          const tg = planetTransfer(g, orbitPlan(g, P, pad), clock);
          const s0 = cruiseStart(g);
          for (const k of [0.01, 0.5, 0.99]) {
            const now = s0 + (g.arriveAt - s0) * k;
            const v = cruiseView(tg, now, earthAt(now), clock);
            const path = [...v.flown.slice(0, -1), ...v.ahead.slice(1)];
            for (let i = 1; i < path.length - 1; i++) {
              const a = sub(path[i], path[i - 1]),
                b = sub(path[i + 1], path[i]);
              const deg = (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))))) * 180) / Math.PI;
              expect(deg).toBeLessThan(12); // (at worst a hairpin a few hundred km across, leaving the Earth)
            }
            const w = cruiseView(tg, now + 1000, earthAt(now + 1000), clock);
            const path2 = [...w.flown.slice(0, -1), ...w.ahead.slice(1)];
            expect(path2.length).toBe(path.length);
            for (let i = 0; i < path.length; i++) expect(len(sub(path2[i], path[i]))).toBeLessThan(100);
          }
        }
      });
    });
  }
}

describe('each flight its own orbit round the planet', () => {
  const flight = (id: string, kind: PlanetKind, launchAt = Date.UTC(2026, 11, 14)): FlightInfo & { kind: PlanetKind } => ({
    id,
    kind,
    ...tripOf(kind),
    ownerId: 'o',
    cityName: 'KeyTown',
    mayor: 'Mayor',
    color: '#f00',
    crew: 0,
    launchAt,
    arriveAt: launchAt + flightMsAt(kind, launchAt) / 10,
    leaveAt: null,
    endAt: null,
  });
  const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: readonly number[], b: readonly number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  /** the orbit's plane, as its normal */
  const plane = (f: FlightInfo & { kind: PlanetKind }): number[] => {
    const tr = planetTransfer(f, orbitPlan(f, P, pad), clock);
    return cross(tr.a, tr.b);
  };
  const deg = (r: number): number => (r * 180) / Math.PI;

  for (const kind of ['mars', 'venusprobe'] as const)
    it(`${kind}: two flights arriving together get different planes; one flight always the same, near the poles`, () => {
      // (a minute apart, or the same minute from another city: as good as arriving together)
      const t = Date.UTC(2026, 11, 14);
      const fs = [flight('a', kind, t), flight('b', kind, t + 60_000), flight('c', kind, t + 120_000), { ...flight('d', kind, t), ownerId: 'other' }];
      const normals = fs.map(plane);
      for (let i = 0; i < fs.length; i++) {
        expect(plane({ ...fs[i] }), 'the same each time').toEqual(normals[i]);
        expect(plane({ ...fs[i], id: 'drop-1' }), 'a lander letting go of its ship: the ship’s').toEqual(normals[i]);
        for (let j = 0; j < i; j++) expect(deg(Math.acos(Math.min(1, Math.abs(dot(normals[i], normals[j]))))), `${i} / ${j}`).toBeGreaterThan(1);
      }
      for (const f of fs) {
        const { turn, tilt } = orbitTurn(orbitSeed(f));
        expect(orbitTurn(orbitSeed(f))).toEqual({ turn, tilt });
        expect(turn).toBeGreaterThanOrEqual(0);
        expect(turn).toBeLessThan(2 * Math.PI);
        expect(Math.abs(deg(tilt))).toBeLessThanOrEqual(10);
      }
      // (spread round the pole: of 40 flights, planes turned every way)
      const turns = Array.from({ length: 40 }, (_, i) => orbitTurn(orbitSeed({ ownerId: 'o', launchAt: t + i * 60_000 })).turn);
      for (let q = 0; q < 4; q++) expect(turns.some((u) => u >= (q * Math.PI) / 2 && u < ((q + 1) * Math.PI) / 2)).toBe(true);
    });

  it('joins its orbit smoothly, whatever its plane', () => {
    for (const kind of ['mars', 'venusprobe'] as const)
      for (let i = 0; i < 12; i++) {
        const f = flight(`join-${i}`, kind, Date.UTC(2026, 11, 14) + i * 3_600_000);
        const tr = planetTransfer(f, orbitPlan(f, P, pad), clock);
        const near = (t: number): number[] => sub(planetProbeAt(tr, t, clock), planetAt(planetOf(kind), t));
        const step = 1000;
        const before = sub(near(f.arriveAt - 1), near(f.arriveAt - 1 - step)),
          after = sub(near(f.arriveAt + step), near(f.arriveAt));
        const turned = deg(Math.acos(Math.max(-1, Math.min(1, dot(before, after) / (len(before) * len(after))))));
        expect(turned, `${kind} join-${i}`).toBeLessThan(2); // (its heading the same a second either side)
      }
  });
});

// The research probes, to every other body: the same smooth way there, then their orbit for good.
describe('the research probes', () => {
  for (const id of RESEARCH_BODIES) {
    const kind = `${id}probe` as const;
    it(`to ${id}: from the Earth to its orbit, in days, with no jumps or loops`, () => {
      for (const launchAt of [Date.UTC(2026, 11, 17, 5), Date.UTC(2027, 5, 3, 17), Date.UTC(2028, 4, 11)]) {
        const ms = flightMsAt(kind, launchAt) / MISSION_SPEED;
        expect(ms / 86_400_000).toBeGreaterThan(0.2);
        expect(ms / 86_400_000).toBeLessThan(18);
        const f = { id: 'p1', kind, ...tripOf(kind), ownerId: 'o', launchAt, arriveAt: launchAt + ms, leaveAt: null, endAt: null };
        const plan = orbitPlan(f, P, pad);
        const tr = planetTransfer(f, plan, clock);
        const t0 = cruiseStart(f);
        const { r, orbitKm } = PLANET_ORBIT[kind];
        expect(orbitKm).toBeGreaterThan(r);
        const fromEarth = len(sub(planetProbeAt(tr, t0, clock), earthAt(t0)));
        expect(fromEarth).toBeCloseTo(id === 'moon' ? EARTH_KM : EARTH_KM + PARK_ALT_KM, -1);
        for (const t of [f.arriveAt - 1, f.arriveAt + 1, f.arriveAt + 3_600_000, f.arriveAt + 40 * 86_400_000])
          expect(Math.abs(len(sub(planetProbeAt(tr, t, clock), planetAt(id, t))) - orbitKm), `${t - f.arriveAt}`).toBeLessThan(Math.max(50, orbitKm * 0.01));
        // the way there: no jumps
        const far = len(sub(planetAt(id, f.arriveAt), earthAt(t0)));
        let last = planetProbeAt(tr, t0, clock);
        for (let i = 1; i <= 400; i++) {
          const p = planetProbeAt(tr, t0 + ((f.arriveAt - t0) * i) / 400, clock);
          expect(p.every(Number.isFinite)).toBe(true);
          expect(len(sub(p, last))).toBeLessThan(Math.max(far, AU_KM / 2) / 20);
          last = p;
        }
        // its path as drawn: through the craft, bending smoothly
        for (const k of [0.05, 0.5, 0.95]) {
          const now = t0 + (f.arriveAt - t0) * k;
          const v = cruiseView(tr, now, earthAt(now), clock);
          expect(len(sub(v.at, planetProbeAt(tr, now, clock)))).toBeLessThan(1);
          expect(len(sub(v.ahead[v.ahead.length - 1], planetAt(id, now))), 'ends at the body, where it is now').toBeLessThan(
            len(sub(planetAt(id, f.arriveAt), planetAt(id, now))) + orbitKm * 1.1,
          );
          const path = [...v.flown.slice(0, -1), ...v.ahead.slice(1)];
          for (let i = 1; i < path.length - 1; i++) {
            const a = sub(path[i], path[i - 1]),
              b = sub(path[i + 1], path[i]);
            const deg = (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))))) * 180) / Math.PI;
            expect(deg, `bend at ${i} of ${path.length}`).toBeLessThan(15);
          }
        }
      }
    });
  }
});
