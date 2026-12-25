// New Year's fireworks (client/src/fireworks.ts): only over celebrating cities, for as long as they celebrate, and each
// shell heard once as it goes up and once as it bursts.
import { describe, it, expect } from 'vitest';
import { CHUNK, NEW_YEAR_MS } from '@globalcity/shared';
import { Fireworks } from '../src/fireworks.ts';

/** A canvas that only counts what is drawn. */
function canvas(): { g: CanvasRenderingContext2D; drawn: () => number } {
  let n = 0;
  const g = { fillRect: () => void n++, createRadialGradient: () => ({ addColorStop: () => {} }) };
  return { g: g as unknown as CanvasRenderingContext2D, drawn: () => n };
}

describe("New Year's fireworks", () => {
  const T = Date.parse('2027-01-01T05:00:00Z');
  const view = { x0: 0, y0: 0, x1: 2 * CHUNK, y1: CHUNK };
  const plots = [
    { cx: 0, cy: 0, owner: 'a' },
    { cx: 1, cy: 0, owner: 'b' },
  ];
  const toPx = (x: number, y: number) => ({ x, y });
  const show = (from: number, to: number, step = 50) => {
    const f = new Fireworks();
    f.set([{ id: 'a', x: CHUNK / 2, y: CHUNK / 2, at: T }], Date.now());
    const { g, drawn } = canvas();
    const heard: { what: string; x: number }[] = [];
    for (let t = from; t < to; t += step) f.drawNear(g, plots, T + t, 1, toPx, view, (what, x) => heard.push({ what, x }));
    return { drawn: drawn(), heard };
  };

  it('go up from midnight on, over that city alone', () => {
    expect(show(-5000, 0).drawn, 'before midnight').toBe(0);
    const { drawn, heard } = show(0, 20_000);
    expect(drawn).toBeGreaterThan(0);
    expect(Math.max(...heard.map((h) => h.x))).toBeLessThan(CHUNK);
  });
  it('are over ten minutes later, none cut off', () => {
    expect(show(NEW_YEAR_MS - 20, NEW_YEAR_MS + 5000).drawn).toBe(0);
  });
  it('are heard once each, however often they are drawn', () => {
    const count = (step: number, what: string) => show(0, 20_000, step).heard.filter((h) => h.what === what).length;
    expect(count(50, 'launch')).toBeGreaterThan(10);
    expect(Math.abs(count(50, 'launch') - count(16, 'launch'))).toBeLessThanOrEqual(1); // (the last frames differ)
    expect(Math.abs(count(50, 'burst') - count(16, 'burst'))).toBeLessThanOrEqual(1);
    expect(show(0, 20_000, 1000).heard, 'a page that hardly draws').toEqual([]);
  });
});
