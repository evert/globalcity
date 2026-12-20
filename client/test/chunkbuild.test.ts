// Drawing the plots a little each frame (chunkbuild.ts): which first, how much a frame, where the camera is going; and
// a plot that comes in again is drawn again only where it changed (map.ts).
import { describe, expect, it } from 'vitest';
import { CHUNK } from '@globalcity/shared';
import { BAND, Heading, buildOrder, buildUntil, probePixels, sameProbe } from '../src/chunkbuild.ts';
import { TileMap, DIRTY_ALL } from '../src/map.ts';

const plot = (cx: number, cy: number, stands = false) => ({ key: `${cx},${cy}`, cx, cy, stands });

describe('the order plots are drawn in', () => {
  it('is the one begun, then those with nothing on the screen, nearest the middle first, then those that stand in', () => {
    const want = [plot(0, 0), plot(5, 5, true), plot(9, 9), plot(4, 4), plot(5, 4), plot(3, 3)];
    expect(buildOrder(want, 5.2, 4.9, '9,9').map((w) => w.key)).toEqual(['9,9', '5,4', '4,4', '3,3', '0,0', '5,5']);
    expect(buildOrder(want, 0.5, 0.5).map((w) => w.key)).toEqual(['0,0', '3,3', '4,4', '5,4', '9,9', '5,5']);
  });
});

describe('a frame’s drawing', () => {
  /** plots of `bands` bands each, `ms` a band, on a clock that only moves when one is drawn */
  const run = (plots: number, bands: number, ms: number, budget: number): { left: number; drawn: number[] } => {
    let t = 0;
    const done = new Map<number, number>();
    const left = buildUntil(
      Array.from({ length: plots }, (_, i) => i),
      (i) => {
        t += ms;
        done.set(i, (done.get(i) ?? 0) + 1);
        return done.get(i) === bands;
      },
      budget,
      () => t,
    );
    return { left, drawn: [...done.values()] };
  };
  it('stops when its time is up', () => {
    expect(run(8, 4, 1, 10)).toEqual({ left: 6, drawn: [4, 4, 2] });
    expect(run(8, 4, 1, 100)).toEqual({ left: 0, drawn: [4, 4, 4, 4, 4, 4, 4, 4] });
  });
  it('always gets on with something, however slow', () => {
    expect(run(3, 4, 50, 10)).toEqual({ left: 3, drawn: [1] });
    expect(run(3, 1, 50, 10)).toEqual({ left: 2, drawn: [1] });
  });
  it('has nothing to do with nothing to draw', () => expect(run(0, 4, 1, 10)).toEqual({ left: 0, drawn: [] }));
  it('draws a plot in bands of rows', () => expect(CHUNK % BAND).toBe(0));
});

describe('where the camera is going', () => {
  it('is where it was panned to, a plot ahead at most', () => {
    const h = new Heading();
    for (let i = 0; i <= 10; i++) h.frame(100 + i * 2, 50, 1, i * 16);
    expect(h.moving).toBe(true);
    const a = h.ahead();
    expect(a.x).toBeGreaterThan(30);
    expect(a.x).toBeLessThanOrEqual(CHUNK);
    expect(a.y).toBe(0);
    for (let i = 11; i <= 40; i++) h.frame(120 + i * 20, 50, 1, i * 16);
    expect(h.ahead().x).toBe(CHUNK);
  });
  it('is nowhere after a jump, another zoom, or standing still', () => {
    const h = new Heading();
    for (let i = 0; i <= 10; i++) h.frame(100 + i * 2, 50, 1, i * 16);
    h.frame(5000, 50, 1, 11 * 16);
    expect(h.ahead()).toEqual({ x: 0, y: 0 });
    for (let i = 12; i <= 20; i++) h.frame(5000 + i, 50, 1, i * 16);
    h.frame(5021, 50, 2, 21 * 16);
    expect(h.ahead()).toEqual({ x: 0, y: 0 });
    h.frame(5021, 50, 2, 22 * 16);
    expect(h.moving).toBe(false);
  });
});

describe('a plot that comes in again', () => {
  const tiles = (seed: number): Uint32Array => Uint32Array.from({ length: CHUNK * CHUNK }, (_, i) => (i * seed) % 900);
  const land = new Uint8Array(66 * 66).fill(3);
  it('is drawn again where it changed, all of it when much did or its land is another', () => {
    const m = new TileMap();
    m.setChunk(2, 3, tiles(7), land);
    expect(m.takeDirty().get('2,3')).toEqual([DIRTY_ALL]);
    m.setChunk(2, 3, tiles(7), land.slice());
    expect(m.takeDirty().size, 'nothing changed').toBe(0);
    const t = tiles(7);
    t[10] = 5;
    t[4000] = 6;
    m.setChunk(2, 3, t);
    expect(m.takeDirty().get('2,3')).toEqual([10, 4000]);
    m.setChunk(2, 3, tiles(11), land);
    expect(m.takeDirty().get('2,3'), 'most of it').toEqual([DIRTY_ALL]);
    m.setChunk(2, 3, tiles(11), new Uint8Array(66 * 66).fill(4));
    expect(m.takeDirty().get('2,3'), 'other land').toEqual([DIRTY_ALL]);
  });
  it('keeps what was still to be drawn', () => {
    const m = new TileMap();
    m.setChunk(0, 0, tiles(3), land);
    m.takeDirty();
    m.applyTiles([1, 0, 77]);
    m.setChunk(0, 0, Uint32Array.from(m.getChunk(0, 0)!), land);
    expect(m.takeDirty().get('0,0')).toEqual([1]);
    m.markDirty(0, 0);
    m.setChunk(0, 0, Uint32Array.from(m.getChunk(0, 0)!), land);
    expect(m.takeDirty().get('0,0')).toEqual([DIRTY_ALL]);
  });
});

describe('reading the tile pictures back from a canvas', () => {
  const px = probePixels(64, 16);
  it('is trusted when every pixel comes back', () => expect(sameProbe(px, px.slice())).toBe(true));
  it('is not when the browser hides them: white, or one pixel off', () => {
    expect(sameProbe(px, new Uint8ClampedArray(px.length).fill(255))).toBe(false);
    const speck = px.slice();
    speck[517] ^= 1;
    expect(sameProbe(px, speck)).toBe(false);
  });
  it('tells most pixels apart', () => expect(new Set(new Uint32Array(px.buffer)).size).toBeGreaterThan(256));
});
