// The Moon base kit (lunar.ts): its modules, packing a lander, and the flight there.
import { describe, it, expect } from 'vitest';
import {
  flightPoint,
  transferPath,
  LUNAR_ORBIT_KM,
  MOON_DIST_KM,
  MOON_R_KM,
  PARKING_ORBIT_KM,
  BASE_PAYLOAD_MAX,
  FLIGHT_H,
  FLIGHT_MS,
  MODULES,
  MODULE_IDS,
  PAYLOAD_PER_LAUNCH,
  CORE_MODULES,
  CUSTOM_BUILDINGS,
  TOOLS,
  addManifest,
  checkManifest,
  flightAt,
  manifestTonnes,
  missionFlight,
  moduleOfKind,
  moduleTool,
} from '../src/index.ts';

const H = 3_600_000;

describe('the kit', () => {
  it('every module is a tool and a custom building of its footprint', () => {
    for (const id of MODULE_IDS) {
      const t = TOOLS[moduleTool(id)];
      expect(t.custom).toBe(`moon_${id}`);
      expect(CUSTOM_BUILDINGS[t.custom!]).toMatchObject({ w: MODULES[id].w, h: MODULES[id].h, noPower: true });
      expect(moduleOfKind(t.custom!)).toBe(id);
    }
    expect(moduleOfKind('spaceport')).toBeNull();
  });

  it('the core base takes two landers, the whole kit three', () => {
    const core = Object.fromEntries(CORE_MODULES.map((m) => [m, 1]));
    expect(manifestTonnes(core)).toBeGreaterThan(PAYLOAD_PER_LAUNCH);
    expect(manifestTonnes(core)).toBeLessThanOrEqual(2 * PAYLOAD_PER_LAUNCH);
    const kit = Object.fromEntries(MODULE_IDS.filter((m) => MODULES[m].unique && MODULES[m].packable).map((m) => [m, 1]));
    expect(manifestTonnes(kit)).toBeLessThan(BASE_PAYLOAD_MAX);
  });
});

describe('packing a lander', () => {
  it('takes up to 30 t of packable modules, each one-off module once per base', () => {
    expect(checkManifest({ habitat: 1, solar: 4 }, [])).toBeNull();
    expect(checkManifest({}, [])).toMatch(/Pack something/);
    expect(checkManifest({ control: 2 }, [])).toMatch(/only gets one control centre/);
    expect(checkManifest({ control: 1 }, [{ control: 1 }])).toMatch(/only gets one control centre/);
    expect(checkManifest({ habitat: 2, dish: 2 }, [{ habitat: 1 }]), 'most modules: as many as fit').toBeNull();
    expect(checkManifest({ solar: 21 }, [])).toMatch(/Too heavy: 31.5 t/);
    expect(checkManifest({ lander: 1 }, [])).toMatch(/can't be packed/);
    expect(checkManifest({ rocket: 1 }, [])).toMatch(/can't be packed/);
    expect(checkManifest({ solar: 1.5 }, [])).toMatch(/Bad count/);
    expect(checkManifest({ solar: -1 }, [])).toMatch(/Bad count/);
    expect(checkManifest(null, [])).toMatch(/Pack something/);
  });

  it('a base gets 90 t in all', () => {
    const full = { solar: 20 }; // 30 t
    expect(checkManifest(full, [full, full])).toBeNull();
    expect(checkManifest({ solar: 1 }, [full, full, full])).toMatch(/only get 0 t more/);
    expect(checkManifest({ habitat: 1 }, [full, full, { solar: 14 }])).toMatch(/only get 9 t more/);
  });

  it('adds and takes away', () => {
    expect(addManifest({ solar: 1 }, { solar: 2, dish: 1 })).toEqual({ solar: 3, dish: 1 });
    expect(addManifest({ solar: 1, dish: 1 }, { dish: 1 }, -1)).toEqual({ solar: 1 });
  });
});

describe('the flight', () => {
  it('follows Apollo 11 to lunar orbit, circles the Moon twice and lands: 80 h 3 min to touchdown', () => {
    expect(FLIGHT_MS / H).toBeCloseTo(80.05);
    expect(flightAt(1 * H).phase).toBe('earth-orbit');
    expect(flightAt(10 * H).phase).toBe('coast');
    expect(flightAt(78 * H).phase).toBe('lunar-orbit');
    expect(flightAt(79.9 * H).phase).toBe('descent');
    expect(flightAt(81 * H).phase).toBe('landed');
  });

  it('slows on the way out and speeds up again near the Moon', () => {
    const start = flightAt(FLIGHT_H.tli * H + 60_000),
      mid = flightAt(50 * H),
      end = flightAt(FLIGHT_H.loi * H - 1);
    expect(start.kmS).toBeGreaterThan(10);
    expect(mid.kmS).toBeLessThan(1.5);
    expect(end.kmS).toBeGreaterThan(mid.kmS);
    expect(end.km).toBeGreaterThan(370_000);
    expect(end.progress).toBeGreaterThan(0.99);
    // Apollo 11 was about 300,000 km out after two days
    expect(flightAt(49 * H).km).toBeGreaterThan(250_000);
    expect(flightAt(49 * H).km).toBeLessThan(340_000);
  });

  it('a sped-up flight is the same flight, faster', () => {
    const m = { launchAt: 1000, landAt: 1000 + FLIGHT_MS / 1000 };
    expect(missionFlight(m, 1000 + FLIGHT_MS / 2000)).toEqual(flightAt(FLIGHT_MS / 2));
  });

  it('speeds up and slows down in the burns, not between them', () => {
    // km/s on the path, over 10 seconds from hour h
    const speed = (h: number): number => {
      const p = flightPoint(h),
        q = flightPoint(h + 10 / 3600);
      return Math.hypot(q.x - p.x, q.y - p.y) / 10;
    };
    expect(speed(0)).toBeLessThan(1); // off the pad
    expect(speed(0.15)).toBeGreaterThan(speed(0.05));
    expect(speed(1)).toBeCloseTo(speed(2), 1); // coasting round the parking orbit
    expect(speed(FLIGHT_H.tli - 0.01)).toBeGreaterThan(speed(1) + 2); // trans-lunar injection
    expect(speed(FLIGHT_H.loi + 0.09)).toBeLessThan(speed(FLIGHT_H.loi - 0.1)); // into lunar orbit
    expect(speed(FLIGHT_H.land - 0.01)).toBeLessThan(speed(FLIGHT_H.descent - 0.1) / 4); // down to the surface
    // no jumps anywhere: never more than the fastest burn's speed between two points a minute apart
    for (let h = 0; h < FLIGHT_H.land; h += 1 / 60) {
      const p = flightPoint(h),
        q = flightPoint(h + 1 / 60);
      expect(Math.hypot(q.x - p.x, q.y - p.y) / 60).toBeLessThan(12.5);
    }
  });

  it('draws a path that holds together: orbit, transfer, lunar orbit, the surface', () => {
    const d = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
    const r = (p: { x: number; y: number }): number => Math.hypot(p.x, p.y);
    expect(r(flightPoint(1))).toBeCloseTo(PARKING_ORBIT_KM, 0);
    // no jumps where one part hands over to the next (a few hundred km at most, on a 384,000 km trip)
    expect(d(flightPoint(FLIGHT_H.tli - 1e-6), flightPoint(FLIGHT_H.tli + 1e-6))).toBeLessThan(400);
    expect(d(flightPoint(FLIGHT_H.loi - 1e-6), flightPoint(FLIGHT_H.loi + 1e-6))).toBeLessThan(400);
    const moon = { x: MOON_DIST_KM, y: 0 };
    expect(d(flightPoint(78), moon)).toBeCloseTo(LUNAR_ORBIT_KM, 0);
    expect(d(flightPoint(FLIGHT_H.land), moon)).toBeCloseTo(MOON_R_KM, 0);
    // it goes out and round: the burn on the far side of the Earth from where it meets the Moon
    const path = transferPath();
    expect(path[0].x).toBeLessThan(0);
    expect(d(path[path.length - 1], moon)).toBeLessThan(LUNAR_ORBIT_KM + 300);
    for (let i = 1; i < path.length; i++) expect(r(path[i])).toBeGreaterThan(r(path[i - 1]));
  });
});
