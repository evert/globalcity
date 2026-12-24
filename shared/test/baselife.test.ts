// One life model on two worlds (baseworld.ts): a Mars base on the Moon's engine. Rovers set it down with no crew, so
// what needs no crew runs; the sun rises and sets each sol and a battery carries the night; the ice mine digs water and
// the fuel plant makes the crew's fuel home of it.
import { describe, it, expect } from 'vitest';
import {
  MARS_BASE,
  MOON_BASE,
  advanceLife,
  checkManifest,
  manifestTonnes,
  forecastLife,
  latOf,
  lifeCaps,
  lifeFlows,
  lonOf,
  newModuleOn,
  nextSunChange,
  noStocks,
  stockOf,
  type LifeBase,
  type LifeModule,
  type LifeStocks,
  type ModuleId,
} from '../src/index.ts';

const H = 3_600_000;
const T0 = Date.UTC(2027, 2, 1);
// (a site near the equator)
const lat = latOf(2100),
  lon = lonOf(4000);
const m = (id: ModuleId, more: Partial<LifeModule> = {}): LifeModule => ({ ...newModuleOn(id, MARS_BASE), ...more });
/** A modest first base: 8 arrays, a battery, an ice mine, a fuel plant, tanks for methane and oxygen, a habitat. */
const modest = (crew = 0, more: LifeModule[] = []): LifeBase => ({
  lat,
  lon,
  crew,
  world: MARS_BASE,
  modules: [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map(() => m('solar')),
    m('battery'),
    m('icemine'),
    m('fuelplant'),
    m('tank', { holds: 'methane' }),
    m('tank', { holds: 'oxygen' }),
    m('habitat'),
    ...more,
  ],
});
const CREW_FUEL = { methane: 4 * 500, oxygen: 4 * 1750 };
const fuelled = (s: LifeStocks) => stockOf(s, 'methane') >= CREW_FUEL.methane && s.oxygen >= CREW_FUEL.oxygen;

/** Hours till `base` holds four crew's fuel home, from empty, an hour at a time. */
function hoursToFuel(base: LifeBase, from = T0): number {
  let s = noStocks(MARS_BASE),
    t = from;
  for (let h = 0; h < 24 * 10; h++) {
    if (fuelled(s)) return h;
    const r = advanceLife(base, s, t, t + H);
    s = r.stocks;
    t = r.at;
  }
  return Infinity;
}

describe('a Mars base on the Moon’s engine', () => {
  it('keeps the Moon’s numbers: the Moon is the default world', () => {
    expect(MOON_BASE.standby).toBe(true);
    expect(noStocks()).toEqual({ water: 0, oxygen: 0, hydrogen: 0, food: 0, he3: 0 });
    expect(Object.keys(noStocks(MARS_BASE)).sort()).toEqual(['food', 'he3', 'hydrogen', 'kwh', 'methane', 'oxygen', 'water']);
  });

  it('runs with no crew: the ice mine and fuel plant work, the habitat is powered', () => {
    const b = modest();
    const noon = (() => {
      let t = T0;
      while (MARS_BASE.sun(lat, lon, t) < 0.9) t += 10 * 60_000;
      return t;
    })();
    const f = lifeFlows(b, { ...noStocks(MARS_BASE), water: 3000 }, MARS_BASE.sun(lat, lon, noon));
    const ran = (id: ModuleId) => f.running.some((i) => b.modules[i].id === id);
    expect(ran('icemine') && ran('fuelplant') && ran('habitat')).toBe(true);
    expect(f.plant?.share).toBeGreaterThan(0);
  });

  it('a modest base fills four crew’s fuel home in about a day, wherever it is', () => {
    // (the sol's time it starts at, and the site, change it by hours: night comes first, or the sun is lower)
    for (const t of [T0, T0 + 9 * H, T0 + 17 * H]) {
      const h = hoursToFuel(modest(), t);
      expect(h).toBeGreaterThanOrEqual(10);
      expect(h).toBeLessThanOrEqual(30);
    }
  });

  it('solar follows the sun: none at night, more the higher it is; the battery carries the night', () => {
    const b = modest();
    const sun = nextSunChange(lat, lon, T0, MARS_BASE);
    const night = sun.sunUp ? sun.at - H : nextSunChange(lat, lon, sun.at, MARS_BASE).at - H;
    const s = { ...noStocks(MARS_BASE), water: 3000, kwh: 150 };
    const dark = lifeFlows(b, s, MARS_BASE.sun(lat, lon, night));
    expect(dark.solarKw).toBe(0);
    expect(dark.batteryKw).toBeGreaterThan(0);
    const low = lifeFlows(b, s, 0.3),
      high = lifeFlows(b, s, 0.9);
    expect(high.solarKw).toBeGreaterThan(low.solarKw);
    expect(high.chargeKw).toBeGreaterThan(0);
    expect(lifeCaps(b.modules, false, MARS_BASE).kwh).toBe(MARS_BASE.battery.kwh);
  });

  it('a fuel plant with no water stands dry; with full methane stores, full', () => {
    const b = modest();
    const f = lifeFlows(b, noStocks(MARS_BASE), 1);
    expect(f.dry.map((i) => b.modules[i].id)).toContain('fuelplant');
    const full = lifeFlows(b, { ...noStocks(MARS_BASE), water: 3000, methane: 2000 }, 1);
    expect(full.full?.map((i) => b.modules[i].id)).toEqual(['fuelplant']);
  });

  it('the crew breathe the plant’s oxygen, but not the fuel home: it counts as run out', () => {
    const b = modest(4, [m('hydroponics', { workers: 2 })]);
    const s = { ...noStocks(MARS_BASE), water: 3000, food: 1000, methane: 2000, oxygen: CREW_FUEL.oxygen + 10 };
    const fc = forecastLife({ ...b, modules: b.modules.filter((x) => x.id !== 'fuelplant') }, s, T0);
    expect(fc.runsOut?.resource).toBe('oxygen');
    expect(fc.runsOut!.at - T0).toBeLessThan(4 * 24 * H);
  });
});

describe('a lander to Mars', () => {
  it('packs Mars’s modules, machines and supplies; the Moon still packs none of them', () => {
    expect(checkManifest({ battery: 1, fuelplant: 1, rover: 2, water: 3, cable: 50 }, 0, undefined, MARS_BASE)).toBe(null);
    expect(checkManifest({ battery: 1 }, 0)).not.toBe(null);
    expect(checkManifest({ rover: 1 }, 0)).not.toBe(null);
    expect(checkManifest({ he3mine: 1 }, 0, undefined, MARS_BASE)).not.toBe(null);
    expect(checkManifest({ icemine: 4 }, 0, undefined, MARS_BASE)).not.toBe(null); // (32 t)
    expect(manifestTonnes({ icemine: 1, tank: 2, rover: 1 }, 0, MARS_BASE)).toBe(12);
    // (each world's seat, and as many as its lander has)
    expect(manifestTonnes({ rover: 1 }, 8, MARS_BASE)).toBe(manifestTonnes({ rover: 1 }, 0, MARS_BASE) + 20);
    expect(manifestTonnes({}, 4)).toBe(0.4);
    expect(checkManifest({}, 8, undefined, MARS_BASE)).toBe(null);
    expect(checkManifest({}, 9, undefined, MARS_BASE)).not.toBe(null);
    expect(checkManifest({ rover: 11 }, 8, undefined, MARS_BASE)).not.toBe(null);
  });
});
