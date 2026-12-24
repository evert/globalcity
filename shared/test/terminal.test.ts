// The container terminal's quay (terminal.ts): to whichever side has water a ship can lie in, or none.
import { describe, it, expect } from 'vitest';
import {
  STACK_FRAMES,
  STACK_LEVELS,
  TERMINAL_H,
  GOODS,
  TERMINAL_W,
  cityHolds,
  stacksOf,
  terminalBerth,
  terminalKindAt,
  terminalRailRow,
} from '../src/index.ts';

const X = 20,
  Y = 20;
describe('the container terminal', () => {
  it('turns its quay to the water, and has none inland', () => {
    expect(terminalKindAt(X, Y, () => false)).toBe('terminal_inland');
    expect(terminalKindAt(X, Y, (_x, y) => y >= Y + TERMINAL_H)).toBe('terminal_s');
    expect(terminalKindAt(X, Y, (_x, y) => y < Y)).toBe('terminal_n');
    expect(terminalKindAt(X, Y, (x) => x >= X + TERMINAL_W)).toBe('terminal_e');
    expect(terminalKindAt(X, Y, (x) => x < X)).toBe('terminal_w');
    // a puddle, or a stream one tile wide, is no berth
    expect(terminalKindAt(X, Y, (x, y) => y >= Y + TERMINAL_H && x >= X && x < X + 3)).toBe('terminal_inland');
    expect(terminalKindAt(X, Y, (_x, y) => y === Y - 1)).toBe('terminal_inland');
    // a slanting shore will do: the ship lies further out than at a straight one
    const slant = (x: number, y: number): boolean => x >= X + TERMINAL_W && x - (X + TERMINAL_W) >= Math.floor((y - Y - 1) / 2);
    expect(terminalKindAt(X, Y, slant)).toBe('terminal_e');
    expect(terminalBerth('e', X, Y, slant)!.close).toBeLessThan(terminalBerth('e', X, Y, () => true)!.close);
  });
  it('lies its ship on open water, as near the quay\u2019s middle as there is', () => {
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const at = terminalBerth(side, X, Y, () => true)!;
      const inside = at.x >= X && at.x < X + TERMINAL_W && at.y >= Y && at.y < Y + TERMINAL_H;
      expect(inside, side).toBe(false);
      // it comes to lie half a tile off the quay, whichever side
      const off = { n: Y - at.y, s: at.y - Y - TERMINAL_H, e: at.x - X - TERMINAL_W, w: X - at.x }[side];
      expect(off - at.close, side).toBe(0.5);
    }
    const open = (x: number, y: number): boolean => y >= Y + TERMINAL_H && x >= X + 4;
    const at = terminalBerth('s', X, Y, open)!;
    expect(at.x).toBe(X + 6);
    expect(open(at.x, at.y)).toBe(true);
  });
  it('keeps its track off the quay', () => {
    expect(terminalRailRow('terminal_s')).toBe(0);
    for (const k of ['terminal_n', 'terminal_e', 'terminal_w', 'terminal_inland'] as const) expect(terminalRailRow(k)).toBe(TERMINAL_H - 1);
  });
  it('holds more, its stacks as high as what is there', () => {
    expect(cityHolds('he3', undefined)).toBeLessThan(cityHolds('he3', { terminal: 1 }));
    expect(stacksOf(undefined)).toBe(0);
    expect(stacksOf({ he3: 1 })).toBe(1);
    expect(stacksOf({ he3: GOODS.he3.terminalMax })).toBe(STACK_LEVELS - 1);
    expect(stacksOf({ steel: 1 }), 'no coils for a little').toBeLessThan(STACK_LEVELS);
    expect(stacksOf({ steel: GOODS.steel.terminalMax })).toBe(2 * STACK_LEVELS - 1);
    expect(stacksOf({ glass: GOODS.glass.terminalMax })).toBe(3 * STACK_LEVELS - 1);
    expect(stacksOf({ steel: GOODS.steel.terminalMax, glass: GOODS.glass.terminalMax })).toBe(STACK_FRAMES - 1);
  });
});
