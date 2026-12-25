// A Moon module's dialog in words (moonwork.ts, for moonui.ts ModulePanel): its state, what its workers make, the
// crew free to add, and a fuel cell plant's two ways.
import { describe, expect, it } from 'vitest';
import {
  copy,
  FC_IN_KW,
  FC_KWH_PER_KG_H2,
  FC_OUT_KW,
  HYDRO_WATER_KG_DAY,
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
  type MarsPlan,
  MARS_BASE,
} from '@globalcity/shared';

import { domeStage } from '../src/marsdome.ts';
const M = copy.moonModules.moduleNow;
const { crewMembers } = copy.moonModules.workOutput;
import {
  outlineNow,
  arraysMake,
  baysLine,
  bayWater,
  canisterLine,
  canisterStatus,
  canisterVentLine,
  storeCaps,
  cantAddWorker,
  fuelCellNow,
  fuelCellRates,
  landerLine,
  landerSays,
  moduleNow,
  moduleRows,
  type ModuleRow,
  padsLine,
  rowOpens,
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
    // all it takes but none at work (a habitat lost its power, before the server frees their work): no workers
    expect(mine({ workers: 3 })).toEqual({ icon: '⚠', text: copy.moonModules.moduleStatus.noWorkers(3), level: 'warn' });
    expect(moduleStatus(mod({ state: 'unstaffed', workers: 1 }), { sunUp: true }).text).toBe(copy.moonModules.moduleStatus.noWorkersAssign);
  });

  it('says what its workers make, in all and each', () => {
    expect(workLine('icemine', 3, [])).toEqual({ text: `3 workers → ${3 * ICE_KG_DAY} kg of water a day`, sub: `${ICE_KG_DAY} kg a day each` });
    expect(workLine('icemine', 0, []).sub, 'none: what one would make').toBe(`1 worker → ${ICE_KG_DAY} kg of water a day`);
    expect(workLine('he3mine', 0, []).sub, 'none: what the shift it needs would make').toBe('3 workers → 1.5 kg of helium 3 a day');
    expect(workLine('he3mine', 2, []), 'too few to run').toEqual({
      text: copy.moonModules.workLine.needsWorkersRun(3, 2),
      sub: '3 workers → 1.5 kg of helium 3 a day',
    });
    expect(workLine('he3mine', 9, []).text).toBe('9 workers → 4.5 kg of helium 3 a day');
    expect(workLine('lab', 0, []).sub, 'one runs a lab').toMatch(/^1 worker → /);
    expect(workLine('lab', 1, [mod({ workers: 1 })]).text).toBe('1 worker → 720 science an hour');
  });

  it('says why no one more can be given work: never more jobs than workers', () => {
    // 6 crew, room for 10: 5 jobs given
    const life = { crew: 6, free: 1, room: 10, modules: [mod({ workers: 2 }), mod({ id: 'icemine', workers: 3 })] };
    expect(cantAddWorker(mod({}), life)).toBeNull();
    expect(cantAddWorker(mod({}), life, 2), 'a seat two on').toBe(copy.moonModules.cantAddWorker.everyoneHasJob);
    const full = { ...life, free: 0, modules: [mod({ workers: 3 }), mod({ id: 'icemine', workers: 3 })] };
    expect(cantAddWorker(mod({}), full)).toBe(copy.moonModules.cantAddWorker.everyoneHasJob);
    // crew on their way get no work till they land: the server says none are free
    expect(cantAddWorker(mod({}), { ...full, room: 10 })).toBe(copy.moonModules.cantAddWorker.everyoneHasJob);
    // only the crew the habitats with power house work: none in a lander
    expect(cantAddWorker(mod({}), { ...full, crew: 12, room: 6 })).toBe(copy.lunarlife.cantHire.habitatsWithPowerHouse(6));
    expect(cantAddWorker(mod({}), { crew: 4, free: 0, room: 0, modules: [] })).toBe(copy.lunarlife.cantHire.noOneCanWork);
    expect(cantAddWorker(mod({}), { crew: 0, free: 0, room: 0, modules: [] })).toBe(copy.lunarlife.cantHire.theresNoCrewAtBase);
    // a fuel cell plant by night whose worker would give a habitat power: they can
    expect(cantAddWorker(mod({ id: 'fuelcell', hire: true }), { crew: 4, free: 0, room: 0, modules: [] })).toBeNull();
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
    expect(landerLine({ ...shed, sunUp: false })!.fix).toMatch(/short of power for the night: .* hydrogen and oxygen/);
    // one switched off: nothing to tell its mayor, and never "full"
    const off = landerLine({ inLander: 2, landers: 1, modules: [hab('running'), hab('off')], sunUp: true })!;
    expect(off.fix).toBe('');
    expect(landerSays(off)).toBe('2 crew living in the lander: they can’t work');
    expect(landerSays(off, `⚠ ${off.text}`)).toBe('');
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
    expect(rateMark('hydrogen', -0.5), 'in kg, like the others').toEqual({ up: false, text: copy.moonModules.rateMark.hour(-0.5, '0.5 kg') });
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
        state:
          crew <= 0
            ? 'off'
            : f.running.includes(i)
              ? 'running'
              : f.shed.includes(i)
                ? 'shed'
                : f.unstaffed.includes(i)
                  ? 'unstaffed'
                  : f.dry.includes(i)
                    ? 'dry'
                    : 'off',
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
        text: 'Auto: splitting water with 15 kW of spare sun',
        sub: '2.7 kg water/h in · hydrogen and oxygen out',
        on: true,
      });
      expect(now(base(plant()), {}, false)).toEqual({
        text: 'Auto: making 5 kW, night',
        sub: '0.28 kg hydrogen/h in · 2.4 kg water/h back',
        on: true,
      });
      // (one array, and an ice mine with its shift of three at work: 20 kW for 10)
      const short = [place('habitat'), place('solar'), plant(), place('icemine', { workers: 3 })];
      expect(now(short, {}, true, 4)).toMatchObject({ text: 'Auto: making 10 kW, not enough sun', sub: '0.56 kg hydrogen/h in · 4.8 kg water/h back' });
    });

    it('says why it is idle', () => {
      expect(now(base(plant()), { water: 3 * 0.5 * 2 }, true), 'water at the reserve').toEqual({ text: 'Auto: idle. No water to split', on: false });
      // (by night with empty tanks the habitats have no power: the crew lives in the lander, and the plant's work is freed)
      expect(now(base(plant('auto', 0)), { hydrogen: 0 }, false).text).toBe('Auto: idle. The tanks are empty');
      expect(now(base(plant('power', 0)), { hydrogen: 0 }, false).text).toBe('Make power: idle. The tanks are empty');
      expect(now(base(plant('power', 0)), { oxygen: 0 }, false).text).toBe('Make power: idle. No oxygen left to burn');
      expect(now(base(plant('hydrogen', 0)), {}, false).text).toBe('Make hydrogen: idle. No spare sunlight at night');
      expect(now(base(plant('power')), {}, true).text).toBe(
        copy.moonModules.fuelCellNow.idle(copy.moonModules.fcModeNames.power, copy.moonModules.fuelCellNow.nothingShortSunWasted),
      );
      // (an Auto plant makes up what the one array falls short; this one only splits)
      const short = [place('habitat'), place('solar'), plant('hydrogen'), plant(), place('icemine', { workers: 3 })];
      expect(now(short, {}, true, 5).text).toBe('Make hydrogen: idle. No spare sunlight: the solar arrays fall short');
      expect(now(base(plant('auto', 0)), {}, true).text).toBe('Auto: idle. It has no workers');
      expect(now(base(plant('auto', 0)), {}, false).text, 'by night, tanks not empty').toBe('Auto: idle. It has no workers');
      expect(now(base(plant()), {}, true, 0).text).toBe('Auto: idle. Nobody is at the base');
    });

    it('tells full tanks apart', () => {
      const caps = lifeCaps(base(plant()));
      expect(now(base(plant()), { hydrogen: caps.hydrogen }, true)).toMatchObject({
        text: 'Auto: splitting water for oxygen with 15 kW of spare sun',
        sub: '2.7 kg water/h in · oxygen out · hydrogen tanks full',
      });
      // (full oxygen tanks still take what the crew breathes)
      const full = now(base(plant()), { hydrogen: caps.hydrogen, oxygen: caps.oxygen }, true);
      expect(full.text).toMatch(/^Auto: tanks full, topping up oxygen with [\d.]+ kW of spare sun$/);
      expect(full.sub).toMatch(/^[\d.]+ kg water\/h in · oxygen out$/);
      // (oxygen over the tanks' size, say from cargo: the hydrogen isn't full, so it keeps splitting and vents the oxygen)
      expect(now(base(plant()), { oxygen: caps.oxygen + 500 }, true)).toEqual({
        text: 'Auto: splitting water with 15 kW of spare sun',
        sub: '2.7 kg water/h in · hydrogen and oxygen out · oxygen tanks full, the extra is vented',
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
      expect(fuelCellNow(m, life)).toEqual({
        text: copy.moonModules.fuelCellNow.idle(copy.moonModules.fcModeNames.auto, copy.moonModules.fuelCellNow.tanksFullAndNothingShort),
        on: false,
      });
      // (its worker given but not at work, a habitat short of power, till the server frees the work: no workers)
      expect(fuelCellNow({ ...m, state: 'unstaffed' }, life).text).toBe(
        copy.moonModules.fuelCellNow.idle(copy.moonModules.fcModeNames.auto, copy.moonModules.fuelCellNow.itHasNoWorkers),
      );
    });

    it('says how many plants the base’s figures are for when more than one is at it', () => {
      expect(now(base(plant(), plant()), {}, false).text).toBe('Auto: making 5 kW (2 plants), night');
      // (one makes power only: the other stores alone)
      expect(now(base(plant(), plant('power')), {}, true).text).toBe('Auto: splitting water with 15 kW of spare sun');
      expect(now(base(plant(), plant()), {}, true).text).toBe('Auto: splitting water with 15 kW of spare sun (2 plants)');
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
      state: f.running.includes(i) ? 'running' : f.shed.includes(i) ? 'shed' : f.unstaffed.includes(i) ? 'unstaffed' : f.dry.includes(i) ? 'dry' : 'off',
      ...(q.id === 'habitat' ? { crew: Math.min(crew, 10) } : {}),
      ...(q.id === 'hydroponics' && f.running.includes(i)
        ? { water: f.workers[i] * HYDRO_WATER_KG_DAY * f.bays.share, ...(f.bays.short ? { short: true } : {}) }
        : {}),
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
    expect(at('icemine', life(ice(3)))).toEqual({ icon: '⛏', text: 'Digging 150 kg of ice (water) a day (6.3 kg an hour)', level: 'ok' });
    // (the plant splits more than the mine digs: the water falls, and it says who takes it)
    const falls = at('icemine', life(ice(3), { rates: { water: -1.5 } }))!;
    expect(falls.level).toBe('warn');
    const split = /([\d.]+ kg)\D*$/.exec(falls.text)![1];
    expect(falls.text).toBe(M.butBasesWaterFallsHour(M.diggingKgIce(150, '6.3 kg'), '1.5 kg', M.fuelCellPlantsSplitFuel(1, split)));
    // (no plant splitting: the crew drinks it)
    const noPlant = life([place('habitat'), place('icemine', 3), ...arrays(2)], { rates: { water: -0.2 }, stocks: { water: 100 } });
    expect(at('icemine', noPlant)!.text).toMatch(/: the crew drinks 0\.13 kg an hour$/);
    // (full stores: the rest is lost)
    const full = life(ice(3));
    expect(moduleNow(full.infos[2], { ...full.life, stocks: { ...full.life.stocks, water: full.life.caps.water } })!.text).toBe(
      M.butBasesWaterStoresFull(M.diggingKgIce(150, '6.3 kg')),
    );
    // problems are moduleStatus's: with nobody there it isn't running, and moduleNow has nothing to say
    const none = life(ice(0));
    expect(none.infos[2].state).toBe('unstaffed');
    expect(at('icemine', none)).toBeNull();
    expect(at('icemine', life(ice(3), { sunUp: false })), 'off at night').toBeNull();
  });

  it('Mars’ ice tent: all it makes, with no one in it', () => {
    const l = life(ice(3)),
      tent = (water: number) => moduleNow({ ...l.infos[2], workers: 0 }, { ...l.life, stocks: { ...l.life.stocks, water } }, undefined, MARS_BASE)!;
    const text = copy.moonModules.workOutput.kgWaterDay(Math.round(MARS_BASE.iceKgDay));
    expect(tent(0)).toMatchObject({ text, level: 'ok' });
    expect(tent(l.life.caps.water)).toMatchObject({ text: M.butBasesWaterStoresFull(text), level: 'warn' });
  });

  it('hydroponics: the water it uses, and when there isn’t enough', () => {
    const bays = (water: number, ...w: number[]) => life([place('habitat'), ...w.map((k) => place('hydroponics', k)), ...arrays(5)], { stocks: { water } });
    const ok = bays(1000, 3);
    expect(bayWater(ok.infos[1])).toBe('Uses 15 kg of water a day');
    expect(baysLine({ ...ok.life, toDry: null }, () => 'x')).toBeNull();
    expect(baysLine({ ...ok.life, toDry: 5 }, (t) => `${t} d`)).toBe('Hydroponics: not enough water in 5 d');
    // (the crew's 6 kg: the bay stops)
    const dry = bays(6, 3);
    expect(dry.infos[1].state).toBe('dry');
    expect(at('hydroponics', dry)).toBeNull();
    expect(moduleStatus(dry.infos[1], dry.life)).toEqual({ icon: '⚠', text: 'Not enough water', level: 'bad' });
    expect(bayWater(dry.infos[1])).toBe('Uses 15 kg of water a day when running');
    expect(baysLine({ ...dry.life, toDry: null }, () => 'x')).toBe('Hydroponics: not enough water');
    expect(at('hydroponics', bays(6.1, 3)), 'the last of it').toEqual({ icon: '⚠', text: 'Not enough water', level: 'warn' });
    // an ice mine's water going to the bays
    const mined = life([place('habitat'), place('icemine', 1), place('hydroponics', 3), place('hydroponics', 3), ...arrays(5)], {
      crew: 7,
      rates: { water: -1 },
      stocks: { water: 200 },
    });
    expect(at('icemine', mined)!.text).toMatch(/falls 1 kg an hour: the hydroponics bays use 1\.3 kg an hour$/);
    // a plant with only the bays' and the crew's water left
    const kept = life([place('habitat'), place('fuelcell', 1), place('hydroponics', 3), ...arrays(5)], { stocks: { water: 35 } });
    expect(fuelCellNow(kept.infos[1], kept.life).text).toBe('Auto: idle. No water to split');
  });

  it('a mine on a rich patch: half as much again', () => {
    const rich = (id: ModuleId) => {
      const l = life([place('habitat'), place(id, 3), ...arrays(5)], { crew: 3 });
      return moduleNow({ ...l.infos[1], rich: true }, { ...l.life, stocks: { ...l.life.stocks, water: 10 } })!.text;
    };
    expect(rich('icemine')).toBe('Digging 225 kg of ice (water) a day (9.4 kg an hour)');
    expect(rich('he3mine')).toMatch(/^Digging 2\.3 kg of helium 3 a day/);
  });

  it('a helium 3 mine: what it digs a day, and its store', () => {
    const l = life([place('habitat'), place('he3mine', 3), ...arrays(3)], { crew: 3 });
    expect(at('he3mine', l)).toEqual({
      icon: '⚛',
      text: M.storedNextLanderHomeTakes(M.diggingHelium3Day('1.5 kg'), '12 kg', '25 kg'),
      level: 'ok',
    });
    const full = { ...l.life, stocks: { ...l.life.stocks, he3: 25 } };
    expect(moduleNow(l.infos[1], full)).toMatchObject({
      level: 'warn',
      text: M.butItsTanksFull(M.diggingHelium3Day('1.5 kg'), '25 kg'),
    });
  });

  it('hydroponics, a lab, a habitat, the control centre (idle), a garage', () => {
    const l = life([place('habitat'), place('hydroponics', 3), place('lab', 2), place('control'), place('garage', 1), ...arrays(4)], { crew: 6 });
    expect(at('hydroponics', l)).toEqual({ icon: '🌱', text: 'Growing food for 12 crew members (0.9 kg an hour)', level: 'ok' });
    expect(at('hydroponics', life([place('habitat'), place('hydroponics', 1), ...arrays(2)], { rates: { food: -0.15 } }))!.text).toBe(
      M.butBasesFoodFallsHour(M.growingFoodFor(crewMembers(4), '0.3 kg'), '0.15 kg', crewMembers(6), '0.45 kg'),
    );
    expect(at('lab', l)).toEqual({ icon: '🔬', text: '1,440 science an hour for the world’s research', level: 'ok' });
    expect(at('habitat', l)).toEqual({ icon: '🏠', text: 'Home to 6 crew members, room for 10', level: 'ok' });
    expect(at('control', l), 'disabled till it does something').toEqual({
      icon: '📡',
      text: M.idleItDoesNothingFor,
      level: 'idle',
    });
    expect(at('garage', l, 'Rover looking for ice · 40 tiles')).toEqual({ icon: '🚙', text: 'Rover looking for ice · 40 tiles', level: 'ok' });
    expect(at('garage', l), 'no rover to tell of').toBeNull();
  });

  it('a solar array: what the arrays make, and what goes unused', () => {
    // a habitat (5 kW) and three arrays, no plant: 25 kW unused
    const l = life([place('habitat'), ...arrays(3)]);
    expect(at('solar', l)).toEqual({ icon: '☀', text: 'Making 10 kW. The base’s 3 arrays make 30 kW: 25 kW of it goes unused', level: 'ok' });
    // with a plant storing the spare: all used
    expect(at('solar', life([place('habitat'), place('fuelcell', 1), place('solar')]))!.text).toBe(M.making('10 kW', 1, '10 kW', M.allItUsed(5, '5 kW')));
    expect(at('solar', life([place('habitat'), ...arrays(3)], { sunUp: false })), 'night: moonui says dark').toBeNull();
  });

  it('solar arrays with dust: what they still make, and what’s lost', () => {
    const dusty = (dust?: number) => mod({ id: 'solar', dust });
    expect(arraysMake([dusty(), dusty()])).toEqual({ kw: 20, clean: 20, lost: 0 });
    expect(arraysMake([dusty(0.21)])).toEqual({ kw: 7.9, clean: 10, lost: 21 });
    expect(arraysMake([dusty(0.4), dusty()])).toEqual({ kw: 16, clean: 20, lost: 20 });
    expect(arraysMake([])).toEqual({ kw: 0, clean: 0, lost: 0 });
    const l = life([place('habitat'), { ...place('solar'), dust: 0.21 }]);
    const infos = l.infos.map((q) => (q.id === 'solar' ? { ...q, dust: 0.21 } : q));
    expect(moduleNow(infos[1], { ...l.life, modules: infos })!.text).toContain('Making 7.9 kW');
  });
});

describe('a storage tank’s dialog', () => {
  const life = (stocks: Partial<LifeStocks>, ms: LifeModule[]) => ({
    stocks: { water: 0, oxygen: 0, hydrogen: 0, food: 0, he3: 0, ...stocks },
    caps: lifeCaps(ms),
  });
  // a habitat (500 kg of water, 100 kg of oxygen) and a tank of water
  const ms = [newLifeModule('habitat'), { ...newLifeModule('tank'), holds: 'water' as const }];

  it('says what it holds, and how full the base’s stock is', () => {
    expect(tankStatus('water', life({ water: 1200 }, ms))).toEqual({ icon: '💧', text: 'Holds water: the base has 1,200 of 1,500 kg', level: 'ok' });
    expect(stockFill('oxygen', life({ oxygen: 25.5 }, ms))).toBe('26 of 100 kg');
    expect(stockFill('hydrogen', life({}, ms))).toBe('0 of 0 kg');
    expect(TANK_NAMES.oxygen).toEqual({ icon: '🫧', name: 'Oxygen' });
  });

  it('says it’s empty till one is picked', () => {
    expect(tankStatus(undefined, life({ water: 400 }, [newLifeModule('habitat'), newLifeModule('tank')]))).toMatchObject({
      text: copy.moonModules.tankStatus.empty,
      level: 'idle',
    });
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
    expect(canisterStatus('oxygen', life(724))).toEqual({ icon: '🫧', text: '624 kg of oxygen left in 3 canisters', level: 'ok' });
    expect(canisterLine()).toBe('Used up first, then removed');
    expect(canisterVentLine('oxygen', life(724))).toEqual({ text: 'Removing it loses 124 kg of oxygen', vents: 124 });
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
    expect(workLine('icemine', 2, [], true).text).toBe('2 workers → 150 kg of water a day');
    expect(workLine('icemine', 2, []).text).toBe('2 workers → 100 kg of water a day');
  });
});

describe('the Base panel’s module rows', () => {
  const at = (id: ModuleId, x: number, o: Partial<MoonModuleInfo> = {}): MoonModuleInfo => mod({ id, x, ...o });
  it('lists the solar arrays in one row and the pads in another, where the first stands, and every other module in a row of its own', () => {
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
      'pad × 2',
      'tank',
      'tank',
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

  it('says what its pads hold together, only what there is', () => {
    const line = (...l: MoonModuleInfo['lander'][]): string => padsLine(l.map((lander) => ({ lander }))).replaceAll('\u00a0', ' ');
    expect(line(undefined, 'parked', 'coming', undefined)).toBe('2 free · 1 lander parked · 1 coming in');
    expect(line('parked', 'parked')).toBe('2 landers parked');
    expect(line(undefined, 'coming')).toBe('1 free · 1 lander coming in');
    expect(line('coming', 'coming')).toBe('2 landers coming in');
    expect(line(undefined, undefined)).toBe('2 free');
  });

  it('opens the pads with a lander parked in turn, else one coming in, else the first', () => {
    const pads = (...l: MoonModuleInfo['lander'][]): ModuleRow => moduleRows(l.map((lander, i) => at('pad', i, { lander })))[0];
    const r = pads(undefined, 'parked', 'coming', 'parked');
    const opened: number[] = [];
    let last: MoonModuleInfo | null = null;
    for (let i = 0; i < 3; i++) opened.push((last = rowOpens(r, last)).x);
    expect(opened).toEqual([1, 3, 1]);
    expect(rowOpens(pads(undefined, undefined, 'coming', 'parked'), at('pad', 1)).x, 'the one opened before is scrapped').toBe(3);
    expect(rowOpens(pads(undefined, 'parked', 'coming'), at('pad', 9)).x, 'the one opened before is gone').toBe(1);
    expect(rowOpens(pads(undefined, undefined, 'coming'), at('pad', 2)).x).toBe(2);
    expect(rowOpens(pads(undefined, undefined), at('pad', 1)).x).toBe(0);
  });

  it('counts no trouble in a base on standby, or a module off for the night as set', () => {
    expect(moduleTrouble({ state: 'off', on: true }), 'standby, or the night').toBeNull();
    expect(moduleTrouble({ state: 'off', on: false })).toBe('off');
    expect(moduleTrouble({ state: 'unstaffed', on: true }), 'its workers say that').toBeNull();
    expect(moduleTrouble({ state: 'running', on: true })).toBeNull();
    expect(moduleRows([at('solar', 1, { state: 'off' }), at('solar', 2, { state: 'off' })])[0]).toMatchObject({ open: { x: 1 }, trouble: '', working: 2 });
  });
});

describe('an outline on the map (outlineNow)', () => {
  const HOUR = 3_600_000;
  const at = (id: MarsPlan['id'], x: number, more: Partial<MarsPlan> = {}): MarsPlan => ({ id, x, y: 5, shop: true, ...more });
  const now = (plans: MarsPlan[], i: number, goods = {}, shops = { all: 1, running: 1 }) => outlineNow(plans[i], plans, goods, shops, MARS_BASE);

  it('being built: how much is made, what it takes yet, and when it is done', () => {
    const o = now([at('icemine', 10, { done: 2 })], 0, { steel: 9 });
    expect(o).toMatchObject({ state: 'building', done: 2, all: 8, ms: 3 * HOUR, waits: null, needs: { steel: 6, glass: 0 } });
    expect(now([at('icemine', 10, { done: 2 })], 0, { steel: 9 }, { all: 2, running: 2 }).ms).toBe(1.5 * HOUR);
    // (too little to finish it: no time)
    expect(now([at('icemine', 10, { done: 2 })], 0, { steel: 1 })).toMatchObject({ state: 'building', ms: null, waits: 'steel' });
  });
  it('waiting its turn: its place, and done after those before it', () => {
    const plans = [at('icemine', 10, { done: 2 }), at('battery', 20)];
    expect(now(plans, 1, { steel: 9 })).toMatchObject({ state: 'queued', place: 2, of: 2, ms: 4.5 * HOUR });
  });
  it('waiting for a material: those after it go on', () => {
    const plans = [at('habitat', 10, { done: 9 }), at('battery', 20)];
    expect(now(plans, 0, { steel: 5 })).toMatchObject({ state: 'short', ms: null, waits: 'glass' });
    expect(now(plans, 1, { steel: 5 })).toMatchObject({ state: 'building', ms: 1.5 * HOUR });
    expect(now([at('battery', 10), at('battery', 20)], 1, { steel: 3 })).toMatchObject({ state: 'short', waits: 'steel' });
  });
  it('held up: no workshop, none running, or its spot taken', () => {
    const plans = [at('battery', 10, { done: 1 })];
    expect(now(plans, 0, {}, { all: 0, running: 0 }).state).toBe('noShop');
    expect(now(plans, 0, {}, { all: 1, running: 0 })).toMatchObject({ state: 'stopped', ms: null });
    expect(now([at('battery', 10, { done: 3 })], 0).state).toBe('blocked');
  });
  it('a line of cable is one; a rover’s blueprint isn’t in the queue', () => {
    const plans = [at('cable', 10), at('cable', 11), at('cable', 12), at('tank', 20, { shop: undefined })];
    expect(now(plans, 1, { steel: 1 })).toMatchObject({ state: 'building', place: 1, of: 1 });
    expect(now(plans, 1, { steel: 1 }).tiles).toHaveLength(3);
    expect(now(plans, 3).state).toBe('rover');
  });
});

describe('a dome going up (domeStage)', () => {
  it('its steel’s stages, then its glass’s, never back', () => {
    const need = MARS_BASE.recipes.dome7!,
      seen = Array.from({ length: 180 }, (_, i) => domeStage((i + 1) / 3, need));
    expect(seen[0]).toBe(0);
    expect(domeStage(19.9, need)).toBe(7);
    expect(domeStage(20, need)).toBe(8);
    expect(new Set(seen).size).toBe(15);
    expect(seen.every((s, i) => i === 0 || (s >= seen[i - 1] && s < 15))).toBe(true);
  });
});
