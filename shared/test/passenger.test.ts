// The passenger trains between Grand Centrals (passenger.ts): where a line's train is by the clock.
import { describe, it, expect } from 'vitest';
import { PASSENGER_CARS, PASSENGER_GAP, PASSENGER_SPEED, PASSENGER_STOP_MS, alongLine, passengerAt, type PassengerLine } from '../src/index.ts';

const stop = (cityName: string, x: number, y = 5) => ({ cityName, x, y });
const line = (): PassengerLine => ({
  id: 'a',
  stops: [stop('A', 10), stop('B', 70), stop('C', 100)],
  track: [
    [10.5, 5.5, 70.5, 5.5],
    [70.5, 5.5, 100.5, 5.5],
  ],
});
const long = (PASSENGER_CARS - 1) * PASSENGER_GAP;
const ROUND = 4 * PASSENGER_STOP_MS + (2 * (60 + 30) * 1000) / PASSENGER_SPEED;

describe('a passenger train', () => {
  it('stands in the middle of each station, then goes to the next and back again', () => {
    const l = line();
    const cars = (t: number): number[] => {
      const at = passengerAt(l, t)!;
      return Array.from({ length: PASSENGER_CARS }, (_, i) => alongLine(at.pts, at.d - i * PASSENGER_GAP)!.x);
    };
    const first = cars(0);
    expect((first[0] + first[PASSENGER_CARS - 1]) / 2).toBeCloseTo(10, 6);
    expect(first[0] - first[PASSENGER_CARS - 1]).toBeCloseTo(long, 6);
    expect(cars(PASSENGER_STOP_MS - 1)).toEqual(first);
    expect(passengerAt(l, PASSENGER_STOP_MS + 1000)!.d - long).toBeCloseTo(PASSENGER_SPEED, 6);
    // at C it turns round where it stands: the same places, the other end first
    const there = 3 * PASSENGER_STOP_MS + (90 * 1000) / PASSENGER_SPEED;
    const before = cars(there - PASSENGER_STOP_MS - 0.001),
      after = cars(there - PASSENGER_STOP_MS + 0.001);
    before.reverse().forEach((x, i) => expect(x).toBeCloseTo(after[i], 3));
    expect(passengerAt(l, there + 1)).toMatchObject({ from: { cityName: 'C' }, to: { cityName: 'B' } });
  });
  it('never jumps, and comes round to where it began', () => {
    const l = line();
    const head = (t: number): number => {
      const at = passengerAt(l, t)!;
      return alongLine(at.pts, at.d - long / 2)!.x; // (its middle: the ends change places)
    };
    for (let t = 0; t < ROUND; t += 100) expect(Math.abs(head(t + 100) - head(t))).toBeLessThan(PASSENGER_SPEED * 0.1 + 1e-6);
    expect(head(ROUND + 12_345)).toBeCloseTo(head(12_345), 6);
  });
});
