// A store for solids on Mars (Dec 22): a module the cargo rocket brings, with room for food (baseworld.ts storeHolds);
// the Moon has none.
import { describe, expect, it } from 'vitest';
import {
  GOODS,
  MARS_BASE,
  MODULE_IDS,
  MOON_BASE,
  checkManifest,
  defOf,
  lifeCaps,
  manifestPrice,
  manifestTonnes,
  materialCap,
  newModuleOn,
  type LifeModule,
  type ModuleId,
} from '../src/index.ts';

const on = (id: ModuleId, world = MARS_BASE): LifeModule => newModuleOn(id, world);
const food: LifeModule = { ...on('store'), holds: 'food' };

describe('the Mars store', () => {
  it('adds room on Mars for what it holds, a store’s worth each; none till picked, none on the Moon', () => {
    const hab = [on('habitat')];
    const base = lifeCaps(hab, false, MARS_BASE).food;
    const kg = MARS_BASE.storeKg.food!;
    expect(MARS_BASE.storeHolds).toEqual(['food', 'steel', 'glass']);
    for (const k of MARS_BASE.storeHolds) expect(MARS_BASE.goods, GOODS[k].name).toContain(k);
    expect(lifeCaps([...hab, on('store')], false, MARS_BASE).food).toBe(base);
    const steel: LifeModule = { ...on('store'), holds: 'steel' };
    expect(lifeCaps([...hab, steel], false, MARS_BASE)).toEqual(lifeCaps(hab, false, MARS_BASE));
    expect(materialCap([steel, steel, food], 'steel', MARS_BASE)).toBe(2 * MARS_BASE.storeKg.steel!);
    expect(materialCap([steel], 'glass', MARS_BASE)).toBe(0);
    expect(kg).toBeGreaterThan(0);
    expect(lifeCaps([...hab, food], false, MARS_BASE).food).toBe(base + kg);
    expect(lifeCaps([...hab, food, food], true, MARS_BASE).food).toBe(base + 2 * kg);
    // (nothing else)
    const { food: _f, ...rest } = lifeCaps([...hab, food], false, MARS_BASE);
    const { food: _g, ...was } = lifeCaps(hab, false, MARS_BASE);
    expect(rest).toEqual(was);
    // (the Moon: not a module there, and no room if one were)
    expect(MOON_BASE.modules).not.toContain('store');
    expect(MODULE_IDS).not.toContain('store');
    expect(lifeCaps([on('habitat', MOON_BASE), on('store', MOON_BASE)], false, MOON_BASE).food).toBe(
      lifeCaps([on('habitat', MOON_BASE)], false, MOON_BASE).food,
    );
  });

  it('is cargo on a Mars rocket, with a weight and a price; needs no power or crew', () => {
    expect(MARS_BASE.modules).toContain('store');
    const d = defOf('store', MARS_BASE);
    expect(d.packable).toBe(true);
    expect([d.w, d.h, d.kw, d.workers]).toEqual([2, 2, 0, 0]);
    expect(checkManifest({ store: 1 }, 0, undefined, MARS_BASE)).toBeNull();
    expect(checkManifest({ store: 1 }, 0)).not.toBeNull();
    expect(manifestTonnes({ store: 1 }, 0, MARS_BASE)).toBe(d.tonnes);
    expect(manifestPrice({ store: 1 }, MARS_BASE)).toBe(MARS_BASE.launchPrice + MARS_BASE.prices.store!);
  });
});
