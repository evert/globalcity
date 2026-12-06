// Roundabouts: a ring of 8 road tiles round a tile that isn't a road, with a road out of the middle of 3 or 4 of its
// sides and no other road touching the ring, is drawn as a roundabout (art/prototype/roads/roundabout.py). It is only
// a look: to the game they stay the roads they are, so a roundabout comes and goes with the roads that make it. With
// bike lanes (all 8 ring roads in one bike-lane set) the ring has a lane on its outside.
import { ROUNDABOUT_BASE, LOMASK, ZONEBIT, isRoad, isRail, isWire, isWater, isCustomTile, isLevelCrossing, roadSetOf, type RoadSet } from './tiles.ts';
import { roadPiece } from './animation.ts';

export interface Roundabout {
  /** the road set its art is drawn in (0 plain; a bike-lane set when all 8 ring roads are in it) */
  set: RoadSet;
  /** the sides with a road out: N 1, E 2, S 4, W 8 */
  exits: number;
}

type Get = (x: number, y: number) => number | undefined;

/** The ring round the middle tile, and the art slot of each (roundabout.py: corners 0-3, sides 5-12 by exit). */
const RING: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
];
const EXITS: readonly (readonly [number, number, number])[] = [
  [0, -2, 1],
  [2, 0, 2],
  [0, 2, 4],
  [-2, 0, 8],
];
/** Outside the ring beside its corners: a road here would join the ring somewhere else than an exit. */
const BESIDE: readonly (readonly [number, number])[] = [
  [-2, -1],
  [-1, -2],
  [1, -2],
  [2, -1],
  [2, 1],
  [1, 2],
  [-1, 2],
  [-2, 1],
];

/** A road a car can drive onto the ring from (a level crossing too). */
const roadish = (v: number): boolean => isRoad(v) || isLevelCrossing(v);
/** The road set of a tile that can be part of the ring (a plain road piece: no bridge, no power line crossing), or -1. */
const ringSet = (v: number): number => {
  if (!isRoad(v)) return -1;
  const p = roadPiece(v & LOMASK);
  return p !== null && p >= 2 && p <= 12 ? roadSetOf(v & LOMASK) : -1;
};
/** Can the tile be a roundabout's middle: land with nothing built on it that roads would cut through. */
const middle = (v: number): boolean => !isRoad(v) && !isRail(v) && !isWire(v) && !isWater(v) && !(v & ZONEBIT) && !isCustomTile(v);

/** The roundabout whose middle is (cx, cy), or null. Tiles not loaded count as no road. */
export function roundaboutAt(get: Get, cx: number, cy: number): Roundabout | null {
  const c = get(cx, cy);
  if (c === undefined || !middle(c)) return null;
  let set = -1,
    mixed = false;
  for (const [dx, dy] of RING) {
    const v = get(cx + dx, cy + dy);
    const s = v === undefined ? -1 : ringSet(v);
    if (s < 0) return null;
    if (set < 0) set = s;
    else if (s !== set) mixed = true;
  }
  let exits = 0,
    n = 0;
  for (const [dx, dy, bit] of EXITS) {
    const v = get(cx + dx, cy + dy);
    if (v !== undefined && roadish(v)) {
      exits |= bit;
      n++;
    }
  }
  if (n < 3) return null;
  for (const [dx, dy] of BESIDE) {
    const v = get(cx + dx, cy + dy);
    if (v !== undefined && roadish(v)) return null;
  }
  return { set: (mixed ? 0 : set) as RoadSet, exits };
}

/** The art kind for the tile at (dx, dy) (-1..1 each) of roundabout `r`. */
export function roundaboutArt(r: Roundabout, dx: number, dy: number): number {
  let slot: number;
  if (dx === 0 && dy === 0) slot = 4;
  else if (dx !== 0 && dy !== 0) slot = dy < 0 ? (dx < 0 ? 0 : 1) : dx > 0 ? 2 : 3;
  else {
    const side = dy < 0 ? 0 : dx > 0 ? 1 : dy > 0 ? 2 : 3; // N E S W
    slot = 5 + side * 2 + (r.exits & (1 << side) ? 1 : 0);
  }
  return ROUNDABOUT_BASE + r.set * 16 + slot;
}

/** The roundabout art to draw for world tile (x, y) in place of its own, or null when it isn't part of one. */
export function roundaboutTile(get: Get, x: number, y: number): number | null {
  const v = get(x, y);
  if (v === undefined) return null;
  if (ringSet(v) >= 0) {
    for (const [dx, dy] of RING) {
      const r = roundaboutAt(get, x - dx, y - dy);
      if (r) return roundaboutArt(r, dx, dy);
    }
    return null;
  }
  const r = middle(v) ? roundaboutAt(get, x, y) : null;
  return r ? roundaboutArt(r, 0, 0) : null;
}

/** What about a tile can make or break a roundabout (the renderer redraws round a tile when this changes; traffic on
 *  a road doesn't change it): 0 nothing, 1 a possible middle, 2 a road that can't be in a ring, 3 + set a ring road. */
export function roundaboutClass(v: number): number {
  const s = ringSet(v);
  if (s >= 0) return 3 + s;
  if (roadish(v)) return 2;
  return middle(v) ? 1 : 0;
}

/** How far (Chebyshev) from a tile its roundabout class can change other tiles' art: a ring tile's middle is 1 away,
 *  that middle's farthest checked tile 2 more. */
export const ROUNDABOUT_REACH = 3;
