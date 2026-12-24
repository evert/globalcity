// When a flight between any two places (places.ts) is where: off the flat map it lifts off from, in orbit, out of it, and
// back over a map; route.ts has the way itself.
import { CLIMB_LEAST_MS, LANDER_UP_MS, LIFTOFF_MS } from './liftoff.ts';
import { bodyOf, hops, onGround, type FlightPlace, type Trip } from './places.ts';
import type { BodyId } from './solar.ts';

/** How long a world's flat map shows a craft lift off (ms, real time), and come down. */
const MAP_UP_MS: Partial<Record<BodyId, number>> = { earth: LIFTOFF_MS };
export const mapUpMs = (id: BodyId): number => MAP_UP_MS[id] ?? LANDER_UP_MS;
const MAP_DOWN_MS = 30_000;
/** From there into orbit, and out of it down to there (ms). */
const RISE_MS = 15_000,
  SINK_MS = 15_000;
/** The Earth's way down (orbits.ts entryAt) takes this share of a flight, as a climb from there does, or the least. */
const EARTH_DOWN = 10 / (30 * 24 * 60);
/** The ends take no more than this share of a flight between them, however short. */
const ENDS_MOST = 0.6;

/** Does flight `f` go from the ground of the Earth or the Moon to the other's, as the lander's missions (lunar.ts)? */
export function moonRun(f: Trip): boolean {
  const a = bodyOf(f.from),
    b = bodyOf(f.to);
  return onGround(f.from) && onGround(f.to) && ((a === 'earth' && b === 'moon') || (a === 'moon' && b === 'earth'));
}
/** Does flight `f` go by planRoute? All but those with a way of their own, tuned to their craft: up from the Earth to an
 *  orbit, there or round another world (orbits.ts, planetflight.ts). */
export const byRoute = (f: Trip): boolean => !(bodyOf(f.from) === 'earth' && !onGround(f.to));

/** When a flight of `span` ms is out of the flat map's sight, and in orbit, and when it leaves it to come down and is
 *  back in a map's sight (ms after its liftoff). A short one is quicker about it, once off the map. */
export function endsOf(from: FlightPlace, to: FlightPlace, span: number): { map: number; up: number; down: number; mapDown: number } {
  const map = onGround(from) ? Math.min(mapUpMs(from.on), span * 0.3) : 0,
    rise = onGround(from) ? RISE_MS : 0,
    down = !onGround(to) ? 0 : to.on === 'earth' ? Math.max(span * EARTH_DOWN, CLIMB_LEAST_MS) : SINK_MS + MAP_DOWN_MS,
    k = Math.min(1, (span * ENDS_MOST - map) / Math.max(1, rise + down));
  return { map, up: map + rise * k, down: down * k, mapDown: (down * k * MAP_DOWN_MS) / (MAP_DOWN_MS + SINK_MS) };
}
type Span = Trip & { launchAt: number; arriveAt: number };
/** When flight `f`, by planRoute, is up in orbit (ms epoch). */
export const routeUpAt = (f: Span): number => (hops(f) ? (f.launchAt + f.arriveAt) / 2 : f.launchAt + endsOf(f.from, f.to, f.arriveAt - f.launchAt).up);
/** How long the last of the way to the Earth takes, through its air (ms). */
export const earthEntryMs = (f: Span): number => endsOf(f.from, f.to, f.arriveAt - f.launchAt).down;
