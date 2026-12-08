// The Moon base kit (lunar.ts): its modules, packing a lander, and the flight there.
import { describe, it, expect } from 'vitest';
import {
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

  it('the core base fits on one lander, the whole kit on three', () => {
    const core = Object.fromEntries(CORE_MODULES.map((m) => [m, 1]));
    expect(manifestTonnes(core)).toBeLessThanOrEqual(PAYLOAD_PER_LAUNCH);
    const kit = Object.fromEntries(MODULE_IDS.filter((m) => MODULES[m].unique && MODULES[m].packable).map((m) => [m, 1]));
    expect(manifestTonnes(kit)).toBeLessThan(BASE_PAYLOAD_MAX);
  });
});

describe('packing a lander', () => {
  it('takes up to 60 t of packable modules, each one-off module once per base', () => {
    expect(checkManifest({ habitat: 1, solar: 4 }, [])).toBeNull();
    expect(checkManifest({}, [])).toMatch(/Pack something/);
    expect(checkManifest({ habitat: 2 }, [])).toMatch(/only gets one habitat/);
    expect(checkManifest({ habitat: 1 }, [{ habitat: 1 }])).toMatch(/only gets one habitat/);
    expect(checkManifest({ solar: 41 }, [])).toMatch(/Too heavy: 61.5 t/);
    expect(checkManifest({ lander: 1 }, [])).toMatch(/can't be packed/);
    expect(checkManifest({ rocket: 1 }, [])).toMatch(/can't be packed/);
    expect(checkManifest({ solar: 1.5 }, [])).toMatch(/Bad count/);
    expect(checkManifest({ solar: -1 }, [])).toMatch(/Bad count/);
    expect(checkManifest(null, [])).toMatch(/Pack something/);
  });

  it('a base gets 180 t in all', () => {
    const full = { solar: 40 }; // 60 t
    expect(checkManifest(full, [full, full])).toBeNull();
    expect(checkManifest({ solar: 1 }, [full, full, full])).toMatch(/only get 0 t more/);
    expect(checkManifest({ habitat: 1 }, [full, full, { solar: 34 }])).toMatch(/only get 9 t more/);
  });

  it('adds and takes away', () => {
    expect(addManifest({ solar: 1 }, { solar: 2, dish: 1 })).toEqual({ solar: 3, dish: 1 });
    expect(addManifest({ solar: 1, dish: 1 }, { dish: 1 }, -1)).toEqual({ solar: 1 });
  });
});

describe('the flight', () => {
  it('follows Apollo 11: 102 h 45 min to touchdown', () => {
    expect(FLIGHT_MS / H).toBeCloseTo(102.75);
    expect(flightAt(1 * H).phase).toBe('earth-orbit');
    expect(flightAt(10 * H).phase).toBe('coast');
    expect(flightAt(80 * H).phase).toBe('lunar-orbit');
    expect(flightAt(102.6 * H).phase).toBe('descent');
    expect(flightAt(103 * H).phase).toBe('landed');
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
});
