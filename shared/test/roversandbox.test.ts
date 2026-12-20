// The yard sandbox's map and the stored programs (roversandbox.ts): what the server takes, and their limits.
import { describe, expect, it } from 'vitest';
import {
  MAX_PROGRAMS,
  MAX_TEXT,
  ROVER_CAP,
  SANDBOX,
  SANDBOX_H,
  SANDBOX_W,
  deleteProgram,
  emptySandbox,
  paintSandbox,
  placeRover,
  programNameOk,
  renameProgram,
  sandboxMap,
  sandboxTest,
  saveProgram,
  startRun,
  parse,
  yardStep,
  type RoverProgram,
} from '../src/index.ts';

describe('program names', () => {
  it('are identifiers: a letter or _ first, letters, digits and _, up to 32', () => {
    for (const ok of ['a', '_', 'findIce', 'go_to_2', 'A'.repeat(32), '_x9']) expect(programNameOk(ok), ok).toBe(true);
    for (const bad of ['', '9lives', 'find ice', 'find-ice', 'ïce', 'A'.repeat(33), 'a.b', ' a', 'a\n', 3, null])
      expect(programNameOk(bad), String(bad)).toBe(false);
  });
});

describe('stored programs', () => {
  const save = (list: RoverProgram[], name: string, text = 'FWD'): RoverProgram[] => {
    const r = saveProgram(list, name, text, 1);
    if (typeof r === 'string') throw new Error(r);
    return r;
  };
  it('are kept as they read back, and saved again over the one of that name, case aside', () => {
    let list = save([], 'loop', '@A; FWD; JMP @A');
    expect(list).toEqual([{ name: 'loop', text: '@A:\nFWD\nJMP @A', at: 1 }]);
    list = save(list, 'Loop', 'WHILE a<3; a++; END');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Loop', text: 'WHILE a < 3\n  a++\nEND' });
  });
  it('refuse a bad name, a program with errors or too long', () => {
    expect(saveProgram([], 'find ice', 'FWD', 1)).toBe('name');
    expect(saveProgram([], 'x', 'FLY', 1)).toBe('program');
    expect(saveProgram([], 'x', 'WHILE a < 3', 1)).toBe('program');
    expect(saveProgram([], 'x', `# ${'a'.repeat(MAX_TEXT)}`, 1)).toBe('program');
  });
  it(`are at most ${MAX_PROGRAMS}, but one can still be saved over`, () => {
    let list: RoverProgram[] = [];
    for (let k = 0; k < MAX_PROGRAMS; k++) list = save(list, `p${k}`);
    expect(saveProgram(list, 'more', 'FWD', 1)).toBe('full');
    expect(saveProgram(list, 'p7', 'LFT', 1)).toHaveLength(MAX_PROGRAMS);
  });
  it('rename to a free name, and delete', () => {
    const list = save(save([], 'a'), 'b');
    expect(renameProgram(list, 'a', 'b')).toBe('taken');
    expect(renameProgram(list, 'a', 'B')).toBe('taken');
    expect(renameProgram(list, 'a', 'not ok')).toBe('name');
    expect(renameProgram(list, 'zz', 'c')).toBe('missing');
    expect((renameProgram(list, 'a', 'A') as RoverProgram[]).map((p) => p.name)).toEqual(['A', 'b']);
    expect((renameProgram(list, 'a', 'c') as RoverProgram[]).map((p) => p.name)).toEqual(['c', 'b']);
    expect((deleteProgram(list, 'A') as RoverProgram[]).map((p) => p.name)).toEqual(['b']);
    expect(deleteProgram(list, 'zz')).toBe('missing');
  });
});

describe('the sandbox map', () => {
  it('is checked in full', () => {
    const m = emptySandbox();
    expect(sandboxMap(m)).toEqual(m);
    expect(sandboxMap(JSON.parse(JSON.stringify(m)))).toEqual(m);
    expect(sandboxMap(null)).toBeNull();
    expect(sandboxMap({ ...m, tiles: m.tiles.slice(1) })).toBeNull();
    expect(sandboxMap({ ...m, tiles: `x${m.tiles.slice(1)}` })).toBeNull();
    expect(sandboxMap({ ...m, x: SANDBOX_W })).toBeNull();
    expect(sandboxMap({ ...m, y: -1 })).toBeNull();
    expect(sandboxMap({ ...m, dir: 4 })).toBeNull();
    expect(sandboxMap({ ...m, x: 1.5 })).toBeNull();
    // (the rover on a rock)
    const i = m.y * SANDBOX_W + m.x;
    expect(sandboxMap({ ...m, tiles: `${m.tiles.slice(0, i)}r${m.tiles.slice(i + 1)}` })).toBeNull();
  });
  it('is painted, the rover put down and turned', () => {
    let m = emptySandbox();
    m = paintSandbox(m, 5, 7, 'r');
    m = paintSandbox(m, 6, 7, 's');
    expect(paintSandbox(m, m.x, m.y, 'r')).toBe(m);
    expect(paintSandbox(m, -1, 0, 'r')).toBe(m);
    m = placeRover(m, 6, 7);
    expect(m).toMatchObject({ x: 6, y: 7, dir: 1 });
    expect(m.tiles[7 * SANDBOX_W + 6]).toBe('.');
    expect(placeRover(m, 6, 7).dir).toBe(2);
    expect(sandboxMap(m)).toEqual(m);
  });
  it('runs as a test with no goal, the full battery and no sun', () => {
    let m = emptySandbox();
    m = paintSandbox(m, m.x + 3, m.y, 'r');
    const t = sandboxTest(m);
    expect([t.w, t.h, t.cap, t.sun]).toEqual([SANDBOX_W, SANDBOX_H, ROVER_CAP, 0]);
    const p = parse('WAIT; @A; FWD; JMP @A').program;
    const r = startRun(t);
    while (!r.m.end) yardStep(SANDBOX, t, p, r);
    expect(r.m).toMatchObject({ end: 'fail', why: 'rock' });
    expect(r.m.pose.x).toBe(m.x + 2);
    // (a Wait for nothing; three Forwards, the last into the rock, and two Jumps)
    expect(r.m.regs.P).toBe(ROVER_CAP - 3 * 5 - 2);
  });
});
