// The sky behind the globe (sky.ts): precession checked against Meeus's worked example, the planets against JPL
// Horizons (astrometric J2000 RA/Dec, distance and magnitude, from the Earth's centre, 500@399, the Moon's,
// 500@301, and Mars', 500@499), spectral types in words, and picking the brightest point near a click.
import { describe, it, expect } from 'vitest';
import {
  brightestNear,
  describeSpectrum,
  planetsSeenFrom,
  sunSeenFrom,
  nearbyWorldSeenFrom,
  precessionMatrix,
  raDecOf,
  skyFrame,
  skyFrameJ2000,
  skyUnit,
  moonDistanceKm,
  AU_KM,
  type PlanetId,
} from '../src/index.ts';

/** Angle between two places, degrees. */
function sep(a: { ra: number; dec: number }, b: { ra: number; dec: number }): number {
  const u = skyUnit(a.ra, a.dec),
    v = skyUnit(b.ra, b.dec);
  return (Math.acos(Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])) * 180) / Math.PI;
}
const apply = (m: number[], v: number[]): number[] => [0, 1, 2].map((i) => m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2]);

describe('precession', () => {
  it('Meeus example 21.b: theta Persei from J2000 to 2028 Nov 13.19 TD', () => {
    const ms = (2462088.69 - 2440587.5) * 86_400_000;
    const p = raDecOf(apply(precessionMatrix(ms), skyUnit(41.054063, 49.22775)));
    expect(p.ra).toBeCloseTo(41.547214, 4);
    expect(p.dec).toBeCloseTo(49.348483, 4);
  });

  it('skyFrameJ2000 is the precession, then the sidereal turn', () => {
    const ms = Date.UTC(2026, 11, 4);
    const v = skyUnit(101.287, -16.716); // Sirius, J2000
    const a = apply(skyFrameJ2000('earth', ms), v),
      b = apply(skyFrame('earth', ms), apply(precessionMatrix(ms), v));
    for (let i = 0; i < 3; i++) expect(a[i]).toBeCloseTo(b[i], 12);
    // 27 years of precession move Sirius about a third of a degree
    expect(sep(raDecOf(apply(precessionMatrix(ms), v)), { ra: 101.287, dec: -16.716 })).toBeGreaterThan(0.25);
  });
});

/** JPL Horizons, astrometric RA/Dec (ICRF, degrees), APmag, delta (AU). */
const HORIZONS: Record<'earth' | 'moon' | 'mars', Record<string, Partial<Record<PlanetId, [number, number, number, number]>>>> = {
  earth: {
    '2026-12-04': {
      mercury: [234.066123394, -18.107733932, -0.683, 1.26770225481064],
      venus: [208.001386675, -9.553010959, -4.853, 0.44695818359762],
      mars: [155.486004597, 12.765742304, 0.372, 1.15126295748132],
      jupiter: [149.02597182, 13.443333168, -2.212, 4.98714657826558],
      saturn: [7.990618555, 0.647338058, 0.622, 8.93978099411697],
      uranus: [60.937318115, 20.602081861, 5.6, 18.4542349775691],
      neptune: [1.707308389, -0.782367595, 7.728, 29.5284103394292],
    },
    '2030-06-01': {
      mercury: [46.036141952, 14.525264301, -0.091, 1.01369923371981],
      venus: [32.532022303, 11.017354659, -3.941, 1.23466276406971],
      mars: [66.681600561, 22.051994283, 1.248, 2.52633292639985],
      jupiter: [227.941053443, -16.644228551, -2.498, 4.42800550978385],
      saturn: [57.779743663, 18.256711426, 0.172, 10.090000481612],
      uranus: [76.664266933, 22.925775694, 5.763, 20.1963395526708],
      neptune: [11.989776716, 3.527939569, 7.788, 30.3824638254895],
    },
  },
  moon: {
    '2026-12-04': {
      mercury: [234.148484726, -18.11627504, -0.684, 1.26575651187584],
      venus: [208.094748198, -9.551846279, -4.863, 0.44444769797705],
      mars: [155.407826428, 12.809252918, 0.367, 1.14933670626766],
      jupiter: [149.005259597, 13.453132518, -2.213, 4.98540989044131],
      saturn: [7.991744479, 0.649878222, 0.623, 8.94235569151221],
      uranus: [60.930866791, 20.60147341, 5.601, 18.4559657004699],
      neptune: [1.708193142, -0.781474894, 7.728, 29.5309396540556],
    },
    '2030-06-01': {
      mercury: [45.987567772, 14.502427887, -0.098, 1.01114577304661],
      venus: [32.467577298, 10.989078862, -3.947, 1.23239369245022],
      mars: [66.683061333, 22.051717042, 1.246, 2.52361782930267],
      jupiter: [227.951185529, -16.648117238, -2.497, 4.43059817494628],
      saturn: [57.777770493, 18.255583822, 0.171, 10.0873121323572],
      uranus: [76.665788828, 22.925805009, 5.762, 20.1936690738677],
      neptune: [11.985968493, 3.526173483, 7.788, 30.3809030251499],
    },
  },
  mars: {
    '2026-12-04': {
      mercury: [282.310857741, -23.723901635, 1.19, 1.61151607021968],
      venus: [313.236492295, -19.585053294, -2.139, 0.98015954040492],
      earth: [335.489915835, -12.76394748, -1.815, 1.15143362226018],
      jupiter: [147.088367097, 13.614239007, -2.797, 3.84495489777626],
      saturn: [4.498111623, -0.887243144, 0.932, 9.90579764043947],
      uranus: [57.248815199, 19.727462483, 5.633, 18.4840279411693],
      neptune: [0.776469632, -1.233606859, 7.824, 30.5441106632312],
    },
    '2030-06-01': {
      mercury: [260.352054219, -25.361579583, 0.568, 1.62105870926704],
      venus: [273.628828239, -25.386656979, -3.084, 1.66217734440748],
      earth: [246.680511182, -22.051977815, -1.949, 2.52636093039315],
      jupiter: [234.584434971, -18.822611216, -1.547, 6.87092677737016],
      saturn: [54.925130506, 16.908933331, -0.398, 7.60668119381728],
      uranus: [78.090704038, 22.999324773, 5.477, 17.7075584810727],
      neptune: [8.216150982, 1.816955255, 7.711, 29.049266534766],
    },
  },
};

/** How close (arcminutes): Standish's Table 1 leaves Jupiter and Saturn a few arcminutes out (their mutual pull, the
 *  "great inequality", is not in the mean elements); the others come within a fraction of an arcminute. On screen a
 *  degree is about 20 px, so even Saturn's error is a pixel or two. */
const TOLERANCE: Record<PlanetId, number> = { mercury: 0.5, venus: 0.5, earth: 0.5, mars: 0.5, jupiter: 3, saturn: 6, uranus: 0.5, neptune: 1 };

describe('the planets, against JPL Horizons', () => {
  for (const world of ['earth', 'moon', 'mars'] as const)
    for (const [date, want] of Object.entries(HORIZONS[world]))
      it(`from ${world === 'mars' ? 'Mars' : `the ${world === 'earth' ? 'Earth' : 'Moon'}`}, ${date} 0h UT`, () => {
        const ms = Date.parse(date + 'T00:00:00Z');
        const seen = planetsSeenFrom(world, ms);
        expect(seen.map((p) => p.id).sort(), 'the other seven').toEqual(Object.keys(want).sort());
        for (const p of seen) {
          const [ra, dec, mag, dist] = want[p.id]!;
          const off = sep(raDecOf(p.dir), { ra, dec });
          expect(off * 60, `${p.name}, arcminutes off`).toBeLessThan(TOLERANCE[p.id]);
          expect(Math.abs(p.dist - dist) / dist, `${p.name} distance`).toBeLessThan(0.001);
          expect(Math.abs(p.mag - mag), `${p.name} magnitude`).toBeLessThan(0.3);
        }
      });

  it('the Moon is near enough to shift Venus by a few arcminutes (parallax)', () => {
    const ms = Date.parse('2026-12-04T00:00:00Z');
    const e = planetsSeenFrom('earth', ms).find((p) => p.id === 'venus')!,
      m = planetsSeenFrom('moon', ms).find((p) => p.id === 'venus')!;
    expect(sep(raDecOf(e.dir), raDecOf(m.dir))).toBeGreaterThan(0.05);
  });

  it('the sun from the Earth, the Moon and Mars, against Horizons', () => {
    const ms = Date.parse('2026-12-04T00:00:00Z');
    const want = {
      earth: [249.921926387, -22.15295863, -26.773, 0.98573527145773],
      moon: [250.05925928, -22.159906709, -26.776, 0.9843135647917],
      mars: [298.156068144, -22.642284778, -25.686, 1.62627836660349],
    } as const;
    for (const [world, [ra, dec, mag, dist]] of Object.entries(want)) {
      const s = sunSeenFrom(world as keyof typeof want, ms);
      expect(sep(raDecOf(s.dir), { ra, dec }) * 60, `${world}, arcminutes off`).toBeLessThan(1);
      expect(Math.abs(s.dist - dist) / dist).toBeLessThan(0.0005);
      expect(Math.abs(s.mag - mag)).toBeLessThan(0.05);
    }
  });

  /** Horizons, 301 from 500@399, 2026-12-04 0h UT: astrometric RA, Dec, APmag, illuminated fraction. */
  const MOON_FROM_EARTH = [191.906206101, -9.381681588, -8.611, 0.228145];
  it('the Moon from the Earth and the Earth from the Moon, against Horizons', () => {
    const ms = Date.parse('2026-12-04T00:00:00Z');
    const moon = nearbyWorldSeenFrom('earth', ms),
      earth = nearbyWorldSeenFrom('moon', ms);
    expect(sep(raDecOf(moon.dir), { ra: MOON_FROM_EARTH[0], dec: MOON_FROM_EARTH[1] }) * 60, 'arcminutes off').toBeLessThan(15);
    expect(Math.abs(moon.mag - MOON_FROM_EARTH[2])).toBeLessThan(0.3);
    expect(Math.abs(moon.lit - MOON_FROM_EARTH[3])).toBeLessThan(0.02);
    // the same line, the other way; lit as much as the Moon is dark
    expect(sep(raDecOf(earth.dir), raDecOf(moon.dir.map((v) => -v)))).toBeLessThan(1e-9);
    expect(Math.abs(earth.lit - (1 - moon.lit))).toBeLessThan(0.01);
    expect(earth.mag).toBeLessThan(-15);
  });

  it('the Moon’s distance, against Horizons (centre to centre)', () => {
    expect(Math.abs(moonDistanceKm(Date.parse('2026-12-04T00:00:00Z')) - 0.0026107271678 * AU_KM)).toBeLessThan(1000);
    expect(Math.abs(moonDistanceKm(Date.parse('2030-06-01T00:00:00Z')) - 0.00271578948959 * AU_KM)).toBeLessThan(1000);
  });
});

describe('spectral types in words', () => {
  it.each([
    ['A1Vm', 'white', 'main-sequence star'],
    ['M1-2Ia-Iab', 'red', 'supergiant'],
    ['K1.5IIIFe-0.5', 'orange', 'giant'],
    ['F7:Ib-II', 'yellow-white', 'supergiant'],
    ['K5+III', 'orange', 'giant'],
    ['B8Ia:', 'blue-white', 'supergiant'],
    ['G2IV', 'yellow', 'subgiant'],
    ['gK0', 'orange', 'giant'],
    ['DA2', 'white', 'white dwarf'],
    ['WC8+O9I', 'blue', 'Wolf-Rayet star'],
    ['B2', 'blue-white', ''],
  ])('%s: %s %s', (sp, colour, kind) => {
    expect(describeSpectrum(sp)).toEqual({ colour, kind });
  });
});

describe('picking in the sky', () => {
  it('the brightest within the radius, not the nearest; nothing outside it', () => {
    const xs = [10, 13, 100, NaN],
      ys = [10, 10, 100, 10],
      mags = [5.5, 1.2, -1, -3];
    expect(brightestNear(xs, ys, mags, 10, 10, 6)).toBe(1);
    expect(brightestNear(xs, ys, mags, 10, 10, 2)).toBe(0);
    expect(brightestNear(xs, ys, mags, 50, 50, 6)).toBe(-1);
  });
});
