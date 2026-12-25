// Mars' map view (overlays.ts): the iron in its ground (shared marssteel.ts ironAt), which a soil mine digs. Like Venus'
// views (venusviews.ts) it shows at every zoom, the whole world one small image, drawn once.
import { MARS_H, MARS_W, ironAt } from '@globalcity/shared';
import type { OverlayMode } from './overlays.ts';
import { rgb, stepOf } from './venusviews.ts';

export const isIronMode = (m: OverlayMode): m is 'iron' => m === 'iron';
/** Its steps, as GROUND_STEPS: where the next one starts (percent) and its colour. */
export const IRON_STEPS = {
  from: [12, 13, 14, 15, 16, 17],
  colour: ['#2f3f8f', '#3f7fae', '#5fae9a', '#d4c63a', '#f58232', '#d73c3c', '#ff9ae0'],
} as const;
const ALPHA = 150;
/** Tiles to a pixel of its image. */
const SQUARE = 8;

/** The step of every pixel of the image, row by row. */
export function ironSteps(): { w: number; h: number; steps: Uint8Array } {
  const w = MARS_W / SQUARE,
    h = MARS_H / SQUARE,
    steps = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) steps[y * w + x] = stepOf(IRON_STEPS.from, ironAt((x + 0.5) * SQUARE, (y + 0.5) * SQUARE));
  return { w, h, steps };
}
let image: HTMLCanvasElement | null = null;
/** All of Mars in it. */
export function ironImage(): HTMLCanvasElement {
  if (image) return image;
  const { w, h, steps } = ironSteps();
  image = document.createElement('canvas');
  image.width = w;
  image.height = h;
  const g = image.getContext('2d')!,
    img = g.createImageData(w, h),
    colours = IRON_STEPS.colour.map(rgb);
  for (let i = 0; i < steps.length; i++) {
    img.data.set(colours[steps[i]], i * 4);
    img.data[i * 4 + 3] = ALPHA;
  }
  g.putImageData(img, 0, 0);
  return image;
}
