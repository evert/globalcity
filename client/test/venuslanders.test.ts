// Which landers a tap on Venus' map finds, and what is in a landing square (venuslanders.ts, venuspanel.ts landedRows).
import { describe, expect, it } from 'vitest';
import { LANDER_FALL, LANDER_MINUTE_MS, landerSpot, type VenusLanderInfo } from '@globalcity/shared';
import { VenusLanders, drawVenusLander, fallOffset, stands } from '../src/venuslanders.ts';
import { landedRows } from '../src/venuspanel.ts';

const lander = (n: number, x: number, y: number, more: Partial<VenusLanderInfo> = {}): VenusLanderInfo => ({
  id: n,
  ownerId: 'a',
  cityName: 'A',
  n,
  x,
  y,
  at: Date.now() - 60_000 + n,
  tipped: false,
  ...more,
});
const layer = (landers: VenusLanderInfo[], older: [number, number][] = []): VenusLanders => {
  const l = new VenusLanders();
  l.set(landers, older, null, 0);
  return l;
};
const DAY = 86_400_000;

describe('a lander on the map', () => {
  it('is found on the 2 x 2 tiles of its place, and nowhere beside it', () => {
    const l = layer([lander(1, 10, 21)]);
    for (const [x, y] of [[10, 20], [11, 20], [10, 21], [11, 21]]) expect(l.at(x, y)?.n, `${x},${y}`).toBe(1); // prettier-ignore
    for (const [x, y] of [[9, 21], [12, 21], [10, 22], [10, 19]]) expect(l.at(x, y), `${x},${y}`).toBeUndefined(); // prettier-ignore
  });
  it('is not there to tap while it comes down, nor once it has fallen apart', () => {
    expect(layer([lander(1, 10, 21, { at: Date.now() + (LANDER_FALL * LANDER_MINUTE_MS) / 2 })]).at(10, 21)).toBeUndefined();
    expect(layer([lander(1, 10, 21, { at: Date.now() - 2 * DAY, end: 60 })]).at(10, 21)?.n).toBe(1);
    expect(layer([lander(1, 10, 21, { at: Date.now() - 8 * DAY, end: 60 })]).at(10, 21)).toBeUndefined();
  });
  it('stands where the camera that followed it down ends', () => {
    for (const tipped of [false, true]) {
      const one = { ...lander(7, 10, 21, { tipped, end: 1 }), stage: 'whole', down: 1, age: 1e9, dead: 1e9 } as const;
      let at: number[] = [];
      const g = { drawImage: (...a: number[]) => void (at = a.slice(5)) } as unknown as CanvasRenderingContext2D;
      drawVenusLander(g, {} as never, {} as never, one, 160, 336, 1, 0);
      const p = landerSpot(one),
        d = fallOffset(1);
      expect([at[0] + at[2] / 2, at[1] + at[3] / 2]).toEqual([(p.x + d.x) * 16, (p.y + d.y) * 16]);
    }
  });
  it('shows what it does to its own mayor alone', () => {
    const l = new VenusLanders();
    l.set([lander(1, 10, 21), lander(2, 8, 21)], [], null, 0, { id: 2, job: 'drill' });
    expect([l.at(10, 21)!.job, l.at(8, 21)!.job]).toEqual([undefined, 'drill']);
  });
});

describe('a landing square', () => {
  it('has all that came down in it, the last first, and no others', () => {
    const l = layer([lander(1, 8, 21), lander(2, 10, 23, { at: Date.now() - 9 * DAY, end: 5 }), lander(3, 12, 21)], [[5 * 256 + 2, 4]]);
    const q = l.in(9, 22);
    expect([q.x, q.y, q.older]).toEqual([8, 20, 4]);
    expect(q.landers.map((a) => [a.n, stands(a)])).toEqual([[1, true], [2, false]]); // prettier-ignore
    expect(l.now().map((s) => s.x)).toEqual([8, 12]);
    expect(l.now((p) => p.x > 8).map((s) => s.x)).toEqual([12]);
  });
  it('shows only my own zoomed out, and another that is followed down', () => {
    const l = new VenusLanders(),
      gone = { at: Date.now() - 9 * DAY, end: 5 };
    l.set([lander(1, 8, 21), lander(2, 10, 21, { ownerId: 'me', end: 60 }), lander(3, 10, 23, { ownerId: 'me', ...gone }), lander(4, 40, 41, gone)], [], null, 0, null, 'me'); // prettier-ignore
    const [a, b] = l.now();
    expect([l.farOut(a).lander?.n, l.farOut(a).scrap]).toEqual([2, 1]);
    expect(l.farOut(b)).toEqual({ lander: undefined, scrap: 0 });
    expect(l.farOut(a, (q) => q.n === 1).lander?.n).toBe(1);
  });
  it('names the last few, and counts the rest', () => {
    const many = Array.from({ length: 8 }, (_, i) => lander(i + 1, 8, 21, { cityName: `City ${i + 1}`, ...(i < 7 ? { end: 65 } : {}) }));
    expect(landedRows(layer(many, [[5 * 256 + 2, 9]]).in(8, 20), 3)).toEqual([
      'City 8 · Lander 8 · At work',
      'City 7 · Lander 7 · 1:05',
      'City 6 · Lander 6 · 1:05',
      'and 14 more',
    ]);
    expect(landedRows(layer([]).in(8, 20))).toEqual([]);
  });
});
