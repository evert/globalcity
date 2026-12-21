// A train's cars on the zoomed-in map: each on the track behind the one in front (tradecraft.ts, passengertrain.ts).
import { HRAIL, LOMASK, VRAIL, alongLine } from '@globalcity/shared';

export interface Car {
  /** which one, from the front */
  i: number;
  /** its middle (device px), and the way it goes */
  x: number;
  y: number;
  vx: number;
  vy: number;
}
/** The cars of a train in sight, `n` of them `gap` tiles apart, the first `d` tiles along `pts`; the northernmost first,
 *  so that those in front cover them. None in a tunnel under the water, nor before the line starts. */
export function carsOf(
  pts: readonly number[],
  d: number,
  n: number,
  gap: number,
  toPx: (tx: number, ty: number) => { x: number; y: number } | null,
  tileAt: (x: number, y: number) => number | undefined,
): Car[] {
  const out: Car[] = [];
  for (let i = 0; i < n; i++) {
    const p = alongLine(pts, d - i * gap),
      px = p && toPx(p.x, p.y);
    if (!px) continue;
    const v = (tileAt(Math.floor(p.x), Math.floor(p.y)) ?? 0) & LOMASK;
    if (v !== HRAIL && v !== VRAIL) out.push({ i, x: px.x, y: px.y, vx: p.vx, vy: p.vy });
  }
  return out.sort((a, b) => a.y - b.y || b.x - a.x);
}
