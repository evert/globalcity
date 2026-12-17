// Which landers a tap on Venus' map finds (venuslanders.ts): they stand upright on their own tile.
import { describe, expect, it } from 'vitest';
import { LANDER_FALL, LANDER_MINUTE_MS, type VenusLanderInfo } from '@globalcity/shared';
import { VenusLanders } from '../src/venuslanders.ts';

const lander = (n: number, x: number, y: number, more: Partial<VenusLanderInfo> = {}): VenusLanderInfo => ({
  ownerId: 'a',
  cityName: 'A',
  mayor: 'A',
  color: '#fff',
  n,
  x,
  y,
  at: Date.now() - 60_000 + n,
  tipped: false,
  ...more,
});
const found = (landers: VenusLanderInfo[]): ((x: number, y: number) => number[]) => {
  const layer = new VenusLanders();
  layer.set(landers, null, 0);
  return (x, y) => layer.at(x, y).map((l) => l.n);
};

describe('a lander on the map', () => {
  it('is found on its tile and the one above, which it reaches up over, and nowhere beside it', () => {
    const at = found([lander(1, 10, 20)]);
    expect([at(10, 20), at(10, 19)]).toEqual([[1], [1]]);
    expect([at(9, 20), at(11, 20), at(10, 21), at(10, 18)]).toEqual([[], [], [], []]);
  });
  it('on its side reaches the tile to the east', () => {
    const at = found([lander(1, 10, 20, { tipped: true })]);
    expect([at(10, 20), at(11, 20), at(9, 20)]).toEqual([[1], [1], []]);
  });
  it('comes first on its own tile, before one that stands below it', () => {
    expect(found([lander(1, 10, 20), lander(2, 10, 21)])(10, 20)).toEqual([1, 2]);
  });
  it('is not there to tap while it comes down', () => {
    expect(found([lander(1, 10, 20, { at: Date.now() + (LANDER_FALL * LANDER_MINUTE_MS) / 2 })])(10, 20)).toEqual([]);
  });
});
