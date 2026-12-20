// Edits of the rover's program in its listing (roverlisting.ts), the yard's and the Mars panel's, that keep its If and
// While blocks whole: an If or While comes with its End, goes with it, and moves with its lines; an End moves alone,
// only where its block still closes. Pure: no DOM, so it can be tested (client/test/roveredit.test.ts).
import { LABELS, SPEC, blocks, programText, type Line, type Op, type Program } from '@globalcity/shared';

/** A new line for `op`, its operands filled in: a register for a comparison's left side, labels the last there. */
export function newLine(p: Program, op: Op): Line {
  const have = p.filter((l) => l.op === 'LABEL').map((l) => l.args[0]);
  const args = SPEC[op].args.map((kind) => {
    if (kind === 'reg') return 'a';
    if (kind === 'cmp') return '>';
    if (kind === 'val') return '0';
    if (kind === 'text') return '';
    if (op === 'LABEL') return LABELS.find((x) => !have.includes(x)) ?? 'A';
    return have[have.length - 1] ?? 'A';
  });
  if (SPEC[op].args[1] === 'cmp') args[0] = 'a';
  return { op, args };
}
/** Puts a new `op` before line `at` (an If or While with its End right after it); the line it put there. */
export function insertLine(p: Program, op: Op, at: number): number {
  p.splice(at, 0, newLine(p, op), ...(op === 'IF' || op === 'WHILE' ? [{ op: 'END' as Op, args: [] }] : []));
  return at;
}
/** The lines that go with line i when it moves: an If or While and all of its block, to its End; else just it. */
export function spanOf(p: Program, i: number): [number, number] {
  const m = blocks(p).match[i];
  return (p[i]?.op === 'IF' || p[i]?.op === 'WHILE') && m > i ? [i, m] : [i, i];
}
/** Takes out line i (an If or While, or its End: both, what was in it stays); `sel` after it. */
export function removeLine(p: Program, i: number, sel: number): number {
  if (i < 0 || i >= p.length) return sel;
  const m = blocks(p).match[i];
  const gone = (p[i].op === 'IF' || p[i].op === 'WHILE' || p[i].op === 'END') && m >= 0 ? [i, m].sort((a, b) => b - a) : [i];
  for (const g of gone) p.splice(g, 1);
  for (const g of gone) if (sel > g) sel--;
  return Math.min(sel, p.length - 1);
}
/** Line i (and what goes with it, spanOf) moved to before line `gap`: the program and where line i went; null where
 *  it doesn't move, or the blocks wouldn't close (an End above its If, or across another block's edge). */
export function moved(p: Program, i: number, gap: number): { program: Program; at: number } | null {
  if (i < 0 || i >= p.length || gap < 0 || gap > p.length) return null;
  const [s, e] = spanOf(p, i);
  if (gap >= s && gap <= e + 1) return null;
  const q = p.slice(),
    n = e - s + 1;
  const take = q.splice(s, n);
  const to = gap > s ? gap - n : gap;
  q.splice(to, 0, ...take);
  // (two Ends side by side swapped: the same program)
  if (blocks(q).error >= 0 || programText(q) === programText(p)) return null;
  return { program: q, at: to + (i - s) };
}
/** Line i a step up (-1) or down (1): past the line next to it, an If or While with its block. An End goes past a
 *  whole block in its way, which leaves its own or comes into it. */
export function nudged(p: Program, i: number, d: -1 | 1): { program: Program; at: number } | null {
  const [s, e] = spanOf(p, i);
  if (p[i]?.op === 'END') {
    const m = blocks(p).match,
      j = i + d;
    if (j < 0 || j >= p.length) return null;
    if (d < 0) return moved(p, i, p[j].op === 'END' && m[j] >= 0 ? m[j] : j);
    return moved(p, i, (p[j].op === 'IF' || p[j].op === 'WHILE') && m[j] > j ? m[j] + 1 : j + 1);
  }
  return d < 0 ? (s > 0 ? moved(p, i, s - 1) : null) : e + 1 < p.length ? moved(p, i, e + 2) : null;
}
