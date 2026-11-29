// Air traffic between cities. The server publishes the list of powered airports (and its clock);
// every client derives the same flights from that list and the time, so all players see the same
// planes without any per-flight network traffic. Planes fly great circles, the shortest way on the globe: on the
// flat (equirectangular) map a long haul bends towards the pole, as real ones do.
import { WORLD_W, WORLD_H } from './constants.ts';

export interface AirportInfo {
  x: number; // airport centre tile
  y: number;
  ownerId: string;
}

export interface Flight {
  key: string; // stable id: `${from}>${to}#${k}`
  fromX: number;
  fromY: number;
  toX: number;
  toY: number; // destination, already unwrapped so the route is the shortest way round
  fromOwner: string;
  toOwner: string; // airport owners (player ids)
  depart: number; // ms (server clock)
  duration: number; // ms
  progress: number; // 0..1
  x: number;
  y: number; // current position in tiles, wrapped into 0..WORLD_W
  vx: number;
  vy: number; // heading on the map (unit), for the direction frame
}

/**
 * Departures are budgeted for the whole world, not per airport: the world as a whole sees about one take-off
 * every FLIGHT_GLOBAL_INTERVAL_S, so each airport's interval grows with the number of airports and the sky
 * stays about equally busy (3-4 planes in the air) however many cities build one.
 */
export const FLIGHT_GLOBAL_INTERVAL_S = 60;
/** ...but a single airport never launches more often than this. */
export const FLIGHT_PERIOD_MIN_S = 120;
/** Interval between departures from one airport, given how many airports exist. */
export const flightPeriodS = (airports: number): number => Math.max(FLIGHT_PERIOD_MIN_S, FLIGHT_GLOBAL_INTERVAL_S * airports);
/** Cruise speed in tiles per second: about 7 s to cross the screen zoomed in. The Earth is 8192 tiles
 *  wide, so a long haul takes several minutes, like a real (if compressed) flight. */
export const FLIGHT_SPEED = 12;
export const FLIGHT_MIN_S = 12;
/** Seconds spent near the ground at each end (small sprite frames, fade). */
export const FLIGHT_GROUND_S = 3;

const keyOf = (a: AirportInfo): string => `${a.x},${a.y}`;

function hash(str: string, n: number): number {
  let h = 2166136261 ^ n;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Destination for flight k from `a`: always an airport of a different mayor (null when there is none). */
export function destinationOf(a: AirportInfo, k: number, sortedOthers: AirportInfo[]): AirportInfo | null {
  const cands = sortedOthers.filter((b) => b.ownerId !== a.ownerId);
  if (cands.length === 0) return null;
  return cands[hash(keyOf(a), k) % cands.length];
}

/** Shortest horizontal delta on a world that wraps around the date line. */
export function wrapDx(dx: number): number {
  if (dx > WORLD_W / 2) return dx - WORLD_W;
  if (dx < -WORLD_W / 2) return dx + WORLD_W;
  return dx;
}

/** A tile position as a unit vector on the globe (x -> longitude -180..180, y -> latitude 90..-90). */
function unit(x: number, y: number): [number, number, number] {
  const lon = (x / WORLD_W) * 2 * Math.PI - Math.PI,
    lat = Math.PI / 2 - (y / WORLD_H) * Math.PI;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

/** The angle between two tile positions seen from the centre of the globe (radians). */
function arc(ax: number, ay: number, bx: number, by: number): number {
  const p = unit(ax, ay),
    q = unit(bx, by);
  return Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
}

/**
 * The point a fraction `t` of the way from (ax, ay) to (bx, by) along the great circle. x is unwrapped next to ax
 * (within half a world), so a path sampled with it is continuous across the date line.
 */
export function greatCircleAt(ax: number, ay: number, bx: number, by: number, t: number): { x: number; y: number } {
  const p = unit(ax, ay),
    q = unit(bx, by);
  const w = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  if (Math.sin(w) < 1e-9) return { x: ax + wrapDx(bx - ax) * t, y: ay + (by - ay) * t }; // same place, or antipodes
  const s = Math.sin(w),
    k0 = Math.sin((1 - t) * w) / s,
    k1 = Math.sin(t * w) / s;
  const v = [k0 * p[0] + k1 * q[0], k0 * p[1] + k1 * q[1], k0 * p[2] + k1 * q[2]];
  const lat = Math.asin(Math.max(-1, Math.min(1, v[2]))),
    lon = Math.atan2(v[1], v[0]);
  const x = ((lon + Math.PI) / (2 * Math.PI)) * WORLD_W;
  return { x: ax + wrapDx(x - ax), y: ((Math.PI / 2 - lat) / Math.PI) * WORLD_H };
}

/** Points along a flight's path from take-off to where it is now, x unwrapped next to its airport (for trails). */
export function flightTrail(f: Flight, steps = 24): { x: number; y: number }[] {
  const n = Math.max(1, Math.ceil(steps * f.progress));
  return Array.from({ length: n + 1 }, (_, i) => greatCircleAt(f.fromX, f.fromY, f.toX, f.toY, (f.progress * i) / n));
}

/** Flight time: the great-circle distance, in tiles as measured at the equator, at FLIGHT_SPEED. */
export function flightDuration(a: AirportInfo, b: AirportInfo): number {
  const d = (arc(a.x, a.y, b.x, b.y) * WORLD_W) / (2 * Math.PI);
  return Math.max(FLIGHT_MIN_S, d / FLIGHT_SPEED) * 1000;
}

/** All flights in the air at `now` (ms on the server clock). */
export function activeFlights(airports: readonly AirportInfo[], now: number): Flight[] {
  if (airports.length < 2) return [];
  const sorted = [...airports].sort((p, q) => (keyOf(p) < keyOf(q) ? -1 : 1));
  if (new Set(sorted.map((a) => a.ownerId)).size < 2) return [];
  const period = flightPeriodS(sorted.length) * 1000;
  const longest = (Math.max(FLIGHT_MIN_S, WORLD_W / 2 / FLIGHT_SPEED) + 1) * 1000; // half way round the globe
  const out: Flight[] = [];
  for (const a of sorted) {
    const phase = hash(keyOf(a), 0x7f) % period;
    const kMax = Math.floor((now - phase) / period);
    const kMin = Math.floor((now - longest - phase) / period);
    for (let k = kMin; k <= kMax; k++) {
      const depart = k * period + phase;
      const b = destinationOf(a, k, sorted);
      if (!b) break;
      const duration = flightDuration(a, b);
      const t = (now - depart) / duration;
      if (t < 0 || t >= 1) continue;
      const toX = a.x + wrapDx(b.x - a.x);
      const here = greatCircleAt(a.x, a.y, toX, b.y, t);
      // the heading on the map: towards where the plane will be a moment later
      const ahead = greatCircleAt(a.x, a.y, toX, b.y, Math.min(1, t + 0.002)),
        behind = greatCircleAt(a.x, a.y, toX, b.y, Math.max(0, t - 0.002));
      const hx = ahead.x - behind.x,
        hy = ahead.y - behind.y,
        len = Math.hypot(hx, hy) || 1;
      out.push({
        key: `${keyOf(a)}>${keyOf(b)}#${k}`,
        fromX: a.x,
        fromY: a.y,
        toX,
        toY: b.y,
        fromOwner: a.ownerId,
        toOwner: b.ownerId,
        depart,
        duration,
        progress: t,
        x: ((here.x % WORLD_W) + WORLD_W) % WORLD_W,
        y: here.y,
        vx: hx / len,
        vy: hy / len,
      });
    }
  }
  return out;
}
