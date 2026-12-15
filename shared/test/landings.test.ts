// A lander's last way down on the Moon's map (lunar.ts landerDown, landersNow): only for one with a place to land, at
// the end of its descent, and standing there from its touchdown till the server lands it.
import { describe, expect, it } from 'vitest';
import { FLIGHT_H, FLIGHT_MS, LANDING_SHOWN, landerDown, landersNow, missionFlight, nextLanding, onPad, type FlightInfo } from '../src/index.ts';

const T = Date.UTC(2026, 11, 15);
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
  land: onPad({ x: 200, y: 260 }),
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
    const others = [lander({ land: undefined, cx: null, cy: null }), lander({ home: true }), lander({ kind: 'crewed' })];
    for (const f of others) expect(landerDown(f)).toBeNull();
    expect(landersNow(others, T + FLIGHT_MS / 10 + 1)).toEqual([]);
    expect(nextLanding(others, T)).toBeNull();
  });
});
