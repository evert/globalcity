// The fire helicopters (venus.ts: a city's fourth Venus lander lets it build bases for them, with one each). The server sends them
// out (server/src/firehelis.ts) and puts the fires out; it tells everyone a leg as it starts, and the client flies it
// from that and the clock (client/src/firehelis.ts).
import { TICK_MS } from './constants.ts';

/** Where one stands at its base (the 'helibase' building): the middle of its rotor, in pixels from the top left (the
 *  base's art: art/prototype/venus/helibase). */
export const HELIPAD_PX = { x: 29, y: 27 };
/** The same, in tiles on the map, for the base whose centre tile (the second of its second row) is (x, y). */
export const helipadAt = (x: number, y: number): { x: number; y: number } => ({ x: x - 1 + (HELIPAD_PX.x + 0.5) / 16, y: y - 1 + (HELIPAD_PX.y + 0.5) / 16 });

/** How fast they fly (tiles a second): no hurry, a little over the airport's (1.5). */
export const FIRE_HELI_SPEED = 2;
/** Up off the pad, or down onto it (seconds). */
export const FIRE_HELI_LIFT_S = 1;
/** Over a fire before it's out (seconds), at least: it is out at the next step of the simulation. */
export const FIRE_HELI_DOUSE_S = 8;
/** What it puts out: the tile it's over and those beside it (tiles from there). */
export const FIRE_HELI_SPOT: readonly (readonly [number, number])[] = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** One leg of a helicopter's flight: from where it was to over a fire, or home. Places are tiles on the map. */
export interface HeliLeg {
  id: number;
  /** its base's centre tile (helipadAt) */
  base: [number, number];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** when it started (server clock, ms) */
  at: number;
  /** how long it flies (ms), the lift off the pad and the landing with it */
  fly: number;
  /** how long till the server sends the next leg (ms): it hovers over the fire till then */
  till: number;
  /** it starts from its pad */
  up?: boolean;
  /** it lands on its pad, and stays there */
  home?: boolean;
}

/** How long a leg of `dist` tiles flies, in seconds. */
export const heliFlyS = (dist: number, lifts: number): number => dist / FIRE_HELI_SPEED + lifts * FIRE_HELI_LIFT_S;
/** The simulation's steps till a leg is done. */
export const heliSteps = (flyS: number, home: boolean): number => Math.max(1, Math.ceil((flyS + (home ? 0 : FIRE_HELI_DOUSE_S)) / (TICK_MS / 1000)));

export interface HeliNow {
  x: number;
  y: number;
  /** how high: 0 on the pad, 1 flying */
  up: number;
  /** how long it has hovered over its fire (ms; 0: it isn't there) */
  over: number;
  done: boolean;
}
/** Where a helicopter on this leg is at `now` (server clock, ms). */
export function heliNow(leg: HeliLeg, now: number): HeliNow {
  const t = Math.max(0, now - leg.at),
    dx = leg.x1 - leg.x0,
    dy = leg.y1 - leg.y0,
    dist = Math.hypot(dx, dy);
  // (a server with shorter steps flies as much faster, the lifts too)
  const lifts = (leg.up ? 1 : 0) + (leg.home ? 1 : 0),
    lift = lifts ? (leg.fly * FIRE_HELI_LIFT_S) / heliFlyS(dist, lifts) : 0;
  const start = leg.up ? lift : 0,
    end = leg.fly - (leg.home ? lift : 0);
  const k = end > start ? Math.min(1, Math.max(0, (t - start) / (end - start))) : 1;
  const up = leg.up && t < start ? t / lift : leg.home && t > end ? Math.max(0, 1 - (t - end) / lift) : 1;
  return {
    x: leg.x0 + dx * k,
    y: leg.y0 + dy * k,
    up,
    over: leg.home ? 0 : Math.max(0, t - leg.fly),
    done: !!leg.home && t >= leg.fly,
  };
}
