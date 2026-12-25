// Venus' map views (overlays.ts): how high, how hot and how rough the ground is, from the ground the server sends once
// (shared venusground.ts), by landing square. Unlike a city's views they show at every zoom, as that is where a mountain is looked for: the
// whole world is one image, a pixel a square, and further out a pixel for the highest of 2 x 2 or 4 x 4, so no top is lost.
import { ASK_FLOOR, VENUS_GROUND_URL, VENUS_SQUARE, unpackVenusGround, venusSurface, venusTiles, type VenusGroundMap } from '@globalcity/shared';
import type { OverlayMode } from './overlays.ts';

export type GroundMode = 'height' | 'heat' | 'rough';
export const GROUND_MODES: readonly GroundMode[] = ['height', 'heat', 'rough'];
export const isGroundMode = (m: OverlayMode): m is GroundMode => (GROUND_MODES as readonly string[]).includes(m);

/** Ground this low is at −1.0 km or below as the cards say it, and so as it counts for the rock from there (venusrun.ts). */
export const DEEP = ASK_FLOOR + 50;

/** Each view's steps: where the next one starts (metres, °C, roughness) and its colour, as in its legend. (The highest
 *  and coolest ground is pink: white is the frost, which shows over them. The deepest is violet: black is the cracks.) */
export const GROUND_STEPS: Record<GroundMode, { from: readonly number[]; colour: readonly string[] }> = {
  height: { from: [DEEP, 0, 1000, 2000, 4000, 6000, 8000], colour: ['#46168c', '#2f5aa8', '#2f7f86', '#5fa35a', '#d4c63a', '#f58232', '#c0282c', '#ff9ae0'] },
  heat: { from: [400, 420, 440, 450, 455, 460], colour: ['#ff9ae0', '#4aa8ff', '#7fd3c8', '#ffd23a', '#f58232', '#cf3a2a', '#7d1d2c'] },
  rough: { from: [2, 3, 4, 5], colour: ['#2b5f86', '#3f9c8c', '#d4c63a', '#f58232', '#c0282c'] },
};
const ALPHA = 190;
/** The highest ground is drawn at least this big (CSS px), or the tops, a few tiles wide, are specks with the whole
 *  world in view. */
const TOP_PX = 7;

export const stepOf = (from: readonly number[], v: number): number => {
  let k = 0;
  while (k < from.length && v >= from[k]) k++;
  return k;
};
export const rgb = (c: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];

/** Venus' ground, loaded when its map first opens; `get` is null until it is here. */
export class VenusGroundLoader {
  private map: VenusGroundMap | null = null;
  private loading: Promise<void> | null = null;
  private drawn: VenusGroundMap | null = null;

  get(): VenusGroundMap | null {
    return this.map;
  }
  /** It tile by tile, as it is drawn (venusTiles). */
  tiles(): VenusGroundMap | null {
    return (this.drawn ??= this.map && venusTiles(this.map));
  }
  /** Get it if it isn't here or on its way (after a failure: again). */
  load(): Promise<void> {
    if (this.map) return Promise.resolve();
    return (this.loading ??= this.fetch().finally(() => (this.loading = null)));
  }
  private async fetch(): Promise<void> {
    try {
      const r = await fetch(VENUS_GROUND_URL);
      if (!r.ok) return;
      this.map = unpackVenusGround(new Uint8Array(await r.arrayBuffer()));
    } catch {
      /* (offline: the next one to ask tries again) */
    }
  }
}
export const venusGroundLoader = new VenusGroundLoader();

/** A patch of the highest step: its middle and how big it is (squares). */
export interface Top {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The patches of ground from `metres` up, over the date line as one. */
export function topsOf(map: VenusGroundMap, metres: number): Top[] {
  const { w, h } = map;
  const seen = new Uint8Array(w * h),
    out: Top[] = [];
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || map.metres[i] < metres) continue;
    seen[i] = 1;
    const todo = [[i % w, Math.floor(i / w)]];
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (let at = todo.pop(); at; at = todo.pop()) {
      const [x, y] = at;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x + 1);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y + 1);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          const j = yy * w + ((((x + dx) % w) + w) % w);
          if (seen[j] || map.metres[j] < metres) continue;
          seen[j] = 1;
          todo.push([x + dx, yy]);
        }
    }
    out.push({ x: ((x0 + x1) / 2 + w) % w, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 });
  }
  return out;
}

/** One view's steps for every block of 2^level squares, row-major: the highest of a block, its coolest; how rough it is on
 *  average (the roughest of each would make all of it rough). A deep square shows in its block too, next to no top. */
export function groundSteps(map: VenusGroundMap, mode: GroundMode, level: number): { w: number; h: number; steps: Uint8Array } {
  const n = 1 << level,
    w = map.w >> level,
    h = map.h >> level,
    { from } = GROUND_STEPS[mode];
  const steps = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let high = -Infinity,
        low = Infinity,
        rough = 0;
      for (let dy = 0; dy < n; dy++)
        for (let dx = 0; dx < n; dx++) {
          const i = (y * n + dy) * map.w + x * n + dx;
          high = Math.max(high, map.metres[i]);
          low = Math.min(low, map.metres[i]);
          rough += map.rough[i];
        }
      steps[y * w + x] = stepOf(
        from,
        mode === 'height' ? (low < DEEP && high < from.at(-1)! ? low : high) : mode === 'heat' ? venusHeat(high) : Math.round(rough / (n * n)),
      );
    }
  return { w, h, steps };
}
const venusHeat = (metres: number): number => venusSurface(metres).tempC;

export class VenusViews {
  private readonly images = new Map<string, HTMLCanvasElement>();
  private tops: Top[] | null = null;

  constructor(private readonly ground: VenusGroundLoader = venusGroundLoader) {}

  /** The level whose pixels are at least a pixel of the screen, at `px` device pixels a tile. */
  static levelFor(px: number): number {
    return Math.max(0, Math.min(2, Math.ceil(Math.log2(1 / (px * VENUS_SQUARE)) - 1e-9)));
  }

  has(mode: GroundMode, level: number): boolean {
    return this.images.has(`${mode}${level}`);
  }
  image(mode: GroundMode, level: number): HTMLCanvasElement | null {
    const map = this.ground.get();
    if (!map) {
      void this.ground.load();
      return null;
    }
    const key = `${mode}${level}`;
    let c = this.images.get(key);
    if (!c) {
      const { w, h, steps } = groundSteps(map, mode, level);
      c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d')!,
        img = g.createImageData(w, h),
        colours = GROUND_STEPS[mode].colour.map(rgb),
        top = mode === 'height' ? colours.length - 1 : mode === 'heat' ? 0 : -1;
      for (let i = 0; i < steps.length; i++) {
        img.data.set(colours[steps[i]], i * 4);
        img.data[i * 4 + 3] = steps[i] === top || (mode === 'height' && !steps[i]) ? 255 : ALPHA;
      }
      g.putImageData(img, 0, 0);
      this.images.set(key, c);
    }
    return c;
  }

  /** The tops too small to see at `px` device pixels a tile, as patches of the screen that aren't: their middles in
   *  squares, and how big (device px). */
  smallTops(mode: GroundMode, px: number, dpr: number): { at: Top; size: number }[] {
    const map = this.ground.get();
    if (!map || mode === 'rough') return [];
    const size = Math.round(TOP_PX * dpr);
    this.tops ??= topsOf(map, GROUND_STEPS.height.from.at(-1)!);
    return this.tops.filter((t) => Math.max(t.w, t.h) * VENUS_SQUARE * px < size).map((at) => ({ at, size }));
  }
}
/** Those of the flat map and the globe (globeviews.ts). */
export const venusViews = new VenusViews();
