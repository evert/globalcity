// The communications satellites' places in the geostationary ring (missions.ts geoSlot): over their city, or the
// nearest place at least GEO_SLOT_SEP from the others, east and west in turn, round the date line too.
import { describe, it, expect } from 'vitest';
import { GEO_SLOT_SEP, geoSlot } from '../src/index.ts';

describe('geoSlot', () => {
  it('sits over its city when the ring is clear there', () => {
    expect(geoSlot(-12.3, [])).toBeCloseTo(-12.3);
    expect(geoSlot(40, [10, 70])).toBeCloseTo(40);
  });
  it('steps aside from one too near, a step at a time, east and west in turn', () => {
    expect(geoSlot(-12, [-12]), 'a step east').toBeCloseTo(-12 + GEO_SLOT_SEP);
    expect(geoSlot(-12, [-11]), 'east is still too near: west').toBeCloseTo(-12 - GEO_SLOT_SEP);
    expect(geoSlot(-12, [-11, -16]), 'both too near: two steps east').toBeCloseTo(-12 + 2 * GEO_SLOT_SEP);
  });
  it('keeps every satellite at least GEO_SLOT_SEP apart, round the date line', () => {
    const taken: number[] = [];
    for (const lon of [178, -179, 179.5, -178, 0, 1, 2, 3]) taken.push(geoSlot(lon, taken));
    for (let i = 0; i < taken.length; i++)
      for (let j = i + 1; j < taken.length; j++) {
        const d = Math.abs(((((taken[i] - taken[j]) % 360) + 540) % 360) - 180);
        expect(d).toBeGreaterThanOrEqual(GEO_SLOT_SEP - 1e-9);
      }
    for (const t of taken) expect(t >= -180 && t < 180).toBe(true);
  });
});
