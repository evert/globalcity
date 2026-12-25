// A farm on the page: how far its farmer sees (fence.ts), the page's copy of it (farm.ts), and its pictures (farmart.ts).
import { describe, it, expect } from 'vitest';
import {
  Biome,
  CHUNK,
  Farm,
  FarmGround,
  FARM_COST,
  FARM_LOTS,
  FARM_N,
  LOTS_X,
  LOT_H,
  LOT_W,
  TILE_PX,
  TREEBASE,
  bytes64,
  farmPlace,
  lotTiles,
  newFarm,
  skinLook,
  type MyFarm,
} from '@globalcity/shared';
import { FarmModel } from '../src/farm.ts';
import fs from 'node:fs';
import { DETAIL_BUILDINGS, isWoods, partOf, woodsCells } from '../src/detail.ts';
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

describe('what a farm’s tools cost', () => {
  it('is the farm’s prices, not a city’s, with trees to clear', () => {
    const { m, map } = model(),
      at = (x: number, y: number) => ({ x: CX * CHUNK + x, y: CY * CHUNK + y }),
      row = [0, 1, 2].map((k) => at(LOT_W + k, LOT_H));
    expect(m.price('track', row)).toBe(3 * FARM_COST.track);
    expect(m.price('road', row)).toBe(3 * FARM_COST.road);
    expect(m.price('bulldozer', row)).toBe(0);
    expect(m.price('silo', [row[0]])).toBe(FARM_COST.silo);
    const land = new Uint32Array(CHUNK * CHUNK);
    land[LOT_H * CHUNK + LOT_W] = TREEBASE;
    map.setChunk(CX, CY, land);
    expect(m.price('track', row)).toBe(3 * FARM_COST.track + FARM_COST.clear);
    expect(m.price('field', row)).toBe(FARM_COST.clear);
  });
});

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
    expect(m.open(...at(LOT_W, LOT_H))).toBe(true);
    expect(m.open(...at(LOT_W, LOT_H + 4))).toBe(false);
  });
  it('knows which lots are for sale: those beside its own', () => {
    const { m } = model();
    expect(m.lotForSale(m.x0 + 2 * LOT_W + 3.5, m.y0 + LOT_H + 3.5)).toBe(6);
    expect(m.lotForSale(m.x0 + LOT_W, m.y0 + LOT_H), 'mine already').toBeNull();
    expect(m.lotForSale(m.x0 + 3 * LOT_W, m.y0 + 6 * LOT_H), 'apart from mine').toBeNull();
    expect(m.lotForSale(m.x0 - 1, m.y0), 'off the plot').toBeNull();
    expect(m.lotsMax).toBe(FARM_LOTS);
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

describe('the land drawn sharp for a farmer', () => {
  const dir = new URL('../public/assets/farm32/', import.meta.url);
  it('has a picture for each building it names, and names each there is', () => {
    expect(fs.readdirSync(new URL('buildings/', dir)).sort()).toEqual(DETAIL_BUILDINGS.map((b) => `${b}.png`).sort());
  });
  it('has colours for every kind in every biome', () => {
    const c = JSON.parse(fs.readFileSync(new URL('colours.json', dir), 'utf8')) as Record<string, Record<string, unknown>>;
    for (const kind of [0, 2, 20, 21, 37, 44, 66, 840, 1024, 1500])
      for (const b of ['temperate', 'boreal', 'steppe', 'mediterranean']) expect(c[partOf(kind)][b]).toBeDefined();
    expect([0, 2, 20, 21, 38, 66].map(partOf)).toEqual(['ground', 'shore', 'shore', 'woods', 'other', 'other']);
  });
  it('puts woods together from their neighbours on the map', () => {
    const woods = new Set(['4,4', '5,4', '4,5', '5,5', '3,4']);
    const get = (x: number, y: number): number => (woods.has(`${x},${y}`) ? 37 : 0);
    expect(isWoods(37) && isWoods(43) && !isWoods(38)).toBe(true);
    // (4, 4): row 0; woods to its E, S and W, and to the south-east
    expect(woodsCells(get, 4, 4)).toEqual([2 + 4 + 8, 17]);
    // (5, 5): row 1 + 4 * 1; woods to its N and W, and the north-west
    expect(woodsCells(get, 5, 5)).toEqual([5 * 20 + 1 + 8, 5 * 20 + 19]);
  });
});
