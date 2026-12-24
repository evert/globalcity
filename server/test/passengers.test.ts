// The passenger trains' lines (passengers.ts).
import { describe, it, expect } from 'vitest';
import type { PassengerStop, RailNet } from '@globalcity/shared';
import { PassengerTrains, passengerLines } from '../src/passengers.ts';

/** Rows of track, each its own piece. */
const track = (...rows: number[]): RailNet => ({
  W: 500,
  H: 100,
  track: (x, y) => (x >= 0 && x < 400 && rows.includes(y) ? y : undefined),
  joined: () => true,
});
const at = (cityName: string, x: number, y: number): PassengerStop => ({ cityName, x, y });

describe('passenger lines', () => {
  it('join the stations on one track, in turn, and no others', () => {
    const lines = passengerLines(track(10, 20), [at('C', 300, 10), at('A', 20, 10), at('B', 90, 10), at('X', 50, 20), at('Y', 50, 30)]);
    expect(lines.map((l) => l.stops.map((s) => s.cityName))).toEqual([['A', 'B', 'C']]);
    expect(lines[0].track).toEqual([
      [20.5, 10.5, 90.5, 10.5],
      [90.5, 10.5, 300.5, 10.5],
    ]);
  });
  it('are bounded', () => {
    const many = Array.from({ length: 20 }, (_, i) => at(`${i}`, 10 + i * 15, 10));
    const lines = passengerLines(track(10), many);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(l.stops.length).toBeLessThanOrEqual(8);
  });
  it('are told of when they change only', () => {
    let stations = [at('A', 20, 10)],
      told = 0;
    const net = { ...track(10), trackVersion: 1 };
    const trains = new PassengerTrains(net, () => stations);
    trains.changed = () => told++;
    trains.tick();
    expect(told).toBe(0);
    stations = [...stations, at('B', 90, 10)];
    trains.tick();
    trains.tick();
    net.trackVersion++; // (track laid elsewhere)
    trains.tick();
    expect(told).toBe(1);
    stations = stations.slice(1);
    trains.tick();
    expect([told, trains.lines]).toEqual([2, []]);
  });
});
