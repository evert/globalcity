// Real weather over the map (server/src/weather.ts: NOAA's GFS forecast for the current hour, as a 0.5-degree image:
// the sky above, red cloud cover, green the rain or snow rate with its lowest bit set where it is snow, blue the air
// temperature; the ground below, red the snow lying, green and blue the wind).
//   snow        lies on the ground wherever it really does: the ground is drawn in the snowy biome's art (white
//               ground, snow-laden trees) zoomed in, on the zoomed-out map and on the globe; patchy under 2.5 cm
//   zoomed out  clouds drift over the world map, darker where it rains, over the city lights (shaded by the night)
//   zoomed in   by day clouds cast drifting shadows, as much of the ground as the sky is covered; the city dims
//               where it rains; rain or snow falls across the screen where the camera is
// Zoomed in it is always on. The zoomed-out clouds are on until the player turns them off (the Weather button);
// that choice is remembered. `?weather=rain|snow|storm|broken|clear` overrides what falls at the camera, to look at the effect.
import { WORLD_H, WORLD_W } from '@globalcity/shared';
import { reducedMotion } from './motion.ts';
import { lowGraphics, onLowGraphics } from './lowgfx.ts';
import { perfEnd, perfNow } from './perf.ts';

const W = 720,
  H = 360;
/** the weather grid's squares across and down (wind arrows: one a square) */
export const WEATHER_GRID_W = W,
  WEATHER_GRID_H = H;
/** How often to ask the server which hour it has (the image itself is only fetched when that changes). */
const POLL_MS = 10 * 60_000;
const STORAGE_KEY = 'globalcity.weather';

export interface WeatherHere {
  /** cloud cover, 0..1 */
  cloud: number;
  /** how hard it rains or snows, 0..1 (square-root scaled: 0.3 is light rain, 1 is 10 mm/h or more) */
  precip: number;
  snow: boolean;
  /** air temperature 2 m above the ground, degC (null without weather) */
  temp: number | null;
  /** snow on the ground, m */
  snowDepth: number;
  /** wind 10 m above the ground, m/s towards the east and the north */
  windU: number;
  windV: number;
}

/** The rain rate in mm/h for a `precip` value. */
export const precipMmH = (precip: number): number => precip * precip * 10;

const OVERRIDE: WeatherHere | null = (() => {
  try {
    switch (new URLSearchParams(location.search).get('weather')) {
      case 'rain':
        return { cloud: 1, precip: 0.5, snow: false, temp: 12, snowDepth: 0, windU: 4, windV: 0 };
      case 'storm':
        return { cloud: 1, precip: 1, snow: false, temp: 18, snowDepth: 0, windU: 12, windV: -4 };
      case 'snow':
        return { cloud: 1, precip: 0.6, snow: true, temp: -3, snowDepth: 0.2, windU: 3, windV: 1 };
      case 'broken':
        return { cloud: 0.5, precip: 0, snow: false, temp: 22, snowDepth: 0, windU: 6, windV: 2 };
      case 'clear':
        return { cloud: 0, precip: 0, snow: false, temp: 20, snowDepth: 0, windU: 2, windV: 0 };
    }
  } catch {
    /* no location (tests) */
  }
  return null;
})();

function readEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export class WeatherLayer {
  /** the zoomed-out map's clouds: white to rain-grey, alpha by cover */
  readonly clouds = document.createElement('canvas');
  /** the zoomed-in view's rain gloom: a dark veil where it rains (the clouds themselves are the shadows) */
  readonly shade = document.createElement('canvas');
  /** bumped whenever a new hour arrives or the layer is turned on or off */
  version = 0;
  /** bumped whenever a new hour arrives: what is drawn snowy (isSnowy) may have changed */
  snowVersion = 0;
  /** the player wants the clouds on the zoomed-out map */
  enabled = readEnabled();
  /** an hour has arrived */
  ready = false;
  onChange: () => void = () => {};
  private readonly listeners: (() => void)[] = [];
  /** Also call `fn` whenever the weather changes (a new hour, or the clouds switched); returns how to stop. */
  subscribe(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }
  private changed(): void {
    this.onChange();
    for (const fn of this.listeners) fn();
  }
  private data: Uint8ClampedArray | null = null;
  /** the image's ground half: snow depth, wind */
  private ground: Uint8ClampedArray | null = null;
  private valid: number | null = null;
  private readonly shaded = document.createElement('canvas');
  private shadedKey = '';

  constructor() {
    this.clouds.width = this.shade.width = W;
    this.clouds.height = this.shade.height = H;
    onLowGraphics(() => {
      this.version++;
      this.changed();
    });
  }

  /** the zoomed-out clouds are showing: on and loaded (and not low graphics) */
  get cloudsShown(): boolean {
    return this.enabled && this.ready && !lowGraphics();
  }
  /** the zoomed-in cloud shadows and rain gloom are showing: loaded, and not low graphics */
  get shadeShown(): boolean {
    return this.ready && !lowGraphics();
  }

  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    try {
      localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
    } catch {
      /* private mode */
    }
    this.version++;
    this.changed();
  }

  private started = false;
  /** Start fetching the weather: now, then every POLL_MS. */
  start(): void {
    if (this.started) return;
    this.started = true;
    void this.poll();
    setInterval(() => {
      void this.poll();
    }, POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void this.poll();
    });
  }

  private async poll(): Promise<void> {
    try {
      const r = await fetch('/api/weather.json', { cache: 'no-cache' });
      if (!r.ok) return;
      const { valid } = (await r.json()) as { valid: number | null };
      if (valid === null || valid === this.valid) return;
      const img = new Image();
      img.src = `/api/weather?v=${valid}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H * 2;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, W, H * 2);
      this.data = g.getImageData(0, 0, W, H).data;
      this.ground = img.naturalHeight >= H * 2 ? g.getImageData(0, H, W, H).data : null; // older servers: the sky only
      this.valid = valid;
      this.paint();
      this.ready = true;
      this.version++;
      this.snowVersion++;
      this.changed();
    } catch {
      /* no weather: the map just stays clear */
    }
  }

  private paint(): void {
    const d = this.data!;
    const cg = this.clouds.getContext('2d')!,
      sg = this.shade.getContext('2d')!;
    const ci = cg.createImageData(W, H),
      si = sg.createImageData(W, H);
    for (let i = 0; i < W * H * 4; i += 4) {
      const cover = d[i] / 255,
        p = (d[i + 1] & 0xfe) / 248;
      const a = Math.pow(Math.max(0, (cover - 0.15) / 0.85), 1.3) * 0.8;
      const grey = 250 - p * 120;
      ci.data[i] = grey;
      ci.data[i + 1] = grey;
      ci.data[i + 2] = grey + p * 12; // rain clouds a touch blue
      ci.data[i + 3] = a * 255;
      si.data[i + 3] = Math.min(0.3, p * 0.3) * 255;
    }
    cg.putImageData(ci, 0, 0);
    sg.putImageData(si, 0, 0);
  }

  /** Snow lying at a tile (m), bilinear between the grid's points: like at(x, y).snowDepth, without the allocation. */
  snowDepthAt(tx: number, ty: number): number {
    if (OVERRIDE) return OVERRIDE.snowDepth;
    const d = this.ground;
    if (!d) return 0;
    const fx = (tx / WORLD_W) * W - 0.5,
      fy = Math.min(H - 1, Math.max(0, (ty / WORLD_H) * H - 0.5));
    const x0 = Math.floor(fx),
      y0 = Math.floor(fy),
      ax = fx - x0,
      ay = fy - y0;
    const xa = (x0 + W) % W,
      xb = (x0 + 1 + W) % W,
      ra = y0 * W,
      rb = Math.min(H - 1, y0 + 1) * W;
    return ((d[(ra + xa) * 4] * (1 - ax) + d[(ra + xb) * 4] * ax) * (1 - ay) + (d[(rb + xa) * 4] * (1 - ax) + d[(rb + xb) * 4] * ax) * ay) / 100;
  }

  /**
   * Is the ground at a tile drawn snowy? From 2.5 cm everywhere; a thinner dusting in patches (a noise field a few
   * tiles across, so it lies in drifts rather than in single tiles).
   */
  isSnowy(tx: number, ty: number): boolean {
    const depth = this.snowDepthAt(tx, ty);
    if (depth <= 0.005) return false;
    return depth >= 0.025 || (depth - 0.005) / 0.02 >= snowPatch(tx, ty);
  }

  /** The clouds with the night shade on them (only where there is cloud), to draw over the city lights. */
  shadedClouds(night: HTMLCanvasElement, nightVersion: number): HTMLCanvasElement {
    const key = `${this.version}|${nightVersion}`;
    if (key !== this.shadedKey) {
      this.shadedKey = key;
      const c = this.shaded;
      c.width = W;
      c.height = H; // also clears it
      const g = c.getContext('2d')!;
      g.drawImage(this.clouds, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.imageSmoothingEnabled = true;
      g.drawImage(night, 0, 0, W, H);
    }
    return this.shaded;
  }

  /** When the weather is for (epoch ms), null until it arrives. */
  get validAt(): number | null {
    return this.ready ? this.valid : null;
  }

  /** Cloud cover (0..1) at a tile, bilinear: like at(x, y).cloud, without the allocation (called per pixel). */
  cloudAt(tx: number, ty: number): number {
    if (OVERRIDE) return OVERRIDE.cloud;
    const d = this.data;
    if (!d) return 0;
    const fx = (tx / WORLD_W) * W - 0.5,
      fy = Math.min(H - 1, Math.max(0, (ty / WORLD_H) * H - 0.5));
    const x0 = Math.floor(fx),
      y0 = Math.floor(fy),
      ax = fx - x0,
      ay = fy - y0;
    const xa = (x0 + W) % W,
      xb = (x0 + 1 + W) % W,
      ra = y0 * W,
      rb = Math.min(H - 1, y0 + 1) * W;
    return ((d[(ra + xa) * 4] * (1 - ax) + d[(ra + xb) * 4] * ax) * (1 - ay) + (d[(rb + xa) * 4] * (1 - ax) + d[(rb + xb) * 4] * ax) * ay) / 255;
  }

  /** The wind 10 m up (m/s) at a tile as the server reads it for wind power: its grid square's, not blended (null
   *  until the weather is in). */
  windAt(tx: number, ty: number): number | null {
    const w = this.windVector(Math.floor((tx / WORLD_W) * W), Math.floor((ty / WORLD_H) * H));
    return w && Math.hypot(w.u, w.v);
  }

  /** The wind 10 m up in grid square (gx, gy) (WEATHER_GRID_W x WEATHER_GRID_H over the map): m/s towards the east and the
   *  north; null until the weather is in. */
  windVector(gx: number, gy: number): { u: number; v: number } | null {
    if (OVERRIDE) return { u: OVERRIDE.windU, v: OVERRIDE.windV };
    const gd = this.ground;
    if (!gd) return null;
    const o = (Math.min(H - 1, Math.max(0, gy)) * W + (((gx % W) + W) % W)) * 4;
    return { u: gd[o + 1] / 4 - 32, v: gd[o + 2] / 4 - 32 };
  }

  /** The weather at a tile (bilinear between the grid's points). */
  at(tx: number, ty: number): WeatherHere {
    if (OVERRIDE) return OVERRIDE;
    const d = this.data;
    if (!d) return { cloud: 0, precip: 0, snow: false, temp: null, snowDepth: 0, windU: 0, windV: 0 };
    const fx = (tx / WORLD_W) * W - 0.5,
      fy = Math.min(H - 1, Math.max(0, (ty / WORLD_H) * H - 0.5));
    const x0 = Math.floor(fx),
      y0 = Math.floor(fy),
      ax = fx - x0,
      ay = fy - y0;
    const px = (x: number, y: number, ch: number): number => d[(Math.min(H - 1, y) * W + ((x + W) % W)) * 4 + ch];
    const at = (x: number, y: number, ch: number): number => (ch === 1 ? px(x, y, 1) & 0xfe : px(x, y, ch));
    const lerp = (ch: number): number =>
      (at(x0, y0, ch) * (1 - ax) + at(x0 + 1, y0, ch) * ax) * (1 - ay) + (at(x0, y0 + 1, ch) * (1 - ax) + at(x0 + 1, y0 + 1, ch) * ax) * ay;
    const snow = px(Math.round(fx), Math.round(fy), 1) & 1; // the nearest point: a yes or no doesn't blend
    const gd = this.ground;
    const g = (ch: number): number => {
      if (!gd) return ch === 0 ? 0 : 128;
      const q = (x: number, y: number): number => gd[(Math.min(H - 1, y) * W + ((x + W) % W)) * 4 + ch];
      return (q(x0, y0) * (1 - ax) + q(x0 + 1, y0) * ax) * (1 - ay) + (q(x0, y0 + 1) * (1 - ax) + q(x0 + 1, y0 + 1) * ax) * ay;
    };
    return {
      cloud: lerp(0) / 255,
      precip: lerp(1) / 248,
      snow: snow === 1,
      temp: lerp(2) / 2 - 60,
      snowDepth: g(0) / 100,
      windU: g(1) / 4 - 32,
      windV: g(2) / 4 - 32,
    };
  }
}

interface Drop {
  x: number;
  y: number;
  v: number; // speed, px per second
  s: number; // size
  ph: number; // sway phase (snow)
}

/** Cloud shadows: a tileable noise field, one point per half tile, drifting with the wind. */
const NOISE = 256;
const SHADOW_TILES_PER_PX = 0.5;
/** The shadows are worked out at one point per this many CSS pixels, then smoothed up to the screen. */
const SHADOW_STEP = 8;
/** The soft edge of a shadow, in noise values either side of where it starts. */
const SHADOW_EDGE = 0.08;
/** Darkest a cloud shadow gets (alpha), in full daylight. */
const SHADOW_ALPHA = 0.3;
/** Cloud shadows drift with the real wind at the camera, sped up so it shows: tiles per second per m/s. */
const DRIFT_PER_MS = 0.06;
/** While the view holds still, the shadows (which drift slowly) are worked out again only this often, ms. */
const SHADOW_STILL_MS = 200;

/** The noise's octaves: random values on ever finer square lattices over the NOISE x NOISE field (tileable). */
const LATTICES = (() => {
  let seed = 1234567;
  const rand = (): number => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
  return [4, 8, 16, 32].map((cells) => ({ cells, step: NOISE / cells, v: Float32Array.from({ length: cells * cells }, rand) }));
})();

/** Fractal value noise, 0..1, at (u, v) in the field's points (wrapping every NOISE): smooth between the lattice
 *  points of every octave, so where it crosses a level is a smooth curve at any zoom. */
function cloudNoiseAt(u: number, v: number): number {
  let sum = 0,
    amp = 1,
    total = 0;
  for (const { cells, step, v: lat } of LATTICES) {
    const fx = u / step,
      fy = v / step,
      i = Math.floor(fx),
      j = Math.floor(fy);
    const ax = fx - i,
      ay = fy - j,
      sx = ax * ax * (3 - 2 * ax),
      sy = ay * ay * (3 - 2 * ay);
    const i0 = ((i % cells) + cells) % cells,
      i1 = (i0 + 1) % cells,
      j0 = (((j % cells) + cells) % cells) * cells,
      j1 = ((((j + 1) % cells) + cells) % cells) * cells;
    sum += ((lat[j0 + i0] * (1 - sx) + lat[j0 + i1] * sx) * (1 - sy) + (lat[j1 + i0] * (1 - sx) + lat[j1 + i1] * sx) * sy) * amp;
    total += amp;
    amp *= 0.5;
  }
  return sum / total;
}

/** The noise over its whole field, NOISE x NOISE (for its spread of values: drawShadows' thresholds). */
function cloudNoise(): Float32Array {
  const out = new Float32Array(NOISE * NOISE);
  for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) out[y * NOISE + x] = cloudNoiseAt(x, y);
  return out;
}

export interface SkyView {
  isTileMode(): boolean;
  cam: { x: number; y: number };
  /** CSS px per tile */
  tilePx(): number;
  /** how dark it is (0..1) at a latitude and longitude */
  night: { levelAt(lat: number, lon: number): number };
  /** the weather over the world on the screen */
  readonly sky: WeatherLayer;
  /** the farms' land on the screen (CSS px): it has its own weather */
  farmSkies(): readonly { x: number; y: number; w: number; h: number; rain: number }[];
}

/**
 * The weather over the zoomed-in view, on a canvas of its own over the map (animated only while there is something
 * to show, so the map itself is not redrawn every frame for it):
 *   cloud shadows  by day, drifting across the city: as much of the ground in shadow as the sky is covered where it
 *                  is, from scattered patches under a few clouds to nearly all of it under an overcast sky
 *   rain or snow   falling across the screen
 * From the weather at the camera.
 */
export class WeatherOverlay {
  /** the cloud shadows (redrawn when the view moves, else every SHADOW_STILL_MS) and, over them, what falls (every
   *  frame) */
  private readonly canvas = document.createElement('canvas');
  private readonly g = this.canvas.getContext('2d')!;
  private readonly rain = document.createElement('canvas');
  private readonly rg = this.rain.getContext('2d')!;
  /** when, and for what view, the shadows were last drawn (null: none on the canvas) */
  private shadowsAt: { t: number; x: number; y: number; px: number } | null = null;
  private raining = false;
  private drops: Drop[] = [];
  /** a farm's rain */
  private farmDrops: Drop[] = [];
  private running = false;
  private last = 0;
  /** how far the cloud shadows have drifted, tiles (with the wind at the camera, frame by frame) */
  private drift = { x: 0, y: 0 };
  private noise: Float32Array | null = null;
  /** noise value above which that share of the field is in shadow, per percent of cloud cover */
  private thresholds: Float32Array | null = null;
  private readonly low = document.createElement('canvas');
  private lowImg: ImageData | null = null;

  constructor(
    mapCanvas: HTMLCanvasElement,
    private readonly view: SkyView,
    weather: WeatherLayer,
  ) {
    for (const c of [this.canvas, this.rain]) {
      Object.assign(c.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none' });
      c.setAttribute('aria-hidden', 'true');
    }
    mapCanvas.after(this.canvas, this.rain);
    // start as soon as there is something to show: when the weather arrives, when the view moves (callers poke()),
    // and once a second for what changes on its own (dusk and dawn)
    weather.subscribe(() => this.check());
    setInterval(() => this.check(), 1000);
    this.check();
  }

  /** What to draw now, or null (zoomed out, nothing to show, or reduced motion). `day` is the sunlight at the camera. */
  private sky(): { w: WeatherHere; day: number; shadows: boolean; farms: ReturnType<SkyView['farmSkies']> } | null {
    if (reducedMotion() || document.hidden || !this.view.isTileMode()) return null;
    const { x, y } = this.view.cam;
    const w = this.view.sky.at(x, y);
    const day = 1 - this.view.night.levelAt(90 - (y / WORLD_H) * 180, (x / WORLD_W) * 360 - 180);
    // shadows anywhere on screen: cloud at the centre, a corner or an edge
    let shadows = false;
    if (day > 0.03 && this.view.sky.shadeShown) {
      const half = (Math.max(innerWidth, innerHeight) / this.view.tilePx()) * 0.75;
      for (const [dx, dy] of [
        [0, 0],
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ])
        if (broken(this.view.sky.cloudAt(x + dx * half, y + dy * half)) > 0.01) {
          shadows = true;
          break;
        }
    }
    const farms = this.view.farmSkies();
    return w.precip >= 0.15 || shadows || farms.some((f) => f.rain) ? { w, day, shadows, farms } : null;
  }

  /** The view moved or zoomed: start animating if there is now something to show. */
  poke(): void {
    this.check();
  }

  private check(): void {
    if (this.running || !this.sky()) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  private frame(now: number): void {
    const sky = this.sky();
    const dpr = devicePixelRatio || 1,
      cw = Math.round(innerWidth * dpr),
      ch = Math.round(innerHeight * dpr);
    for (const c of [this.canvas, this.rain])
      if (c.width !== cw || c.height !== ch) {
        c.width = cw; // (which clears it)
        c.height = ch;
        this.shadowsAt = null;
        this.raining = false;
      }
    const farmRain = sky?.farms.reduce((m, f) => Math.max(m, f.rain), 0) ?? 0,
      rain = !!sky && (sky.w.precip >= 0.15 || farmRain > 0);
    if (this.raining && !rain) this.rg.clearRect(0, 0, cw, ch);
    this.raining = rain;
    if (!sky?.shadows && this.shadowsAt) {
      this.g.clearRect(0, 0, cw, ch);
      this.shadowsAt = null;
    }
    if (!sky) {
      this.running = false;
      this.drops = this.farmDrops = [];
      return;
    }
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.drift.x += sky.w.windU * DRIFT_PER_MS * dt;
    this.drift.y -= sky.w.windV * DRIFT_PER_MS * dt; // north is up the screen
    let t0 = perfNow();
    const at = this.shadowsAt,
      px = this.view.tilePx(),
      { x, y } = this.view.cam;
    if (sky.shadows && (!at || at.x !== x || at.y !== y || at.px !== px || now - at.t >= SHADOW_STILL_MS)) {
      this.g.clearRect(0, 0, cw, ch);
      this.drawShadows(sky.day, dpr, cw, ch);
      for (const f of sky.farms) this.g.clearRect(f.x * dpr, f.y * dpr, f.w * dpr, f.h * dpr);
      this.shadowsAt = { t: now, x, y, px };
      perfEnd('sky.shadows', t0);
      t0 = perfNow();
    }
    if (rain) {
      this.rg.clearRect(0, 0, cw, ch);
      if (sky.w.precip >= 0.15) this.drawPrecipitation(sky.w, this.drops, dt, dpr, cw, ch);
      if (sky.farms.length) {
        for (const f of sky.farms) this.rg.clearRect(f.x * dpr, f.y * dpr, f.w * dpr, f.h * dpr);
        if (farmRain) {
          this.rg.save();
          this.rg.beginPath();
          for (const f of sky.farms) if (f.rain) this.rg.rect(f.x * dpr, f.y * dpr, f.w * dpr, f.h * dpr);
          this.rg.clip();
          this.drawPrecipitation({ precip: farmRain / 4, snow: false, windU: 2 }, this.farmDrops, dt, dpr, cw, ch);
          this.rg.restore();
        }
      }
      perfEnd('sky.rain', t0);
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  /**
   * Cloud shadows over the screen. Each point looks up the cloud cover where it is (so shadows thin out towards clear
   * sky and close up under an overcast one, and panning never switches them all at once) and is in shadow where the
   * drifting noise field, anchored to the map, rises above the level that leaves that share of the ground shaded.
   */
  private drawShadows(day: number, dpr: number, cw: number, ch: number): void {
    const noise = (this.noise ??= cloudNoise());
    const thresholds = (this.thresholds ??= (() => {
      const sorted = Float32Array.from(noise).sort();
      return Float32Array.from({ length: 101 }, (_, p) => sorted[Math.min(sorted.length - 1, Math.floor((1 - p / 100) * sorted.length))]);
    })());
    const step = SHADOW_STEP * dpr; // (device px)
    const lw = Math.ceil(cw / step),
      lh = Math.ceil(ch / step);
    if (this.low.width !== lw || this.low.height !== lh || !this.lowImg) {
      this.low.width = lw;
      this.low.height = lh;
      this.lowImg = this.low.getContext('2d')!.createImageData(lw, lh);
      for (let i = 0; i < lw * lh; i++) {
        this.lowImg.data[i * 4] = 8;
        this.lowImg.data[i * 4 + 1] = 14;
        this.lowImg.data[i * 4 + 2] = 30;
      }
    }
    const px = this.lowImg.data;
    const perTile = this.view.tilePx() * dpr,
      { x: camX, y: camY } = this.view.cam;
    const maxA = SHADOW_ALPHA * day * 255;
    for (let j = 0; j < lh; j++) {
      const ty = camY + ((j + 0.5) * step - ch / 2) / perTile;
      const v = (ty - this.drift.y) / SHADOW_TILES_PER_PX;
      for (let i = 0; i < lw; i++) {
        const tx = camX + ((i + 0.5) * step - cw / 2) / perTile;
        const cover = this.view.sky.cloudAt(tx, ty);
        const b = broken(cover);
        let a = 0;
        if (b > 0.01) {
          const n = cloudNoiseAt((tx - this.drift.x) / SHADOW_TILES_PER_PX, v);
          // (between the whole percents: near an overcast sky one percent moves the edge a long way)
          const p = Math.min(100, Math.max(0, cover * 100)),
            p0 = Math.floor(p),
            t = thresholds[p0] + (thresholds[Math.min(100, p0 + 1)] - thresholds[p0]) * (p - p0);
          a = smooth(t - SHADOW_EDGE, t + SHADOW_EDGE, n) * b * maxA;
        }
        px[(j * lw + i) * 4 + 3] = a;
      }
    }
    this.low.getContext('2d')!.putImageData(this.lowImg, 0, 0);
    const g = this.g;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.low, 0, 0, lw * step, lh * step);
  }

  private drawPrecipitation(w: Pick<WeatherHere, 'precip' | 'snow' | 'windU'>, drops: Drop[], dt: number, dpr: number, cw: number, ch: number): void {
    const g = this.rg;
    // rain leans with the wind (a 20 m/s wind: about 30 degrees), snow drifts with it
    const slant = Math.max(-0.6, Math.min(0.6, w.windU / 20));
    // drops per screen: from a drizzle to a downpour, scaled with the screen's area
    const want = Math.round((w.snow ? 260 : 420) * w.precip * ((cw * ch) / (1600 * 1000 * dpr * dpr)) + 20);
    while (drops.length < want) drops.push(this.spawn(cw, ch, w.snow, true));
    if (drops.length > want) drops.length = want;
    if (w.snow) {
      // one colour, one fill: the small flakes as squares, the bigger ones as circles in a single path
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.beginPath();
      const small = 1.5 * dpr;
      for (const d of drops) {
        d.y += d.v * dt;
        d.ph += dt;
        d.x += (Math.sin(d.ph * 1.3) * 18 + w.windU * 6) * dt * dpr;
        if (d.x < -40) d.x += cw + 80; // blown off one side: back in at the other
        else if (d.x > cw + 40) d.x -= cw + 80;
        if (d.y > ch + 4) Object.assign(d, this.spawn(cw, ch, true, false));
        if (d.s < small) g.fillRect(d.x - d.s, d.y - d.s, d.s * 2, d.s * 2);
        else {
          g.moveTo(d.x + d.s, d.y);
          g.arc(d.x, d.y, d.s, 0, Math.PI * 2);
        }
      }
      g.fill();
    } else {
      g.strokeStyle = 'rgba(190,205,240,0.45)';
      g.lineWidth = Math.max(1, dpr);
      g.beginPath();
      for (const d of drops) {
        d.y += d.v * dt;
        d.x += d.v * slant * dt;
        if (d.x < -40) d.x += cw + 80;
        else if (d.x > cw + 40) d.x -= cw + 80;
        if (d.y > ch + 20) Object.assign(d, this.spawn(cw, ch, false, false));
        g.moveTo(d.x, d.y);
        g.lineTo(d.x - d.s * slant, d.y - d.s);
      }
      g.stroke();
    }
  }

  private spawn(cw: number, ch: number, snow: boolean, anywhere: boolean): Drop {
    const dpr = devicePixelRatio || 1;
    return {
      x: Math.random() * (cw + 40) - 20,
      y: anywhere ? Math.random() * ch : -20,
      v: (snow ? 40 + Math.random() * 40 : 700 + Math.random() * 300) * dpr,
      s: (snow ? 1 + Math.random() * 1.6 : 10 + Math.random() * 10) * dpr,
      ph: Math.random() * 10,
    };
  }
}

/** How much of a thin dusting (0..1) a tile needs to be snowy, 0.15..0.95: smooth value noise, 6 tiles a cell. */
function snowPatch(tx: number, ty: number): number {
  const fx = tx / 6,
    fy = ty / 6,
    x0 = Math.floor(fx),
    y0 = Math.floor(fy),
    ax = fx - x0,
    ay = fy - y0;
  const h = (x: number, y: number): number => ((((x * 73856093) ^ (y * 19349663)) >>> 0) % 1000) / 1000;
  const sx = ax * ax * (3 - 2 * ax),
    sy = ay * ay * (3 - 2 * ay);
  const v = (h(x0, y0) * (1 - sx) + h(x0 + 1, y0) * sx) * (1 - sy) + (h(x0, y0 + 1) * (1 - sx) + h(x0 + 1, y0 + 1) * sx) * sy;
  return 0.15 + v * 0.8;
}

/** How strong the shadows are, 0..1: none under a nearly clear sky, full from a fifth of the sky covered (how much
 *  of the ground they cover is the cover itself, see drawShadows). */
const broken = (cover: number): number => smooth(0.08, 0.2, cover);

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
