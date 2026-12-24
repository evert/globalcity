// Bakes bodies into a sprite sheet for the game's UI (strip.mjs): rows of bodies, each body's turn from left to right.
import { BODIES } from './bodies';
import { drawBall, drawLumpy, makeGeo, makeLumpGeo, type V3 } from './render';

const a = (-50 * Math.PI) / 180,
  e = 0.42;
const L: V3 = [Math.sin(a) * Math.cos(e), -Math.sin(e), Math.cos(a) * Math.cos(e)];

/** rows: of [body, frames, radius, turn it starts at (0..1)]; each frame centred in a cell x cell square. The Earth's
 *  clouds go round twice a turn, so that it loops. */
async function strip(rows: [string, number, number, number][][], cell: number, urls: Record<string, string>): Promise<string> {
  const images = new Map<string, HTMLImageElement>();
  await Promise.all(
    Object.entries(urls).map(async ([k, u]) => {
      const im = new Image();
      im.src = u;
      await im.decode();
      images.set(k, im);
    }),
  );
  const src = {
    img(name: string, W: number, H: number): ImageData {
      const c = new OffscreenCanvas(W, H),
        g = c.getContext('2d', { willReadFrequently: true })!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(images.get(name)!, 0, 0, W, H);
      return g.getImageData(0, 0, W, H);
    },
  };
  const out = document.createElement('canvas');
  out.width = cell * Math.max(...rows.map((q) => q.reduce((s, b) => s + b[1], 0)));
  out.height = cell * rows.length;
  const g = out.getContext('2d')!;
  let x = 0;
  const bodies = rows.flatMap((q, y) => ((x = 0), q.map((b) => ({ b, y, x0: (x += b[1]) - b[1] }))));
  for (const { b: [id, n, r, from], y, x0 } of bodies) {
    const b = BODIES.find((q) => q.id === id)!;
    const W = Math.max(128, r * 8),
      H = Math.max(64, r * 4);
    const baked = b.bake(W, H, src);
    const lump = b.shape ? makeLumpGeo(b, r) : null,
      geo = lump ? null : makeGeo(b, r, L, W, H);
    const { w, h } = (geo ?? lump)!;
    if (w > cell || h > cell) throw new Error(`${id}: ${w}x${h} is over the ${cell} px cell`);
    const c = new OffscreenCanvas(w, h),
      cg = c.getContext('2d')!;
    for (let i = 0; i < n; i++) {
      const img = cg.createImageData(w, h),
        buf = new Uint32Array(img.data.buffer);
      const spin = -2 * Math.PI * (from + (i / n) * Math.sign(b.period));
      if (lump) drawLumpy(b, lump, baked, buf, spin, L);
      else drawBall(b, geo!, baked, buf, spin, id === 'earth' ? spin * 2 : spin, true);
      cg.putImageData(img, 0, 0);
      g.drawImage(c, (x0 + i) * cell + Math.floor((cell - w) / 2), y * cell + Math.floor((cell - h) / 2));
    }
  }
  return out.toDataURL('image/png');
}
(window as unknown as { strip: typeof strip }).strip = strip;
