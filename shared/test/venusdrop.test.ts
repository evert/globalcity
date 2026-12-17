// A Venus lander's way down (venusdrop.ts): from its ship to its spot without a jump, and as a flight of its own.
import { describe, expect, it } from 'vitest';
import { DROP, DROP_FALL_MS, DROP_LEAD_MS, DROP_MS, dropAt, dropFire, dropHeight, dropId, dropPath, dropRound, withDrops } from '../src/venusdrop.ts';
import { LANDER_DROP, LANDER_MINUTE_MS } from '../src/venuslander.ts';
import { groundLegAt, groundLegs, nextGroundLeg } from '../src/journey.ts';
import type { FlightInfo } from '../src/missions.ts';

const R = 6_051.8,
  SHIP = [0, 0, 7_600],
  WAY = [0, 1, 0];
const angle = (a: readonly number[], b: readonly number[]): number =>
  Math.acos(Math.max(-1, Math.min(1, a.reduce((s, v, i) => s + v * b[i], 0) / Math.hypot(...a) / Math.hypot(...b))));
const unit = (v: number[]): number[] => v.map((x) => x / Math.hypot(...v));

describe('the way down', () => {
  it('takes some 15 seconds from letting go, the last of them on the flat map, after time for the camera to get there', () => {
    expect(DROP_MS).toBeGreaterThanOrEqual(12_000);
    expect(LANDER_DROP * LANDER_MINUTE_MS).toBeLessThanOrEqual(20_000);
    expect(DROP_LEAD_MS).toBeGreaterThan(2_000);
    expect(DROP_MS - DROP.ground).toBe(DROP_FALL_MS);
    const order = [0, DROP.burn, DROP.coast, DROP.fire, DROP.slow, DROP.open, DROP.ground];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it.each([
    ['near by', [0.3, 0.1, 0.95]],
    ['ahead of it', [0, 1, 0.2]],
    ['behind it', [0, -1, 0.2]],
    ['a quarter round, aside', [1, 0, 0]],
    ['nearly right across', [0.01, 0, -1]],
    ['right across', [0, 0, -1]],
    ['right below', [0, 0, 1]],
  ])('goes from the ship to the spot, down all the way, without a jump: %s', (_, to) => {
    const spot = unit(to),
      p = dropPath(SHIP, WAY, spot);
    expect(Math.hypot(...p.pole)).toBeCloseTo(1, 6);
    expect(Math.hypot(...dropAt(p, 0).map((v, i) => v - SHIP[i]))).toBeLessThan(1e-6);
    expect(angle(dropAt(p, DROP.slow), spot)).toBeLessThan(1e-6);
    let was = dropAt(p, -100),
      speed = 0;
    for (let t = 0; t <= DROP_MS; t += 1000 / 60) {
      const at = dropAt(p, t);
      expect(Math.hypot(...at)).toBeLessThanOrEqual(Math.hypot(...was) + 1e-6);
      expect(Math.hypot(...at)).toBeGreaterThan(R + 5);
      // (its speed changes little from frame to frame, against how fast it gets)
      const v = Math.hypot(...at.map((x, i) => x - was[i]));
      if (t > 0) expect(Math.abs(v - speed)).toBeLessThan(25);
      speed = v;
      was = at;
    }
  });
  it('sets off the way its ship flies, and turns to its spot', () => {
    const p = dropPath(SHIP, WAY, [1, 0, 0]);
    const at = dropAt(p, DROP.burn + 400);
    expect(at[1]).toBeGreaterThan(3 * Math.abs(at[0]));
  });
  it('glows only in the upper air, and opens its parachutes when that is over', () => {
    expect(dropFire(DROP.fire - 1)).toBe(0);
    expect(dropFire(6_200)).toBe(1);
    expect(dropFire(DROP.slow)).toBe(0);
    expect(dropHeight(DROP.fire, 1_548)).toBeCloseTo(130);
    expect(dropHeight(DROP.open, 1_548)).toBeLessThan(75);
    expect(dropRound(DROP.slow)).toBe(1);
  });
});

describe('as a flight', () => {
  const at = 1_000_000;
  const ship = { id: 's', kind: 'venus', ownerId: 'a', venus: { left: 3, drop: { n: 2, x: 10.75, y: 20.5, at } } } as FlightInfo;
  it('is in the list beside its ship from Land to touchdown, and no other time', () => {
    const list = withDrops([ship], at - DROP_MS);
    expect(list.map((f) => f.id)).toEqual(['s', dropId('a', 2)]);
    expect(withDrops([ship], at)).toEqual([ship]);
    const idle = [{ ...ship, venus: { left: 3 } }];
    expect(withDrops(idle, at)).toBe(idle);
  });
  it('comes down on Venus’ flat map at the end of it, where it stays; its ship doesn’t', () => {
    const [s, f] = withDrops([ship], at - DROP_MS);
    expect(groundLegs(s)).toEqual([]);
    expect(groundLegAt(f, at - DROP_FALL_MS - 1)).toBeNull();
    expect(nextGroundLeg(f, at - DROP_MS)).toEqual({ world: 'venus', way: 'down', x: 10.75, y: 20.5, from: at - DROP_FALL_MS, to: at });
    expect(groundLegAt(f, at + 5_000)?.to).toBe(at);
  });
});
