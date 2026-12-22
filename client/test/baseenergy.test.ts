// A base's power there to use (baseenergy.ts baseSupply), as its box's ⚡ line and its Energy panel say: the sun's now,
// and the fuel cells' and the batteries' full output while they have something to give.
import { describe, expect, it } from 'vitest';
import { FC_OUT_KW, MARS_BASE, type MoonModuleInfo } from '@globalcity/shared';
import { baseSupply, rowSpot } from '../src/baseenergy.ts';

const mod = (id: MoonModuleInfo['id'], state: MoonModuleInfo['state'] = 'running', extra: Partial<MoonModuleInfo> = {}): MoonModuleInfo => ({
  id,
  x: 0,
  y: 0,
  on: true,
  night: true,
  state,
  workers: 0,
  ...extra,
});
const power = (p: Partial<{ solar: number; fuelCell: number; battery: number }>) => ({ load: 5, solar: 0, fuelCell: 0, split: 0, waste: 0, ...p });
const stocks = (s: Partial<{ hydrogen: number; kwh: number }>) => ({ water: 0, oxygen: 0, food: 0, he3: 0, hydrogen: 0, ...s });

describe('a base’s power to use', () => {
  it('the Moon: the sun, and a staffed fuel cell plant’s most while there is hydrogen', () => {
    const modules = [mod('solar'), mod('fuelcell', 'running', { workers: 1, mode: 'auto' })];
    expect(baseSupply({ power: power({ solar: 10 }), modules, stocks: stocks({ hydrogen: 50 }) }, null)).toBe(10 + FC_OUT_KW);
    expect(baseSupply({ power: power({ solar: 10 }), modules, stocks: stocks({}) }, null), 'no hydrogen').toBe(10);
    const making = [mod('solar'), mod('fuelcell', 'running', { workers: 1, mode: 'hydrogen' })];
    expect(baseSupply({ power: power({ solar: 10 }), modules: making, stocks: stocks({ hydrogen: 50 }) }, null), 'set to make hydrogen only').toBe(10);
    const idle = [mod('solar'), mod('fuelcell', 'unstaffed')];
    expect(baseSupply({ power: power({ solar: 10 }), modules: idle, stocks: stocks({ hydrogen: 50 }) }, null), 'no one at work there').toBe(10);
  });
  it('Mars: the sun, and the batteries’ most while they hold a charge', () => {
    const modules = [mod('solar'), mod('battery'), mod('battery')];
    expect(baseSupply({ power: power({ solar: 3 }), modules, stocks: stocks({ kwh: 20 }) }, MARS_BASE)).toBe(3 + 2 * MARS_BASE.battery.kw);
    expect(baseSupply({ power: power({ solar: 3 }), modules, stocks: stocks({ kwh: 0 }) }, MARS_BASE), 'empty').toBe(3);
  });
});

describe('a row of the Energy panel clicked', () => {
  const a = mod('solar', 'running', { x: 10, y: 20 }),
    b = mod('solar', 'running', { x: 30, y: 40 });
  const sx = (m: MoonModuleInfo) => m.x + 1,
    sy = (m: MoonModuleInfo) => m.y + 1; // (a 2x2 array's middle)
  it('flies to its modules one after another', () => {
    expect(rowSpot([a, b], null, 0, false)).toEqual({ x: sx(a), y: sy(a) });
    expect(rowSpot([a, b], null, 1, false)).toEqual({ x: sx(b), y: sy(b) });
    expect(rowSpot([a, b], null, 2, false), 'round again').toEqual({ x: sx(a), y: sy(a) });
  });
  it('a grid: to the middle of its modules', () => {
    expect(rowSpot([a, b], null, 0, true)).toEqual({ x: (sx(a) + sx(b)) / 2, y: (sy(a) + sy(b)) / 2 });
    expect(rowSpot([], null, 0, true)).toBeNull();
  });
});
