import { describe, it, expect } from 'vitest';
import { inSantaSeason, treesComeDown } from '../src/index.ts';

describe("Santa's season", () => {
  it('is December 20-26 anywhere on Earth', () => {
    const at = (iso: string) => inSantaSeason(Date.parse(iso));
    expect(at('2026-12-01T12:00:00Z'), 'early December').toBe(false);
    expect(at('2026-12-19T09:59:00Z'), 'not yet the 20th anywhere').toBe(false);
    expect(at('2026-12-19T10:00:00Z'), 'the 20th has begun at UTC+14').toBe(true);
    expect(at('2026-12-25T00:00:00Z')).toBe(true);
    expect(at('2026-12-27T11:59:00Z'), 'still the 26th at UTC-12').toBe(true);
    expect(at('2026-12-27T12:00:00Z'), 'the 26th is over everywhere').toBe(false);
    expect(at('2027-01-01T00:00:00Z')).toBe(false);
    expect(at('2027-06-01T00:00:00Z')).toBe(false);
  });
});

describe('the Christmas trees', () => {
  it('come down on January 3, and only in January', () => {
    const at = (iso: string) => treesComeDown(Date.parse(iso));
    expect(at('2026-12-31T23:59:00Z')).toBe(false);
    expect(at('2027-01-03T11:59:00Z'), 'still the 2nd at UTC-12').toBe(false);
    expect(at('2027-01-03T12:00:00Z'), 'the 3rd everywhere').toBe(true);
    expect(at('2027-01-31T12:00:00Z')).toBe(true);
    expect(at('2026-09-18T12:00:00Z'), 'a clock gone wrong').toBe(false);
  });
});
