// The game's texts stay in shared/src/copy, so their approvals can be tracked (tools/src/copy.ts).
import { describe, expect, it } from 'vitest';
import { allTexts, sameText, statusOf, strayTexts } from '../src/copy.ts';

describe('player texts', () => {
  it('are all in shared/src/copy', () => {
    expect(strayTexts(), 'move these to shared/src/copy').toEqual([]);
  });

  it('can be listed, each under its own name', () => {
    const texts = allTexts();
    expect(texts.length).toBeGreaterThan(1500);
    expect(new Set(texts.map((t) => t.key)).size).toBe(texts.length);
    for (const t of texts) expect(t.text, t.key).not.toMatch(/\[object|undefined|=>/);
  });

  it('need a pass again once they read differently', () => {
    const approved = { 'a.b.c': 'Costs {price}, {?n = 1: one lander | {n} landers}' };
    expect(statusOf({ key: 'a.b.c', text: approved['a.b.c'] }, approved)).toBe('approved');
    expect(statusOf({ key: 'a.b.c', text: 'Costs {cost}, {?k = 1: one lander | {k} landers}' }, approved)).toBe('approved'); // a value renamed
    expect(statusOf({ key: 'x.y.z', text: approved['a.b.c'] }, approved)).toBe('approved'); // moved
    expect(statusOf({ key: 'a.b.c', text: 'It costs {price}' }, approved)).toBe('changed');
    expect(statusOf({ key: 'x.y.z', text: 'It costs {price}' }, approved)).toBe('new');
    expect(sameText('{a} of {b}')).not.toBe(sameText('{b} of {b}'));
  });
});
