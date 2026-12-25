// The dock's, the ☰ menu's and the worlds' pixel-art icons: one sheet drawn by art/icons/ui_icons.py (16x16 icons in 18px cells).
// Each is painted into a canvas at a whole number of device px per art px, chosen from the pixel density, and the
// canvas is sized to show its pixels one to one. (A CSS-scaled background at a fractional density, from browser zoom
// or desktop scaling such as Firefox's 1.04 or 1.25 on Linux, doubles some rows and drops others, which broke up the
// 1px windows and columns of the city and the hall; Chromium also rounds such sizes to 1/64 px, dropping a row.)
import { versioned } from './assets.ts';

/** In the sheet's order (NAMES in art/icons/ui_icons.py). */
const NAMES = [
  'city',
  'milestones',
  'research',
  'budget',
  'missions',
  'world',
  'menu',
  'moon',
  'base',
  'control',
  'landers',
  'orbiter',
  'venusstats',
  'phone',
  'rover',
  'earth',
  'mars',
  'venus',
  'market',
  'farm',
  'tractor',
  'cow',
] as const;
export type UiIcon = (typeof NAMES)[number];

const ART = 16,
  CELL = 18;

const dpr = (): number => window.devicePixelRatio || 1;

/** Device px per art px for about `scale` CSS px per art px: the nearest whole number (ties up, so the dock's 1.5 is 2
 *  at density 1, as 1 is too small to read), at least one. */
export const devicePxPerArtPx = (scale: number, density: number): number => Math.max(1, Math.round(scale * density));

let sheet: HTMLImageElement | null = null;
const sheetImage = (): HTMLImageElement => (sheet ??= Object.assign(new Image(), { src: versioned('/assets/ui/icons.png') }));

function paint(c: HTMLCanvasElement): void {
  const d = dpr(),
    k = devicePxPerArtPx(Number(c.dataset.scale), d),
    px = ART * k;
  c.width = c.height = px;
  c.style.width = c.style.height = `${px / d}px`;
  const img = sheetImage();
  if (!(img.complete && img.naturalWidth)) {
    img.addEventListener('load', () => paint(c), { once: true });
    return;
  }
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, Number(c.dataset.i) * CELL + 1, 1, ART, ART, 0, 0, px, px);
}

let watching = false;
/** Repaint every icon on the page when the pixel density changes (browser zoom, another monitor). */
function watchDpr(): void {
  matchMedia(`(resolution: ${dpr()}dppx)`).addEventListener(
    'change',
    () => {
      for (const c of document.querySelectorAll<HTMLCanvasElement>('canvas.pix-ico')) paint(c);
      watchDpr();
    },
    { once: true },
  );
}

/** A decorative canvas showing icon `name` at about `scale` CSS px per art px. */
export function uiIcon(name: UiIcon, scale: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = 'pix-ico';
  c.setAttribute('aria-hidden', 'true');
  c.dataset.i = String(NAMES.indexOf(name));
  c.dataset.scale = String(scale);
  paint(c);
  if (!watching) {
    watching = true;
    watchDpr();
  }
  return c;
}
