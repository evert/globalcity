// The night sky behind the globe (client/src/globe.ts): precession of the stars' J2000 places to the date, and the
// planets where they really are, seen from the Earth or from the Moon. Directions are unit vectors in the axes of
// skyUnit (sun.ts): x towards right ascension 90, y north, z right ascension 0, on the mean equator of J2000 unless
// said otherwise. Cosmetic only.
import { copy } from './copy/index.ts';
import { moonEquatorial, skyFrame, skyUnit } from './sun.ts';
import type { WorldId } from './worlds.ts';

const RAD = Math.PI / 180;
/** Days since J2000.0 (Unix ms; UT, near enough to TT for this). */
const daysJ2000 = (ms: number): number => ms / 86_400_000 + 2440587.5 - 2451545.0;
/** TT - UT, seconds (about 69 s in the 2020s): the planets move by Terrestrial Time. */
const DELTA_T = 69;
/** One astronomical unit, km, and the speed of light in AU per day. */
export const AU_KM = 149_597_870.7;
const C_AU_DAY = 173.1446327;
/** The Earth's mass over the Moon's: the Earth sits this much nearer the Earth-Moon barycentre. */
const EARTH_MOON_MASS = 81.30057;

type M3 = number[];
const mul = (a: M3, b: M3): M3 => {
  const r = new Array<number>(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
};
const apply = (m: M3, v: readonly number[]): [number, number, number] => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
const transpose = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];

/**
 * Precession from the mean equator and equinox of J2000 to those of the date `ms` (IAU 1976: Lieske et al. 1977, as in
 * Meeus, Astronomical Algorithms, ch. 21): a 3x3 matrix (rows) on skyUnit vectors. The equinox drifts about 50" a
 * year, so by the 2020s the J2000 star places are a third of a degree off without it. Works back in time too.
 */
export function precessionMatrix(ms: number): number[] {
  const t = daysJ2000(ms) / 36525;
  const as = RAD / 3600;
  const zeta = (2306.2181 * t + 0.30188 * t * t + 0.017998 * t ** 3) * as,
    z = (2306.2181 * t + 1.09468 * t * t + 0.018203 * t ** 3) * as,
    th = (2004.3109 * t - 0.42665 * t * t - 0.041833 * t ** 3) * as;
  const cz = Math.cos(zeta),
    sz = Math.sin(zeta),
    cZ = Math.cos(z),
    sZ = Math.sin(z),
    ct = Math.cos(th),
    st = Math.sin(th);
  // in the usual axes (X to the equinox, Y to RA 90, Z north)
  const p = [cz * ct * cZ - sz * sZ, -sz * ct * cZ - cz * sZ, -st * cZ, cz * ct * sZ + sz * cZ, -sz * ct * sZ + cz * cZ, -st * sZ, cz * st, -sz * st, ct];
  // skyUnit's axes are (Y, Z, X)
  const k = [1, 2, 0];
  const r = new Array<number>(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = p[k[i] * 3 + k[j]];
  return r;
}

/** skyFrame for J2000 directions (the star catalogue, the planets): precessed to the date first. */
export const skyFrameJ2000 = (world: WorldId, ms: number): number[] => mul(skyFrame(world, ms), precessionMatrix(ms));

/** Right ascension and declination (degrees) of a skyUnit vector. */
export function raDecOf(v: readonly number[]): { ra: number; dec: number } {
  const n = Math.hypot(v[0], v[1], v[2]);
  const ra = Math.atan2(v[0], v[2]) / RAD;
  return { ra: ra < 0 ? ra + 360 : ra, dec: Math.asin(v[1] / n) / RAD };
}

/** The Moon's distance from the Earth's centre at `ms`, km (Meeus ch. 47, its largest terms; within a thousand km or so). */
export function moonDistanceKm(ms: number): number {
  const d = daysJ2000(ms);
  const D = (297.8502 + 12.19074912 * d) * RAD,
    Mp = (134.9634 + 13.06499295 * d) * RAD;
  return (
    385_000.56 -
    20_905.355 * Math.cos(Mp) -
    3_699.111 * Math.cos(2 * D - Mp) -
    2_955.968 * Math.cos(2 * D) -
    569.925 * Math.cos(2 * Mp) +
    246.158 * Math.cos(2 * D - 2 * Mp)
  );
}

/** A planet with its own orbit in ELEMENTS (the Earth's is the Earth-Moon barycentre's). */
type Orbit = Exclude<PlanetId, 'earth'> | 'emb';

export type PlanetId = 'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune';

/**
 * The planets' orbits: Standish, E.M., "Keplerian Elements for Approximate Positions of the Major Planets" (JPL Solar
 * System Dynamics, https://ssd.jpl.nasa.gov/planets/approx_pos.html), Table 1, valid 1800-2050, mean ecliptic and
 * equinox of J2000. Per body: a (AU), e, I, L, long. perihelion, long. node (degrees), each with its rate per Julian
 * century. Then the magnitude at 1 AU from both the sun and us (Meeus ch. 41, after the Explanatory Supplement).
 */
const ELEMENTS: Record<Orbit, { el: number[]; rate: number[] }> = {
  mercury: {
    el: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    rate: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  },
  venus: {
    el: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
    rate: [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  },
  emb: {
    el: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
    rate: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  },
  mars: {
    el: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    rate: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  },
  jupiter: {
    el: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    rate: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  },
  saturn: {
    el: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    rate: [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  },
  uranus: {
    el: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503],
    rate: [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
  },
  neptune: {
    el: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
    rate: [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
  },
};

/** The planets as the sky shows them: name, and a colour (as the eye sees them in a telescope, brightened). */
export const PLANETS: { id: PlanetId; name: string; colour: string }[] = [
  { id: 'mercury', name: 'Mercury', colour: '#c9bfb2' },
  { id: 'venus', name: 'Venus', colour: '#fff6dc' },
  { id: 'earth', name: 'Earth', colour: '#9cc8ff' }, // (seen from Mars)
  { id: 'mars', name: 'Mars', colour: '#ff9466' },
  { id: 'jupiter', name: 'Jupiter', colour: '#f5e2c0' },
  { id: 'saturn', name: 'Saturn', colour: '#f0dca0' },
  { id: 'uranus', name: 'Uranus', colour: '#bdeef2' },
  { id: 'neptune', name: 'Neptune', colour: '#8fa8ff' },
];

/** Heliocentric position (AU), mean ecliptic of J2000, at `t` Julian centuries (TT) since J2000. */
function helioEcliptic(id: Orbit, t: number): [number, number, number] {
  const { el, rate } = ELEMENTS[id];
  const [a, e, I, L, wbar, node] = el.map((v, k) => v + rate[k] * t);
  let M = ((((L - wbar) % 360) + 540) % 360) - 180;
  M *= RAD;
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = a * (Math.cos(E) - e),
    yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const w = (wbar - node) * RAD,
    O = node * RAD,
    i = I * RAD;
  const cw = Math.cos(w),
    sw = Math.sin(w),
    cO = Math.cos(O),
    sO = Math.sin(O),
    ci = Math.cos(i),
    si = Math.sin(i);
  return [
    (cw * cO - sw * sO * ci) * xp + (-sw * cO - cw * sO * ci) * yp,
    (cw * sO + sw * cO * ci) * xp + (-sw * sO + cw * cO * ci) * yp,
    sw * si * xp + cw * si * yp,
  ];
}

/** J2000 obliquity of the ecliptic. */
const EPS = 23.43928 * RAD;
/** An ecliptic vector (x to the equinox, y to longitude 90, z north) as a skyUnit vector on the J2000 equator. */
export const eclToSky = (v: readonly number[]): [number, number, number] => [
  v[1] * Math.cos(EPS) - v[2] * Math.sin(EPS),
  v[1] * Math.sin(EPS) + v[2] * Math.cos(EPS),
  v[0],
];
/** A skyUnit vector on the J2000 equator as an ecliptic one (eclToSky's other way). */
export const skyToEcl = (v: readonly number[]): [number, number, number] => [
  v[2],
  v[0] * Math.cos(EPS) + v[1] * Math.sin(EPS),
  -v[0] * Math.sin(EPS) + v[1] * Math.cos(EPS),
];

/** The Moon's centre from the Earth's, AU, as a skyUnit vector on the J2000 equator. */
function moonFromEarth(ms: number): [number, number, number] {
  const m = moonEquatorial(ms); // (of date)
  const u = apply(transpose(precessionMatrix(ms)), skyUnit(m.ra, m.dec));
  const r = moonDistanceKm(ms) / AU_KM;
  return [u[0] * r, u[1] * r, u[2] * r];
}
/** The Moon's centre from the Earth's at `ms`, km (skyUnit axes on the J2000 equator, as solarSystem's): for the
 *  flights to it (flightplan.ts). */
export const moonFromEarthKm = (ms: number): number[] => moonFromEarth(ms).map((v) => v * AU_KM);

export interface PlanetPlace {
  id: PlanetId;
  name: string;
  colour: string;
  /** direction from the observer, skyUnit axes, J2000 (light-time corrected: where we see it) */
  dir: [number, number, number];
  /** distance from the observer and from the sun, AU */
  dist: number;
  sunDist: number;
  /** apparent visual magnitude, and the phase angle (degrees: 0 full, 180 new) */
  mag: number;
  phase: number;
}

/** Visual magnitude from the distances (AU) and phase angle (degrees); `ringTilt` is Saturn's ring opening (rad). */
function magnitude(id: PlanetId, r: number, delta: number, i: number, ringTilt: number): number {
  const base = 5 * Math.log10(r * delta);
  switch (id) {
    case 'earth': // (Mallama & Hilton 2018)
      return -3.99 + base - 0.00106 * i + 0.0002054 * i * i;
    case 'mercury':
      return -0.42 + base + 0.038 * i - 0.000273 * i * i + 0.000002 * i ** 3;
    case 'venus':
      return -4.4 + base + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i ** 3;
    case 'mars':
      return -1.52 + base + 0.016 * i;
    case 'jupiter':
      return -9.4 + base + 0.005 * i;
    case 'saturn': {
      const sb = Math.abs(Math.sin(ringTilt));
      return -8.88 + base - 2.6 * sb + 1.25 * sb * sb + 0.044 * i; // (the sun-observer difference in ring longitude ~ the phase angle)
    }
    case 'uranus':
      return -7.19 + base;
    case 'neptune':
      return -6.87 + base;
  }
}

/**
 * The seven other planets at `ms` as seen from a world's centre (the Earth's, the Moon's, or Mars': from there the
 * Earth is one of them): directions on the J2000 equator (turn them with skyFrameJ2000, as the stars), distances and
 * magnitudes. Each is where it was when the light we see left it. Within an arcminute or two of JPL's ephemeris over
 * 1800-2050 (shared/test/sky.test.ts).
 */
/** The observer's place from the sun (skyUnit axes, AU) at `t` Julian centuries (TT): a world's centre. */
function observer(world: WorldId, t: number, moon: readonly number[]): number[] {
  if (world === 'mars' || world === 'venus') return eclToSky(helioEcliptic(world, t));
  const emb = eclToSky(helioEcliptic('emb', t));
  const k = 1 / (1 + EARTH_MOON_MASS),
    f = world === 'moon' ? 1 - k : -k; // (the Earth is the barycentre less the Moon's share; the Moon the rest of the way)
  return [emb[0] + moon[0] * f, emb[1] + moon[1] * f, emb[2] + moon[2] * f];
}

/** Where the sun, a planet, the Earth or the Moon is at `ms`, from the sun (AU, skyUnit axes on the J2000 equator;
 *  geometric, no light time). For the solar system view (solar.ts). */
export function heliocentric(id: PlanetId | 'moon' | 'sun', ms: number): [number, number, number] {
  if (id === 'sun') return [0, 0, 0];
  const t = (daysJ2000(ms) + DELTA_T / 86400) / 36525;
  if (id === 'earth' || id === 'moon') {
    const o = observer(id, t, moonFromEarth(ms));
    return [o[0], o[1], o[2]];
  }
  return eclToSky(helioEcliptic(id, t));
}

/** The sun's radius, km (IAU nominal). */
export const SUN_RADIUS_KM = 695_700;

/** The sun at `ms` as seen from a world's centre: its direction on the J2000 equator (as planetsSeenFrom's),
 *  distance (AU) and apparent magnitude (-26.74 at 1 AU). */
export function sunSeenFrom(world: WorldId, ms: number): { dir: [number, number, number]; dist: number; mag: number } {
  const t = (daysJ2000(ms) + DELTA_T / 86400) / 36525;
  const o = observer(world, t, moonFromEarth(ms));
  const dist = Math.hypot(o[0], o[1], o[2]);
  return { dir: [-o[0] / dist, -o[1] / dist, -o[2] / dist], dist, mag: -26.74 + 5 * Math.log10(dist) };
}

/**
 * The other world close by at `ms`: the Moon from the Earth's centre, or the Earth from the Moon's (Mars has none). Its
 * direction on the J2000 equator, distance (km), how much of its face is lit (0..1) and its apparent magnitude
 * (the Moon after Allen, the Earth after Mallama & Hilton 2018).
 */
export function nearbyWorldSeenFrom(world: 'earth' | 'moon', ms: number): { dir: [number, number, number]; km: number; lit: number; mag: number } {
  const m = moonFromEarth(ms),
    b = world === 'earth' ? m : [-m[0], -m[1], -m[2]]; // (AU, from the observer)
  const sun = sunSeenFrom(world, ms),
    S = sun.dir.map((v) => v * sun.dist);
  const d = Math.hypot(b[0], b[1], b[2]);
  const toSun = [S[0] - b[0], S[1] - b[1], S[2] - b[2]],
    r = Math.hypot(toSun[0], toSun[1], toSun[2]);
  const i = Math.acos(Math.max(-1, Math.min(1, -(toSun[0] * b[0] + toSun[1] * b[1] + toSun[2] * b[2]) / (r * d)))) / RAD; // phase angle
  const km = d * AU_KM;
  const mag =
    world === 'earth' ? -12.73 + 0.026 * i + 4e-9 * i ** 4 + 5 * Math.log10(km / 384_400) : -3.99 + 5 * Math.log10(r * d) - 0.00106 * i + 0.0002054 * i * i;
  return { dir: [b[0] / d, b[1] / d, b[2] / d], km, lit: (1 + Math.cos(i * RAD)) / 2, mag };
}

export function planetsSeenFrom(world: WorldId, ms: number): PlanetPlace[] {
  const t = (daysJ2000(ms) + DELTA_T / 86400) / 36525;
  const moon = moonFromEarth(ms);
  const k = 1 / (1 + EARTH_MOON_MASS);
  /** Heliocentric position at `tt` (skyUnit axes, AU): the Earth is the barycentre less the Moon's share. */
  const helio = (id: PlanetId, tt: number): number[] => {
    if (id !== 'earth') return eclToSky(helioEcliptic(id, tt));
    const emb = eclToSky(helioEcliptic('emb', tt));
    return [emb[0] - moon[0] * k, emb[1] - moon[1] * k, emb[2] - moon[2] * k];
  };
  // the observer, from the sun
  const self: PlanetId = world === 'mars' || world === 'venus' ? world : 'earth';
  const obs = observer(world, t, moon);
  const R = Math.hypot(obs[0], obs[1], obs[2]);
  return PLANETS.filter((p) => p.id !== self).map(({ id, name, colour }) => {
    let p = helio(id, t);
    let d = [p[0] - obs[0], p[1] - obs[1], p[2] - obs[2]];
    for (let n = 0; n < 2; n++) {
      // light time: the planet where it was when the light left
      const tau = Math.hypot(d[0], d[1], d[2]) / C_AU_DAY / 36525;
      p = helio(id, t - tau);
      d = [p[0] - obs[0], p[1] - obs[1], p[2] - obs[2]];
    }
    const dist = Math.hypot(d[0], d[1], d[2]),
      sunDist = Math.hypot(p[0], p[1], p[2]);
    const phase = Math.acos(Math.max(-1, Math.min(1, (sunDist * sunDist + dist * dist - R * R) / (2 * sunDist * dist)))) / RAD;
    let ringTilt = 0;
    if (id === 'saturn') {
      // the ring plane's tilt to us (Meeus ch. 45), from Saturn's ecliptic place (of date, near enough)
      const ex = d[2],
        ey = d[0] * Math.cos(EPS) + d[1] * Math.sin(EPS),
        ez = -d[0] * Math.sin(EPS) + d[1] * Math.cos(EPS);
      const lam = Math.atan2(ey, ex) + 1.397 * t * RAD,
        beta = Math.asin(ez / dist);
      const ri = (28.075216 - 0.012998 * t) * RAD,
        rO = (169.50847 + 1.394681 * t) * RAD;
      ringTilt = Math.asin(Math.sin(ri) * Math.cos(beta) * Math.sin(lam - rO) - Math.cos(ri) * Math.sin(beta));
    }
    return { id, name, colour, dir: [d[0] / dist, d[1] / dist, d[2] / dist], dist, sunDist, mag: magnitude(id, sunDist, dist, phase, ringTilt), phase };
  });
}

/**
 * A star's spectral type in words: its colour (from the class letter, O blue to M red) and what kind of star (from the
 * luminosity class: V main sequence, IV subgiant, III giant, II bright giant, I supergiant). Either may be missing.
 */
export function describeSpectrum(sp: string): { colour: string; kind: string } {
  const m = /^(sd|d|g|c)?([OBAFGKMSCNRWD])[0-9.]*(?:[-/][OBAFGKM]?[0-9.]*)?[:+ ]*(.*)$/.exec(sp.trim());
  if (!m) return { colour: '', kind: '' };
  const [, prefix, cls, rest] = m;
  const colours: Record<string, string> = {
    O: copy.sky.describeSpectrum.blue,
    B: copy.sky.describeSpectrum.blueWhite,
    A: copy.sky.describeSpectrum.white,
    F: copy.sky.describeSpectrum.yellowWhite,
    G: copy.sky.describeSpectrum.yellow,
    K: copy.sky.describeSpectrum.orange,
    M: copy.sky.describeSpectrum.red,
    S: copy.sky.describeSpectrum.red,
    C: copy.sky.describeSpectrum.deepRed,
    N: copy.sky.describeSpectrum.deepRed,
    R: copy.sky.describeSpectrum.red,
    W: copy.sky.describeSpectrum.blue,
    D: copy.sky.describeSpectrum.white,
  };
  const colour = colours[cls] ?? '';
  if (cls === 'D') return { colour, kind: copy.sky.describeSpectrum.whiteDwarf };
  if (cls === 'W') return { colour, kind: copy.sky.describeSpectrum.wolfRayetStar };
  if (cls === 'C' || cls === 'N' || cls === 'R') return { colour, kind: copy.sky.describeSpectrum.carbonStar };
  const lum = /^(Ia0|Ia\+|Iab|Ia|Ib|III|II|IV|VI|V|I|0)/.exec(rest)?.[1];
  const kinds: Record<string, string> = {
    V: copy.sky.describeSpectrum.mainSequenceStar,
    IV: copy.sky.describeSpectrum.subgiant,
    III: copy.sky.describeSpectrum.giant,
    II: copy.sky.describeSpectrum.brightGiant,
    VI: copy.sky.describeSpectrum.subdwarf,
  };
  const kind = lum
    ? (kinds[lum] ?? copy.sky.describeSpectrum.supergiant)
    : prefix === 'sd'
      ? copy.sky.describeSpectrum.subdwarf
      : prefix === 'd'
        ? copy.sky.describeSpectrum.mainSequenceStar
        : prefix === 'g'
          ? copy.sky.describeSpectrum.giant
          : prefix === 'c'
            ? copy.sky.describeSpectrum.supergiant
            : '';
  return { colour, kind };
}

/**
 * What a click in the sky picks: of the points within `radius` of (x, y), the brightest (lowest magnitude), so a
 * bright star wins over the faint ones crowding round it. Points not on screen have NaN for x. Returns the index, or -1.
 */
export function brightestNear(xs: ArrayLike<number>, ys: ArrayLike<number>, mags: ArrayLike<number>, x: number, y: number, radius: number): number {
  let best = -1;
  const r2 = radius * radius;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i] - x,
      dy = ys[i] - y;
    if (dx * dx + dy * dy <= r2 && (best < 0 || mags[i] < mags[best])) best = i;
  }
  return best;
}
