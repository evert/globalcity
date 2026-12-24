// Biome art: the Micropolis tile sheet recoloured per terrain variant (see terrain.ts). Micropolis draws all of
// its landscape from a handful of flat colours (dirt, dirt specks, the muddy bank, two waters, two greens), so a
// desert, tundra or snowfield is the same sheet with those colours swapped. Ground colour is swapped on every
// tile, so buildings stand on sand or snow too; specks, banks and leaves only on the landscape tiles; water only
// on tiles that lie on water, and only where it is frozen.
import { Biome, TERRAIN_VARIANTS } from './terrain.ts';
import * as T from './tiles.ts';
import { describeLook } from './looks.ts';

type RGB = readonly [number, number, number];
const hex = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

/** The Micropolis colours that make up the landscape. */
export const MP = {
  dirt: 0xcc7f66,
  speck: 0x3f3f3f,
  speck2: 0x000000,
  bank: 0x997f4c,
  water: 0x6666e6,
  waterDark: 0x0000e6,
  leaf: 0x00e600,
  leafDark: 0x007f00,
} as const;

export interface GroundPalette {
  dirt: number;
  speck: number;
  speck2: number;
  bank: number;
  leaf: number;
  leafDark: number;
}

/** A shade of regolith (the Moon's grey, Mars' rust): ground and specks, green (greenhouse) leaves. */
function regolith(dirt: number, speck: number): GroundPalette {
  return { dirt, speck, speck2: speck, bank: speck, leaf: 0x4cc84c, leafDark: 0x247824 };
}

export const GROUND_PALETTES: Record<Biome, GroundPalette> = {
  [Biome.Temperate]: { dirt: MP.dirt, speck: MP.speck, speck2: MP.speck2, bank: MP.bank, leaf: MP.leaf, leafDark: MP.leafDark },
  [Biome.Desert]: { dirt: 0xe6c68a, speck: 0xb8955a, speck2: 0x8c6c3c, bank: 0xc4a066, leaf: 0x8cb43c, leafDark: 0x4c6c1c },
  [Biome.Steppe]: { dirt: 0xb8b47c, speck: 0x7c7c4c, speck2: 0x54542c, bank: 0x989060, leaf: 0x6cbc2c, leafDark: 0x3c6c14 },
  [Biome.Tundra]: { dirt: 0xa8a48c, speck: 0x6c6c5c, speck2: 0x4c4c40, bank: 0x8c8466, leaf: 0x3ca050, leafDark: 0x1c5c2c },
  [Biome.Boreal]: { dirt: 0xe6eaf0, speck: 0xa4aebc, speck2: 0x7c8898, bank: 0xb4bcc8, leaf: 0xdce8e4, leafDark: 0x1c5c3c },
  [Biome.Snow]: { dirt: 0xf6f9fc, speck: 0xc4d2e2, speck2: 0xa4b4cc, bank: 0xc8d6e6, leaf: 0xe6eef0, leafDark: 0x2c6448 },
  // the "polder" green (art test: the Netherlands, December 2026): grass-green ground, darker woods so they still show
  [Biome.Oceanic]: { dirt: 0x86a35e, speck: 0x657f46, speck2: 0x43582f, bank: 0x8f8259, leaf: 0x3f9a42, leafDark: 0x1d5c27 },
  // red laterite earth under deep, dark jungle green
  [Biome.Tropical]: { dirt: 0xb4553a, speck: 0x7c3424, speck2: 0x4c1c14, bank: 0x8c5434, leaf: 0x22a83c, leafDark: 0x0a4a1c },
  // summer-dry straw grass under olive-green scrub and trees
  [Biome.Mediterranean]: { dirt: 0xc8a878, speck: 0x96784c, speck2: 0x5e4a2c, bank: 0xa48a5c, leaf: 0x7a9a3a, leafDark: 0x3e5422 },
  // the Moon: shades of grey regolith; what grows there (parks) grows in a greenhouse, so leaves stay green
  [Biome.Regolith0]: regolith(0x57544f, 0x403e3a),
  [Biome.Regolith1]: regolith(0x6c6964, 0x524f4b),
  [Biome.Regolith2]: regolith(0x84817b, 0x67645f),
  [Biome.Regolith3]: regolith(0x9b9892, 0x7c7974),
  [Biome.Regolith4]: regolith(0xb3b0aa, 0x918e89),
  [Biome.Regolith5]: regolith(0xcecbc5, 0xaaa7a1),
  // Mars: rust from dark basalt sand to bright ochre dust (the colours of the Viking mosaic), greenhouse-green leaves
  [Biome.Rust0]: regolith(0x5b4336, 0x3f2d24),
  [Biome.Rust1]: regolith(0x724b37, 0x55352a),
  [Biome.Rust2]: regolith(0x8b5739, 0x693f29),
  [Biome.Rust3]: regolith(0xa3653f, 0x7d4a2e),
  [Biome.Rust4]: regolith(0xba784b, 0x925935),
  [Biome.Rust5]: regolith(0xcf9060, 0xa86d45),
  // the polar caps: white ice with a film of pinkish dust in its folds
  [Biome.PolarCap]: regolith(0xf0e8e0, 0xcbb5a6),
  // Venus: basalt in orange light, browner and yellower than Mars' rust
  [Biome.Basalt0]: regolith(0x523619, 0x3a2510),
  [Biome.Basalt1]: regolith(0x6e4a1e, 0x513512),
  [Biome.Basalt2]: regolith(0x8b6126, 0x694718),
  [Biome.Basalt3]: regolith(0xa77a30, 0x7f5b20),
  [Biome.Basalt4]: regolith(0xc3943f, 0x98702c),
  [Biome.Basalt5]: regolith(0xdcb057, 0xb08a3d),
};
export const ICE = { water: 0xd2e6f4, waterDark: 0x9cc4e0 } as const;

/** Tile ids that lie on water (their water pixels freeze): water and shore, bridges, underwater lines, offshore wind. */
export function onWaterId(id: number): boolean {
  return (id >= T.WATER_LOW && id <= T.WATER_HIGH) || T.isOverWater(id) || (id >= T.OFFSHOREBASE && id <= T.LASTOFFSHORE);
}

/** Per variant, a colour map for one tile id: source RGB (packed) -> replacement, or undefined for no change. */
function swapsFor(variant: number, id: number): Map<number, number> {
  const biome = Math.floor(variant / 2) as Biome,
    frozen = (variant & 1) === 1;
  const p = GROUND_PALETTES[biome] ?? GROUND_PALETTES[Biome.Temperate];
  const m = new Map<number, number>();
  m.set(MP.dirt, p.dirt);
  if (id === T.DIRT || id === 1) {
    m.set(MP.speck, p.speck);
    m.set(MP.speck2, p.speck2);
  }
  if (T.isBurntKind(id)) m.set(MP.bank, p.bank); // burnt woods: the biome's ground and scorched earth, the charcoal stays dark
  if (id >= T.REDGE && id <= T.LASTRIVEDGE) m.set(MP.bank, p.bank);
  // woods, parks and the city hall's lawn
  if ((id >= T.WOODS_LOW && id <= T.WOODS5) || (id >= T.PARKBASE && id <= T.LASTPARK) || (id >= T.CITYHALLBASE && id <= T.LASTCITYHALL)) {
    m.set(MP.leaf, p.leaf);
    m.set(MP.leafDark, p.leafDark);
    m.set(MP.bank, p.bank);
  }
  if (frozen && onWaterId(id)) {
    m.set(MP.water, ICE.water);
    m.set(MP.waterDark, ICE.waterDark);
  }
  for (const [k, v] of m) if (k === v) m.delete(k);
  return m;
}

/** Recolour RGBA pixels for one terrain variant (biome * 2 + frozen) as tile kind `id` is recoloured: a tile's
 *  picture, or a custom building drawn in its biome's colours (e.g. a 2x2 park as the park tiles: CustomDef.biomeArt). */
export function recolourPixels(px: Uint8ClampedArray | Uint8Array, variant: number, id: number): void {
  if (variant <= 0 || variant >= TERRAIN_VARIANTS) return;
  const swaps = swapsFor(variant, id);
  if (!swaps.size) return;
  for (let o = 0; o < px.length; o += 4) {
    const r = swaps.get((px[o] << 16) | (px[o + 1] << 8) | px[o + 2]);
    if (r === undefined) continue;
    px[o] = (r >> 16) & 255;
    px[o + 1] = (r >> 8) & 255;
    px[o + 2] = r & 255;
  }
}

/** Flat colours for the zoomed-out map: ground, its speck, and trees per biome; open water and ice. */
export function biomeMapColours(biome: Biome): { ground: RGB; speck: RGB; trees: RGB } {
  const p = GROUND_PALETTES[biome] ?? GROUND_PALETTES[Biome.Temperate];
  // boreal and snowy trees read as dark green from afar, not as their white snow caps
  const trees = biome === Biome.Boreal || biome === Biome.Snow ? p.leafDark : p.leaf;
  return { ground: hex(p.dirt), speck: hex(p.speck), trees: hex(trees) };
}
export const ICE_RGB: RGB = hex(ICE.water);
export const ICE_SPECK_RGB: RGB = hex(ICE.waterDark);

// ---- a tile's picture in a look (looks.ts) ----
// How much of a tile belongs to its frayed corners, per pixel: 1 at a corner, fading to 0 about two thirds of the
// way along the edges, turned into pixels with an ordered dither (the Micropolis way of shading).
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Is pixel (x, y) of a `size` px tile in the frayed corners `mask` (1 NE, 2 SE, 4 SW, 8 NW)? */
export function inCorners(mask: number, x: number, y: number, size: number): boolean {
  const corners: [number, number][] = [
    [size, 0],
    [size, size],
    [0, size],
    [0, 0],
  ];
  const full = size * 0.45,
    none = size * 0.8;
  let w = 0;
  for (let c = 0; c < 4; c++) {
    if (!(mask & (1 << c))) continue;
    const d = Math.hypot(x + 0.5 - corners[c][0], y + 0.5 - corners[c][1]);
    w = Math.max(w, Math.min(1, Math.max(0, (none - d) / (none - full))));
  }
  return (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 < w;
}

/**
 * Tile kind `kind`'s picture in look `look`: `src` is its Micropolis picture (`size` px square, RGBA), recoloured
 * for the look's biome (`recolour`: art with colours of its own, client/src/detail.ts); at a border, the frayed corners from the other biome (or open water, against ice).
 */
export function lookPixels(
  src: Uint8ClampedArray,
  size: number,
  look: number,
  kind: number,
  recolour: (px: Uint8ClampedArray, variant: number, kind: number) => void = recolourPixels,
): Uint8ClampedArray {
  const d = describeLook(look);
  const skin = (variant: number): Uint8ClampedArray => {
    const px = src.slice();
    recolour(px, variant, kind);
    return px;
  };
  if (d.kind === 'skin') return skin(d.biome * 2 + (d.frozen ? 1 : 0));
  const [main, corner] = d.kind === 'ground' ? [skin(d.a * 2), skin(d.b * 2)] : [skin(d.biome * 2 + 1), skin(d.biome * 2)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (!inCorners(d.mask, x, y, size)) continue;
      const o = (y * size + x) * 4;
      main[o] = corner[o];
      main[o + 1] = corner[o + 1];
      main[o + 2] = corner[o + 2];
      main[o + 3] = corner[o + 3];
    }
  return main;
}
