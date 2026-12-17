// Venus' ground, tile by tile: how high it is, how rough and how hot (venusGround), and what lies on it (VenusSurface), for
// the server's rules and the client's map, map views and tile cards. Both read it from one VenusGroundMap: the server
// makes it from the world's elevation.bin and roughness.bin (server/src/venusground.ts, venussites.ts) and sends it packed, once, to a client that opens the
// Venus map (GET VENUS_GROUND_URL), so they never disagree about a tile.
import { venusSurface } from './sun.ts';

/** Heights are to this many metres (Magellan's own were no better). */
export const VENUS_HEIGHT_STEP = 10;
/** Roughness goes from 1, smooth lava, to this. */
export const VENUS_ROUGH_MAX = 5;
/** What lies on a tile, for all to see on the map (bits; a tile can be more than one: frost is on mountains only). What a
 *  lander finds there goes by the same bits, so what shows is what counts. */
export const VENUS_ON = { mountain: 1, folds: 2, frost: 4, channel: 8, rift: 16 } as const;
export type VenusSurface = keyof typeof VENUS_ON;
/** What `on` says of a tile, what is told first first (a mountain under frost is just frost). */
export const venusSurfaces = (on: number): VenusSurface[] =>
  (['frost', 'channel', 'rift', 'folds', 'mountain'] as const).filter((s) => on & VENUS_ON[s] && !(s === 'mountain' && on & VENUS_ON.frost));
/** Where the client gets the map (packVenusGround). */
export const VENUS_GROUND_URL = '/map/venus/ground';

export interface VenusGroundMap {
  w: number;
  h: number;
  /** per tile, row-major: metres above the mean radius, in whole VENUS_HEIGHT_STEPs */
  metres: Int16Array;
  /** per tile: 1 to VENUS_ROUGH_MAX */
  rough: Uint8Array;
  /** per tile: what lies on it (VENUS_ON) */
  on: Uint8Array;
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

/** The map from the world's files, nothing on it yet (venussites.ts). Without roughness (a world made before there was any): by how steep it is. */
export function venusGroundMap(elevation: Int16Array, rough: Uint8Array | null, w: number, h: number): VenusGroundMap {
  const metres = new Int16Array(w * h);
  for (let i = 0; i < metres.length; i++) metres[i] = Math.round(elevation[i] / VENUS_HEIGHT_STEP) * VENUS_HEIGHT_STEP;
  if (!rough) {
    const s = venusSteepness(elevation, w, h);
    rough = new Uint8Array(w * h);
    for (let i = 0; i < rough.length; i++) rough[i] = 1 + STEEP.filter((at) => s[i] >= at).length;
  }
  return { w, h, metres, rough, on: new Uint8Array(w * h) };
}
const STEEP = [0.004, 0.01, 0.02, 0.035];

/** As sent: w and h (Uint16, little-endian), then each tile's height less what its neighbours west and north promise,
 *  low bytes and then high bytes, then the roughness, then what lies on it. (Small once gzipped: about 480 KB.) */
export function packVenusGround(m: VenusGroundMap): Uint8Array {
  const n = m.w * m.h,
    out = new Uint8Array(4 + 4 * n);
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
  out.set(m.on, 4 + 3 * n);
  return out;
}
export function unpackVenusGround(b: Uint8Array): VenusGroundMap {
  const w = b[0] | (b[1] << 8),
    h = b[2] | (b[3] << 8),
    n = w * h;
  if (!n || b.length !== 4 + 4 * n) throw new Error(`Venus' ground: ${b.length} bytes for ${w} x ${h}`);
  const steps = new Int16Array(n),
    metres = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const z = b[4 + i] | (b[4 + n + i] << 8);
    steps[i] = promised(steps, i, w) + (z & 1 ? -(z + 1) / 2 : z / 2);
    metres[i] = steps[i] * VENUS_HEIGHT_STEP;
  }
  return { w, h, metres, rough: b.slice(4 + 2 * n, 4 + 3 * n), on: b.slice(4 + 3 * n) };
}
const promised = (a: Int16Array, i: number, w: number): number => {
  const west = i % w ? a[i - 1] : 0,
    north = i >= w ? a[i - w] : 0;
  return i < w ? west : i % w ? (west + north) >> 1 : north;
};

// --- from further out: a pixel a tile ---------------------------------------------------------------------------------
/** How a tile with something on it looks on the zoomed-out map, and the darker pixels strewn over it (packed RGB). */
export const VENUS_LOOKS = {
  frost: [0xffffff, 0xd2dade],
  channel: [0x1c0e05, 0x1c0e05],
  rift: [0x0c0603, 0x3a1e0e],
  foldLit: [0xe8c070, 0xd0a050],
  foldDark: [0x3a2510, 0x2c1a0a],
  slopeLit: [0xe2b866, 0xd2a44e],
  slopeDark: [0x5a3a16, 0x4a2e10],
} as const;
export type VenusLook = keyof typeof VENUS_LOOKS;
export const VENUS_LOOK_IDS = Object.keys(VENUS_LOOKS) as VenusLook[];
/** Which of those tile `i` has (null: bare ground): the folds' wrinkles and the mountains' lit and dark sides are in it. */
export function venusLook(m: VenusGroundMap, i: number): VenusLook | null {
  const on = m.on[i];
  if (!on) return null;
  if (on & VENUS_ON.frost) return 'frost';
  if (on & VENUS_ON.rift) return 'rift';
  if (on & VENUS_ON.channel) return 'channel';
  const x = i % m.w,
    y = Math.floor(i / m.w);
  if (on & VENUS_ON.folds) {
    const k = (((x + Math.round(1.6 * Math.sin(y / 2.3) + 1.2 * Math.sin(y / 5.1 + x / 13))) % 4) + 4) % 4;
    return k === 0 ? 'foldDark' : k === 1 ? 'foldLit' : null;
  }
  const west = m.metres[x ? i - 1 : i + m.w - 1],
    north = m.metres[y ? i - m.w : i],
    up = 2 * m.metres[i] - west - north;
  return up > 250 ? 'slopeLit' : up < -250 ? 'slopeDark' : null;
}
