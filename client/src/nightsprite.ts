// A craft drawn after the night's shade (a rocket firing, climbing: its flame shines) under that shade all the same, as
// the ground under it is: its own pixels in the night's colour at the shade's strength, its flame left bright. A sheet's
// lit cells are its unlit ones with a flame added (`twin`: where a lit pixel's unlit copy is); the pixels they share are
// the craft's, the rest is the flame. The craft's pixels are picked out once a sheet; a draw is three canvas draws more
// (none by day), no pixels touched.
import { NIGHT_RGB } from './night.ts';

/** Where pixel (x, y) of a sheet has its unlit copy (its own pixels are the craft's where they match it); null: an unlit
 *  cell (all the craft's). */
export type Twin = (x: number, y: number) => readonly [number, number] | null;

/** each sheet's craft alone (its flames gone); null: not to be had (no canvas) */
const bodies = new WeakMap<HTMLImageElement, HTMLCanvasElement | null>();
let scratch: HTMLCanvasElement | null = null;

/** The craft's own pixels of `img`, the flames left out (transparent). */
export function bodyPixels(px: Uint8ClampedArray, w: number, h: number, twin: Twin): Uint8ClampedArray {
  const out = new Uint8ClampedArray(px.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (px[i + 3] === 0) continue;
      const t = twin(x, y);
      if (t) {
        const [tx, ty] = t;
        if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
        const j = (ty * w + tx) * 4;
        if (px[i] !== px[j] || px[i + 1] !== px[j + 1] || px[i + 2] !== px[j + 2] || px[i + 3] !== px[j + 3]) continue;
      }
      out[i] = px[i];
      out[i + 1] = px[i + 1];
      out[i + 2] = px[i + 2];
      out[i + 3] = px[i + 3];
    }
  return out;
}

function bodyOf(img: HTMLImageElement, twin: Twin): HTMLCanvasElement | null {
  let c = bodies.get(img);
  if (c !== undefined) return c;
  c = null;
  try {
    const w = img.naturalWidth,
      h = img.naturalHeight;
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    if (g && w && h) {
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, w, h);
      data.data.set(bodyPixels(data.data, w, h, twin));
      g.putImageData(data, 0, 0);
      c = cv;
    }
  } catch {
    c = null;
  }
  bodies.set(img, c);
  return c;
}

/**
 * Draw cell (sx, sy, sw, sh) of `img` at (dx, dy, dw, dh), as g.drawImage does, under the night's shade `shade` (its
 * alpha there, night.ts nightShade; 0 by day): the craft shaded, its flame (`twin`) bright.
 */
export function drawShaded(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  twin: Twin,
  shade: number,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  g.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  if (shade < 1 / 255) return;
  const body = bodyOf(img, twin);
  if (!body) return;
  const c = (scratch ??= document.createElement('canvas'));
  if (c.width < sw || c.height < sh) {
    c.width = Math.max(c.width, sw);
    c.height = Math.max(c.height, sh);
  }
  const s = c.getContext('2d');
  if (!s) return;
  s.globalCompositeOperation = 'source-over';
  s.clearRect(0, 0, sw, sh);
  s.drawImage(body, sx, sy, sw, sh, 0, 0, sw, sh);
  // (the night's colour where the craft is, as strong as the shade)
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = `rgba(${NIGHT_RGB.join(',')},${shade.toFixed(3)})`;
  s.fillRect(0, 0, sw, sh);
  s.globalCompositeOperation = 'source-over';
  g.drawImage(c, 0, 0, sw, sh, dx, dy, dw, dh);
}
