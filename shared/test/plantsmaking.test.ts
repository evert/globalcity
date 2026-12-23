// What each fuel cell plant makes now, for its look on the map (lunarlife.ts plantsMaking).
import { describe, it, expect } from 'vitest';
import { lifeFlows, newLifeModule, NO_STOCKS, plantsMaking, type LifeModule, type LifeStocks, type ModuleId } from '../src/index.ts';

const m = (id: ModuleId, o: Partial<LifeModule> = {}): LifeModule => ({ ...newLifeModule(id), ...o });
const plant = (o: Partial<LifeModule> = {}) => m('fuelcell', { workers: 1, ...o });
const FULL: LifeStocks = { ...NO_STOCKS, water: 400, oxygen: 200, hydrogen: 10, food: 100 };
const makes = (modules: LifeModule[], sun: boolean, stocks = FULL) =>
  Object.fromEntries(plantsMaking(modules, lifeFlows({ lat: 0, lon: 0, crew: 4, modules }, stocks, sun, false, true)));

describe('what a hydrogen plant makes', () => {
  const base = (o: Partial<LifeModule> = {}) => [m('habitat'), plant(o), m('solar'), m('solar'), m('solar')];
  it('is hydrogen with spare sun, power at night', () => {
    expect(makes(base(), true)).toEqual({ 1: 'hydrogen' });
    expect(makes(base(), false)).toEqual({ 1: 'power' });
  });
  it('is nothing when its mode rules that out, no one works there, or the tanks are empty', () => {
    expect(makes(base({ mode: 'power' }), true)).toEqual({});
    expect(makes(base({ mode: 'hydrogen' }), false)).toEqual({});
    expect(makes(base({ workers: 0 }), false)).toEqual({});
    expect(makes(base(), false, { ...FULL, hydrogen: 0 })).toEqual({});
  });
  it('is each plant’s own: by its mode, and by its grid', () => {
    expect(makes([...base(), plant({ mode: 'hydrogen' })], false)).toEqual({ 1: 'power' });
    const two = [m('habitat', { grid: 1 }), plant({ grid: 1 }), m('solar', { grid: 2 }), plant({ grid: 2 })];
    expect(makes(two, true)).toEqual({ 1: 'power', 3: 'hydrogen' });
  });
});
