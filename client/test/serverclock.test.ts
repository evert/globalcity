// The server's clock as heard (serverclock.ts): messages late by more or less each time don't make it jump.
import { describe, expect, it } from 'vitest';
import { ServerClock } from '../src/serverclock.ts';

describe('the server clock', () => {
  it('takes the first message as it is', () => {
    const c = new ServerClock();
    expect(c.offset(0)).toBe(0);
    c.heard(5_000, 1_000, 0);
    expect(c.offset(0)).toBe(4_000);
  });

  it('moves smoothly as messages come late by more or less each time', () => {
    const c = new ServerClock();
    // the server's clock is 4 s ahead of ours; each message is 0 to 300 ms on its way
    const late = [120, 300, 40, 250, 0, 180, 90, 300, 10, 220];
    let was = NaN,
      most = 0;
    for (let t = 0; t <= 20_000; t += 16) {
      if (t % 2_000 === 0) c.heard(1_000_000 + t + 4_000, 1_000_000 + t + late[(t / 2_000) % late.length], t);
      const off = c.offset(t);
      if (!Number.isNaN(was)) most = Math.max(most, Math.abs(off - was));
      was = off;
    }
    expect(most, 'never more than a tenth of a frame’s time from one frame to the next').toBeLessThanOrEqual(1.6 + 1e-9);
    expect(was, 'the least late message').toBe(4_000);
  });

  it('jumps when out by more than a second', () => {
    const c = new ServerClock();
    c.heard(5_000, 1_000, 0);
    c.offset(0);
    c.heard(60_000, 2_000, 1_000);
    expect(c.offset(1_000)).toBe(58_000);
  });

  it('forgets the least late after a while', () => {
    const c = new ServerClock();
    c.heard(4_000, 0, 0);
    c.offset(0);
    c.heard(4_000, 500, 40_000); // (our clock gained half a second)
    c.offset(40_000);
    expect(c.offset(50_000)).toBe(3_500);
  });
});
