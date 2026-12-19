// The Mars rover panel's model (marsprogram.ts): orbit, the landing and the ground are one panel, the same listing,
// keys, Send and status block, with only the data changed: in orbit a kit of one Land and a program of one line.
import { describe, expect, it } from 'vitest';
import { ROVER_LANDING_MS, lightMs, noProgress, parse, type MyMarsRover, type RoverLogEntry } from '@globalcity/shared';
import { MARS_AT, linkView, linksOf, panelModel } from '../src/marsprogram.ts';

const T0 = Date.UTC(2027, 0, 10, 12);
const base = (o: Partial<MyMarsRover>): MyMarsRover => ({
  stage: 'orbit',
  ops: ['FWD', 'LFT', 'RGT', 'DRL', 'PIC', 'AIR', 'JMP', 'LABEL'],
  regs: ['a', 'b', 'c', 'X', 'Y'],
  last: null,
  running: false,
  program: '',
  uplink: null,
  stop: null,
  landing: null,
  log: [],
  goals: [],
  progress: noProgress(),
  done: {},
  reports: [],
  landedAt: 0,
  light: lightMs(T0),
  ...o,
});
const entry = (o: Partial<RoverLogEntry>): RoverLogEntry => ({ at: T0, seen: T0, op: 'LAND', line: -1, x: 10, y: 20, dir: 1, regs: [0, 0, 0, 0, 0, 200], wear: 0, ms: 0, ...o });
const draft = parse('FWD; LFT; FWD').program;

describe('the rover panel, one for every stage', () => {
  it('in orbit: a kit of one Land, its tile the one picked, Send alone', () => {
    const none = panelModel(base({}), null, draft, T0);
    expect([...none.kit.ops]).toEqual(['LAND']);
    expect(none.lines).toEqual([]);
    const p = panelModel(base({}), { x: 4583, y: 1000 }, draft, T0);
    expect(p).toMatchObject({ landing: true, editable: true, lit: -1, buttons: ['send'], head: false, stats: false, goals: false, links: [] });
    expect(p.lines).toEqual([{ op: 'LAND', args: ['4583', '1000'] }]);
  });

  it('while Land is on its way, then the descent: its line lit as it comes down, then the ground panel', () => {
    const arrives = T0 + lightMs(T0),
      down = arrives + ROVER_LANDING_MS;
    const m = base({ stage: 'ground', landedAt: down, landing: { at: T0, arrives, down, x: 7, y: 8 } });
    const going = panelModel(m, null, draft, T0 + 1000);
    expect(going).toMatchObject({ landing: true, editable: false, lit: -1, buttons: ['send'] });
    expect(going.lines).toEqual([{ op: 'LAND', args: ['7', '8'] }]);
    expect(going.links).toEqual([{ kind: 'land', sent: T0, arrives, end: down }]);
    expect(panelModel(m, null, draft, arrives + 1000).lit).toBe(0);
    // (on the ground: the same panel, with its ops)
    const ground = panelModel({ ...m, landing: null, last: entry({ at: down }) }, null, draft, down);
    expect(ground).toMatchObject({ landing: false, editable: true, buttons: ['stop', 'send'], head: true, stats: true, goals: true, lines: draft });
    expect([...ground.kit.ops]).toContain('FWD');
    expect(ground.kit.ops.has('LAND')).toBe(false);
  });

  it('lights the line a program runs, when the listing is that program', () => {
    const m = base({ stage: 'ground', running: true, program: 'FWD\nLFT\nFWD', last: entry({ op: 'LFT', line: 1 }) });
    expect(panelModel(m, null, draft, T0).lit).toBe(1);
    expect(panelModel(m, null, parse('FWD').program, T0).lit).toBe(-1);
  });

  it('shows a command going out, then what it does, in one status block', () => {
    const lt = lightMs(T0);
    // a program: going out, then running (its clock counts up)
    const up = { kind: 'up' as const, sent: T0, arrives: T0 + lt };
    const out = linkView(up, T0 + lt / 2);
    expect(out.clock).toBe(lt / 2);
    expect(out.fill).toBeCloseTo(MARS_AT / 2);
    expect(out.running).toBe(false);
    const run = linkView(up, T0 + lt + 5000);
    expect(run).toMatchObject({ clock: 5000, fill: 100, running: true });
    expect(run.title).not.toBe(out.title);
    // a landing: going out, then its descent till touchdown
    const land = { kind: 'land' as const, sent: T0, arrives: T0 + lt, end: T0 + lt + ROVER_LANDING_MS };
    expect(linkView(land, T0 + lt + ROVER_LANDING_MS / 2)).toMatchObject({ clock: ROVER_LANDING_MS / 2, fill: MARS_AT + (100 - MARS_AT) / 2 });
    // the test yard's: the same block, its leg out to the rover named its own way
    expect(linkView(up, T0 + lt / 2, 'leg').label).toBe('leg');
    expect(linkView(up, T0 + lt + 5000, 'leg')).toEqual(run);
    // Stop: only going
    expect(linkView({ kind: 'stop', sent: T0, arrives: T0 + lt }, T0).mid).toBe(100);
    // a program running is in the block for as long as it runs
    const ground = base({ stage: 'ground', running: true, last: entry({ op: 'FWD', line: 0 }), log: [entry({ op: 'UP', at: T0 + lt, line: 0 })] });
    expect(linksOf(ground, T0 + lt + 60_000).map((k) => k.kind)).toEqual(['up']);
    expect(linksOf({ ...ground, running: false }, T0 + lt + 60_000)).toEqual([]);
  });
});
