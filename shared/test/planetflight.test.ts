// The way to another planet (planetflight.ts): a flight climbs from its spaceport to a parking orbit, leaves from there
// and crosses to the planet round the sun. A probe arrives in its orbit round the planet, where it then stays; a Venus
// lander goes round to over its city's field and down to it. A smooth way, with no loops, at any time of year and any
// speed.
import { describe, it, expect } from 'vitest';
import {
  AU_KM,
  EARTH_KM,
  PLANET_ORBIT,
  MISSIONS,
  MISSION_SPEED,
  PARK_ALT_KM,
  earthAt,
  flightMsAt,
  planetAt,
  planetOf,
  bodyFrame,
  applyFrame,
  venusDownAt,
  venusSite,
  cruiseStart,
  cruiseView,
  planetProbeAt,
  planetTransfer,
  orbitAt,
  orbitPlan,
  type FlightInfo,
  type PlanetKind,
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

      if (kind !== 'venus')
        it('arrives in its orbit round the planet, and stays in it', () => {
          for (const t of [f.arriveAt - 1, f.arriveAt, f.arriveAt + 3_600_000, f.arriveAt + 30 * 86_400_000]) {
            expect(Math.abs(len(sub(planetProbeAt(tr, t, clock), planetAt(planet, t))) - PLANET_ORBIT[kind].orbitKm)).toBeLessThan(50);
          }
        });
      else
        it('arrives round Venus, goes round to over its field and down to it, and stays there', () => {
          const { r, orbitKm } = PLANET_ORBIT.venus;
          const up = (t: number): number => len(sub(planetProbeAt(tr, t, clock), planetAt('venus', t)));
          const down = venusDownAt(f);
          expect(Math.abs(up(down - 1) - orbitKm)).toBeLessThan(50);
          let last = orbitKm;
          for (let i = 0; i <= 50; i++) {
            const h = up(down + ((f.arriveAt - down) * i) / 50);
            expect(h).toBeLessThanOrEqual(last + 1);
            last = h;
          }
          for (const t of [f.arriveAt - 1, f.arriveAt, f.arriveAt + 9 * 86_400_000]) {
            expect(up(t)).toBeCloseTo(r, 0);
            const at = applyFrame(bodyFrame('venus', t), sub(planetProbeAt(tr, t, clock), planetAt('venus', t)));
            const { lat, lon } = venusSite(f);
            expect((Math.asin(at[1] / len(at)) * 180) / Math.PI).toBeCloseTo(lat, 1);
            expect((Math.atan2(at[0], at[2]) * 180) / Math.PI).toBeCloseTo(lon, 1);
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
