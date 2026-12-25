// A base's land (docs/mars-colony.md, "Plots"): the plots it stands on, one piece of ground whatever their number. All
// that goes over a base's ground tile by tile (power, pipes, track, open ground) goes over its Land; a Moon base's is one
// plot. Pure: the server keeps the plots (basecore.ts CoreRec), pages show them.
import { CHUNK } from './constants.ts';

/** A plot, by its place in the world's grid of them. */
export type PlotAt = readonly [cx: number, cy: number];

/** A base's plots, its first first; none before it has landed. */
export const plotsOf = (b: { cx: number | null; cy: number | null; plots?: readonly PlotAt[] }): PlotAt[] =>
  b.cx === null || b.cy === null ? [] : [[b.cx, b.cy], ...(b.plots ?? [])];
export const hasPlot = (plots: readonly PlotAt[], cx: number, cy: number): boolean => plots.some((p) => p[0] === cx && p[1] === cy);
/** The plot tile (x, y) is on. */
export const plotAt = (x: number, y: number): PlotAt => [Math.floor(x / CHUNK), Math.floor(y / CHUNK)];
export const onPlots = (plots: readonly PlotAt[], x: number, y: number): boolean => hasPlot(plots, Math.floor(x / CHUNK), Math.floor(y / CHUNK));
/** The plots that share an edge with these (the map has edges: none beyond them). */
export function plotsBeside(plots: readonly PlotAt[], w: number, h: number): PlotAt[] {
  const out: PlotAt[] = [];
  for (const [cx, cy] of plots)
    for (const [x, y] of [
      [cx, cy - 1],
      [cx + 1, cy],
      [cx, cy + 1],
      [cx - 1, cy],
    ])
      if (x >= 0 && y >= 0 && x < w / CHUNK && y < h / CHUNK && !hasPlot(plots, x, y) && !hasPlot(out, x, y)) out.push([x, y]);
  return out;
}

/** The ground of some plots: the box round them, its tiles counted row by row from its top-left (x0, y0). */
export interface Land {
  readonly plots: readonly PlotAt[];
  readonly x0: number;
  readonly y0: number;
  readonly w: number;
  readonly h: number;
  /** tile (x, y)'s place in the box; -1: it isn't on the land */
  at(x: number, y: number): number;
  /** the tile at place i: on the land? (plots in an L leave a corner of the box out) */
  has(i: number): boolean;
}
export function landOf(plots: readonly PlotAt[]): Land {
  const cx0 = Math.min(...plots.map((p) => p[0])),
    cy0 = Math.min(...plots.map((p) => p[1])),
    cw = Math.max(...plots.map((p) => p[0])) - cx0 + 1,
    ch = Math.max(...plots.map((p) => p[1])) - cy0 + 1;
  const mine = new Uint8Array(cw * ch);
  for (const [cx, cy] of plots) mine[(cy - cy0) * cw + cx - cx0] = 1;
  const x0 = cx0 * CHUNK,
    y0 = cy0 * CHUNK,
    w = cw * CHUNK,
    h = ch * CHUNK;
  const on = (dx: number, dy: number): boolean => mine[Math.floor(dy / CHUNK) * cw + Math.floor(dx / CHUNK)] === 1;
  return {
    ...{ plots, x0, y0, w, h },
    at: (x, y) => {
      const dx = x - x0,
        dy = y - y0;
      return dx >= 0 && dy >= 0 && dx < w && dy < h && on(dx, dy) ? dy * w + dx : -1;
    },
    has: (i) => on(i % w, Math.floor(i / w)),
  };
}
/** Every tile of the land, row by row: `f(x, y, its place)`. */
export function eachTile(l: Land, f: (x: number, y: number, i: number) => void): void {
  for (let dy = 0; dy < l.h; dy++)
    for (let c = 0; c < l.w; c += CHUNK) {
      const from = dy * l.w + c;
      if (l.has(from)) for (let k = 0; k < CHUNK; k++) f(l.x0 + c + k, l.y0 + dy, from + k);
    }
}
