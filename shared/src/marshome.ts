// A crew flying home from Mars (server marsbase.ts flyHome): off its base, round Mars, across to the Earth and down to
// the sea. It is the way of a crew rocket out to Mars (planetflight.ts, marsentry.ts) flown backwards: homeOut gives that
// flight out, whose time runs the other way (homeTime), its spaceport the splashdown spot and its landing the liftoff. The
// last of it, through the air, is every capsule's (orbits.ts entryAt), over homeEntryMs.
import { LANDER_UP_MS } from './marsbase.ts';
import { MARS_ENTRY_MS } from './marsentry.ts';
import type { FlightInfo } from './missions.ts';
import { climbEnd } from './orbits.ts';

/** Flight `f` flies home from Mars. */
export const homeFromMars = (f: Pick<FlightInfo, 'marsUp' | 'endAt'>): f is { marsUp: { x: number; y: number }; endAt: number } =>
  !!f.marsUp && f.endAt !== null;
type Home = Pick<FlightInfo, 'kind' | 'launchAt' | 'endAt'>;
/** Server time `t` on flight `f` home as its flight out has it, and back. */
export const homeTime = (f: Pick<FlightInfo, 'launchAt' | 'endAt'>, t: number): number => f.launchAt + f.endAt! - t;
/** When its flight out gets to Mars: in orbit there, it goes down at once (on the shortest of test flights, sooner). */
const outArrives = (f: Home): number => Math.max(f.endAt! - LANDER_UP_MS - MARS_ENTRY_MS, f.launchAt + (f.endAt! - f.launchAt) * 0.4);
/** How long flight `f` home takes through the Earth's air to its splashdown (ms). */
export const homeEntryMs = (f: Home): number => climbEnd({ kind: f.kind, launchAt: f.launchAt, arriveAt: outArrives(f) }) - f.launchAt;
/** `t` ms into the way down of a flight out (marsentry.ts, MARS_ENTRY_MS long), as the climb home has it: backwards the
 *  way down starts under a parachute, hardly moving; the climb is quickly through that part. */
export const homeClimb = (t: number): number => (t >= MARS_ENTRY_MS || t <= 0 ? t : MARS_ENTRY_MS * (1 - (1 - t / MARS_ENTRY_MS) ** 0.75));
/** Flight `f` home as the flight out it is the reverse of. */
export function homeOut(f: FlightInfo): FlightInfo {
  const { marsUp, splash, ...rest } = f;
  return {
    ...rest,
    id: `${f.id}:out`,
    arriveAt: outArrives(f),
    leaveAt: null,
    endAt: null,
    ...(splash ? { pad: splash } : {}),
    marsLand: { ...marsUp!, at: f.endAt! - LANDER_UP_MS, down: f.endAt! },
    mirror: f.launchAt + f.endAt!,
  };
}
