// The crew member who cleans the solar arrays, on the map (cleaner.ts): out of a habitat, round the modules, and home.
import { describe, expect, it } from 'vitest';
import { cleanerAt, cleanerTrip, wayRound, type Block } from '../src/cleaner.ts';

const block = (kind: string, x: number, y: number, w: number, h: number): Block => ({ kind: `moon_${kind}`, x, y, w, h });
const HABITAT = block('habitat', 2, 2, 3, 3),
  ARRAY = block('solar', 14, 2, 2, 2);

describe('the solar array cleaner', () => {
  it('walks round what stands between, never through it', () => {
    const tank = block('tank', 8, 0, 2, 8);
    const blocks = [HABITAT, ARRAY, tank];
    const trip = cleanerTrip(ARRAY, [HABITAT], blocks);
    let seen = 0;
    for (let t = 0; t < trip.ms; t += 80) {
      const p = cleanerAt(trip, t);
      if (!p) continue;
      seen++;
      expect(p.x + 1 >= tank.x * 16 && p.x < (tank.x + tank.w) * 16 && p.y + 1 >= tank.y * 16 && p.y < (tank.y + tank.h) * 16).toBe(false);
    }
    expect(seen).toBeGreaterThan(100);
  });
  it('starts and ends at the habitat, and is inside for a while', () => {
    const trip = cleanerTrip(ARRAY, [HABITAT], [HABITAT, ARRAY]);
    const legs = trip.legs;
    expect(legs[0].from).toEqual(legs[legs.length - 1].to);
    expect(legs[0].from.x).toBeLessThan((HABITAT.x + 3) * 16);
    expect(cleanerAt(trip, trip.ms - 1)).toBeNull();
    // (four stops under each of the four rows)
    expect(legs.filter((l) => l.brush)).toHaveLength(16);
  });
  it('never moves more than a pixel at a time', () => {
    const trip = cleanerTrip(ARRAY, [HABITAT], [HABITAT, ARRAY, block('tank', 8, 2, 2, 2)]);
    let last = cleanerAt(trip, 0)!;
    for (let t = 0; ; t += last.next) {
      const p = cleanerAt(trip, t);
      if (!p) break;
      expect(Math.max(Math.abs(p.x - last.x), Math.abs(p.y - last.y))).toBeLessThanOrEqual(1);
      last = p;
    }
  });
  it('takes the nearest habitat they can walk from; with none, stays at the array', () => {
    const far = block('habitat', 30, 2, 3, 3);
    const walls = [block('tank', 1, 1, 6, 1), block('tank', 1, 5, 6, 1), block('tank', 1, 2, 1, 3), block('tank', 5, 2, 1, 3)];
    const trip = cleanerTrip(ARRAY, [HABITAT, far], [HABITAT, far, ARRAY, ...walls]);
    expect(trip.legs[0].from.x).toBeGreaterThan(far.x * 16);
    const shut = cleanerTrip(ARRAY, [HABITAT], [HABITAT, ARRAY, ...walls]);
    for (let t = 0; t < shut.ms; t += 500) {
      const p = cleanerAt(shut, t)!;
      expect(p.x >= ARRAY.x * 16 && p.x < (ARRAY.x + 2) * 16).toBe(true);
    }
  });
  it('finds no way out of a ring of modules', () => {
    const ring = [block('tank', 0, 0, 3, 1), block('tank', 0, 2, 3, 1), block('tank', 0, 1, 1, 1), block('tank', 2, 1, 1, 1)];
    expect(wayRound({ x: 24, y: 24 }, { x: 100, y: 24 }, ring)).toBeNull();
  });
});
