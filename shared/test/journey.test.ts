// Which view shows a flight followed all the way (journey.ts): the flat map at its ends, where that draws it, space
// between, at every pace.
import { describe, expect, it } from 'vitest';
import {
  CHUNK,
  FLIGHT_MS,
  HOME_MS,
  LIFTOFF_MS,
  PAD_COUNTDOWN_MS,
  ignitionOf,
  MISSIONS,
  cameDownAt,
  capsulesNow,
  groundLegAt,
  landersNow,
  nextGroundLeg,
  onPad,
  type FlightInfo,
  type MissionKind,
  tripOf,
} from '../src/index.ts';

const T = Date.UTC(2026, 11, 15);
const PAD = { x: 4000, y: 1500 },
  SEA = { x: 4100, y: 1520 },
  BASE = { cx: 20, cy: 10 },
  LAND = onPad({ x: 1300, y: 660 });
const flight = (kind: MissionKind, speed: number, o: Partial<FlightInfo> = {}): FlightInfo => {
  const m = MISSIONS[kind];
  const arriveAt = T + Math.max(LIFTOFF_MS, m.flightMs / speed),
    leaveAt = m.stayMs === null ? null : arriveAt + m.stayMs / speed;
  return {
    ...{ id: 'f', kind, ownerId: 'a', cityName: 'A', mayor: 'A', color: '#fff', crew: m.crew, ...tripOf(kind, PAD, SEA) },
    ...{ launchAt: T, arriveAt, leaveAt, endAt: leaveAt === null ? null : leaveAt + m.homeMs / speed },
    ...o,
  };
};
const out = (speed: number, o: Partial<FlightInfo> = {}): FlightInfo => flight('lander', speed, { ...BASE, to: { on: 'moon', at: LAND }, ...o });
const home = (speed: number, o: Partial<FlightInfo> = {}): FlightInfo =>
  out(speed, { from: { on: 'moon', at: LAND }, to: { on: 'earth', at: SEA }, arriveAt: T + HOME_MS / speed, ...o });
/** The views a flight goes through, as 'earth up', 'space', 'moon down'. */
const views = (f: FlightInfo, end: number): string[] => {
  const seen: string[] = [];
  for (let i = 0; i <= 20_000; i++) {
    const l = groundLegAt(f, T + ((end - T) * i) / 20_000);
    const v = l ? `${l.world} ${l.way}` : 'space';
    if (seen[seen.length - 1] !== v) seen.push(v);
  }
  return seen;
};

describe('which view shows a flight', () => {
  for (const speed of [1, 10, 200])
    it(`goes from the ground to space and down again, ${speed} times as fast`, () => {
      const crew = flight('crewed', speed);
      expect(views(crew, crew.endAt! + 5000)).toEqual(['earth up', 'space', 'earth down']);
      expect(views(out(speed), T + FLIGHT_MS / speed + 5000)).toEqual(['earth up', 'space', 'moon down']);
      expect(views(home(speed), T + HOME_MS / speed + 5000)).toEqual(['moon up', 'space', 'earth down']);
    });

  it('is the flat map just while that draws it', () => {
    const crew = flight('crewed', 10),
      lander = out(10),
      back = home(10);
    for (const [f, end] of [
      [crew, crew.endAt!],
      [lander, lander.arriveAt],
      [back, back.arriveAt],
    ] as const)
      for (let i = 0; i <= 5000; i++) {
        const t = T + ((end - T) * i) / 5000;
        const l = groundLegAt(f, t);
        expect(l?.world === 'moon').toBe(landersNow([f], t).length > 0);
        expect(l?.world === 'earth' && l.way === 'down').toBe(capsulesNow([f], [], t).length > 0);
      }
  });

  it('says where the craft is: its spaceport, the middle of its landing spot, its capsule', () => {
    const f = out(10);
    // (from its countdown on the pad: its ignition at its launchAt)
    expect(groundLegAt(f, T)).toMatchObject({ ...PAD, from: T - PAD_COUNTDOWN_MS, to: T + LIFTOFF_MS });
    expect(groundLegAt(f, T - 1000)).toMatchObject(PAD);
    expect(ignitionOf(groundLegAt(f, T)!)).toBe(T);
    expect(nextGroundLeg(f, T)).toMatchObject({ world: 'moon', way: 'down', x: LAND.x + 1, y: LAND.y + 1, to: f.arriveAt });
    expect(nextGroundLeg(f, f.arriveAt)).toBeNull();
    expect(nextGroundLeg(home(10), T)).toMatchObject({ world: 'earth', x: SEA.x + 0.5, y: SEA.y + 0.5 });
  });

  it('is space for good for what stays or burns up there', () => {
    for (const kind of ['probe', 'weather', 'comms', 'mars'] as const) {
      const f = flight(kind, 10);
      expect(groundLegAt(f, T + LIFTOFF_MS)).toBeNull();
      expect(nextGroundLeg(f, T)).toBeNull();
      expect(cameDownAt(f, [], T + 90 * 86_400_000)).toBeNull();
    }
  });

  it('keeps a base’s first lander in space till its mayor picks a plot, then where it came down', () => {
    const f = out(10, { cx: null, cy: null, to: { on: 'moon' } });
    const late = f.arriveAt + 3_600_000;
    expect(groundLegAt(f, late)).toBeNull();
    expect(nextGroundLeg(f, late)).toBeNull();
    expect(cameDownAt(f, [{ ownerId: 'a', cx: null, cy: null }], late)).toBeNull();
    expect(cameDownAt(f, [{ ownerId: 'a', cx: 3, cy: 4 }], late)).toMatchObject({ world: 'moon', way: 'down', x: 3.5 * CHUNK, y: 4.5 * CHUNK });
    // (its plot heard of while it still flies: there at once)
    expect(groundLegAt(out(10), late)).toMatchObject({ world: 'moon', way: 'down' });
  });

  it('knows a flight gone from the list came down only if it was coming down', () => {
    const f = out(10);
    expect(cameDownAt(f, [], f.arriveAt + 1000)).toMatchObject({ world: 'moon', x: LAND.x + 1 });
    expect(cameDownAt(f, [{ ownerId: 'a', ...BASE }], T + 60_000)).toBeNull(); // (lost on the way)
    expect(cameDownAt(flight('crewed', 10), [], T + 12_000)).toBeNull(); // (its climb failed)
  });
});
