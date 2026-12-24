import { describe, expect, it } from 'vitest';
import { LAUNCH_PLACES, launchPlace, MISSION_KINDS, MISSIONS, placesIn, regionsFor, type MissionKind, type SpaceProgram } from '../src/index.ts';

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
    expect(deep.map((p) => p.body)).toEqual(['mercury', 'jupiter', 'io']);
    // (the solar watch probe is among the Earth's missions, and opens no Deep space tab)
    expect(regions(told([...EARLY, 'sunprobe']))).toEqual(['orbit', 'moon']);
    expect(placesIn('orbit', told([...EARLY, 'sunprobe'])).map((p) => p.id)).toContain('sunprobe');
    // (my base on Mars once its site is claimed)
    expect(placesIn('mars', told(['mars'])).map((p) => p.id)).toEqual(['mars']);
    expect(placesIn('mars', told(['mars', 'marscargo'])).map((p) => p.id)).toEqual(['marsbase', 'mars']);
  });
  it('opens the Moon base after the crewed orbit', () => {
    const moon = launchPlace('lander');
    expect([moon.open(told(EARLY)), moon.open(told(EARLY, ['probe', 'crewed']))]).toEqual([false, true]);
  });
});
