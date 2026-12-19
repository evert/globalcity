// Auroras on the Earth's map while a solar storm is at the Earth (docs/solar-storms.md; flares.ts): a band of green
// light round each magnetic pole, a few thin arcs with folds and brighter stretches, a magenta fringe on its poleward
// edge, on the night side only. How bright it is where is worked out once a minute while a storm is on (a grid of the
// whole world, a quarter degree; the arcs drift a little each time), nothing at all otherwise. It is drawn as pixels of
// the map's own size (`paint`): a few flat colours, dithered like the map's ground, the land showing between them.
// (Dev, for comparing: ?aurora=old draws the first look instead, a soft image stretched over the map and the city.)
import { WORLD_H, WORLD_W, stormAt, type FlareInfo } from '@globalcity/shared';
import type { NightLayer } from './night.ts';

const W = 1440,
  H = 720;
/** cells a degree */
const PER_DEG = W / 360;
const RAD = Math.PI / 180;
/** The geomagnetic north pole (IGRF, 2025); the south one is opposite. */
const POLE = { lat: 80.8, lon: -72.6 };
/** Magnetic latitude of the band's middle in a storm (about 67 quiet), and how far towards the equator its red glow reaches. */
const BAND_LAT = 61,
  RED_LAT = 55;
/** The band's cells are all within this magnetic latitude of the equator or more. */
const FROM_MLAT = 44;
/** Minutes to brighten at the storm's start, and to fade at its end. */
const RAMP_MS = 40 * 60_000;
/** Recomputed this often. */
const EVERY_MS = 60_000;
const GREEN = [96, 255, 160],
  RED = [255, 84, 120];
/** The pixel look's colours (packed ABGR, as ImageData's Uint32 view on little-endian): bright, mid and dim green, and the
 *  fringe. */
const abgr = (r: number, g: number, b: number): number => (0xff << 24) | (b << 16) | (g << 8) | r;
const PX_GREENS = [abgr(44, 168, 132), abgr(84, 232, 176), abgr(176, 255, 214)];
const PX_FRINGE = abgr(220, 72, 168);
/** The most of the map's pixels the band covers where it is brightest: the land shows between the rest. */
const PX_DENSITY = 0.45;
/** How bright a cell must be to show at all, and from where it is as dense as it gets: the arcs come out with crisp
 *  edges, dithered only in the step between. */
const PX_FROM = 0.18,
  PX_FULL = 0.5;
const ramp = (v: number): number => Math.max(0, Math.min(1, (v - PX_FROM) / (PX_FULL - PX_FROM)));
/** Dev, for comparing the looks: ?aurora=old. */
export const AURORA_OLD = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('aurora') === 'old';

/** A stable number 0..1 for a map pixel (its dither threshold): noise, as the map's own ground. */
function hash2(x: number, y: number): number {
  let v = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  v = Math.imul(v ^ (v >>> 15), 0x85ebca6b);
  v ^= v >>> 13;
  return (v >>> 0) / 4294967296;
}

/** The arcs: how far from the band's middle (degrees of magnetic latitude), how bright, how thick. */
const ARCS: readonly (readonly [number, number, number])[] = [
  [-2.2, 0.6, 0.45],
  [0, 1, 0.55],
  [2, 0.45, 0.4],
];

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
  private computedAt = -Infinity;
  /** each cell's magnetic latitude and longitude (degrees), worked out at the first storm */
  private mag: { lat: Float32Array; lon: Float32Array } | null = null;
  private flares: readonly FlareInfo[] = [];
  private offset = 0;
  /** how bright the band is (0..1, the night and the storm's strength counted in) and its fringe, per grid cell */
  private glow = new Float32Array(W * H);
  private fringe = new Float32Array(W * H);
  /** the pixels drawn last (paint), reused */
  private px: HTMLCanvasElement | null = null;

  constructor(private readonly night: NightLayer) {
    this.canvas.width = W;
    this.canvas.height = H;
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
    const storm = stormAt(this.flares, 'earth', t);
    if (!storm) {
      if (!this.on) return false;
      this.on = false;
      this.version++;
      return true;
    }
    const env = Math.min(1, (t - storm.start) / RAMP_MS, (storm.end - t) / RAMP_MS);
    this.draw(Math.max(0, env), Math.floor(t / EVERY_MS));
    this.on = true;
    this.version++;
    return true;
  }

  private magnetic(): { lat: Float32Array; lon: Float32Array } {
    if (this.mag) return this.mag;
    const lat = new Float32Array(W * H),
      lon = new Float32Array(W * H);
    const p = [Math.cos(POLE.lat * RAD) * Math.cos(POLE.lon * RAD), Math.cos(POLE.lat * RAD) * Math.sin(POLE.lon * RAD), Math.sin(POLE.lat * RAD)];
    // (the magnetic longitude's axes: e1 at right angles to the pole and the Earth's axis, e2 = p x e1)
    const n1 = Math.hypot(p[1], p[0]);
    const e1 = [-p[1] / n1, p[0] / n1, 0];
    const e2 = [p[1] * e1[2] - p[2] * e1[1], p[2] * e1[0] - p[0] * e1[2], p[0] * e1[1] - p[1] * e1[0]];
    for (let y = 0; y < H; y++) {
      const la = (90 - (y + 0.5) / PER_DEG) * RAD;
      for (let x = 0; x < W; x++) {
        const lo = ((x + 0.5) / PER_DEG - 180) * RAD;
        const v = [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
        const i = y * W + x;
        lat[i] = Math.asin(Math.max(-1, Math.min(1, v[0] * p[0] + v[1] * p[1] + v[2] * p[2]))) / RAD;
        lon[i] = Math.atan2(v[0] * e2[0] + v[1] * e2[1] + v[2] * e2[2], v[0] * e1[0] + v[1] * e1[1] + v[2] * e1[2]) / RAD;
      }
    }
    return (this.mag = { lat, lon });
  }

  /** The band at strength `env` (0..1), its folds as of minute `minute`. */
  private draw(env: number, minute: number): void {
    const { lat: mlat, lon: mlon } = this.magnetic();
    const old = AURORA_OLD;
    const g = this.canvas.getContext('2d')!;
    const img = old ? g.createImageData(W, H) : null;
    const d = img?.data;
    this.glow.fill(0);
    this.fringe.fill(0);
    // (the arcs drift a little each minute)
    const ph = minute * 0.07;
    for (let y = 0; y < H; y++) {
      const lat = 90 - (y + 0.5) / PER_DEG;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const m = Math.abs(mlat[i]);
        if (m < FROM_MLAT) continue;
        const lon = (x + 0.5) / PER_DEG - 180;
        const dark = this.night.levelAt(lat, lon);
        if (dark <= 0.05) continue;
        const ml = mlon[i],
          south = mlat[i] < 0 ? 1 : 0;
        // three thin arcs, folded, and the diffuse glow under them
        const fold = 1.1 * Math.sin(ml * RAD * 3 + ph + south) + 0.5 * Math.sin(ml * RAD * 8 - ph * 1.7);
        let green = 0;
        for (const [off, w, sd] of ARCS) {
          const dm = m - (BAND_LAT + off + fold * (off === 0 ? 1 : 0.6));
          // (a sharp edge towards the equator, fading upwards: as a curtain's foot)
          const k = dm < 0 ? dm / (sd * 0.6) : dm / (sd * 1.6);
          green += w * Math.exp(-0.5 * k * k);
        }
        const dg = m - BAND_LAT;
        green += 0.1 * Math.exp(-(dg * dg) / (2 * 3 * 3));
        // brighter and fainter stretches along it, and rays across it, shifting slowly
        const along = noise1((ml + 180) / 3 + minute * 0.05, 7 + south),
          rays = noise1((ml + 180) * 2.2, 11 + minute);
        green *= 0.2 + 0.8 * along * (0.45 + 0.55 * rays);
        const lit = env * Math.min(1, dark * 1.4);
        if (!d) {
          // (the pixel look: the fringe poleward of the top arc, where the curtains' tops are)
          const df = m - (BAND_LAT + 3.6 + fold * 0.6);
          this.glow[i] = Math.min(1, green * lit);
          this.fringe[i] = 0.55 * Math.exp(-(df * df) / (2 * 0.8 * 0.8)) * along * lit;
          continue;
        }
        const dr = m - RED_LAT;
        const red = 0.09 * Math.exp(-(dr * dr) / (2 * 2.5 * 2.5));
        const a = Math.min(1, (green + red) * lit);
        if (a < 0.01) continue;
        const k = green / (green + red + 1e-6);
        const o = i * 4;
        d[o] = GREEN[0] * k + RED[0] * (1 - k);
        d[o + 1] = GREEN[1] * k + RED[1] * (1 - k);
        d[o + 2] = GREEN[2] * k + RED[2] * (1 - k);
        d[o + 3] = Math.round(a * 200);
      }
    }
    if (img) g.putImageData(img, 0, 0);
  }

  /** How bright (glow, fringe) it is at a world tile: the grid, between its cells. */
  private sample(f: Float32Array, tx: number, ty: number): number {
    const fx = (tx / WORLD_W) * W - 0.5,
      fy = (ty / WORLD_H) * H - 0.5;
    const x0 = Math.floor(fx),
      y0 = Math.max(0, Math.min(H - 2, Math.floor(fy)));
    const ax = fx - x0,
      ay = Math.max(0, Math.min(1, fy - y0));
    const xa = ((x0 % W) + W) % W,
      xb = (xa + 1) % W;
    const r0 = y0 * W,
      r1 = r0 + W;
    return (f[r0 + xa] * (1 - ax) + f[r0 + xb] * ax) * (1 - ay) + (f[r1 + xa] * (1 - ax) + f[r1 + xb] * ax) * ay;
  }

  /**
   * The pixel look over the screen rectangle (rx0, ry0)-(rx1, ry1) (device px) of the zoomed-out map: one pixel for each
   * of the map's own (2^level tiles, as MapTileLayer draws at `level`), on or off by a threshold of its own (noise, so
   * it is dithered as the map's ground is), in one of a few flat colours by how bright the band is there.
   */
  paint(
    g: CanvasRenderingContext2D,
    level: number,
    view: { x(tx: number): number; y(ty: number): number },
    rx0: number,
    ry0: number,
    rx1: number,
    ry1: number,
  ): void {
    const s = 1 << level;
    const pxW = view.x(s) - view.x(0),
      pxH = view.y(s) - view.y(0);
    if (!(pxW > 0) || !(pxH > 0)) return;
    // (the map's pixels on the screen; none beyond the world's top and bottom)
    const cx0 = Math.floor((rx0 - view.x(0)) / pxW),
      cx1 = Math.ceil((rx1 - view.x(0)) / pxW),
      cy0 = Math.max(0, Math.floor((ry0 - view.y(0)) / pxH)),
      cy1 = Math.min(Math.ceil(WORLD_H / s), Math.ceil((ry1 - view.y(0)) / pxH));
    const n = cx1 - cx0,
      m = cy1 - cy0;
    if (n <= 0 || m <= 0 || n * m > 4_000_000) return;
    const c = (this.px ??= document.createElement('canvas'));
    if (c.width !== n || c.height !== m) {
      c.width = n;
      c.height = m;
    }
    const cg = c.getContext('2d')!;
    const img = cg.createImageData(n, m);
    const out = new Uint32Array(img.data.buffer);
    let any = false;
    for (let j = 0; j < m; j++) {
      const ty = (cy0 + j + 0.5) * s;
      // (rows far from either pole's band: nothing there)
      const lat = 90 - (ty / WORLD_H) * 180;
      if (Math.abs(lat) < FROM_MLAT - 12) continue;
      for (let i = 0; i < n; i++) {
        const cx = cx0 + i;
        const tx = (cx + 0.5) * s;
        const gl = this.sample(this.glow, tx, ty),
          fr = this.sample(this.fringe, tx, ty);
        if (gl < PX_FROM && fr < PX_FROM) continue;
        // (the same threshold for a map pixel whatever the view: it doesn't shimmer as the map moves)
        const wx = ((cx % (WORLD_W / s)) + WORLD_W / s) % (WORLD_W / s);
        const t = hash2(wx, cy0 + j);
        if (ramp(gl) * PX_DENSITY > t) {
          out[j * n + i] = PX_GREENS[gl > 0.8 ? 2 : gl > 0.42 ? 1 : 0];
          any = true;
        } else if (ramp(fr) * PX_DENSITY * 0.8 > t) {
          out[j * n + i] = PX_FRINGE;
          any = true;
        }
      }
    }
    if (!any) return;
    cg.putImageData(img, 0, 0);
    const was = g.imageSmoothingEnabled;
    g.imageSmoothingEnabled = false;
    g.drawImage(c, view.x(cx0 * s), view.y(cy0 * s), n * pxW, m * pxH);
    g.imageSmoothingEnabled = was;
  }
}
