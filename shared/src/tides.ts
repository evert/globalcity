// The tides a tidal power plant runs on (server/src/sim.ts): the equilibrium tide of the real Moon and sun. The sea
// rises and falls twice a lunar day (12 h 25 min) under the Moon, with a smaller swell twice a solar day under the
// sun; the two add up to spring tides near new and full moon and cancel to neap tides at the quarters, and a Moon at
// perigee pulls harder (the cube of its distance). A plant's turbines run on the tidal stream, the rise or fall of the
// water: strongest halfway between high and low water, nothing at slack water, about every six hours. Real coasts
// shift the times and heights (the Bay of Fundy's 16 m against a few centimetres in the Mediterranean); this is the
// same everywhere on the open sea, and lakes have none.
import { sublunarPoint, subsolarPoint } from './sun.ts';
import { moonDistanceKm } from './sky.ts';

/** The sun's pull on the tides against the Moon's at its mean distance. */
const SUN_TIDE = 0.46;
/** How fast the Moon and sun move across the sky (degrees an hour). */
const MOON_RATE = 14.492,
  SUN_RATE = 15;
const MEAN_MOON_KM = 384_400;
/** The strongest stream there is: spring tides with the Moon at perigee (356,500 km). */
const MAX_STREAM = 2 * ((MEAN_MOON_KM / 356_500) ** 3 * MOON_RATE + SUN_TIDE * SUN_RATE);

/** The tidal stream at a place (degrees) at time `ms`, as a share 0..1 of the strongest there is. */
export function tideShare(lat: number, lon: number, ms: number): number {
  void lat; // (the semidiurnal tide: the same at every latitude, near enough)
  const m = sublunarPoint(ms),
    s = subsolarPoint(ms);
  const RAD = Math.PI / 180;
  const pull = (MEAN_MOON_KM / moonDistanceKm(ms)) ** 3;
  // the height goes as pull cos 2Hm + SUN_TIDE cos 2Hs (H: the hour angle); the stream as how fast it changes
  const hm = (lon - m.lon) * RAD,
    hs = (lon - s.lon) * RAD;
  const stream = 2 * (pull * MOON_RATE * Math.sin(2 * hm) + SUN_TIDE * SUN_RATE * Math.sin(2 * hs));
  return Math.min(1, Math.abs(stream) / MAX_STREAM);
}
