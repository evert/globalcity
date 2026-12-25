// The repair depots' robot crews (shared/src/depot.ts): the server sends each leg as it starts, and everyone sees the
// same drive from it and the clock: out of its bay, along its path tile by tile, then at work where it stops (its
// arm down, sparks flying) till its next leg; home into its bay, where the renderer draws it parked while it isn't out
// (out()). Sprites from art/prototype/mars/depot.py (crew.png), upright, as small craft are. Drawn only zoomed in and
// in view, a sprite a crew; nothing is made per frame.
import type { Hits } from './hits.ts';
import { DEPOT_BAYS_PX, crewLegMs, crewNow, type CrewLeg } from '@globalcity/shared';

/** Its sprites' name among the custom images (custom.ts: /assets/buildings/crew.png). */
export const CREW_IMAGE = 'crew';
/** A crew's frames in crew.png: east, west, then the same working; its size (art px) and its middle. */
const W = 11,
  H = 9,
  MID_X = 5.5,
  MID_Y = 4.5;
/** Its tool's tip, working, facing east (art px from its middle): where the sparks fly. */
const TOOL = { x: 5, y: 3 };
/** A leg whose next never came (the connection was lost) is dropped this long after it ended (ms). */
const LATE_MS = 20_000;
/** Below this many device px a tile the crews aren't drawn (too small to see), nor parked. */
export const CREW_MIN_TILE = 12;
/** The sparks change this often (ms). */
const SPARK_MS = 90;

/** The way to the screen: device px of a point on the map (tiles), or null when it's off it. */
export type ToScreen = (tx: number, ty: number) => { x: number; y: number } | null;

export class CrewLayer {
  private legs = new Map<number, CrewLeg>();
  /** server clock less ours (ms) */
  private offset = 0;

  /** Legs started (`all`: these are all there are). */
  set(legs: readonly CrewLeg[], serverNow: number, all = false): void {
    this.offset = serverNow - Date.now();
    if (all) this.legs.clear();
    for (const l of legs) this.legs.set(l.id, l);
  }
  get any(): boolean {
    return this.legs.size > 0;
  }
  now(): number {
    return Date.now() + this.offset;
  }
  private over(l: CrewLeg, now: number): boolean {
    return (l.home && crewNow(l, now).done) || now > l.at + crewLegMs(l) + LATE_MS;
  }
  /** Is crew `bay` of the depot whose top left is (x, y) out of its bay? */
  out(x: number, y: number, bay: number, now = this.now()): boolean {
    for (const l of this.legs.values()) if (l.depot[0] === x && l.depot[1] === y && l.bay === bay && !this.over(l, now)) return true;
    return false;
  }

  /** The crews out, those in view (`to` says where on the screen; `art`: device px an art px): ms till one looks
   *  different (0: every frame; Infinity: none in view). */
  draw(g: CanvasRenderingContext2D, img: CanvasImageSource, to: ToScreen, art: number, hits?: Hits): number {
    const now = this.now();
    let next = Infinity;
    for (const [id, l] of this.legs) {
      if (this.over(l, now)) {
        this.legs.delete(id);
        continue;
      }
      if (now < l.at) continue;
      const c = crewNow(l, now);
      if (c.done) continue;
      const at = to(c.x, c.y);
      if (!at) continue;
      const frame = (c.dir === 3 ? 1 : 0) + (c.working ? 2 : 0);
      drawCrew(g, img, frame, at.x, at.y, art);
      // (a click on it: its depot's)
      hits?.around('tile', null, at.x, at.y, MID_X * art, l.depot[0], l.depot[1]);
      if (c.working) {
        sparks(g, at.x, at.y, art, c.dir === 3 ? -1 : 1, Math.floor(now / SPARK_MS) + id);
        next = Math.min(next, SPARK_MS - (now % SPARK_MS));
      } else next = 0;
    }
    return next;
  }
}

/** A crew's frame with its middle at (x, y) (device px). */
export function drawCrew(g: CanvasRenderingContext2D, img: CanvasImageSource, frame: number, x: number, y: number, art: number): void {
  g.drawImage(img, frame * W, 0, W, H, Math.round(x - MID_X * art), Math.round(y - MID_Y * art), Math.round(W * art), Math.round(H * art));
}
/** The crews parked in a depot's bays (those not out), over its picture at (x0, y0) (device px of its top left). */
export function drawParked(g: CanvasRenderingContext2D, img: CanvasImageSource, x0: number, y0: number, art: number, out: (bay: number) => boolean): void {
  for (let bay = 0; bay < DEPOT_BAYS_PX.length; bay++) {
    if (out(bay)) continue;
    const b = DEPOT_BAYS_PX[bay];
    drawCrew(g, img, 0, x0 + b.x * art, y0 + b.y * art, art);
  }
}
/** A few sparks at the tool, yellow and white, a new pattern each `seed`. */
function sparks(g: CanvasRenderingContext2D, x: number, y: number, art: number, face: number, seed: number): void {
  const s = Math.max(1, Math.round(art));
  const tx = x + face * TOOL.x * art,
    ty = y + TOOL.y * art;
  let h = (seed * 2654435761) >>> 0;
  for (let k = 0; k < 4; k++) {
    h = (h * 1103515245 + 12345) >>> 0;
    const dx = ((h >>> 8) % 5) - 2,
      dy = -((h >>> 16) % 4);
    g.fillStyle = k % 2 ? '#ffffff' : '#ffff00';
    g.fillRect(Math.round(tx + dx * art), Math.round(ty + dy * art), s, s);
  }
}
