// Which frame of mars-flight.png the Mars rover's craft has (marscraft.ts): its heat shield the way it flies on the
// screen; it is round about its length, so no roll. And its parts apart, as it comes down (mars-entry.png).
import { describe, expect, it } from 'vitest';
import { MARS_PART_X, marsCraftFrame, marsPartFrame } from '../src/marscraft.ts';

const CAM = { right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1] };
const frame = (nose: number[], look: 'coasting' | 'firing' = 'coasting') => {
  const { col, row } = marsCraftFrame(nose, CAM, look);
  return { heading: col, look: Math.floor(row / 5), pitch: row % 5 };
};

describe('the Mars craft', () => {
  it('points the way it flies: right, up, left, down, and towards us or away', () => {
    expect([frame([5, 0, 0]), frame([0, 5, 0]), frame([-5, 0, 0]), frame([0, -5, 0])].map((f) => f.heading)).toEqual([0, 8, 16, 24]);
    expect([frame([1, 0, 3]), frame([1, 0, 0.7]), frame([1, 0, 0]), frame([1, 0, -3])].map((f) => f.pitch)).toEqual([0, 1, 2, 4]);
    expect(frame([1, 0, 0], 'firing').look).toBe(1);
  });
  it('has a frame whichever way it goes', () => {
    for (let i = 0; i < 2000; i++) {
      const v = [Math.sin(i * 0.37), Math.cos(i * 0.63), Math.sin(i * 0.85 + 1)];
      const { col, row } = marsCraftFrame(v, CAM, 'firing');
      expect(col >= 0 && col < 32 && row >= 5 && row < 10 && Number.isInteger(row)).toBe(true);
    }
  });
  it('has its aeroshell and cruise stage apart, each turned as the craft would be, the aeroshell ahead', () => {
    for (const nose of [
      [1, 0, 0],
      [0, 1, 2],
      [-1, -1, -1],
    ]) {
      const whole = marsCraftFrame(nose, CAM, 'coasting');
      expect(marsPartFrame(nose, CAM, 'aeroshell')).toEqual(whole);
      expect(marsPartFrame(nose, CAM, 'cruise')).toEqual({ col: whole.col, row: whole.row + 5 });
    }
    expect(MARS_PART_X.aeroshell).toBeGreaterThan(MARS_PART_X.cruise);
  });
});
