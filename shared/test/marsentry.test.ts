// A Mars rover's way down from orbit (marsentry.ts): from its craft to its spot without a jump, ahead of the map's
// landing, and on to the Mars map there.
import { describe, expect, it } from 'vitest';
import {
  MARS_ENTRY,
  MARS_ENTRY_MS,
  marsCruiseStageAt,
  marsEntryAt,
  marsEntryFire,
  marsEntryFiring,
  marsEntryHeight,
  marsEntryPath,
  marsEntryStart,
  marsEntryTurned,
  marsEntryWay,
} from '../src/marsentry.ts';
import { groundLegAt, groundLegs } from '../src/journey.ts';
import type { FlightInfo } from '../src/missions.ts';

const R = 3_396,
  SHIP = [0, 0, 4_200],
  WAY = [0, 1, 0];
const angle = (a: readonly number[], b: readonly number[]): number =>
  Math.acos(Math.max(-1, Math.min(1, a.reduce((s, v, i) => s + v * b[i], 0) / Math.hypot(...a) / Math.hypot(...b))));
const unit = (v: number[]): number[] => v.map((x) => x / Math.hypot(...v));
const far = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((v, i) => v - b[i]));

describe('a Mars rover on its way down', () => {
  it('turns, burns, lets go of its cruise stage, turns back, glows and is under its parachute, in that order', () => {
    const { turn, burn, part, turned, fire, slow, chute } = MARS_ENTRY;
    const order = [0, turn, burn, part, turned, fire, slow, chute, MARS_ENTRY_MS];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(marsEntryTurned(0)).toBe(0);
    expect(marsEntryTurned(turn)).toBe(1);
    expect(marsEntryTurned(turned)).toBe(0);
    expect(marsEntryFiring(turn - 1)).toBe(false);
    expect(marsEntryFiring((turn + burn) / 2)).toBe(true);
    expect(marsEntryFiring(burn)).toBe(false);
    expect(marsEntryFire(fire - 1)).toBe(0);
    expect(marsEntryFire((fire + slow) / 2)).toBe(1);
    expect(marsEntryFire(slow)).toBe(0);
  });

  it.each([
    ['ahead of it', [0, 1, 0.2]],
    ['behind it', [0, -1, 0.2]],
    ['aside', [1, 0, 0]],
    ['right across', [0, 0, -1]],
    ['right below', [0, 0, 1]],
  ])('goes from its craft down to over its spot without a jump: %s', (_, to) => {
    const spot = unit(to),
      p = marsEntryPath(SHIP, WAY, spot);
    expect(far(marsEntryAt(p, 0), SHIP)).toBeLessThan(1e-6);
    expect(angle(marsEntryAt(p, MARS_ENTRY.slow), spot)).toBeLessThan(1e-6);
    let was = marsEntryAt(p, 0),
      high = Infinity;
    for (let t = 0; t <= MARS_ENTRY_MS + 3_000; t += 1000 / 60) {
      const at = marsEntryAt(p, t);
      // (at most some 50 km a frame, as fast as it goes round)
      expect(far(at, was)).toBeLessThan(50);
      const h = Math.hypot(...at) - R;
      expect(h).toBeLessThanOrEqual(high + 1e-9);
      high = h;
      was = at;
    }
    // (low over its spot as the map takes over, above the ground)
    expect(marsEntryHeight(MARS_ENTRY_MS, p.from)).toBeLessThan(10);
    expect(marsEntryHeight(MARS_ENTRY_MS + 60_000, p.from)).toBeGreaterThan(0);
    for (const t of [0, MARS_ENTRY.burn, MARS_ENTRY.fire, MARS_ENTRY_MS]) expect(Math.hypot(...marsEntryWay(p, t))).toBeCloseTo(1, 6);
  });

  it('lets go of its cruise stage, which drifts off, tumbling, and is gone in a few seconds', () => {
    const p = marsEntryPath(SHIP, WAY, unit([1, 1, 0.5]));
    expect(marsCruiseStageAt(p, MARS_ENTRY.part - 1)).toBeNull();
    const first = marsCruiseStageAt(p, MARS_ENTRY.part)!;
    expect(far(first.at, marsEntryAt(p, MARS_ENTRY.part))).toBeLessThan(1);
    expect(first.shown).toBe(1);
    const later = marsCruiseStageAt(p, MARS_ENTRY.part + 2_000)!;
    expect(far(later.at, marsEntryAt(p, MARS_ENTRY.part + 2_000))).toBeGreaterThan(20);
    expect(angle(later.nose, first.nose)).toBeGreaterThan(0.5);
    expect(later.shown).toBeLessThan(1);
    expect(marsCruiseStageAt(p, MARS_ENTRY.part + 10_000)).toBeNull();
  });

  it('starts before the landing the Mars map shows, which follows on from it, on the flat map', () => {
    const f = {
      id: 'r',
      kind: 'marsrover',
      ownerId: 'm1',
      arriveAt: 0,
      marsLand: { x: 1500, y: 1700, at: 100_000, down: 130_000 },
    } as unknown as FlightInfo;
    expect(marsEntryStart(f)).toBe(100_000 - MARS_ENTRY_MS);
    expect(marsEntryStart({ marsLand: undefined })).toBeNull();
    expect(groundLegs(f)).toEqual([{ world: 'mars', way: 'down', x: 1500.5, y: 1700.5, from: 100_000, to: 130_000 }]);
    expect(groundLegAt(f, 99_999)).toBeNull();
    expect(groundLegAt(f, 140_000)?.world).toBe('mars');
  });
});
