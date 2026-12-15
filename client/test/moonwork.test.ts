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
  NO_STOCKS,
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
  moduleNow,
  moduleRows,
  moduleStatus,
  moduleTrouble,
  rateMark,
  roverStatus,
  stockFill,
  surveyLine,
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
    // a mine short of its shift of three
    const mine = (o: Partial<MoonModuleInfo>) => moduleStatus(mod({ id: 'he3mine', state: 'unstaffed', ...o }), { sunUp: true });
    expect(mine({ workers: 2 })).toEqual({ icon: '⚠', text: 'Needs 3 workers to run: 2 assigned', level: 'warn' });
    expect(mine({ workers: 0 }).text).toBe('No workers: it needs 3 to run');
    expect(mine({ workers: 3, inLander: 3 }).text).toBe('Needs 3 workers to run: of its 3, some live in the lander and can’t work');
  });

  it('says what its workers make, in all and each', () => {
    expect(workLine('icemine', 3, [])).toEqual({ text: `3 workers → ${3 * ICE_KG_DAY} kg of water a day`, sub: `${ICE_KG_DAY} kg a day each` });
    expect(workLine('icemine', 0, []).sub, 'none: what one would make').toBe(`1 worker → ${ICE_KG_DAY} kg of water a day`);
    expect(workLine('he3mine', 0, []).sub, 'none: what the shift it needs would make').toBe('3 workers → 1.5 kg of helium 3 a day');
    expect(workLine('he3mine', 2, []), 'too few to run').toEqual({
      text: 'Needs 3 workers to run: with 2 it makes nothing',
      sub: '3 workers → 1.5 kg of helium 3 a day',
    });
    expect(workLine('he3mine', 9, []).text).toBe('9 workers → 4.5 kg of helium 3 a day');
    expect(workLine('lab', 0, []).sub, 'one runs a lab').toMatch(/^1 worker → /);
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
      expect(now(base(plant()), {}, true)).toEqual({
        text: 'Auto: splitting 2.7 kg of water an hour into hydrogen and oxygen (15 kW of spare sunlight)',
        on: true,
      });
      expect(now(base(plant()), {}, false)).toEqual({
        text: 'Auto: giving 5 kW from the fuel cells, the sun is down: burning 0.28 kg of hydrogen an hour and giving back 2.4 kg of water',
        on: true,
      });
      // (one array, and an ice mine with its shift of three at work: 20 kW for 10)
      const short = [place('habitat'), place('solar'), plant(), place('icemine', { workers: 3 })];
      expect(now(short, {}, true, 4).text).toBe(
        'Auto: giving 10 kW from the fuel cells, the solar arrays fall short: burning 0.56 kg of hydrogen an hour and giving back 4.8 kg of water',
      );
    });

    it('says why it is idle', () => {
      expect(now(base(plant()), { water: 3 * 0.5 * 2 }, true), 'water at the reserve').toEqual({ text: 'Auto: idle. No water to split', on: false });
      expect(now(base(plant()), { hydrogen: 0 }, false).text).toBe('Auto: idle. The tanks are empty');
      expect(now(base(plant('power')), { hydrogen: 0 }, false).text).toBe('Make power: idle. The tanks are empty');
      expect(now(base(plant('power')), { oxygen: 0 }, false).text).toBe('Make power: idle. No oxygen left to burn');
      expect(now(base(plant('hydrogen')), {}, false).text).toBe('Make hydrogen: idle. No spare sunlight at night');
      expect(now(base(plant('power')), {}, true).text).toBe('Make power: idle. Nothing is short, so the spare sunlight goes to waste');
      // (an Auto plant makes up what the one array falls short; this one only splits)
      const short = [place('habitat'), place('solar'), plant('hydrogen'), plant(), place('icemine', { workers: 3 })];
      expect(now(short, {}, true, 5).text).toBe('Make hydrogen: idle. No spare sunlight: the solar arrays fall short');
      expect(now(base(plant('auto', 0)), {}, true).text).toBe('Auto: idle. It has no workers');
      expect(now(base(plant()), {}, true, 0).text).toBe('Auto: idle. Nobody is at the base');
    });

    it('tells full tanks apart', () => {
      const caps = lifeCaps(base(plant()));
      expect(now(base(plant()), { hydrogen: caps.hydrogen }, true).text).toBe(
        'Auto: splitting 2.7 kg of water an hour (15 kW of spare sunlight) for oxygen; the hydrogen tanks are full',
      );
      // (full oxygen tanks still take what the crew breathes)
      const full = now(base(plant()), { hydrogen: caps.hydrogen, oxygen: caps.oxygen }, true);
      expect(full.text).toMatch(
        /^Auto: the tanks are full; [\d.]+ kW of spare sunlight splits [\d.]+ kg of water an hour to top up the oxygen the crew breathes$/,
      );
      // (oxygen over the tanks' size, say from cargo: the hydrogen isn't full, so it keeps splitting and vents the oxygen)
      expect(now(base(plant()), { oxygen: caps.oxygen + 500 }, true)).toEqual({
        text: 'Auto: splitting 2.7 kg of water an hour into hydrogen and oxygen (15 kW of spare sunlight); the oxygen tanks are full, the rest is vented',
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
      expect(now(base(plant(), plant()), {}, false).text).toMatch(/^Auto: the plants are giving 5 kW from the fuel cells, the sun is down: burning /);
      // (one makes power only: the other stores alone)
      expect(now(base(plant(), plant('power')), {}, true).text).toMatch(/^Auto: splitting 2.7 kg of water an hour/);
      expect(now(base(plant(), plant()), {}, true).text).toMatch(/^Auto: the plants are splitting 2.7 kg of water an hour/);
    });
  });
});

describe('what a running module is doing now', () => {
  // (a base's life as the server sends it: lifeFlows for its power and states, the rates given)
  const place = (id: ModuleId, workers = 0): LifeModule => ({ ...newLifeModule(id), workers });
  const life = (modules: LifeModule[], o: { crew?: number; sunUp?: boolean; stocks?: Partial<LifeStocks>; rates?: Partial<LifeStocks> } = {}) => {
    const crew = o.crew ?? 6,
      sunUp = o.sunUp ?? true;
    const stocks: LifeStocks = { water: 1000, oxygen: 200, hydrogen: 50, food: 500, he3: 12, ...o.stocks };
    const f = lifeFlows({ lat: 0, lon: 0, crew, modules }, stocks, sunUp);
    const infos = modules.map((q, i): MoonModuleInfo => ({
      id: q.id,
      x: i,
      y: 0,
      on: q.on,
      night: q.night,
      workers: f.workers[i],
      state: f.running.includes(i) ? 'running' : f.shed.includes(i) ? 'shed' : f.unstaffed.includes(i) ? 'unstaffed' : 'off',
      ...(q.id === 'habitat' ? { crew: Math.min(crew, 10) } : {}),
    }));
    return {
      infos,
      life: {
        crew,
        sunUp,
        stocks,
        caps: lifeCaps(modules),
        modules: infos,
        rates: { ...NO_STOCKS, ...o.rates },
        power: { load: f.loadKw, solar: f.solarKw, fuelCell: f.fuelCellKw, split: f.splitKw, waste: f.wasteKw },
      },
    };
  };
  const at = (id: ModuleId, l: ReturnType<typeof life>, rover?: string) =>
    moduleNow(
      l.infos.find((q) => q.id === id)!,
      l.life,
      rover,
    );
  const arrays = (k: number) => Array.from({ length: k }, () => place('solar'));
  const ice = (workers: number) => [place('habitat'), place('fuelcell', 1), place('icemine', workers), ...arrays(4), place('tank')];

  it('an ice mine: what it digs, and why the water still falls', () => {
    expect(at('icemine', life(ice(3)))).toEqual({ icon: '⛏', text: 'Digging 300 kg of ice (water) a day (12.5 kg an hour)', level: 'ok' });
    // (the plant splits more than the mine digs: the water falls, and it says who takes it)
    const falls = at('icemine', life(ice(3), { rates: { water: -1.5 } }))!;
    expect(falls.level).toBe('warn');
    expect(falls.text).toMatch(
      /^Digging 300 kg of ice \(water\) a day \(12\.5 kg an hour\), but the base’s water falls 1\.5 kg an hour: the fuel cell plant splits [\d.]+ kg an hour$/,
    );
    // (no plant splitting: the crew drinks it)
    const noPlant = life([place('habitat'), place('icemine', 3), ...arrays(2)], { rates: { water: -0.2 }, stocks: { water: 100 } });
    expect(at('icemine', noPlant)!.text).toMatch(/: the crew drinks 0\.13 kg an hour$/);
    // (full stores: the rest is lost)
    const full = life(ice(3));
    expect(moduleNow(full.infos[2], { ...full.life, stocks: { ...full.life.stocks, water: full.life.caps.water } })!.text).toMatch(
      /but the base’s water stores are full: the rest is lost$/,
    );
    // problems are moduleStatus's: with nobody there it isn't running, and moduleNow has nothing to say
    const none = life(ice(0));
    expect(none.infos[2].state).toBe('unstaffed');
    expect(at('icemine', none)).toBeNull();
    expect(at('icemine', life(ice(3), { sunUp: false })), 'off at night').toBeNull();
  });

  it('a helium 3 mine: what it digs a day, and its store', () => {
    const l = life([place('habitat'), place('he3mine', 3), ...arrays(3)], { crew: 3 });
    expect(at('he3mine', l)).toEqual({
      icon: '⚛',
      text: 'Digging 1.5 kg of helium 3 a day. Stored: 12 kg of 150 kg; the next lander home takes it',
      level: 'ok',
    });
    const full = { ...l.life, stocks: { ...l.life.stocks, he3: 150 } };
    expect(moduleNow(l.infos[1], full)).toMatchObject({
      level: 'warn',
      text: 'Digging 1.5 kg of helium 3 a day, but its tanks are full (150 kg): it digs nothing more till a lander takes it home',
    });
  });

  it('hydroponics, a lab, a habitat, the control centre, a garage', () => {
    const l = life([place('habitat'), place('hydroponics', 3), place('lab', 2), place('control', 1), place('garage', 1), ...arrays(4)], { crew: 7 });
    expect(at('hydroponics', l)).toEqual({ icon: '🌱', text: 'Growing food for 12 crew members (0.9 kg an hour)', level: 'ok' });
    expect(at('hydroponics', life([place('habitat'), place('hydroponics', 1), ...arrays(2)], { rates: { food: -0.15 } }))!.text).toBe(
      'Growing food for 4 crew members (0.3 kg an hour), but the base’s food falls 0.15 kg an hour: its 6 crew members eat 0.45 kg an hour',
    );
    expect(at('lab', l)).toEqual({ icon: '🔬', text: '1,440 science an hour for the world’s research', level: 'ok' });
    expect(at('habitat', l)).toEqual({ icon: '🏠', text: 'Home to 7 crew members, room for 10', level: 'ok' });
    expect(at('control', l)!.text).toMatch(/^Keeping the link to Earth open/);
    expect(at('garage', l, 'Rover looking for ice · 40 tiles')).toEqual({ icon: '🚙', text: 'Rover looking for ice · 40 tiles', level: 'ok' });
    expect(at('garage', l), 'no rover to tell of').toBeNull();
  });

  it('a solar array: what the arrays make, and what goes unused', () => {
    // a habitat (5 kW) and three arrays, no plant: 25 kW unused
    const l = life([place('habitat'), ...arrays(3)]);
    expect(at('solar', l)).toEqual({ icon: '☀', text: 'Making 10 kW. The base’s 3 arrays make 30 kW: 25 kW of it goes unused', level: 'ok' });
    // with a plant storing the spare: all used
    expect(at('solar', life([place('habitat'), place('fuelcell', 1), place('solar')]))!.text).toBe(
      'Making 10 kW: all of it is used, 5 kW stored by the fuel cells',
    );
    expect(at('solar', life([place('habitat'), ...arrays(3)], { sunUp: false })), 'night: moonui says dark').toBeNull();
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

describe('the rover', () => {
  const garage = mod({ id: 'garage', x: 5, y: 6, workers: 1 });
  const rover = { x: 5, y: 6, seed: 1, driven: 3_600_000, at: 0, out: true };
  it('says what it does, and what it found after the ice', () => {
    expect(roverStatus({ rover }, { modules: [garage], sunUp: true }, 0).text).toMatch(/out looking for ice: 1,200 tiles in 1 h/);
    const ice = { x: 1, y: 2, at: 0, driven: 600_000 };
    expect(roverStatus({ rover, ice }, { modules: [garage], sunUp: true }, 0)).toMatchObject({ text: 'The rover is out surveying the plot', level: 'ok' });
    const parked = roverStatus({ rover: { ...rover, out: false }, ice }, { modules: [{ ...garage, state: 'unstaffed', workers: 0 }], sunUp: true }, 0);
    expect(parked).toMatchObject({ text: 'The rover is parked: the garage needs a driver', level: 'ok' });
    expect(surveyLine(undefined)).toBe('');
    expect(surveyLine({ samples: 0, science: 0, deposits: [], log: [] })).toBe('');
    expect(surveyLine({ samples: 12, science: 5400, deposits: [{ kind: 'ice', x: 1, y: 1, at: 0 }], log: [] })).toBe(
      '12 samples (+5,400 science) · 1 rich patch',
    );
  });
  it('a mine on a rich patch makes half as much again', () => {
    expect(workLine('icemine', 2, [], true).text).toBe('2 workers → 300 kg of water a day');
    expect(workLine('icemine', 2, []).text).toBe('2 workers → 200 kg of water a day');
  });
});

describe('the Base panel’s module rows', () => {
  const at = (id: ModuleId, x: number, o: Partial<MoonModuleInfo> = {}): MoonModuleInfo => mod({ id, x, ...o });
  it('lists the solar arrays in one row, where the first stands, and every other module in a row of its own', () => {
    const mods = [
      at('habitat', 0),
      at('solar', 1),
      at('pad', 2, { lander: 'parked' }),
      at('solar', 3),
      at('tank', 4, { holds: 'water' }),
      at('tank', 5, { holds: 'water' }),
      at('pad', 6),
      at('solar', 7),
      at('lab', 8),
      at('lab', 9),
    ];
    const rows = moduleRows(mods);
    expect(rows.map((r) => `${r.open.id}${r.members.length > 1 ? ` × ${r.members.length}` : ''}`)).toEqual([
      'habitat',
      'solar × 3',
      'pad',
      'tank',
      'tank',
      'pad',
      'lab',
      'lab',
    ]);
    const solar = rows[1];
    expect(solar.members.map((m) => m.x)).toEqual([1, 3, 7]);
    expect(solar).toMatchObject({ open: { x: 1 }, trouble: '', working: 3 });
    expect(moduleRows([at('solar', 1)])).toEqual([{ open: at('solar', 1), members: [at('solar', 1)], trouble: '', working: 1 }]);
    expect(moduleRows([])).toEqual([]);
  });

  it('says what trouble its arrays are in, counts only those working, and opens the first in trouble', () => {
    const rows = moduleRows([
      at('solar', 1),
      at('solar', 2, { state: 'dark' }),
      at('solar', 3, { state: 'off', on: false }),
      at('solar', 4, { state: 'dark' }),
      at('solar', 5, { state: 'shed' }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ open: { x: 2 }, trouble: '2 unpowered, 1 shut down, 1 switched off', working: 1 });
  });

  it('counts no trouble in a base on standby, or a module off for the night as set', () => {
    expect(moduleTrouble({ state: 'off', on: true }), 'standby, or the night').toBeNull();
    expect(moduleTrouble({ state: 'off', on: false })).toBe('off');
    expect(moduleTrouble({ state: 'unstaffed', on: true }), 'its workers say that').toBeNull();
    expect(moduleTrouble({ state: 'running', on: true })).toBeNull();
    expect(moduleRows([at('solar', 1, { state: 'off' }), at('solar', 2, { state: 'off' })])[0]).toMatchObject({ open: { x: 1 }, trouble: '', working: 2 });
  });
});
