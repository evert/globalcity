// The real sun over the game's Earth (and the Moon, worlds.ts). The world map is equirectangular (tile x -> longitude, y -> latitude),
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

/** Where the sun is overhead on a world at time `ms`. */
export const subsolarPointOn = (world: WorldId, ms: number): { lat: number; lon: number } => (world === 'moon' ? lunarSubsolarPoint(ms) : subsolarPoint(ms));

/** How dark it is on a world, 0 (day) .. 1 (night), at a sun elevation: the Earth's twilight (nightLevel); on the
 *  Moon dark as soon as the sun's disc is gone, over a degree and a half (no air to scatter the light). */
export function nightLevelOn(world: WorldId, elevation: number): number {
  if (world !== 'moon') return nightLevel(elevation);
  const t = Math.max(0, Math.min(1, (0.5 - elevation) / 1.5));
  return t * t * (3 - 2 * t);
}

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
