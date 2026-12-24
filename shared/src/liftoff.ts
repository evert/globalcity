// A rocket's climb off its pad, the one both views go by: the flat map draws it rising off the spaceport till it is out
// of sight (client rockets.ts), the space view where it is over the ground (orbits.ts, flightplan.ts). It stands on the
// pad with its engines lit, goes straight up, over its pad still, till it has left the flat map, and then bends over and
// away into its orbit. The first of it takes as long at any MISSION_SPEED (LIFTOFF_MS, real time); the rest is the
// flight's own pace.

/** A rocket's engines are lit this long before it rises, then it rises this long until out of the flat map's sight. */
export const PAD_IGNITE_MS = 5_000;
export const PAD_ASCENT_MS = 18_000;
export const LIFTOFF_MS = PAD_IGNITE_MS + PAD_ASCENT_MS;
/** Before that, from the press of Launch, it stands on the pad this long venting, counting down (the server's
 *  `countdownMs`): a flight's launchAt is its ignition, this long after it was launched. */
export const PAD_COUNTDOWN_MS = 30_000;
/** The climb to orbit takes this long at the least, so that there is time to bend over after that... */
export const CLIMB_LEAST_MS = 1.6 * LIFTOFF_MS;
/** ...and a whole flight from the Earth this long, however fast missions fly (the server's `liftoffMs`). */
export const FLIGHT_LEAST_MS = 2 * LIFTOFF_MS;
/** A launch that fails does so no sooner than this: still climbing, but past the flat map's sight, and the camera
 *  following it up in the space view already. */
export const FAIL_LEAST_MS = 1.3 * LIFTOFF_MS;

/** How long the climb of a flight of `span` ms takes (ms), by the timeline `share` of it. */
export const climbMs = (span: number, share: number): number => Math.max(span * share, Math.min(CLIMB_LEAST_MS, span * 0.8));
/** When a rocket whose climb takes `climb` ms is out of the flat map's sight (ms after ignition): LIFTOFF_MS, less only in
 *  a flight shorter than any the server makes. */
export const liftoffMs = (climb: number): number => Math.min(LIFTOFF_MS, climb / 1.6);

/** How far up out of the flat map's sight a rocket is `t` ms after ignition (0 on its pad, 1 gone), speeding up. */
export const liftoffShare = (t: number): number => Math.max(0, Math.min(1, (t - PAD_IGNITE_MS) / PAD_ASCENT_MS)) ** 2;

/** Where a rocket is `t` ms after ignition on a climb of `climb` ms to an orbit `alt` km up: its height (km), and the
 *  share of the climb's way round the Earth it has gone (0 while it is over its pad; at the end going as fast as a
 *  steady pull over the whole climb would have it). */
export function climbAt(t: number, climb: number, alt: number): { km: number; along: number } {
  const k = liftoffMs(climb) / LIFTOFF_MS,
    rest = climb / k - LIFTOFF_MS;
  // (as high as it is as it leaves the flat map, for it to go on up from there no faster and no slower)
  const high = alt / (1 + (2 * rest) / (3 * PAD_ASCENT_MS));
  t /= k;
  if (t <= LIFTOFF_MS) return { km: high * liftoffShare(t), along: 0 };
  const u = Math.min(1, (t - LIFTOFF_MS) / rest);
  return { km: high + (alt - high) * (1 - (1 - u) ** 3), along: u * u * (3 - 2 * u) - (2 * rest * u * u * (1 - u)) / (rest + LIFTOFF_MS) };
}

/** A lander lifting off, seen from its engines lighting till it's gone from sight. */
export const LANDER_UP_MS = 14_000;
