// What lies on Venus, drawn into its ground (shared venusground.ts VENUS_ON): metal frost, lava channels, the old folded
// hills and the slopes of the mountains. From close by in art pixels (16 to a tile), a chunk at a time; from further out
// a pixel a tile, as the map's images have it (venusLook: the server draws those). Over a map view it is drawn instead,
// without the mountains' slopes (a view has those), so that both can be read at once. Nothing of a tile's is drawn on
// another tile, but a channel's bank.
import { CHUNK, VENUS_LOOKS, VENUS_ON, VENUS_SQUARE, channelCourse, copy, venusLook, venusSurfaces, type VenusGroundMap } from '@globalcity/shared';
import { venusGroundLoader, type VenusGroundLoader } from './venusviews.ts';

/** Art pixels along a tile. */
const A = 16;
const N = CHUNK * A;
const { frost: FROST, folds: FOLDS, mountain: MOUNTAIN } = VENUS_ON;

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
 *  m: `squares` tile by tile (venusTiles); `flat`: without the mountains' slopes. */
export function surfacePixels(squares: VenusGroundMap, m: VenusGroundMap, cx: number, cy: number, flat = false): Uint8ClampedArray | null {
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
    drift = blotches(6, 8);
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
    }
  // the channels, over the lot: a winding bed (channelCourse) with a bank, ropes of old lava in it
  const line: [number, number][] = [],
    S = CHUNK / VENUS_SQUARE;
  for (let y = -1; y <= S; y++)
    for (let x = -1; x <= S; x++) if (cy * S + y >= 0 && cy * S + y < squares.h) line.push(...channelCourse(squares, cx * S + x, cy * S + y));
  const rope = blotches(5, 10),
    wide = blotches(21, 11);
  const bed = (dx: number, dy: number, r0: number, c: (X: number, Y: number) => number): void => {
    for (const [x, y] of line) {
      const X = Math.round((x - tx0) * A + dx),
        Y = Math.round((y - ty0) * A + dy),
        r = r0 + 3 * wide(x * A, y * A);
      if (X < -12 || Y < -12 || X > N + 12 || Y > N + 12) continue;
      for (let j = -Math.ceil(r); j <= r; j++) for (let i = -Math.ceil(r); i <= r; i++) if (i * i + j * j <= r * r) put(X + i, Y + j, c(X + i, Y + j));
    }
  };
  const [wx, wy] = [tx0 * A, ty0 * A];
  bed(1.4, 1.8, 6, () => 0xe8c070);
  bed(-1, -1, 6, () => 0x3a2510);
  bed(0, 0, 5, (X, Y) => {
    const v = rope(wx + X + 0.5 * Y, wy + Y - 0.5 * X);
    return v > 0.7 ? 0x4a2e10 : v > 0.6 && (X + Y) & 1 ? 0x3a2510 : 0x1c0f06;
  });
  return px;
}

/** What lies on the square of tile (x, y), in words (none: the plain, or it isn't known yet). */
export function venusOn(x: number, y: number): string[] {
  const m = venusGroundLoader.get(),
    { surface } = copy.venusMissions.map;
  return m ? venusSurfaces(m.on[Math.floor(y / VENUS_SQUARE) * m.w + Math.floor(x / VENUS_SQUARE)]).map((s) => surface[s]) : [];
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
    const m = this.ground.tiles();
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
    const m = this.ground.tiles();
    if (!m) return undefined;
    const key = `${cx},${cy}${half ? 'h' : ''}${flat ? 'f' : ''}`;
    let k = this.chunks.get(key);
    if (!k) {
      if (budget.left < 1) return undefined;
      const px = surfacePixels(this.ground.get()!, m, cx, cy, flat);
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
