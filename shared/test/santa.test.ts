import { describe, it, expect } from 'vitest';
import { inSantaSeason } from '../src/index.ts';

describe("Santa's season", () => {
  it('is December 20-31 anywhere on Earth', () => {
    const at = (iso: string) => inSantaSeason(Date.parse(iso));
    expect(at('2026-12-01T12:00:00Z'), 'early December').toBe(false);
    expect(at('2026-12-19T09:59:00Z'), 'not yet the 20th anywhere').toBe(false);
    expect(at('2026-12-19T10:00:00Z'), 'the 20th has begun at UTC+14').toBe(true);
    expect(at('2026-12-25T00:00:00Z')).toBe(true);
    expect(at('2027-01-01T11:59:00Z'), 'still the 31st at UTC-12').toBe(true);
    expect(at('2027-01-01T12:00:00Z'), 'the 31st is over everywhere').toBe(false);
    expect(at('2027-06-01T00:00:00Z')).toBe(false);
  });
});
