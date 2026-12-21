// Mars' rocks and sand as drawn (client marsrocks.ts): from the heights the server has, through the same groundAt its
// rovers' runner uses (shared marsground.ts), so a rock drawn is a rock hit, round the map's wrap and up to the poles.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AHEAD, CHUNK, MARS_H, MARS_W, POLE_ROWS, groundAt, type Heights } from '@globalcity/shared';
import { BLOCK, KEPT_CHUNKS, MarsHeights, ROCK_PX, SAND_PX, paintBlock } from '../src/marsrocks.ts';
import { CROP } from '../src/rovercrop.ts';

const N = BLOCK * 16;
/** Made-up heights: rough ground (rocks) and smooth plains (sand) in bands, as Int16 as elevation.bin's. */
const made = (x: number, y: number): number => {
  const k = (x * 7919 + y * 104_729) % 1000;
  return Math.round(k * (x % 256 < 128 ? 0.9 : 0.05) + y * 0.3) - 2000;
};
/** The server's heights (game.ts: the map's elevation, a tile at a time). */
const server = (f: (x: number, y: number) => number): Heights => ({ at: f });
/** A chunk as /map/mars/heights/cx/cy serves it (elevation.ts chunk). */
const chunkOf = (f: (x: number, y: number) => number, cx: number, cy: number): Int16Array => {
  const out = new Int16Array(CHUNK * CHUNK);
  for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) out[y * CHUNK + x] = f(cx * CHUNK + x, cy * CHUNK + y);
  return out;
};
/** The page's heights, fetched from a server with heights `f`; resolves once tiles x0..x1, y0..y1 are all here. */
async function fetched(f: (x: number, y: number) => number, x0: number, y0: number, x1: number, y1: number): Promise<MarsHeights> {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    const [, cx, cy] = /heights\/(\d+)\/(\d+)$/.exec(url)!.map(Number);
    return new Response(chunkOf(f, cx, cy).buffer as ArrayBuffer);
  });
  let wake = (): void => {};
  const h = new MarsHeights(
    (cx, cy) => `/map/mars/heights/${cx}/${cy}`,
    () => wake(),
  );
  for (let i = 0; !h.ready(x0, y0, x1, y1); i++) {
    expect(i).toBeLessThan(50);
    await new Promise<void>((r) => (wake = r));
  }
  expect(asked.every((u) => u.startsWith('/map/mars/heights/'))).toBe(true);
  return h;
}
afterEach(() => vi.unstubAllGlobals());

describe("Mars' rocks and sand", () => {
  it('lie where the server has them: the same heights, the same groundAt', async () => {
    const blocks: [number, number][] = [
      [0, 40], // (its left edge: x -1 is the map's last column)
      [MARS_W / BLOCK - 1, 40], // (and its right)
      [144, 32], // (where the first rover landed)
      [77, Math.floor(POLE_ROWS / BLOCK)], // (the north pole's edge)
      [9, Math.floor((MARS_H - POLE_ROWS) / BLOCK)], // (and the south's)
    ];
    const s = server(made);
    for (const [bx, by] of blocks) {
      const x0 = bx * BLOCK - 2,
        y0 = by * BLOCK - 2,
        x1 = bx * BLOCK + BLOCK + 1,
        y1 = by * BLOCK + BLOCK + 1;
      const h = await fetched(made, x0, y0, x1, y1);
      const seen = new Set<number>();
      for (let y = y0 + 1; y < y1; y++)
        for (let x = x0 + 1; x < x1; x++) {
          const k = groundAt(h, x, y);
          expect(k, `tile ${x},${y}`).toBe(groundAt(s, x, y));
          seen.add(k);
        }
      if (by * BLOCK > POLE_ROWS && by * BLOCK + BLOCK < MARS_H - POLE_ROWS) expect([...seen].sort()).toEqual([AHEAD.clear, AHEAD.rock, AHEAD.sand]);
    }
  });

  it('a few known tiles by the yard read the same (the real heights: rovercrop.ts)', async () => {
    const real = (x: number, y: number): number => {
      const i = x - CROP.x0,
        j = y - CROP.y0;
      return i >= 0 && j >= 0 && i < CROP.w && j < CROP.h ? CROP.elev[j * CROP.w + i] : 0;
    };
    const h = await fetched(real, CROP.x0, CROP.y0, CROP.x0 + CROP.w - 1, CROP.y0 + CROP.h - 1);
    for (let y = CROP.y0 + 1; y < CROP.y0 + CROP.h - 1; y++)
      for (let x = CROP.x0 + 1; x < CROP.x0 + CROP.w - 1; x++) expect(groundAt(h, x, y)).toBe(groundAt(server(real), x, y));
    expect(groundAt(h, 4636, 1029), 'where the rover stands').toBe(AHEAD.clear);
    expect(groundAt(h, 4640, 1029)).toBe(AHEAD.rock);
    expect(groundAt(h, 4637, 1028)).toBe(AHEAD.sand);
  });

  it('a boulder on every rock, sand on every sand, nothing on clear ground', async () => {
    for (const [bx, by] of [
      [0, 40],
      [200, 70],
      [77, Math.floor(POLE_ROWS / BLOCK)],
    ] as const) {
      const h = await fetched(made, bx * BLOCK - 2, by * BLOCK - 2, bx * BLOCK + BLOCK + 1, by * BLOCK + BLOCK + 1);
      const out = new Uint32Array(N * N);
      expect(paintBlock(h, bx, by, out)).toBe(true);
      for (let j = 0; j < BLOCK; j++)
        for (let i = 0; i < BLOCK; i++) {
          const k = groundAt(server(made), bx * BLOCK + i, by * BLOCK + j);
          const mid = out[(j * 16 + 8) * N + i * 16 + 8];
          if (k === AHEAD.rock) expect(ROCK_PX).toContain(mid);
          else if (k === AHEAD.sand) expect(SAND_PX).toContain(mid);
          else expect(mid, `tile ${i},${j}`).toBe(0);
        }
    }
  });

  it('nothing past the poles', async () => {
    const h = await fetched(made, 98, -2, 98 + BLOCK + 3, BLOCK + 1);
    expect(paintBlock(h, 3, 0, new Uint32Array(N * N))).toBe(false);
  });

  it('keeps so many chunks of heights', () => {
    const h = new MarsHeights(
      () => '',
      () => {},
    );
    for (let i = 0; i < KEPT_CHUNKS + 100; i++) h.put(i % (MARS_W / CHUNK), Math.floor(i / (MARS_W / CHUNK)), new Int16Array(CHUNK * CHUNK));
    expect(h.size).toBe(KEPT_CHUNKS);
  });
});
