// The camera that goes down with a Venus lander (venusdropcam.ts): no jumps, never inside the planet, the lander in view.
import { describe, expect, it } from 'vitest';
import { DROP, dropAt, dropPath } from '@globalcity/shared';
import type { Cam } from '../src/globe.ts';
import { camBetween, dropCam, eyeOf } from '../src/venusdropcam.ts';

const R = 6_051.8;
const len = (a: readonly number[]): number => Math.hypot(...a),
  unit = (a: readonly number[]): number[] => a.map((v) => v / len(a)),
  angle = (a: readonly number[], b: readonly number[]): number =>
    Math.acos(
      Math.max(
        -1,
        Math.min(
          1,
          unit(a).reduce((s, v, i) => s + v * unit(b)[i], 0),
        ),
      ),
    );
const SPOTS: [string, number[]][] = [
  ['below', [0, 0, 1]],
  ['near', [0.2, 0.3, 0.9]],
  ['the pole', [0, 1, 0]],
  ['across', [0, 0, -1]],
  ['far', [-0.7, -0.2, -0.6]],
];
/** Straight over a spot, north up, as the flat map hands over. */
const over = (spot: number[]): Cam => ({ target: unit(spot).map((v) => v * R), k: unit(spot), up: [0, 1, 0.001], dist: 2_500 });

describe('the drop’s camera', () => {
  it.each(SPOTS)('goes smoothly with the lander: %s', (_, spot) => {
    const p = dropPath([0, 0, 7_600], [0, 1, 0], unit(spot));
    let was: Cam | null = null;
    for (let t = -500; t <= DROP.ground; t += 1000 / 60) {
      const c = dropCam(p, t);
      expect(len(eyeOf(c))).toBeGreaterThan(R + 40);
      if (was) {
        expect(angle(c.k, was.k)).toBeLessThan(0.05);
        expect(Math.abs(Math.log(c.dist / was.dist))).toBeLessThan(0.03);
      }
      // (in the middle, once the ship is left)
      if (t > 1_500) expect(len(c.target.map((v, i) => v - dropAt(p, t).pos[i]))).toBeLessThan(1e-6);
      was = c;
    }
  });
  it.each(SPOTS)('gets there from over the map round the planet, turning evenly: %s', (_, spot) => {
    const p = dropPath([0, 0, 7_600], [0, 1, 0], unit(spot)),
      a = over(spot),
      b = dropCam(p, -650);
    expect(camBetween(a, b, 0)).toBe(a);
    expect(camBetween(a, b, 1)).toBe(b);
    let was = camBetween(a, b, 1e-6);
    expect(len(eyeOf(was).map((v, i) => v - eyeOf(a)[i]))).toBeLessThan(1);
    expect(angle(was.k, a.k)).toBeLessThan(1e-3);
    for (let i = 1; i <= 200; i++) {
      const c = i < 200 ? camBetween(a, b, i / 200) : b;
      expect(len(eyeOf(c))).toBeGreaterThan(R + 300);
      expect(angle(c.k, was.k)).toBeLessThan(0.06);
      expect(len(eyeOf(c).map((v, j) => v - eyeOf(was)[j]))).toBeLessThan(400);
      was = c;
    }
  });
});
