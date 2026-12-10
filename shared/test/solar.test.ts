// The solar system in space (solar.ts): where the bodies are (against rough known distances), their own axes (true
// rotations; a moon facing its planet; the game worlds as on their maps), their orbits and how bright they look.
import { describe, it, expect } from 'vitest';
import { AU_KM, BODIES, BODY, type BodyId, applyFrame, apparentMagnitude, bodyFrame, orbitPath, skyFrameJ2000, solarSystem } from '../src/index.ts';

const T = Date.UTC(2026, 11, 10, 12);
const sys = solarSystem(T);
const pos = (id: BodyId): number[] => sys.get(id)!.pos;
const apart = (a: BodyId, b: BodyId): number => {
  const p = pos(a),
    q = pos(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

describe('where the bodies are', () => {
  it('has every body, the sun at the middle', () => {
    expect(sys.size).toBe(BODIES.length);
    expect(Math.hypot(...pos('sun'))).toBe(0);
  });
  it('puts the planets at their distances from the sun', () => {
    // (between perihelion and aphelion)
    const range: Record<string, [number, number]> = {
      mercury: [0.3, 0.47],
      venus: [0.71, 0.73],
      earth: [0.98, 1.02],
      mars: [1.38, 1.67],
      jupiter: [4.95, 5.46],
      saturn: [9.0, 10.1],
      uranus: [18.3, 20.1],
      neptune: [29.8, 30.4],
    };
    for (const [id, [lo, hi]] of Object.entries(range)) {
      const d = apart(id as BodyId, 'sun') / AU_KM;
      expect(d, id).toBeGreaterThan(lo);
      expect(d, id).toBeLessThan(hi);
    }
  });
  it('puts the moons round their planets', () => {
    const range: Record<string, [string, number, number]> = {
      moon: ['earth', 356_000, 407_000],
      phobos: ['mars', 9_200, 9_550],
      deimos: ['mars', 23_400, 23_500],
      io: ['jupiter', 420_000, 424_000],
      callisto: ['jupiter', 1_860_000, 1_900_000],
      titan: ['saturn', 1_180_000, 1_260_000],
      iapetus: ['saturn', 3_400_000, 3_700_000],
      titania: ['uranus', 434_000, 438_000],
      triton: ['neptune', 354_000, 356_000],
    };
    for (const [id, [planet, lo, hi]] of Object.entries(range)) {
      const d = apart(id as BodyId, planet as BodyId);
      expect(d, id).toBeGreaterThan(lo);
      expect(d, id).toBeLessThan(hi);
    }
  });
  it('moves a moon round in its period', () => {
    const io = BODY.io;
    const a = solarSystem(T),
      b = solarSystem(T + (io.period! / 4) * 86_400_000);
    const rel = (s: typeof a) => {
      const p = s.get('io')!.pos,
        j = s.get('jupiter')!.pos;
      return [p[0] - j[0], p[1] - j[1], p[2] - j[2]];
    };
    const u = rel(a),
      v = rel(b);
    const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / Math.hypot(...u) / Math.hypot(...v);
    expect(Math.acos(cos)).toBeCloseTo(Math.PI / 2, 1); // a quarter of the way round
  });
});

describe('their own axes', () => {
  it('are a rotation for every body', () => {
    for (const def of BODIES) {
      const f = bodyFrame(def.id, T, sys);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          const d = f[i * 3] * f[j * 3] + f[i * 3 + 1] * f[j * 3 + 1] + f[i * 3 + 2] * f[j * 3 + 2];
          expect(d, `${def.id} ${i}${j}`).toBeCloseTo(i === j ? 1 : 0, 9);
        }
      // (right-handed: not a mirror)
      const det = f[0] * (f[4] * f[8] - f[5] * f[7]) - f[1] * (f[3] * f[8] - f[5] * f[6]) + f[2] * (f[3] * f[7] - f[4] * f[6]);
      expect(det, def.id).toBeCloseTo(1, 9);
    }
  });
  it('are the game worlds’ own, as their maps', () => {
    for (const id of ['earth', 'moon', 'mars'] as const) expect(bodyFrame(id, T, sys)).toEqual(skyFrameJ2000(id, T));
  });
  it('turn a moon’s longitude 0 to its planet', () => {
    for (const id of ['io', 'titan', 'triton'] as const) {
      const p = pos(id),
        q = pos(BODY[id].parent!);
      const to = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const l = Math.hypot(...to);
      const local = applyFrame(
        bodyFrame(id, T, sys),
        to.map((v) => v / l),
      );
      expect(local[2], id).toBeGreaterThan(0.99);
    }
  });
  it('point the Earth’s north at the pole star', () => {
    // Polaris: RA 2h 31m 49s, Dec +89° 15′ 51″ (J2000); skyUnit axes x RA 90°, y north, z RA 0
    const north = applyFrame(skyFrameJ2000('earth', T), [0, 1, 0], true);
    expect(north[1]).toBeGreaterThan(0.9999);
  });
});

describe('orbits', () => {
  it('close on themselves', () => {
    for (const id of ['moon', 'io', 'titan', 'mars'] as const) {
      const pts = orbitPath(id, T, 64);
      expect(pts).toHaveLength(65);
      const a = pts[0],
        b = pts[64];
      const r = Math.hypot(...a);
      // (a planet's moves on a little in a turn; a moon's apses turn; the Moon's most of all)
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / r, id).toBeLessThan(0.08);
    }
  });
});

describe('how bright', () => {
  const earth = pos('earth');
  it('ranks them as the sky does', () => {
    const mag = (id: BodyId) => apparentMagnitude(sys.get(id)!, earth);
    expect(mag('sun')).toBeCloseTo(-26.74, 0);
    expect(mag('venus')).toBeLessThan(-3.5);
    expect(mag('jupiter')).toBeGreaterThan(-3);
    expect(mag('jupiter')).toBeLessThan(-1.5);
    expect(mag('uranus')).toBeGreaterThan(5);
    expect(mag('neptune')).toBeGreaterThan(7.5);
    expect(mag('titan')).toBeGreaterThan(7.5);
    expect(mag('titan')).toBeLessThan(9.5);
  });
});
