// The rocket on a spaceport's pad (rockets.ts): it stands there till its city launches, and the pad stays empty till the
// next one has rolled out from the assembly building, there as the next launch opens. No pad launches by itself.
import { afterEach, describe, expect, it } from 'vitest';
import { LIFTOFF_MS, PAD_COUNTDOWN_MS, SPACEPORT_COOLDOWN_MS, rocketArrives } from '@globalcity/shared';
import { PAD, ROCKET, ROCKETS, padRocket, rocketOf, rocketPhase, rocketRedrawIn, setPadWaits, swapShare } from '../src/rockets.ts';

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

describe('a launch counts down on the pad', () => {
  /** Pad (5, 5)'s city launched a `kind` at T - PAD_COUNTDOWN_MS: its ignition at T. */
  const ordered = (kind?: 'probe' | 'lander'): void =>
    setPadWaits((bx) => (bx === 5 ? { orderAt: T - PAD_COUNTDOWN_MS, launchAt: T, readyAt: T + SPACEPORT_COOLDOWN_MS, ...(kind ? { kind } : {}) } : null));
  const big = { image: 'big-rocket', frames: 3, baseX: 23, baseY: 60 };

  it('stands there from the press of Launch till its ignition, then fires', () => {
    ordered('probe');
    expect(at(-PAD_COUNTDOWN_MS - 1).kind).toBe('pad');
    expect(at(-PAD_COUNTDOWN_MS)).toEqual({ kind: 'countdown', t: 0, left: PAD_COUNTDOWN_MS });
    expect(at(-1)).toMatchObject({ kind: 'countdown', left: 1 });
    expect(at(0).kind, 'ignition at the flight’s launchAt').toBe('firing');
  });

  it('is drawn anew as its vapour drifts, and at its ignition', () => {
    ordered('probe');
    expect(rocketRedrawIn(5, 5, T - PAD_COUNTDOWN_MS - 1000)).toBe(1005);
    expect(rocketRedrawIn(5, 5, T - 10_000)).toBe(80);
    expect(rocketRedrawIn(5, 5, T - 30)).toBe(35);
  });

  it('a launch from before the countdown has none', () => {
    setPadWaits((bx) => (bx === 5 ? { launchAt: T, readyAt: T + SPACEPORT_COOLDOWN_MS } : null));
    expect(at(-1).kind).toBe('pad');
    expect(at(0).kind).toBe('firing');
  });

  it('flies its own rocket: the same as the pad’s, or one swapped in, half way through the fade', () => {
    ordered('probe');
    expect(rocketOf('probe')).toBe(ROCKET);
    expect(rocketOf('marscargo').image, 'the Mars rockets: their own').toBe('marscargo-rocket');
    expect(rocketOf('marscrew').image).toBe('marscrew-rocket');
    expect(padRocket(5, 5, T - 1000)).toBe(ROCKET);
    ROCKETS.lander = big;
    try {
      ordered('lander');
      expect(rocketOf('lander')).toBe(big);
      expect(padRocket(5, 5, T - PAD_COUNTDOWN_MS), 'the old one first').toBe(ROCKET);
      let first = -1;
      for (let t = 0; t < PAD_COUNTDOWN_MS && first < 0; t += 50) if (padRocket(5, 5, T - PAD_COUNTDOWN_MS + t) === big) first = t;
      expect(first, 'swapped in quickly').toBeGreaterThan(500);
      expect(first).toBeLessThan(4000);
      expect(swapShare(first)).toBeGreaterThanOrEqual(0.5);
      expect(swapShare(0)).toBe(0);
      expect(swapShare(PAD_COUNTDOWN_MS / 2)).toBe(1);
      expect(padRocket(5, 5, T + 1000), 'it flies').toBe(big);
      expect(padRocket(5, 5, T + SPACEPORT_COOLDOWN_MS), 'the next one rolled out is the pad’s own').toBe(ROCKET);
      // (the fade drawn every frame)
      expect(rocketRedrawIn(5, 5, T - PAD_COUNTDOWN_MS + first)).toBe(16);
    } finally {
      delete ROCKETS.lander;
    }
  });
});
