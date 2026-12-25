// The monster's frame for the way it walks (client/src/sprites.ts): up-right, down-right, down-left, up-left.
import { describe, it, expect } from 'vitest';
import { monsterFrame } from '../src/sprites.ts';

describe('the monster', () => {
  it('faces the way it walks', () => {
    const dirs: [number, number][] = [
      [3, -3],
      [3, 3],
      [-3, 3],
      [-3, -3],
    ];
    dirs.forEach(([vx, vy], k) => {
      for (let t = 0; t < 3000; t += 100) expect(Math.floor(monsterFrame(vx, vy, t) / 3)).toBe(k);
    });
  });

  it('stands still in the four straight directions', () => {
    expect([monsterFrame(0, -1, 0), monsterFrame(1, 0, 0), monsterFrame(0, 1, 0), monsterFrame(-1, 0, 0)]).toEqual([12, 13, 14, 15]);
  });
});
