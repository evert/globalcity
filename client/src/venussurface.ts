// What lies on Venus, drawn into its ground (shared venusground.ts VENUS_ON): metal frost, lava channels, the old folded
// hills, the chasmata and the slopes of the mountains. From close by in art pixels (16 to a tile), a chunk at a time;
// from further out a pixel a tile, as the map's images have it (venusLook: the server draws those). Over a map view it is
// drawn instead, without the mountains' slopes (a view has those), so that both can be read at once. Nothing of a tile's is drawn on another tile, but a channel's bank.
import { CHUNK, VENUS_LOOKS, VENUS_ON, copy, venusLook, venusSurfaces, type VenusGroundMap } from '@globalcity/shared';
import { venusGroundLoader, type VenusGroundLoader } from './venusviews.ts';

/** Art pixels along a tile. */
const A = 16;
const N = CHUNK * A;
const { frost: FROST, channel: CHANNEL, folds: FOLDS, rift: RIFT, mountain: MOUNTAIN } = VENUS_ON;

const hash = (a: number, b: number, c = 0): number => {
  let h = (a * 374_761_393 + b * 668_265_263 + c * 1_442_695_041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
/** Smooth noise, 0 to 1, in blotches `size` px wide. (Its corners are kept: most pixels have those of the last.) */
function blotches(size: number, c: number): (x: number, y: number) => number {
  let lx = NaN,
    ly = NaN,
    p = 0,
    q = 0,
    r = 0,
    s = 0;
  return (x, y) => {
    const u = x / size,
      v = y / size,
      ix = Math.floor(u),
      iy = Math.floor(v);
    if (ix !== lx || iy !== ly) {
      [lx, ly] = [ix, iy];
      p = hash(ix, iy, c);
      q = hash(ix + 1, iy, c);
      r = hash(ix, iy + 1, c);
      s = hash(ix + 1, iy + 1, c);
    }
    let fx = u - ix,
      fy = v - iy;
    fx *= fx * (3 - 2 * fx);
    fy *= fy * (3 - 2 * fy);
    return (p + (q - p) * fx) * (1 - fy) + (r + (s - r) * fx) * fy;
  };
}

/** The ground of chunk (cx, cy) as RGBA art pixels, N x N (see-through where there is nothing); null: nothing on it.
 *  `flat`: without the mountains' slopes. */
export function surfacePixels(m: VenusGroundMap, cx: number, cy: number, flat = false): Uint8ClampedArray | null {
  const all = flat ? ~MOUNTAIN : ~0;
  const on = (x: number, y: number): number => (y < 0 || y >= m.h ? 0 : m.on[y * m.w + (((x % m.w) + m.w) % m.w)] & all);
  const metres = (x: number, y: number): number => m.metres[Math.max(0, Math.min(m.h - 1, y)) * m.w + (((x % m.w) + m.w) % m.w)];
  const tx0 = cx * CHUNK,
    ty0 = cy * CHUNK;
  let any = false;
  for (let y = 0; y < CHUNK && !any; y++) for (let x = 0; x < CHUNK && !any; x++) any = on(tx0 + x, ty0 + y) > 0;
  if (!any) return null;
  const px = new Uint8ClampedArray(N * N * 4);
  const put = (x: number, y: number, c: number): void => {
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const o = (y * N + x) * 4;
    px[o] = c >> 16;
    px[o + 1] = (c >> 8) & 255;
    px[o + 2] = c & 255;
    px[o + 3] = 255;
  };
  const spur = blotches(9, 2),
    spur2 = blotches(9, 2),
    bend = blotches(40, 4),
    gap = blotches(7, 5),
    fray = blotches(4, 7),
    drift = blotches(6, 8),
    wall = blotches(5, 10),
    deeper = blotches(8, 11),
    ledge = blotches(5, 13);
  /** How far pixel (i, j) of tile (x, y) is from the nearest tile without `bit` (px, 2 tiles away at most). */
  const inside = (x: number, y: number, bit: number): ((i: number, j: number) => number) => {
    const out: [number, number][] = [];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && !(on(x + dx, y + dy) & bit)) out.push([dx * A, dy * A]);
    if (!out.length) return () => 2 * A;
    return (i, j) => {
      let d = 2 * A;
      for (const [a, b] of out) {
        const u = i < a ? a - i : i >= a + A ? i - a - A + 1 : 0,
          v = j < b ? b - j : j >= b + A ? j - b - A + 1 : 0;
        d = Math.min(d, Math.hypot(u, v));
      }
      return d;
    };
  };

  for (let y = 0; y < CHUNK; y++)
    for (let x = 0; x < CHUNK; x++) {
      const wx = tx0 + x,
        wy = ty0 + y,
        b = on(wx, wy);
      if (!b) continue;
      const each = (f: (i: number, j: number, X: number, Y: number) => number | null): void => {
        for (let j = 0; j < A; j++)
          for (let i = 0; i < A; i++) {
            const c = f(i, j, wx * A + i, wy * A + j);
            if (c !== null) put(x * A + i, y * A + j, c);
          }
      };
      // a mountain: spurs running down it, lit from the north-west, steeper the closer they are
      if (b & MOUNTAIN && !(b & FOLDS)) {
        const d = inside(wx, wy, MOUNTAIN),
          gx = metres(wx + 1, wy) - metres(wx - 1, wy),
          gy = metres(wx, wy + 1) - metres(wx, wy - 1),
          steep = Math.min(1, Math.hypot(gx, gy) / 2600),
          lit = gx + gy > 0;
        each((i, j, X, Y) => {
          if (d(i, j) < 1 + 3 * hash(X, Y, 1)) return null;
          const r = spur(X + Y * 0.4, Y - X * 0.4),
            r2 = spur2(X + 1.5 + (Y + 1.5) * 0.4, Y + 1.5 - (X + 1.5) * 0.4),
            s = (r2 - r) * 5 + (lit ? -0.25 : 0.25) * (0.5 + steep);
          return s > 0.5 ? 0x4a2e10 : s < -0.5 ? 0xe8c070 : s > 0.36 && (X + Y) & 1 ? 0x5a3a16 : s < -0.36 && (X + Y) & 1 ? 0xd2a44e : null;
        });
      }
      // the folds: ridge after ridge, lit on one side, with gaps where they cross
      if (b & FOLDS) {
        const d = inside(wx, wy, FOLDS);
        each((i, j, X, Y) => {
          if (d(i, j) < 1 + 3 * hash(X, Y, 3)) return null;
          const k = ((X + 12 + 5 * Math.sin(Y / 9) + 9 * bend(X, Y) + 3 * Math.sin(Y / 23 + X / 60)) % 11) | 0;
          if (k === 2 || k > 5 || gap(X, Y) < 0.24) return null;
          return k === 0
            ? 0xe8c070
            : k === 1
              ? hash(X, Y, 6) < 0.6
                ? 0xe8c070
                : 0xc3943f
              : k === 3 || k === 4
                ? 0x3a2510
                : k === 5 && (X + Y) & 1
                  ? 0x523619
                  : null;
        });
      }
      // frost: white, frayed at its edges, the rock through it here and there
      if (b & FROST) {
        const d = inside(wx, wy, FROST);
        each((i, j, X, Y) => {
          const e = d(i, j) - 6.5 * fray(X, Y) - 1;
          if (e < 0) return null;
          const n = drift(X, Y);
          if (e < 1.2) return 0xbfc6c8;
          if (n < 0.17) return null;
          return n < 0.24 ? 0x8a8f90 : n > 0.72 || hash(X, Y, 9) < 0.06 ? 0xd9dfe0 : 0xffffff;
        });
      }
      // a chasma: its far wall in shadow, ledges, the near rim lit, and the dark below
      if (b & RIFT) {
        const d = inside(wx, wy, RIFT);
        each((i, j, X, Y) => {
          const q = d(i, j),
            e = q - 5 * wall(X, Y);
          if (e < 0) return null;
          // (which side of it: is there less of it up-left or down-right?)
          const near = d(i + 3, j + 3) < q;
          if (e < 1.6) return near ? 0xe8c070 : 0x2a1808;
          const deep = e - 5 * deeper(X, Y);
          if (deep > 3.5) return hash(X >> 1, Y, 12) < 0.04 ? 0x2a1808 : 0x0c0603;
          return ledge(X, Y * 2) > 0.58 ? (near ? 0x8b6126 : 0x523619) : near ? 0x4a2e14 : 0x2a1808;
        });
      }
    }
  // the channels, over the lot: from tile to tile in bends, dark, with a bank
  const line: [number, number][] = [];
  const bends = (x: number, y: number): void => {
    const is = (dx: number, dy: number): boolean => !!(on(x + dx, y + dy) & CHANNEL);
    const mid = (c: number): number => Math.round(A / 2 + 5 * (hash(x, y, c) - 0.5));
    const c: [number, number] = [x * A + mid(20), y * A + mid(21)];
    const to: [number, number][] = [];
    // (where it leaves the tile: the same spot on both sides of the edge)
    if (is(1, 0)) to.push([(x + 1) * A, y * A + 8 + Math.round(8 * (hash(x, y, 22) - 0.5))]);
    if (is(-1, 0)) to.push([x * A, y * A + 8 + Math.round(8 * (hash(x - 1, y, 22) - 0.5))]);
    if (is(0, 1)) to.push([x * A + 8 + Math.round(8 * (hash(x, y, 23) - 0.5)), (y + 1) * A]);
    if (is(0, -1)) to.push([x * A + 8 + Math.round(8 * (hash(x, y - 1, 23) - 0.5)), y * A]);
    for (const [dx, dy] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ])
      if (is(dx, dy) && !is(dx, 0) && !is(0, dy)) to.push([(x + (dx > 0 ? 1 : 0)) * A, (y + (dy > 0 ? 1 : 0)) * A]);
    const curve = (p: [number, number], q: [number, number], r: [number, number]): void => {
      for (let k = 0; k <= 24; k++) {
        const t = k / 24,
          u = 1 - t;
        line.push([u * u * p[0] + 2 * u * t * q[0] + t * t * r[0], u * u * p[1] + 2 * u * t * q[1] + t * t * r[1]]);
      }
    };
    if (to.length === 2) curve(to[0], c, to[1]);
    else if (!to.length) curve([c[0] - 4, c[1]], c, [c[0] + 4, c[1]]);
    else for (const t of to) curve(t, [(t[0] + c[0]) / 2, (t[1] + c[1]) / 2], c);
  };
  for (let y = -1; y <= CHUNK; y++) for (let x = -1; x <= CHUNK; x++) if (on(tx0 + x, ty0 + y) & CHANNEL) bends(tx0 + x, ty0 + y);
  const disc = (dx: number, dy: number, r: number, c: number): void => {
    for (const [x, y] of line) {
      const X = Math.round(x - tx0 * A + dx),
        Y = Math.round(y - ty0 * A + dy);
      for (let j = -Math.ceil(r); j <= r; j++) for (let i = -Math.ceil(r); i <= r; i++) if (i * i + j * j <= r * r) put(X + i, Y + j, c);
    }
  };
  disc(0.8, 1, 2.9, 0xe8c070);
  disc(-0.5, -0.5, 2.8, 0x3a2510);
  disc(0, 0, 2.3, 0x140903);
  return px;
}

/** What lies on tile (x, y), in words (none: the plain, or it isn't known yet). */
export function venusOn(x: number, y: number): string[] {
  const m = venusGroundLoader.get(),
    { surface } = copy.venusMissions.map;
  return m ? venusSurfaces(m.on[y * m.w + x]).map((s) => surface[s]) : [];
}

interface Kept {
  canvas: HTMLCanvasElement | null;
  used: number;
}
/** Pixels of chunks kept drawn (of one in full 1024 x 1024; at half the size, for further out, a quarter of that). */
const KEPT_PX = 26 * N * N;

export class VenusSurfaceLayer {
  private readonly chunks = new Map<string, Kept>();
  private far: HTMLCanvasElement | null = null;
  private frame = 0;
  constructor(private readonly ground: VenusGroundLoader) {}

  /** The whole world, a pixel a tile, for over a map view; null: not here yet. */
  world(): HTMLCanvasElement | null {
    const m = this.ground.get();
    if (!m || this.far) return this.far;
    const [c, g] = canvas(m.w, m.h),
      img = g.createImageData(m.w, m.h);
    for (let i = 0; i < m.on.length; i++) {
      const l = venusLook(m, i);
      if (!l || l === 'slopeLit' || l === 'slopeDark') continue;
      const k = VENUS_LOOKS[l][0];
      img.data.set([k >> 16, (k >> 8) & 255, k & 255, 255], i * 4);
    }
    g.putImageData(img, 0, 0);
    return (this.far = c);
  }
  /** Chunk (cx, cy) from close by; null: there is nothing on it; undefined: not drawn yet (`budget` is up, or the
   *  ground isn't here). `half`: at half the size; `flat`: for over a map view. */
  chunk(cx: number, cy: number, half: boolean, flat: boolean, budget: { left: number }): HTMLCanvasElement | null | undefined {
    const m = this.ground.get();
    if (!m) return undefined;
    const key = `${cx},${cy}${half ? 'h' : ''}${flat ? 'f' : ''}`;
    let k = this.chunks.get(key);
    if (!k) {
      if (budget.left < 1) return undefined;
      const px = surfacePixels(m, cx, cy, flat);
      k = { canvas: null, used: 0 };
      if (px) {
        budget.left--;
        const [c, g] = canvas(N, N);
        g.putImageData(new ImageData(px as Uint8ClampedArray<ArrayBuffer>, N, N), 0, 0);
        k.canvas = c;
        if (half) {
          const [h, q] = canvas(N / 2, N / 2);
          q.drawImage(c, 0, 0, N / 2, N / 2);
          k.canvas = h;
          c.width = c.height = 0;
        }
      }
      this.chunks.set(key, k);
      if (px) this.prune();
    }
    k.used = ++this.frame;
    return k.canvas;
  }
  private prune(): void {
    const drawn = [...this.chunks].filter(([, k]) => k.canvas).sort((a, b) => a[1].used - b[1].used);
    let px = drawn.reduce((s, [, k]) => s + k.canvas!.width ** 2, 0);
    for (const [key, k] of drawn) {
      if (px <= KEPT_PX) break;
      px -= k.canvas!.width ** 2;
      this.chunks.delete(key);
    }
  }
}
function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}
