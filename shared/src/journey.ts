// A flight followed all the way (docs/rockets.md): which view shows it at any time. It starts and ends on a world's
// flat map, where the map draws it: lifting off from its city's spaceport, coming down to the sea under its parachutes,
// coming down to its base on the Moon or lifting off from it, or to its spot on Venus or on Mars. The rest of the way it is in space. The client's journey.ts moves the camera over from one to the other by this.
import { CHUNK } from './constants.ts';
import { landerDown, landerUp, type MoonBaseInfo } from './lunar.ts';
import { LIFTOFF_MS, PAD_COUNTDOWN_MS } from './liftoff.ts';
import type { FlightInfo } from './missions.ts';
import { LANDER_UP_MS } from './marsbase.ts';
import { homeward, padOf, spotOn } from './places.ts';
import { capsuleDown } from './splash.ts';
import { DROP_FALL_MS } from './venusdrop.ts';

/** A part of a flight that a flat map shows: whose, going up or coming down, where (tiles: a rocket's, its spaceport's
 *  middle tile; else the middle of where it stands or floats), and from when till when (ms epoch, the server's: up, out of
 *  sight; down, on the ground, where it then stays). */
export interface GroundLeg {
  world: 'earth' | 'moon' | 'venus' | 'mars';
  way: 'up' | 'down';
  x: number;
  y: number;
  from: number;
  to: number;
}
/** A rocket's climb off its pad (an Earth leg up): its ignition, after the countdown its leg starts with. */
export const ignitionOf = (leg: Pick<GroundLeg, 'to'>): number => leg.to - LIFTOFF_MS;

/** Flight `f`'s parts on the flat maps, in order. */
export function groundLegs(f: FlightInfo): GroundLeg[] {
  const { drop } = f;
  if (drop) return [{ world: 'venus', way: 'down', x: drop.x, y: drop.y, from: drop.at - DROP_FALL_MS, to: drop.at }];
  // (a Mars rover: its landing, as the Mars map shows it)
  const mars = f.marsLand;
  if (mars) return [{ world: 'mars', way: 'down', x: mars.x + 0.5, y: mars.y + 0.5, from: mars.at, to: mars.down }];
  const out: GroundLeg[] = [];
  const mars0 = spotOn(f.from, 'mars'),
    pad = padOf(f);
  if (mars0) out.push({ world: 'mars', way: 'up', x: mars0.x + 0.5, y: mars0.y + 0.5, from: f.launchAt, to: f.launchAt + LANDER_UP_MS });
  // (from its countdown on the pad, before its ignition at launchAt)
  if (pad) out.push({ world: 'earth', way: 'up', ...pad, from: f.launchAt - PAD_COUNTDOWN_MS, to: f.launchAt + LIFTOFF_MS });
  // (a lander stands on two tiles by two, a capsule floats on one)
  const up = landerUp(f);
  if (up) out.push({ world: 'moon', way: 'up', x: up.x + 1, y: up.y + 1, from: up.from, to: up.at });
  const down = landerDown(f);
  if (down) out.push({ world: 'moon', way: 'down', x: down.x + 1, y: down.y + 1, from: down.from, to: down.at });
  const sea = capsuleDown(f);
  if (sea) out.push({ world: 'earth', way: 'down', x: sea.x + 0.5, y: sea.y + 0.5, from: sea.opens, to: sea.at });
  return out;
}

/** The part of flight `f` a flat map shows at `now`, or null: it's in space. (Down, it stays: that part doesn't end.) */
export function groundLegAt(f: FlightInfo, now: number): GroundLeg | null {
  return groundLegs(f).find((l) => now >= l.from && (l.way === 'down' || now < l.to)) ?? null;
}

/** The next part of flight `f` a flat map will show after `now`, or null: it stays in space (or burns up there). */
export function nextGroundLeg(f: FlightInfo, now: number): GroundLeg | null {
  return groundLegs(f).find((l) => now < l.from) ?? null;
}

/** Where flight `f`, as last heard of and gone from the list at `now`, came down: the place it was coming down to, or
 *  for a base's first lander (it waits in lunar orbit and touches down at once when its mayor picks a plot) the middle
 *  of that plot; null for one that didn't come down (lost, or its stay in space over). */
export function cameDownAt(f: FlightInfo, bases: readonly Pick<MoonBaseInfo, 'ownerId' | 'cx' | 'cy'>[], now: number): GroundLeg | null {
  const leg = groundLegAt(f, now);
  if (leg?.way === 'down') return leg;
  if (f.kind !== 'lander' || homeward(f) || spotOn(f.to, 'moon') || f.ownerId === null) return null;
  const b = bases.find((x) => x.ownerId === f.ownerId);
  if (!b || b.cx === null || b.cy === null) return null;
  return { world: 'moon', way: 'down', x: (b.cx + 0.5) * CHUNK, y: (b.cy + 0.5) * CHUNK, from: now, to: now };
}
