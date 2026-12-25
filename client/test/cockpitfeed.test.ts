// The cockpit's feed (cockpitfeed.ts): the stages each mission's lamps show, and where a flight to the Moon is.
import { describe, expect, it } from 'vitest';
import { FLIGHT_H, FLIGHT_MS, MARS_ENTRY_MS, MISSION_KINDS, MISSIONS, copy, type FlightInfo, tripOf } from '@globalcity/shared';
import { SHIP_SEATS, SHIP_SUPPLY_DAYS, bodiesOf, lifeLamp, lunarFeed, shipFeed, shipStages, stagesOf } from '../src/cockpitfeed.ts';

const H = 3_600_000;
const lander = (launchAt: number, cx: number | null = 10): FlightInfo => ({
  id: 'l1',
  kind: 'lander',
  cityName: 'Testville',
  mayor: 'Tester',
  color: '#f00',
  ownerId: 'o',
  n: 1,
  crew: 0,
  bare: false,
  ...tripOf('lander'),
  launchAt,
  arriveAt: launchAt + FLIGHT_MS,
  leaveAt: null,
  endAt: null,
  cx,
  cy: cx,
});
const at = (m: FlightInfo, h: number) => lunarFeed(m, m.launchAt + h * H, h, 1, { x: 0, y: 0 }, { x: 384_400, y: 0 }, []);

describe('stagesOf', () => {
  it('gives each mission its own stages, from its legs', () => {
    expect(stagesOf(MISSIONS.weather.legs)).toEqual(['ASCENT', 'POLAR ORB']);
    expect(stagesOf(MISSIONS.comms.legs)).toEqual(['ASCENT', 'EARTH ORB', 'GTO BURN', 'TRANSFER', 'GEO BURN', 'GEO ORBIT']);
    expect(stagesOf(MISSIONS.probe.legs)).toEqual(['ASCENT', 'EARTH ORB']);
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
    expect(stage(78)).toBe('LUNAR ORB');
    expect(stage(FLIGHT_H.descent + 0.1)).toBe('DESCENT');
  });
  it('counts down to the next burn', () => {
    expect(at(m, 1).next?.name).toBe('TLI');
    expect(at(m, 30).next?.name).toBe('LOI');
    expect(at(m, 30).next?.ms).toBeCloseTo((FLIGHT_H.loi - 30) * H, -3);
    expect(at(m, 78).next?.name).toBe('PDI');
    expect(at(m, FLIGHT_H.descent + 0.1).next?.name).toBe('LAND');
  });
  it('holds in lunar orbit, with no countdown, till a site is picked', () => {
    const first = lander(1_000_000, null);
    expect(at(first, 30).next?.name).toBe('LOI');
    const f = at(first, 90);
    expect(f.hold).toBe('PICK A SITE');
    expect(f.next).toBeNull();
  });
});

describe('shipFeed', () => {
  const D = 86_400_000,
    t0 = 10 * 60_000,
    t1 = 3 * D;
  const ship = (marsLand?: FlightInfo['marsLand']): FlightInfo => ({
    ...{
      id: 's1',
      kind: 'marscrew',
      ...tripOf('marscrew'),
      cityName: 'Testville',
      mayor: 'Tester',
      color: '#f00',
      ownerId: 'o',
      crew: 4,
    },
    ...{
      launchAt: 0,
      arriveAt: t1,
      leaveAt: null,
      endAt: null,
      ...(marsLand ? { marsLand } : {}),
    },
  });
  const o = { x: 0, y: 0 };
  const feed = (m: FlightInfo, now: number, round: { x: number; y: number } | null = null) =>
    shipFeed(m, now, {
      t0,
      t1,
      kmS: 30,
      from: 'sun',
      burning: false,
      earth: { x: 1.5e8, y: 0 },
      planet: { x: 0, y: 2.2e8 },
      craft: o,
      path: [o],
      round,
    });
  const F = copy.cockpit.marsFeed;
  const stage = (m: FlightInfo, now: number) => {
    const f = feed(m, now);
    return f.stages[f.stage];
  };

  it('has Mars and the Earth for a crew to Mars', () => {
    expect(bodiesOf('marscrew')).toEqual(['mars', 'earth']);
  });
  it('fits every stage on a lamp, eight of them', () => {
    const names = shipStages(ship(), t0, t1).map((s) => s.name);
    expect(names).toHaveLength(8);
    for (const n of names) expect(n.length).toBeLessThanOrEqual(10);
  });
  it('follows the stages through the flight', () => {
    const land = { x: 1, y: 1, at: t1 + D, down: t1 + D + 60_000 };
    const m = ship(land);
    expect(stage(m, 1000)).toBe(F.ascent);
    expect(stage(m, t0 + 1000)).toBe(F.tmiBurn);
    expect(stage(m, D)).toBe(F.cruise);
    expect(stage(m, t1 - 1000)).toBe(F.moiBurn);
    expect(stage(m, t1 + 1000)).toBe(F.marsOrbit);
    expect(stage(m, land.at - MARS_ENTRY_MS + 1000)).toBe(F.entry);
    expect(stage(m, land.at + 1000)).toBe(F.descent);
  });
  it('counts down to the next burn, then to the way down once a spot is picked', () => {
    const m = ship({ x: 1, y: 1, at: t1 + D, down: t1 + D + 60_000 });
    expect(feed(m, 1000).next?.name).toBe(F.tmi);
    expect(feed(m, D).next?.name).toBe(F.moi);
    expect(feed(m, t1 + 1000).next).toMatchObject({ name: F.edl, ms: D - 1000 - MARS_ENTRY_MS });
    expect(feed(m, t1 + D + 1000).next?.name).toBe(F.land);
  });
  it('holds round Mars with no countdown till a spot is picked', () => {
    const f = feed(ship(), t1 + 1000);
    expect(f.hold).toBe(copy.cockpit.lunarFeed.pickSite);
    expect(f.next).toBeNull();
    expect(feed(ship(), D).hold).toBeNull();
  });
  it("has the ship's panel: the crew in their seats, the sun round about, Mars once there", () => {
    const f = feed(ship(), D);
    expect(f.style).toBe('ship');
    expect(f.crew).toEqual({ aboard: 4, seats: SHIP_SEATS });
    expect(f.scope.title).toBe(F.transfer);
    expect(f.scope.rings.map((r) => r.r)).toEqual([1.5e8, 2.2e8]);
    expect(feed(ship(), t1 + 1000, { x: 4000, y: 0 }).scope.title).toBe(F.orbitScope);
  });
  it('lights the life lamps by what the crew carry for the way left', () => {
    expect(feed(ship(), D).life).toEqual({ o2: 'ok', h2o: 'ok', food: 'ok', power: 'ok' });
    // (to Mars in 3 days: plenty; round Mars with a day left of what they brought: little to spare; none: out)
    expect(lifeLamp(4, 1, 0, 3 * D)).toBe('ok');
    expect(lifeLamp(4, 1, (SHIP_SUPPLY_DAYS - 1) * D, 0)).toBe('low');
    expect(lifeLamp(4, 1, (SHIP_SUPPLY_DAYS - 1) * D, 2 * D)).toBe('out');
    expect(lifeLamp(4, 1, SHIP_SUPPLY_DAYS * D, 0)).toBe('out');
    expect(lifeLamp(0, 1, 0, D)).toBe('off');
  });
});
