// What lies on Venus as it is drawn (client venussurface.ts): what shows on a square is what is there, and all that is shows.
import { describe, expect, it } from 'vitest';
import {
  CHUNK,
  MAP_VENUS,
  VENUS_LOOK_IDS,
  VENUS_ON,
  VENUS_SQUARE,
  venusLook,
  venusMapIndices,
  venusSurfaces,
  venusTiles,
  type VenusGroundMap,
} from '@globalcity/shared';
import { surfacePixels } from '../src/venussurface.ts';

const S = CHUNK / VENUS_SQUARE,
  W = S * 4;
/** By landing square: four chunks wide, one high. */
const map = (): VenusGroundMap => ({ w: W, h: S, metres: new Int16Array(W * S), rough: new Uint8Array(W * S).fill(2), on: new Uint8Array(W * S) });
const pixels = (m: VenusGroundMap, cx: number, flat = false) => surfacePixels(m, venusTiles(m), cx, 0, flat);
/** How much of square (x, y) of the first chunk is drawn on, 0 to 1. */
const drawn = (px: Uint8ClampedArray, x: number, y: number): number => {
  const n = VENUS_SQUARE * 16;
  let k = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (px[((y * n + j) * CHUNK * 16 + x * n + i) * 4 + 3]) k++;
  return k / (n * n);
};

describe('what lies on Venus', () => {
  it('is drawn on every square that has it, and on no other', () => {
    for (const what of ['frost', 'folds', 'mountain', 'channel'] as const) {
      const m = map(),
        // (a patch, one by itself, and a line with a bend and a corner)
        at = (x: number, y: number): boolean => Math.hypot(x - 4, y - 4) < 2 || (x === 13 && y === 13) || (y === 10 && x > 1 && x < 7) || (x === 7 && y === 11);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (at(x, y)) m.on[y * W + x] = VENUS_ON[what];
      if (what === 'mountain') m.metres.forEach((_, i) => (m.metres[i] = 900 * (i % 5)));
      const px = pixels(m, 0)!;
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          if (at(x, y)) expect(drawn(px, x, y), `${what} at ${x},${y}`).toBeGreaterThan(0.1);
          // (a channel's bank may reach over the edge)
          else expect(drawn(px, x, y), `no ${what} at ${x},${y}`).toBeLessThanOrEqual(what === 'channel' ? 0.03 : 0);
        }
      expect(pixels(m, 2), 'another chunk is bare').toBeNull();
    }
  });
  it('is the same on the zoomed-out map: in the squares that have it only, and in all of them', () => {
    for (const what of ['frost', 'folds', 'mountain', 'channel'] as const) {
      const m = map();
      for (let i = 0; i < m.on.length; i += 7) m.on[i] = VENUS_ON[what];
      const t = venusTiles(m),
        seen = new Set<number>();
      t.on.forEach((b, i) => b && seen.add(Math.floor(i / t.w / VENUS_SQUARE) * W + Math.floor((i % t.w) / VENUS_SQUARE)));
      expect(
        [...seen].sort((a, b) => a - b),
        what,
      ).toEqual([...m.on.keys()].filter((i) => m.on[i]));
    }
  });
  it('leaves the slopes of mountains to a map view', () => {
    const m = map();
    m.on.fill(VENUS_ON.mountain);
    expect(pixels(m, 0)).not.toBeNull();
    expect(pixels(m, 0, true)).toBeNull();
  });
  it('has its names, and its colours on the map', () => {
    const m = map();
    m.on.set([VENUS_ON.frost | VENUS_ON.mountain, VENUS_ON.channel]);
    expect([0, 1, 2, 3].map((i) => venusLook(m, i))).toEqual(['frost', 'channel', null, null]);
    expect([...venusMapIndices(m).slice(0, 3)]).toEqual([...(['frost', 'channel'] as const).map((l) => MAP_VENUS + 2 * VENUS_LOOK_IDS.indexOf(l)), 0]);
    expect([0, 1, 2, 3].map((i) => venusSurfaces(m.on[i]))).toEqual([['frost'], ['channel'], [], []]);
  });
});
