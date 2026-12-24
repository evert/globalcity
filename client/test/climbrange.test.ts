import { describe, it, expect } from 'vitest';
import { FLIGHT_LEAST_MS, HOME_MS, LIFTOFF_MS, flightMsAt, type FlightInfo, tripOf } from '@globalcity/shared';
import { climbOf, climbRange } from '../src/climbrange.ts';

const T = Date.UTC(2026, 11, 17, 15);
const flight = (o: Partial<FlightInfo>): FlightInfo =>
  ({
    id: 'f',
    kind: 'crewed',
    ...tripOf('crewed'),
    ownerId: 'p',
    cityName: '',
    mayor: '',
    color: '',
    launchAt: T,
    arriveAt: T,
    leaveAt: null,
    endAt: null,
    crew: 0,
    ...o,
  }) as FlightInfo;

describe('how far off a climb is followed', () => {
  for (const speed of [1, 10, 2000])
    for (const kind of ['crewed', 'comms', 'mars', 'lander'] as const)
      it(`draws back slowly, from the flat map's to the orbit's (${kind}, ${speed}x)`, () => {
        const c = climbOf(flight({ kind, ...tripOf(kind, { x: 3000, y: 2000 }), arriveAt: T + Math.max(FLIGHT_LEAST_MS, flightMsAt(kind, T) / speed) }))!;
        expect(climbRange(c, T + LIFTOFF_MS, 3500, 12_000)).toBeCloseTo(3500);
        let was = 3500;
        for (let t = T + LIFTOFF_MS; t < c.end; t += 100) {
          const d = climbRange(c, t, 3500, 12_000)!;
          expect(d).toBeGreaterThanOrEqual(was - 1e-6);
          // (a sixth further in a second at most)
          expect(d / was).toBeLessThan(1.17 ** 0.1);
          was = d;
        }
        expect(was).toBeGreaterThan(11_900);
        expect(climbRange(c, c.end, 3500, 12_000)).toBeNull();
      });
  it('does so from the Moon too, and not on a flight that was never on a pad we know', () => {
    const c = climbOf(flight({ kind: 'lander', from: { on: 'moon', at: { x: 10, y: 10 } }, to: { on: 'earth' }, arriveAt: T + HOME_MS / 10 }))!;
    expect(c.leg.world).toBe('moon');
    expect(climbRange(c, c.leg.to, 1000, 10_000)).toBeCloseTo(1000);
    expect(climbOf(flight({ arriveAt: T + 60_000 }))).toBeNull();
  });
});
