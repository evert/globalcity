// What opens to a farm, and when (farmsteps.ts).
import { describe, it, expect } from 'vitest';
import {
  CROPS,
  FARM_BUILDINGS,
  FARM_N,
  FARM_STAGES,
  FARM_TOOL_IDS,
  FARM_VIEWS,
  Farm,
  FarmGround,
  LOT_H,
  LOT_W,
  farmPlace,
  farmStages,
  farmThingName,
  isFarmThing,
  newFarm,
  ripens,
  stageOf,
  type FarmPlace,
} from '@globalcity/shared';

const NORFOLK = farmPlace(26, 42.8, -80.4),
  FLEVOLAND = farmPlace(15, 52.5, 5.6),
  LUXOR = farmPlace(4, 25.7, 32.6),
  PAMPAS = farmPlace(14, -35, -60);
function make(place: FarmPlace): Farm {
  const ground = new FarmGround(() => false, 1000, 3000);
  const { s, t } = newFarm(ground, place, 5, { x: 2 * LOT_W - 5, y: LOT_H }, 75, 7);
  return new Farm(s, t, ground, place, new Uint8Array(FARM_N));
}

describe('the stages of a farm', () => {
  it('open every tool, crop and view once, each stage after more sold', () => {
    const all = FARM_STAGES.flatMap((s) => s.opens);
    expect(new Set(all).size).toBe(all.length);
    for (const t of [
      ...FARM_TOOL_IDS,
      ...CROPS.map((c) => c.id),
      ...FARM_VIEWS,
      ...Object.keys(FARM_BUILDINGS).filter((k) => k !== 'home'),
      'track',
      'road',
      'tractor',
    ])
      expect(isFarmThing(t), t).toBe(true);
    for (const t of all) expect(farmThingName(t), t).toBeTruthy();
    const sold = FARM_STAGES.map((s) => s.needs).filter((n) => typeof n === 'number');
    expect(sold).toEqual([...sold].sort((a, b) => a - b));
  });
  it('are the same everywhere but for deserts and cool places', () => {
    expect(farmStages(NORFOLK)).toBe(FARM_STAGES);
    expect(farmStages(PAMPAS)).toBe(FARM_STAGES);
    const cool = farmStages(FLEVOLAND);
    expect([stageOf(cool, 'canola'), stageOf(cool, 'corn'), stageOf(cool, 'pump')]).toEqual([0, 1, 1]);
    const dry = farmStages(LUXOR);
    expect([stageOf(dry, 'pump'), stageOf(dry, 'water'), stageOf(dry, 'corn'), stageOf(dry, 'canola')]).toEqual([0, 0, 0, 1]);
    for (const s of [cool, dry]) expect(s.flatMap((q) => q.opens).sort()).toEqual(FARM_STAGES.flatMap((q) => q.opens).sort());
  });
  it('know where corn ripens', () => {
    expect([NORFOLK, PAMPAS, LUXOR].map((p) => ripens(p, 'corn'))).toEqual([true, true, true]);
    expect(ripens(FLEVOLAND, 'corn')).toBe(false);
    expect(ripens(FLEVOLAND, 'wheat')).toBe(true);
  });
  it('come one after another as a farm sells, and never go', () => {
    const f = make(NORFOLK),
      next = (): void => f.step(f.s.day + 1);
    next();
    expect(f.s.level).toBe(0);
    expect(f.opens('silo')).toBe(false);
    expect(f.ahead).toBe(FARM_STAGES[1]);
    f.s.stock[0] = 100;
    f.sell(0);
    next();
    expect(f.s.sold).toBeGreaterThan(0);
    expect(f.s.level).toBe(1);
    expect(f.opened).toEqual(FARM_STAGES[1].opens);
    next();
    expect(f.opened).toEqual([]);
    f.s.sold = FARM_STAGES[3].needs as number;
    next();
    expect(f.s.level, 'two at once').toBe(3);
    f.s.money = -1e5;
    next();
    expect(f.s.level).toBe(3);
    f.s.sold = 1e9;
    next();
    expect(f.ahead).toBeUndefined();
  });
});
