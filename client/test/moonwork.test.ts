// A Moon module's dialog in words (moonwork.ts, for moonui.ts ModulePanel): its state, what its workers make, the
// crew free to add, and a fuel cell plant's two ways.
import { describe, expect, it } from 'vitest';
import {
  FC_IN_KW,
  FC_KWH_PER_KG_H2,
  FC_OUT_KW,
  ICE_KG_DAY,
  SPLIT_KWH_PER_KG,
  lifeCaps,
  lifeFlows,
  newLifeModule,
  type FuelCellMode,
  type LifeBase,
  type LifeModule,
  type LifeStocks,
  type ModuleId,
  type MoonModuleInfo,
} from '@globalcity/shared';
import {
  canisterLine,
  canisterStatus,
  canisterVentLine,
  storeCaps,
  freeCrewLine,
  fuelCellNow,
  fuelCellRates,
  landerLine,
  moduleStatus,
  rateMark,
  stockFill,
  TANK_NAMES,
  tankStatus,
  tankSwitchLine,
  workLine,
} from '../src/moonwork.ts';

const mod = (o: Partial<MoonModuleInfo>): MoonModuleInfo => ({ id: 'lab', x: 0, y: 0, on: true, night: false, state: 'running', workers: 0, ...o });

describe('a Moon module dialog', () => {
  it('says what the module is doing', () => {
    expect(moduleStatus(mod({}), { sunUp: true })).toMatchObject({ text: 'Running', level: 'ok' });
    expect(moduleStatus(mod({ state: 'unstaffed' }), { sunUp: true }).level).toBe('warn');
    expect(moduleStatus(mod({ state: 'shed' }), { sunUp: true })).toMatchObject({ text: 'Shut down: not enough power', level: 'bad' });
    expect(moduleStatus(mod({ state: 'off' }), { sunUp: false }).text, 'on, but not at night').toBe('Off for the lunar night');
    expect(moduleStatus(mod({ state: 'off', on: false }), { sunUp: false }).text).toBe('Switched off');
  });

  it('says what its workers make, in all and each', () => {
    expect(workLine('icemine', 2, [])).toEqual({ text: `2 workers → ${2 * ICE_KG_DAY} kg of water a day`, sub: `${ICE_KG_DAY} kg a day each` });
    expect(workLine('icemine', 0, []).sub, 'none: what one would make').toBe(`1 worker → ${ICE_KG_DAY} kg of water a day`);
    expect(workLine('lab', 1, [mod({ workers: 1 })]).text).toBe('1 worker → 720 science an hour');
  });

  it('says why no one more can be added', () => {
    const life = { crew: 6, free: 1, idle: 1, housed: 6, inLander: 0 };
    expect(freeCrewLine(life)).toEqual({ text: 'Free crew: 1 of 6 at the base', none: false });
    expect(freeCrewLine({ ...life, crew: 2, free: 3, housed: 2 }).text).toBe('Free crew: 1 of 2 at the base. 2 still on the way: they start when they land');
    expect(freeCrewLine({ ...life, free: 0, idle: 0 }).none).toBe(true);
  });

  it('counts only the crew in the habitats as free: the crew in the lander can’t work', () => {
    // 6 crew, a habitat with power for 4 of them: 2 in the lander, with no work given
    const life = { crew: 6, free: 3, idle: 1, housed: 4, inLander: 2 };
    expect(freeCrewLine(life).text).toBe('Free crew: 1 of 4 in the habitats. 2 in the lander: they start once a habitat with power has room');
    expect(freeCrewLine({ ...life, free: 2, idle: 0 })).toEqual({
      text: 'No free crew in the habitats. Work can be given ahead to 2 in the lander: they start once a habitat with power has room',
      none: false,
    });
    expect(freeCrewLine({ ...life, free: 0, idle: 0 })).toEqual({
      text: 'No free crew: all 6 have work, but 2 live in the lander and can’t work until a habitat with power has room',
      none: true,
    });
    expect(moduleStatus(mod({ state: 'unstaffed', workers: 1, inLander: 1 }), { sunUp: false }).text).toMatch(/live in the lander/);
  });

  it('says why the crew lives in the lander, and what to do', () => {
    const hab = (state: MoonModuleInfo['state']) => mod({ id: 'habitat', state });
    expect(landerLine({ inLander: 0, landers: 1, modules: [], sunUp: true })).toBeNull();
    expect(landerLine({ inLander: 4, landers: 1, modules: [], sunUp: true })).toEqual({
      text: '4 crew living in the lander: they can’t work',
      fix: 'Place a habitat with power',
    });
    expect(landerLine({ inLander: 4, landers: 2, modules: [hab('dark')], sunUp: true })!.fix).toMatch(/power line/);
    const shed = { inLander: 4, landers: 2, modules: [hab('running'), hab('shed')] };
    expect(landerLine({ ...shed, sunUp: true })!.fix).toMatch(/short of power: .* add solar arrays/);
    expect(landerLine({ ...shed, sunUp: false })!.fix).toMatch(/short of power for the night: .* fuel cell charge/);
    expect(landerLine({ inLander: 2, landers: 2, modules: [hab('running')], sunUp: true })).toEqual({
      text: '2 crew living in the landers: they can’t work',
      fix: 'The habitats are full: place another, with power',
    });
  });

  it('works out a fuel cell plant both ways from the rules', () => {
    const r = fuelCellRates();
    expect(r.split.water).toBeCloseTo(FC_IN_KW / SPLIT_KWH_PER_KG);
    expect(r.split.hydrogen + r.split.oxygen).toBeCloseTo(r.split.water);
    expect(r.split.oxygen / r.split.hydrogen).toBeCloseTo(8);
    expect(r.burn.hydrogen * FC_KWH_PER_KG_H2).toBeCloseTo(FC_OUT_KW);
    expect(r.burn.water).toBeLessThan(r.burn.hydrogen * 9);
  });

  it('marks a stock rising or falling, with its rate; nothing when it’s steady', () => {
    expect(rateMark('water', -1.234)).toEqual({ up: false, text: '−1.2 kg an hour' });
    expect(rateMark('food', 0.3)).toEqual({ up: true, text: '+0.3 kg an hour' });
    expect(rateMark('he3', 1.5 / 24)).toEqual({ up: true, text: '+63 g an hour' });
    expect(rateMark('hydrogen', -5 / FC_KWH_PER_KG_H2)).toEqual({ up: false, text: '−5 kWh an hour' });
    expect(rateMark('oxygen', 0)).toBeNull();
    expect(rateMark('oxygen', 0.0004), 'under a gram an hour').toBeNull();
    expect(rateMark('oxygen', undefined), 'an older server').toBeNull();
  });

  describe('says what a fuel cell plant is doing now', () => {
    // (a base run by the sim itself, lifeFlows, and the life the server sends from it)
    const place = (id: ModuleId, o: Partial<LifeModule> = {}): LifeModule => ({ ...newLifeModule(id), ...o });
    const plant = (mode: FuelCellMode = 'auto', workers = 1) => place('fuelcell', { mode, workers });
    const now = (modules: LifeModule[], s: Partial<LifeStocks>, sunUp: boolean, crew = 3, at = modules.findIndex((q) => q.id === 'fuelcell')) => {
      const base: LifeBase = { lat: 0, lon: 0, crew, modules };
      const stocks: LifeStocks = { water: 1000, oxygen: 200, hydrogen: 50, food: 100, he3: 0, ...s };
      const f = lifeFlows(base, stocks, sunUp);
      const infos = modules.map((q, i): MoonModuleInfo => ({
        id: q.id,
        x: i,
        y: 0,
        on: q.on,
        night: q.night,
        workers: q.workers,
        mode: q.id === 'fuelcell' ? (q.mode ?? 'auto') : undefined,
        state: crew <= 0 ? 'off' : f.running.includes(i) ? 'running' : f.shed.includes(i) ? 'shed' : f.unstaffed.includes(i) ? 'unstaffed' : 'off',
      }));
      const life = {
        crew,
        sunUp,
        stocks,
        caps: lifeCaps(modules),
        modules: infos,
        power: { load: f.loadKw, solar: f.solarKw, fuelCell: f.fuelCellKw, split: f.splitKw, waste: f.wasteKw },
      };
      return fuelCellNow(infos[at], life);
    };
    // a habitat (5 kW) and two solar arrays: 15 kW spare by day, 5 kW short at night
    const base = (...more: LifeModule[]) => [place('habitat'), place('solar'), place('solar'), ...more];

    it('in Auto, stores spare sunlight by day and gives power at night', () => {
      expect(now(base(plant()), {}, true)).toEqual({ text: 'Auto: storing 15 kW of spare sunlight as hydrogen', on: true });
      expect(now(base(plant()), {}, false)).toEqual({ text: 'Auto: giving 5 kW from the fuel cells, the sun is down', on: true });
      // (one array, and an ice mine with two at work: 15 kW for 10)
      const short = [place('habitat'), place('solar'), plant(), place('icemine', { workers: 2 })];
      expect(now(short, {}, true).text).toBe('Auto: giving 5 kW from the fuel cells, the solar arrays fall short');
    });

    it('says why it is idle', () => {
      expect(now(base(plant()), { water: 3 * 0.5 * 2 }, true), 'water at the reserve').toEqual({ text: 'Auto: idle. No water to split', on: false });
      expect(now(base(plant()), { hydrogen: 0 }, false).text).toBe('Auto: idle. The tanks are empty');
      expect(now(base(plant('power')), { hydrogen: 0 }, false).text).toBe('Make power: idle. The tanks are empty');
      expect(now(base(plant('power')), { oxygen: 0 }, false).text).toBe('Make power: idle. No oxygen left to burn');
      expect(now(base(plant('hydrogen')), {}, false).text).toBe('Make hydrogen: idle. No spare sunlight at night');
      expect(now(base(plant('power')), {}, true).text).toBe('Make power: idle. Nothing is short, so the spare sunlight goes to waste');
      // (an Auto plant makes up what the one array falls short; this one only splits)
      const short = [place('habitat'), place('solar'), plant('hydrogen'), plant(), place('icemine', { workers: 2 })];
      expect(now(short, {}, true, 4).text).toBe('Make hydrogen: idle. No spare sunlight: the solar arrays fall short');
      expect(now(base(plant('auto', 0)), {}, true).text).toBe('Auto: idle. It has no workers');
      expect(now(base(plant()), {}, true, 0).text).toBe('Auto: idle. Nobody is at the base');
    });

    it('tells full tanks apart', () => {
      const caps = lifeCaps(base(plant()));
      expect(now(base(plant()), { hydrogen: caps.hydrogen }, true).text).toBe('Auto: storing 15 kW of spare sunlight as oxygen; the hydrogen tanks are full');
      // (full oxygen tanks still take what the crew breathes)
      const full = now(base(plant()), { hydrogen: caps.hydrogen, oxygen: caps.oxygen }, true);
      expect(full.text).toMatch(/^Auto: the tanks are full; [\d.]+ kW of spare sunlight tops up the oxygen the crew breathes$/);
      // (oxygen over the tanks' size, say from cargo: the hydrogen isn't full, so it keeps splitting and vents the oxygen)
      expect(now(base(plant()), { oxygen: caps.oxygen + 500 }, true)).toEqual({
        text: 'Auto: storing 15 kW of spare sunlight as hydrogen; the oxygen tanks are full, the rest is vented',
        on: true,
      });
      expect(now(base(plant('hydrogen')), { oxygen: caps.oxygen + 500, hydrogen: caps.hydrogen }, true).text).toBe('Make hydrogen: idle. The tanks are full');
      // (and when nothing goes in at all)
      const m: MoonModuleInfo = { id: 'fuelcell', x: 0, y: 0, on: true, night: true, state: 'running', workers: 1, mode: 'auto' };
      const life = {
        crew: 3,
        sunUp: true,
        stocks: { water: 1000, oxygen: caps.oxygen + 10, hydrogen: caps.hydrogen, food: 0, he3: 0 },
        caps,
        modules: [m],
        power: { load: 5, solar: 20, fuelCell: 0, split: 0, waste: 15 },
      };
      expect(fuelCellNow(m, life)).toEqual({ text: 'Auto: idle. The tanks are full and nothing is short', on: false });
    });

    it('says "the plants" for the base’s figures when more than one is at it', () => {
      expect(now(base(plant(), plant()), {}, false).text).toBe('Auto: the plants are giving 5 kW from the fuel cells, the sun is down');
      // (one makes power only: the other stores alone)
      expect(now(base(plant(), plant('power')), {}, true).text).toBe('Auto: storing 15 kW of spare sunlight as hydrogen');
      expect(now(base(plant(), plant()), {}, true).text).toBe('Auto: the plants are storing 15 kW of spare sunlight as hydrogen');
    });
  });
});

describe('a storage tank’s dialog', () => {
  const life = (stocks: Partial<LifeStocks>, ms: LifeModule[]) => ({
    stocks: { water: 0, oxygen: 0, hydrogen: 0, food: 0, he3: 0, ...stocks },
    caps: lifeCaps(ms),
  });
  // a habitat (500 kg of water, 100 kg of oxygen) and a tank of water
  const ms = [newLifeModule('habitat'), newLifeModule('tank')];

  it('says what it holds, and how full the base’s stock is', () => {
    expect(tankStatus('water', life({ water: 1200 }, ms))).toEqual({ icon: '💧', text: 'Holds water: the base has 1,200 of 1,500 kg', level: 'ok' });
    expect(stockFill('oxygen', life({ oxygen: 25.5 }, ms))).toBe('26 of 100 kg');
    expect(stockFill('hydrogen', life({}, ms))).toBe('0 of 0 kg');
    expect(TANK_NAMES.oxygen).toEqual({ icon: '🫧', name: 'Oxygen' });
  });

  it('says what switching would vent, before it’s switched', () => {
    expect(tankSwitchLine('water', life({ water: 1200 }, ms))).toEqual({
      text: 'Switching vents 700 kg of water: the base’s other stores can’t hold it',
      vents: 700,
    });
    expect(tankSwitchLine('water', life({ water: 400 }, ms))).toEqual({
      text: 'Switching vents nothing: the base’s other stores have room for its 400 kg of water',
      vents: 0,
    });
    expect(tankSwitchLine('water', life({}, ms)).text).toBe('The base has no water: switching vents nothing');
  });
});

describe('a supply canister’s dialog', () => {
  const can = (contents: 'water' | 'oxygen') => ({ ...newLifeModule('canister'), contents });
  // a habitat (100 kg of oxygen) and three canisters of oxygen (750 kg)
  const ms = [newLifeModule('habitat'), can('oxygen'), can('oxygen'), can('oxygen')];
  const life = (oxygen: number) => ({
    stocks: { water: 0, oxygen, hydrogen: 0, food: 0, he3: 0 },
    caps: lifeCaps(ms),
    modules: ms.map((m, i) => Object.assign({ x: i, y: 0, state: 'running' as const }, m)),
  });

  it('says what’s in the canisters, how they run down, and what taking one up vents', () => {
    expect(storeCaps(life(724)).oxygen).toBeCloseTo(100, 9);
    expect(canisterStatus('oxygen', life(724))).toEqual({ icon: '🫧', text: 'Holds oxygen: 624 kg in the 3 canisters of oxygen, of 750 kg', level: 'ok' });
    expect(canisterLine('oxygen', life(724))).toMatch(/one by one as they empty, the last when the oxygen is down to 100 kg/);
    expect(canisterVentLine('oxygen', life(724))).toEqual({
      text: 'Taking it up with the bulldozer vents 124 kg of oxygen: the base’s stores can’t hold it',
      vents: 124,
    });
  });

  it('leaves the fuel cell plant’s tanks full while the stores are', () => {
    // (the oxygen over the stores' caps is the canisters': splitting can't add to it, so the tanks are full)
    const l = { ...life(724), crew: 2, sunUp: true, power: { load: 5, solar: 20, fuelCell: 0, split: 0, waste: 15 } };
    l.stocks.hydrogen = 0;
    const fc: MoonModuleInfo = { id: 'fuelcell', x: 9, y: 0, on: true, night: true, state: 'running', workers: 1, mode: 'auto' };
    expect(fuelCellNow(fc, { ...l, stocks: { ...l.stocks, water: 400 }, caps: { ...l.caps, hydrogen: 0 } }).text).toMatch(/tanks are full/);
  });
});
