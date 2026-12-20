// The Earth's magnetic latitudes, as the auroras (client aurora.ts) and the power grids that trip in a solar storm
// (server gridtrip.ts) both use them: a tilted dipole, its north pole where IGRF puts it in 2025, the south one
// opposite (docs/solar-storms.md).

const RAD = Math.PI / 180;
/** The geomagnetic north pole (IGRF, 2025); the south one is opposite. */
export const GEOMAG_POLE = { lat: 80.8, lon: -72.6 } as const;
/** Magnetic latitude of the aurora band's middle in a storm (about 67 quiet)... */
export const AURORA_BAND_MLAT = 61;
/** ...of its red glow, towards the equator... */
export const AURORA_RED_MLAT = 55;
/** ...and the least that has any of it (degrees from the magnetic equator). */
export const AURORA_FROM_MLAT = 44;

const P = [
  Math.cos(GEOMAG_POLE.lat * RAD) * Math.cos(GEOMAG_POLE.lon * RAD),
  Math.cos(GEOMAG_POLE.lat * RAD) * Math.sin(GEOMAG_POLE.lon * RAD),
  Math.sin(GEOMAG_POLE.lat * RAD),
] as const;
/** The pole as a unit vector (x towards lon 0, z north). */
export const GEOMAG_AXIS: readonly [number, number, number] = P;

/** Magnetic latitude (degrees, south negative) at `lat`, `lon`. */
export function magLat(lat: number, lon: number): number {
  const la = lat * RAD,
    lo = lon * RAD;
  const d = Math.cos(la) * Math.cos(lo) * P[0] + Math.cos(la) * Math.sin(lo) * P[1] + Math.sin(la) * P[2];
  return Math.asin(Math.max(-1, Math.min(1, d))) / RAD;
}

/** A storm trips a power grid from this magnetic latitude (either hemisphere), at full odds from GRID_TRIP_FULL_MLAT
 *  (the red glow's): the odds rise in between. */
export const GRID_TRIP_FROM_MLAT = 45;
export const GRID_TRIP_FULL_MLAT = AURORA_RED_MLAT;
/** A city's odds to trip in one storm: this much... */
export const GRID_TRIP_BASE = 0.15;
/** ...more for each tile of power line (long lines pick up more current)... */
export const GRID_TRIP_PER_LINE = 0.0015;
/** ...up to this; */
export const GRID_TRIP_MAX = 0.6;
/** times this with the city's solar watch probe in place. */
export const GRID_TRIP_WATCHED = 0.5;
/** A tripped grid is out this long (real time), then comes back by itself. */
export const GRID_TRIP_MS = 5 * 60_000;

/** A city's odds (0..1) to trip in a storm, at magnetic latitude `mlat` with `lines` tiles of power line. */
export function gridTripChance(mlat: number, lines: number, watched: boolean): number {
  const band = Math.max(0, Math.min(1, (Math.abs(mlat) - GRID_TRIP_FROM_MLAT) / (GRID_TRIP_FULL_MLAT - GRID_TRIP_FROM_MLAT)));
  if (band <= 0) return 0;
  return band * Math.min(GRID_TRIP_MAX, GRID_TRIP_BASE + GRID_TRIP_PER_LINE * lines) * (watched ? GRID_TRIP_WATCHED : 1);
}
