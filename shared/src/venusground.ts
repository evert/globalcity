// Venus' ground, by landing square (VENUS_SQUARE tiles a side; a tile counts as its square does): how high it is, how rough and how hot (venusGround), and what lies on it (VenusSurface), for
// the server's rules and the client's map, map views and tile cards. Both read it from one VenusGroundMap: the server
// makes it from the world's elevation.bin and roughness.bin (server/src/venusground.ts, venussites.ts) and sends it packed, once, to a client that opens the
// Venus map (GET VENUS_GROUND_URL), so they never disagree about a square. venusTiles is how it is drawn, tile by tile.
import { venusSurface } from './sun.ts';

/** A landing square is so many tiles a side: a lander comes down somewhere in it, and all of it is alike. */
export const VENUS_SQUARE = 4;
/** Heights are to this many metres (Magellan's own were no better). */
export const VENUS_HEIGHT_STEP = 10;
/** Roughness goes from 1, smooth lava, to this. */
export const VENUS_ROUGH_MAX = 5;
/** What lies on a square, for all to see on the map (bits; it can be more than one: frost is on mountains only). What a
 *  lander finds there goes by the same bits, so what shows is what counts. */
export const VENUS_ON = { mountain: 1, folds: 2, frost: 4, channel: 8 } as const;
export type VenusSurface = keyof typeof VENUS_ON;
/** What `on` says of a square, what is told first first (a mountain under frost is just frost). */
export const venusSurfaces = (on: number): VenusSurface[] =>
  (['frost', 'channel', 'folds', 'mountain'] as const).filter((s) => on & VENUS_ON[s] && !(s === 'mountain' && on & VENUS_ON.frost));
/** Where the client gets the map (packVenusGround). */
export const VENUS_GROUND_URL = '/map/venus/ground';

export interface VenusGroundMap {
  w: number;
  h: number;
  /** per square (or tile: venusTiles), row-major: metres above the mean radius, in whole VENUS_HEIGHT_STEPs */
  metres: Int16Array;
  /** 1 to VENUS_ROUGH_MAX */
  rough: Uint8Array;
  /** what lies on it (VENUS_ON) */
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

/** The ground of square (x, y): east and west go round, and past a pole is the pole. */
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

/** The ground under tile (x, y): its square's. */
export const venusGroundAt = (m: VenusGroundMap, x: number, y: number): VenusGround =>
  venusGround(m, Math.floor(x / VENUS_SQUARE), Math.floor(y / VENUS_SQUARE));
/** As sent: w and h (Uint16, little-endian), then each square's height less what its neighbours west and north promise,
 *  low bytes and then high bytes, then the roughness, then what lies on it. (Small once gzipped: about 50 KB.) */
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

// --- how it is drawn -------------------------------------------------------------------------------------------------------
const noise = (a: number, b: number, c: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263 + c * 1_442_695_041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
/** Smooth noise, 0 to 1 (it goes round after `round`). */
function blotch(x: number, y: number, round: number): number {
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    e = (t: number): number => t * t * (3 - 2 * t),
    [u, v] = [e(x - x0), e(y - y0)],
    c = (i: number, j: number): number => noise((x0 + i) % Math.floor(round), y0 + j, 41);
  return (c(0, 0) * (1 - u) + c(1, 0) * u) * (1 - v) + (c(0, 1) * (1 - u) + c(1, 1) * u) * v;
}
/** How the lava channel runs through square (sx, sy): points along it (tiles, some way over the date line too), in a bend to
 *  each square beside it that has one. Empty: it has none. */
export function channelCourse(m: VenusGroundMap, sx: number, sy: number): [number, number][] {
  const n = VENUS_SQUARE,
    east = (x: number): number => ((x % m.w) + m.w) % m.w,
    is = (dx: number, dy: number): boolean => sy + dy >= 0 && sy + dy < m.h && !!(m.on[(sy + dy) * m.w + east(sx + dx)] & VENUS_ON.channel);
  if (!is(0, 0)) return [];
  const j = (dx: number, dy: number, c: number): number => noise(east(sx + dx), sy + dy, c) - 0.5,
    c: [number, number] = [sx * n + n / 2 + 1.9 * j(0, 0, 31), sy * n + n / 2 + 1.9 * j(0, 0, 32)],
    to: [number, number][] = [];
  // (over an edge at the same spot from both sides; of four squares in a block one edge is left out, or it runs in a ring)
  const ring = (dy: number): boolean => is(0, dy) && is(1, dy),
    ringW = (dy: number): boolean => is(0, dy) && is(-1, dy);
  if (is(1, 0) && !ring(-1)) to.push([(sx + 1) * n, sy * n + n / 2 + 2 * j(0, 0, 33)]);
  if (is(-1, 0) && !ringW(-1)) to.push([sx * n, sy * n + n / 2 + 2 * j(-1, 0, 33)]);
  if (is(0, 1)) to.push([sx * n + n / 2 + 2 * j(0, 0, 34), (sy + 1) * n]);
  if (is(0, -1)) to.push([sx * n + n / 2 + 2 * j(0, -1, 34), sy * n]);
  for (const [dx, dy] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    if (is(dx, dy) && !is(dx, 0) && !is(0, dy)) to.push([(sx + (dx > 0 ? 1 : 0)) * n, (sy + (dy > 0 ? 1 : 0)) * n]);
  const out: [number, number][] = [];
  const curve = (p: [number, number], q: [number, number], r: [number, number]): void => {
    for (let k = 0; k <= 32; k++) {
      const t = k / 32,
        u = 1 - t,
        // (and a winding of its own on the way)
        w = 0.28 * Math.sin(t * Math.PI) * Math.sin(t * 9 + 6 * j(0, 0, 35));
      out.push([u * u * p[0] + 2 * u * t * q[0] + t * t * r[0] + w, u * u * p[1] + 2 * u * t * q[1] + t * t * r[1] - w]);
    }
  };
  if (to.length === 2) curve(to[0], c, to[1]);
  else if (!to.length) curve([c[0] - 1, c[1] + 0.4], c, [c[0] + 1, c[1] - 0.4]);
  else for (const t of to) curve(t, [(t[0] + c[0]) / 2 + 0.5 * j(0, 0, 36), (t[1] + c[1]) / 2], c);
  return out;
}
/** The map tile by tile, as it is drawn: what lies on a square fills it, worn back here and there where it ends (it is
 *  never on the next square), a channel winds through it, and the heights run on from one to the next. */
export function venusTiles(m: VenusGroundMap): VenusGroundMap {
  const n = VENUS_SQUARE,
    w = m.w * n,
    h = m.h * n,
    out: VenusGroundMap = { w, h, metres: new Int16Array(w * h), rough: new Uint8Array(w * h), on: new Uint8Array(w * h) },
    { channel } = VENUS_ON,
    fills = [VENUS_ON.frost, VENUS_ON.folds, VENUS_ON.mountain];
  const at = (x: number, y: number): number => Math.max(0, Math.min(m.h - 1, y)) * m.w + (((x % m.w) + m.w) % m.w);
  const tile = (x: number, y: number): number => y * w + (((x % w) + w) % w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = Math.floor(x / n),
        sy = Math.floor(y / n),
        s = sy * m.w + sx,
        i = y * w + x,
        // (from the squares' middles)
        u = (x + 0.5) / n - 0.5,
        v = (y + 0.5) / n - 0.5,
        x0 = Math.floor(u),
        y0 = Math.floor(v),
        mix = (a: number, b: number, k: number): number => a + (b - a) * k;
      out.metres[i] = mix(
        mix(m.metres[at(x0, y0)], m.metres[at(x0 + 1, y0)], u - x0),
        mix(m.metres[at(x0, y0 + 1)], m.metres[at(x0 + 1, y0 + 1)], u - x0),
        v - y0,
      );
      out.rough[i] = m.rough[s];
      if (!(m.on[s] & ~channel)) continue;
      // (how much of the ground around it is the same: less at an edge, least at a corner; worn back in bays)
      const bay = blotch(x / 3, y / 3, w / 3) - 0.5,
        core = (x + 1) % n > 1 && (y + 1) % n > 1;
      for (const f of fills) {
        if (!(m.on[s] & f)) continue;
        const is = (a: number, b: number): number => (m.on[at(a, b)] & f ? 1 : 0);
        const same = mix(mix(is(x0, y0), is(x0 + 1, y0), u - x0), mix(is(x0, y0 + 1), is(x0 + 1, y0 + 1), u - x0), v - y0);
        if (core || same + 0.75 * bay > 0.5) out.on[i] |= f;
      }
    }
  // the channels, two tiles wide
  for (let sy = 0; sy < m.h; sy++)
    for (let sx = 0; sx < m.w; sx++)
      for (const [x, y] of channelCourse(m, sx, sy))
        for (const [dx, dy] of [
          [-0.45, -0.45],
          [0.45, -0.45],
          [-0.45, 0.45],
          [0.45, 0.45],
        ]) {
          const X = Math.floor(x + dx),
            Y = Math.floor(y + dy);
          // (over a corner it only just touches the squares beside it)
          if (Y >= 0 && Y < h && m.on[at(Math.floor(X / n), Math.floor(Y / n))] & channel) out.on[tile(X, Y)] |= channel;
        }
  return out;
}

// --- from further out: a pixel a tile ---------------------------------------------------------------------------------
/** How a tile with something on it looks on the zoomed-out map, and the darker pixels strewn over it (packed RGB). */
export const VENUS_LOOKS = {
  frost: [0xffffff, 0xd2dade],
  channel: [0x1c0e05, 0x1c0e05],
  foldLit: [0xe8c070, 0xd0a050],
  foldDark: [0x3a2510, 0x2c1a0a],
  slopeLit: [0xe2b866, 0xd2a44e],
  slopeDark: [0x5a3a16, 0x4a2e10],
} as const;
export type VenusLook = keyof typeof VENUS_LOOKS;
export const VENUS_LOOK_IDS = Object.keys(VENUS_LOOKS) as VenusLook[];
/** Which of those tile `i` of venusTiles has (null: bare ground): the folds' wrinkles and the mountains' lit and dark sides are in it. */
export function venusLook(m: VenusGroundMap, i: number): VenusLook | null {
  const on = m.on[i];
  if (!on) return null;
  if (on & VENUS_ON.frost) return 'frost';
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
