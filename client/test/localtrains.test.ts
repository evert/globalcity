// The little trains any track gets on the Earth (sprites.ts): none on Mars, whose only train is a base's freight train.
import { describe, expect, it, vi } from 'vitest';
import { CHUNK, HRAIL } from '@globalcity/shared';

vi.stubGlobal('location', { search: '' });
const { SpriteEngine } = await import('../src/sprites.ts');

describe('trains on any track', () => {
  const view = { x0: 0, y0: 0, x1: CHUNK, y1: CHUNK, cx0: 0, cy0: 0, cx1: 0, cy1: 0 };
  const tiles = new Uint16Array(CHUNK * CHUNK);
  tiles.fill(HRAIL, CHUNK * 5, CHUNK * 6);
  const map = { on: () => {}, getChunk: () => tiles, get: (x: number, y: number) => tiles[y * CHUNK + x] };
  const seen = (earth: boolean): number => {
    const e = new SpriteEngine(map as never, undefined, () => 0.5);
    e.trains = () => earth;
    e.rescan(view, 0);
    return e.sprites.length;
  };
  it('on the Earth, not elsewhere', () => {
    expect(seen(true)).toBeGreaterThan(0);
    expect(seen(false)).toBe(0);
  });
});
