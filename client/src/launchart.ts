// The Launch panel's pictures: the planets (assets/ui/planets.png, art/ui/planets/strip.mjs), the rockets and the craft.
import { el } from './dom.ts';
import { versioned } from './assets.ts';
import type { BodyId, MissionKind } from '@globalcity/shared';

/** planets.png: cells of CELL px, a row a body for those that turn (a whole turn in TURN frames), then a row of the others, one each. */
const SPIN: readonly BodyId[] = ['earth', 'moon', 'mars', 'venus', 'saturn'];
const STILL: readonly BodyId[] = [
  'sun',
  'mercury',
  'phobos',
  'deimos',
  'jupiter',
  'io',
  'europa',
  'ganymede',
  'callisto',
  'enceladus',
  'tethys',
  'dione',
  'rhea',
  'titan',
  'iapetus',
  'uranus',
  'titania',
  'oberon',
  'neptune',
  'triton',
];
const CELL = 60,
  TURN = 64;
/** a frame of a turn (ms) */
export const SPIN_MS = 200;
/** the picture's height: a cell's middle */
const H = 50;

const images = new Map<string, HTMLImageElement>();
/** Draw with an image of assets/: now if it is here (the panel is drawn anew each second), else once it is. */
function withImage(src: string, draw: (im: HTMLImageElement) => void): void {
  let im = images.get(src);
  if (!im) images.set(src, (im = Object.assign(new Image(), { src: versioned(`/assets/${src}.png`) })));
  const img = im;
  if (img.complete && img.naturalWidth) draw(img);
  else img.addEventListener('load', () => draw(img), { once: true });
}
const still = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Body `id`, small and dithered; `turns`: turning, `since` when (ms, performance.now), as spinPlanets draws it on. */
export function planet(id: BodyId, turns = false, since = 0): HTMLCanvasElement {
  const c = el('canvas', { 'aria-hidden': 'true', class: 'lm-planet', 'data-planet': id });
  if (turns && SPIN.includes(id)) c.dataset.since = String(since);
  c.width = CELL;
  c.height = H;
  paint(c);
  return c;
}
function paint(c: HTMLCanvasElement): void {
  const id = c.dataset.planet as BodyId,
    row = SPIN.indexOf(id);
  const frame = row < 0 ? STILL.indexOf(id) : c.dataset.since && !still() ? Math.floor((performance.now() - +c.dataset.since) / SPIN_MS) % TURN : 0;
  if (frame < 0) return;
  withImage('ui/planets', (im) => {
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, CELL, H);
    g.drawImage(im, frame * CELL, (row < 0 ? SPIN.length : row) * CELL + (CELL - H) / 2, CELL, H, 0, 0, CELL, H);
  });
}
/** The next frame of the planets turning in `root`. */
export function spinPlanets(root: HTMLElement): void {
  for (const c of root.querySelectorAll<HTMLCanvasElement>('[data-since]')) paint(c);
}

/** Part of a sprite ([x, y, w, h]) in the middle of a w x h picture, `k` px a pixel. */
function sprite(src: string, [sx, sy, sw, sh]: [number, number, number, number], w: number, h: number, k = 1): HTMLCanvasElement {
  const c = el('canvas', { 'aria-hidden': 'true' });
  c.width = w;
  c.height = h;
  withImage(src, (im) => {
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.drawImage(im, sx, sy, sw, sh, Math.round((w - sw * k) / 2), Math.round((h - sh * k) / 2), sw * k, sh * k);
  });
  return c;
}
/** Mission k's rocket. */
export const rocketPic = (k: MissionKind): HTMLCanvasElement =>
  k === 'marscrew'
    ? sprite('buildings/marscrew-rocket', [0, 0, 92, 88], 84, 84)
    : k === 'marscargo'
      ? sprite('buildings/marscargo-rocket', [0, 0, 84, 84], 84, 84)
      : sprite('buildings/rocket', [0, 0, 64, 68], 84, 84);
/** satellite.png: a row a kind, 19 px each */
const SATELLITE: Partial<Record<MissionKind, number>> = { comms: 38, probe: 76 };
/** What mission k flies. */
export const craftPic = (k: MissionKind): HTMLCanvasElement =>
  k === 'lander'
    ? sprite('buildings/moon_lander', [0, 0, 32, 32], 38, 38)
    : k === 'marsrover'
      ? sprite('buildings/mars-rover', [0, 0, 16, 11], 38, 38, 2)
      : k === 'venus'
        ? sprite('venus-ship', [0, 0, 19, 19], 38, 38, 2)
        : k === 'crewed'
          ? sprite('homeward', [0, 0, 37, 37], 38, 38)
          : k === 'asteroid'
            ? sprite('lander-flight', [168, 0, 42, 42], 42, 42) // (the rocket itself, all the way)
            : sprite('satellite', [0, SATELLITE[k] ?? 0, 19, 19], 38, 38, 2);
