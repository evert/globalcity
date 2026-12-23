import { afterEach, describe, expect, it } from 'vitest';
import {
  checkManifest,
  LAUNCH_PLACES,
  LAUNCH_REGIONS,
  launchPlace,
  launchTakes,
  MISSION_KINDS,
  MISSIONS,
  MOON_BASE,
  placesIn,
  regionsFor,
  type LaunchPlace,
  type MissionKind,
  type SpaceProgram,
} from '../src/index.ts';

const told = (kinds: MissionKind[], done: MissionKind[] = []): SpaceProgram => ({
  done,
  cant: Object.fromEntries(kinds.map((k) => [k, null])),
  research: {},
  failChance: 0,
  nextScience: {},
  fireLevel: 0,
});
const EARLY: MissionKind[] = ['probe', 'weather', 'comms', 'crewed', 'lander'];
const regions = (s: SpaceProgram) => regionsFor(s).map((r) => r.id);

describe('launch places', () => {
  it('has one for every mission', () => {
    for (const k of MISSION_KINDS) {
      expect(launchPlace(k), k).toBeTruthy();
      expect(launchPlace(k).price, k).toBe(MISSIONS[k].price);
    }
    expect(new Set(LAUNCH_PLACES.map((p) => p.id)).size).toBe(LAUNCH_PLACES.length);
    expect(launchPlace('marscargo')).toBe(launchPlace('marscrew'));
  });
  it('hides what its mayor hasn’t found', () => {
    expect(regions(told(EARLY))).toEqual(['orbit', 'moon']);
    expect(regions(told([...EARLY, 'mars']))).toEqual(['orbit', 'moon', 'mars']);
    expect(regions(told([...EARLY, 'venusprobe', 'jupiterprobe']))).toEqual(['orbit', 'moon', 'venus', 'deep']);
    const deep = placesIn('deep', told([...EARLY, 'jupiterprobe', 'ioprobe', 'sunprobe', 'mercuryprobe']));
    expect(deep.map((p) => p.body)).toEqual(['sun', 'mercury', 'jupiter', 'io']);
    // (my base on Mars once its site is claimed)
    expect(placesIn('mars', told(['mars'])).map((p) => p.id)).toEqual(['mars']);
    expect(placesIn('mars', told(['mars', 'marscargo'])).map((p) => p.id)).toEqual(['marsbase', 'mars']);
  });
  it('opens the Moon base after the crewed orbit', () => {
    const moon = launchPlace('lander');
    expect([moon.open(told(EARLY)), moon.open(told(EARLY, ['probe', 'crewed']))]).toEqual([false, true]);
  });

  describe('a made-up shipyard and asteroid', () => {
    const yard: LaunchPlace = {
      ...launchPlace('lander'),
      id: 'yard',
      region: 'orbit',
      body: 'earth',
      name: 'Yard',
      pack: {
        ...MOON_BASE,
        payloadT: 30,
        crewSeats: 10,
        seatT: 0.5,
        modules: [],
        machines: [],
        goods: ['steel', 'hydrogen'],
        goodCaps: { steel: { landerMax: 30, packStep: 1 }, hydrogen: { landerMax: 30_000, packStep: 1000 } },
      },
      price: 1_000_000,
      dv: { city: 0 },
      shown: () => true,
      open: () => true,
    };
    const rock: LaunchPlace = { ...launchPlace('sunprobe'), id: 'rock', region: 'asteroids', weightT: 5, dv: { city: 5 }, shown: () => true };
    afterEach(() => {
      LAUNCH_PLACES.splice(-2);
      LAUNCH_REGIONS.splice(-1);
    });
    it('are rows of the table, and nothing else', () => {
      LAUNCH_PLACES.push(yard, rock);
      LAUNCH_REGIONS.push({ id: 'asteroids', name: 'Asteroids', faces: [], grid: true });
      const s = told(EARLY);
      expect(regions(s)).toEqual(['orbit', 'moon', 'asteroids']);
      expect(placesIn('orbit', s).map((p) => p.id)).toContain('yard');
      const load = { steel: 20, hydrogen: 5000 };
      expect(checkManifest(load, 10, undefined, yard.pack)).toBeNull();
      expect(checkManifest(load, 11, undefined, yard.pack)).not.toBeNull();
      expect(checkManifest({ ...load, steel: 21 }, 10, undefined, yard.pack), 'too heavy').not.toBeNull();
      expect(checkManifest({ habitat: 1 }, 0, undefined, yard.pack), 'no modules').not.toBeNull();
      // (its cargo out of the same stock as the rocket's own)
      expect(launchTakes(yard, load, 10)).toEqual({ steel: 70, hydrogen: 5000 });
      expect(launchTakes(rock)).toEqual({ steel: 25, hydrogen: 1500 });
    });
  });
});
