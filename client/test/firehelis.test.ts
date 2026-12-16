// The fire helicopters as a client has them (firehelis.ts): each base's is on its pad or out, by the legs the server
// tells and the clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HeliLeg } from '@globalcity/shared';
import { FireHeliLayer } from '../src/firehelis.ts';

const T0 = 1_000_000;
const leg = (l: Partial<HeliLeg>): HeliLeg => ({ id: 1, base: [10, 4], x0: 10, y0: 4, x1: 30, y1: 4, at: T0, fly: 11_000, till: 20_000, ...l });
beforeEach(() => void vi.useFakeTimers({ now: T0 }));
afterEach(() => void vi.useRealTimers());

describe('a base’s helicopter', () => {
  it('is on its pad till its first leg starts, and again once it has landed', () => {
    const h = new FireHeliLayer();
    expect(h.out(10, 4)).toBe(false);
    h.set([leg({ up: true })], T0);
    expect(h.out(10, 4)).toBe(true);
    expect(h.out(60, 4), 'another base’s is home').toBe(false);
    vi.setSystemTime(T0 + 20_000);
    h.set([leg({ x0: 30, x1: 10, at: T0 + 20_000, home: true })], T0 + 20_000);
    vi.setSystemTime(T0 + 30_900);
    expect([h.out(10, 4), h.flying().length, h.landed()]).toEqual([true, 1, false]);
    vi.setSystemTime(T0 + 31_000);
    expect([h.out(10, 4), h.flying().length]).toEqual([false, 0]);
    expect([h.landed(), h.landed()], 'told once, to draw it on its pad').toEqual([true, false]);
  });
  it('is out for someone who starts to watch meanwhile, and home again if its next leg never comes', () => {
    const h = new FireHeliLayer();
    h.set([leg({ id: 7, base: [60, 4] })], T0 + 5000, true);
    expect([h.out(60, 4), h.out(10, 4)]).toEqual([true, false]);
    vi.setSystemTime(T0 + 60_000);
    expect(h.out(60, 4)).toBe(false);
    h.set([leg({ at: T0 + 60_000 })], T0 + 60_000, true);
    h.set([], T0 + 60_000, true);
    expect(h.out(10, 4), 'a new list is all there is').toBe(false);
  });
});
