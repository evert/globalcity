// Crews splash down in open water, never on sea ice: not this month's, but that of the month they come down in.
import { describe, expect, it } from 'vitest';
import { BASE_FROZEN, BASE_WATER, ICE_BLOCK } from '@globalcity/shared';
import { Splashdowns } from '../src/splash.ts';
import { World } from '../src/world.ts';

const W = 512,
  H = 256,
  ICE_TO = 320;
const PAD = { x: 180, y: 120 };
const JAN = Date.UTC(2026, 0, 31, 23),
  FEB = Date.UTC(2026, 1, 1, 1);

/** Land west of x = 200, sea east of it. */
function coast(): World {
  const w = new World(W, H);
  for (let i = 0; i < W * H; i++) w.base[i] = i % W >= 200 ? BASE_WATER : 0;
  return w;
}

describe('splashdowns and ice', () => {
  it('keep off the ice of the month they come down in', () => {
    const w = coast();
    // frozen in January out to ICE_TO, open the rest of the year
    w.iceMonths = new Uint16Array((W / ICE_BLOCK) * (H / ICE_BLOCK)).map((_, i) => ((i % (W / ICE_BLOCK)) * ICE_BLOCK < ICE_TO ? 1 : 0));
    const s = new Splashdowns();
    for (const month of [0, 1]) {
      w.applyIceMonth(month); // (the month it launches in doesn't matter)
      for (const id of ['a', 'b', 'c', 'd']) {
        expect(s.spot(w, PAD, id, JAN)!.x).toBeGreaterThanOrEqual(ICE_TO);
        expect(s.spot(w, PAD, id, FEB)!.x).toBeLessThan(ICE_TO);
      }
    }
  });

  it('keep off the all-year ice of a world without seasons', () => {
    const w = coast();
    for (let i = 0; i < W * H; i++) if (i % W >= 200 && i % W < ICE_TO) w.base[i] |= BASE_FROZEN;
    expect(new Splashdowns().spot(w, PAD, 'a', FEB)!.x).toBeGreaterThanOrEqual(ICE_TO);
  });
});
