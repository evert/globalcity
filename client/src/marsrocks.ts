// The rocks and sand on Mars' map: what a rover drives into (shared marsground.ts groundAt), every one of them, for
// everyone, drawn as the test yard draws them (roverpaint.ts) so that what was learnt there reads here. From the map's
// heights as the server has them (a chunk at a time, /map/mars/heights), through the same groundAt the rovers' runner
// uses: a rock drawn is a rock hit. Only zoomed in (a tile ROCKS_MIN_TILE device px or more): a block of tiles at a
// time into a canvas of its own, kept (the least recently drawn let go past KEPT_PX) and blitted; under the rovers,
// their tracks and goals (marsmap.ts).
import { AHEAD, CHUNK, MARS_H, MARS_W, POLE_ROWS, groundAt, type Heights } from '@globalcity/shared';
import { hash } from './roverpaint.ts';

/** Tiles a side of a block, drawn at once into a canvas of its own. */
export const BLOCK = 32;
/** The smallest tile (device px) rocks are drawn on, and the smallest they are drawn on in full (16 art px a tile, as
 *  the yard's; smaller: at half that). */
export const ROCKS_MIN_TILE = 8,
  ROCKS_FULL_TILE = 16;
/** Pixels of blocks kept drawn (4 bytes each): 16 M; more only while those on screen need it. */
export const KEPT_PX = 16 << 20;
/** Blocks kept, drawn or with nothing on them. */
const KEPT_BLOCKS = 2048;
/** Chunks of heights kept (8 KB each), fetched at once, and how long till one that failed is asked for again. */
export const KEPT_CHUNKS = 512;
const FETCHES = 6,
  RETRY_MS = 30_000;
/** A frame's time for drawing blocks anew (ms; the rest the next frame). */
const BUILD_MS = 4;

const CELL = 16,
  BPX = BLOCK * CELL,
  BX = MARS_W / BLOCK,
  BY = MARS_H / BLOCK,
  CX = MARS_W / CHUNK,
  CY = MARS_H / CHUNK;

// ---- the heights ---------------------------------------------------------------------------------------------------

const LOADING = 0;
/** Mars' heights (m) as the server has them (its elevation.bin), a chunk at a time, the most recently used kept. */
export class MarsHeights implements Heights {
  /** chunk cy * CX + cx: its heights, LOADING, or when to ask again after a failure */
  private readonly chunks = new Map<number, Int16Array | number>();
  private fetching = 0;
  private lastKey = -1;
  private last: Int16Array | null = null;
  constructor(
    private readonly url: (cx: number, cy: number) => string,
    private readonly arrived: () => void,
  ) {}

  /** Are the heights of tiles x0..x1, y0..y1 (x round the map, y clamped to it) all here? Asks for those that aren't. */
  ready(x0: number, y0: number, x1: number, y1: number): boolean {
    let ok = true;
    const cy0 = Math.max(0, Math.floor(y0 / CHUNK)),
      cy1 = Math.min(CY - 1, Math.floor(y1 / CHUNK));
    const c0 = Math.floor(x0 / CHUNK),
      c1 = Math.floor(x1 / CHUNK);
    for (let cy = cy0; cy <= cy1; cy++)
      for (let c = c0; c <= c1; c++) {
        const key = cy * CX + (((c % CX) + CX) % CX);
        const v = this.chunks.get(key);
        if (v instanceof Int16Array) {
          this.chunks.delete(key); // (the most recently used last)
          this.chunks.set(key, v);
          continue;
        }
        ok = false;
        if (v === LOADING || (v !== undefined && v > Date.now()) || this.fetching >= FETCHES) continue;
        this.load(key);
      }
    return ok;
  }
  /** A chunk's heights, CHUNK x CHUNK row by row (as /map/mars/heights serves them). */
  put(cx: number, cy: number, h: Int16Array): void {
    this.chunks.set(cy * CX + cx, h);
    this.lastKey = -1;
    if (this.chunks.size > KEPT_CHUNKS)
      for (const [k, v] of this.chunks) {
        if (this.chunks.size <= KEPT_CHUNKS) break;
        if (v !== LOADING) this.chunks.delete(k);
      }
  }
  /** Tile (x, y)'s height: x and y on the map (as groundAt asks), its chunk here (ready). */
  at(x: number, y: number): number {
    const cx = (x / CHUNK) | 0,
      cy = (y / CHUNK) | 0,
      key = cy * CX + cx;
    if (key !== this.lastKey) {
      const v = this.chunks.get(key);
      this.last = v instanceof Int16Array ? v : null;
      this.lastKey = key;
    }
    return this.last ? this.last[(y - cy * CHUNK) * CHUNK + x - cx * CHUNK] : 0;
  }
  clear(): void {
    for (const [k, v] of this.chunks) if (v !== LOADING) this.chunks.delete(k);
    this.lastKey = -1;
  }
  /** chunks kept or on their way */
  get size(): number {
    return this.chunks.size;
  }
  private load(key: number): void {
    const cx = key % CX,
      cy = (key - cx) / CX;
    this.fetching++;
    this.chunks.set(key, LOADING);
    fetch(this.url(cx, cy))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        if (b.byteLength !== CHUNK * CHUNK * 2) throw new Error('size');
        this.put(cx, cy, new Int16Array(b));
      })
      .catch(() => this.chunks.set(key, Date.now() + RETRY_MS))
      .finally(() => {
        this.fetching--;
        this.arrived();
      });
  }
}

// ---- the art: the yard's boulders and sand (roverpaint.ts), in 32-bit pixels -----------------------------------------

/** 0xRRGGBB, alpha -> a pixel of a Uint32Array over ImageData (little-endian: ABGR). */
const px = (c: number, a = 255): number => ((a << 24) | ((c & 0xff) << 16) | (c & 0xff00) | ((c >> 16) & 0xff)) >>> 0;
const ROCK = [0xa08670, 0x7a6252, 0x5e4a3e, 0x45362d].map((c) => px(c)),
  RIM = px(0x2a1e18),
  SHADE = px(0x2e211b);
const DUNE = px(0x4a3429),
  CREST = px(0x6a4c3b),
  TROUGH = px(0x35251d);
/** The colours (pixels) of the boulders and of the sand (for tests). */
export const ROCK_PX: readonly number[] = [...ROCK, RIM],
  SAND_PX: readonly number[] = [DUNE, CREST, TROUGH];
/** The edge of a patch of sand, half over the ground (the yard mixes it half and half). */
const EDGE = 128;
/** Boulders: a few, each a tile's art and a margin round it (the shadow falls past it). */
const ROCKS = 8,
  SPR = 22,
  OFF = 2;
let boulders: Uint32Array[] | null = null;

/** Boulder `i` as the yard draws its rock `i`: lit from the upper left, its shadow to the lower right. */
function boulder(i: number): Uint32Array {
  const out = new Uint32Array(SPR * SPR);
  const cx = 7.5 + (hash(i, 1) - 0.5) * 2,
    cy = 8.5;
  const rx = 5.2 + hash(i, 2) * 1.6,
    ry = 4.2 + hash(i, 3) * 1.2;
  const inside = (u: number, v: number): boolean => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 + (hash(Math.round(u), Math.round(v), i) - 0.5) * 0.25 <= 1;
  for (let v = Math.floor(cy - ry - 1); v <= cy + ry + 3; v++)
    for (let u = Math.floor(cx - rx - 1); u <= cx + rx + 3; u++) {
      const at = (v + OFF) * SPR + u + OFF;
      if (inside(u, v)) {
        const l = ((u - cx) / rx + (v - cy) / ry) / 2;
        const k = l < -0.45 ? ROCK[0] : l < -0.1 ? ROCK[1] : l < 0.3 ? ROCK[2] : ROCK[3];
        out[at] = inside(u - 1, v) && inside(u, v - 1) && inside(u + 1, v) && inside(u, v + 1) ? k : RIM;
      } else if (inside(u - 2, v - 2)) out[at] = SHADE;
    }
  return out;
}

/** The yard's noise (roverpaint.ts noise) over a tile's patch of sand: its lattice's hashes, worked out once a patch. */
const LAT = 8;
const lat4 = new Float64Array(LAT * LAT),
  lat9 = new Float64Array(LAT * LAT);
/** the lattice's first column and row: [4's, 9's] */
const latI = [0, 0],
  latJ = [0, 0];
function lattice(q: Float64Array, k: number, X0: number, Y0: number, s: number, salt: number): void {
  const i0 = (latI[k] = Math.floor(X0 / s)),
    j0 = (latJ[k] = Math.floor(Y0 / s)),
    n = Math.floor((X0 + PATCH - 1) / s) - i0 + 2,
    m = Math.floor((Y0 + PATCH - 1) / s) - j0 + 2;
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) q[j * LAT + i] = hash(i0 + i, j0 + j, salt);
}
/** noise(x, y, s, salt) as roverpaint.ts has it, from lattice k of the patch. */
function latNoise(q: Float64Array, k: number, x: number, y: number, s: number): number {
  const fx = x / s,
    fy = y / s,
    x0 = Math.floor(fx),
    y0 = Math.floor(fy);
  const u = fx - x0,
    v = fy - y0,
    su = u * u * (3 - 2 * u),
    sv = v * v * (3 - 2 * v);
  const at = (y0 - latJ[k]) * LAT + x0 - latI[k];
  return (q[at] * (1 - su) + q[at + 1] * su) * (1 - sv) + (q[at + LAT] * (1 - su) + q[at + LAT + 1] * su) * sv;
}
/** A patch of sand reaches 2 art px past its tile all round. */
const PATCH = CELL + 4;

/** A tile's patch of sand as the yard's: dark ripples running across the map (so that sand next to sand is one dune). */
function sand(out: Uint32Array, tx: number, ty: number, ox: number, oy: number): void {
  const X0 = tx * CELL - 2,
    Y0 = ty * CELL - 2;
  lattice(lat4, 0, X0, Y0, 4, 31);
  lattice(lat9, 1, X0, Y0, 9, 32);
  for (let v = -2; v < CELL + 2; v++) {
    const y = oy + v;
    if (y < 0 || y >= BPX) continue;
    const dv = (v - 7.5) / 8.5;
    for (let u = -2; u < CELL + 2; u++) {
      const x = ox + u;
      if (x < 0 || x >= BPX) continue;
      const du = (u - 7.5) / 9.5,
        d0 = Math.sqrt(du * du + dv * dv);
      if (d0 > 1.23) continue; // (past what the noise can bring in)
      const X = tx * CELL + u,
        Y = ty * CELL + v;
      const d = d0 + (latNoise(lat4, 0, X, Y, 4) - 0.5) * 0.45;
      if (d > 1) continue;
      const r = ((((X * 0.78 + Y * 0.42 + latNoise(lat9, 1, X, Y, 9) * 5) / 3.6) % 1) + 1) % 1;
      const c = r < 0.22 ? CREST : r < 0.45 ? TROUGH : DUNE;
      const at = y * BPX + x;
      out[at] = d > 0.85 && out[at] >>> 24 !== 255 ? (c & 0xffffff) | (EDGE << 24) : c;
    }
  }
}

function rock(out: Uint32Array, spr: Uint32Array, ox: number, oy: number): void {
  for (let v = 0; v < SPR; v++) {
    const y = oy - OFF + v;
    if (y < 0 || y >= BPX) continue;
    for (let u = 0; u < SPR; u++) {
      const c = spr[v * SPR + u],
        x = ox - OFF + u;
      if (c && x >= 0 && x < BPX) out[y * BPX + x] = c;
    }
  }
}

/** what lies on a block's tiles and the ring round them */
const what = new Uint8Array((BLOCK + 2) * (BLOCK + 2));

/** Paints block (bx, by)'s rocks and sand into `out` (BLOCK * 16 art px a side, row by row; 0: nothing), from what
 *  groundAt says lies on each of its tiles, and the edges of those round it that reach into it. False: nothing. */
export function paintBlock(h: Heights, bx: number, by: number, out: Uint32Array, cleared?: ReadonlySet<number>): boolean {
  const W = BLOCK + 2;
  let any = false;
  for (let j = 0; j < W; j++) {
    const ty = by * BLOCK + j - 1;
    for (let i = 0; i < W; i++) {
      const tx = bx * BLOCK + i - 1;
      // (a rock broken or sand filled at a Mars base: clear ground now, marsbase.ts)
      const k = ty < 0 || ty >= MARS_H ? AHEAD.edge : cleared?.has(ty * MARS_W + (((tx % MARS_W) + MARS_W) % MARS_W)) ? AHEAD.clear : groundAt(h, tx, ty);
      what[j * W + i] = k;
      if (k === AHEAD.rock || k === AHEAD.sand) any = true;
    }
  }
  if (!any) return false;
  out.fill(0);
  // the sand first, then the boulders over it (their shadows on it)
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++) if (what[j * W + i] === AHEAD.sand) sand(out, bx * BLOCK + i - 1, by * BLOCK + j - 1, (i - 1) * CELL, (j - 1) * CELL);
  boulders ??= Array.from({ length: ROCKS }, (_, i) => boulder(i));
  for (let j = 0; j < W; j++)
    for (let i = 0; i < W; i++)
      if (what[j * W + i] === AHEAD.rock) {
        const tx = bx * BLOCK + i - 1,
          ty = by * BLOCK + j - 1;
        rock(out, boulders[Math.floor(hash(tx, ty, 12) * ROCKS)], (i - 1) * CELL, (j - 1) * CELL);
      }
  return true;
}

// ---- the blocks --------------------------------------------------------------------------------------------------------

interface Block {
  /** null: nothing on it */
  canvas: HTMLCanvasElement | null;
  /** the frame it was last drawn in */
  used: number;
}

/** The rocks and sand on Mars' map, drawn over its ground. */
export class MarsRockLayer {
  readonly heights: MarsHeights;
  /** block (by * BX + bx) * 2 + (half ? 1 : 0), the most recently drawn last */
  private readonly blocks = new Map<number, Block>();
  private frame = 0;
  private kept = 0;
  /** canvases let go, for the next blocks (full, half) */
  private readonly spare: [HTMLCanvasElement[], HTMLCanvasElement[]] = [[], []];
  private img: ImageData | null = null;
  private pix: Uint32Array | null = null;
  private scratch: HTMLCanvasElement | null = null;

  constructor(arrived: () => void, url = (cx: number, cy: number): string => `/map/mars/heights/${cx}/${cy}`) {
    this.heights = new MarsHeights(url, arrived);
  }

  /** the tiles cleared at the Mars bases (y * MARS_W + x): drawn as clear ground */
  private cleared: ReadonlySet<number> = new Set();
  /** The bases' cleared tiles now: the blocks round those that changed drawn anew. */
  setCleared(next: ReadonlySet<number>): void {
    const changed: number[] = [];
    for (const k of next) if (!this.cleared.has(k)) changed.push(k);
    for (const k of this.cleared) if (!next.has(k)) changed.push(k);
    this.cleared = next;
    for (const k of changed) {
      const x = k % MARS_W,
        y = Math.floor(k / MARS_W);
      for (const [dx, dy] of [
        [0, 0],
        [-1, -1],
        [1, 1],
        [-1, 1],
        [1, -1],
      ]) {
        const bx = Math.floor(((((x + dx) % MARS_W) + MARS_W) % MARS_W) / BLOCK),
          by = Math.floor((y + dy) / BLOCK);
        for (const half of [0, 1]) this.drop((by * BX + bx) * 2 + half);
      }
    }
  }
  private drop(key: number): void {
    const b = this.blocks.get(key);
    if (!b) return;
    this.blocks.delete(key);
    if (b.canvas) {
      this.kept -= b.canvas.width * b.canvas.width;
      b.canvas.width = b.canvas.height = 0;
    }
  }

  /** Draws the blocks in view: tiles x0..x1, y0..y1, `s` device px each, tile (0, 0)'s corner at (ox, oy). Returns how
   *  many are still to be drawn (out of time this frame; those waiting for their heights ask for a frame when here). */
  draw(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, s: number, ox: number, oy: number, timed: boolean): number {
    if (s < ROCKS_MIN_TILE) return 0;
    const half = s < ROCKS_FULL_TILE ? 1 : 0;
    this.frame++;
    const bx0 = Math.max(0, Math.floor(x0 / BLOCK)),
      bx1 = Math.min(BX - 1, Math.floor(x1 / BLOCK)),
      by0 = Math.max(0, Math.floor(y0 / BLOCK)),
      by1 = Math.min(BY - 1, Math.floor(y1 / BLOCK));
    const t0 = performance.now();
    let built = false,
      left = 0;
    for (let by = by0; by <= by1; by++)
      for (let bx = bx0; bx <= bx1; bx++) {
        const key = (by * BX + bx) * 2 + half;
        let b = this.blocks.get(key);
        if (b) this.blocks.delete(key);
        else {
          if (timed && built && performance.now() - t0 > BUILD_MS) {
            left++;
            continue;
          }
          const tx = bx * BLOCK,
            ty = by * BLOCK;
          if (ty + BLOCK < POLE_ROWS || ty - 1 >= MARS_H - POLE_ROWS) b = { canvas: null, used: 0 }; // (past the poles: nothing)
          else if (!this.heights.ready(tx - 2, ty - 2, tx + BLOCK + 1, ty + BLOCK + 1)) continue;
          else {
            b = this.build(bx, by, half);
            built = true;
          }
        }
        this.blocks.set(key, b);
        b.used = this.frame;
        if (!b.canvas) continue;
        const sx = Math.round(bx * BLOCK * s) + ox,
          sy = Math.round(by * BLOCK * s) + oy;
        g.drawImage(b.canvas, sx, sy, Math.round((bx + 1) * BLOCK * s) + ox - sx, Math.round((by + 1) * BLOCK * s) + oy - sy);
      }
    if (built) this.prune();
    return left;
  }

  /** Lets every block and height go (leaving Mars). */
  clear(): void {
    this.blocks.clear();
    this.kept = 0;
    this.spare[0].length = this.spare[1].length = 0;
    this.img = this.pix = null;
    if (this.scratch) this.scratch.width = this.scratch.height = 0;
    this.scratch = null;
    this.heights.clear();
  }

  /** How many blocks and their pixels are kept (for tests). */
  get size(): { blocks: number; px: number } {
    return { blocks: this.blocks.size, px: this.kept };
  }

  private build(bx: number, by: number, half: number): Block {
    if (!this.pix) {
      this.img = new ImageData(BPX, BPX);
      this.pix = new Uint32Array(this.img.data.buffer);
    }
    if (!paintBlock(this.heights, bx, by, this.pix, this.cleared)) return { canvas: null, used: 0 };
    const n = half ? BPX / 2 : BPX;
    const c = this.spare[half].pop() ?? Object.assign(document.createElement('canvas'), { width: n, height: n });
    const g = c.getContext('2d')!;
    if (half) {
      // drawn in full, then halved
      if (!this.scratch) this.scratch = Object.assign(document.createElement('canvas'), { width: BPX, height: BPX });
      this.scratch.getContext('2d')!.putImageData(this.img!, 0, 0);
      g.clearRect(0, 0, n, n);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(this.scratch, 0, 0, n, n);
    } else g.putImageData(this.img!, 0, 0);
    this.kept += n * n;
    return { canvas: c, used: 0 };
  }

  /** Lets the least recently drawn blocks go, past KEPT_PX or KEPT_BLOCKS (not those drawn this frame). */
  private prune(): void {
    for (const [key, b] of this.blocks) {
      if (this.kept <= KEPT_PX && this.blocks.size <= KEPT_BLOCKS) break;
      if (b.used === this.frame) break; // (the rest are newer still)
      this.blocks.delete(key);
      if (!b.canvas) continue;
      const n = b.canvas.width;
      this.kept -= n * n;
      const pool = this.spare[n === BPX ? 0 : 1];
      if (pool.length < 4) pool.push(b.canvas);
      else b.canvas.width = b.canvas.height = 0;
    }
  }
}
