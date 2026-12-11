// The cockpit's feed (cockpitfeed.ts): the stages each mission's lamps show, and where a flight to the Moon is.
import { describe, expect, it } from 'vitest';
import { FLIGHT_H, FLIGHT_MS, MISSION_KINDS, MISSIONS, type MissionInfo } from '@globalcity/shared';
import { bodiesOf, lunarFeed, stagesOf } from '../src/cockpitfeed.ts';

const H = 3_600_000;
const lander = (launchAt: number, cx: number | null = 10): MissionInfo => ({
  cityName: 'Testville',
  mayor: 'Tester',
  ownerId: 'o',
  n: 1,
  launchAt,
  landAt: launchAt + FLIGHT_MS,
  cx,
  cy: cx,
});
const at = (m: MissionInfo, h: number) => lunarFeed(m, m.launchAt + h * H, h, 1, { x: 0, y: 0 }, { x: 384_400, y: 0 }, []);

describe('stagesOf', () => {
  it('gives each mission its own stages, from its legs', () => {
    expect(stagesOf(MISSIONS.weather.legs)).toEqual(['ASCENT', 'POLAR ORB']);
    expect(stagesOf(MISSIONS.comms.legs)).toEqual(['ASCENT', 'EARTH ORB', 'GTO BURN', 'TRANSFER', 'GEO BURN', 'GEO ORBIT']);
    expect(stagesOf(MISSIONS.orbiter.legs)).toEqual(['ASCENT', 'EARTH ORB', 'TLI BURN', 'COAST', 'LOI BURN', 'LUNAR ORB']);
    expect(stagesOf(MISSIONS.lander.legs)).toHaveLength(8);
  });
  it('fits every name on a lamp', () => {
    for (const k of MISSION_KINDS) for (const s of stagesOf(MISSIONS[k].legs)) expect(s.length).toBeLessThanOrEqual(10);
  });
  it('shows the Earth alone for satellites, the Moon first for flights there', () => {
    expect(bodiesOf('weather')).toEqual(['earth']);
    expect(bodiesOf('lander')).toEqual(['moon', 'earth']);
  });
});

describe('lunarFeed', () => {
  const m = lander(1_000_000);
  it('follows the stages through the flight', () => {
    const stage = (h: number) => {
      const f = at(m, h);
      return f.stages[f.stage];
    };
    expect(stage(0.05)).toBe('ASCENT');
    expect(stage(1)).toBe('EARTH ORB');
    expect(stage(FLIGHT_H.tli - 0.05)).toBe('TLI BURN');
    expect(stage(30)).toBe('COAST');
    expect(stage(FLIGHT_H.loi + 0.05)).toBe('LOI BURN');
    expect(stage(90)).toBe('LUNAR ORB');
    expect(stage(FLIGHT_H.descent + 0.1)).toBe('DESCENT');
  });
  it('counts down to the next burn', () => {
    expect(at(m, 1).next?.name).toBe('TLI');
    expect(at(m, 30).next?.name).toBe('LOI');
    expect(at(m, 30).next?.ms).toBeCloseTo((FLIGHT_H.loi - 30) * H, -3);
    expect(at(m, 90).next?.name).toBe('PDI');
    expect(at(m, FLIGHT_H.descent + 0.1).next?.name).toBe('LAND');
  });
  it('looks at the Moon on the way there, ahead in orbit', () => {
    expect(at(m, 30).defaultLook).toBe('moon');
    expect(at(m, 1).defaultLook).toBe('ahead');
  });
  it('holds in lunar orbit, with no countdown, till a site is picked', () => {
    const first = lander(1_000_000, null);
    expect(at(first, 30).next?.name).toBe('LOI');
    const f = at(first, 90);
    expect(f.hold).toBe('PICK A SITE');
    expect(f.next).toBeNull();
  });
});
