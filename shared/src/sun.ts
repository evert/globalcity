// The real sun over the game's Earth (and the Moon and Mars, worlds.ts). The world map is equirectangular (tile x -> longitude, y -> latitude),
// so day and night follow the actual time: night falls on each city when it is night there. Cosmetic only;
// the simulation does not depend on it. Accuracy (about a degree, a few minutes of time) is plenty for shading.
import { WORLD_W, WORLD_H } from './constants.ts';
import type { WorldId } from './worlds.ts';

const RAD = Math.PI / 180;

/** Latitude/longitude (degrees) where the sun is straight overhead at time `ms` (Unix ms). */
export function subsolarPoint(ms: number): { lat: number; lon: number } {
  const d = ms / 86_400_000 + 2440587.5 - 2451545.0; // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * RAD; // mean anomaly
  const q = 280.459 + 0.98564736 * d; // mean longitude
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD; // ecliptic longitude
  const e = (23.439 - 0.00000036 * d) * RAD; // obliquity
  const decl = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / RAD;
  const gmst = 280.46061837 + 360.98564736629 * d; // Greenwich sidereal time, degrees
  const lon = ((((ra - gmst) % 360) + 540) % 360) - 180;
  return { lat: decl / RAD, lon };
}

/**
 * Where the sun is overhead on the Moon (selenographic degrees). The Moon keeps one face to the Earth, so the sun's
 * place follows the phase: overhead on the far side at new moon (longitude 180), on the near side at full moon (0),
 * on the eastern limb at first quarter (90). One lunar day is a synodic month, 29.5 days. The Moon's elongation from
 * the sun with its biggest periodic terms (Meeus, ch. 47-48) is within half a degree; libration is left out. The sun
 * stays within 1.5 degrees of the lunar equator.
 */
export function lunarSubsolarPoint(ms: number): { lat: number; lon: number } {
  const T = (ms / 86_400_000 + 2440587.5 - 2451545.0) / 36525; // Julian centuries since J2000.0
  const D = (297.8501921 + 445267.1114034 * T) * RAD, // mean elongation
    M = (357.5291092 + 35999.0502909 * T) * RAD, // the sun's mean anomaly
    Mp = (134.9633964 + 477198.8675055 * T) * RAD, // the Moon's mean anomaly
    F = (93.272095 + 483202.0175233 * T) * RAD; // argument of latitude
  const elong = D / RAD + 6.289 * Math.sin(Mp) - 2.1 * Math.sin(M) + 1.274 * Math.sin(2 * D - Mp) + 0.658 * Math.sin(2 * D);
  const lon = ((((180 - elong) % 360) + 540) % 360) - 180;
  return { lat: 1.54 * Math.sin(F), lon };
}

/** TT - UTC (seconds) at Unix time `ms`: 32.184 s plus the leap seconds (TAI - UTC) since 1999. */
function ttMinusUtc(ms: number): number {
  const leaps: [number, number][] = [
    [Date.UTC(2017, 0, 1), 37],
    [Date.UTC(2015, 6, 1), 36],
    [Date.UTC(2012, 6, 1), 35],
    [Date.UTC(2009, 0, 1), 34],
    [Date.UTC(2006, 0, 1), 33],
  ];
  for (const [t, n] of leaps) if (ms >= t) return 32.184 + n;
  return 32.184 + 32;
}

/** One Martian solar day (a sol, 24 h 39 m 35 s), in Earth days. */
export const MARS_SOL_DAYS = 1.0274912517;

/**
 * Mars' place round the sun and its clock at time `ms`, after the NASA GISS Mars24 algorithm (Allison and McEwen
 * 2000, as revised; https://www.giss.nasa.gov/tools/mars24/help/algorithm.html): the areocentric solar longitude Ls
 * (the season: 0 the northern spring equinox, 90 northern summer), the equation of centre, the equation of time
 * (degrees) and the mean solar time at the prime meridian (MST, hours).
 */
export function marsClock(ms: number): { ls: number; eot: number; mst: number; nuM: number } {
  const jdTT = ms / 86_400_000 + 2440587.5 + ttMinusUtc(ms) / 86400;
  const d = jdTT - 2451545.0; // days since J2000.0 (TT)
  const M = (19.3871 + 0.52402073 * d) * RAD; // mean anomaly
  const aFMS = 270.3871 + 0.524038496 * d; // the fictitious mean sun
  const A = [0.0071, 0.0057, 0.0039, 0.0037, 0.0021, 0.002, 0.0018],
    tau = [2.2353, 2.7543, 1.1177, 15.7866, 2.1354, 2.4694, 32.8493],
    phi = [49.409, 168.173, 191.837, 21.736, 15.704, 95.528, 49.095];
  let pbs = 0; // the planets' perturbations
  for (let i = 0; i < 7; i++) pbs += A[i] * Math.cos(((0.985626 * d) / tau[i] + phi[i]) * RAD);
  const nuM = (10.691 + 3.0e-7 * d) * Math.sin(M) + 0.623 * Math.sin(2 * M) + 0.05 * Math.sin(3 * M) + 0.005 * Math.sin(4 * M) + 0.0005 * Math.sin(5 * M) + pbs;
  const ls = (((aFMS + nuM) % 360) + 360) % 360;
  const L = ls * RAD;
  const eot = 2.861 * Math.sin(2 * L) - 0.071 * Math.sin(4 * L) + 0.002 * Math.sin(6 * L) - nuM;
  const mst = (((24 * ((jdTT - 2451549.5) / MARS_SOL_DAYS + 44796.0 - 0.0009626)) % 24) + 24) % 24;
  return { ls, eot, mst, nuM };
}

/**
 * Where the sun is overhead on Mars at time `ms` (degrees: latitude, longitude east from -180 to 180), by the Mars24
 * algorithm (marsClock): the subsolar longitude is the prime meridian's true solar time turned into an angle, its
 * latitude the declination from Mars' tilt of 25.19 degrees and the season. Within a few hundredths of a degree of
 * Mars24 (planetographic latitude, which differs from the map's planetocentric by under a third of a degree).
 */
export function marsSubsolarPoint(ms: number): { lat: number; lon: number } {
  const c = marsClock(ms);
  const west = c.mst * 15 + c.eot + 180; // Mars24's subsolar longitude, degrees west
  const lon = (((-west % 360) + 540) % 360) - 180;
  const L = c.ls * RAD;
  return { lat: Math.asin(0.42565 * Math.sin(L)) / RAD + 0.25 * Math.sin(L), lon };
}

/**
 * Latitude/longitude (degrees) on the Earth where the Moon is straight overhead at time `ms`: its ecliptic place
 * with the largest periodic terms (Meeus, ch. 47; about half a degree), turned to the equator and the Earth's turn.
 */
export function sublunarPoint(ms: number): { lat: number; lon: number } {
  const m = moonEquatorial(ms);
  return { lat: m.dec, lon: ((((m.ra - gmstDeg(ms)) % 360) + 540) % 360) - 180 };
}

/** Greenwich mean sidereal time at `ms`, degrees: how far the Earth has turned under the stars. */
export const gmstDeg = (ms: number): number => 280.46061837 + 360.98564736629 * (ms / 86_400_000 + 2440587.5 - 2451545.0);

/** The Moon's place in the sky seen from the Earth's centre (right ascension and declination, degrees, of date). */
export function moonEquatorial(ms: number): { ra: number; dec: number } {
  const d = ms / 86_400_000 + 2440587.5 - 2451545.0; // days since J2000.0
  const Lp = 218.3165 + 13.17639648 * d, // mean longitude
    D = (297.8502 + 12.19074912 * d) * RAD, // mean elongation
    M = (357.5291 + 0.98560028 * d) * RAD, // the sun's mean anomaly
    Mp = (134.9634 + 13.06499295 * d) * RAD, // the Moon's mean anomaly
    F = (93.272 + 13.2293505 * d) * RAD; // argument of latitude
  const lambda = (Lp + 6.289 * Math.sin(Mp) + 1.274 * Math.sin(2 * D - Mp) + 0.658 * Math.sin(2 * D) - 0.186 * Math.sin(M) + 0.214 * Math.sin(2 * Mp)) * RAD;
  const beta = (5.128 * Math.sin(F) + 0.281 * Math.sin(Mp + F) + 0.278 * Math.sin(Mp - F)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const dec = Math.asin(Math.sin(beta) * Math.cos(e) + Math.cos(beta) * Math.sin(e) * Math.sin(lambda));
  const ra = Math.atan2(Math.sin(lambda) * Math.cos(e) - Math.tan(beta) * Math.sin(e), Math.cos(lambda)) / RAD;
  return { ra, dec: dec / RAD };
}

/** A direction in the sky (right ascension and declination, degrees) as a unit vector: the same axes as a place on
 *  a world (x towards longitude 90, y north, z longitude 0), with right ascension for longitude. */
export function skyUnit(ra: number, dec: number): [number, number, number] {
  const a = ra * RAD,
    d = dec * RAD;
  return [Math.cos(d) * Math.sin(a), Math.sin(d), Math.cos(d) * Math.cos(a)];
}

/**
 * The sky as it stands over a world at `ms`: a 3x3 matrix (rows) that turns a sky direction (skyUnit) into that
 * world's own axes, so the stars can be drawn behind its globe. The Earth turns under the stars by its sidereal
 * time. The Moon keeps its near side (longitude 0) towards the Earth, its north towards the ecliptic's (within a
 * degree and a half).
 */
export function skyFrame(world: WorldId, ms: number): number[] {
  if (world === 'mars') return marsSkyFrame(ms);
  if (world === 'venus') return venusSkyFrame(ms);
  if (world !== 'moon') {
    const t = gmstDeg(ms) * RAD,
      c = Math.cos(t),
      s = Math.sin(t);
    // longitude = right ascension - sidereal time: a turn about the north axis
    return [c, 0, -s, 0, 1, 0, s, 0, c];
  }
  const m = moonEquatorial(ms);
  const z = skyUnit(m.ra + 180, -m.dec); // from the Moon towards the Earth
  const np = skyUnit(270, 66.56); // the ecliptic's north pole
  const k = np[0] * z[0] + np[1] * z[1] + np[2] * z[2];
  let y = [np[0] - k * z[0], np[1] - k * z[1], np[2] - k * z[2]];
  const n = Math.hypot(y[0], y[1], y[2]);
  y = [y[0] / n, y[1] / n, y[2] / n];
  const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  return [...x, ...y, ...z];
}

/** Mars' axes among the stars (the IAU WGCCRE 2009 rotation model: its north pole at right ascension 317.68,
 *  declination 52.89, its prime meridian turning 350.89 degrees a day), rows as skyFrame's. */
function marsSkyFrame(ms: number): number[] {
  const d = ms / 86_400_000 + 2440587.5 - 2451545.0,
    T = d / 36525;
  return poleFrame(317.68143 - 0.1061 * T, 52.8865 - 0.0609 * T, 176.63 + 350.89198226 * d);
}
/** Venus' (the same model): it turns backwards, once in 243 days. */
function venusSkyFrame(ms: number): number[] {
  const d = ms / 86_400_000 + 2440587.5 - 2451545.0;
  return poleFrame(272.76, 67.16, 160.2 - 1.4813688 * d);
}
/** The axes of a world whose north pole is at (ra, dec), its prime meridian `turn` round from where its equator crosses
 *  the Earth's (degrees). */
function poleFrame(ra: number, dec: number, turn: number): number[] {
  const n = skyUnit(ra, dec);
  const q = skyUnit(ra + 90, 0); // where its equator crosses the Earth's, ascending
  const w = turn * RAD;
  const nq = [n[1] * q[2] - n[2] * q[1], n[2] * q[0] - n[0] * q[2], n[0] * q[1] - n[1] * q[0]];
  const z = [0, 1, 2].map((i) => q[i] * Math.cos(w) + nq[i] * Math.sin(w)); // the prime meridian
  const x = [n[1] * z[2] - n[2] * z[1], n[2] * z[0] - n[0] * z[2], n[0] * z[1] - n[1] * z[0]]; // longitude 90 east
  return [...x, ...n, ...z];
}

/** Where the sun is overhead on Venus: its way round the sun (the mean elements of J2000, its small eccentricity to
 *  the first order: within a tenth of a degree) in its own axes. */
export function venusSubsolarPoint(ms: number): { lat: number; lon: number } {
  const d = ms / 86_400_000 + 2440587.5 - 2451545.0;
  const L = 181.97973 + 1.60213034 * d, // mean longitude
    l = (L + 0.7758 * Math.sin((L - 131.56) * RAD) - 76.68) * RAD, // from its ascending node
    node = 76.68 * RAD,
    i = 3.3947 * RAD;
  // (from Venus to the sun, on the ecliptic)
  const x = -(Math.cos(node) * Math.cos(l) - Math.sin(node) * Math.sin(l) * Math.cos(i)),
    y = -(Math.sin(node) * Math.cos(l) + Math.cos(node) * Math.sin(l) * Math.cos(i)),
    z = -Math.sin(l) * Math.sin(i);
  const e = 23.4393 * RAD,
    ra = Math.atan2(y * Math.cos(e) - z * Math.sin(e), x) / RAD,
    dec = Math.asin(y * Math.sin(e) + z * Math.cos(e)) / RAD;
  const s = skyUnit(ra, dec),
    f = venusSkyFrame(ms);
  const [a, b, c] = [0, 3, 6].map((r) => f[r] * s[0] + f[r + 1] * s[1] + f[r + 2] * s[2]);
  return { lat: Math.asin(b) / RAD, lon: Math.atan2(a, c) / RAD };
}

/** Where the sun is overhead on a world at time `ms`. */
export const subsolarPointOn = (world: WorldId, ms: number): { lat: number; lon: number } =>
  world === 'moon' ? lunarSubsolarPoint(ms) : world === 'mars' ? marsSubsolarPoint(ms) : world === 'venus' ? venusSubsolarPoint(ms) : subsolarPoint(ms);

/** How dark it is on a world, 0 (day) .. 1 (night), at a sun elevation: the Earth's twilight (nightLevel); on the
 *  Moon dark as soon as the sun's disc is gone, over a degree and a half (no air to scatter the light); on Mars a
 *  short twilight, from sunset to the sun 6 degrees down (the thin, dusty air glows a little after sunset); on Venus
 *  venusNightLevel's. */
export function nightLevelOn(world: WorldId, elevation: number): number {
  if (world === 'mars') return marsNightLevel(elevation);
  if (world === 'venus') return venusNightLevel(elevation);
  if (world !== 'moon') return nightLevel(elevation);
  const t = Math.max(0, Math.min(1, (0.5 - elevation) / 1.5));
  return t * t * (3 - 2 * t);
}

/** Night on Mars, 0 (day) .. 1 (night): fades from the sun 1 degree up to 6 degrees down, half the Earth's span. */
export function marsNightLevel(elevation: number): number {
  const t = Math.max(0, Math.min(1, (1 - elevation) / 7));
  return t * t * (3 - 2 * t);
}

/** Night on Venus, 0 (day) .. VENUS_NIGHT: a long, soft change, as its thick clouds carry the light far round; and never
 *  quite dark, with ground hot enough to glow (and a night there lasts two months: a landing in one has to show). */
export function venusNightLevel(elevation: number): number {
  const t = Math.max(0, Math.min(1, (8 - elevation) / 26));
  return VENUS_NIGHT * t * t * (3 - 2 * t);
}
const VENUS_NIGHT = 0.55;

/** Venus' ground at a height (m above its mean radius): as hot by night as by day, and under as much air everywhere
 *  (after the Venus International Reference Atmosphere: 462 °C and 92 bar, 7.7 °C cooler a km up). */
export const venusSurface = (metres: number): { tempC: number; bar: number } => ({
  tempC: 462 - 7.7 * (metres / 1000),
  bar: 92 * Math.exp(-metres / 15_900),
});

/** One lunar day (sunrise to sunrise), Earth days: the synodic month. */
export const LUNAR_DAY_DAYS = 29.530589;

/**
 * The Moon's surface at a place (selenographic degrees) at time `ms`: how high the sun is, the temperature of the
 * ground, and Earth days until the sun rises or sets. A model after the LRO Diviner measurements: by day the ground is
 * in balance with the sunlight, about 390 K under a sun straight overhead and the fourth root of its height lower
 * down; at night it cools from about 125 K at sunset towards 95 K before dawn (colder towards the poles). There is no
 * air, so nothing in between: the shadowed side is cold at once.
 */
export function lunarSurface(lat: number, lon: number, ms: number): { tempC: number; sunUp: boolean; sun: number; daysToChange: number } {
  const sub = lunarSubsolarPoint(ms);
  const sun = sunElevation(lat, lon, sub);
  // the local hour angle: 0 at noon, 90 at sunset, 270 at sunrise (the subsolar point moves west as the Moon turns)
  const h = (((lon - sub.lon) % 360) + 360) % 360;
  const perDay = 360 / LUNAR_DAY_DAYS;
  let kelvin: number, daysToChange: number;
  if (sun > 0) {
    kelvin = Math.max(130, 392 * Math.pow(Math.sin(sun * RAD), 0.25));
    daysToChange = ((((90 - h) % 360) + 360) % 360) / perDay; // to sunset
  } else {
    const f = Math.min(1, Math.max(0, (h - 90) / 180)); // how much of the night has gone
    kelvin = (95 + 30 * Math.exp(-3 * f)) * (0.75 + 0.25 * Math.cos(lat * RAD));
    daysToChange = ((((270 - h) % 360) + 360) % 360) / perDay; // to sunrise
  }
  return { tempC: kelvin - 273.15, sunUp: sun > 0, sun, daysToChange };
}

/**
 * Mars' surface at a place (areocentric degrees, east) at time `ms`: the local true solar time (Mars hours, a 24th of
 * a sol), whether the sun is up, and a rough temperature of the ground. The model: the ground warms from its night
 * low at sunrise to a peak at about 2 in the afternoon, as hot as the sunlight allows (about 300 K under a sun
 * straight overhead at Mars' mean distance, the fourth root of its noon height lower down, more near perihelion), and
 * has cooled back to the low about 4 hours after sunset; the low is about 185 K at the equator, colder towards the
 * poles, never below the frost point of carbon dioxide (148 K). That gives Gale crater's day of Curiosity's ground
 * sensor, around 0 °C in the afternoon and -85 °C before dawn. No dust storms, no seasons' lag.
 */
export function marsSurface(lat: number, lon: number, ms: number): { tempC: number; sunUp: boolean; hour: number } {
  const sub = marsSubsolarPoint(ms);
  const hour = (((12 + (lon - sub.lon) / 15) % 24) + 24) % 24;
  const sunUp = sunElevation(lat, lon, sub) > 0;
  const r = (MARS_A * (1 - MARS_E * MARS_E)) / (1 + MARS_E * Math.cos((marsClock(ms).ls - MARS_PERIHELION_LS) * RAD));
  const low = Math.max(CO2_FROST_K, 185 * (0.8 + 0.2 * Math.cos(lat * RAD)));
  const noon = Math.max(0, 90 - Math.abs(lat - sub.lat));
  const peak = Math.max(low, 300 * Math.sqrt(MARS_A / r) * Math.pow(Math.sin(noon * RAD), 0.25));
  const cosH = -Math.tan(lat * RAD) * Math.tan(sub.lat * RAD);
  const dayHours = cosH >= 1 ? 0 : cosH <= -1 ? 24 : (2 * Math.acos(cosH)) / RAD / 15;
  let kelvin = low;
  if (dayHours > 0) {
    const span = Math.min(24, dayHours + 4),
      p = ((((hour - (12 - dayHours / 2)) % 24) + 24) % 24) / span;
    if (p < 1) kelvin = low + (peak - low) * Math.sin(Math.PI * p);
  }
  return { tempC: kelvin - 273.15, sunUp, hour };
}
/** Mars' orbit: semi-major axis (AU), eccentricity, and the solar longitude of perihelion (degrees). */
const MARS_A = 1.52368,
  MARS_E = 0.0934,
  MARS_PERIHELION_LS = 251;
/** Carbon dioxide freezes out of Mars' air below this (K): the polar caps' winter temperature. */
const CO2_FROST_K = 148;

/** Sun elevation (degrees above the horizon) at a place, given the subsolar point. */
export function sunElevation(lat: number, lon: number, sub: { lat: number; lon: number }): number {
  const s = Math.sin(lat * RAD) * Math.sin(sub.lat * RAD) + Math.cos(lat * RAD) * Math.cos(sub.lat * RAD) * Math.cos((lon - sub.lon) * RAD);
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
}

/** How dark it is, 0 (day) .. 1 (night): fades in from sunset (+2 deg) to the end of civil twilight (-10 deg). */
export function nightLevel(elevation: number): number {
  const t = Math.max(0, Math.min(1, (2 - elevation) / 12));
  return t * t * (3 - 2 * t); // smoothstep
}

/** Night level at tile (x, y) at time `ms`. */
export function nightAtTile(x: number, y: number, ms: number, sub = subsolarPoint(ms)): number {
  const lon = (x / WORLD_W) * 360 - 180,
    lat = 90 - (y / WORLD_H) * 180;
  return nightLevel(sunElevation(lat, lon, sub));
}
