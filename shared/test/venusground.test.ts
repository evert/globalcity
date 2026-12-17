// Venus' ground (venusground.ts): height, roughness and heat of a tile, and the map as it goes to the client.
import { describe, it, expect } from 'vitest';
import { packVenusGround, unpackVenusGround, venusGround, venusGroundMap } from '@globalcity/shared';

const W = 64,
  H = 32;
/** A plain with a steep mountain in it, 9.5 km up. */
const heights = (): Int16Array => {
  const e = new Int16Array(W * H).fill(-204);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) e[y * W + x] += Math.max(0, 9700 - 2500 * Math.hypot(x - 20, y - 16));
  return e;
};

describe("Venus' ground", () => {
  it('says how high, how rough and how hot a tile is', () => {
    const rough = new Uint8Array(W * H).fill(2);
    rough[16 * W + 20] = 5;
    const m = venusGroundMap(heights(), rough, W, H);
    const top = venusGround(m, 20, 16);
    expect(top).toMatchObject({ metres: 9500, rough: 5 });
    expect(top.tempC).toBeCloseTo(462 - 7.7 * 9.5);
    expect(venusGround(m, 50, 4)).toMatchObject({ metres: -200, rough: 2 });
  });

  it('goes round east to west, and stops at the poles', () => {
    const e = heights();
    e[0] = 3000;
    const m = venusGroundMap(e, null, W, H);
    expect(venusGround(m, W, 0)).toEqual(venusGround(m, 0, 0));
    expect(venusGround(m, -W, -3)).toEqual(venusGround(m, 0, 0));
  });

  it('is rough where it is steep, for a world without roughness', () => {
    const e = new Int16Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 30; x < W; x++) e[y * W + x] = 30_000;
    const m = venusGroundMap(e, null, W, H);
    expect(venusGround(m, 30, 16).rough).toBeGreaterThan(venusGround(m, 10, 16).rough);
    expect(venusGround(m, 10, 16).rough).toBe(1);
    expect(Math.max(...m.rough)).toBeLessThanOrEqual(5);
  });

  it('comes out of its packing as it went in', () => {
    const m = venusGroundMap(heights(), null, W, H);
    expect(unpackVenusGround(packVenusGround(m))).toEqual(m);
    expect(() => unpackVenusGround(new Uint8Array(20))).toThrow();
  });
});
