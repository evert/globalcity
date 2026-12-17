// Venus' dock (ui.ts): which lander My landers flies to, and the order of the Venus stats; and the map views' picture for
// the globe (globeviews.ts): the colours the flat map has.
import { describe, expect, it } from 'vitest';
import type { VenusCityInfo } from '@globalcity/shared';
import { composeView, stretch } from '../src/globeviews.ts';
import { OVERLAY_DIM } from '../src/overlays.ts';
import { nextLander } from '../src/venuslanders.ts';
import { venusRanking } from '../src/venusstats.ts';

describe('My landers', () => {
  const press = (list: number[], times: number, seen = { n: 0, newest: 0 }) => {
    const to: number[] = [];
    for (let i = 0; i < times; i++) {
      const next = nextLander(
        list.map((n) => ({ n })),
        seen,
      )!;
      to.push(next.lander.n);
      seen = next.seen;
    }
    return { to, seen };
  };
  it('goes from the newest to the one before, and round', () => {
    expect(press([1, 3, 2], 5).to).toEqual([3, 2, 1, 3, 2]);
    expect(press([7], 2).to).toEqual([7, 7]);
    expect(nextLander([], { n: 0, newest: 0 })).toBeNull();
  });
  it('a new one comes first', () => {
    const { seen } = press([1, 2, 3], 2);
    expect(press([1, 2, 3, 4], 2, seen).to).toEqual([4, 3]);
  });
});

it('the Venus stats: the most answered first, then the most landed', () => {
  const city = (cityName: string, landed: number, answered: number) => ({ cityName, landed, answered }) as VenusCityInfo;
  const all = [city('B', 9, 1), city('A', 2, 3), city('D', 2, 1), city('C', 2, 1)];
  expect(venusRanking(all).map((c) => c.cityName)).toEqual(['A', 'B', 'C', 'D']);
});

it("the globe's picture of a view gives the flat map's colours", () => {
  const over = (a: number[], b: readonly number[], k: number) => a.map((v, i) => v * (1 - k) + b[i] * k);
  const view = [47, 127, 134],
    ground = [180, 130, 50],
    frost = [255, 255, 255];
  const px = composeView(new Uint8ClampedArray([...view, 190, ...view, 190, ...view, 255]), (i) => (i === 1 ? frost : null));
  const seen = (i: number) => over(ground, [...px.slice(i * 4, i * 4 + 3)], px[i * 4 + 3] / 255);
  const flat = over(over(ground, OVERLAY_DIM, OVERLAY_DIM[3]), view, 190 / 255);
  seen(0).forEach((v, i) => expect(Math.abs(v - flat[i])).toBeLessThan(1.5));
  expect(seen(1)).toEqual(frost);
  expect(seen(2)).toEqual(view);
});

it('a picture coarser than the ground on it is stretched over it, unblurred', () => {
  const data = new Uint8ClampedArray([1, 2, 3, 4, 5, 6, 7, 8]);
  const px = stretch({ width: 2, height: 1, data }, 4, 2);
  expect([...px.filter((_, i) => i % 4 === 0)]).toEqual([1, 1, 5, 5, 1, 1, 5, 5]);
  expect(stretch({ width: 2, height: 1, data }, 2, 1)).toBe(data);
});
