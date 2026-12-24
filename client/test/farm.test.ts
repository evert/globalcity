// A farm on the page: how far its farmer sees (fence.ts), the page's copy of it (farm.ts), and its pictures (farmart.ts).
import { describe, it, expect } from 'vitest';
import {
  Biome,
  CHUNK,
  Farm,
  FarmGround,
  FARM_N,
  LOTS_X,
  LOT_H,
  LOT_W,
  TILE_PX,
  bytes64,
  farmPlace,
  lotTiles,
  newFarm,
  skinLook,
  type MyFarm,
} from '@globalcity/shared';
import { FarmModel } from '../src/farm.ts';
import { alongTrail, farmBiome, farmLook } from '../src/farmart.ts';
import { FENCE_TILES, farmFence, fenceMinZoom, fencedAt } from '../src/fence.ts';
import { TileMap } from '../src/map.ts';

const CX = 10,
  CY = 10;
function model(): { m: FarmModel; map: TileMap } {
  const ground = new FarmGround(() => false, CX * CHUNK, CY * CHUNK),
    place = farmPlace(26, 42.8, -80.4);
  const { s, t } = newFarm(ground, place, 5, { x: 2 * LOT_W - 5, y: LOT_H }, 75, 7, 400_000);
  const f = new Farm(s, t, ground, place, new Uint8Array(FARM_N));
  const { tiles, cost } = f.boxed(LOT_W, LOT_H + 4, LOT_W + 9, LOT_H + 7);
  f.layOut(tiles, cost);
  const msg: MyFarm = { cx: CX, cy: CY, place, s, field: bytes64(Uint8Array.from(lotTiles(s.lots), (i) => t.field[i])), offers: [] };
  const map = new TileMap();
  for (let y = CY - 1; y <= CY + 1; y++) for (let x = CX - 1; x <= CX + 1; x++) map.setChunk(x, y, new Uint32Array(CHUNK * CHUNK));
  return { m: new FarmModel(msg, map), map };
}

describe('the view of a farm', () => {
  const lots = [5, 6],
    f = farmFence(CX, CY, lots);
  it('takes in its lots and a little round them', () => {
    expect(f.x1 - f.x0).toBe(2 * LOT_W + 2 * FENCE_TILES);
    expect(f.y1 - f.y0).toBe(LOT_H + 2 * FENCE_TILES);
    expect(f.x0).toBe(CX * CHUNK + (5 % LOTS_X) * LOT_W - FENCE_TILES);
  });
  it('stays inside, at the zoom and wherever it is moved to', () => {
    for (const [w, h] of [
      [1440, 900],
      [390, 844],
      [3840, 2160],
    ]) {
      const z = fenceMinZoom(f, w, h),
        vw = w / (TILE_PX * z),
        vh = h / (TILE_PX * z);
      if (z < 4) {
        expect(vw).toBeLessThanOrEqual(f.x1 - f.x0);
        expect(vh).toBeLessThanOrEqual(f.y1 - f.y0);
        const c = fencedAt(f, 0, 99999, vw, vh);
        expect(c.x - vw / 2).toBeCloseTo(f.x0);
        expect(c.y + vh / 2).toBeCloseTo(f.y1);
      }
    }
  });
});

describe('my farm on the page', () => {
  it('has its fields where the server has them', () => {
    const { m } = model();
    expect(m.whole).toBe(true);
    expect(m.fieldAt(m.x0 + LOT_W, m.y0 + LOT_H + 4)?.id).toBe(1);
    expect(m.fieldAt(m.x0 + LOT_W, m.y0 + LOT_H + 3)).toBeUndefined();
    expect(m.fieldAt(m.x0 - 1, m.y0)).toBeUndefined();
  });
  it('knows where its tools can go', () => {
    const { m } = model(),
      at = (x: number, y: number): [number, number] => [m.x0 + x, m.y0 + y];
    expect(m.can('road', ...at(LOT_W, LOT_H))).toBeNull();
    expect(m.can('unfield', ...at(LOT_W, LOT_H + 4))).toBe(true);
    expect(m.can('field', ...at(LOT_W, LOT_H + 4))).toBe(false);
    expect(m.can('field', ...at(LOT_W, LOT_H))).toBe(true);
    expect(m.can('silo', ...at(LOT_W, LOT_H))).toBe(true);
    expect(m.can('silo', ...at(2 * LOT_W - 5, LOT_H))).toBe(false);
    expect(m.can('lot', ...at(2 * LOT_W, LOT_H))).toBe(true);
    expect(m.can('lot', ...at(LOT_W, LOT_H))).toBe(false);
    expect(m.open(...at(LOT_W, LOT_H))).toBe(true);
    expect(m.open(...at(LOT_W, LOT_H + 4))).toBe(false);
  });
  it('reads its land again when more of the map comes in', () => {
    const { m } = model();
    const bare = new FarmModel({ cx: CX, cy: CY, place: m.farm.place, s: m.farm.s, field: bytes64(new Uint8Array(LOT_W * LOT_H)), offers: [] }, new TileMap());
    expect(bare.whole).toBe(false);
    expect(bare.landIn()).toBe(false);
  });
});

describe('a farm’s pictures', () => {
  it('are green in summer where the land is white, and white under snow', () => {
    expect(farmBiome(Biome.Boreal, false)).toBe(Biome.Oceanic);
    expect(farmBiome(Biome.Steppe, true)).toBe(Biome.Boreal);
    expect(farmLook(skinLook(Biome.Snow, false))).toBe(skinLook(Biome.Oceanic, false));
    expect(farmLook(skinLook(Biome.Steppe, false))).toBe(skinLook(Biome.Steppe, false));
  });
  it('have a tractor go along its way through the day', () => {
    const trail: [number, number, number][] = [
      [10, 10, 0],
      [14, 10, 0.5],
      [14, 6, 1],
    ];
    expect(alongTrail([], 0)).toBeNull();
    expect(alongTrail(trail, 0.25)).toEqual({ x: 12, y: 10, dir: 2 });
    expect(alongTrail(trail, 0.75)).toEqual({ x: 14, y: 8, dir: 0 });
    expect(alongTrail(trail, 9)).toEqual({ x: 14, y: 6, dir: 0 });
  });
});
