// A Moon module's dialog in words (moonwork.ts, for moonui.ts ModulePanel): its state, what its workers make, the
// crew free to add, and a fuel cell plant's two ways.
import { describe, expect, it } from 'vitest';
import { FC_IN_KW, FC_KWH_PER_KG_H2, FC_OUT_KW, ICE_KG_DAY, SPLIT_KWH_PER_KG, type MoonModuleInfo } from '@globalcity/shared';
import { freeCrewLine, fuelCellRates, landerLine, moduleStatus, rateMark, workLine } from '../src/moonwork.ts';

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
});
