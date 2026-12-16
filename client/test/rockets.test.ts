// The rocket on a spaceport's pad (rockets.ts): it stands there till its city launches, and the pad stays empty till the
// next one has rolled out from the assembly building, there as the next launch opens. No pad launches by itself.
import { afterEach, describe, expect, it } from 'vitest';
import { LIFTOFF_MS, SPACEPORT_COOLDOWN_MS, rocketArrives } from '@globalcity/shared';
import { PAD, rocketPhase, rocketRedrawIn, setPadWaits } from '../src/rockets.ts';

const T = Date.UTC(2026, 11, 16);
const at = (t: number) => rocketPhase(5, 5, T + t);
/** Pad (5, 5)'s city launched at T. */
const launched = (wait = SPACEPORT_COOLDOWN_MS): void => setPadWaits((bx) => (bx === 5 ? { launchAt: T, readyAt: T + wait } : null));
afterEach(() => setPadWaits(() => null));

describe('the rocket on the pad', () => {
  it('stands there, all day, with no launch', () => {
    for (let t = 0; t < 86_400_000; t += 60_000) expect(at(t).kind).toBe('pad');
    expect(rocketRedrawIn(5, 5, T)).toBe(Infinity);
  });

  it('lifts off, and the pad is empty till the next one is there', () => {
    launched();
    expect(at(-1).kind).toBe('pad');
    expect(at(0).kind).toBe('firing');
    expect(at(LIFTOFF_MS - 1).kind).toBe('rising');
    expect(at(LIFTOFF_MS).kind).toBe('gone');
    expect(at(SPACEPORT_COOLDOWN_MS / 2).kind).toBe('gone');
    expect(at(SPACEPORT_COOLDOWN_MS - 1).kind).toBe('rolling');
    expect(at(SPACEPORT_COOLDOWN_MS).kind).toBe('pad');
    expect(rocketPhase(9, 9, T + 60_000).kind, 'another city’s').toBe('pad');
  });

  it('rolls out along the crawlerway, a pixel or so at a time, to where it stands', () => {
    launched();
    let last: { x: number; y: number } | null = null;
    for (let t = SPACEPORT_COOLDOWN_MS - 40_000; t < SPACEPORT_COOLDOWN_MS; t += 100) {
      const p = at(t);
      if (p.kind !== 'rolling') continue;
      if (last) expect(Math.hypot(p.x - last.x, p.y - last.y)).toBeLessThan(2);
      last = { x: p.x, y: p.y };
    }
    expect(Math.hypot(last!.x - PAD.x, last!.y - PAD.y)).toBeLessThan(2);
  });

  it('is drawn anew whenever it changes', () => {
    launched();
    let t = 0,
      n = 0;
    const seen: string[] = [];
    while (t < SPACEPORT_COOLDOWN_MS + 1000 && n++ < 10_000) {
      const { kind } = at(t);
      if (seen.at(-1) !== kind) seen.push(kind);
      t += rocketRedrawIn(5, 5, T + t);
    }
    expect(seen).toEqual(['firing', 'rising', 'gone', 'rolling', 'pad']);
    expect(n, 'and left alone while nothing moves').toBeLessThan(4000);
  });

  it('is simply there again on a server too fast for a roll-out', () => {
    launched(LIFTOFF_MS);
    expect(at(LIFTOFF_MS - 1).kind).toBe('rising');
    expect(at(LIFTOFF_MS).kind).toBe('pad');
  });
});

describe('the countdown', () => {
  it('in minutes, and in seconds at the end', () => {
    expect(rocketArrives(SPACEPORT_COOLDOWN_MS)).toBe('Next rocket arrives in 10 min');
    expect(rocketArrives(7.2 * 60_000)).toBe('Next rocket arrives in 8 min');
    expect(rocketArrives(61_000)).toBe('Next rocket arrives in 2 min');
    expect(rocketArrives(60_000)).toBe('Next rocket arrives in 1 min');
    expect(rocketArrives(58_500)).toBe('Next rocket arrives in 59 s');
    expect(rocketArrives(200)).toBe('Next rocket arrives in 1 s');
  });
});
