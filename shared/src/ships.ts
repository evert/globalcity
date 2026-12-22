// Shipping between seaports. The server publishes powered seaports and sea routes between pairs of
// different mayors' ports (polylines in tile coordinates, computed on a coarse water grid); every client
// derives the same voyages from that and the server clock, like flights.
import { WORLD_W } from './constants.ts';

export interface PortInfo {
  x: number;
  y: number;
  ownerId: string;
  /** a container terminal's quay (terminal.ts): (x, y) is where a ship lies, along it to the side it faces; and its track's middle tile */
  terminal?: { side: 'n' | 's' | 'e' | 'w'; close: number; x: number; y: number };
}
/** A sea route between ports a and b (indices into the port list): waypoints x0,y0,x1,y1,... from a to b. */
export interface SeaRoute {
  a: number;
  b: number;
  pts: number[];
}

export interface Voyage {
  key: string;
  x: number;
  y: number; // current position in tiles
  vx: number;
  vy: number; // heading
  progress: number; // 0..1
  duration: number; // ms
  trail: number[]; // waypoints already passed + current position (for the world-map trail)
  from: PortInfo;
  to: PortInfo; // origin and destination ports
  depart: number; // ms (server clock)
}

/**
 * Each city with a seaport launches a ship every shipPeriodS(cities) seconds, from one of its ports, to
 * another city (each city equally likely, however many ports it has), docking at one of that city's ports.
 * The interval grows with the square root of the number of cities, so total traffic still rises (gently)
 * as more join: 4 cities -> one sailing each per 20 min, 16 cities -> each per 40 min (twice the world-wide
 * traffic of 4, not four times). With ~40-minute voyages that keeps roughly 15 ships at sea for 16 cities.
 */
export const SHIP_PERIOD_BASE_S = 600;
export const shipPeriodS = (cities: number): number => SHIP_PERIOD_BASE_S * Math.sqrt(Math.max(1, cities));
/** Cruise speed in tiles per second: ships are slow, an ocean crossing takes the better part of an hour. */
export const SHIP_SPEED = 2;
export const SHIP_MIN_S = 20;

const keyOf = (p: PortInfo): string => `${p.x},${p.y}`;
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
const routeLength = (pts: number[]): number => {
  let len = 0;
  for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return len;
};

/** A way from a port to another city's. */
interface Course {
  to: number;
  pts: number[];
  len: number;
}
/** A city's ship that leaves at `depart`: from which port, where to. */
interface Sailing {
  key: string;
  from: PortInfo;
  to: PortInfo;
  course: Course;
  depart: number;
  duration: number;
}
interface City {
  owner: string;
  /** when its first ship leaves (ms; then one every period) */
  phase: number;
  /** its ports that have routes to other cities, in port order */
  own: number[];
  /** its sailings worked out so far, by number (those that may be at sea: sailing) */
  sailings: Map<number, Sailing>;
}
/** What the ships are worked out from that stays as long as the ports and the routes do. */
interface Plan {
  ports: readonly PortInfo[];
  courses: Map<number, Course[]>;
  cities: City[];
  period: number;
  /** no ship is at sea for longer (ms) */
  longest: number;
}

function planOf(ports: readonly PortInfo[], routes: readonly SeaRoute[]): Plan {
  // routes from each port (both directions), in a stable order
  const courses = new Map<number, Course[]>();
  let longest = -Infinity;
  for (const r of routes) {
    const len = routeLength(r.pts);
    longest = Math.max(longest, len);
    const rev: number[] = [];
    for (let i = r.pts.length - 2; i >= 0; i -= 2) rev.push(r.pts[i], r.pts[i + 1]);
    (courses.get(r.a) ?? courses.set(r.a, []).get(r.a)!).push({ to: r.b, pts: r.pts, len });
    (courses.get(r.b) ?? courses.set(r.b, []).get(r.b)!).push({ to: r.a, pts: rev, len });
  }
  // the cities with somewhere to sail, and their ports that have routes (in port order)
  const ownPorts = new Map<string, number[]>();
  ports.forEach((p, i) => {
    if ((courses.get(i) ?? []).some((o) => ports[o.to] && ports[o.to].ownerId !== p.ownerId))
      (ownPorts.get(p.ownerId) ?? ownPorts.set(p.ownerId, []).get(p.ownerId)!).push(i);
  });
  const period = shipPeriodS(ownPorts.size) * 1000;
  const cities = [...ownPorts].map(([owner, own]) => ({ owner, phase: hash(owner, 0x5e) % period, own, sailings: new Map<number, Sailing>() }));
  return { ports, courses, cities, period, longest: (longest / SHIP_SPEED) * 1000 + 1000 };
}

// rendezvous hashing: the candidate with the highest hash for this departure. A port or route appearing or
// vanishing only moves the departures that prefer it; every other ship stays on its course.
function pick<T>(items: readonly T[], name: (t: T) => string, k: number): T {
  let best = items[0],
    top = -1;
  for (const it of items) {
    const h = hash(name(it), k);
    if (h > top) {
      top = h;
      best = it;
    }
  }
  return best;
}

/** City `c`'s sailing number k. */
function sailing({ ports, courses, period }: Plan, c: City, k: number): Sailing {
  let s = c.sailings.get(k);
  if (s) return s;
  const { owner } = c;
  const ai = pick(c.own, (i) => `${owner}@${keyOf(ports[i])}`, k);
  const from = ports[ai];
  const opts = (courses.get(ai) ?? []).filter((o) => ports[o.to] && ports[o.to].ownerId !== owner);
  // a city first (each as likely as any other), then one of its ports
  const dest = pick([...new Set(opts.map((o) => ports[o.to].ownerId))].sort(), (id) => `${keyOf(from)}>${id}`, k);
  const course = pick(
    opts.filter((o) => ports[o.to].ownerId === dest),
    (o) => `${keyOf(from)}>${keyOf(ports[o.to])}`,
    k,
  );
  const to = ports[course.to];
  s = {
    key: `${keyOf(from)}>${keyOf(to)}#${k}`,
    from,
    to,
    course,
    depart: k * period + c.phase,
    duration: Math.max(SHIP_MIN_S * 1000, (course.len / SHIP_SPEED) * 1000),
  };
  c.sailings.set(k, s);
  return s;
}

/** The plan for a list of routes (and the ports they were worked out with: another list of either, another plan). */
const plans = new WeakMap<readonly SeaRoute[], Plan>();

/** All ships at sea at `now` (server clock ms). Routes are followed from a to b, or reversed. Called every frame: what
 *  only depends on the ports and the routes is kept by these two arrays, which are replaced when they change, never
 *  changed themselves. */
export function activeVoyages(ports: readonly PortInfo[], routes: readonly SeaRoute[], now: number): Voyage[] {
  if (ports.length < 2 || routes.length === 0) return [];
  let plan = plans.get(routes);
  if (plan?.ports !== ports) plans.set(routes, (plan = planOf(ports, routes)));
  const { period, longest } = plan;
  const out: Voyage[] = [];
  for (const city of plan.cities) {
    const kMax = Math.floor((now - city.phase) / period),
      kMin = Math.floor((now - longest - city.phase) / period);
    // (those long in port are forgotten: the same routes can last for months)
    if (city.sailings.size > 2 * (kMax - kMin + 1)) for (const k of city.sailings.keys()) if (k < kMin || k > kMax) city.sailings.delete(k);
    for (let k = kMin; k <= kMax; k++) {
      const { key, from, to, course, depart, duration } = sailing(plan, city, k);
      const t = (now - depart) / duration;
      if (t < 0 || t >= 1) continue;
      // walk the polyline to distance t * len
      const { pts, len } = course;
      let left = t * len,
        i = 2,
        x = pts[0],
        y = pts[1],
        vx = 1,
        vy = 0;
      const trail = [pts[0], pts[1]];
      for (; i < pts.length; i += 2) {
        const sx = pts[i] - pts[i - 2],
          sy = pts[i + 1] - pts[i - 1],
          seg = Math.hypot(sx, sy) || 1;
        vx = sx / seg;
        vy = sy / seg;
        if (left <= seg) {
          x = pts[i - 2] + vx * left;
          y = pts[i - 1] + vy * left;
          break;
        }
        left -= seg;
        trail.push(pts[i], pts[i + 1]);
        x = pts[i];
        y = pts[i + 1];
      }
      trail.push(x, y);
      out.push({ key, x: ((x % WORLD_W) + WORLD_W) % WORLD_W, y, vx, vy, progress: t, duration, trail, from, to, depart });
    }
  }
  return out;
}
