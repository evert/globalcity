// The Mars probe's way (marsflight.ts): it climbs from its spaceport to a parking orbit, leaves from there, crosses to
// Mars round the sun, and arrives in its orbit round Mars, where it then stays. A smooth way, with no loops, at any
// time of year and any speed.
import { describe, it, expect } from 'vitest';
import {
  AU_KM,
  EARTH_KM,
  MARS_ORBIT_KM,
  MISSIONS,
  PARK_ALT_KM,
  earthAt,
  marsAt,
  marsCruiseStart,
  marsCruiseView,
  marsProbeAt,
  marsTransfer,
  orbitAt,
  orbitPlan,
  type FlightInfo,
} from '../src/index.ts';

const len = (v: readonly number[]): number => Math.hypot(v[0], v[1], v[2]);
const sub = (a: readonly number[], b: readonly number[]): number[] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const clock = (t: number): number => t;
const P = [0, 1, 0];
const pad = [0.5, 0.6, Math.sqrt(1 - 0.25 - 0.36)];

for (const speed of [1, 10, 2000]) {
  describe(`at ${speed}x`, () => {
    const launchAt = Date.UTC(2026, 11, 14);
    const f: FlightInfo = {
      id: 'mars-1',
      kind: 'mars',
      ownerId: 'o',
      cityName: 'KeyTown',
      mayor: 'Mayor',
      color: '#f00',
      crew: 0,
      launchAt,
      arriveAt: launchAt + MISSIONS.mars.flightMs / speed,
      leaveAt: null,
      endAt: null,
    };
    const plan = orbitPlan(f, P, pad);
    const tr = marsTransfer(f, plan, clock);
    const t0 = marsCruiseStart(f);

    it('climbs to its parking orbit, and leaves from there', () => {
      expect(len(orbitAt(f, plan, f.launchAt).pos)).toBeCloseTo(EARTH_KM, 3);
      expect(len(orbitAt(f, plan, t0).pos)).toBeCloseTo(EARTH_KM + PARK_ALT_KM, 3);
      const start = marsProbeAt(tr, t0, clock);
      expect(len(sub(start, earthAt(t0)))).toBeCloseTo(EARTH_KM + PARK_ALT_KM, 0);
    });

    it('arrives in its orbit round Mars, and stays in it', () => {
      for (const t of [f.arriveAt - 1, f.arriveAt, f.arriveAt + 3_600_000, f.arriveAt + 30 * 86_400_000]) {
        expect(Math.abs(len(sub(marsProbeAt(tr, t, clock), marsAt(t))) - MARS_ORBIT_KM)).toBeLessThan(50);
      }
    });

    it('goes round the sun between the two orbits, moving on smoothly', () => {
      let last = marsProbeAt(tr, t0, clock);
      const step = (f.arriveAt - t0) / 400;
      let most = 0;
      for (let i = 1; i <= 400; i++) {
        const p = marsProbeAt(tr, t0 + step * i, clock);
        const r = len(p) / AU_KM;
        expect(r).toBeGreaterThan(0.95);
        expect(r).toBeLessThan(1.7);
        most = Math.max(most, len(sub(p, last)));
        last = p;
      }
      // (no jumps: each step a small part of the way)
      expect(most).toBeLessThan(len(sub(marsAt(f.arriveAt), earthAt(t0))) / 20);
    });

    it('draws its path from where the Earth was as it left to where Mars will be, through the craft', () => {
      const now = t0 + (f.arriveAt - t0) * 0.3;
      const v = marsCruiseView(tr, now, earthAt(now), clock);
      expect(len(sub(v.at, marsProbeAt(tr, now, clock)))).toBeLessThan(1);
      expect(len(sub(v.flown[v.flown.length - 1], v.at))).toBeLessThan(1);
      expect(len(sub(v.flown[0], earthAt(t0)))).toBeLessThan(EARTH_KM + PARK_ALT_KM + 100);
      expect(len(sub(v.ahead[v.ahead.length - 1], marsAt(f.arriveAt)))).toBeLessThan(MARS_ORBIT_KM + 100);
      // before it leaves, from the Earth where it is then
      const early = marsCruiseView(tr, t0 - 1, earthAt(t0 - 1), clock);
      expect(len(sub(early.ahead[0], earthAt(t0 - 1)))).toBeLessThan(EARTH_KM + PARK_ALT_KM + 100);
    });

    it('bends smoothly, with no loops, and never jumps as time goes by', () => {
      for (let d = 0; d < 26; d++) {
        const at = launchAt + d * 30 * 86_400_000;
        const g = { ...f, launchAt: at, arriveAt: at + f.arriveAt - f.launchAt };
        const tg = marsTransfer(g, orbitPlan(g, P, pad), clock);
        const s0 = marsCruiseStart(g);
        for (const k of [0.01, 0.5, 0.99]) {
          const now = s0 + (g.arriveAt - s0) * k;
          const v = marsCruiseView(tg, now, earthAt(now), clock);
          const path = [...v.flown.slice(0, -1), ...v.ahead.slice(1)];
          for (let i = 1; i < path.length - 1; i++) {
            const a = sub(path[i], path[i - 1]),
              b = sub(path[i + 1], path[i]);
            const deg = (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))))) * 180) / Math.PI;
            expect(deg).toBeLessThan(6);
          }
          const w = marsCruiseView(tg, now + 1000, earthAt(now + 1000), clock);
          const path2 = [...w.flown.slice(0, -1), ...w.ahead.slice(1)];
          expect(path2.length).toBe(path.length);
          for (let i = 0; i < path.length; i++) expect(len(sub(path2[i], path[i]))).toBeLessThan(100);
        }
      }
    });
  });
}
