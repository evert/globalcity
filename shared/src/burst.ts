// A rocket lost on its climb (docs/rockets.md): gone from the flights, its pieces still falling for a few seconds. The
// server tells everyone when, as it happens; where is where the flight was then.
import type { FlightInfo } from './missions.ts';

/** Its pieces fall this long (real ms, whatever the missions' pace). */
export const BURST_MS = 6000;

/** Flight `f`, lost at `at` (ms epoch, the server's). */
export interface BurstInfo {
  f: FlightInfo;
  at: number;
}
