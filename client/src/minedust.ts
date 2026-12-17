// Dust thrown by the helium 3 mines at work (lunardust.ts mineDust), on the map: specks fly from a mine's digger and
// its spoil heap in long arcs (no air to hold them up), most onto the solar arrays in reach, and lie there a moment.
// Where each one goes comes from the clock, so nothing is kept between frames. Positions are art pixels.
import { MINE_REACH, tilesApart } from '@globalcity/shared';
import type { CustomLayer } from './custom.ts';
import type { RoverView } from './rovers.ts';

/** a mine's footprint, tiles; where its dust comes from, px from its top-left: under the bucket wheel, the spoil heap */
const SIZE = 8,
  SOURCES = [
    { x: 98, y: 20 },
    { x: 19, y: 109 },
  ];
/** specks a mine has in the air or just down; ms one flies, and lies before the next sets out */
const SPECKS = 90,
  FLIES_MS = 2400,
  LIES_MS = 1600;
/** the share of them that come down on an array, when one is in reach */
const ON_ARRAYS = 0.65;
const FRAME_MS = 80;
/** smaller than this on the canvas (device px a tile) there's none to see */
const MIN_TILE = 12;
const LIGHT = '#bfbfbf',
  MID = '#7f7f7f',
  SHADOW = 'rgba(0,0,0,0.3)';

/** 0..1, the same for the same numbers. */
function rnd(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface Speck {
  /** where it is over the ground, and how high */
  x: number;
  y: number;
  z: number;
  light: boolean;
  /** a clod, 2 px wide */
  big: boolean;
}

/** The specks of the mine at (x, y) (tiles) at `now`, `arrays` the solar arrays in its reach. */
export function mineSpecks(x: number, y: number, arrays: readonly { x: number; y: number; w: number; h: number }[], now: number): Speck[] {
  const out: Speck[] = [];
  const round = FLIES_MS + LIES_MS;
  for (let i = 0; i < SPECKS; i++) {
    const t = now + (i * round) / SPECKS,
      n = Math.floor(t / round) % 1_000_003,
      r = (k: number) => rnd(x * 4099 + y, n, i * 8 + k);
    const at = arrays.length && r(0) < ON_ARRAYS ? arrays[Math.floor(r(1) * arrays.length)] : null;
    let from = SOURCES[r(2) < 0.75 ? 0 : 1],
      to: { x: number; y: number };
    if (at) {
      // (its panels: 2..28 px across)
      to = { x: (at.x - x) * 16 + 2 + r(3) * 26, y: (at.y - y) * 16 + 3 + r(4) * 25 };
      const far = (s: { x: number; y: number }) => Math.hypot(s.x - to.x, s.y - to.y);
      from = far(SOURCES[0]) <= far(SOURCES[1]) ? SOURCES[0] : SOURCES[1];
    } else {
      const a = r(3) * Math.PI * 2,
        d = 6 + r(4) * r(4) * 50;
      to = { x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d };
    }
    const k = Math.min(1, (t % round) / FLIES_MS);
    const high = 6 + Math.hypot(to.x - from.x, to.y - from.y) * 0.2;
    out.push({
      x: Math.round(x * 16 + from.x + (to.x - from.x) * k),
      y: Math.round(y * 16 + from.y + (to.y - from.y) * k),
      z: Math.round(4 * high * k * (1 - k)),
      light: r(5) < 0.7,
      big: r(6) < 0.25,
    });
  }
  return out;
}

/** Draw the dust of the mines at work (`mines`, their top-left tiles) over the modules. Returns ms till it moves
 *  (Infinity: none in view). */
export function drawMineDust(g: CanvasRenderingContext2D, mines: readonly { x: number; y: number }[], customs: CustomLayer, v: RoverView, now: number): number {
  if (v.tile < MIN_TILE) return Infinity;
  const px = Math.max(1, Math.round(v.tile / 16));
  let next = Infinity;
  for (const m of mines) {
    const x0 = m.x - MINE_REACH,
      y0 = m.y - MINE_REACH,
      x1 = m.x + SIZE + MINE_REACH,
      y1 = m.y + SIZE + MINE_REACH;
    if (x1 < v.x0 || x0 > v.x1 || y1 < v.y0 || y0 > v.y1) continue;
    next = FRAME_MS;
    const mine = { x: m.x, y: m.y, w: SIZE, h: SIZE };
    const arrays = [...customs.within(x0, y0, x1, y1)].filter((b) => b.kind === 'moon_solar' && tilesApart(mine, b) < MINE_REACH);
    const dot = (x: number, y: number, c: string, w: number): void => {
      g.fillStyle = c;
      g.fillRect(Math.round(v.dx(x / 16)), Math.round(v.dy(y / 16)), w * px, px);
    };
    const specks = mineSpecks(m.x, m.y, arrays, now);
    for (const s of specks) if (s.z > 1) dot(s.x, s.y, SHADOW, s.big ? 2 : 1);
    for (const s of specks) dot(s.x, s.y - s.z, s.light ? LIGHT : MID, s.big ? 2 : 1);
  }
  return next;
}
