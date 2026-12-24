// Where a mission's craft is drawn on a flat map near the ground (shared/src/journey.ts groundLegs): a rocket climbing
// off its pad, a lander coming down on the Moon or lifting off it, a capsule under its parachutes, a Venus lander
// falling, a Mars rover's lander under its parachute. The renderer draws each where its own layer has it; this finds the same place from the flight, for the
// camera that follows one (journey.ts) and for a click on one (hits.ts).
import { ignitionOf, landersNow, type FlightInfo, type GroundLeg } from '@globalcity/shared';
import { landingOffset } from './landings.ts';
import { climbOffset, descentOffset } from './marsbaseart.ts';
import { marsLandingOffset } from './marslanding.ts';
import { launchedRocketAt } from './rockets.ts';
import { capsuleOffset } from './splashdown.ts';
import { fallOffset } from './venuslanders.ts';

/** ('marsup': a crew lander lifting off Mars) */
export type CraftLook = 'rocket' | 'lander' | 'capsule' | 'venus' | 'mars' | 'marsup';

export const lookOf = (leg: GroundLeg): CraftLook =>
  leg.world === 'mars' && leg.way === 'up'
    ? 'marsup'
    : leg.world === 'moon'
      ? 'lander'
      : leg.world === 'venus' || leg.world === 'mars'
        ? leg.world
        : leg.way === 'up'
          ? 'rocket'
          : 'capsule';

/** Where flight `f` is drawn on the flat map on its part `leg` at `now` (the server's time): the middle of it, tiles. */
export function craftAt(f: FlightInfo, leg: GroundLeg, now: number): { x: number; y: number } {
  const share = Math.max(0, Math.min(1, (now - leg.from) / Math.max(1, leg.to - leg.from)));
  if (leg.world === 'mars' && (f.kind === 'marscargo' || f.kind === 'marscrew')) {
    // (a Mars rocket's lander coming down to its 3x3, leg at its top-left tile's middle: marsbaseart.ts; its body's
    // middle about 2 tiles down that 3x3)
    const d = leg.way === 'up' ? climbOffset(share) : descentOffset(1 - share);
    return { x: leg.x + 1 + d.x, y: leg.y + 1.5 + d.y };
  }
  if (leg.world === 'mars') {
    const d = marsLandingOffset(now - leg.from);
    return { x: leg.x + d.x, y: leg.y + d.y };
  }
  if (leg.world === 'venus') {
    const d = fallOffset(share);
    return { x: leg.x + d.x, y: leg.y + d.y };
  }
  if (leg.world === 'earth') {
    if (leg.way === 'up') return launchedRocketAt(leg, now - ignitionOf(leg));
    const d = capsuleOffset(share);
    return { x: leg.x + d.x, y: leg.y + d.y };
  }
  // (off the Moon and out of the map's sight: as high as it got, till the space view has it)
  const l = landersNow([f], leg.way === 'up' ? Math.min(now, leg.to - 1) : now)[0];
  const d = l ? landingOffset(l) : { x: 0, y: 0 };
  return { x: leg.x + d.x, y: leg.y + d.y };
}
