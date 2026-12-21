// The solar system for the space view (client/src/globe.ts): the sun, the planets and their larger moons, where each
// is at a moment and which way it is turned. Positions are from the sun's centre in km, in the axes of skyUnit (sun.ts:
// x towards right ascension 90, y north, z right ascension 0, on the J2000 equator); a body's frame turns those axes
// into its own (x towards longitude 90 east, y its north pole, z longitude 0), the axes its map is wrapped in.
// Cosmetic: the planets as sky.ts has them (an arcminute or two), the moons on their mean orbits.
import { AU_KM, SUN_RADIUS_KM, heliocentric, skyFrameJ2000, type PlanetId } from './sky.ts';
import { skyUnit } from './sun.ts';
import type { WorldId } from './worlds.ts';

const RAD = Math.PI / 180;
const daysJ2000 = (ms: number): number => ms / 86_400_000 + 2440587.5 - 2451545.0;

export type MoonId =
  | 'phobos'
  | 'deimos'
  | 'io'
  | 'europa'
  | 'ganymede'
  | 'callisto'
  | 'enceladus'
  | 'tethys'
  | 'dione'
  | 'rhea'
  | 'titan'
  | 'iapetus'
  | 'titania'
  | 'oberon'
  | 'triton';
export type BodyId = 'sun' | PlanetId | 'moon' | MoonId;

/** IAU rotation (WGCCRE 2015, leading terms): the north pole's right ascension and declination (degrees, and their
 *  change per Julian century) and the prime meridian's angle (degrees at J2000, degrees a day). */
interface IauRotation {
  a0: number;
  aT?: number;
  d0: number;
  dT?: number;
  w0: number;
  wd: number;
  /** its largest periodic terms at T centuries: added to the pole's RA and Dec and the prime meridian (degrees) */
  periodic?: (T: number) => [number, number, number];
}

/** A moon's mean orbit round its planet (JPL's mean elements, epoch J2000): semi-major axis (km), eccentricity,
 *  inclination, node and argument of periapsis (degrees, to the reference plane: its pole `pole` as RA/Dec; the node
 *  counted from where that plane crosses the J2000 equator, ascending), mean anomaly at epoch and mean motion
 *  (degrees a day). */
interface MoonOrbit {
  a: number;
  e: number;
  i: number;
  node: number;
  w: number;
  M: number;
  n: number;
  pole: [number, number];
  /** node and periapsis turning once in this many years (signed; JPL's P_node, P_w), or never */
  pNode?: number;
  pW?: number;
}

export interface BodyDef {
  id: BodyId;
  name: string;
  kind: 'star' | 'planet' | 'moon';
  /** the body it goes round (none for the sun and the planets: the sun) */
  parent?: BodyId;
  /** equatorial and polar radii, km */
  r: number;
  rp?: number;
  /** a colour for its dot, label and card */
  colour: string;
  /** absolute magnitude V(1,0): its brightness at 1 AU from both the sun and us, fully lit */
  H: number;
  /** a world of the game: its map is the server's (mapBase); else its own map in assets/space/<id>-*.jpg */
  world?: WorldId;
  /** how much air shows at its rim (the globe's blue haze: 1 the Earth) */
  air?: number;
  /** ...in this colour (blue without) */
  airColour?: string;
  /** its rings, inner and outer radius (km): Saturn's */
  rings?: [number, number];
  /** which way it is turned: the IAU model, turned to face its planet (a moon that keeps one side towards it), or a
   *  game world's own (sun.ts, as its sky) */
  rot: IauRotation | 'synchronous' | 'game';
  orbit?: MoonOrbit;
  /** a moon going round the other way (Triton) */
  retrograde?: boolean;
  /** once round its orbit (sidereal), days */
  period?: number;
  /** once round on its axis (sidereal), hours; negative turning backwards */
  day?: number;
}

export const BODIES: readonly BodyDef[] = [
  {
    id: 'sun',
    day: 609.12,
    name: 'Sun',
    kind: 'star',
    r: SUN_RADIUS_KM,
    colour: '#fff4d6',
    H: -26.74,
    rot: { a0: 286.13, d0: 63.87, w0: 84.176, wd: 14.1844 },
  },
  {
    id: 'mercury',
    period: 87.969,
    day: 1407.6,
    name: 'Mercury',
    kind: 'planet',
    r: 2440.5,
    colour: '#b9b2a8',
    H: -0.42,
    rot: { a0: 281.0103, aT: -0.0328, d0: 61.4155, dT: -0.0049, w0: 329.5988, wd: 6.1385108 },
  },
  {
    id: 'venus',
    period: 224.701,
    day: -5832.5,
    name: 'Venus',
    kind: 'planet',
    r: 6051.8,
    colour: '#f2e2b4',
    H: -4.4,
    air: 0.8,
    airColour: '#f2dfae',
    world: 'venus',
    rot: 'game',
  },
  {
    id: 'earth',
    period: 365.256,
    day: 23.9345,
    name: 'Earth',
    kind: 'planet',
    r: 6378.137,
    rp: 6356.752,
    colour: '#9cc8ff',
    H: -3.99,
    world: 'earth',
    air: 1,
    rot: 'game',
  },
  {
    id: 'moon',
    period: 27.321661,
    day: 655.72,
    name: 'Moon',
    kind: 'moon',
    parent: 'earth',
    r: 1737.4,
    colour: '#d8d4c8',
    H: 0.21,
    world: 'moon',
    rot: 'game',
  },
  {
    id: 'mars',
    period: 686.98,
    day: 24.6229,
    name: 'Mars',
    kind: 'planet',
    r: 3396.19,
    rp: 3376.2,
    colour: '#e0805a',
    H: -1.52,
    world: 'mars',
    air: 0.3,
    rot: 'game',
  },
  {
    id: 'jupiter',
    period: 4332.59,
    day: 9.925,
    name: 'Jupiter',
    kind: 'planet',
    r: 71492,
    rp: 66854,
    colour: '#e3caa0',
    H: -9.4,
    air: 0.15,
    rot: { a0: 268.056595, aT: -0.006499, d0: 64.495303, dT: 0.002413, w0: 284.95, wd: 870.536 },
  },
  {
    id: 'saturn',
    period: 10759.22,
    day: 10.656,
    name: 'Saturn',
    kind: 'planet',
    r: 60268,
    rp: 54364,
    colour: '#e8d49a',
    H: -8.88,
    air: 0.1,
    rings: [66900, 140612], // (the D ring's inner edge to the F ring's outer: PDS Ring-Moon Systems Node)
    rot: { a0: 40.589, aT: -0.036, d0: 83.537, dT: -0.004, w0: 38.9, wd: 810.7939024 },
  },
  {
    id: 'uranus',
    period: 30685.4,
    day: -17.24,
    name: 'Uranus',
    kind: 'planet',
    r: 25559,
    rp: 24973,
    colour: '#b5e3ea',
    H: -7.19,
    air: 0.2,
    rot: { a0: 257.311, d0: -15.175, w0: 203.81, wd: -501.1600928 },
  },
  {
    id: 'neptune',
    period: 60189,
    day: 16.11,
    name: 'Neptune',
    kind: 'planet',
    r: 24764,
    rp: 24341,
    colour: '#7f9cf5',
    H: -6.87,
    air: 0.2,
    rot: {
      a0: 299.36,
      d0: 43.46,
      w0: 249.978,
      wd: 541.1397757,
      periodic: (T) => {
        const N = (357.85 + 52.316 * T) * RAD;
        return [0.7 * Math.sin(N), -0.51 * Math.cos(N), -0.48 * Math.sin(N)];
      },
    },
  },
  ...moons(),
];

/**
 * The larger moons. Orbits: JPL's mean elements (https://ssd.jpl.nasa.gov/sats/elem/, epoch 2000 Jan 1.5; the mean
 * motion from the sidereal period, so the node and periapsis stay put), on each one's Laplace plane, or (Uranus' and
 * Neptune's) the planet's equator: for Uranus the pole it spins about (the IAU north pole is the other one: it turns
 * backwards). Radii: JPL's mean radii (IAU 2015). Magnitudes V(1,0): rough, for their dots. They all keep one face
 * to their planet.
 */
function moons(): BodyDef[] {
  // id, name, parent, radius, colour, H, [a, e, w, M, i, node, period (days)], Laplace or equator pole [RA, Dec]
  const list: [MoonId, string, PlanetId, number, string, number, number[], [number, number]][] = [
    ['phobos', 'Phobos', 'mars', 11.08, '#8a7f74', 11.8, [9375, 0.015, 216.3, 189.7, 1.1, 169.2, 0.3187], [317.7, 52.9]],
    ['deimos', 'Deimos', 'mars', 6.2, '#9a8c7c', 12.89, [23457, 0, 0, 205.0, 1.8, 54.3, 1.2625], [316.6, 53.5]],
    ['io', 'Io', 'jupiter', 1821.49, '#e8d47a', -1.68, [421800, 0.004, 49.1, 330.9, 0, 0, 1.762732], [268.1, 64.5]],
    ['europa', 'Europa', 'jupiter', 1560.8, '#d9c9a8', -1.41, [671100, 0.009, 45.0, 345.4, 0.5, 184.0, 3.525463], [268.1, 64.5]],
    ['ganymede', 'Ganymede', 'jupiter', 2631.2, '#a8a090', -2.09, [1070400, 0.001, 198.3, 324.8, 0.2, 58.5, 7.155588], [268.2, 64.6]],
    ['callisto', 'Callisto', 'jupiter', 2410.3, '#7d7466', -1.05, [1882700, 0.007, 43.8, 87.4, 0.3, 309.1, 16.69044], [268.7, 64.8]],
    ['enceladus', 'Enceladus', 'saturn', 252.1, '#f4f6f8', 2.1, [238400, 0.005, 119.5, 57.0, 0, 0, 1.370218], [40.6, 83.5]],
    ['tethys', 'Tethys', 'saturn', 531.1, '#e6e3dc', 0.7, [295000, 0.001, 335.3, 0, 1.1, 273.0, 1.887802], [40.6, 83.5]],
    ['dione', 'Dione', 'saturn', 561.4, '#d8d4cc', 0.8, [377700, 0.002, 116.0, 212.0, 0, 0, 2.736916], [40.6, 83.5]],
    ['rhea', 'Rhea', 'saturn', 763.5, '#cfcbc2', 0.1, [527200, 0.001, 44.3, 31.5, 0.3, 133.7, 4.517503], [40.6, 83.5]],
    ['titan', 'Titan', 'saturn', 2574.76, '#e0a44a', -1.2, [1221900, 0.029, 78.3, 11.7, 0.3, 78.6, 15.945448], [36.4, 84.0]],
    ['iapetus', 'Iapetus', 'saturn', 734.3, '#8d8270', 1.6, [3561700, 0.028, 254.5, 74.8, 7.6, 86.5, 79.331002], [288.7, 78.9]],
    ['titania', 'Titania', 'uranus', 788.9, '#b8aea2', 1.0, [436298, 0.002, 184.0, 68.1, 0.1, 29.5, 8.705869], [77.311, 15.175]],
    ['oberon', 'Oberon', 'uranus', 761.4, '#a69888', 1.2, [583511, 0.002, 132.2, 143.6, 0.1, 76.8, 13.463237], [77.311, 15.175]],
    ['triton', 'Triton', 'neptune', 1352.6, '#d9c7c0', -1.24, [354800, 0, 0, 63.0, 157.3, 177.7, 5.8792], [299.36, 43.46]],
  ];
  return list.map(([id, name, parent, r, colour, H, [a, e, w, M, i, node, P], pole]) => ({
    id,
    name,
    kind: 'moon' as const,
    parent,
    r,
    colour,
    H,
    air: id === 'titan' ? 0.6 : undefined,
    rot: 'synchronous' as const,
    orbit: { a, e, w, M, i, node, n: 360 / P, pole },
    period: P,
    day: P * 24 * (i > 90 ? -1 : 1),
    retrograde: i > 90,
  }));
}

export const BODY: Readonly<Record<string, BodyDef>> = Object.fromEntries(BODIES.map((b) => [b.id, b]));

/** The axes of a body turned by an IAU model at `ms`, as skyFrame's rows (J2000 -> the body's own). */
function iauFrame(r: IauRotation, ms: number): number[] {
  const d = daysJ2000(ms),
    T = d / 36525;
  const [pa, pd, pw] = r.periodic?.(T) ?? [0, 0, 0];
  const a = r.a0 + (r.aT ?? 0) * T + pa,
    dec = r.d0 + (r.dT ?? 0) * T + pd;
  const n = skyUnit(a, dec); // north pole
  const q = skyUnit(a + 90, 0); // where its equator crosses the Earth's, ascending
  const w = (r.w0 + r.wd * d + pw) * RAD;
  const nq = cross(n, q);
  const z = [0, 1, 2].map((i) => q[i] * Math.cos(w) + nq[i] * Math.sin(w)); // the prime meridian
  return [...cross(n, z), ...n, ...z];
}

function cross(a: readonly number[], b: readonly number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
const unit = (v: readonly number[]): number[] => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** A body's orbit as `n` + 1 points round it, from its parent's centre (km, skyUnit axes, J2000): one turn, from half
 *  a turn back to half a turn on from `ms` (so a planet's, which shifts a little each turn, meets itself where it is). */
export function orbitPath(id: BodyId, ms: number, n = 128): number[][] {
  const def = BODY[id];
  if (!def.period) return [];
  const out: number[][] = [];
  for (let k = 0; k <= n; k++) {
    const t = ms + (k / n - 0.5) * def.period * 86_400_000;
    if (def.orbit) out.push(moonOffset(def.orbit, t).p);
    else if (id === 'moon') {
      const m = heliocentric('moon', t),
        e = heliocentric('earth', t);
      out.push([(m[0] - e[0]) * AU_KM, (m[1] - e[1]) * AU_KM, (m[2] - e[2]) * AU_KM]);
    } else out.push(heliocentric(id as PlanetId, t).map((v) => v * AU_KM));
  }
  return out;
}

/** A moon's place from its planet at `ms` (km, skyUnit axes on the J2000 equator), and the pole of its orbit. */
function moonOffset(o: MoonOrbit, ms: number): { p: number[]; pole: number[] } {
  const d = daysJ2000(ms),
    years = d / 365.25;
  const node = (o.node + (o.pNode ? (360 * years) / o.pNode : 0)) * RAD,
    w = (o.w + (o.pW ? (360 * years) / o.pW : 0)) * RAD,
    i = o.i * RAD;
  const M = (((o.M + o.n * d) % 360) + 360) % 360;
  let E = M * RAD;
  for (let k = 0; k < 6; k++) E -= (E - o.e * Math.sin(E) - M * RAD) / (1 - o.e * Math.cos(E));
  const xp = o.a * (Math.cos(E) - o.e),
    yp = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  // in the reference plane's own axes: X to its ascending node on the J2000 equator, Z its pole
  const cw = Math.cos(w),
    sw = Math.sin(w),
    cO = Math.cos(node),
    sO = Math.sin(node),
    ci = Math.cos(i),
    si = Math.sin(i);
  const x = (cw * cO - sw * sO * ci) * xp + (-sw * cO - cw * sO * ci) * yp,
    y = (cw * sO + sw * cO * ci) * xp + (-sw * sO + cw * cO * ci) * yp,
    z = sw * si * xp + cw * si * yp;
  const Z = skyUnit(o.pole[0], o.pole[1]),
    X = skyUnit(o.pole[0] + 90, 0),
    Y = cross(Z, X);
  const p = [0, 1, 2].map((k) => X[k] * x + Y[k] * y + Z[k] * z);
  // the orbit's own pole: the reference pole tipped by the inclination about the node line
  const nodeDir = [0, 1, 2].map((k) => X[k] * cO + Y[k] * sO);
  const pole = [0, 1, 2].map((k) => Z[k] * ci + cross(nodeDir, Z)[k] * si);
  return { p, pole };
}

/** Where one body is at `ms`, from the sun's centre (km), as solarSystem has it. */
export function bodyAt(id: BodyId, ms: number): number[] {
  const def = BODY[id];
  if (!def.orbit) return heliocentric(id as PlanetId | 'moon' | 'sun', ms).map((v) => v * AU_KM);
  const p = heliocentric(def.parent as PlanetId, ms),
    o = moonOffset(def.orbit, ms).p;
  return [p[0] * AU_KM + o[0], p[1] * AU_KM + o[1], p[2] * AU_KM + o[2]];
}

export interface BodyState {
  def: BodyDef;
  /** from the sun's centre, km (skyUnit axes, J2000) */
  pos: [number, number, number];
}

/** Every body at `ms`: where it is (from the sun, km). */
export function solarSystem(ms: number): Map<BodyId, BodyState> {
  const out = new Map<BodyId, BodyState>();
  for (const def of BODIES) {
    let pos: number[];
    if (def.kind !== 'moon' || def.id === 'moon') pos = heliocentric(def.id as PlanetId | 'moon' | 'sun', ms).map((v) => v * AU_KM);
    else {
      const parent = out.get(def.parent!)!.pos;
      const off = moonOffset(def.orbit!, ms).p;
      pos = [parent[0] + off[0], parent[1] + off[1], parent[2] + off[2]];
    }
    out.set(def.id, { def, pos: [pos[0], pos[1], pos[2]] });
  }
  return out;
}

/** A body's axes at `ms`, as skyFrame's rows: turns a J2000 direction into the body's own (x towards longitude 90
 *  east, y north, z longitude 0). `sys`: solarSystem at the same moment (a moon facing its planet needs both places). */
export function bodyFrame(id: BodyId, ms: number, sys?: Map<BodyId, BodyState>): number[] {
  const def = BODY[id];
  if (def.rot === 'game') return skyFrameJ2000(def.world!, ms);
  if (def.rot !== 'synchronous') return iauFrame(def.rot, ms);
  // facing its planet: longitude 0 towards it, north along its orbit's pole (the other way round for a moon going
  // backwards, so its north is still on the north side)
  const s = sys ?? solarSystem(ms);
  const me = s.get(id)!.pos,
    them = s.get(def.parent!)!.pos;
  const z = unit([them[0] - me[0], them[1] - me[1], them[2] - me[2]]);
  let y = moonOffset(def.orbit!, ms).pole;
  if (def.retrograde) y = y.map((v) => -v);
  const k = y[0] * z[0] + y[1] * z[1] + y[2] * z[2];
  y = unit([y[0] - k * z[0], y[1] - k * z[1], y[2] - k * z[2]]);
  return [...cross(y, z), ...y, ...z];
}

/** Turn a J2000 direction into a frame's axes (rows), or back (`inverse`). */
export function applyFrame(f: readonly number[], v: readonly number[], inverse = false): [number, number, number] {
  return inverse
    ? [f[0] * v[0] + f[3] * v[1] + f[6] * v[2], f[1] * v[0] + f[4] * v[1] + f[7] * v[2], f[2] * v[0] + f[5] * v[1] + f[8] * v[2]]
    : [f[0] * v[0] + f[1] * v[1] + f[2] * v[2], f[3] * v[0] + f[4] * v[1] + f[5] * v[2], f[6] * v[0] + f[7] * v[1] + f[8] * v[2]];
}

/** How bright a body looks (visual magnitude) from `from` (km from the sun), lit by the sun from its side. */
export function apparentMagnitude(b: BodyState, from: readonly number[]): number {
  if (b.def.kind === 'star') {
    const d = Math.hypot(b.pos[0] - from[0], b.pos[1] - from[1], b.pos[2] - from[2]) / AU_KM;
    return -26.74 + 5 * Math.log10(Math.max(1e-6, d));
  }
  const r = Math.hypot(b.pos[0], b.pos[1], b.pos[2]),
    dv = [from[0] - b.pos[0], from[1] - b.pos[1], from[2] - b.pos[2]],
    delta = Math.hypot(dv[0], dv[1], dv[2]);
  const cosI = -(b.pos[0] * dv[0] + b.pos[1] * dv[1] + b.pos[2] * dv[2]) / (r * delta || 1);
  const lit = (1 + Math.max(-1, Math.min(1, cosI))) / 2;
  return b.def.H + 5 * Math.log10(Math.max(1e-9, (r / AU_KM) * (delta / AU_KM))) - 2.5 * Math.log10(Math.max(0.01, lit));
}
