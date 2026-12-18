// The dust a helium 3 mine at work raises (lunardust.ts mineDust), on the map: specks going up from under its bucket
// wheel, and a few from its spoil heap, spreading and thinning out. It only shows that the mine is dusty: where the dust
// ends up (the solar arrays close by) is for the mayor to find out. Where each speck is comes from the clock, so nothing
// is kept between frames. Positions are art pixels.
import type { RoverView } from './rovers.ts';

/** a mine's footprint, tiles; where its dust comes from, px from its top-left, and the share of it from there: under the
 *  bucket wheel, the spoil heap */
const SIZE = 8,
  WHEEL = { x: 98, y: 20, wide: 7 },
  HEAP = { x: 19, y: 106, wide: 8 },
  FROM_WHEEL = 0.8;
/** specks a mine has in the air, at most; how long one rises, ms, and how high and how far to a side, px, at most */
const SPECKS = 190,
  RISES_MS = 3600,
  HIGH = 40,
  SPREAD = 20;
const FRAME_MS = 80;
/** smaller than this on the canvas (device px a tile) there's none to see */
export const MINE_DUST_MIN_TILE = 12;
const MIN_TILE = MINE_DUST_MIN_TILE;
const LIGHT = '#a8a49c',
  MID = '#827e77';

/** 0..1, the same for the same numbers. */
function rnd(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface Speck {
  x: number;
  y: number;
  light: boolean;
  /** a clod, 2 px wide: only low down */
  big: boolean;
}

/** The specks over the mine at (x, y) (tiles) at `now`. */
export function mineSpecks(x: number, y: number, now: number): Speck[] {
  const out: Speck[] = [];
  for (let i = 0; i < SPECKS; i++) {
    const t = now + (i * RISES_MS) / SPECKS,
      n = Math.floor(t / RISES_MS) % 1_000_003,
      r = (k: number) => rnd(x * 4099 + y, n, i * 8 + k);
    const k = (t % RISES_MS) / RISES_MS;
    // (they go out one by one on the way up, so the cloud thins towards its top)
    if (k > 0.12 + 0.88 * r(0) ** 1.6) continue;
    const s = r(1) < FROM_WHEEL ? WHEEL : HEAP;
    // fast at first, then slower; leaning up-right a little, as heights do on the map
    const up = (1 - (1 - k) ** 2) * HIGH * (0.5 + 0.5 * r(2)) * (s === HEAP ? 0.6 : 1);
    const side = (r(3) * 2 - 1) * (s.wide + SPREAD * k);
    out.push({ x: Math.round(x * 16 + s.x + side + up * 0.25), y: Math.round(y * 16 + s.y - up), light: r(4) < 0.4, big: k < 0.4 && r(5) < 0.4 });
  }
  return out;
}

/** Draw the dust over the mines at work (`mines`, their top-left tiles), over the modules. Returns ms till it moves
 *  (Infinity: none in view). */
export function drawMineDust(g: CanvasRenderingContext2D, mines: readonly { x: number; y: number }[], v: RoverView, now: number): number {
  if (v.tile < MIN_TILE) return Infinity;
  const px = Math.max(1, Math.round(v.tile / 16));
  const specks: Speck[] = [];
  for (const m of mines) {
    if (m.x + SIZE + 2 < v.x0 || m.x > v.x1 || m.y + SIZE < v.y0 || m.y - 3 > v.y1) continue;
    for (const s of mineSpecks(m.x, m.y, now)) specks.push(s);
  }
  if (!specks.length) return Infinity;
  // (a colour at a time: setting the fill is what costs)
  for (const light of [true, false]) {
    g.fillStyle = light ? LIGHT : MID;
    for (const s of specks) if (s.light === light) g.fillRect(Math.round(v.dx(s.x / 16)), Math.round(v.dy(s.y / 16)), s.big ? 2 * px : px, px);
  }
  return FRAME_MS;
}
