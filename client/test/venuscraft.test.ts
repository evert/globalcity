// Which frame of venus-flight.png the Venus lander's craft has (venuscraft.ts): its nose the way it flies on the screen,
// its panels square to the sun; and when its engine is lit and it is turned round.
import { describe, expect, it } from 'vitest';
import { turnedBack, venusCraftBurn, venusCraftFrame } from '../src/venuscraft.ts';

const CAM = { right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1] };
const frame = (nose: number[], sun: number[], look: 'coasting' | 'firing' | 'empty' = 'coasting') => {
  const { col, row } = venusCraftFrame(nose, sun, CAM, look);
  return { heading: col, look: Math.floor(row / 20), pitch: Math.floor((row % 20) / 4), roll: row % 4 };
};

describe('the Venus craft', () => {
  it('points the way it flies: right, up, left, down, and towards us or away', () => {
    expect(
      [frame([5, 0, 0], [0, 0, 1]), frame([0, 5, 0], [0, 0, 1]), frame([-5, 0, 0], [0, 0, 1]), frame([0, -5, 0], [0, 0, 1])].map((f) => f.heading),
    ).toEqual([0, 8, 16, 24]);
    expect([frame([1, 0, 3], [0, 1, 0]), frame([1, 0, 0.7], [0, 1, 0]), frame([1, 0, 0], [0, 1, 0]), frame([1, 0, -3], [0, 1, 0])].map((f) => f.pitch)).toEqual(
      [0, 1, 2, 4],
    );
  });
  it('has its panels square to the sun: flat to us with the sun behind us or ahead, edge-on with it to the side', () => {
    expect(frame([1, 0, 0], [0, 0, 1]).roll).toBe(0);
    expect(frame([1, 0, 0], [0, 0, -1]).roll).toBe(0);
    expect(frame([1, 0, 0], [0, 1, 0]).roll).toBe(2);
    expect([1, 3]).toContain(frame([1, 0, 0], [0, 1, 1]).roll);
    expect(frame([1, 0, 0], [0, 1, 1]).roll).not.toBe(frame([1, 0, 0], [0, -1, 1]).roll);
  });
  it('has a frame whichever way it and the sun are', () => {
    for (let i = 0; i < 2000; i++) {
      const v = (k: number) => [Math.sin(i * k), Math.cos(i * k * 1.7), Math.sin(i * k * 2.3 + 1)];
      const { col, row } = venusCraftFrame(v(0.37), v(0.91), CAM, 'empty');
      expect(col >= 0 && col < 32 && row >= 40 && row < 60 && Number.isInteger(row)).toBe(true);
    }
  });
  it('burns out of the Earth’s orbit and, turned round, at Venus', () => {
    const t1 = 100_000_000;
    expect(venusCraftBurn(0, 0, t1)).toEqual({ firing: true, turned: 0 });
    expect(venusCraftBurn(t1 / 2, 0, t1)).toEqual({ firing: false, turned: 0 });
    expect(venusCraftBurn(t1 - 1, 0, t1)).toEqual({ firing: true, turned: 1 });
    expect([turnedBack(0), turnedBack(0.4)]).toEqual([1, 0]);
  });
});
