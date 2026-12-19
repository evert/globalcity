// Auroras on the Earth's map while a solar storm is at the Earth (docs/solar-storms.md; flares.ts): a band of green
// light round each magnetic pole, a few thin arcs with folds and brighter stretches, a red glow on its side towards the
// equator, on the Earth's night side only (whichever world is on the screen). Like the night (night.ts), a grid of the
// whole world (a quarter degree), stretched over the map and wrapped round the globe (spacetex.ts); worked out once a
// minute while a storm is on (the arcs drift a little each time), nothing at all otherwise.
import { nightLevelOn, stormAt, subsolarPointOn, sunElevation, type FlareInfo } from '@globalcity/shared';
import { sunNow } from './night.ts';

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
  /** the canvas's pixels (RGBA, W x H) while on, for the globe */
  pixels: Uint8ClampedArray | null = null;
  private computedAt = -Infinity;
  /** each cell's magnetic latitude and longitude (degrees), worked out at the first storm */
  private mag: { lat: Float32Array; lon: Float32Array } | null = null;
  private flares: readonly FlareInfo[] = [];
  private offset = 0;

  constructor() {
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
    const g = this.canvas.getContext('2d')!;
    const img = g.createImageData(W, H);
    const d = img.data;
    const sub = subsolarPointOn('earth', sunNow());
    // (the arcs drift a little each minute)
    const ph = minute * 0.07;
    for (let y = 0; y < H; y++) {
      const lat = 90 - (y + 0.5) / PER_DEG;
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const m = Math.abs(mlat[i]);
        if (m < FROM_MLAT) continue;
        const lon = (x + 0.5) / PER_DEG - 180;
        const dark = nightLevelOn('earth', sunElevation(lat, lon, sub));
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
        const dr = m - RED_LAT;
        const red = 0.09 * Math.exp(-(dr * dr) / (2 * 2.5 * 2.5));
        const a = Math.min(1, (green + red) * env * Math.min(1, dark * 1.4));
        if (a < 0.01) continue;
        const k = green / (green + red + 1e-6);
        const o = i * 4;
        d[o] = GREEN[0] * k + RED[0] * (1 - k);
        d[o + 1] = GREEN[1] * k + RED[1] * (1 - k);
        d[o + 2] = GREEN[2] * k + RED[2] * (1 - k);
        d[o + 3] = Math.round(a * 200);
      }
    }
    g.putImageData(img, 0, 0);
    this.pixels = d;
  }
}
