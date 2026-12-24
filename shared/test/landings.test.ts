// A lander's last way down on the Moon's map (lunar.ts landerDown, landersNow): only for one with a place to land, at
// the end of its descent, and standing there from its touchdown till the server lands it.
import { describe, expect, it } from 'vitest';
import {
  FLIGHT_H,
  FLIGHT_MS,
  HOME_MS,
  LANDING_SHOWN,
  landerDown,
  landerUp,
  landersNow,
  missionFlight,
  nextLanding,
  onPad,
  type FlightInfo,
  tripOf,
} from '../src/index.ts';

const T = Date.UTC(2026, 11, 15),
  SPOT = onPad({ x: 200, y: 260 });
const HOMEWARD: Partial<FlightInfo> = { from: { on: 'moon', at: SPOT }, to: { on: 'earth' } };
const lander = (o: Partial<FlightInfo> = {}, speed = 10): FlightInfo => ({
  id: 'l',
  kind: 'lander',
  ownerId: 'a',
  cityName: 'A',
  mayor: 'A',
  color: '#fff',
  crew: 0,
  launchAt: T,
  arriveAt: T + FLIGHT_MS / speed,
  leaveAt: null,
  endAt: null,
  cx: 3,
  cy: 4,
  from: { on: 'earth' },
  to: { on: 'moon', at: SPOT },
  ...o,
});

describe('a lander coming down on the Moon’s map', () => {
  it('shows for the end of its descent, about 28 seconds at the server’s pace', () => {
    for (const speed of [1, 10, 2000]) {
      const f = lander({}, speed),
        d = landerDown(f)!;
      expect(d).toMatchObject({ x: 201, y: 261, at: f.arriveAt });
      expect(d.at - d.from).toBeCloseTo(((FLIGHT_H.land - FLIGHT_H.descent) * 3_600_000 * LANDING_SHOWN) / speed, 0);
      expect(missionFlight(f, d.from).phase).toBe('descent');
    }
    const d = landerDown(lander())!;
    expect((d.at - d.from) / 1000).toBeCloseTo(27.7, 1);
  });

  it('is there from coming into view till the server lands it', () => {
    const f = lander(),
      d = landerDown(f)!;
    expect(landersNow([f], d.from - 1)).toEqual([]);
    expect(landersNow([f], d.from)).toMatchObject([{ id: 'l', x: 201, y: 261, down: 0 }]);
    expect(landersNow([f], (d.from + d.at) / 2)[0].down).toBeCloseTo(0.5, 6);
    expect(landersNow([f], d.at + 4000)).toMatchObject([{ down: 1, age: 4000 }]);
    expect(nextLanding([f], T)).toBe(d.from);
    expect(nextLanding([f], d.from)).toBeNull();
  });

  it('never for one with no place to land yet, flying home, or not a lander', () => {
    const others = [lander({ to: { on: 'moon' }, cx: null, cy: null }), lander(HOMEWARD), lander({ kind: 'crewed', ...tripOf('crewed') })];
    for (const f of others) expect(landerDown(f)).toBeNull();
    expect(landersNow(others, T + FLIGHT_MS / 10 + 1)).toEqual([]);
    expect(nextLanding(others, T)).toBeNull();
  });
});

describe('a lander lifting off the Moon for home', () => {
  const home = (o: Partial<FlightInfo> = {}): FlightInfo => lander({ ...HOMEWARD, arriveAt: T + HOME_MS / 10, ...o });
  it('climbs from where it stood, the way down backwards, as long as one comes down', () => {
    const f = home(),
      u = landerUp(f)!;
    expect(u).toMatchObject({ x: 201, y: 261, from: T });
    const d = landerDown(lander())!;
    expect(u.at - u.from).toBeCloseTo(d.at - d.from, 0);
    expect(missionFlight(f, u.at).phase).toBe('ascent');
    expect(landersNow([f], T)).toMatchObject([{ id: 'l', x: 201, y: 261, down: 1, up: true }]);
    expect(landersNow([f], (u.from + u.at) / 2)[0].down).toBeCloseTo(0.5, 6);
    expect(landersNow([f], u.at)).toEqual([]);
    expect(landersNow([f], f.arriveAt + 5000)).toEqual([]);
  });
  it('isn’t shown when where it stood isn’t known, nor flying out', () => {
    expect(landerUp(home({ from: { on: 'moon' } }))).toBeNull();
    expect(landerUp(lander())).toBeNull();
  });
});
