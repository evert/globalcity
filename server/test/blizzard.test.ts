// A blizzard brings power lines down in one part of a big city, not all over it (server/src/disasters.ts), and half as
// many with a weather satellite's warning. On a made-up city of 6 x 6 plots ruled with power lines.
import { describe, it, expect } from 'vitest';
import { BULLBIT, CHUNK, CONDBIT, Disaster, LHPOWER, LOMASK, RUBBLE, chunkKey, isWire } from '@globalcity/shared';
import { Disasters } from '../src/disasters.ts';

const N = 6,
  W = N * CHUNK,
  WIRE = LHPOWER | BULLBIT | CONDBIT;

/** One blizzard in the city, to its end: the tiles it brought down. */
function blizzard(warned: boolean): { x: number; y: number }[] {
  const tiles = new Uint32Array(W * W);
  for (let y = 0; y < W; y += 4) for (let x = 0; x < W; x++) tiles[y * W + x] = WIRE;
  expect(isWire(WIRE)).toBe(true);
  const p = { id: 'a', name: 'A', cityName: 'Bigtown', chunks: [] as string[], stats: {} };
  const claims = new Map<string, string>();
  for (let cy = 0; cy < N; cy++)
    for (let cx = 0; cx < N; cx++) {
      p.chunks.push(chunkKey(cx, cy));
      claims.set(chunkKey(cx, cy), p.id);
    }
  const world = {
    W,
    H: W,
    CX: N,
    tiles,
    get: (x: number, y: number) => tiles[y * W + x],
    set: (x: number, y: number, v: number) => void (tiles[y * W + x] = v),
  };
  const players = { players: new Map([[p.id, p]]), claims, dirty: false };
  const d = new Disasters(world as never, players as never, new Uint8Array(N * N), {} as never, {
    ignite: () => false,
    isFrozen: () => false,
    warned: () => warned,
  });
  const now = Date.now();
  expect(d.start(p as never, Disaster.Blizzard, now)).toBe(true);
  for (let k = 0; k < 40; k++) d.step([], now + k, false);
  const down: { x: number; y: number }[] = [];
  tiles.forEach((v, i) => {
    if ((v & LOMASK) >= RUBBLE && (v & LOMASK) < RUBBLE + 4) down.push({ x: i % W, y: Math.floor(i / W) });
  });
  return down;
}

describe('a blizzard in a big city', () => {
  it('brings lines down in one part of it only', () => {
    for (let k = 0; k < 30; k++) {
      const down = blizzard(false);
      expect(down.length).toBe(60);
      for (const of of ['x', 'y'] as const) {
        const at = down.map((t) => t[of]);
        expect(Math.max(...at) - Math.min(...at)).toBeLessThanOrEqual(80);
      }
    }
  });

  it('brings half as many down with a weather satellite', () => {
    expect(blizzard(true).length).toBe(30);
  });
});
