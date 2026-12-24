// How far a farmer sees: their land and a little of what lies round it. The camera (renderer.ts setFence) stays inside.
import { CHUNK, FARM_W, LOTS_X, LOT_H, LOT_W, TILE_PX, WORLD_H, WORLD_W } from '@globalcity/shared';

/** in tiles; x1, y1 just outside it */
export interface Fence {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** tiles in sight beyond the farm's own land */
export const FENCE_TILES = 32;
export const FENCE_MAX_ZOOM = 4;
/** the zooms the map stops at, as far out as they go here */
const STEPS = [0.5, 1, 2, FENCE_MAX_ZOOM];

/** Round the lots of the farm on plot (cx, cy). */
export function farmFence(cx: number, cy: number, lots: readonly number[]): Fence {
  const xs = lots.map((l) => (l % LOTS_X) * LOT_W),
    ys = lots.map((l) => Math.floor(l / LOTS_X) * LOT_H);
  const x0 = lots.length ? Math.min(...xs) : 0,
    y0 = lots.length ? Math.min(...ys) : 0,
    x1 = lots.length ? Math.max(...xs) + LOT_W : FARM_W,
    y1 = lots.length ? Math.max(...ys) + LOT_H : FARM_W;
  return {
    x0: Math.max(0, cx * CHUNK + x0 - FENCE_TILES),
    y0: Math.max(0, cy * CHUNK + y0 - FENCE_TILES),
    x1: Math.min(WORLD_W, cx * CHUNK + x1 + FENCE_TILES),
    y1: Math.min(WORLD_H, cy * CHUNK + y1 + FENCE_TILES),
  };
}
/** The furthest zoom out at which a `w` x `h` px screen shows nothing beyond it. */
export function fenceMinZoom(f: Fence, w: number, h: number): number {
  const least = Math.max(w / ((f.x1 - f.x0) * TILE_PX), h / ((f.y1 - f.y0) * TILE_PX));
  return STEPS.find((z) => z >= least - 1e-6) ?? FENCE_MAX_ZOOM;
}
/** The middle of a view of `vw` x `vh` tiles nearest (x, y) that stays inside. */
export function fencedAt(f: Fence, x: number, y: number, vw: number, vh: number): { x: number; y: number } {
  const at = (v: number, a: number, b: number, half: number): number => (b - a <= 2 * half ? (a + b) / 2 : Math.max(a + half, Math.min(b - half, v)));
  return { x: at(x, f.x0, f.x1, vw / 2), y: at(y, f.y0, f.y1, vh / 2) };
}
