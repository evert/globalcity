// The Moon's rovers on the map (shared/src/rover.ts): each base's, out on its survey (a trip out of its garage and
// back, then the next), stopped where it was when its garage stops, parked at its garage's door between trips, and
// the ice they found. Every page works out where a rover is from the
// base's public list (its seed, how long it has driven, whether it's out) and the modules on its plot, so all players
// see it in the same place without the server sending positions. Drawn by the renderer over the modules (the ice
// under them: an ice mine placed there covers it).
import {
  CHUNK,
  ROVER_TILES_PER_H,
  RoverRoute,
  ROVER_TRIP_MS,
  roverDriven,
  roverTrip,
  type DepositKind,
  type MoonBaseInfo,
  type RoverPos,
} from '@globalcity/shared';
import type { CustomLayer } from './custom.ts';
import type { Hits } from './hits.ts';

/** The images (custom.ts loads them): the rover facing east then west, ROVER_W x ROVER_H art pixels each; the ice,
 *  one tile (art/prototype/moon/rover.py). */
export const ROVER_IMAGE = 'moon-rover';
export const ICE_IMAGE = 'moon-ice';
/** the rich patches the rover marks after the ice (rover.ts Deposit), a tile each */
export const DEPOSIT_IMAGES: Record<DepositKind, string> = { ice: 'moon-icerich', he3: 'moon-he3rich' };
const ROVER_W = 14,
  ROVER_H = 10;
/** the rover's middle in its frame (art pixels): over the middle of the tile it's on */
const MID_X = 7,
  MID_Y = 5;
/** a parked rover's frame in its garage's art (art pixels from the garage's top-left), by the hangar's west door */
const PARK_X = -1,
  PARK_Y = 12;
/** ms it takes to move one art pixel (a 16th of a tile): how often a moving rover needs drawing */
export const ROVER_PIXEL_MS = 3_600_000 / ROVER_TILES_PER_H / 16;

/** How the renderer maps tiles to the canvas. */
export interface RoverView {
  /** the tiles in view */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** a tile's left / top edge on the canvas, device px */
  dx(tx: number): number;
  dy(ty: number): number;
  /** a tile's size, device px */
  tile: number;
  /** what is drawn is added here, for a click to find (hits.ts) */
  hits?: Hits;
}

export class RoverLayer {
  /** each base's rover's trip, as its plot stood when it was worked out (by base id) */
  private readonly routes = new Map<string, { key: string; route: RoverRoute }>();

  constructor(private readonly customs: CustomLayer) {}

  /** The way of base `b`'s rover on trip `seed` (rover.ts roverTrip) round the modules standing on its plot now. */
  private route(b: MoonBaseInfo, seed: number): RoverRoute | null {
    const r = b.rover;
    if (!r || b.cx === null || b.cy === null) return null;
    const x0 = b.cx * CHUNK,
      y0 = b.cy * CHUNK;
    const blocks = [...this.customs.within(x0, y0, x0 + CHUNK, y0 + CHUNK)].map((m) => ({ x: m.x, y: m.y, w: m.w, h: m.h }));
    const key = `${seed}|${r.x},${r.y}|${blocks.map((m) => `${m.x},${m.y},${m.w},${m.h}`).join(';')}`;
    let c = this.routes.get(b.id);
    if (c?.key !== key) this.routes.set(b.id, (c = { key, route: new RoverRoute(seed, r.x, r.y, b.cx, b.cy, blocks) }));
    return c.route;
  }

  /** Where base `b`'s rover is at `now` (the server's clock): out on its trip, or stopped on it; null: in its garage
   *  (it hasn't set out, or is back from a trip). */
  where(b: MoonBaseInfo, now: number): RoverPos | null {
    const r = b.rover;
    if (!r) return null;
    const trip = roverTrip(r.seed, roverDriven(r, now));
    const route = trip.tiles > 0 ? this.route(b, trip.seed) : null;
    return route && !route.home(trip.tiles) ? route.at(trip.tiles) : null;
  }

  /** Forget the bases gone from the list. */
  prune(bases: readonly MoonBaseInfo[]): void {
    if (this.routes.size <= bases.length) return;
    const ids = new Set(bases.map((b) => b.id));
    for (const id of this.routes.keys()) if (!ids.has(id)) this.routes.delete(id);
  }

  /** The ice the rovers found and the rich patches they marked, a tile each, under the modules. */
  drawIce(g: CanvasRenderingContext2D, bases: readonly MoonBaseInfo[], v: RoverView): void {
    const mark = (name: string, x: number | undefined, y: number | undefined): void => {
      const img = this.customs.ready(name);
      if (!img || x === undefined || y === undefined || x + 1 < v.x0 || x > v.x1 || y + 1 < v.y0 || y > v.y1) return;
      g.drawImage(img, Math.round(v.dx(x)), Math.round(v.dy(y)), Math.round(v.tile), Math.round(v.tile));
    };
    for (const b of bases) {
      mark(ICE_IMAGE, b.ice?.x, b.ice?.y);
      for (const d of b.survey?.deposits ?? []) mark(DEPOSIT_IMAGES[d.kind], d.x, d.y);
    }
  }

  /** The rovers: out, or stopped out on the plot, or parked by their garages' doors (`dim`: a garage of my base that
   *  isn't running, its rover greyed with it). Returns ms till one moves a pixel on (Infinity: none moving in view). */
  drawRovers(
    g: CanvasRenderingContext2D,
    bases: readonly MoonBaseInfo[],
    v: RoverView,
    now: number,
    dim: (x: number, y: number) => CanvasImageSource | null,
  ): number {
    const img = this.customs.ready(ROVER_IMAGE);
    if (!img) return Infinity;
    const u = v.tile / 16;
    let next = Infinity;
    const away = new Set<string>();
    // (a click on it: its garage's, at (gx, gy))
    const draw = (src: CanvasImageSource, frame: number, ax: number, ay: number, gx: number, gy: number): void => {
      // (in whole art pixels, as the modules are drawn)
      const left = Math.round(v.dx(ax / 16)),
        top = Math.round(v.dy(ay / 16)),
        w = Math.round(ROVER_W * u),
        h = Math.round(ROVER_H * u);
      g.drawImage(src, frame * ROVER_W, 0, ROVER_W, ROVER_H, left, top, w, h);
      v.hits?.add('tile', null, left, top, left + w, top + h, gx, gy);
    };
    for (const b of bases) {
      if (!b.rover || b.cx === null || b.cy === null) continue;
      if ((b.cx + 1) * CHUNK < v.x0 || b.cx * CHUNK > v.x1 || (b.cy + 1) * CHUNK < v.y0 || b.cy * CHUNK > v.y1) continue;
      const p = this.where(b, now);
      // (back from a trip, waiting to set out on the next: drawn again then)
      if (!p && b.rover.out) next = Math.min(next, ROVER_TRIP_MS - (roverDriven(b.rover, now) % ROVER_TRIP_MS));
      if (!p) continue;
      away.add(`${b.rover.x},${b.rover.y}`);
      // its middle over the tile's middle, to the art pixel
      const ax = Math.round((p.x + 0.5) * 16) - MID_X,
        ay = Math.round((p.y + 0.5) * 16) - MID_Y;
      if (ax + ROVER_W < v.x0 * 16 || ax > v.x1 * 16 || ay + ROVER_H < v.y0 * 16 || ay > v.y1 * 16) continue;
      draw(b.rover.out ? img : (dim(b.rover.x, b.rover.y) ?? img), p.facing > 0 ? 0 : 1, ax, ay, b.rover.x, b.rover.y);
      if (b.rover.out) next = Math.min(next, ROVER_PIXEL_MS);
    }
    // the rest parked, facing out of the door
    for (const m of this.customs.within(Math.floor(v.x0) - 1, Math.floor(v.y0), Math.ceil(v.x1), Math.ceil(v.y1) + 1)) {
      if (m.kind !== 'moon_garage' || away.has(`${m.x},${m.y}`)) continue;
      const src = dim(m.x, m.y) ?? img;
      draw(src, 1, m.x * 16 + PARK_X, m.y * 16 + PARK_Y, m.x, m.y);
    }
    return next;
  }
}
