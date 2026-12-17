// A Venus lander's way down (venusdrop.ts): from its ship to its spot without a jump, and everyone's clock for it.
import { describe, expect, it } from 'vitest';
import { DROP, DROP_LEAD_MS, DROP_MS, DropClock, dropAt, dropFire, dropHeight, dropPath, dropRound } from '../src/venusdrop.ts';
import { LANDER_DROP, LANDER_FALL, LANDER_MINUTE_MS } from '../src/venuslander.ts';

const R = 6_051.8,
  SHIP = [0, 0, 7_600],
  WAY = [0, 1, 0];
const angle = (a: readonly number[], b: readonly number[]): number =>
  Math.acos(Math.max(-1, Math.min(1, a.reduce((s, v, i) => s + v * b[i], 0) / Math.hypot(...a) / Math.hypot(...b))));

describe('the way down', () => {
  it('takes 12 to 18 seconds from letting go, the last of them on the flat map, after time for the camera to get there', () => {
    expect(DROP_MS).toBeGreaterThanOrEqual(12_000);
    expect(LANDER_DROP * LANDER_MINUTE_MS).toBeLessThanOrEqual(18_000);
    expect(DROP_LEAD_MS).toBeGreaterThan(2_000);
    expect(DROP_MS - DROP.ground).toBe(LANDER_FALL * LANDER_MINUTE_MS);
    const order = [0, DROP.away, DROP.fire, DROP.slow, DROP.shell, DROP.open, DROP.cut, DROP.clouds, DROP.ground];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it.each([
    ['near by', [0.3, 0.1, 0.95]],
    ['a quarter round', [1, 0, 0]],
    ['nearly right across', [0.01, 0, -1]],
    ['right across', [0, 0, -1]],
    ['right below', [0, 0, 1]],
  ])('goes from the ship to the spot, down all the way, never through the planet: %s', (_, to) => {
    const n = Math.hypot(...to),
      spot = to.map((v) => v / n),
      p = dropPath(SHIP, WAY, spot);
    expect(Math.hypot(...dropAt(p, 0).pos.map((v, i) => v - SHIP[i]))).toBeLessThan(1e-6);
    expect(angle(dropAt(p, DROP.slow).pos, spot)).toBeLessThan(1e-6);
    let was = dropAt(p, -100),
      speed = 0;
    for (let t = 0; t <= DROP_MS; t += 1000 / 60) {
      const at = dropAt(p, t);
      expect(at.km).toBeLessThanOrEqual(was.km + 1e-9);
      expect(Math.hypot(...at.pos)).toBeGreaterThan(R + 45);
      expect(at.up.reduce((s, v, i) => s + v * at.along[i], 0)).toBeCloseTo(0, 9);
      // (its speed changes little from frame to frame, against how fast it gets)
      const v = Math.hypot(...at.pos.map((x, i) => x - was.pos[i]));
      if (t > 0) expect(Math.abs(v - speed)).toBeLessThan(0.0009 * (p.far * R + 3_000));
      speed = v;
      was = at;
    }
  });
  it('burns only in the upper air, and opens its parachutes when that is over', () => {
    expect(dropFire(DROP.fire - 1)).toBe(0);
    expect(dropFire(6_200)).toBe(1);
    expect(dropFire(DROP.slow)).toBe(0);
    expect(dropHeight(DROP.fire, 1_548)).toBeCloseTo(130);
    expect(dropHeight(DROP.open, 1_548)).toBeLessThan(75);
    expect(dropRound(DROP.slow)).toBe(1);
  });
});

describe('the clock', () => {
  const at = 1_000_000;
  it('is the same whenever one looks', () => {
    const d = { x: 1, y: 2, at };
    expect(new DropClock().time('a', d, at - DROP_MS)).toBe(0);
    const late = new DropClock();
    expect(late.time('a', d, at - 3_000)).toBe(DROP_MS - 3_000);
    expect(late.time('a', d, at + 500)).toBe(DROP_MS + 500);
  });
  it('goes on from where it is, faster, when the touchdown comes forward; never back, and down in time', () => {
    const c = new DropClock(),
      now = at - 10_000;
    let was = c.time('a', { x: 1, y: 2, at }, now);
    expect(was).toBe(4_000);
    const sooner = { x: 1, y: 2, at: now + 3_000 };
    expect(c.time('a', sooner, now)).toBe(4_000);
    for (let t = now; t <= now + 3_000; t += 50) {
      const v = c.time('a', sooner, t);
      expect(v).toBeGreaterThanOrEqual(was);
      expect(v - was).toBeLessThan(250);
      was = v;
    }
    expect(was).toBe(DROP_MS);
    expect(c.time('a', sooner, now + 4_000)).toBe(DROP_MS + 1_000);
  });
  it('starts anew for the ship’s next lander', () => {
    const c = new DropClock();
    c.time('a', { x: 1, y: 2, at }, at);
    expect(c.time('a', { x: 5, y: 2, at: at + 90_000 }, at + 90_000 - DROP_MS)).toBe(0);
  });
});
