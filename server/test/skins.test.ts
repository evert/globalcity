// /skins/<look>.png: a look's picture sheet holds lookPixels of each of its kinds, where lookSheetKinds puts them.
import path from 'node:path';
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  TILE_PX,
  LOOK_SHEET_COLS,
  WOODS_LOW,
  WATER_LOW,
  Biome,
  skinLook,
  groundLook,
  iceLook,
  lookPixels,
  lookSheetKinds,
  validLook,
  LOOK_SPAN,
  BIOME_COUNT,
} from '@globalcity/shared';
import { SkinSheets } from '../src/skins.ts';
import { decodePng } from '../src/png.ts';

const TILES = path.resolve(import.meta.dirname, '../../client/public/assets/micropolis/tiles.png');

/** Tile `kind` of an RGBA image `w` wide with `cols` tiles a row, at `index`. */
function tileAt(rgba: Uint8ClampedArray, w: number, cols: number, index: number): Uint8ClampedArray {
  const T = TILE_PX,
    sx = (index % cols) * T,
    sy = Math.floor(index / cols) * T;
  const px = new Uint8ClampedArray(T * T * 4);
  for (let y = 0; y < T; y++) px.set(rgba.subarray(((sy + y) * w + sx) * 4, ((sy + y) * w + sx + T) * 4), y * T * 4);
  return px;
}

describe('skin sheets', () => {
  const src = decodePng(fs.readFileSync(TILES));
  const skins = new SkinSheets(TILES);

  it('reads the tile sheet', () => {
    expect(src.w).toBe(256);
    expect(src.h % TILE_PX).toBe(0);
  });

  for (const [name, look, kind] of [
    ['a plain biome', skinLook(Biome.Desert, false), 300],
    ['a border', groundLook(Biome.Temperate, Biome.Desert, 5), WOODS_LOW + 3],
    ['ice', iceLook(Biome.Tropical, 9), WATER_LOW + 2],
  ] as const)
    it(`holds ${name}'s pictures where lookSheetKinds says`, () => {
      const s = skins.sheet(look)!;
      const img = decodePng(s.png);
      const kinds = lookSheetKinds(look);
      const i = kinds ? kinds.indexOf(kind) : kind;
      expect(i).toBeGreaterThanOrEqual(0);
      expect(img.w).toBe(LOOK_SHEET_COLS * TILE_PX);
      const want = lookPixels(tileAt(src.rgba, src.w, src.w / TILE_PX, kind), TILE_PX, look, kind);
      expect(Buffer.from(tileAt(img.rgba, img.w, LOOK_SHEET_COLS, i))).toEqual(Buffer.from(want));
    });

  it('makes sheets only for looks there are', () => {
    expect(skins.sheet(-1)).toBeNull();
    expect(skins.sheet(LOOK_SPAN)).toBeNull();
    expect(skins.sheet(skinLook(BIOME_COUNT as Biome, false))).toBeNull();
    expect(validLook(skinLook(Biome.Snow, true))).toBe(true);
    expect(validLook(skinLook(Biome.Snow, false) | (3 << 10))).toBe(false); // corners on a plain skin
  });

  it('keeps a sheet once made', () => {
    const look = skinLook(Biome.Oceanic, false);
    expect(skins.sheet(look)).toBe(skins.sheet(look));
  });
});
