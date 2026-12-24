// Where a flight goes from and to (missions.ts FlightInfo): on a world, or round a body. Nothing else says which way a
// flight goes: whether it is a crew going home, a lander hopping to another base or a probe on its way out is read off
// its two places.
import type { BodyId } from './solar.ts';
import type { WorldId } from './worlds.ts';

export interface Spot {
  x: number;
  y: number;
}
/** On a world: a spaceport's middle tile, a lander's top-left tile, a capsule's at sea; `at` absent while not known (no
 *  plot picked yet, a base from before it was kept). */
export interface Landfall {
  on: WorldId;
  at?: Spot;
}
/** Round a body, to stay there or till it is sent down. */
export interface Orbit {
  round: BodyId;
}
export type FlightPlace = Landfall | Orbit;

export const onGround = (p: FlightPlace): p is Landfall => 'on' in p;
export const bodyOf = (p: FlightPlace): BodyId => (onGround(p) ? p.on : p.round);
/** The spot of place `p` on world `w`; undefined: elsewhere, or not known. */
export const spotOn = (p: FlightPlace | undefined, w: WorldId): Spot | undefined => (p && onGround(p) && p.on === w ? p.at : undefined);

/** A flight's places: `back` where it comes down after its stay (crew in orbit). */
export interface Trip {
  from: FlightPlace;
  to: FlightPlace;
  back?: FlightPlace;
}
/** Its city's spaceport, for one from the Earth, and where it splashes down; undefined: neither, or not known. */
export const padOf = (f: Trip): Spot | undefined => spotOn(f.from, 'earth');
export const splashOf = (f: Trip): Spot | undefined => spotOn(f.back ?? f.to, 'earth');
/** Is it on its way home: from another world down to the Earth? */
export const homeward = (f: Trip): boolean => bodyOf(f.from) !== 'earth' && onGround(f.to) && f.to.on === 'earth';
/** Does it go from one spot to another on the same world? */
export const hops = (f: Trip): boolean => onGround(f.from) && onGround(f.to) && f.from.on === f.to.on;
