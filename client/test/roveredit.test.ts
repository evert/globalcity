// The listing's edits (roveredit.ts): If and While blocks stay whole whatever is added, taken out or moved.
import { describe, expect, it } from 'vitest';
import { blocks, parse, programText, type Program } from '@globalcity/shared';
import { insertLine, moved, nudged, removeLine, spanOf } from '../src/roveredit.ts';

const P = (text: string): Program => parse(text).program;
const T = (p: Program): string => programText(p).replace(/\n */g, '; ');

describe('rover listing edits', () => {
  it('adds an If or While with its End, its condition a register against a number', () => {
    const p = P('FWD');
    expect(insertLine(p, 'WHILE', 1)).toBe(1);
    expect(T(p)).toBe('FWD; WHILE a > 0; END');
    insertLine(p, 'IF', 2);
    expect(T(p)).toBe('FWD; WHILE a > 0; IF a > 0; END; END');
    insertLine(p, 'LFT', 3);
    expect(T(p)).toBe('FWD; WHILE a > 0; IF a > 0; LFT; END; END');
    expect(blocks(p).error).toBe(-1);
  });

  it('takes out an If or While with its End, and keeps what was in it', () => {
    const p = P('WHILE a > 0; FWD; IF L = 0; LFT; END; END; RGT');
    expect(removeLine(p, 2, 6)).toBe(4);
    expect(T(p)).toBe('WHILE a > 0; FWD; LFT; END; RGT');
    // (its End: the same)
    expect(removeLine(p, 3, 1)).toBe(0); // (FWD stays picked)
    expect(T(p)).toBe('FWD; LFT; RGT');
    removeLine(p, 0, 0);
    expect(T(p)).toBe('LFT; RGT');
  });

  it('moves an If or While with its block, an End alone, and never so that a block is left open', () => {
    const p = P('FWD; WHILE a > 0; LFT; END; RGT');
    expect(spanOf(p, 1)).toEqual([1, 3]);
    expect(spanOf(p, 3)).toEqual([3, 3]);
    // (the block down past RGT)
    expect(T(moved(p, 1, 5)!.program)).toBe('FWD; RGT; WHILE a > 0; LFT; END');
    expect(moved(p, 1, 5)!.at).toBe(2);
    // (into itself, or where it is: no)
    expect(moved(p, 1, 3)).toBeNull();
    expect(moved(p, 1, 1)).toBeNull();
    // (its End down: RGT comes into the block; above its While: no)
    expect(T(moved(p, 3, 5)!.program)).toBe('FWD; WHILE a > 0; LFT; RGT; END');
    expect(moved(p, 3, 1)).toBeNull();
    // (a line into the block)
    expect(T(moved(p, 0, 3)!.program)).toBe('WHILE a > 0; LFT; FWD; END; RGT');
  });

  it('nudges a line a step, a block past what is next to it, an End past a whole block', () => {
    const p = P('WHILE a > 0; FWD; END; IF L = 0; LFT; END');
    expect(T(nudged(p, 0, 1)!.program)).toBe('IF L = 0; WHILE a > 0; FWD; END; LFT; END');
    expect(nudged(p, 0, -1)).toBeNull();
    // (the While's End down: past the whole If, which comes into the While)
    expect(T(nudged(p, 2, 1)!.program)).toBe('WHILE a > 0; FWD; IF L = 0; LFT; END; END');
    // (and back up past it)
    const q = P('WHILE a > 0; FWD; IF L = 0; LFT; END; END');
    expect(T(nudged(q, 5, -1)!.program)).toBe('WHILE a > 0; FWD; END; IF L = 0; LFT; END');
    // (an End can't leave the block round it, nor pass its own If or While)
    expect(nudged(q, 4, 1)).toBeNull();
    expect(nudged(P('IF a = 0; END'), 1, -1)).toBeNull();
    expect(T(nudged(P('FWD; LFT'), 1, -1)!.program)).toBe('LFT; FWD');
  });

  it('moves and takes out comments, Calls and Returns as any line, the blocks kept whole', () => {
    const p = P('# start\nCALL @A\nRET\n@A:\nWHILE a > 0\n# inside\nDEC a\nEND\nRET');
    expect(spanOf(p, 0)).toEqual([0, 0]);
    // (a comment into a block and out of it again)
    const down = nudged(p, 3, 1)!;
    expect(T(down.program)).toBe('# start; CALL @A; RET; WHILE a > 0; @A:; # inside; a--; END; RET');
    const into = nudged(p, 5, -1)!;
    expect([into.at, T(into.program)]).toEqual([4, '# start; CALL @A; RET; @A:; # inside; WHILE a > 0; a--; END; RET']);
    expect(blocks(into.program).error).toBe(-1);
    const call = nudged(p, 1, -1)!;
    expect(T(call.program)).toBe('CALL @A; # start; RET; @A:; WHILE a > 0; # inside; a--; END; RET');
    // (taken out: a comment, a Call; the While still closes)
    const q = p.slice();
    expect(removeLine(q, 5, 6)).toBe(5);
    expect(removeLine(q, 1, 5)).toBe(4);
    expect(T(q)).toBe('# start; RET; @A:; WHILE a > 0; a--; END; RET');
    expect(blocks(q).error).toBe(-1);
    expect(parse(programText(q)).program).toEqual(q);
  });
});
