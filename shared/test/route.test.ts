// Every place to every other (route.ts): each flight starts where it should and ends where it should, never jumps, and
// never goes through either of its worlds.
import { describe, expect, it } from 'vitest';
import {
  applyFrame,
  BODIES,
  bodyAt,
  bodyKm,
  bodyFrame,
  between,
  bodyOf,
  onGround,
  parkKm,
  planRoute,
  WORLD_IDS,
  type BodyId,
  type FlightPlace,
  type RouteEnv,
} from '../src/index.ts';

const NOW = Date.UTC(2026, 11, 24);
const unit = (lon: number, lat: number): number[] => [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
const env: RouteEnv = { clock: (t) => t, spot: (g, t) => (g.at ? applyFrame(bodyFrame(g.on, t), unit(g.at.x, g.at.y), true) : null) };
const sub = (a: readonly number[], b: readonly number[]): number[] => a.map((v, i) => v - b[i]);
const len = (a: readonly number[]): number => Math.hypot(...a);
/** where it is from the sun */
const world = (r: ReturnType<typeof planRoute>, t: number): number[] => {
  const q = r.at(t);
  return bodyAt(q.centre, t).map((v, i) => v + q.p[i]);
};
const bodies = BODIES.map((b) => b.id).filter((id) => id !== 'sun') as BodyId[];
const places: FlightPlace[] = [
  ...WORLD_IDS.map((on, i): FlightPlace => ({ on, at: { x: 0.7 + 1.9 * i, y: 0.5 - 0.4 * i } })),
  ...bodies.map((round): FlightPlace => ({ round })),
];
const name = (p: FlightPlace): string => (onGround(p) ? `on ${p.on}` : `round ${p.round}`);

for (const span of [60_000, 5 * 60_000, 3 * 86_400_000])
  describe(`in ${span / 60_000} minutes`, () => {
    for (const from of places)
      it(`${name(from)} to everywhere`, () => {
        for (const to of places) {
          if (from === to || (bodyOf(from) === bodyOf(to) && !onGround(from) && !onGround(to))) continue;
          const what = `${name(from)} to ${name(to)}`;
          const r = planRoute({ from, to, launchAt: NOW, arriveAt: NOW + span }, env);
          const A = bodyOf(from),
            B = bodyOf(to);
          const times = Object.values(r.when);
          expect(times, what).toEqual([...times].sort((a, b) => a - b));
          // it starts and ends where it should
          for (const [p, t, id] of [
            [from, NOW, A],
            [to, NOW + span, B],
          ] as const) {
            const at = sub(world(r, t), bodyAt(id, t));
            if (onGround(p))
              expect(
                len(
                  sub(
                    at,
                    env.spot(p, t)!.map((v) => v * bodyKm(id)),
                  ),
                ),
                `${what}: at ${name(p)}`,
              ).toBeLessThan(5);
            else expect(Math.abs(len(at) - bodyKm(id) - parkKm(id)), `${what}: round ${id}`).toBeLessThan(1);
          }
          // no jump from one part to the next
          const far = len(sub(bodyAt(B, NOW + span), bodyAt(A, NOW)));
          for (const t of times)
            if (t > NOW && t < NOW + span) expect(len(sub(world(r, t - 1e-3), world(r, t + 1e-3))), `${what}: jumps`).toBeLessThan(1 + far * 1e-4);
          // nor on the way, nor through its worlds
          let was = world(r, NOW),
            all = 0,
            most = 0;
          const N = 300;
          for (let i = 1; i <= N; i++) {
            const t = NOW + (span * i) / N,
              p = world(r, t);
            if (!p.every(Number.isFinite)) expect.fail(`${what} at ${i}`);
            const step = len(sub(p, was));
            all += step;
            most = Math.max(most, step);
            for (const id of [A, B]) if (len(sub(p, bodyAt(id, t))) < bodyKm(id) - 2) expect.fail(`${what}: through ${id} at ${i}/${N}`);
            was = p;
          }
          expect(most, `${what}: a leap`).toBeLessThan(Math.max(all * 0.2, 3000));
          const path = r.path(NOW + span * 0.4);
          // (waiting in orbit: once round, all of it still ahead)
          expect(path.ahead.length, what).toBeGreaterThan(0);
          expect(len(sub(path.ahead[0].pts[0], r.at(NOW + span * 0.4).p)), what).toBeLessThan(1e-3);
        }
      });
  });

describe('a hop', () => {
  it('goes over the ground between two spots on any world', () => {
    for (const on of WORLD_IDS) {
      const from: FlightPlace = { on, at: { x: 0.2, y: 0.1 } },
        to: FlightPlace = { on, at: { x: 0.9, y: -0.3 } };
      const r = planRoute({ from, to, launchAt: NOW, arriveAt: NOW + 600_000 }, env);
      expect(len(r.at(NOW).p)).toBeCloseTo(bodyKm(on), 3);
      expect(len(r.at(NOW + 300_000).p)).toBeGreaterThan(bodyKm(on) + 50);
      expect(len(r.at(NOW + 600_000).p)).toBeCloseTo(bodyKm(on), 3);
    }
  });
});
it('goes round what both its worlds go round', () => {
  expect(between('earth', 'mars')).toBe('sun');
  expect(between('moon', 'earth')).toBe('earth');
  expect(between('io', 'europa')).toBe('jupiter');
  expect(between('moon', 'mars')).toBe('sun');
});
