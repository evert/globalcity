// Where a solar storm is looked at from (stormview.ts): the world it hits in the foreground, below the Sun, and all of
// the flare's cone in front of the camera (globe.ts draws none of it else).
import { describe, expect, it } from 'vitest';
import { AU_KM, FLARE_REACH_AU, eclipticDir, heliocentric } from '@globalcity/shared';
import { stormCam } from '../src/stormview.ts';

const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const DEG = 180 / Math.PI;

describe('stormCam', () => {
  for (const world of ['earth', 'mars'] as const)
    it(`sees the Sun over ${world}, and the whole cone`, () => {
      for (let month = 0; month < 24; month++) {
        const h = heliocentric(world, Date.UTC(2026, month, 1));
        const scale = Math.hypot(h[0], h[1], h[2]) < 10 ? AU_KM : 1;
        const pos = h.map((v) => v * scale);
        const { k, dist } = stormCam(pos);
        const cam = k.map((v) => v * dist);
        const toWorld = pos.map((v, i) => v - cam[i]);
        const below = Math.acos(-dot(toWorld, k) / Math.hypot(...toWorld)) * DEG;
        expect(below, 'apart from the Sun, well inside the view (20 degrees each way)').toBeGreaterThan(8);
        expect(below).toBeLessThan(14);
        const above = Math.asin(dot(k, eclipticDir(0, 90))) * DEG;
        expect(above, 'above the planets’ plane').toBeGreaterThan(12);
        for (let lon = 0; lon < 360; lon += 5) expect(dot(eclipticDir(lon, 0), k) * FLARE_REACH_AU * AU_KM).toBeLessThan(dist);
      }
    });
});
