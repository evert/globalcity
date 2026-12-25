// The Mars rover panel's model (marsprogram.ts): orbit, the landing and the ground are one panel, the same listing,
// keys, Send and status block, with only the data changed: in orbit a kit of one Land and a program of one line.
import { describe, expect, it } from 'vitest';
import {
  AHEAD,
  ROVER_LANDING_MS,
  SPEC,
  boot,
  copy,
  lightMs,
  noProgress,
  parse,
  programText,
  step,
  CARGO_LANDING_MS,
  type FlightInfo,
  type MyCargo,
  type MyMarsRover,
  type RoverLogEntry,
  type RoverStep,
  tripOf,
} from '@globalcity/shared';
import {
  DRAWN_BEHIND_MS,
  MARS_AT,
  drawnPose,
  landerRover,
  linkView,
  linksOf,
  panelModel,
  roverInOrbit,
  roverMark,
  shownNext,
  shownRover,
} from '../src/marsprogram.ts';

const T0 = Date.UTC(2027, 0, 10, 12);
const base = (o: Partial<MyMarsRover>): MyMarsRover => ({
  stage: 'orbit',
  ops: ['FWD', 'LFT', 'RGT', 'DRL', 'PIC', 'AIR', 'JMP', 'LABEL'],
  regs: ['a', 'b', 'c', 'X', 'Y'],
  memory: 24,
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
const entry = (o: Partial<RoverLogEntry>): RoverLogEntry => ({
  at: T0,
  seen: T0,
  op: 'LAND',
  line: -1,
  x: 10,
  y: 20,
  dir: 1,
  regs: [0, 0, 0, 0, 0, 200],
  wear: 0,
  ms: 0,
  ...o,
});
const draft = parse('FWD; LFT; FWD').program;

describe('the rover in the list of missions', () => {
  const S = copy.moonPanel.status;
  it('says where my rover is, from its launch on', () => {
    const at = (stage: MyMarsRover['stage']): string | undefined => roverMark({ stage }, false)?.text;
    expect((['flying', 'orbit', 'ground', 'parked'] as const).map(at)).toEqual([S.onTheWay, S.inOrbit, S.onMars, S.onMars]);
  });
  it('leaves the price when another can go: none yet, or lost with its survey unfinished', () => {
    expect(roverMark(null, false)).toBeNull();
    expect(roverMark(undefined, false)).toBeNull();
    expect(roverMark({ stage: 'lost' }, false)).toBeNull();
    expect(roverMark({ stage: 'lost' }, true)?.text, 'survey complete: no more').toBe(S.done);
  });
});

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
    expect(panelModel(m, null, draft, arrives + 1000)).toMatchObject({ lit: 0, litUntil: down });
    // (on the ground: the same panel, with its ops)
    const ground = panelModel({ ...m, landing: null, last: entry({ at: down }) }, null, draft, down);
    expect(ground).toMatchObject({ landing: false, editable: true, buttons: ['stop', 'send'], head: true, stats: true, goals: true, lines: draft });
    expect([...ground.kit.ops]).toContain('FWD');
    expect(ground.kit.ops.has('LAND')).toBe(false);
  });

  it('lights the line a program runs, when the listing is that program', () => {
    const m = base({ stage: 'ground', running: true, program: 'FWD\nLFT\nFWD', last: entry({ op: 'LFT', line: 1, at: T0, ms: 180_000 }) });
    expect(panelModel(m, null, draft, T0)).toMatchObject({ lit: 1, litUntil: T0 + 180_000 });
    expect(panelModel(m, null, parse('FWD').program, T0)).toMatchObject({ lit: -1, litUntil: 0 });
  });

  it("lights an If's End as the run passes it (true or false), as it does a While's", () => {
    const clear = { at: () => AHEAD.clear, ice: () => 0, sun: () => 0 };
    // (each line the run is seen on, from the log as the server keeps it: an entry a step, as long as the step)
    const seen = (text: string): number[] => {
      const p = parse(text).program,
        m = boot({ x: 10, y: 20, dir: 1 }, {}, 200),
        log: RoverLogEntry[] = [];
      let t = T0;
      for (let ev = step(p, m, clear); ev; ev = step(p, m, clear)) {
        const ms = SPEC[ev.op].secs * 1000;
        log.push(entry({ at: t, seen: t, op: ev.op, line: ev.line, ms }));
        t += ms;
      }
      const r = base({ stage: 'ground', running: true, program: programText(p), log, last: log[log.length - 1] });
      return log.map((e) => panelModel(shownRover(r, e.at + DRAWN_BEHIND_MS), null, p, e.at).lit);
    };
    expect(seen('IF a = 0; LFT; END; FWD')).toEqual([0, 1, 2, 3]);
    expect(seen('IF a = 1; LFT; END; FWD')).toEqual([0, 2, 3]);
    expect(seen('WHILE a < 1; INC a; END; FWD')).toEqual([0, 1, 2, 3]);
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

describe('a rover on the map, drawn a moment behind', () => {
  const step = (op: RoverStep['op'], x: number, y: number, dir: RoverStep['dir'], at: number, ms: number): RoverStep => ({ op, x, y, dir, at, ms });
  // (stood at 10,20 facing east; two tiles east, a turn south, a tile south; then Stop, of no time)
  const path = [
    step('UP', 10, 20, 1, 0, 0),
    step('FWD', 11, 20, 1, 0, 1200),
    step('FWD', 12, 20, 1, 1200, 1200),
    step('RGT', 12, 20, 2, 2400, 200),
    step('FWD', 12, 21, 2, 2600, 1200),
    step('STOP', 12, 21, 2, 3000, 0),
  ];

  it('drives smoothly from tile to tile through its steps, its ruts only where it has been', () => {
    expect(drawnPose(path, 600)).toMatchObject({ x: 10.5, y: 20, dir: 1, ahead: 2, k: 0.5, wait: 0 });
    expect(drawnPose(path, 1200)).toMatchObject({ x: 11, y: 20, ahead: 1, k: 0 });
    // (no stop between two steps: as far each frame)
    const xs = Array.from({ length: 25 }, (_, i) => drawnPose(path, i * 100).x);
    for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeCloseTo(1 / 12);
    // a turn: the new way from halfway, standing still
    expect(drawnPose(path, 2450)).toMatchObject({ x: 12, y: 20, dir: 1, wait: 50 });
    expect(drawnPose(path, 2550)).toMatchObject({ x: 12, y: 20, dir: 2 });
    // Stop on its way (of no time) does not cut the tile short
    expect(drawnPose(path, 3200)).toMatchObject({ x: 12, y: 20.5, ahead: 0, k: 0.5, wait: 0 });
    expect(drawnPose(path, 9999)).toMatchObject({ x: 12, y: 21, ahead: 0, k: 1, wait: Infinity });
    // doing something where it stands: which, while it lasts
    const drill = [...path, step('DRL', 12, 21, 2, 3800, 180_000)];
    expect(drawnPose(drill, 3700).doing).toBeUndefined();
    expect(drawnPose(drill, 60_000)).toMatchObject({ x: 12, y: 21, doing: { op: 'DRL', at: 3800, ms: 180_000 } });
    expect(drawnPose(drill, 3800 + 180_000).doing).toBeUndefined();
    // across the map's wrap: the short way
    expect(drawnPose([step('UP', 0, 5, 3, 0, 0), step('FWD', 8191, 5, 3, 0, 1200)], 300).x).toBeCloseTo(-0.25);
  });

  it('shows my rover in its panel as of the same moment', () => {
    const lt = lightMs(T0);
    const up = entry({ op: 'UP', at: T0, seen: T0, line: 0 }),
      f1 = entry({ op: 'FWD', at: T0, seen: T0, line: 0, x: 11, ms: 1200 }),
      f2 = entry({ op: 'FWD', at: T0 + 1200, seen: T0 + 1200, line: 1, x: 12, ms: 1200 }),
      end = entry({ op: 'DONE', at: T0 + 2400, seen: T0 + 2400, line: 2, x: 12, why: 'end' });
    const m = base({ stage: 'ground', running: false, program: 'FWD\nFWD', last: end, log: [up, f1, f2, end], light: lt });
    // (the program's first line comes with the news of it)
    expect(shownRover({ ...m, running: true, last: f1, log: [up, f1] }, T0 + 500)).toMatchObject({ running: true, last: f1 });
    // its second step, then its end, each DRAWN_BEHIND_MS after the news
    expect(shownRover(m, T0 + 2400 + 100)).toMatchObject({ running: true, last: f1 });
    expect(shownRover(m, T0 + 1200 + DRAWN_BEHIND_MS)).toMatchObject({ running: true, last: f2 });
    expect(shownRover(m, T0 + 2400 + DRAWN_BEHIND_MS)).toBe(m);
    expect(shownNext(m, T0 + 2500)).toBe(T0 + 1200 + DRAWN_BEHIND_MS);
    expect(shownNext(m, T0 + 9999)).toBe(Infinity);
  });
});

describe("a rocket's lander in the same panel", () => {
  const cargo = (o: Partial<MyCargo>): MyCargo => ({ id: 'f1', stage: 'orbit', arriveAt: T0 - 1000, manifest: {}, landing: null, ...o });
  it('in orbit: one Land at the tile picked, Send', () => {
    const p = panelModel(landerRover(cargo({})), { x: 40, y: 50 }, [], T0);
    expect(p.landing).toBe(true);
    expect(p.editable).toBe(true);
    expect(p.lines.map((l) => [l.op, ...l.args])).toEqual([['LAND', '40', '50']]);
    expect(p.buttons).toEqual(['send']);
    expect(p.stats).toBe(false);
    expect(p.links).toEqual([]);
  });
  it('Land sent: its link on its way, then lit till touchdown', () => {
    const landing = { at: T0, arrives: T0 + 60_000, down: T0 + 60_000 + CARGO_LANDING_MS, x: 41, y: 51 };
    const k = landerRover(cargo({ stage: 'landing', landing }));
    const on = panelModel(k, null, [], T0 + 1000);
    expect(on.editable).toBe(false);
    expect(on.lines.map((l) => l.args)).toEqual([['41', '51']]);
    expect(on.links).toEqual([{ kind: 'land', sent: T0, arrives: landing.arrives, end: landing.down }]);
    expect(on.lit).toBe(-1);
    const down = panelModel(k, null, [], landing.arrives + 1000);
    expect(down.lit).toBe(0);
    expect(down.litUntil).toBe(landing.down);
  });
});

describe('my rover clicked in the space view', () => {
  const rover: FlightInfo = {
    id: 'r',
    ownerId: 'me',
    cityName: 'C',
    mayor: 'M',
    color: '#fff',
    crew: 0,
    kind: 'marsrover',
    ...tripOf('marsrover'),
    launchAt: T0 - 1000,
    arriveAt: T0,
    leaveAt: null,
    endAt: null,
  };
  const opens = (o: Partial<FlightInfo>, now = T0) => roverInOrbit([{ ...rover, ...o }], 'r', 'me', now);
  it('in orbit, its landing to pick: its panel', () => expect(opens({})).toBe(true));
  it("on its way, coming down, another city's or another craft: not", () => {
    expect(opens({}, T0 - 1)).toBe(false);
    expect(opens({ marsLand: { x: 1, y: 2, at: T0, down: T0 + 1 } })).toBe(false);
    expect(opens({ ownerId: 'other' })).toBe(false);
    expect(opens({ kind: 'mars' })).toBe(false);
    expect(opens({ id: 'q' })).toBe(false);
  });
});
