// What lies on Venus as it is drawn (client venussurface.ts): what shows on a tile is what is there, and all that is shows.
import { describe, expect, it } from 'vitest';
import { CHUNK, MAP_VENUS, VENUS_LOOK_IDS, VENUS_ON, venusLook, venusMapIndices, venusSurfaces, type VenusGroundMap } from '@globalcity/shared';
import { surfacePixels } from '../src/venussurface.ts';

const W = CHUNK * 2,
  H = CHUNK;
const map = (): VenusGroundMap => ({ w: W, h: H, metres: new Int16Array(W * H), rough: new Uint8Array(W * H).fill(2), on: new Uint8Array(W * H) });
/** Pixels drawn on tile (x, y) of the first chunk. */
const drawn = (px: Uint8ClampedArray, x: number, y: number): number => {
  let n = 0;
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) if (px[((y * 16 + j) * CHUNK * 16 + x * 16 + i) * 4 + 3]) n++;
  return n;
};

describe('what lies on Venus', () => {
  it('is drawn on every tile that has it, and on no other', () => {
    for (const what of ['frost', 'folds', 'rift', 'channel'] as const) {
      const m = map(),
        at = (x: number, y: number): boolean => Math.hypot(x - 20, y - 20) < 5 || (x === 40 && y === 40);
      for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) if (at(x, y)) m.on[y * W + x] = VENUS_ON[what];
      const px = surfacePixels(m, 0, 0)!;
      for (let y = 0; y < CHUNK; y++)
        for (let x = 0; x < CHUNK; x++) {
          if (at(x, y)) expect(drawn(px, x, y), `${what} at ${x},${y}`).toBeGreaterThan(12);
          // (a channel's bank may reach over the edge)
          else expect(drawn(px, x, y), `no ${what} at ${x},${y}`).toBeLessThanOrEqual(what === 'channel' ? 64 : 0);
        }
      expect(surfacePixels(m, 1, 0), 'the next chunk is bare').toBeNull();
    }
  });
  it('leaves the slopes of mountains to a map view', () => {
    const m = map();
    m.on.fill(VENUS_ON.mountain);
    expect(surfacePixels(m, 0, 0)).not.toBeNull();
    expect(surfacePixels(m, 0, 0, true)).toBeNull();
  });
  it('is on the zoomed-out map too, and has its names', () => {
    const m = map();
    m.on.set([VENUS_ON.frost | VENUS_ON.mountain, VENUS_ON.channel, VENUS_ON.rift | VENUS_ON.folds]);
    expect([0, 1, 2, 3].map((i) => venusLook(m, i))).toEqual(['frost', 'channel', 'rift', null]);
    expect([...venusMapIndices(m).slice(0, 4)]).toEqual([...(['frost', 'channel', 'rift'] as const).map((l) => MAP_VENUS + 2 * VENUS_LOOK_IDS.indexOf(l)), 0]);
    expect([0, 1, 2, 3].map((i) => venusSurfaces(m.on[i]))).toEqual([['frost'], ['channel'], ['rift', 'folds'], []]);
  });
});
