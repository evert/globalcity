import { describe, expect, it } from 'vitest';
import {
  cityHolds,
  FIRST_FUEL_KG,
  GOODS,
  launchFuelKg,
  launchHydrogenKg,
  launchSteelT,
  madeDay,
  MARS_BASE,
  MISSION_KINDS,
  MISSIONS,
  withFirstFuel,
} from '../src/index.ts';

describe('rocket fuel', () => {
  it('goes by the rocket, the weight and the way: 500 kg to Earth orbit, a full Moon lander 12.1 t, a full Mars rocket 8.1 t', () => {
    for (const k of MISSION_KINDS.filter((q) => MISSIONS[q].earthOrbit)) expect(launchFuelKg(k), k).toBe(500);
    // (30 t: three habitats)
    expect(launchFuelKg('lander', { habitat: 3 })).toBe(12_100);
    expect(launchFuelKg('marscargo', { habitat: 3 })).toBe(8_100);
    expect(launchFuelKg('lander', { habitat: 1 })).toBe(5_400);
    expect(launchFuelKg('lander'), 'nothing aboard').toBe(2_000);
  });
  it('counts the crew by their seats', () => {
    expect(MARS_BASE.seatT * 8).toBe(20);
    expect(launchFuelKg('marscrew', {}, 8)).toBe(launchFuelKg('marscargo', { habitat: 2 }));
    expect(launchFuelKg('lander', {}, 4)).toBeGreaterThan(launchFuelKg('lander'));
  });
  it('is set for every mission that isn’t packed', () => {
    for (const k of MISSION_KINDS.filter((q) => !MISSIONS[q].earthOrbit && !MISSIONS[q].moonBase && q !== 'lander')) {
      expect(launchFuelKg(k), k).toBeGreaterThanOrEqual(k === 'asteroid' ? 1000 : 1001); // (its rocket a small one)
      expect(launchFuelKg(k), k).toBeLessThan(3000);
    }
    expect(launchFuelKg('ioprobe'), 'a moon’s as its planet’s').toBe(launchFuelKg('jupiterprobe'));
  });
  it('has the hydrogen aboard on top', () => {
    const load = { habitat: 1, hydrogen: 100 };
    expect(launchHydrogenKg('lander', load)).toBe(launchFuelKg('lander', load) + 100);
  });
});

describe('a city’s hydrogen', () => {
  it('fills 25 t, 50 t with a container terminal', () => {
    expect([cityHolds('hydrogen', {}), cityHolds('hydrogen', { terminal: 1 })]).toEqual([25_000, 50_000]);
  });
  it('shows by the tonne, always', () => {
    expect([0, 72, 500, 950, 1000, 12_100, 24_990].map(GOODS.hydrogen.fmt)).toEqual(['0 t', '0.07 t', '0.5 t', '0.9 t', '1 t', '12.1 t', '24.9 t']);
  });
  it('and its steel last a city of a million (about 1,500 of industry) 3 full Moon landers a day, together', () => {
    const full = { habitat: 3 };
    const landers = [madeDay('steel', 1500) / launchSteelT('lander'), madeDay('hydrogen', 1500) / launchFuelKg('lander', full)];
    for (const n of landers) expect(n).toBeCloseTo(3, 1);
  });
  it('is topped up, never down', () => {
    expect(withFirstFuel(undefined)).toEqual({ hydrogen: FIRST_FUEL_KG });
    expect(withFirstFuel({ steel: 5, hydrogen: 500 })).toEqual({ steel: 5, hydrogen: FIRST_FUEL_KG });
    expect(withFirstFuel({ hydrogen: 20_000 })).toEqual({ hydrogen: 20_000 });
  });
});
