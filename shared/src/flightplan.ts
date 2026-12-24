// Flight plans: the way a flight between worlds goes, worked out once, then read both for where the craft is and for
// the dashed path drawn through it, so that the craft is always on its path and the path never jumps. Here is what such a
// way is laid with; route.ts lays it between any two places, planetflight.ts from Earth orbit out to a planet.
//
// A way between worlds is a transfer arc: in one plane, sweeping round, its distance from the middle growing (or
// shrinking) as a Hohmann transfer ellipse's, level at both ends (arcPoint). It is laid down as a track,
// points close together with the time the craft passes each (makeTrack). Out in space the track stays put: round the
// Earth in a frame that doesn't turn (the Moon's flights), round the sun (Mars's). Near a world it moves with the
// world: each point is moved by a share of the world's move (all of it close to the world, none far off) to where it
// is when the craft passes the point, so the way leaves from where the world is then and arrives where it will be.
// Before the craft starts on its way, the way moves on with the world it leaves, the craft going round it; after it
// gets there, the way flown moves on with the world it arrived at (trackPath).
//
// Times are the server's (ms epoch), each flight at the server's pace; the worlds go round at their real pace, on the
// sky's clock (`clock`: the page's sunAt, the identity on the server and in tests).

type Vec3 = readonly number[];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const scale = (a: Vec3, k: number): number[] => [a[0] * k, a[1] * k, a[2] * k];
const plus = (a: Vec3, b: Vec3, k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ---- the arc ----

/** A transfer arc: in the plane (e1, e2) round its pole n, from r0 out along e1 (z0 off the plane) to r1 out at angle
 *  `sweep` (z1 off it). `wide`: sweeping round as half an ellipse does (half a turn, most of it near r0, the nearer
 *  end), any more or less than half a turn taken far out, towards r1 (else evenly all the way). */
export interface Arc {
  e1: Vec3;
  e2: Vec3;
  n: Vec3;
  r0: number;
  r1: number;
  sweep: number;
  z0: number;
  z1: number;
  wide?: boolean;
}
/** Where a wide arc starts going round more (or less) than half an ellipse would (a share of its sweep: from about
 *  a seventh of the way out on a flight to the Moon). */
const WIDE_FROM = 0.75;
/** The arc at share `s` of its sweep: its distance as a transfer ellipse's between r0 and r1 (each end an apsis, so
 *  level there), sweeping round, easing from one height off the plane to the other. */
export function arcPoint(a: Arc, s: number): number[] {
  const e = (a.r1 - a.r0) / (a.r1 + a.r0);
  const r = (a.r0 * (1 + e)) / (1 + e * Math.cos(Math.PI * s)),
    u = a.wide ? Math.PI * s + (a.sweep - Math.PI) * smooth((s - WIDE_FROM) / (1 - WIDE_FROM)) : a.sweep * s,
    z = a.z0 + ((a.z1 - a.z0) * (1 - Math.cos(Math.PI * s))) / 2;
  return plus(plus(scale(a.e1, r * Math.cos(u)), a.e2, r * Math.sin(u)), a.n, z);
}

/** A smooth curve (cubic Hermite) from p0 going way t0 (unit) to p1 going way t1 (unit), `n` points after p0. Its
 *  ends' pull is the distance between them, which keeps it from looping for turns of up to a right angle or so. */
export function hermite(p0: Vec3, t0: Vec3, p1: Vec3, t1: Vec3, n: number): number[][] {
  const L = len(plus(p1, p0, -1));
  return Array.from({ length: n }, (_, i) => {
    const s = (i + 1) / n,
      a = 2 * s ** 3 - 3 * s ** 2 + 1,
      b = s ** 3 - 2 * s ** 2 + s,
      c = -2 * s ** 3 + 3 * s ** 2,
      d = s ** 3 - s ** 2;
    return [0, 1, 2].map((k) => a * p0[k] + b * L * t0[k] + c * p1[k] + d * L * t1[k]);
  });
}

// ---- the track ----

/** A world a track moves with near it: its share at each point, where it is at the track's end it is near (`ref`),
 *  and whether that is the arrival (the way flown then stays with it as it goes on, the craft with it) or the
 *  departure (it goes on without the way flown). */
interface Carry {
  w: number[];
  ref: number[];
  arrive: boolean;
}
/** A way laid down point by point (km), in the order flown: each point where the craft passes it, near a world as
 *  that world is then, and when (server ms, rising); the worlds it moves with, and the points a path drawn through it
 *  needs (the rest are too close to show: a new one wherever it has turned a degree or gone a 300th of the way). */
export interface Track {
  pts: number[][];
  t: number[];
  carry: Carry[];
  draw: number[];
}
/** A world for a track to move with: its share at each point (0..1, more at one end than the other) and where it is
 *  at server time `t` (km). */
export interface CarryBy {
  w: number[];
  at: (t: number) => number[];
}

/** The track through `pts` (as if the worlds stood still where they are at its ends), passed at times `t`, moving with
 *  each of `by` near it: each point moved by its share of the world's move from that end to where it is then. */
export function makeTrack(pts: readonly number[][], t: number[], by: readonly CarryBy[]): Track {
  const t0 = t[0],
    t1 = t[t.length - 1];
  const moved = pts.map((p) => [...p]);
  const carry = by.map(({ w, at }): Carry => {
    const arrive = w[w.length - 1] >= w[0];
    const ref = at(arrive ? t1 : t0);
    w.forEach((wi, i) => {
      if (wi > 0) moved[i] = plus(moved[i], plus(at(t[i]), ref, -1), wi);
    });
    return { w, ref, arrive };
  });
  let total = 0;
  for (let i = 1; i < moved.length; i++) total += len(plus(moved[i], moved[i - 1], -1));
  const draw = [0];
  let bent = 0,
    gone = 0;
  for (let i = 1; i < moved.length - 1; i++) {
    const a = plus(moved[i], moved[i - 1], -1),
      b = plus(moved[i + 1], moved[i], -1);
    bent += Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b) || 1))));
    gone += len(a);
    if (bent > Math.PI / 180 || gone > total / 300) {
      draw.push(i);
      bent = gone = 0;
    }
  }
  draw.push(moved.length - 1);
  return { pts: moved, t, carry, draw };
}

/** Where the worlds a track moves with are now (km, the track's frame), one each, in its order. */
export type WorldsNow = readonly Vec3[];

/** How far the track is moved at `now` with each world, while the craft is with it: with the world it leaves before
 *  it starts on its way, with the world it arrives at once it is there (the way flown stays with it); none on the
 *  way, nor with the other world, the plan's place for it already where it is when it matters. */
function shiftsAt(tr: Track, now: number, worlds: WorldsNow): number[][] {
  const T = tr.t;
  return tr.carry.map((c, k) => {
    return (c.arrive ? now <= T[T.length - 1] : now >= T[0]) ? [0, 0, 0] : plus(worlds[k], c.ref, -1);
  });
}

/** The segment of the track the craft is on at `t`: its first point and the share of the way to the next. */
function segment(tr: Track, t: number): { i: number; f: number } {
  const T = tr.t;
  if (t <= T[0]) return { i: 0, f: 0 };
  if (t >= T[T.length - 1]) return { i: T.length - 2, f: 1 };
  let lo = 0,
    hi = T.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (T[mid] <= t) lo = mid;
    else hi = mid;
  }
  return { i: lo, f: (t - T[lo]) / Math.max(1e-9, T[lo + 1] - T[lo]) };
}

/** Where the craft is on the track at `t` (server ms; held to its ends, with the worlds where they are then). */
export function trackAt(tr: Track, t: number, worlds: WorldsNow = []): number[] {
  const { i, f } = segment(tr, t);
  let p = plus(tr.pts[i], plus(tr.pts[i + 1], tr.pts[i], -1), f);
  if (t < tr.t[0] || t > tr.t[tr.t.length - 1])
    shiftsAt(tr, t, worlds).forEach((d, k) => {
      p = plus(p, d, tr.carry[k].w[i] + (tr.carry[k].w[i + 1] - tr.carry[k].w[i]) * f);
    });
  return p;
}

/** The track as drawn at `now` (server ms), with the worlds where they are now: the way flown and the way ahead,
 *  each through the craft while it is on the track. */
export function trackPath(tr: Track, now: number, worlds: WorldsNow): { flown: number[][]; ahead: number[][] } {
  const T = tr.t;
  const shifts = shiftsAt(tr, now, worlds);
  const pointAt = (i: number): number[] => shifts.reduce((p, d, k) => (tr.carry[k].w[i] > 0 ? plus(p, d, tr.carry[k].w[i]) : p), tr.pts[i]);
  const at = now > T[0] && now < T[T.length - 1] ? [trackAt(tr, now)] : [];
  const flown: number[][] = [],
    ahead: number[][] = [];
  for (const i of tr.draw) (T[i] <= now ? flown : ahead).push(pointAt(i));
  return { flown: [...flown, ...at], ahead: [...at, ...ahead] };
}
