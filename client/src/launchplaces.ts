// The Launch panel's destinations: which there are for a mayor, and the missions to each. A place shows once its mayor
// is told of a mission there (missions.ts missionsShown): a planet not found yet isn't.
import {
  BODIES,
  BODY,
  isDeepSpaceTarget,
  isPlanetKind,
  MISSIONS,
  missionsShown,
  planetOf,
  type BodyId,
  type MissionKind,
  type SpaceProgram,
} from '@globalcity/shared';

export const PLACES = ['orbit', 'moon', 'mars', 'venus', 'deep'] as const;
export type Place = (typeof PLACES)[number];

/** Where mission k goes; null: nowhere the panel shows (the Moon's research probe). */
export function placeOf(k: MissionKind): Place | null {
  if (MISSIONS[k].earthOrbit) return 'orbit';
  if (k === 'lander') return 'moon';
  if (k === 'sunprobe' || isDeepSpaceTarget(k)) return 'deep';
  const to = isPlanetKind(k) ? planetOf(k) : null;
  return to === 'mars' || to === 'venus' ? to : null;
}
/** The body a deep space mission goes to. */
export const bodyOf = (k: MissionKind): BodyId => (isPlanetKind(k) ? planetOf(k) : 'sun');
/** The missions to `place` a mayor is told of, but the rockets to their Mars base (packed, not picked): in the order
 *  they unlock; deep space's out from the Sun, each planet's moons after it. */
export function missionsTo(place: Place, space: SpaceProgram | null): MissionKind[] {
  const out = missionsShown(space).filter((k) => placeOf(k) === place && !MISSIONS[k].moonBase);
  if (place !== 'deep') return out;
  const at = (id: BodyId): number => BODIES.findIndex((b) => b.id === id);
  const order = (k: MissionKind): number => {
    const { id, parent } = BODY[bodyOf(k)];
    return parent ? at(parent) + at(id) / 100 : at(id);
  };
  return out.sort((a, b) => order(a) - order(b));
}
/** The destinations a mayor has. */
export const placesFor = (space: SpaceProgram | null): Place[] => PLACES.filter((p) => missionsTo(p, space).length > 0);
