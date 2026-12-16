// The landscape the world was generated with (data/world-*/base.bin, one byte per tile): biome, forest, water,
// frozen. It never changes after generation. The server keeps it next to the tiles: it decides each tile's
// look (looks.ts), whether water is frozen (ships, ports), and what grows back on rubble.

/** Ground palettes. Water tiles carry the biome of the land next to them, so shorelines draw that ground. */
import { copy } from './copy/index.ts';

export enum Biome {
  /** Micropolis brown dirt and green trees: the humid subtropical and dry-winter climates and the warm continental ones
   *  (Koppen Cfa, Cw*, warm D) */
  Temperate = 0,
  /** sand, hardly any trees (Koppen BW) */
  Desert = 1,
  /** dry grass and scrub (Koppen BS) */
  Steppe = 2,
  /** treeless, pale grey-green (Koppen ET) */
  Tundra = 3,
  /** snowy ground and snow-laden conifers (subarctic Koppen D*c, D*d) */
  Boreal = 4,
  /** ice sheets and glaciers: Antarctica, Greenland, mountain glaciers, the Antarctic ice shelves (Koppen EF) */
  Snow = 5,
  /** green meadow and darker woods: the wet oceanic climates (Koppen Cfb, Cfc: the Netherlands, Britain, Ireland,
   *  northern France and Germany, Denmark, New Zealand, the Pacific Northwest, southern Chile) */
  Oceanic = 6,
  /** red earth and deep green jungle: rainforest, monsoon and savanna (Koppen A: the Amazon, the Congo, India,
   *  South-East Asia, northern Australia) */
  Tropical = 7,
  /** straw-coloured dry grass and olive scrub: the dry-summer climates (Koppen Cs*: around the Mediterranean,
   *  California, central Chile, the Cape, south-west Australia) */
  Mediterranean = 8,
  /** the Moon's ground: six shades of regolith, dark maria (0) to bright highlands and crater rims (5), from the real
   *  albedo and a hillshade (tools/src/gen-moon.ts). Only the Moon has them; the Earth's biomes never meet them. */
  Regolith0 = 9,
  Regolith1 = 10,
  Regolith2 = 11,
  Regolith3 = 12,
  Regolith4 = 13,
  Regolith5 = 14,
  /** Mars' ground: six shades of rusty regolith, dark basalt sand (0: Syrtis Major, Acidalia) to bright dust (5:
   *  Tharsis, Arabia, Elysium), from the real colour and a hillshade (tools/src/gen-mars.ts). */
  Rust0 = 15,
  Rust1 = 16,
  Rust2 = 17,
  Rust3 = 18,
  Rust4 = 19,
  Rust5 = 20,
  /** Mars' polar caps: water ice (and in the south a skin of dry ice) under a film of red dust */
  PolarCap = 21,
  /** Venus' ground: six shades of basalt in the orange light under its clouds, smooth lava plains (0) to rough
   *  highlands (5), from Magellan's radar and a hillshade (tools/src/gen-venus.ts). */
  Basalt0 = 22,
  Basalt1 = 23,
  Basalt2 = 24,
  Basalt3 = 25,
  Basalt4 = 26,
  Basalt5 = 27,
}
export const BIOME_COUNT = 28;
export const BIOME_NAMES: readonly string[] = [
  'temperate',
  'desert',
  'steppe',
  'tundra',
  'boreal',
  'snow',
  'oceanic',
  'tropical',
  'mediterranean',
  'regolith0',
  'regolith1',
  'regolith2',
  'regolith3',
  'regolith4',
  'regolith5',
  'rust0',
  'rust1',
  'rust2',
  'rust3',
  'rust4',
  'rust5',
  'polarcap',
  'basalt0',
  'basalt1',
  'basalt2',
  'basalt3',
  'basalt4',
  'basalt5',
];
/** What players see a biome called (the World dialog). */
export const BIOME_LABELS: Record<Biome, string> = {
  [Biome.Temperate]: copy.terrain.biomeLabels.Temperate,
  [Biome.Desert]: copy.terrain.biomeLabels.Desert,
  [Biome.Steppe]: copy.terrain.biomeLabels.Steppe,
  [Biome.Tundra]: copy.terrain.biomeLabels.Tundra,
  [Biome.Boreal]: copy.terrain.biomeLabels.Boreal,
  [Biome.Snow]: copy.terrain.biomeLabels.Snow,
  [Biome.Oceanic]: copy.terrain.biomeLabels.Oceanic,
  [Biome.Tropical]: copy.terrain.biomeLabels.Tropical,
  [Biome.Mediterranean]: copy.terrain.biomeLabels.Mediterranean,
  [Biome.Regolith0]: copy.terrain.biomeLabels.Regolith0,
  [Biome.Regolith1]: copy.terrain.biomeLabels.Regolith1,
  [Biome.Regolith2]: copy.terrain.biomeLabels.Regolith2,
  [Biome.Regolith3]: copy.terrain.biomeLabels.Regolith3,
  [Biome.Regolith4]: copy.terrain.biomeLabels.Regolith4,
  [Biome.Regolith5]: copy.terrain.biomeLabels.Regolith5,
  [Biome.Rust0]: copy.terrain.biomeLabels.Rust0,
  [Biome.Rust1]: copy.terrain.biomeLabels.Rust1,
  [Biome.Rust2]: copy.terrain.biomeLabels.Rust2,
  [Biome.Rust3]: copy.terrain.biomeLabels.Rust3,
  [Biome.Rust4]: copy.terrain.biomeLabels.Rust4,
  [Biome.Rust5]: copy.terrain.biomeLabels.Rust5,
  [Biome.PolarCap]: copy.terrain.biomeLabels.PolarCap,
  [Biome.Basalt0]: copy.terrain.biomeLabels.Basalt0,
  [Biome.Basalt1]: copy.terrain.biomeLabels.Basalt1,
  [Biome.Basalt2]: copy.terrain.biomeLabels.Basalt2,
  [Biome.Basalt3]: copy.terrain.biomeLabels.Basalt3,
  [Biome.Basalt4]: copy.terrain.biomeLabels.Basalt4,
  [Biome.Basalt5]: copy.terrain.biomeLabels.Basalt5,
};

/** The base.bin layout version: base.json "version", written by the generators and read by the server (a world
 *  without one is version 1, converted on load). Bump it when the layout below changes. */
export const BASE_VERSION = 2;

/** base.bin byte layout: the biome is bits 0-4 (version 2 worlds before Mars only used 0-3; bit 4 was always clear) */
export const BASE_BIOME_MASK = 0x1f;
/** the tile was generated as forest */
export const BASE_TREES = 0x20;
/** frozen water (only with BASE_WATER): ice for at least half of the year. Still water in the game (bridges,
 *  no zones), but ships can't cross it and it doesn't count as open water for seaports or offshore wind. */
export const BASE_FROZEN = 0x40;
/** the tile was generated as water */
export const BASE_WATER = 0x80;

export const baseBiome = (b: number): Biome => (b & BASE_BIOME_MASK) as Biome;
export const baseIsWater = (b: number): boolean => (b & BASE_WATER) !== 0;
export const baseIsFrozen = (b: number): boolean => (b & (BASE_WATER | BASE_FROZEN)) === (BASE_WATER | BASE_FROZEN);
export const baseIsForest = (b: number): boolean => (b & (BASE_WATER | BASE_TREES)) === BASE_TREES;

/** The base.bin layout of version 1 worlds (the `main` branch's data/world, base.json without a version): a byte
 *  per tile, 0 water, 1 land, 2 forest. */
export const BASE_V1_WATER = 0,
  BASE_V1_FOREST = 2;
/** A version 1 base.bin byte in today's layout: water, forest or land, all temperate (v1 worlds have no biomes). */
export const fromBaseV1 = (b: number): number => (b === BASE_V1_WATER ? BASE_WATER : b === BASE_V1_FOREST ? BASE_TREES : 0);

// ---- seasonal ice (ice.bin, docs/world-format.md) ----
/** ice.bin holds one 12-bit month mask per ICE_BLOCK x ICE_BLOCK tiles: bit m set = the water there is frozen in
 *  month m (0 = January). The game freezes and thaws water with the real month; base.bin's frozen bit is then
 *  the current month's, not "half the year or more". */
export const ICE_BLOCK = 4;
/** Months of the year lakes and rivers are frozen, by Koppen-Geiger class (Beck et al. legend), in the northern
 *  hemisphere (the southern is six months on): the colder the winter, the longer. D*a 2 months, D*b 4, D*c 6,
 *  D*d 8, ET 9, EF all year. Milder climates don't freeze. */
export function inlandIceMonths(koppen: number, lat: number): number {
  const span = [17, 21, 25].includes(koppen)
    ? [0, 1]
    : [18, 22, 26].includes(koppen)
      ? [11, 0, 1, 2]
      : [19, 23, 27].includes(koppen)
        ? [10, 11, 0, 1, 2, 3]
        : [20, 24, 28].includes(koppen)
          ? [9, 10, 11, 0, 1, 2, 3, 4]
          : koppen === 29
            ? [9, 10, 11, 0, 1, 2, 3, 4, 5]
            : koppen === 30
              ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
              : [];
  let mask = 0;
  for (const m of span) mask |= 1 << (lat < 0 ? (m + 6) % 12 : m);
  return mask;
}
/** How many months of the year a mask is frozen. */
export const iceMonthCount = (mask: number): number => {
  let n = 0;
  for (let m = 0; m < 12; m++) n += (mask >> m) & 1;
  return n;
};

/** Biome palettes times frozen or not: the skins of the tile art (see looks.ts and biomeart.ts). */
export const TERRAIN_VARIANTS = BIOME_COUNT * 2;
