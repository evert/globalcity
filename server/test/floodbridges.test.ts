// Floodwater leaves what stands in the water alone (server/src/disasters.ts): bridges, underwater power lines and rail,
// and offshore wind farms are still there after a flood or a storm, not dirt. On a made-up river across one plot.
import { describe, it, expect } from 'vitest';
import {
  BRWV,
  BULLBIT,
  CHUNK,
  CONDBIT,
  DIRT,
  Disaster,
  FLOOD,
  HBRIDGE,
  HPOWER,
  HRAIL,
  LASTFLOOD,
  LOMASK,
  OFFSHOREBASE,
  RIVER,
  VBRIDGE,
  chunkKey,
} from '@globalcity/shared';
import { Disasters } from '../src/disasters.ts';

const W = CHUNK,
  TOP = 28,
  BOTTOM = 35;
const SPANS = [HBRIDGE | BULLBIT, VBRIDGE | BULLBIT, BRWV | BULLBIT, HPOWER | BULLBIT | CONDBIT, HRAIL | BULLBIT, OFFSHOREBASE | BULLBIT];

/** One disaster in the city, till its water is gone: the tiles before and after, and how many were flooded. */
function strike(kind: Disaster): { before: Uint32Array; after: Uint32Array; flooded: number } {
  const tiles = new Uint32Array(W * W).fill(DIRT);
  for (let y = TOP; y <= BOTTOM; y++) for (let x = 0; x < W; x++) tiles[y * W + x] = x % 4 === 1 ? SPANS[(x >> 2) % SPANS.length] : RIVER;
  const before = tiles.slice();
  const p = { id: 'a', name: 'A', cityName: 'Rivertown', chunks: [chunkKey(0, 0)], stats: {} };
  const world = {
    W,
    H: W,
    CX: 1,
    tiles,
    get: (x: number, y: number) => tiles[y * W + x],
    set: (x: number, y: number, v: number) => void (tiles[y * W + x] = v),
  };
  const players = { players: new Map([[p.id, p]]), claims: new Map([[chunkKey(0, 0), p.id]]), dirty: false };
  const d = new Disasters(world as never, players as never, new Uint8Array(1), { at: () => 2 } as never, {
    ignite: () => false,
    isFrozen: () => false,
  });
  const now = Date.now();
  expect(d.start(p as never, kind, now)).toBe(true);
  const wet = new Set<number>();
  for (let k = 0; k < 400; k++) {
    d.step([], now + k, false);
    tiles.forEach((v, i) => void ((v & LOMASK) >= FLOOD && (v & LOMASK) <= LASTFLOOD && wet.add(i)));
  }
  return { before, after: tiles, flooded: wet.size };
}

describe('floodwater', () => {
  for (const [name, kind] of [
    ['a flood', Disaster.Flood],
    ['a storm', Disaster.Storm],
  ] as const)
    it(`${name} leaves bridges, underwater lines and wind farms standing`, () => {
      for (let k = 0; k < 10; k++) {
        const { before, after, flooded } = strike(kind);
        expect(flooded, 'land flooded').toBeGreaterThan(0);
        expect(after).toEqual(before);
      }
    });
});
