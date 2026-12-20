// Drawing the plots (chunks) of the zoomed-in map for the first time, a little each frame, so that the map keeps moving
// while new ones come into view: which ones first, for how long a frame, and the tile pictures put together in memory
// (one image handed to the canvas, not a drawImage for each of the 4096 tiles).
import { CHUNK, TILE_PX } from '@globalcity/shared';
import type { SpriteSheet } from './assets.ts';

/** Time for drawing plots in a frame (ms), while the map moves and while it stands still (nothing to keep smooth: the
 *  picture is there sooner); and for those about to come into view, when all on the screen are drawn. */
export const BUILD_MS = 5,
  BUILD_STILL_MS = 10,
  AHEAD_MS = 3;
/** A plot is drawn so many rows of tiles at a time; the clock is looked at in between. */
export const BAND = 8;
/** The plots the view gets to within this long are drawn ahead (ms), a plot away at most. */
const AHEAD_REACH_MS = 400;

/** A plot to draw; `stands`: an older or coarser picture of it is on the screen meanwhile. */
export interface Wanted {
  key: string;
  cx: number;
  cy: number;
  tiles: Uint32Array;
  stands: boolean;
}

/** In which order to draw plots: the one begun, then those with nothing to show yet, the nearest to the middle of the
 *  screen (ccx, ccy; in plots) first. Sorts in place. */
export function buildOrder<T extends Pick<Wanted, 'key' | 'cx' | 'cy' | 'stands'>>(want: T[], ccx: number, ccy: number, begun?: string): T[] {
  const far = (w: T): number => (w.key === begun ? -1 : (w.cx + 0.5 - ccx) ** 2 + (w.cy + 0.5 - ccy) ** 2 + (w.stands ? 1e9 : 0));
  return want.sort((a, b) => far(a) - far(b));
}

/** Draw plots until `end` (by the clock `now`): `step` draws a band of one and says whether the plot is done. One band is
 *  drawn however late it is. Returns how many plots are left. */
export function buildUntil<T>(want: readonly T[], step: (w: T) => boolean, end: number, now: () => number = () => performance.now()): number {
  for (let i = 0; i < want.length;)
    if (step(want[i])) {
      if (++i < want.length && now() >= end) return want.length - i;
    } else if (now() >= end) return want.length - i;
  return 0;
}

/** Where the camera is going: its speed (tiles a ms), from where it was each frame. */
export class Heading {
  private x = NaN;
  private y = NaN;
  private zoom = NaN;
  private t = 0;
  private vx = 0;
  private vy = 0;
  /** It moved since the last frame. */
  moving = false;

  frame(x: number, y: number, zoom: number, t: number): void {
    const dt = t - this.t,
      dx = x - this.x,
      dy = y - this.y;
    this.moving = dx !== 0 || dy !== 0 || zoom !== this.zoom; // (the first frame too: NaN)
    // (a jump, another zoom or a pause: not a pan)
    if (zoom !== this.zoom || dt <= 0 || dt > 250 || !(Math.abs(dx) < CHUNK && Math.abs(dy) < CHUNK)) this.vx = this.vy = 0;
    else {
      this.vx += (dx / dt - this.vx) * 0.5;
      this.vy += (dy / dt - this.vy) * 0.5;
    }
    this.x = x;
    this.y = y;
    this.zoom = zoom;
    this.t = t;
  }
  /** How far it gets in a moment (tiles). */
  ahead(): { x: number; y: number } {
    const at = (v: number): number => Math.max(-CHUNK, Math.min(CHUNK, v * AHEAD_REACH_MS));
    return { x: at(this.vx), y: at(this.vy) };
  }
}

const T = TILE_PX,
  H = T / 2;

/** The test picture for readsTrue: `w` x `h` pixels (RGBA), opaque, nearly all of them another colour. */
export function probePixels(w: number, h: number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([(i * 37) & 255, (i * 91 + (i >> 8) * 59 + 13) & 255, (i * 53 + 101) & 255, 255], i * 4);
  return px;
}
/** Is what was read back from a canvas (`read`) the picture put there (`put`), pixel for pixel? */
export function sameProbe(put: Uint8ClampedArray, read: Uint8ClampedArray): boolean {
  if (put.length !== read.length) return false;
  for (let i = 0; i < put.length; i++) if (put[i] !== read[i]) return false;
  return true;
}
let readsTrue: boolean | undefined;
/** Does this browser give back the pixels drawn on a canvas? Not where it hides them against fingerprinting (white,
 *  random or speckled; Firefox's settings, extensions): the tiles are then drawn one at a time, none put together in
 *  memory. Tried once, on canvases as SheetPixels reads. */
export function canvasReadsTrue(): boolean {
  if (readsTrue !== undefined) return readsTrue;
  try {
    const w = 64,
      h = 16,
      px = probePixels(w, h);
    const reads = (opts: CanvasRenderingContext2DSettings): boolean => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d', opts)!;
      g.putImageData(new ImageData(px.slice(), w, h), 0, 0);
      return sameProbe(px, g.getImageData(0, 0, w, h).data);
    };
    readsTrue = reads({ willReadFrequently: true }) && reads({ alpha: false });
  } catch {
    readsTrue = false;
  }
  return readsTrue;
}

let strip: CanvasRenderingContext2D | null = null;

/** The pictures of a tile sheet as numbers of its colours (a sheet has a few dozen at most): a row of pictures is read
 *  from the image the first time one of them is needed. A row that has see-through pixels, or more colours than there
 *  are numbers, can't be had this way. */
export class SheetPixels {
  private readonly rows: (Uint8Array | null | undefined)[] = [];
  private readonly colours = new Uint32Array(256);
  private readonly numbers = new Map<number, number>();

  constructor(
    private readonly image: CanvasImageSource,
    private readonly cols: number,
    private readonly height: number,
  ) {}

  /** Picture `i`, `res` px wide and high, into `out` (pixels, `stride` a row) from place `o`; false: not to be had. */
  put(out: Uint32Array, o: number, stride: number, i: number, res: number): boolean {
    if (!canvasReadsTrue()) return false;
    if (res !== T) return this.putHalf(out, o, stride, i);
    const r = Math.floor(i / this.cols);
    let row = this.rows[r];
    if (row === undefined) row = this.rows[r] = this.read(r);
    if (!row) return false;
    const w = this.cols * T,
      c = this.colours;
    for (let y = 0, s = (i - r * this.cols) * T; y < T; y++, s += w, o += stride) for (let x = 0; x < T; x++) out[o + x] = c[row[s + x]];
    return true;
  }

  /** The pictures at half size, one after the other. Which of a picture's pixels are left out is up to the graphics
   *  card (each is halfway between two, and how that is rounded differs from row to row; at the edges it may blend
   *  some of the black under them in): so they are drawn by it, all at once, and read back. */
  private half: Uint8Array | null | undefined;
  private halfTries = 0;
  private putHalf(out: Uint32Array, o: number, stride: number, i: number): boolean {
    // (now and then what is read back is blank, the drawing not done yet: it is tried again next time, a few times)
    if (this.half === undefined) this.half = this.readHalf() ?? (++this.halfTries < 3 ? undefined : null);
    let s = i * H * H;
    if (!this.half || s >= this.half.length) return false;
    const c = this.colours;
    for (let y = 0; y < H; y++, s += H, o += stride) for (let x = 0; x < H; x++) out[o + x] = c[this.half[s + x]];
    return true;
  }
  private readHalf(): Uint8Array | null {
    const n = this.cols * Math.floor(this.height / T),
      N = CHUNK * H,
      high = Math.ceil(n / CHUNK) * H;
    const c = document.createElement('canvas');
    c.width = N; // (as big as a plot's: on the graphics card as those are)
    c.height = Math.max(N, high);
    const g = c.getContext('2d', { alpha: false })!; // (as a plot's: what the picture doesn't quite cover is black)
    g.imageSmoothingEnabled = false;
    for (let i = 0; i < n; i++)
      g.drawImage(this.image, (i % this.cols) * T, Math.floor(i / this.cols) * T, T, T, (i % CHUNK) * H, Math.floor(i / CHUNK) * H, H, H);
    const px = new Uint32Array(g.getImageData(0, 0, N, high).data.buffer),
      one = new Uint32Array(n * H * H);
    for (let i = 0, k = 0; i < n; i++)
      for (let y = 0; y < H; y++) for (let x = 0; x < H; x++) one[k++] = px[(Math.floor(i / CHUNK) * H + y) * N + (i % CHUNK) * H + x];
    return this.number(one);
  }

  private read(r: number): Uint8Array | null {
    const w = this.cols * T;
    if ((r + 1) * T > this.height) return null;
    if (!strip || strip.canvas.width !== w) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = T;
      strip = c.getContext('2d', { willReadFrequently: true })!;
      strip.globalCompositeOperation = 'copy';
    }
    strip.drawImage(this.image, 0, r * T, w, T, 0, 0, w, T);
    return this.number(new Uint32Array(strip.getImageData(0, 0, w, T).data.buffer));
  }

  private number(px: Uint32Array): Uint8Array | null {
    const out = new Uint8Array(px.length),
      alpha = new Uint32Array(new Uint8Array([0, 0, 0, 255]).buffer)[0];
    let last = -1,
      n = 0;
    for (let i = 0; i < px.length; i++) {
      const v = px[i];
      if (v !== last) {
        if ((v & alpha) >>> 0 !== alpha) return null;
        const had = this.numbers.get(v);
        if (had !== undefined) n = had;
        else {
          n = this.numbers.size;
          if (n === 256) return null;
          this.numbers.set(v, n);
          this.colours[n] = v;
        }
        last = v;
      }
      out[i] = n;
    }
    return out;
  }
}

const plain = new WeakMap<SpriteSheet, SheetPixels>();
/** The Micropolis tile sheet's. */
export function plainPixels(sheet: SpriteSheet): SheetPixels {
  let p = plain.get(sheet);
  if (!p) plain.set(sheet, (p = new SheetPixels(sheet.image, sheet.cols, Math.ceil(sheet.count / sheet.cols) * sheet.tileSize)));
  return p;
}
