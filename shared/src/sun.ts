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
  const gmst = 280.46061837 + 360.98564736629 * d;
  return { lat: dec / RAD, lon: ((((ra - gmst) % 360) + 540) % 360) - 180 };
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
