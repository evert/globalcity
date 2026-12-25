// Real-time night for the world map: a 1-degree grid of how dark it is right now, drawn stretched (smoothed)
// over the map, so the line between day and night sweeps across the world as the Earth turns. Recomputed at
// most once a minute; the renderer asks for a redraw on the same cadence. `?day=<minutes>` speeds the day up. In low
// graphics (lowgfx.ts) the grid is one flat shade with a hard edge, drawn in its blocks (not smoothed).
import { nightLevelOn, subsolarPointOn, sunElevation, type WorldId } from '@globalcity/shared';
import { LOW_NIGHT, LOW_NIGHT_EDGE, lowGraphics, onLowGraphics } from './lowgfx.ts';

const W = 360,
  H = 180;

/**
 * The sun's clock. Real time, unless the page address asks for a faster day to look at night art: `?day=5`
 * makes a full day last 5 minutes (counted from page load, starting at the real time of day).
 */
const DAY_MINUTES = (() => {
  try {
    const v = Number(new URLSearchParams(location.search).get('day'));
    return v > 0 ? v : 0;
  } catch {
    return 0;
  }
})();
const SPEED = DAY_MINUTES ? 1440 / DAY_MINUTES : 1;
const T0 = Date.now();
/** The sun's clock at `ms` on this page's own clock. */
export const sunAt = (ms: number): number => T0 + (ms - T0) * SPEED;
export const sunNow = (): number => sunAt(Date.now());
/** How often the night moves enough to redraw: a minute of sun time, but no more than twice a second. */
export const NIGHT_REFRESH_MS = Math.max(500, 60_000 / SPEED);
/** Darkest the map gets at night (alpha of the night colour), so everything stays readable. */
export const NIGHT_MAX = 0.6;
/** The night's colour (the shade over the map, and the craft drawn after it: nightsprite.ts). */
export const NIGHT_RGB = [6, 10, 34] as const;

/** The shade's alpha for night level `level` (0..1), as the night layer draws it: in low graphics its one flat shade
 *  past the hard edge. */
export const nightShade = (level: number, low = lowGraphics()): number => (low ? (level >= LOW_NIGHT_EDGE ? LOW_NIGHT : 0) : level * NIGHT_MAX);

export class NightLayer {
  readonly canvas = document.createElement('canvas');
  /** where city lights are on: white, opaque where it's night (for 'destination-in' over a lights layer) */
  readonly mask = document.createElement('canvas');
  private computedAt = -Infinity;
  private sub: { lat: number; lon: number };
  /** as drawn last: low graphics' hard edge */
  private hard = lowGraphics();
  /** bumped every time the shade is recomputed */
  version = 0;

  /** `world`: whose sun and night */
  constructor(private world: WorldId = 'earth') {
    this.sub = subsolarPointOn(world, sunNow());
    this.canvas.width = this.mask.width = W;
    this.canvas.height = this.mask.height = H;
    onLowGraphics(() => (this.computedAt = -Infinity));
  }

  /** Drawn with the hard edge (low graphics): to be stretched over the map unsmoothed. */
  get blocky(): boolean {
    return this.hard;
  }

  /** Another world's from now on: worked out again at the next update. */
  setWorld(world: WorldId): void {
    this.world = world;
    this.computedAt = -Infinity;
  }

  /** Recompute the darkness grid if it is more than a minute (of sun time) old. Returns true when it changed. */
  update(): boolean {
    const now = sunNow();
    if (now - this.computedAt < 60_000) return false;
    this.computedAt = now;
    this.sub = subsolarPointOn(this.world, now);
    this.version++;
    this.hard = lowGraphics();
    const g = this.canvas.getContext('2d')!;
    const img = g.createImageData(W, H);
    const mg = this.mask.getContext('2d')!;
    const mimg = mg.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const lat = 90 - (y + 0.5);
      for (let x = 0; x < W; x++) {
        const lon = x + 0.5 - 180;
        const level = nightLevelOn(this.world, sunElevation(lat, lon, this.sub));
        const a = this.hard ? (level >= LOW_NIGHT_EDGE ? LOW_NIGHT : 0) : level * NIGHT_MAX;
        const i = (y * W + x) * 4;
        img.data[i] = NIGHT_RGB[0];
        img.data[i + 1] = NIGHT_RGB[1];
        img.data[i + 2] = NIGHT_RGB[2];
        img.data[i + 3] = Math.round(a * 255);
        mimg.data[i] = mimg.data[i + 1] = mimg.data[i + 2] = 255;
        mimg.data[i + 3] = this.hard ? (a ? 255 : 0) : Math.round(Math.min(1, (a / NIGHT_MAX) * 2.5) * 255); // lights come on at dusk
      }
    }
    g.putImageData(img, 0, 0);
    mg.putImageData(mimg, 0, 0);
    return true;
  }

  /** The shade's alpha at a latitude/longitude, as drawn there (the map's own, before any dimming). */
  shadeAt(lat: number, lon: number): number {
    return nightShade(this.levelAt(lat, lon), this.hard);
  }

  /** Is the sun up at a latitude/longitude, as of the last update? */
  sunUpAt(lat: number, lon: number): boolean {
    return sunElevation(lat, lon, this.sub) > 0;
  }

  /** How dark it is (0..1) at a latitude/longitude, from the last update. In low graphics 0 or 1, as its block is. */
  levelAt(lat: number, lon: number): number {
    if (!this.hard) return nightLevelOn(this.world, sunElevation(lat, lon, this.sub));
    const cy = Math.min(H - 1, Math.max(0, Math.floor(90 - lat))),
      cx = ((Math.floor(lon + 180) % W) + W) % W;
    return nightLevelOn(this.world, sunElevation(90 - (cy + 0.5), cx + 0.5 - 180, this.sub)) >= LOW_NIGHT_EDGE ? 1 : 0;
  }
}
