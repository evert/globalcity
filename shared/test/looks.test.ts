// Looks (looks.ts): worked out from a block of landscape bytes with a ring round it. Plain ground takes its biome's
// skin, a border frays into the lower biome of every pair (any two biomes, no table to run out of), ice frays into
// open water, and a tile's picture is the Micropolis one in those colours (lookPixels).
import { describe, it, expect } from 'vitest';
import {
  Biome,
  BASE_WATER,
  BASE_FROZEN,
  DIRT,
  RIVER,
  ROADS,
  TILE_PX,
  BIOME_PRECEDENCE,
  GROUND_PALETTES,
  MP,
  lookIn,
  describeLook,
  skinLook,
  groundLook,
  lookPixels,
} from '../src/index.ts';

/** A 3x3 block: the middle tile `mid`, its neighbours `around` unless given per position (row-major, 9). */
const block = (mid: number, around: number, at: Record<number, number> = {}): Uint8Array =>
  Uint8Array.from({ length: 9 }, (_, i) => (i === 4 ? mid : (at[i] ?? around)));
const look = (b: Uint8Array, kind = DIRT) => lookIn(b, 3, 4, kind);

describe('looks', () => {
  it('plain ground in the middle of a biome: its skin; buildings never blend', () => {
    expect(look(block(Biome.Tropical, Biome.Tropical))).toBe(skinLook(Biome.Tropical, false));
    expect(look(block(Biome.Snow, Biome.Desert), ROADS), 'a road takes its own skin at a border').toBe(skinLook(Biome.Snow, false));
  });

  it('every pair of biomes has a border, frayed into the lower one', () => {
    for (let i = 0; i < BIOME_PRECEDENCE.length; i++)
      for (let j = i + 1; j < BIOME_PRECEDENCE.length; j++) {
        const hi = BIOME_PRECEDENCE[i],
          lo = BIOME_PRECEDENCE[j];
        // the lower biome to the east: the NE and SE corners fray
        expect(look(block(hi, hi, { 2: lo, 5: lo, 8: lo })), `${hi} next to ${lo}`).toBe(groundLook(hi, lo, 1 | 2));
        // seen from the lower side, nothing frays
        expect(look(block(lo, lo, { 0: hi, 3: hi, 6: hi }))).toBe(skinLook(lo, false));
      }
  });

  it('ice frays into open water; frozen water is frozen', () => {
    const ice = BASE_WATER | BASE_FROZEN | Biome.Tundra,
      open = BASE_WATER | Biome.Tundra;
    expect(look(block(ice, ice), RIVER)).toBe(skinLook(Biome.Tundra, true));
    const d = describeLook(look(block(ice, ice, { 0: open, 1: open, 2: open }), RIVER));
    expect(d).toEqual({ kind: 'ice', biome: Biome.Tundra, mask: 1 | 8 });
    // tropical water can freeze too (seasonal ice reaches anywhere): no table to run out of
    const tropicalIce = BASE_WATER | BASE_FROZEN | Biome.Tropical;
    expect(look(block(tropicalIce, tropicalIce), RIVER)).toBe(skinLook(Biome.Tropical, true));
  });

  it("a tile's picture: the Micropolis one in the biome's colours, the frayed corners in the other's", () => {
    const px = new Uint8ClampedArray(TILE_PX * TILE_PX * 4);
    for (let o = 0; o < px.length; o += 4) px.set([MP.dirt >> 16, (MP.dirt >> 8) & 255, MP.dirt & 255, 255], o);
    const rgb = (p: Uint8ClampedArray, x: number, y: number) => {
      const o = (y * TILE_PX + x) * 4;
      return (p[o] << 16) | (p[o + 1] << 8) | p[o + 2];
    };
    expect(rgb(lookPixels(px, TILE_PX, skinLook(Biome.Temperate, false), DIRT), 8, 8), 'temperate is the original').toBe(MP.dirt);
    expect(rgb(lookPixels(px, TILE_PX, skinLook(Biome.Mediterranean, false), DIRT), 8, 8)).toBe(GROUND_PALETTES[Biome.Mediterranean].dirt);
    const border = lookPixels(px, TILE_PX, groundLook(Biome.Oceanic, Biome.Desert, 1), DIRT);
    expect(rgb(border, TILE_PX - 1, 0), 'the NE corner').toBe(GROUND_PALETTES[Biome.Desert].dirt);
    expect(rgb(border, 0, TILE_PX - 1), 'the SW corner').toBe(GROUND_PALETTES[Biome.Oceanic].dirt);
  });
});
