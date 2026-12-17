// Venus' ground, tile by tile: how high it is, how rough and how hot (venusGround), for the server's rules and the
// client's map views and tile cards. Both read it from one VenusGroundMap: the server makes it from the world's
// elevation.bin and roughness.bin (server/src/venusground.ts) and sends it packed, once, to a client that opens the
// Venus map (GET VENUS_GROUND_URL), so they never disagree about a tile.
import { venusSurface } from './sun.ts';

/** Heights are to this many metres (Magellan's own were no better). */
export const VENUS_HEIGHT_STEP = 10;
/** Roughness goes from 1, smooth lava, to this. */
export const VENUS_ROUGH_MAX = 5;
/** Where the client gets the map (packVenusGround). */
export const VENUS_GROUND_URL = '/map/venus/ground';

export interface VenusGroundMap {
  w: number;
  h: number;
  /** per tile, row-major: metres above the mean radius, in whole VENUS_HEIGHT_STEPs */
  metres: Int16Array;
  /** per tile: 1 to VENUS_ROUGH_MAX */
  rough: Uint8Array;
}
export interface VenusGround {
  /** metres above the mean radius */
  metres: number;
  /** 1 (smooth) to 5 */
  rough: number;
  /** °C, day and night */
  tempC: number;
}

/** The ground of tile (x, y): east and west go round, and past a pole is the pole. */
export function venusGround(map: VenusGroundMap, x: number, y: number): VenusGround {
  const i = Math.max(0, Math.min(map.h - 1, Math.floor(y))) * map.w + (((Math.floor(x) % map.w) + map.w) % map.w);
  const metres = map.metres[i];
  return { metres, rough: map.rough[i], tempC: venusSurface(metres).tempC };
}

/** How steep each tile is (metres up per metre along, to the tiles around), row-major. A tile is narrower on the ground
 *  toward the poles: there it is measured over as many as make the same distance. */
export function venusSteepness(metres: ArrayLike<number>, w: number, h: number): Float32Array {
  const TILE_M = (2 * Math.PI * 6_051_800) / w;
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const cos = Math.cos(((90 - ((y + 0.5) / h) * 180) * Math.PI) / 180);
    const k = Math.max(1, Math.min(w >> 4, Math.round(1 / cos)));
    const up = Math.max(0, y - 1) * w,
      down = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const dx = (metres[y * w + ((x + k) % w)] - metres[y * w + ((x - k + w) % w)]) / (2 * k * cos * TILE_M),
        dy = (metres[down + x] - metres[up + x]) / (2 * TILE_M);
      out[y * w + x] = Math.hypot(dx, dy);
    }
  }
  return out;
}

/** The map from the world's files. Without roughness (a world made before there was any): by how steep it is. */
export function venusGroundMap(elevation: Int16Array, rough: Uint8Array | null, w: number, h: number): VenusGroundMap {
  const metres = new Int16Array(w * h);
  for (let i = 0; i < metres.length; i++) metres[i] = Math.round(elevation[i] / VENUS_HEIGHT_STEP) * VENUS_HEIGHT_STEP;
  if (!rough) {
    const s = venusSteepness(elevation, w, h);
    rough = new Uint8Array(w * h);
    for (let i = 0; i < rough.length; i++) rough[i] = 1 + STEEP.filter((at) => s[i] >= at).length;
  }
  return { w, h, metres, rough };
}
const STEEP = [0.004, 0.01, 0.02, 0.035];

/** As sent: w and h (Uint16, little-endian), then each tile's height less what its neighbours west and north promise,
 *  low bytes and then high bytes, then the roughness. (Small once gzipped: about 450 KB for Venus.) */
export function packVenusGround(m: VenusGroundMap): Uint8Array {
  const n = m.w * m.h,
    out = new Uint8Array(4 + 3 * n);
  out.set([m.w & 255, m.w >> 8, m.h & 255, m.h >> 8]);
  const steps = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    steps[i] = m.metres[i] / VENUS_HEIGHT_STEP;
    const d = steps[i] - promised(steps, i, m.w),
      z = d < 0 ? -2 * d - 1 : 2 * d; // (small numbers either way)
    out[4 + i] = z & 255;
    out[4 + n + i] = z >> 8;
  }
  out.set(m.rough, 4 + 2 * n);
  return out;
}
export function unpackVenusGround(b: Uint8Array): VenusGroundMap {
  const w = b[0] | (b[1] << 8),
    h = b[2] | (b[3] << 8),
    n = w * h;
  if (!n || b.length !== 4 + 3 * n) throw new Error(`Venus' ground: ${b.length} bytes for ${w} x ${h}`);
  const steps = new Int16Array(n),
    metres = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const z = b[4 + i] | (b[4 + n + i] << 8);
    steps[i] = promised(steps, i, w) + (z & 1 ? -(z + 1) / 2 : z / 2);
    metres[i] = steps[i] * VENUS_HEIGHT_STEP;
  }
  return { w, h, metres, rough: b.slice(4 + 2 * n) };
}
const promised = (a: Int16Array, i: number, w: number): number => {
  const west = i % w ? a[i - 1] : 0,
    north = i >= w ? a[i - w] : 0;
  return i < w ? west : i % w ? (west + north) >> 1 : north;
};
