import { describe, expect, it } from 'vitest';
import { AHEAD, MAX_LINES, OPS, boot, parse, programText, size, step, type Ground } from '../src/rovervm.ts';
import { copy } from '../src/copy/index.ts';
import { LEVELS, better, checkSolution, firmware, fits, judge, kitOf, levelGroups, levelOpen, readable, runTest, topLevel } from '../src/roveryard.ts';
import { ROVER_BASE } from '../src/marsrover.ts';

/** A reference solution for every level (the prototype's for 1 to 9). */
export const GOOD: Record<number, string> = {
  1: 'FWD; FWD; LFT; FWD; FWD; RGT; FWD; FWD; FWD',
  2: 'FWD; FWD; DRL; FWD; FWD; DRL; RGT; FWD; FWD; DRL',
  3: '@A; FWD; JMP @A',
  4: '@A; FWD; DEC a; JMPIF a > 0 @A; DRL',
  5: '@A; SET b 0; @B; FWD; INC b; JMPIF b < a @B; DRL; JMP @A',
  6: '@A; LOOK; JMPIF L ≠ 0 @B; FWD; JMP @A; @B; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; JMP @A',
  7: '@A; JMPIF X = a @B; JMPIF X < a @C; BCK; JMP @A; @C; FWD; JMP @A; @B; LFT; @D; JMPIF Y > b @E; BCK; JMP @D; @E; FWD; JMP @D',
  8: 'SET c a; ADD c 3; FWD; @A; DRL; JMPIF X = c @C; FWD; JMP @A; @C; RGT; FWD; LFT; @B; BCK; JMPIF X > a @B; JMP @A',
  9: 'FWD; DRL; SET b D; SET c X; @A; FWD; DRL; JMPIF D > b @B; SET b D; SET c X; @B; JMPIF X < 9 @A; @C; JMPIF X = c @D; BCK; JMP @C; @D',
  10: '@A; JMPIF P > 11 @B; WAIT; JMP @A; @B; FWD; JMP @A',
  11:
    'ADD a X; ADD b Y; @A; JMPIF P > 75 @B; WAIT; JMP @A; @B; JMPIF X = a @D; LOOK; JMPIF L ≠ 0 @C; FWD; JMP @A; ' +
    '@C; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; JMP @A; @D; RGT; @E; JMPIF Y = b @F; FWD; JMP @E; @F; DRL',
};
/** Programs that must not pass: hard-coded for one test, or wrong in some other plain way. */
const BAD: Record<number, string[]> = {
  4: ['FWD; FWD; FWD; FWD; DRL', '@A; FWD; JMPIF a > 0 @A; DRL'],
  5: ['@A; FWD; FWD; FWD; DRL; JMP @A', '@A; FWD; DRL; JMP @A'],
  6: ['@A; LOOK; JMPIF L = 1 @B; FWD; JMP @A; @B; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; JMP @A', '@A; FWD; JMP @A'],
  7: ['@A; JMPIF X = a @B; FWD; JMP @A; @B; LFT; @D; JMPIF Y > b @E; BCK; JMP @D; @E; FWD; JMP @D'],
  8: ['FWD; @A; DRL; JMPIF X = 5 @C; FWD; JMP @A; @C; RGT; FWD; LFT; @B; BCK; JMPIF X > 2 @B; JMP @A'],
  // stops at the first shallow one; ends on the last mark; goes back to the first; drills but doesn't end there
  9: [
    'FWD; @A; DRL; JMPIF D < 200 @D; FWD; JMP @A; @D',
    'FWD; @A; DRL; JMPIF X = 9 @D; FWD; JMP @A; @D',
    'FWD; DRL; @A; FWD; DRL; JMPIF X < 9 @A; @B; BCK; JMPIF X > 2 @B',
    'FWD; DRL; SET b D; SET c X; @A; FWD; DRL; JMPIF D > b @B; SET b D; SET c X; @B; JMPIF X < 9 @A; @C; JMPIF X = c @D; BCK; JMP @C; @D; FWD',
  ],
  // no battery care; waits too little (the JMPIF's own power); waits a fixed number of times
  10: ['@A; FWD; JMP @A', '@A; JMPIF P > 9 @B; WAIT; JMP @A; @B; FWD; JMP @A', '@A; FWD; FWD; WAIT; WAIT; WAIT; JMP @A'],
  11: [
    // never looks
    'ADD a X; ADD b Y; @A; JMPIF P > 75 @B; WAIT; JMP @A; @B; JMPIF X = a @D; FWD; JMP @A; @D; RGT; @E; JMPIF Y = b @F; FWD; JMP @E; @F; DRL',
    // never waits
    'ADD a X; ADD b Y; @A; JMPIF X = a @D; LOOK; JMPIF L ≠ 0 @C; FWD; JMP @A; @C; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; JMP @A; @D; RGT; @E; JMPIF Y = b @F; FWD; JMP @E; @F; DRL',
    // the first test's numbers
    'SET a 17; SET b 4; @A; JMPIF P > 75 @B; WAIT; JMP @A; @B; JMPIF X = a @D; LOOK; JMPIF L ≠ 0 @C; FWD; JMP @A; @C; LFT; FWD; RGT; FWD; FWD; RGT; FWD; LFT; JMP @A; @D; RGT; @E; JMPIF Y = b @F; FWD; JMP @E; @F; DRL',
  ],
};

describe('rover machine', () => {
  const open: Ground = { at: (x, y) => (x < 0 || y < 0 || x > 9 || y > 9 ? AHEAD.edge : AHEAD.clear), ice: () => 100, sun: () => 7 };

  it('reads and writes listings', () => {
    const { program, error } = parse('fwd\n@a:\nJMPIF a != 3 @A; set B x');
    expect(error).toBe(-1);
    expect(programText(program)).toBe('FWD\n@A:\nJMPIF a ≠ 3 @A\nSET b X');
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
    expect(parse('@A', kitOf(2)).error).toBe(0); // (labels come with the jumps)
  });

  it('drives, turns, and stops at the edge', () => {
    const { program } = parse('LFT; FWD');
    const m = boot({ x: 0, y: 0, dir: 1 }, {}, 100);
    expect(step(program, m, open)?.to.dir).toBe(0);
    step(program, m, open);
    expect(m.end).toBe('fail');
    expect(m.why).toBe('edge');
    expect(m.used).toBe(13);
    expect(m.regs.P).toBe(87);
  });

  it('runs on a battery that WAIT charges, and ends a loop that never does', () => {
    const { program } = parse('FWD; WAIT; @A; WAIT; JMP @A');
    const m = boot({ x: 0, y: 0, dir: 1 }, {}, 20);
    step(program, m, open);
    expect(m.regs.P).toBe(10);
    step(program, m, open);
    expect(m.regs.P).toBe(17);
    step(program, m, open);
    expect(m.regs.P).toBe(20); // (full)
    while (!m.end) step(program, m, open);
    expect(m.why).toBe('time');
    // out of power: the instruction isn't run
    const n = boot({ x: 0, y: 0, dir: 1 }, {}, 15);
    const p2 = parse('FWD; FWD').program;
    step(p2, n, open);
    expect(step(p2, n, open)).toBeNull();
    expect([n.why, n.pose.x, n.regs.P, n.whyN]).toEqual(['power', 1, 5, 5]);
  });

  it('takes Mars time', () => {
    const m = boot({ x: 0, y: 0, dir: 1 }, {}, 100);
    const { program } = parse('FWD; RGT; DRL');
    while (!m.end) step(program, m, open);
    expect(m.secs).toBe(120 + 20 + 180);
    expect(m.regs.D).toBe(100);
  });
});

describe('rover test yard', () => {
  it('has a reference solution that passes every test of every level, within its limit', () => {
    for (const l of LEVELS) {
      const r = parse(GOOD[l.id], kitOf(l.id));
      expect(r.error, `level ${l.id}`).toBe(-1);
      expect(fits(l, r.program), `level ${l.id} size`).toBe(true);
      const why = l.tests.map((t) => runTest(l, t, r.program).m.why || 'ok');
      expect(why, `level ${l.id}`).toEqual(l.tests.map(() => 'ok'));
    }
  });

  it('fails the hard-coded and careless ones', () => {
    for (const [id, list] of Object.entries(BAD)) {
      const l = LEVELS[Number(id) - 1];
      for (const text of list) {
        const r = parse(text, kitOf(l.id));
        const passes = r.error < 0 && fits(l, r.program) && judge(l, r.program).pass.every(Boolean);
        expect(passes, `level ${id}: ${text}`).toBe(false);
      }
    }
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

  it('cannot be done with a row of FWDs where a loop is meant', () => {
    // Long drive and Battery: their limits are well under the drive
    for (const id of [3, 10]) {
      const l = LEVELS[id - 1];
      expect(l.max).toBeLessThan(l.tests[0].w - 1);
    }
  });

  it('checks a solution as the server does', () => {
    const none = (): boolean => false;
    expect(checkSolution(1, GOOD[1], none)).not.toBeNull();
    expect(checkSolution(2, GOOD[2], none)).toBeNull(); // (not open yet)
    const upTo = (n: number) => (id: number) => id <= n;
    expect(checkSolution(4, GOOD[4], upTo(3))?.size).toBe(4);
    expect(checkSolution(4, BAD[4][0], upTo(3))).toBeNull();
    expect(checkSolution(4, 'FWD; LOOK', upTo(3))).toBeNull(); // (not in the kit)
    expect(checkSolution(3, 'FWD; FWD; FWD; JMP @A; @A', upTo(2))).toBeNull(); // (over the limit)
    expect(checkSolution(99, GOOD[1], upTo(99))).toBeNull();
    // (a program kept from when there was a SCAN is no solution, and no error)
    expect(checkSolution(2, 'FWD; FWD; SCAN; FWD; FWD; SCAN; RGT; FWD; FWD; SCAN', upTo(1))).toBeNull();
    expect(levelOpen(1, none)).toBe(true);
  });

  it('keeps the best of each score', () => {
    const b = better(undefined, { pass: [true], size: 9, cycles: 40, power: 300 }, 'x', 1000);
    // (the time it was first solved stays)
    expect(better(b, { pass: [true], size: 7, cycles: 50, power: 200 }, 'y', 2000)).toEqual({ size: 7, cycles: 40, power: 200, program: 'y', at: 1000 });
    expect(better({ size: 9, cycles: 40, power: 300, program: 'x' }, { pass: [true], size: 9, cycles: 9, power: 9 }, 'y', 2000).at).toBeUndefined();
    expect(topLevel(undefined)).toBe(0);
    expect(topLevel({ 1: b, 2: b, 10: b })).toBe(10);
  });

  it("unlocks the solved levels' instructions for the rover", () => {
    const kit = firmware([1, 2, 6]);
    expect([...kit.ops].sort()).toEqual(['DRL', 'FWD', 'LFT', 'LOOK', 'RGT']);
    expect([...kit.regs].sort()).toEqual(['L']);
    expect(readable(7)).toEqual(['a', 'b', 'c', 'X', 'Y', 'L']);
    // (reading D comes with Shallow ice)
    expect(readable(9)).toEqual(['a', 'b', 'c', 'X', 'Y', 'L', 'D']);
    expect(firmware(LEVELS.map((l) => l.id)).ops.size).toBe(15);
  });

  it("splits the overview into what every rover has and the rest, from the levels' kits", () => {
    const { basic, advanced } = levelGroups(ROVER_BASE);
    expect([...basic, ...advanced].map((l) => l.id).sort((a, b) => a - b)).toEqual(LEVELS.map((l) => l.id));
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
