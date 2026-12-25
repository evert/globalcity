// The camera that follows a flight to a planet never flips over: whenever it leaves, north comes up slowly and stays up,
// and so does the pole of its orbit once there (cameraup.ts).
import { describe, it, expect } from 'vitest';
import { cruiseStart, earthAt, flightMsAt, orbitAt, orbitPlan, planetAt, planetOf, planetProbeAt, planetTransfer, tripOf } from '@globalcity/shared';
import { cameraUp, type CameraUp } from '../src/cameraup.ts';

const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: readonly number[], b: readonly number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: readonly number[]): number[] => a.map((v) => v / Math.hypot(a[0], a[1], a[2]));
const sub = (a: readonly number[], b: readonly number[]): number[] => a.map((v, i) => v - b[i]);
const deg = (a: readonly number[], b: readonly number[]): number => (Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) * 180) / Math.PI;
const NORTH = [0, 1, 0],
  PAD = [0.5, 0.6, Math.sqrt(1 - 0.25 - 0.36)],
  clock = (t: number): number => t;

describe('the camera following a flight to a planet', () => {
  for (const kind of ['mars', 'venusprobe'] as const)
    for (const speed of [1, 10, 2000])
      it(`to ${kind} at ${speed}x turns slowly, to north up`, () => {
        for (let d = 0; d < 26; d++) {
          const launchAt = Date.UTC(2026, 11, 14) + d * 30.3 * 86_400_000;
          const f = {
            id: `m${d}`,
            kind,
            ...tripOf(kind),
            ownerId: 'o',
            launchAt,
            arriveAt: launchAt + flightMsAt(kind, launchAt) / speed,
            leaveAt: null,
            endAt: null,
          };
          const plan = orbitPlan(f, NORTH, PAD),
            tr = planetTransfer(f, plan, clock),
            t0 = cruiseStart(f);
          const park = unit(cross(orbitAt(f, plan, t0 - 1000).pos, orbitAt(f, plan, t0 - 1).pos)),
            round = unit(cross(tr.a, tr.b)),
            there = round.map((v) => (dot(round, NORTH) < 0 ? -v : v));
          const out = (t: number): number[] =>
            t < t0 ? unit(orbitAt(f, plan, t).pos) : unit(sub(planetProbeAt(tr, t, clock), t < (t0 + tr.t1) / 2 ? earthAt(t) : planetAt(planetOf(kind), t)));
          const want = (t: number): number[] => (t < t0 ? park : t < tr.t1 ? NORTH : there);
          const STEP = 200;
          for (const [from, to] of [
            [t0 - 5000, t0 + 200_000],
            [tr.t1 - 200_000, tr.t1 + 100_000],
          ]) {
            let o = out(from),
              c: CameraUp = cameraUp(null, o, want(from), 0);
            for (let t = from + STEP; t < to; t += STEP) {
              const p = out(t),
                n = cameraUp(c, p, want(t), STEP / 1000);
              // (no more than it goes round with the craft, and 6 degrees a second)
              expect(deg(n.up, c.up), `${d}, ${(t - from) / 1000} s`).toBeLessThan(deg(o, p) + (6 * STEP) / 1000 + 0.01);
              expect(Math.abs(dot(n.up, p))).toBeLessThan(1e-6);
              o = p;
              c = n;
            }
            const goal = want(to),
              sq = sub(
                goal,
                o.map((v) => v * dot(goal, o)),
              );
            if (Math.hypot(sq[0], sq[1], sq[2]) > 0.5) expect(deg(c.up, unit(sq)), `${d}: up in the end`).toBeLessThan(5);
          }
        }
      });
});
