// Cows on the page (farmcows.ts): on their pasture, inside its fence, whatever they do.
import { describe, it, expect } from 'vitest';
import { BULLBIT, CHUNK, PASTURE_LOOK, fieldKind, type FarmShow } from '@globalcity/shared';
import { CowHerd, pastureTiles } from '../src/farmcows.ts';

const X = 3 * CHUNK,
  Y = 2 * CHUNK;
/** two pastures side by side, the first an L of 6x4 and 3x4 tiles */
const get = (x: number, y: number): number => {
  const dx = x - X,
    dy = y - Y;
  if (dx < 0 || dy < 0 || dy >= 8 || dx >= 12) return 0;
  if (dx >= 6) return fieldKind(PASTURE_LOOK + 1, 0, 2) | BULLBIT;
  return dy < 4 || dx < 3 ? fieldKind(PASTURE_LOOK, 0, 1) | BULLBIT : 0;
};
const show = (cows?: FarmShow['cows']): FarmShow => ({ cx: 3, cy: 2, snow: false, rain: 0, tractors: [], ...(cows ? { cows } : {}) });

describe('cows on a pasture', () => {
  it('know their own from the one beside it', () => {
    expect(pastureTiles(get, X, Y).size).toBe(36);
    expect(pastureTiles(get, X + 6, Y).size).toBe(48);
    expect(pastureTiles(get, X + 20, Y).size).toBe(0);
  });
  it('stay inside its fence, and mostly stand', () => {
    let seed = 1;
    const herd = new CowHerd(show(), () => (seed = (seed * 16807) % 2147483647) / 2147483647),
      s = show([X, Y, 8, 36]),
      own = pastureTiles(get, X, Y);
    let walks = 0,
      far = 0;
    const from: { x: number; y: number }[] = [];
    for (let t = 0; t < 600_000; t += 200) {
      herd.update(s, get, t);
      herd.live(t);
      expect(herd.cows).toHaveLength(8);
      for (const [k, c] of herd.cows.entries()) {
        const p = herd.at(c, t);
        if (!own.has((Math.floor(p.y) - Y) * CHUNK + Math.floor(p.x) - X)) throw new Error(`cow ${k} at ${p.x},${p.y}`);
        from[k] ??= p;
        far = Math.max(far, Math.hypot(p.x - from[k].x, p.y - from[k].y));
        if (c.pose === 4) walks++;
      }
    }
    expect(far).toBeGreaterThan(2);
    expect(walks / (8 * 3000)).toBeLessThan(0.5);
    herd.update(show(), get, 700_000);
    expect(herd.cows).toHaveLength(0);
  });
});
