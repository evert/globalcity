// The Moon's life model, pinned (docs/base-engine.md: the Moon must not change). A dozen bases of every kind run
// through advanceLife for three lunar days, a lunar day at a time, and through the panel's views (lifeFlows, lifeRates,
// forecastLife, lifeCaps, dustTrouble). The numbers are snapshotted: a refactor that shares this engine with Mars must
// leave every one of them as it was (rounded to 9 significant digits, so a reordered sum doesn't count).
import { describe, it, expect } from 'vitest';
import {
  advanceLife,
  dustTrouble,
  forecastLife,
  habitatCrew,
  lifeCaps,
  lifeFlows,
  lifeRates,
  newLifeModule,
  nextSunChange,
  workersAt,
  NO_STOCKS,
  TANK_HOLDS,
  CANISTER_HOLDS,
  MODULE_IDS,
  SUPPLY_IDS,
  isTankHolds,
  lunarSurface,
  CARGO_IDS,
  MODULES,
  checkManifest,
  manifestTonnes,
  moduleKind,
  moduleTool,
  type Manifest,
  type LifeBase,
  type LifeModule,
  type LifeStocks,
  type ModuleId,
} from '../src/index.ts';

const DAY = 86_400_000;
const LUNAR_DAY = 29.53 * DAY;
const T0 = Date.UTC(2027, 0, 1);

/** Numbers to 9 significant digits, all the way down. */
function round(v: unknown): unknown {
  if (typeof v === 'number') return Number.isFinite(v) && v !== 0 ? Number(v.toPrecision(9)) : v;
  if (Array.isArray(v)) return v.map(round);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, round(x)]));
  return v;
}

/** The lab, the mines and the garage: off at night here, as their mayor would set them (they'd run on by default). */
const DAY_ONLY: readonly ModuleId[] = ['lab', 'icemine', 'he3mine', 'garage'];
const m = (id: ModuleId, more: Partial<LifeModule> = {}): LifeModule => ({ ...newLifeModule(id), ...(DAY_ONLY.includes(id) ? { night: false } : {}), ...more });
const stocks = (s: Partial<LifeStocks>): LifeStocks => ({ ...NO_STOCKS, ...s });

/** The bases: each with its stocks. */
const FIXTURES: Record<string, { base: LifeBase; stocks: LifeStocks }> = {
  starter: {
    base: { lat: 10, lon: 20, crew: 4, modules: [m('habitat'), m('fuelcell', { workers: 1 }), m('solar'), m('solar'), m('solar')] },
    stocks: stocks({ water: 100, oxygen: 100, food: 100 }),
  },
  farm: {
    base: {
      lat: -30,
      lon: 100,
      crew: 8,
      modules: [
        m('habitat'),
        m('hydroponics', { workers: 3 }),
        m('icemine', { workers: 3 }),
        m('fuelcell', { workers: 1 }),
        ...[1, 2, 3, 4, 5].map(() => m('solar')),
      ],
    },
    stocks: stocks({ water: 900, oxygen: 400, hydrogen: 50, food: 600 }),
  },
  grids: {
    base: {
      lat: 45,
      lon: -60,
      crew: 6,
      modules: [
        m('habitat', { grid: 1 }),
        m('solar', { grid: 1 }),
        m('solar', { grid: 1 }),
        m('lab', { workers: 2, grid: 2 }),
        m('fuelcell', { workers: 1, grid: 2 }),
        m('solar', { grid: 3 }),
      ],
    },
    stocks: stocks({ water: 500, oxygen: 300, hydrogen: 20, food: 400 }),
  },
  tanks: {
    base: {
      lat: 0,
      lon: 0,
      crew: 4,
      modules: [
        m('habitat'),
        m('fuelcell', { workers: 1, mode: 'hydrogen' }),
        m('tank', { holds: 'hydrogen' }),
        m('tank', { holds: 'oxygen' }),
        m('tank', { holds: 'water' }),
        m('solar'),
        m('solar'),
        m('solar'),
        m('solar'),
      ],
    },
    stocks: stocks({ water: 1500, oxygen: 600, hydrogen: 80, food: 300 }),
  },
  canisters: {
    base: {
      lat: 5,
      lon: 170,
      crew: 3,
      modules: [m('habitat'), m('solar'), m('canister', { contents: 'water' }), m('canister', { contents: 'food' }), m('canister', { contents: 'oxygen' })],
    },
    stocks: stocks({ water: 700, oxygen: 300, food: 1200 }),
  },
  dusty: {
    base: {
      lat: -12,
      lon: 33,
      crew: 9,
      modules: [
        m('habitat'),
        m('he3mine', { workers: 3 }),
        m('solar', { dust: 0.2, mines: [{ mine: 1, dust: 0.02 }] }),
        m('solar', { dust: 0.05 }),
        m('solar', { mines: [{ mine: 1, dust: 0.01 }] }),
        m('fuelcell', { workers: 1, mode: 'power' }),
      ],
      cleaning: 2,
    },
    stocks: stocks({ water: 800, oxygen: 500, hydrogen: 60, food: 900, he3: 3 }),
  },
  storms: {
    base: {
      lat: 20,
      lon: -20,
      crew: 5,
      modules: [
        m('habitat'),
        m('icemine', { workers: 2, storm: 'shelter', rich: true }),
        m('lab', { workers: 1 }),
        m('garage', { workers: 1 }),
        m('fuelcell', { workers: 1 }),
        m('solar'),
        m('solar'),
        m('solar'),
      ],
      storms: [
        [T0 + 3 * DAY, T0 + 3.5 * DAY],
        [T0 + 20 * DAY, T0 + 21 * DAY],
        [T0 + 50 * DAY, T0 + 52 * DAY],
      ],
      dose: [0, 120, 590],
    },
    stocks: stocks({ water: 900, oxygen: 400, hydrogen: 30, food: 700 }),
  },
  standby: {
    base: { lat: 30, lon: 30, crew: 0, modules: [m('habitat'), m('solar', { dust: 0.1 })] },
    stocks: stocks({ water: 10, oxygen: 10, food: 10 }),
  },
  starving: {
    base: { lat: -60, lon: -150, crew: 4, modules: [m('habitat'), m('solar'), m('fuelcell', { workers: 1 })] },
    stocks: stocks({ water: 30, oxygen: 50, food: 8 }),
  },
  powerOut: {
    base: { lat: 0, lon: 90, crew: 12, modules: [m('habitat'), m('habitat', { on: false }), m('solar'), m('lab', { workers: 2 })], seats: 0 },
    stocks: stocks({ water: 400, oxygen: 400, food: 400 }),
  },
  inLander: {
    base: {
      lat: 70,
      lon: 0,
      crew: 14,
      modules: [m('habitat'), m('solar'), m('solar'), m('fuelcell', { workers: 1 }), m('hydroponics', { workers: 2 })],
      seats: 4,
    },
    stocks: stocks({ water: 300, oxygen: 300, hydrogen: 40, food: 500 }),
  },
  everything: {
    base: {
      lat: -5,
      lon: -5,
      crew: 10,
      modules: [
        m('habitat'),
        m('habitat', { night: false }),
        m('lab', { workers: 3, night: true }),
        m('hydroponics', { workers: 3, storm: 'work' }),
        m('icemine', { workers: 3 }),
        m('he3mine', { workers: 3, rich: true }),
        m('dish'),
        m('garage', { workers: 1 }),
        m('pad'),
        m('tank', { holds: 'water' }),
        m('tank', { holds: 'oxygen' }),
        m('fuelcell', { workers: 1 }),
        m('fuelcell', { mode: 'hydrogen' }),
        ...[1, 2, 3, 4, 5, 6, 7, 8].map(() => m('solar')),
        m('control'),
      ],
      seats: 8,
      storms: [[T0 + 10 * DAY, T0 + 10.3 * DAY]],
    },
    stocks: stocks({ water: 2000, oxygen: 1200, hydrogen: 150, food: 2500, he3: 10 }),
  },
};

describe('the Moon’s life model, pinned', () => {
  for (const [name, { base, stocks: s0 }] of Object.entries(FIXTURES))
    it(name, () => {
      const out: unknown[] = [];
      // the views at the start, by day and by night
      const sun = nextSunChange(base.lat, base.lon, T0);
      for (const t of [T0, sun.at + DAY]) {
        const f = lifeFlows(base, s0, lunarSurface(base.lat, base.lon, t).sunUp, false);
        out.push({ t, flows: f, crew: habitatCrew(base, f), workers: workersAt(base) });
        out.push({ t, storm: lifeFlows(base, s0, true, true) });
        out.push({ t, rates: lifeRates(base, s0, t), forecast: forecastLife(base, s0, t) });
      }
      out.push({ caps: lifeCaps(base.modules), stores: lifeCaps(base.modules, false) });
      out.push({ dustTrouble: dustTrouble(base, s0, T0) });
      // three lunar days, a lunar day at a time, as the server advances a base in pieces; whatever runs out is
      // brought (as a lander would) and the base goes on
      let st = s0,
        t = T0,
        b: LifeBase = base;
      const end = T0 + 3 * LUNAR_DAY;
      for (let n = 0; n < 40 && t < end - LUNAR_DAY / 100; n++) {
        const r = advanceLife(b, st, t, Math.min(end, t + LUNAR_DAY));
        out.push({ piece: n, ...r });
        st = r.stocks;
        t = r.at;
        b = {
          ...b,
          modules: b.modules.map((q, i) => (q.id === 'solar' ? { ...q, dust: r.dust[i] } : q)),
          dose: r.dose,
          ...(r.cleaning !== undefined ? { cleaning: r.cleaning } : {}),
        };
        if (r.ranOut) st = { ...st, water: st.water + 300, oxygen: st.oxygen + 300, food: st.food + 300, hydrogen: st.hydrogen + 50 };
        if (r.ranOut === 'power') b = { ...b, modules: [...b.modules, m('solar'), m('solar')] };
      }
      // and a dustless run, as dustTrouble makes
      out.push({ dustless: advanceLife(base, s0, T0, T0 + 10 * DAY, true) });
      expect(round(out)).toMatchSnapshot();
    });

  it('the Moon’s lists', () => {
    const ids = [...MODULE_IDS, 'battery', 'fuelplant', 'methane', 'cable', ...SUPPLY_IDS];
    expect({
      MODULE_IDS,
      TANK_HOLDS,
      CANISTER_HOLDS,
      SUPPLY_IDS,
      CARGO_IDS,
      tankHolds: ['water', 'oxygen', 'hydrogen', 'methane', 'food'].map(isTankHolds),
      // (the Moon toolbar's tools: moonui.ts MoonToolbar)
      toolbar: ['query', 'bulldozer', 'wire', ...MODULE_IDS.filter((x) => x !== 'canister').map(moduleTool)],
      kinds: MODULE_IDS.map(moduleKind),
      // (what can be packed: checkManifest says why not, or null)
      packs: Object.fromEntries(ids.map((id) => [id, checkManifest({ [id]: 1 }, 0) === null])),
      tonnes: Object.fromEntries(ids.map((id) => [id, manifestTonnes({ [id]: 1 } as Manifest)])),
      modules: Object.fromEntries(MODULE_IDS.map((id) => [id, MODULES[id]])),
    }).toMatchSnapshot();
  });
});
