// What each fuel cell plant and battery does now, for their looks on the map (lunarlife.ts modulesMaking).
import { describe, it, expect } from 'vitest';
import { lifeFlows, MARS_BASE, newLifeModule, NO_STOCKS, modulesMaking, type LifeModule, type LifeStocks, type ModuleId } from '../src/index.ts';

const m = (id: ModuleId, o: Partial<LifeModule> = {}): LifeModule => ({ ...newLifeModule(id), ...o });
const plant = (o: Partial<LifeModule> = {}) => m('fuelcell', { workers: 1, ...o });
const FULL: LifeStocks = { ...NO_STOCKS, water: 400, oxygen: 200, hydrogen: 10, food: 100 };
const makes = (modules: LifeModule[], sun: boolean, stocks = FULL) =>
  Object.fromEntries(modulesMaking({ modules }, stocks, lifeFlows({ lat: 0, lon: 0, crew: 4, modules }, stocks, sun, false, true)));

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

describe('what a battery does', () => {
  const CAP = MARS_BASE.battery.kwh;
  const does = (modules: LifeModule[], sun: boolean, kwh: number, crew = 4) => {
    const base = { lat: 0, lon: 0, crew, modules, world: MARS_BASE },
      stocks = { ...FULL, kwh };
    return Object.fromEntries(modulesMaking(base, stocks, lifeFlows(base, stocks, sun, false, true)));
  };
  const base = [m('habitat'), m('battery'), m('solar'), m('solar'), m('solar')];
  it('charges with spare sun, and gives power at night', () => {
    expect(does(base, true, CAP / 2)).toEqual({ 1: 'charging' });
    expect(does(base, false, CAP / 2)).toEqual({ 1: 'discharging' });
  });
  it('is idle full by day, and with charge but nothing to feed', () => {
    expect(does(base, true, CAP)).toEqual({});
    expect(does([m('battery'), m('solar')], false, CAP / 2)).toEqual({});
    expect(does([m('battery')], false, CAP)).toEqual({});
  });
  it('charges empty, and gives power full', () => {
    expect(does(base, true, 0)).toEqual({ 1: 'charging' });
    expect(does(base, false, CAP)).toEqual({ 1: 'discharging' });
  });
  it('is empty with no charge and none coming: at night, with no sun to spare, or with no solar array', () => {
    expect(does(base, false, 0)).toEqual({ 1: 'empty' });
    expect(does([m('habitat'), m('battery')], true, 0)).toEqual({ 1: 'empty' });
    expect(does([m('battery')], true, 0)).toEqual({ 0: 'empty' });
    expect(does([...Array.from({ length: 6 }, () => m('habitat')), m('battery'), m('solar')], true, 0)).toEqual({ 6: 'empty' });
  });
  it('is empty with a trickle left, not one step empty and the next giving power', () => {
    for (const kwh of [0, CAP * 0.002, CAP * 0.01]) expect(does(base, false, kwh)).toEqual({ 1: 'empty' });
    expect(does(base, false, CAP * 0.02)).toEqual({ 1: 'discharging' });
    expect(does(base, true, CAP * 0.002)).toEqual({ 1: 'charging' });
  });
  it('is empty on one grid while another’s charges, and linked to nothing', () => {
    const two = [m('habitat', { grid: 1 }), m('battery', { grid: 1 }), m('solar', { grid: 2 }), m('battery', { grid: 2 }), m('battery', { grid: 3 })];
    expect(does(two, true, 0)).toEqual({ 1: 'empty', 3: 'charging', 4: 'empty' });
  });
  it('is by its grid, and all of a grid’s alike', () => {
    const two = [m('habitat', { grid: 1 }), m('battery', { grid: 1 }), m('battery', { grid: 1 }), m('solar', { grid: 2 }), m('battery', { grid: 2 })];
    expect(does(two, true, CAP)).toEqual({ 1: 'discharging', 2: 'discharging', 4: 'charging' });
  });
  it('needs no crew on Mars', () => {
    expect(does([m('battery'), m('solar')], true, 0, 0)).toEqual({ 0: 'charging' });
  });
});
