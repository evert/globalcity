// Auroras on the Earth's map while a solar storm is at the Earth (docs/solar-storms.md; flares.ts): a band of green
// light round each magnetic pole, a few thin arcs with folds and brighter stretches, a red glow on its side towards the
// equator, on the Earth's night side only (whichever world is on the screen). Like the night (night.ts), a grid of the
// whole world (a quarter degree), stretched over the map and wrapped round the globe (spacetex.ts); worked out once a
// minute while a storm is on (the arcs drift a little each time), nothing at all otherwise, nor in low graphics.
import {
  AURORA_BAND_MLAT as BAND_LAT,
  AURORA_FROM_MLAT as FROM_MLAT,
  AURORA_RED_MLAT as RED_LAT,
  GEOMAG_AXIS,
  nightLevelOn,
  stormAt,
  subsolarPointOn,
  type FlareInfo,
} from '@globalcity/shared';
import { sunNow } from './night.ts';
import { lowGraphics, onLowGraphics } from './lowgfx.ts';

const W = 1440,
  H = 720;
/** cells a degree */
const PER_DEG = W / 360;
const RAD = Math.PI / 180;
// (the magnetic pole and the band's latitudes: shared geomag.ts, which the power grids that trip in a storm use too)
/** Minutes to brighten at the storm's start, and to fade at its end. */
const RAMP_MS = 40 * 60_000;
/** Recomputed this often. */
const EVERY_MS = 60_000;
const GREEN = [96, 255, 160],
  RED = [255, 84, 120];

/** The arcs: how far from the band's middle (degrees of magnetic latitude), how bright, how thick. */
const ARCS: readonly (readonly [number, number, number])[] = [
  [-2.2, 0.6, 0.45],
  [0, 1, 0.55],
  [2, 0.45, 0.4],
];

/** Nothing of the band beyond this magnetic latitude (its arcs, folds and glow all within 12 degrees of BAND_LAT). */
const TO_MLAT = BAND_LAT + 12;
/** The sun at least this high (degrees): no night at all (night.ts nightLevel: from 2 degrees). */
const DAY_ELEV = 2;
/** Magnetic longitude steps in the tables of folds and noise worked out each draw (a tenth of a degree). */
const BINS = 3600;

interface Cells {
  idx: Int32Array;
  mlat: Float32Array;
  mlon: Float32Array;
  sinLat: Float32Array;
  cosLat: Float32Array;
  lonDeg: Float32Array;
}

/** Smooth noise along a circle: `x` in cells, `seed` picks the pattern. */
function noise1(x: number, seed: number): number {
  const h = (i: number) => {
    let v = Math.imul(i ^ Math.imul(seed, 0x9e3779b1), 0x85ebca6b);
    v ^= v >>> 13;
    v = Math.imul(v, 0xc2b2ae35);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x),
    f = x - i,
    s = f * f * (3 - 2 * f);
  return h(i) * (1 - s) + h(i + 1) * s;
}

export class AuroraLayer {
  readonly canvas = document.createElement('canvas');
  /** bumped every time it is worked out anew */
  version = 0;
  /** is there anything to draw? */
  on = false;
  /** the canvas's pixels (RGBA, W x H) while on, for the globe */
  pixels: Uint8ClampedArray | null = null;
  private computedAt = -Infinity;
  /** each cell's magnetic latitude and longitude (degrees), worked out at the first storm */
  private cells: Cells | null = null;
  private flares: readonly FlareInfo[] = [];
  private offset = 0;

  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    onLowGraphics(() => (this.computedAt = -Infinity));
  }

  /** The flares that show, and the server's clock less ours: worked out again at the next update. */
  setFlares(list: readonly FlareInfo[], offset: number): void {
    this.flares = list;
    this.offset = offset;
    this.computedAt = -Infinity;
  }

  /** Work it out again if it is a minute old. Returns true when what's drawn changed. */
  update(now = Date.now()): boolean {
    if (now - this.computedAt < EVERY_MS) return false;
    this.computedAt = now;
    const t = now + this.offset;
    const storm = lowGraphics() ? null : stormAt(this.flares, 'earth', t);
    if (!storm) {
      if (!this.on) return false;
      this.on = false;
      this.pixels = null;
      this.version++;
      return true;
    }
    const env = Math.min(1, (t - storm.start) / RAMP_MS, (storm.end - t) / RAMP_MS);
    this.draw(Math.max(0, env), Math.floor(t / EVERY_MS));
    this.on = true;
    this.version++;
    return true;
  }

  /** The cells the band can reach (|magnetic latitude| from FROM_MLAT to TO_MLAT), worked out at the first storm:
   *  their index, magnetic latitude (unsigned) and longitude, and each row's and column's sines for the sun. */
  private magnetic(): Cells {
    if (this.cells) return this.cells;
    const idx: number[] = [],
      ms: number[] = [],
      mls: number[] = [];
    const p = GEOMAG_AXIS;
    // (the magnetic longitude's axes: e1 at right angles to the pole and the Earth's axis, e2 = p x e1)
    const n1 = Math.hypot(p[1], p[0]);
    const e1 = [-p[1] / n1, p[0] / n1, 0];
    const e2 = [p[1] * e1[2] - p[2] * e1[1], p[2] * e1[0] - p[0] * e1[2], p[0] * e1[1] - p[1] * e1[0]];
    const sinLat = new Float32Array(H),
      cosLat = new Float32Array(H),
      lonDeg = new Float32Array(W);
    for (let x = 0; x < W; x++) lonDeg[x] = (x + 0.5) / PER_DEG - 180;
    for (let y = 0; y < H; y++) {
      const la = (90 - (y + 0.5) / PER_DEG) * RAD;
      sinLat[y] = Math.sin(la);
      cosLat[y] = Math.cos(la);
      for (let x = 0; x < W; x++) {
        const lo = lonDeg[x] * RAD;
        const v = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
        // (geomag.ts magLat)
        const m = Math.asin(Math.max(-1, Math.min(1, v[0] * p[0] + v[1] * p[1] + v[2] * p[2]))) / RAD;
        if (Math.abs(m) < FROM_MLAT || Math.abs(m) > TO_MLAT) continue;
        idx.push(y * W + x);
        ms.push(m);
        mls.push(Math.atan2(v[0] * e2[0] + v[1] * e2[1] + v[2] * e2[2], v[0] * e1[0] + v[1] * e1[1] + v[2] * e1[2]) / RAD);
      }
    }
    return (this.cells = { idx: Int32Array.from(idx), mlat: Float32Array.from(ms), mlon: Float32Array.from(mls), sinLat, cosLat, lonDeg });
  }

  /** The band at strength `env` (0..1), its folds as of minute `minute`. */
  private draw(env: number, minute: number): void {
    const c = this.magnetic();
    const g = this.canvas.getContext('2d')!;
    const img = g.createImageData(W, H);
    const d = img.data;
    const sub = subsolarPointOn('earth', sunNow());
    const sinS = Math.sin(sub.lat * RAD),
      cosS = Math.cos(sub.lat * RAD);
    // (each column's angle from the sun's meridian; light enough to skip: the sun this high or more)
    const cosD = new Float32Array(W);
    for (let x = 0; x < W; x++) cosD[x] = Math.cos((c.lonDeg[x] - sub.lon) * RAD);
    const LIT = Math.sin(DAY_ELEV * RAD);
    // (the arcs drift a little each minute; what depends on the magnetic longitude only, in a table each draw)
    const ph = minute * 0.07;
    const fold = [new Float32Array(BINS + 1), new Float32Array(BINS + 1)],
      along = [new Float32Array(BINS + 1), new Float32Array(BINS + 1)],
      rays = new Float32Array(BINS + 1);
    for (let b = 0; b <= BINS; b++) {
      const ml = (b / BINS) * 360 - 180;
      for (const south of [0, 1]) {
        // three thin arcs, folded, and the diffuse glow under them
        fold[south][b] = 1.1 * Math.sin(ml * RAD * 3 + ph + south) + 0.5 * Math.sin(ml * RAD * 8 - ph * 1.7);
        // brighter and fainter stretches along it, and rays across it, shifting slowly
        along[south][b] = noise1((ml + 180) / 3 + minute * 0.05, 7 + south);
      }
      rays[b] = noise1((ml + 180) * 2.2, 11 + minute);
    }
    const n = c.idx.length;
    for (let k = 0; k < n; k++) {
      const i = c.idx[k];
      const y = (i / W) | 0,
        x = i - y * W;
      const sEl = c.sinLat[y] * sinS + c.cosLat[y] * cosS * cosD[x];
      if (sEl >= LIT) continue;
      const dark = nightLevelOn('earth', Math.asin(Math.max(-1, sEl)) / RAD);
      if (dark <= 0.05) continue;
      const sm = c.mlat[k],
        m = Math.abs(sm),
        south = sm < 0 ? 1 : 0;
      const fb = ((c.mlon[k] + 180) / 360) * BINS,
        b0 = Math.min(BINS - 1, fb | 0),
        f = fb - b0;
      const fl = fold[south][b0] * (1 - f) + fold[south][b0 + 1] * f;
      let green = 0;
      for (const [off, w, sd] of ARCS) {
        const dm = m - (BAND_LAT + off + fl * (off === 0 ? 1 : 0.6));
        // (a sharp edge towards the equator, fading upwards: as a curtain's foot)
        const kk = dm < 0 ? dm / (sd * 0.6) : dm / (sd * 1.6);
        green += w * Math.exp(-0.5 * kk * kk);
      }
      const dg = m - BAND_LAT;
      green += 0.1 * Math.exp(-(dg * dg) / (2 * 3 * 3));
      const al = along[south][b0] * (1 - f) + along[south][b0 + 1] * f,
        ry = rays[b0] * (1 - f) + rays[b0 + 1] * f;
      green *= 0.2 + 0.8 * al * (0.45 + 0.55 * ry);
      const dr = m - RED_LAT;
      const red = 0.09 * Math.exp(-(dr * dr) / (2 * 2.5 * 2.5));
      const a = Math.min(1, (green + red) * env * Math.min(1, dark * 1.4));
      if (a < 0.01) continue;
      const kg = green / (green + red + 1e-6);
      const o = i * 4;
      d[o] = GREEN[0] * kg + RED[0] * (1 - kg);
      d[o + 1] = GREEN[1] * kg + RED[1] * (1 - kg);
      d[o + 2] = GREEN[2] * kg + RED[2] * (1 - kg);
      d[o + 3] = Math.round(a * 200);
    }
    g.putImageData(img, 0, 0);
    this.pixels = d;
  }
}
