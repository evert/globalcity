// The Moon base kit (lunar.ts): its modules, packing a lander, and the flight there.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  copy,
  flightHomeAt,
  HOME_H,
  HOME_MS,
  LUNAR_ORBIT_KM,
  MOON_R_KM,
  PARKING_ORBIT_KM,
  FLIGHT_H,
  EARTH_KM,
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
  lunarAt,
  lunarCoastPath,
  lunarPlan,
  lunarTime,
  moonFromEarthKm,
  workImage,
} from '../src/index.ts';

const H = 3_600_000;
// a flight at the real pace (its plan: flightplan.ts), and where it is at flight hour h
const LAUNCH = Date.UTC(2026, 6, 20);
const OUTWARD = { from: { on: 'earth' }, to: { on: 'moon' } } as const;
const out = lunarPlan({ launchAt: LAUNCH, arriveAt: LAUNCH + FLIGHT_MS, ...OUTWARD }, { pole: [0, 1, 0], pad: [1, 0, 0], clock: (t) => t });
const home = lunarPlan(
  { launchAt: LAUNCH, arriveAt: LAUNCH + HOME_MS, from: OUTWARD.to, to: OUTWARD.from },
  { pole: [0, 1, 0], splash: [0, 0, 1], clock: (t) => t },
);
const moonAt = (plan: typeof out, h: number): number[] => moonFromEarthKm(lunarTime(plan, h));
const at = (plan: typeof out, h: number): number[] => lunarAt(plan, h, moonAt(plan, h));
const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const r = (p: readonly number[]): number => Math.hypot(p[0], p[1], p[2]);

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

  it('its art fills its footprint; one that moves while it runs has a strip of whole frames of that size', () => {
    // (a PNG's size: big-endian at bytes 16 and 20)
    const size = (url: string): [number, number] => {
      const png = fs.readFileSync(new URL(`../../client/public${url}`, import.meta.url));
      return [png.readUInt32BE(16), png.readUInt32BE(20)];
    };
    const moving = [];
    for (const id of MODULE_IDS) {
      const def = CUSTOM_BUILDINGS[`moon_${id}`];
      expect(size(def.image), id).toEqual([def.w * 16, def.h * 16]);
      if (!def.workFrames) continue;
      moving.push(id);
      expect(def.workFrameMs).toBeGreaterThan(0);
      expect(size(workImage(def)), `${id}'s work frames`).toEqual([def.workFrames * def.w * 16, def.h * 16]);
    }
    expect(moving).toEqual(['he3mine']);
  });

  it('the core base fits one lander, and leaves out the control centre (disabled till it does something)', () => {
    const core = Object.fromEntries(CORE_MODULES.map((m) => [m, 1]));
    expect(CORE_MODULES).not.toContain('control');
    expect(checkManifest(core, 1)).toBeNull();
    expect(manifestTonnes(core)).toBeLessThanOrEqual(PAYLOAD_PER_LAUNCH);
  });
});

describe('packing a lander', () => {
  it('takes up to 30 t of packable modules and supplies, never a control centre', () => {
    expect(checkManifest({ habitat: 1, solar: 4 }, 0)).toBeNull();
    expect(checkManifest({ habitat: 1, food: 100, water: 100, oxygen: 100, hydrogen: 100 }, 4)).toBeNull();
    expect(checkManifest({ water: 2.5 }, 4), 'by the kg').toBe(copy.moonBuildings.checkManifest.badCount);
    expect(checkManifest({ hydrogen: 101 }, 4)).toMatch(/at most 100 kg of hydrogen/);
    expect(checkManifest({ habitat: 1, charge: 1 }, 4), 'no more fuel cell charge').toMatch(/charge can't be packed/);
    expect(checkManifest({ habitat: 1, water: 200 }, 4), '100 kg of water a lander').toMatch(/at most 100 kg of water/);
    expect(checkManifest({ food: 101 }, 4)).toMatch(/at most 100 kg of food/);
    expect(checkManifest({}, 0)).toMatch(/Pack something/);
    expect(checkManifest({}, 4), 'just the crew').toBeNull();
    expect(checkManifest({}, 5)).toMatch(/seats 4/);
    expect(checkManifest({ control: 1 }, 0), 'disabled till it does something').toMatch(/control can't be packed/);
    expect(
      checkManifest({ habitat: 2, solar: 2 }, 0, () => true),
      'most modules: as many as fit',
    ).toBeNull();
    expect(checkManifest({ dish: 2 }, 0), 'one radio dish a base').toMatch(/only gets one radio dish/);
    expect(checkManifest({ dish: 1 }, 0)).toBeNull();
    expect(
      checkManifest({ dish: 1 }, 0, (id) => id === 'dish'),
      'one there or on its way',
    ).toMatch(/only gets one radio dish/);
    expect(checkManifest({ solar: 21 }, 0)).toMatch(/Too heavy. A lander carries 30 t, this is 31.5 t/);
    expect(checkManifest({ solar: 20 }, 0)).toBeNull();
    expect(checkManifest({ solar: 20 }, 1), 'crew weigh 100 kg each').toMatch(/this is 30.1 t/);
    expect(checkManifest({ lander: 1, habitat: 1 }, 0), 'an extra lander: heavy').toBeNull();
    expect(checkManifest({ lander: 2 }, 0), 'one a launch').toMatch(/Too heavy/);
    expect(checkManifest({ rocket: 1 }, 0)).toMatch(/can't be packed/);
    expect(checkManifest({ solar: 1.5 }, 0)).toMatch(/Bad count/);
    expect(checkManifest({ solar: -1 }, 0)).toMatch(/Bad count/);
    expect(checkManifest(null, 0)).toMatch(/Pack something/);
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
    const m = { launchAt: 1000, arriveAt: 1000 + FLIGHT_MS / 10, ...OUTWARD },
      mid = flightAt(FLIGHT_MS / 2);
    expect(missionFlight(m, 1000 + FLIGHT_MS / 20)).toEqual({
      ...mid,
      km: expect.closeTo(mid.km, 3),
      kmS: expect.closeTo(mid.kmS, 6),
      progress: expect.closeTo(mid.progress, 6),
    });
  });

  it('speeds up and slows down in the burns, not between them', () => {
    // km/s on the path, over 10 seconds from hour h (round the Moon, as the Moon: its own way round left out)
    const speed = (h: number): number => {
      const m = moonAt(out, h);
      return dist(lunarAt(out, h, m), lunarAt(out, h + 10 / 3600, m)) / 10;
    };
    expect(speed(0)).toBeLessThan(1); // off the pad
    expect(speed(0.15)).toBeGreaterThan(speed(0.05));
    expect(speed(1)).toBeCloseTo(speed(2), 1); // coasting round the parking orbit
    expect(speed(FLIGHT_H.tli - 0.01)).toBeGreaterThan(speed(1) + 2); // trans-lunar injection
    expect(speed(FLIGHT_H.loi + 0.09)).toBeLessThan(speed(FLIGHT_H.loi - 0.1)); // into lunar orbit
    expect(speed(FLIGHT_H.land - 0.01)).toBeLessThan(speed(FLIGHT_H.descent - 0.1) / 4); // down to the surface
    // no jumps anywhere: never more than the fastest burn's speed (and the Moon's own) between two points a minute apart
    for (let h = 0; h < FLIGHT_H.land; h += 1 / 60) expect(dist(at(out, h), at(out, h + 1 / 60)) / 60).toBeLessThan(13.5);
  });

  it('draws a path that holds together: orbit, transfer, lunar orbit, the surface', () => {
    expect(r(at(out, 1))).toBeCloseTo(PARKING_ORBIT_KM, 0);
    // no jumps where one part hands over to the next
    expect(dist(at(out, FLIGHT_H.tli - 1e-6), at(out, FLIGHT_H.tli + 1e-6))).toBeLessThan(10);
    expect(dist(at(out, FLIGHT_H.loi - 1e-6), at(out, FLIGHT_H.loi + 1e-6))).toBeLessThan(10);
    expect(dist(at(out, 78), moonAt(out, 78))).toBeCloseTo(LUNAR_ORBIT_KM, 0);
    expect(dist(at(out, FLIGHT_H.land), moonAt(out, FLIGHT_H.land))).toBeCloseTo(MOON_R_KM, 0);
    // it goes out and round: the burn on the far side of the Earth from where it meets the Moon
    const tli = at(out, FLIGHT_H.tli),
      moon = moonAt(out, FLIGHT_H.loi);
    expect(tli[0] * moon[0] + tli[1] * moon[1] + tli[2] * moon[2]).toBeLessThan(-0.99 * r(tli) * r(moon));
    const t = lunarTime(out, 1),
      path = lunarCoastPath(out, t, moonFromEarthKm(t)).ahead;
    expect(dist(path[path.length - 1], moon)).toBeCloseTo(LUNAR_ORBIT_KM, 0);
    for (let i = 1; i < path.length; i++) if (dist(path[i], moon) > 60_000) expect(r(path[i])).toBeGreaterThan(r(path[i - 1]));
  });
});

describe('the flight home', () => {
  it('is the flight out backwards, then the entry: off the Moon, round it, the coast, into the sea', () => {
    const phases: string[] = [];
    for (let h = 0; h <= HOME_H + 0.1; h += 0.05) {
      const p = flightHomeAt(h * H).phase;
      if (phases.at(-1) !== p) phases.push(p);
    }
    expect(phases).toEqual(['ascent', 'lunar-orbit', 'coast-home', 'entry', 'landed']);
    expect(HOME_H).toBeCloseTo(FLIGHT_H.land - FLIGHT_H.tli + 0.25, 6);
  });
  it('starts on the Moon and ends on the Earth, in the sea at its spot', () => {
    expect(dist(at(home, 0), moonAt(home, 0))).toBeCloseTo(MOON_R_KM, 0);
    expect(dist(at(home, HOME_H), [0, 0, EARTH_KM])).toBeLessThan(1);
    // the coast home slows as it climbs out of the Moon's pull and speeds up falling to the Earth
    const mid = flightHomeAt((HOME_H / 2) * H).kmS,
      late = flightHomeAt((FLIGHT_H.land - FLIGHT_H.tli - 1) * H).kmS;
    expect(late).toBeGreaterThan(mid);
  });
});
