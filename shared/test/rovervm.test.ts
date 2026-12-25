import { describe, expect, it } from 'vitest';
import {
  ACTS,
  AHEAD,
  KEYS,
  MAX_LINES,
  MAX_NOTE,
  MAX_STACK,
  OPS,
  SPEC,
  TEXT_ONLY,
  blocks,
  boot,
  kitHas,
  linePower,
  parse,
  pieces,
  programText,
  size,
  step,
  type Ground,
  type Program,
} from '../src/rovervm.ts';
import { copy } from '../src/copy/index.ts';
import {
  LEVELS,
  better,
  keepSolve,
  checkSolution,
  firmware,
  fits,
  judge,
  kitOf,
  levelById,
  levelGroups,
  levelOpen,
  BASE_LEVELS,
  readable,
  solveInto,
  runTest,
  tileAt,
  topLevel,
  type YardTest,
} from '../src/roveryard.ts';
import { CLEAN_OPS, ROVER_BASE, roverKit, unlockedBy } from '../src/marsrover.ts';
import { machineKit } from '../src/marsbase.ts';

/** A reference solution for every level, by id (the prototype's for 3 to 9, with If and While since Dec 19). */
export const GOOD: Record<number, string> = {
  12: 'FWD; FWD; FWD; FWD; DRL',
  13: 'FWD; FWD; FWD; FWD; LFT; FWD; FWD; LFT; PIC',
  3: '@A; FWD; JMP @A',
  4: 'WHILE a > 0; FWD; DEC a; END; DRL',
  5: '@A; SET b 0; WHILE b < a; FWD; INC b; END; DRL; JMP @A',
  6: '@A; LOOK; IF L ≠ 0; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; JMP @A; END; FWD; JMP @A',
  14: 'WHILE H ≠ 2; RGT; END; @A; FWD; JMP @A',
  7: 'WHILE X < a; FWD; END; WHILE X > a; BCK; END; LFT; WHILE Y > b; FWD; END; WHILE Y < b; BCK; END',
  8: 'SET c a; ADD c 3; FWD; @A; DRL; WHILE X < c; FWD; DRL; END; RGT; FWD; LFT; WHILE X > a; BCK; END; JMP @A',
  9: 'FWD; DRL; SET b D; SET c X; WHILE X < 9; FWD; DRL; IF D < b; SET b D; SET c X; END; END; WHILE X > c; BCK; END',
  11:
    'ADD a X; ADD b Y; WHILE X < a; LOOK; IF L ≠ 0; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; END; ' + 'IF L = 0; FWD; END; END; RGT; WHILE Y < b; FWD; END; DRL',
  // the base levels
  // (B1: the user's, Dec 21: set down facing the blueprint's top-left from the north)
  21: 'GRAB; FWD; FWD; FWD; FWD; RGT; FWD; DROP',
  22: '@A; FWD; CABLE; JMP @A',
  23: '@A; LOOK; IF L = 1; SMASH; END; IF L = 2; FILL; END; FWD; JMP @A',
};
/** The reference solutions from before If and While (Dec 19), with Jump if: they still read, run and solve. */
const OLD: Record<number, string> = {
  4: '@A; FWD; DEC a; JMPIF a > 0 @A; DRL',
  5: '@A; SET b 0; @B; FWD; INC b; JMPIF b < a @B; DRL; JMP @A',
  6: '@A; LOOK; JMPIF L ≠ 0 @B; FWD; JMP @A; @B; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; JMP @A',
  7: '@A; JMPIF X = a @B; JMPIF X < a @C; BCK; JMP @A; @C; FWD; JMP @A; @B; LFT; @D; JMPIF Y > b @E; BCK; JMP @D; @E; FWD; JMP @D',
  8: 'SET c a; ADD c 3; FWD; @A; DRL; JMPIF X = c @C; FWD; JMP @A; @C; RGT; FWD; LFT; @B; BCK; JMPIF X > a @B; JMP @A',
  9: 'FWD; DRL; SET b D; SET c X; @A; FWD; DRL; JMPIF D > b @B; SET b D; SET c X; @B; JMPIF X < 9 @A; @C; JMPIF X = c @D; BCK; JMP @C; @D',
  11:
    'ADD a X; ADD b Y; @A; JMPIF X = a @D; LOOK; JMPIF L ≠ 0 @C; FWD; JMP @A; ' +
    '@C; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; JMP @A; @D; RGT; @E; JMPIF Y = b @F; FWD; JMP @E; @F; DRL',
};
/** Programs that must not pass: hard-coded for one test, or wrong in some other plain way. */
const BAD: Record<number, string[]> = {
  // one short; one too far
  12: ['FWD; FWD; FWD; DRL', 'FWD; FWD; FWD; FWD; FWD; DRL'],
  // facing away; from the tile before; facing it, but from off the mark
  13: ['FWD; FWD; FWD; FWD; LFT; FWD; FWD; PIC', 'FWD; FWD; FWD; LFT; FWD; FWD; LFT; PIC', 'FWD; FWD; FWD; FWD; LFT; FWD; LFT; PIC'],
  // the first test's; one short; never counts down
  4: ['FWD; FWD; FWD; FWD; DRL', 'WHILE a > 1; FWD; DEC a; END; DRL', '@A; FWD; JMPIF a > 0 @A; DRL'],
  5: ['@A; FWD; FWD; FWD; DRL; JMP @A', '@A; FWD; DRL; JMP @A'],
  // goes round rocks but into sand; never looks
  6: ['@A; LOOK; IF L = 1; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; JMP @A; END; FWD; JMP @A', '@A; FWD; JMP @A'],
  // never backs up (twice)
  7: [
    'WHILE X < a; FWD; END; LFT; WHILE Y > b; FWD; END; WHILE Y < b; BCK; END',
    '@A; JMPIF X = a @B; FWD; JMP @A; @B; LFT; @D; JMPIF Y > b @E; BCK; JMP @D; @E; FWD; JMP @D',
  ],
  // the first test's site
  8: ['FWD; @A; DRL; WHILE X < 5; FWD; DRL; END; RGT; FWD; LFT; WHILE X > 2; BCK; END; JMP @A'],
  // stops at the first shallow one; ends on the last mark; goes back to the first; drives back but not to stay
  9: [
    'FWD; DRL; WHILE D > 199; FWD; DRL; END',
    'FWD; DRL; WHILE X < 9; FWD; DRL; END',
    'FWD; DRL; WHILE X < 9; FWD; DRL; END; WHILE X > 2; BCK; END',
    `${GOOD[9]}; FWD`,
  ],
  // set down short of the blueprint (a crate on the ground); never picks it up
  21: ['GRAB; FWD; FWD; DROP', 'GRAB; FWD; FWD; FWD; FWD; RGT; DROP'],
  11: [
    // never looks
    'ADD a X; ADD b Y; WHILE X < a; FWD; END; RGT; WHILE Y < b; FWD; END; DRL',
    // the first test's numbers
    GOOD[11].replace('ADD a X; ADD b Y', 'SET a 17; SET b 4'),
  ],
};

describe('rover machine', () => {
  const open: Ground = { at: (x, y) => (x < 0 || y < 0 || x > 9 || y > 9 ? AHEAD.edge : AHEAD.clear), ice: () => 100, sun: () => 7 };

  it('reads and writes listings', () => {
    const { program, error } = parse('fwd\n@a:\nJMPIF a != 3 @A; set B x');
    expect(error).toBe(-1);
    expect(programText(program)).toBe('FWD\n@A:\nJMPIF a ≠ 3 @A\nb = X');
    expect(size(program)).toBe(3);
    expect(parse('FWD; JMP').error).toBe(1);
    expect(parse('SET X 3').error).toBe(0); // (X can only be read)
    expect(parse('SET a 99999').error).toBe(0);
    expect(parse('FWD\n'.repeat(MAX_LINES + 1)).error).toBe(MAX_LINES);
  });

  it('keeps a program to its kit', () => {
    const kit = kitOf(4);
    expect(parse('@A; FWD; DEC a; JMPIF a > 0 @A; DRL', kit).error).toBe(-1);
    expect(parse('FWD; LOOK', kit).error).toBe(1);
    expect(parse('JMPIF L = 0 @A', kit).error).toBe(0); // (L comes with LOOK, later)
    expect(parse('@A', kitOf(13)).error).toBe(0); // (labels come with the jumps)
    expect(parse('PIC', kitOf(13)).error).toBe(-1); // (a photo in the yard, from Turning on)
    expect(parse('LFT', kitOf(12)).error).toBe(0);
    // (While from Count on, If from Boulders; End and Jump if come with them)
    expect(parse('JMP @A; @A; WHILE a > 0; END', kitOf(3)).error).toBe(2);
    expect(parse('JMPIF a > 0 @A', kitOf(3)).error).toBe(0);
    expect(parse('WHILE a > 0; DEC a; END; @A; JMPIF a > 0 @A', kitOf(4)).error).toBe(-1);
    expect(parse('IF a > 0; END', kitOf(5)).error).toBe(0);
    expect(parse('IF L = 0; FWD; END', kitOf(6)).error).toBe(-1);
  });

  it('reads blocks, and an End without a block or a block without an End as an error on its line', () => {
    expect(parse('FWD; END').error).toBe(1);
    expect(parse('IF a > 0; END; END').error).toBe(2);
    // (not closed: the error is the block's first line, the program what comes before it)
    const unclosed = parse('FWD; WHILE a > 0; FWD');
    expect([unclosed.error, unclosed.program.length]).toEqual([1, 1]);
    expect(parse('IF a > 0; WHILE b < 1; END').error).toBe(0);
    expect(parse('WHILE a; END').error).toBe(0);
    expect(parse('END a').error).toBe(0);
    const b = blocks(parse('WHILE a < 3; IF b = 0; FWD; END; LFT; END; RGT').program);
    expect(b).toEqual({ match: [5, 3, -1, 1, -1, 0, -1], depth: [0, 1, 2, 1, 1, 0, 0], error: -1 });
    expect(blocks(parse('FWD; WHILE a < 3').program).error).toBe(-1); // (the lines before the error)
    expect(blocks([{ op: 'END', args: [] }]).error).toBe(0);
    expect(
      blocks([
        { op: 'IF', args: ['a', '<', '1'] },
        { op: 'FWD', args: [] },
      ]).error,
    ).toBe(0);
  });

  it('reads instructions written out in full, and writes them back short', () => {
    const { program, error } = parse('WHILE X < a\n  FORWARD\nEND\nright\nBack; Left; Drill; Photo\n@A\njump @A');
    expect(error).toBe(-1);
    expect(programText(program)).toBe('WHILE X < a\n  FWD\nEND\nRGT\nBCK\nLFT\nDRL\nPIC\n@A:\nJMP @A');
  });

  it('reads and writes Set as "a = 0"', () => {
    const { program, error } = parse('a = 0\nb=X\nSET c 3\nIF a = 0\nEND');
    expect(error).toBe(-1);
    expect(program.slice(0, 3)).toEqual([
      { op: 'SET', args: ['a', '0'] },
      { op: 'SET', args: ['b', 'X'] },
      { op: 'SET', args: ['c', '3'] },
    ]);
    expect(programText(program)).toBe('a = 0\nb = X\nc = 3\nIF a = 0\nEND');
    expect(parse('X = 3').error).toBe(0); // (the sensors can't be set)
  });

  it('reads and writes Inc and Dec as "a++" and "a--"', () => {
    const { program, error } = parse('a++\nb --\nINC c\nDEC a');
    expect(error).toBe(-1);
    expect(program).toEqual([
      { op: 'INC', args: ['a'] },
      { op: 'DEC', args: ['b'] },
      { op: 'INC', args: ['c'] },
      { op: 'DEC', args: ['a'] },
    ]);
    expect(programText(program)).toBe('a++\nb--\nc++\na--');
    expect(parse('X++').error).toBe(0); // (the sensors can't be set)
  });

  it('reads the battery shown as 🔋 as P', () => {
    expect(parse('SET a 🔋').program).toEqual([{ op: 'SET', args: ['a', 'P'] }]);
  });

  it('writes blocks back as it reads them', () => {
    const { program, error } = parse('while a < 3\n  if L != 0\n fwd\nend\nEnd');
    expect(error).toBe(-1);
    const text = programText(program);
    expect(text).toBe('WHILE a < 3\n  IF L ≠ 0\n    FWD\n  END\nEND');
    expect(parse(text).program).toEqual(program);
  });

  it('runs If and While blocks, nested', () => {
    const clear: Ground = { at: () => AHEAD.clear, ice: () => 100, sun: () => 0 };
    const { program } = parse('WHILE a < 4; INC a; IF a > 2; INC b; END; IF a = 1; WHILE c < 3; INC c; END; END; END; FWD');
    const m = boot({ x: 0, y: 0, dir: 1 }, {}, 1000);
    while (!m.end) step(program, m, clear);
    expect([m.why, m.regs.a, m.regs.b, m.regs.c, m.pose.x]).toEqual(['end', 4, 2, 3, 1]);
    // (a jump out of a block, and back into one, as anywhere)
    const j = parse('@A; INC a; WHILE a < 9; IF a = 3; JMP @A; END; INC a; END');
    const n = boot({ x: 0, y: 0, dir: 1 }, {}, 1000);
    while (!n.end) step(j.program, n, clear);
    expect([n.why, n.regs.a]).toEqual(['end', 9]);
  });

  it("counts and charges blocks fairly: Ends free in size, a While's End a jump, an If's End nothing", () => {
    const clear: Ground = { at: () => AHEAD.clear, ice: () => 100, sun: () => 0 };
    const run = (text: string, a = 0) => {
      const { program } = parse(text);
      const m = boot({ x: 0, y: 0, dir: 1 }, { a }, 1000);
      const lines: number[] = [];
      for (let ev = step(program, m, clear); ev; ev = step(program, m, clear)) lines.push(ev.line);
      return { m, lines, program };
    };
    // (the same as a Jump if loop: a While, its lines, and an End each time round)
    const w = run('WHILE a < 2; INC a; END');
    expect(size(w.program)).toBe(2);
    expect(w.lines).toEqual([0, 1, 2, 1, 2]);
    expect(w.m.used).toBe(5 * SPEC.INC.power);
    expect(w.m.secs).toBeCloseTo(SPEC.WHILE.secs + 2 * SPEC.INC.secs + 2 * SPEC.END.secs);
    expect(linePower(w.program, 2)).toBe(SPEC.JMP.power);
    const old = run('@A; INC a; JMPIF a < 2 @A');
    expect(size(old.program)).toBe(size(w.program));
    // (an If's End is a step, so that it is seen passed (lit, logged), but for nothing: no power, not a cycle)
    const t = run('IF a = 0; INC a; END; FWD');
    expect(t.lines).toEqual([0, 1, 2, 3]);
    expect(t.m.used).toBe(SPEC.IF.power + SPEC.INC.power + SPEC.FWD.power);
    expect(t.m.cycles).toBe(3);
    expect(linePower(t.program, 2)).toBe(0);
    expect(size(t.program)).toBe(3);
    // (false: on to its End, which is passed the same; a While's false: on past its End)
    const f = run('IF a = 1; INC a; END; FWD');
    expect(f.lines).toEqual([0, 2, 3]);
    expect([f.m.cycles, f.m.used]).toEqual([2, SPEC.IF.power + SPEC.FWD.power]);
    expect(run('WHILE a > 0; INC a; END; FWD').lines).toEqual([0, 3]);
    // (the last line: passed, then the end; nested, each End in turn; one in a While, each time round)
    expect(run('IF a = 0; INC a; END').lines).toEqual([0, 1, 2]);
    expect(run('IF a = 0; IF a = 1; INC b; END; END; FWD').lines).toEqual([0, 1, 3, 4, 5]);
    expect(run('WHILE a < 2; INC a; IF a = 9; FWD; END; END').lines).toEqual([0, 1, 2, 4, 5, 1, 2, 4, 5]);
  });

  it('still runs Jump if from the text', () => {
    const clear: Ground = { at: () => AHEAD.clear, ice: () => 100, sun: () => 0 };
    const { program, error } = parse('@A; DEC a; JMPIF a > 0 @A; FWD', kitOf(4));
    expect(error).toBe(-1);
    const m = boot({ x: 0, y: 0, dir: 1 }, { a: 3 }, 100);
    while (!m.end) step(program, m, clear);
    expect([m.why, m.regs.a, m.pose.x]).toEqual(['end', 0, 1]);
    // (no key for it, nor for End)
    expect(KEYS.includes('JMPIF')).toBe(false);
    expect(KEYS.includes('END')).toBe(false);
    expect(KEYS.includes('WHILE') && KEYS.includes('IF')).toBe(true);
  });

  it('drives, turns, and stops at the edge', () => {
    const { program } = parse('LFT; FWD');
    const m = boot({ x: 0, y: 0, dir: 1 }, {}, 100);
    expect(step(program, m, open)?.to.dir).toBe(0);
    step(program, m, open);
    expect(m.end).toBe('fail');
    expect(m.why).toBe('edge');
    expect(m.used).toBe(SPEC.LFT.power + SPEC.FWD.power);
    expect(m.regs.P).toBe(100 - SPEC.LFT.power - SPEC.FWD.power);
  });

  it('runs on a battery that WAIT charges, and ends a loop that never does', () => {
    const { program } = parse('FWD; FWD; WAIT; @A; WAIT; JMP @A');
    const m = boot({ x: 0, y: 0, dir: 1 }, {}, 20);
    step(program, m, open);
    step(program, m, open);
    const low = 20 - 2 * SPEC.FWD.power;
    expect(m.regs.P).toBe(low);
    step(program, m, open);
    expect(m.regs.P).toBe(low + 7);
    step(program, m, open);
    expect(m.regs.P).toBe(20); // (full)
    while (!m.end) step(program, m, open);
    expect(m.why).toBe('time');
    // out of power: the instruction isn't run
    const left = SPEC.FWD.power - 1;
    const n = boot({ x: 0, y: 0, dir: 1 }, {}, SPEC.FWD.power + left);
    const p2 = parse('FWD; FWD').program;
    step(p2, n, open);
    expect(step(p2, n, open)).toBeNull();
    expect([n.why, n.pose.x, n.regs.P, n.whyN]).toEqual(['power', 1, left, left]);
  });

  it('takes Mars time', () => {
    const m = boot({ x: 0, y: 0, dir: 1 }, {}, 100);
    const { program } = parse('FWD; RGT; DRL');
    while (!m.end) step(program, m, open);
    expect(m.secs).toBe(SPEC.FWD.secs + SPEC.RGT.secs + SPEC.DRL.secs);
    expect(m.regs.D).toBe(100);
  });
});

describe('calls and comments', () => {
  const clear: Ground = { at: () => AHEAD.clear, ice: () => 100, sun: () => 0 };
  const run = (program: Program, cap = 1000) => {
    const m = boot({ x: 0, y: 0, dir: 1 }, {}, cap);
    const lines: number[] = [];
    for (let ev = step(program, m, clear); ev; ev = step(program, m, clear)) lines.push(ev.line);
    return { m, lines };
  };

  it('reads and writes Call, Return and comments, a ; in a comment kept', () => {
    const text = '# the main part; it calls @A\nCALL @A; fwd # after; this too\nRET\n@A:\n  # inside\nWHILE a < 2\n # deeper; still\nINC a\nEND\nret';
    const { program, error } = parse(text);
    expect(error).toBe(-1);
    expect(program.map((l) => l.op)).toEqual(['NOTE', 'CALL', 'FWD', 'NOTE', 'RET', 'LABEL', 'NOTE', 'WHILE', 'NOTE', 'INC', 'END', 'RET']);
    expect(program[0].args).toEqual(['the main part; it calls @A']);
    expect(program[3].args).toEqual(['after; this too']);
    const back = programText(program);
    expect(back.split('\n')).toEqual([
      '# the main part; it calls @A',
      'CALL @A',
      'FWD',
      '# after; this too',
      'RET',
      '@A:',
      '# inside',
      'WHILE a < 2',
      '  # deeper; still',
      '  a++',
      'END',
      'RET',
    ]);
    expect(parse(back).program).toEqual(program);
    expect(parse('call @a; return; @a').program).toEqual([
      { op: 'CALL', args: ['A'] },
      { op: 'RET', args: [] },
      { op: 'LABEL', args: ['A'] },
    ]);
    // (the pieces a text is read in, each with its row: a comment one, ; and all)
    expect(pieces('FWD; LFT # a; b\n\n# c; d\n;RGT').map((x) => [x.text, x.row])).toEqual([
      ['FWD', 0],
      ['LFT', 0],
      ['# a; b', 0],
      ['# c; d', 2],
      ['RGT', 3],
    ]);
    // (a comment is never read as an instruction, "a = 0" or any)
    expect(parse('# a = 0\na = 1 # b = 2').program).toEqual([
      { op: 'NOTE', args: ['a = 0'] },
      { op: 'SET', args: ['a', '1'] },
      { op: 'NOTE', args: ['b = 2'] },
    ]);
    expect(parse('#').program).toEqual([{ op: 'NOTE', args: [''] }]);
    expect(programText(parse('#').program)).toBe('#');
    // (a Call needs its label; Return and Note take nothing; NOTE isn't an instruction to type)
    expect(parse('CALL').error).toBe(0);
    expect(parse('RET @A').error).toBe(0);
    expect(parse('NOTE hi').error).toBe(0);
    expect(parse('FWD; CALL @Z').error).toBe(1);
  });

  it('keeps comments short and plain', () => {
    const long = parse(`# ${'x'.repeat(MAX_NOTE + 20)}`).program[0].args[0];
    expect(long.length).toBe(MAX_NOTE);
    expect(parse('# a\u0007b\u202ec\r').program[0].args[0]).toBe('a b c');
    // (the longest listing, deep in blocks and full of long comments, reads back as it is written)
    const half = (MAX_LINES - 2) / 3;
    const deep = [...Array(half).fill('WHILE -9999 ≠ -9999'), ...Array(MAX_LINES - 2 * half).fill(`# ${'x'.repeat(MAX_NOTE)}`), ...Array(half).fill('END')];
    const full = parse(deep.join('\n'));
    expect([full.error, full.program.length]).toEqual([-1, MAX_LINES]);
    expect(parse(programText(full.program)).program).toEqual(full.program);
    // (they count toward the longest listing)
    expect(parse('# x\n'.repeat(MAX_LINES + 1)).error).toBe(MAX_LINES);
  });

  it('runs a call two deep and comes back to the line after each', () => {
    const { program } = parse('CALL @A; FWD; RET; @A; INC a; CALL @B; INC a; RET; @B\n# b\nINC b; RET');
    const { m, lines } = run(program);
    expect([m.why, m.regs.a, m.regs.b, m.pose.x]).toEqual(['end', 2, 1, 1]);
    expect(lines).toEqual([0, 4, 5, 10, 11, 6, 7, 1]);
    expect(m.stack).toEqual([]);
    expect(m.used).toBe(4 * SPEC.JMP.power + 3 * SPEC.INC.power + SPEC.FWD.power);
    // (a comment's ; is the comment's: what follows it on its line isn't run)
    expect(parse('# b; INC b').program).toEqual([{ op: 'NOTE', args: ['b; INC b'] }]);
  });

  it('halts a call too deep', () => {
    const { m } = run(parse('@A; INC a; CALL @A').program);
    expect([m.end, m.why, m.regs.a, m.stack?.length]).toEqual(['fail', 'stack', MAX_STACK + 1, MAX_STACK]);
    expect(run([{ op: 'CALL', args: ['C'] }]).m.why).toBe('label');
  });

  it('ends at a Return with nothing to return to, as at the end, for nothing', () => {
    const { m, lines } = run(parse('FWD; RET; FWD').program);
    expect([m.why, m.pose.x, lines]).toEqual(['end', 1, [0]]);
    expect(m.used).toBe(SPEC.FWD.power);
  });

  it('ends at a Stop, wherever it is, for nothing: functions can follow it', () => {
    const { m, lines } = run(parse('CALL @A; STOP\n@A:\nFWD; RET\n@B:\nFWD; FWD').program);
    expect([m.why, m.pose.x]).toEqual(['end', 1]);
    expect(lines).toEqual([0, 3, 4]);
    expect(m.used).toBe(2 * SPEC.JMP.power + SPEC.FWD.power);
    // (inside a call too: the whole program ends)
    expect(run(parse('CALL @A; FWD\n@A:\nSTOP').program).m.pose.x).toBe(0);
    // (read as typed or in full, written back as STOP; it takes nothing)
    expect(parse('halt; Exit; stop').program).toEqual([
      { op: 'STOP', args: [] },
      { op: 'STOP', args: [] },
      { op: 'STOP', args: [] },
    ]);
    expect(programText(parse('FWD; STOP').program)).toBe('FWD\nSTOP');
    expect(parse('STOP 3').error).toBe(0);
    expect(TEXT_ONLY).toContain('STOP');
  });

  it('reads comparisons with no spaces round them', () => {
    expect(parse('WHILE a<4\nFWD\nEND').program[0]).toEqual({ op: 'WHILE', args: ['a', '<', '4'] });
    expect(parse('IF a!=-3\nFWD\nEND').program[0]).toEqual({ op: 'IF', args: ['a', '≠', '-3'] });
    expect(parse('@A; JMPIF X>a @A').program[1]).toEqual({ op: 'JMPIF', args: ['X', '>', 'a', 'A'] });
    expect(parse('IF b=c\nEND').error).toBe(-1);
  });

  it('reads the way it faces from H, kept up to date as it turns', () => {
    const clear: Ground = { at: () => AHEAD.clear, ice: () => 100, sun: () => 0 };
    const { program } = parse('WHILE H != 2; RGT; END; a = H');
    const m = boot({ x: 0, y: 0, dir: 0 }, {}, 1000);
    expect(m.regs.H).toBe(0);
    while (step(program, m, clear));
    expect(m.pose.dir).toBe(2);
    expect(m.regs.a).toBe(2);
    expect(kitOf(7).regs.has('H')).toBe(true);
  });

  it('writes the battery as 🔋, and reads it back', () => {
    const { program } = parse('WHILE P<7; WAIT; END; a = 🔋');
    expect(program[0].args).toEqual(['P', '<', '7']);
    const text = programText(program);
    expect(text).toBe('WHILE 🔋 < 7\n  WAIT\nEND\na = 🔋');
    expect(parse(text).program).toEqual(program);
  });

  it('says why a line does not read, and what about', () => {
    const why = (t: string, kit?: ReturnType<typeof roverKit>) => {
      const r = parse(t, kit);
      return [r.error, r.why, r.word];
    };
    expect(why('FWD\nWHILE a < 4\nFWD')).toEqual([1, 'open', 'WHILE']);
    expect(why('FWD\nEND')).toEqual([1, 'end', 'END']);
    expect(why('JUMPY')).toEqual([0, 'word', 'JUMPY']);
    expect(why('FWD 3')).toEqual([0, 'count', 'FWD']);
    expect(why('SET a lots')).toEqual([0, 'value', 'lots']);
    expect(why('LOOK', roverKit([]))).toEqual([0, 'kit', 'LOOK']);
    expect(parse('FWD').why).toBeUndefined();
  });

  it('reads labels with names of their own, matched as first written, and refuses a jump to none', () => {
    const { program, error } = parse('CALL @findIce; STOP\n@FindIce:\nDRL; RET');
    expect(error).toBe(-1);
    expect(program[0]).toEqual({ op: 'CALL', args: ['FindIce'] });
    expect(program[2]).toEqual({ op: 'LABEL', args: ['FindIce'] });
    expect(programText(program)).toContain('@FindIce:');
    expect(parse('@go_on; FWD; JMP @GO_ON').program[2].args).toEqual(['go_on']);
    const r = parse('FWD; JMP @nowhere; @there');
    expect([r.error, r.why, r.word]).toEqual([1, 'label', '@nowhere']);
    // (one word, a letter first, 16 at most)
    expect(parse('@2go').error).toBe(0);
    expect(parse(`@${'a'.repeat(17)}`).error).toBe(0);
  });

  it('costs nothing for comments, and a Jump for a Call or Return', () => {
    const { program } = parse('# one\nFWD # two\n# three\nCALL @A\n@A:\nRET');
    expect(size(program)).toBe(3);
    expect(program.map((_, i) => linePower(program, i))).toEqual([0, SPEC.FWD.power, 0, 0, SPEC.JMP.power, 0, SPEC.JMP.power]);
    for (const o of ['CALL', 'RET'] as const) expect([SPEC[o].power, SPEC[o].secs]).toEqual([SPEC.JMP.power, SPEC.JMP.secs]);
    const { m, lines } = run(program);
    expect(lines).toEqual([1, 4, 6]);
    expect(m.cycles).toBe(3);
    expect(m.secs).toBeCloseTo(SPEC.FWD.secs + 2 * SPEC.JMP.secs);
  });

  it('keeps Call and Return to where labels are, comments everywhere, and none of them on a key', () => {
    for (const o of TEXT_ONLY) expect(KEYS.includes(o), o).toBe(false);
    expect(parse('# hi; FWD', kitOf(12)).error).toBe(-1);
    expect(parse('FWD; CALL @A', kitOf(13)).error).toBe(1);
    expect(parse('RET', kitOf(13)).error).toBe(0);
    expect(parse('CALL @A; RET; @A; RET', kitOf(3)).error).toBe(-1);
    expect(kitHas(roverKit([]), 'CALL')).toBe(false);
    expect(kitHas(roverKit([]), 'NOTE')).toBe(true);
    expect(kitHas(roverKit([12, 13, 3]), 'RET')).toBe(true);
  });
});

describe('rover test yard', () => {
  it('has a reference solution that passes every test of every level, within its limit', () => {
    for (const l of LEVELS) {
      const r = parse(GOOD[l.id] ?? '', kitOf(l.id));
      expect(r.error, `level ${l.id}`).toBe(-1);
      expect(fits(l, r.program), `level ${l.id} size`).toBe(true);
      const why = l.tests.map((t) => runTest(l, t, r.program).m.why || 'ok');
      expect(why, `level ${l.id}`).toEqual(l.tests.map(() => 'ok'));
    }
  });

  it('fails the hard-coded and careless ones', () => {
    for (const [id, list] of Object.entries(BAD)) {
      const l = levelById(Number(id))!;
      for (const text of list) {
        const r = parse(text, kitOf(l.id));
        const passes = r.error < 0 && fits(l, r.program) && judge(l, r.program).pass.every(Boolean);
        expect(passes, `level ${id}: ${text}`).toBe(false);
      }
    }
  });

  it('builds a blueprint from any side facing any of its tiles; elsewhere sets the crate down, packed (B1)', () => {
    const l = levelById(21)!,
      t = l.tests[0];
    const run = (text: string) => runTest(l, t, parse(text, kitOf(21)).program);
    // (from the west, the north and the east, facing different tiles of it)
    for (const text of [
      'GRAB; RGT; FWD; FWD; LFT; FWD; FWD; FWD; DROP',
      'GRAB; FWD; FWD; FWD; FWD; FWD; RGT; FWD; DROP',
      'GRAB; FWD; FWD; FWD; FWD; FWD; FWD; RGT; FWD; FWD; FWD; RGT; DROP',
      'GRAB; RGT; FWD; FWD; FWD; LFT; FWD; FWD; FWD; DROP',
    ]) {
      const r = run(text);
      expect(r.m.end, text).toBe('pass');
      expect(r.placed, text).toEqual([t.plans![0]]);
    }
    // (set down short of it: a crate on the tile ahead, picked up again)
    const short = run('GRAB; FWD; FWD; DROP');
    expect(short.m.end).toBe('fail');
    expect([...short.dropped.keys()]).toEqual([tileAt(t, 4, 1)]);
    expect(short.placed).toEqual([]);
    const again = run('GRAB; FWD; FWD; DROP; GRAB; RGT; FWD; FWD; LFT; FWD; DROP');
    expect(again.m.end).toBe('pass');
    expect(again.dropped.size).toBe(0);
    // (standing on the blueprint, facing another of its tiles: no room)
    const on = run('GRAB; RGT; FWD; FWD; LFT; FWD; FWD; FWD; FWD; DROP');
    expect(on.m.why).toBe('blocked');
    // (a crate of another footprint: not for this blueprint, a safe stop)
    const other: YardTest = { ...t, crates: new Map([[tileAt(t, 2, 1), [3, 2]]]) };
    const wrong = runTest(l, other, parse(GOOD[21], kitOf(21)).program);
    expect([wrong.m.end, wrong.m.why]).toEqual(['fail', 'wrong']);
    expect(wrong.carry).toEqual([3, 2]);
  });

  it('has tests that differ within a level', () => {
    for (const l of LEVELS) {
      const keys = l.tests.map((t) =>
        JSON.stringify([t.start, [...t.rocks], [...t.sand], t.marks, t.marks.map((i) => t.ice[i]), t.flag, t.regs, t.cap, t.sun]),
      );
      expect(new Set(keys).size, `level ${l.id}`).toBe(l.tests.length);
    }
  });

  it('has a name in the copy for every instruction', () => {
    expect(Object.keys(copy.roverYard.ops).sort()).toEqual([...OPS].sort());
  });

  it("takes each level's name, goal and tip from the copy", () => {
    const words = Object.values(copy.roverYard.levels);
    expect(words).toHaveLength(LEVELS.length);
    LEVELS.forEach((l, k) => expect([l.name, l.text, l.tip]).toEqual([words[k].name, words[k].goal, words[k].tip]));
  });

  it('B2 can be done without a loop (Dec 21, the user: it teaches Lay cable, even before Jump)', () => {
    const l = levelById(22)!;
    const r = parse(Array(6).fill('FWD; CABLE').join('; '), kitOf(22));
    expect(r.error).toBe(-1);
    expect(fits(l, r.program)).toBe(true);
    expect(l.tests.map((t) => runTest(l, t, r.program).m.why || 'ok')).toEqual(l.tests.map(() => 'ok'));
  });

  it('B3 can be done by hand: one fixed row', () => {
    const l = levelById(23)!;
    expect(l.tests.length).toBe(1);
    const t = l.tests[0],
      ops: string[] = [];
    for (let x = 1; x < t.w; x++) {
      const i = tileAt(t, x, 1);
      if (t.rocks.has(i)) ops.push('SMASH');
      else if (t.sand.has(i)) ops.push('FILL');
      ops.push('FWD');
    }
    const r = parse(ops.join('; '), kitOf(23));
    expect(r.error).toBe(-1);
    expect(runTest(l, t, r.program).m.why || 'ok').toBe('ok');
  });

  it('cannot be done with a row of FWDs where a loop is meant', () => {
    // Long drive: its limit is well under the drive
    for (const id of [3]) {
      const l = levelById(id)!;
      expect(l.max).toBeLessThan(l.tests[0].w - 1);
    }
  });

  it('checks a solution as the server does', () => {
    const none = (): boolean => false;
    const first = LEVELS[0].id;
    expect(checkSolution(first, GOOD[first], none)).not.toBeNull();
    expect(checkSolution(13, GOOD[13], none)).toBeNull(); // (not open yet)
    // (solved: the levels up to the n-th)
    const upTo = (n: number) => (id: number) => (levelById(id)?.n ?? 99) <= n;
    expect(checkSolution(4, GOOD[4], upTo(3))?.size).toBe(4);
    expect(checkSolution(4, BAD[4][0], upTo(3))).toBeNull();
    expect(checkSolution(4, 'FWD; LOOK', upTo(3))).toBeNull(); // (not in the kit)
    expect(checkSolution(3, 'FWD; FWD; FWD; JMP @A; @A', upTo(2))).toBeNull(); // (over the limit)
    expect(checkSolution(99, GOOD[first], upTo(99))).toBeNull();
    // (a program kept from when there was a SCAN is no solution, and no error)
    expect(checkSolution(12, 'FWD; FWD; SCAN; FWD; FWD; SCAN', none)).toBeNull();
    expect(levelOpen(first, none)).toBe(true);
  });

  it('keeps the first solve and the program behind each best score', () => {
    const r = (program: string, n: number, cycles: number, power: number, at: number) => ({ program, size: n, cycles, power, at });
    let k = keepSolve(undefined, r('a', 9, 40, 300, 1));
    k = keepSolve(k, r('b', 7, 50, 300, 2));
    k = keepSolve(k, r('c', 7, 30, 200, 3));
    expect(k.first.program).toBe('a');
    // (of equals, the earliest stays)
    expect([k.size.program, k.cycles.program, k.power.program, k.count]).toEqual(['b', 'c', 'c', 3]);
  });

  it('keeps the best of each score', () => {
    const b = better(undefined, { pass: [true], size: 9, cycles: 40, power: 300 }, 'x', 1000);
    // (the time it was first solved stays)
    expect(better(b, { pass: [true], size: 7, cycles: 50, power: 200 }, 'y', 2000)).toEqual({ size: 7, cycles: 40, power: 200, program: 'y', at: 1000 });
    expect(better({ size: 9, cycles: 40, power: 300, program: 'x' }, { pass: [true], size: 9, cycles: 9, power: 9 }, 'y', 2000).at).toBeUndefined();
    expect(topLevel(undefined)).toBe(0);
    expect(topLevel({ 12: b, 13: b, 11: b })).toBe(11);
    expect(topLevel({ 12: b })).toBe(1);
  });

  it("unlocks the solved levels' instructions for the rover", () => {
    const kit = firmware([12, 13, 6]);
    expect([...kit.ops].sort()).toEqual(['DRL', 'FWD', 'IF', 'LFT', 'LOOK', 'PIC', 'RGT']);
    expect([...kit.regs].sort()).toEqual(['L']);
    // (H comes with Heading, just before Coordinates)
    expect(readable(14)).toEqual(['a', 'b', 'c', 'H', 'L']);
    expect(readable(7)).toEqual(['a', 'b', 'c', 'X', 'Y', 'H', 'L']);
    // (reading D comes with Shallow ice)
    expect(readable(9)).toEqual(['a', 'b', 'c', 'X', 'Y', 'H', 'L', 'D']);
    // (no Wait: Battery, the level that had it, was dropped Dec 21)
    expect(firmware(LEVELS.map((l) => l.id)).ops.size).toBe(16);
  });

  it('keeps the solves and unlocks of before If and While (Dec 19): Count unlocks While, and Jump if in the text', () => {
    const upTo = (n: number) => (id: number) => (levelById(id)?.n ?? 99) <= n;
    for (const [id, text] of Object.entries(OLD)) {
      const l = levelById(Number(id))!;
      expect(checkSolution(l.id, text, upTo(l.n - 1)), `level ${id}`).not.toBeNull();
    }
    // (a mayor who solved Count when it added Jump if: their rover has While, and Jump if still reads)
    const kit = roverKit([12, 13, 3, 4]);
    expect(kit.ops.has('WHILE')).toBe(true);
    expect(kit.ops.has('IF')).toBe(false);
    expect(kitHas(kit, 'JMPIF') && kitHas(kit, 'END') && kitHas(kit, 'LABEL')).toBe(true);
    expect(parse(OLD[4], kit).error).toBe(-1);
    expect(parse(OLD[11], roverKit(LEVELS.map((l) => l.id))).error).toBe(-1);
    expect(kitHas(roverKit([12, 13]), 'JMPIF')).toBe(false);
    expect([unlockedBy('WHILE'), unlockedBy('IF'), unlockedBy('JMPIF'), unlockedBy('END')]).toEqual([4, 6, 0, 0]);
  });

  it('keeps solves of levels no longer there, and counts them for nothing', () => {
    // (Drive and Drill were levels 1 and 2 until Dec 19)
    const b = { size: 9, cycles: 9, power: 100, program: 'FWD' };
    const old = { 1: b, 2: b };
    expect(levelById(1)).toBeUndefined();
    expect(levelById(2)).toBeUndefined();
    expect(topLevel(old)).toBe(0);
    expect(firmware(Object.keys(old).map(Number)).ops.size).toBe(0);
    const has = (id: number): boolean => Object.hasOwn(old, id);
    const track = LEVELS.filter((l) => !l.base);
    expect(track.filter((l) => levelOpen(l.id, has)).map((l) => l.n)).toEqual([1]);
    expect(checkSolution(1, 'FWD', has)).toBeNull();
    // (with level 3 kept from before, it's still solved, and 4 opens; 2 is still to do, open as one it's past)
    const later = (id: number): boolean => has(id) || id === 3;
    expect(track.filter((l) => levelOpen(l.id, later)).map((l) => l.n)).toEqual([1, 2, 3, 4]);
  });

  it('puts Heading in before Coordinates without locking what was solved after it (Dec 20)', () => {
    const before = [12, 13, 3, 4, 5, 6, 7, 8, 9];
    const has = (id: number): boolean => before.includes(id);
    const open = LEVELS.filter((l) => !l.base && levelOpen(l.id, has)).map((l) => l.id);
    // (every level solved before is still open, Heading is open to play, and the next unsolved one too)
    expect(open).toEqual([12, 13, 3, 4, 5, 6, 14, 7, 8, 9, 11]);
    expect(levelById(14)!.n).toBe(levelById(7)!.n - 1);
    // (a solve kept is still a solve: its scores replayed against the same tests)
    expect(checkSolution(7, GOOD[7], has)).not.toBeNull();
    // (H only from Heading)
    expect(roverKit(before).regs.has('H')).toBe(false);
    expect(roverKit([...before, 14]).regs.has('H')).toBe(true);
  });

  it('numbers the levels in order, and never reuses an id', () => {
    expect(LEVELS.map((l) => l.n)).toEqual(LEVELS.map((_, k) => k + 1));
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
    expect(LEVELS.some((l) => l.id === 1 || l.id === 2)).toBe(false);
  });

  it('unlocks every instruction from a level, or has it on every rover', () => {
    // (every rover drives, turns, drills and takes photos without the yard)
    expect(['FWD', 'LFT', 'RGT', 'DRL', 'PIC'].every((o) => roverKit([]).ops.has(o as never))).toBe(true);
    for (const o of KEYS) {
      // (no level has Wait since Battery was dropped, Dec 21: the rover charges itself)
      if ((o as string) === 'LAND' || o === 'WAIT' || ROVER_BASE.includes(o)) continue;
      expect(unlockedBy(o), o).toBeGreaterThan(0);
    }
    // (End and Jump if come with If and While)
    const all = roverKit(LEVELS.map((l) => l.id));
    for (const o of OPS) if (o !== 'LAND' && o !== 'WAIT' && !ACTS.includes(o)) expect(kitHas(all, o), o).toBe(true);
    // (the arm: never the survey rover's, a base rover's in place of its sensors; the clean-up: the survey rover's once
    // B3 is solved (Dec 21), and every base rover's then or once cargo is down)
    for (const o of ACTS) expect(all.ops.has(o), o).toBe(CLEAN_OPS.includes(o));
    for (const o of ACTS) expect(machineKit([], true).ops.has(o), o).toBe(true);
    expect(machineKit([], false).ops.has('SMASH')).toBe(false);
    for (const o of ['GRAB', 'DROP', 'CABLE'] as const) expect(machineKit([], false).ops.has(o), o).toBe(true);
    const every = LEVELS.map((l) => l.id);
    for (const o of ['DRL', 'PIC', 'AIR'] as const) {
      expect(all.ops.has(o), o).toBe(true);
      expect(machineKit(every, true).ops.has(o), o).toBe(false);
    }
  });

  it('gives the clean-up to every machine once B3 is solved, before or after the first cargo', () => {
    const b3 = BASE_LEVELS[2].id,
      upTo = (n: number) => BASE_LEVELS.slice(0, n).map((l) => l.id);
    expect(b3).toBe(23);
    for (const solved of [[], [3, 4, 5], upTo(2)]) {
      for (const o of CLEAN_OPS) {
        expect(roverKit(solved).ops.has(o), `${o} ${solved}`).toBe(false);
        expect(machineKit(solved, false).ops.has(o), `${o} ${solved}`).toBe(false);
        expect(machineKit(solved, true).ops.has(o), `${o} ${solved} cargo down`).toBe(true);
      }
    }
    for (const solved of [[b3], upTo(3), [3, b3]]) {
      const k = roverKit(solved);
      for (const o of CLEAN_OPS) {
        expect(k.ops.has(o), `${o} ${solved}`).toBe(true);
        for (const clean of [false, true]) expect(machineKit(solved, clean).ops.has(o)).toBe(true);
      }
      // (the arm stays the base rovers')
      for (const o of ACTS) if (!CLEAN_OPS.includes(o)) expect(k.ops.has(o), o).toBe(false);
      expect(machineKit(solved, false).ops.has('GRAB')).toBe(true);
      expect(parse('SMASH; FILL', k).error).toBe(-1);
    }
    expect(parse('SMASH', roverKit(upTo(2))).error).toBe(0);
  });

  it('has the base levels as their own track: open once the city can build on Mars, unlocking nothing, never on the roof', () => {
    const none = (): boolean => false;
    expect(BASE_LEVELS.map((l) => l.id)).toEqual([21, 22, 23]);
    expect(BASE_LEVELS.map((l) => l.label)).toEqual(['B1', 'B2', 'B3']);
    expect(LEVELS.filter((l) => !l.base).every((l) => l.label === String(l.n))).toBe(true);
    expect(LEVELS.filter((l) => levelOpen(l.id, none)).map((l) => l.id)).toEqual([LEVELS[0].id]);
    expect(LEVELS.filter((l) => levelOpen(l.id, none, true)).map((l) => l.id)).toEqual([LEVELS[0].id, 21]);
    // (one solved before the lock: open as before)
    expect(BASE_LEVELS.map((l) => levelOpen(l.id, (id) => id === 21))).toEqual([true, true, false]);
    expect(BASE_LEVELS.map((l) => levelOpen(l.id, (id) => id === 21, true))).toEqual([true, true, false]);
    expect(firmware([21, 22, 23]).ops.size).toBe(0);
    expect(topLevel({ 23: { size: 1, cycles: 1, power: 1, program: 'GRAB' } })).toBe(0);
    expect(kitOf(21).ops.has('GRAB')).toBe(true);
    expect(kitOf(21).ops.has('WHILE')).toBe(false);
  });

  it('lets a base level use what its mayor has unlocked, and no other level', () => {
    const text = 'WHILE L = 0; FWD; CABLE; LOOK; END',
      done =
        (...ids: number[]) =>
        (id: number) =>
          ids.includes(id);
    expect(parse(text, kitOf(22)).error).toBeGreaterThanOrEqual(0);
    expect(parse(text, kitOf(22, [4, 6])).error).toBe(-1);
    expect(readable(22, [6])).toContain('L');
    // (B2 with a While: refused till its level is solved)
    const loop = 'SET a 6; WHILE a > 0; FWD; CABLE; DEC a; END';
    expect(checkSolution(22, loop, done(21), true)).toBeNull();
    expect(checkSolution(22, loop, done(21, 4, 5), true)).not.toBeNull();
    const best = { size: 1, cycles: 1, power: 1, program: '' };
    expect(solveInto({ 21: best, 4: best, 5: best }, 22, loop, 1, true)?.program).toContain('WHILE');
    expect(kitOf(12, [4, 6])).toEqual(kitOf(12));
  });

  it("splits the overview into what every rover has and the rest, from the levels' kits", () => {
    const { basic, advanced, build } = levelGroups(ROVER_BASE);
    expect([...basic, ...advanced, ...build].map((l) => l.n).sort((a, b) => a - b)).toEqual(LEVELS.map((l) => l.n));
    expect(basic.length).toBeGreaterThan(0);
    expect(advanced.length).toBeGreaterThan(0);
    for (const l of basic) expect(l.adds.every((o) => ROVER_BASE.includes(o)) && !l.reads.length, `level ${l.id}`).toBe(true);
    // (each advanced level is played with something the rover doesn't have from the start)
    for (const l of advanced) {
      const kit = kitOf(l.id);
      expect(kit.regs.size > 0 || [...kit.ops].some((o) => !ROVER_BASE.includes(o)), `level ${l.id}`).toBe(true);
    }
    // (with every instruction in the base, every level is basic but those that read sensors)
    expect(levelGroups(OPS).advanced.every((l) => kitOf(l.id).regs.size > 0)).toBe(true);
  });
});
