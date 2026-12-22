// A ship on the zoomed-out map: one small pixel hull in eight headings, its colours saying what kind of ship it is; and
// a plane there, a white arrowhead. The globe (globe.ts) draws them the same.
import { dirFrame } from './sprites.ts';

export interface ShipColors {
  hull: string;
  deck: string;
  /** the bridge, near the stern */
  bridge: string;
}
export const PASSENGER_SHIP: ShipColors = { hull: '#f4f7fb', deck: '#c3cfe0', bridge: '#5f7ba6' };
export const CONTAINER_SHIP: ShipColors = { hull: '#ffc857', deck: '#d9822b', bridge: '#ffffff' };
const OUTLINE = '#0a1836';
/** The picture is this many pixels each way, the ship's middle in its middle. */
const N = 19;
/** Drawn by hand sailing east and north-east; the other headings are these two turned by right angles. H the hull, D
 *  its deck, B the bridge. */
const EAST = [
  '#############....',
  '#HHHHHHHHHHHH##..',
  '#HBBHDDDDDDDHHH#.',
  '#HBBHDDDDDDDHHHH#',
  '#HBBHDDDDDDDHHH#.',
  '#HHHHHHHHHHHH##..',
  '#############....',
];
const NORTH_EAST = [
  '..........####',
  '........##HHH#',
  '.......#HHHHH#',
  '......#HDDHHH#',
  '.....#HDDDDH#.',
  '....#HDDDDDH#.',
  '...#HDDDDDH#..',
  '..#HHDDDDH#...',
  '.#HBBHDDH#....',
  '#HBBBBHH#.....',
  '.#HBBBH#......',
  '..#HBH#.......',
  '...#H#........',
  '....#.........',
];
const made = new Map<string, HTMLCanvasElement>();
function picture(c: ShipColors, frame: number): HTMLCanvasElement {
  const key = `${c.hull}${c.bridge}${frame}`;
  const had = made.get(key);
  if (had) return had;
  const pic = document.createElement('canvas');
  pic.width = pic.height = N;
  const g = pic.getContext('2d')!;
  const rows = frame % 2 ? NORTH_EAST : EAST,
    turns = frame % 2 ? (frame - 1) / 2 : (frame + 6) / 2; // (right angles clockwise from the drawing)
  const w = rows[0].length,
    h = rows.length;
  g.translate(N / 2, N / 2);
  g.rotate((turns * Math.PI) / 2);
  // (whole pixels: an even drawing sits half a pixel off the middle)
  g.translate(-N / 2 + Math.floor((N - w) / 2), -N / 2 + Math.floor((N - h) / 2));
  const colors: Record<string, string> = { '#': OUTLINE, H: c.hull, D: c.deck, B: c.bridge };
  rows.forEach((row, y) =>
    [...row].forEach((p, x) => {
      if (!colors[p]) return;
      g.fillStyle = colors[p];
      g.fillRect(x, y, 1, 1);
    }),
  );
  made.set(key, pic);
  return pic;
}

/** The ship with its middle at (x, y), sailing towards (vx, vy); `px`: device px to one of its pixels. */
export function drawShipMark(g: CanvasRenderingContext2D, c: ShipColors, x: number, y: number, vx: number, vy: number, px: number): void {
  const smooth = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  g.drawImage(picture(c, dirFrame(vx, vy)), Math.round(x - (N * px) / 2), Math.round(y - (N * px) / 2), N * px, N * px);
  g.imageSmoothingEnabled = smooth;
}

/** The plane with its middle at (x, y), flying towards (vx, vy): a white arrowhead `r` device px from its middle to a
 *  wing's tip. */
export function drawPlaneMark(g: CanvasRenderingContext2D, x: number, y: number, vx: number, vy: number, r: number): void {
  const len = Math.hypot(vx, vy) || 1,
    ux = vx / len,
    uy = vy / len;
  g.fillStyle = '#ffffff';
  g.strokeStyle = 'rgba(0,0,0,0.75)';
  g.beginPath();
  g.moveTo(x + ux * r * 1.6, y + uy * r * 1.6);
  g.lineTo(x - ux * r + uy * r, y - uy * r - ux * r);
  g.lineTo(x - ux * r * 0.4, y - uy * r * 0.4);
  g.lineTo(x - ux * r - uy * r, y - uy * r + ux * r);
  g.closePath();
  g.fill();
  g.stroke();
}
