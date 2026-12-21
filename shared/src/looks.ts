// Tile looks: how a tile is drawn, as opposed to what it is.
//
// A tile value (tiles.ts) is the tile kind and its flags: everything the game does depends on those, and nothing
// else. How it is drawn follows from where it is: which biome's colours, whether its water is frozen, and at a
// border between two biomes (or between ice and open water), which corners fray into the other. The client works
// that out from the landscape (terrain.ts: a byte per tile, sent with each chunk and a ring of tiles around it) and
// draws the tile in that look: the Micropolis picture with the biome's colours swapped in (biomeart.ts lookPixels),
// made in the browser the first time it is needed.
//
// A look is a small number: the biome (bits 0-4), the other biome at a border (5-9), the corners that are in the
// other biome or open water (10-13: 1 NE, 2 SE, 4 SW, 8 NW), frozen (14) and which kind of look (15-16).
// Bits 22-30 of a tile value once held a look baked in by the server; saves from then (format 1 and 2) may still
// carry them (withoutOldLook clears them). Since format 3, bit 22 is BURIEDBIT and 23-30 stay clear (withoutLook).
import * as T from './tiles.ts';
import { Biome, BASE_BIOME_MASK, BASE_WATER, BASE_FROZEN, BIOME_COUNT } from './terrain.ts';
import { onWaterId } from './biomeart.ts';

/** Bits 22-30 of a tile value: a look old servers stamped on (save formats 1 and 2; bit 22 is BURIEDBIT since 3). */
export const LOOK_BITS = 0x1ff << 22;
/** A tile value with only what a tile has (kind + flags, BURIEDBIT among them). */
export const withoutLook = (v: number): number => v & T.TILE_BITS;
/** A tile value from a save of format 1 or 2 without the old look bits it may carry (kind + Micropolis' flags). */
export const withoutOldLook = (v: number): number => v & (T.LOMASK | T.ALLBITS);

// ---- looks ----
const SKIN = 0,
  GROUND = 1,
  ICE = 2;
/** bits per biome in a look (as in base.bin: BASE_BIOME_MASK) */
const BB = 5,
  BM = (1 << BB) - 1,
  OTHER = BB,
  MASK = 2 * BB,
  FROZEN = MASK + 4,
  KIND = FROZEN + 1;
/** A biome's plain picture, its water frozen or not. */
export const skinLook = (biome: Biome, frozen: boolean): number => biome | (frozen ? 1 << FROZEN : 0) | (SKIN << KIND);
/** Biome a's bare ground or trees with the `mask` corners frayed into biome b (b below a in BIOME_PRECEDENCE). */
export const groundLook = (a: Biome, b: Biome, mask: number): number => a | (b << OTHER) | (mask << MASK) | (GROUND << KIND);
/** Frozen water of `biome` with the `mask` corners open. */
export const iceLook = (biome: Biome, mask: number): number => biome | (mask << MASK) | (1 << FROZEN) | (ICE << KIND);
/** Every look is below this. */
export const LOOK_SPAN = 1 << (KIND + 2);

export type LookInfo =
  | { kind: 'skin'; biome: Biome; frozen: boolean }
  | { kind: 'ground'; a: Biome; b: Biome; mask: number }
  | { kind: 'ice'; biome: Biome; mask: number };
export function describeLook(look: number): LookInfo {
  const k = look >> KIND,
    biome = (look & BM) as Biome;
  if (k === GROUND) return { kind: 'ground', a: biome, b: ((look >> OTHER) & BM) as Biome, mask: (look >> MASK) & 15 };
  if (k === ICE) return { kind: 'ice', biome, mask: (look >> MASK) & 15 };
  return { kind: 'skin', biome, frozen: ((look >> FROZEN) & 1) === 1 };
}

/** Which biome's ground wins a border: transitions are drawn inside the tiles of the higher one. */
export const BIOME_PRECEDENCE: readonly Biome[] = [
  Biome.Snow,
  Biome.Boreal,
  Biome.Tundra,
  Biome.Oceanic,
  Biome.Mediterranean,
  Biome.Temperate,
  Biome.Tropical,
  Biome.Steppe,
  Biome.Desert,
  // the Moon's: the brighter wins a border, so bright crater rims fray into the dark maria
  Biome.Regolith5,
  Biome.Regolith4,
  Biome.Regolith3,
  Biome.Regolith2,
  Biome.Regolith1,
  Biome.Regolith0,
  // Mars': the ice caps, then the brighter dust over the darker sand and basalt
  Biome.PolarCap,
  Biome.Rust5,
  Biome.Rust4,
  Biome.Rust3,
  Biome.Rust2,
  Biome.Rust1,
  Biome.Rust0,
  // Venus': the rougher, brighter ground over the smooth lava
  Biome.Basalt5,
  Biome.Basalt4,
  Biome.Basalt3,
  Biome.Basalt2,
  Biome.Basalt1,
  Biome.Basalt0,
];
const RANK: number[] = Array(BASE_BIOME_MASK + 1).fill(0);
BIOME_PRECEDENCE.forEach((b, i) => {
  RANK[b] = i;
});

// ---- which kinds get which art ----
/** Kinds that blend at a biome border: bare ground and trees. */
export const GROUND_TRANSITION_KINDS: readonly number[] = [T.DIRT, 1, ...Array.from({ length: T.WOODS_HIGH - T.WOODS_LOW + 1 }, (_, i) => T.WOODS_LOW + i)];
/** Kinds that blend where ice meets open water: water and shore. */
export const ICE_TRANSITION_KINDS: readonly number[] = Array.from({ length: T.WATER_HIGH - T.WATER_LOW + 1 }, (_, i) => T.WATER_LOW + i);
/** Kinds whose water freezes (water, shore, bridges, underwater lines, offshore wind). */
export const FROZEN_KINDS: readonly number[] = Array.from({ length: T.ART_KINDS }, (_, i) => i).filter((i) => onWaterId(i));

const kindTable = (list: readonly number[]): Uint8Array => {
  const t = new Uint8Array(T.LOMASK + 1);
  for (const k of list) t[k] = 1;
  return t;
};
// ---- a look's picture sheet (the server's /skins/<look>.png) ----
/** Columns of a look's picture sheet, as in tiles.png. */
export const LOOK_SHEET_COLS = 16;
/**
 * The art kinds a look's picture sheet holds, in order (left to right, top to bottom, LOOK_SHEET_COLS a row): only
 * those that can be drawn in it. null: a plain biome's sheet, which holds every art kind where tiles.png has it.
 */
export function lookSheetKinds(look: number): readonly number[] | null {
  const d = describeLook(look);
  if (d.kind === 'ground') return GROUND_TRANSITION_KINDS;
  if (d.kind === 'ice') return ICE_TRANSITION_KINDS;
  return d.frozen ? FROZEN_KINDS : null;
}
/** Is `look` one lookIn can give (the server makes sheets for those only)? */
export function validLook(look: number): boolean {
  if (!Number.isInteger(look) || look < 0 || look >= LOOK_SPAN) return false;
  const d = describeLook(look);
  if (d.kind === 'ground') return d.a < BIOME_COUNT && d.b < BIOME_COUNT && d.mask > 0 && groundLook(d.a, d.b, d.mask) === look;
  if (d.kind === 'ice') return d.biome < BIOME_COUNT && iceLook(d.biome, d.mask) === look;
  return d.biome < BIOME_COUNT && skinLook(d.biome, d.frozen) === look;
}

const GROUND_OF = kindTable(GROUND_TRANSITION_KINDS),
  ICE_OF = kindTable(ICE_TRANSITION_KINDS),
  FROZEN_OF = kindTable(FROZEN_KINDS);
/** The terrain bits that decide a look: two tiles alike in these draw alike. */
const ALIKE = BASE_BIOME_MASK | BASE_WATER | BASE_FROZEN;

// ---- the look of a tile at a place ----
/**
 * Look for a tile of `kind` at index `i` of a block of terrain bytes `w` wide (terrain.ts) with at least a tile
 * all round it: a chunk's terrain and its ring (chunkTerrain). Borders are Wang-style: each corner of a tile takes
 * the lowest-precedence biome of the four tiles that meet there, so the higher biome's border tiles fray into the
 * lower one. Ice works the same way against open water.
 */
export function lookIn(base: Uint8Array, w: number, i: number, kind: number): number {
  const own = base[i],
    biome = (own & BASE_BIOME_MASK) as Biome,
    frozenHere = (own & BASE_FROZEN) !== 0;
  // only bare ground, trees and water blend at borders; everything else just takes its place's skin
  const ice = ICE_OF[kind] === 1 && frozenHere;
  if (!ice && GROUND_OF[kind] === 0) return skinLook(biome, FROZEN_OF[kind] === 1 && frozenHere);
  const a = i - w,
    c = i + w;
  const n = base[a],
    ne = base[a + 1],
    e = base[i + 1],
    se = base[c + 1],
    so = base[c],
    sw = base[c - 1],
    we = base[i - 1],
    nw = base[a - 1];
  // nearly every tile is surrounded by more of the same: its plain skin
  const k = own & ALIKE;
  if (
    (n & ALIKE) === k &&
    (ne & ALIKE) === k &&
    (e & ALIKE) === k &&
    (se & ALIKE) === k &&
    (so & ALIKE) === k &&
    (sw & ALIKE) === k &&
    (we & ALIKE) === k &&
    (nw & ALIKE) === k
  )
    return skinLook(biome, ice);
  if (ice) {
    // a corner is open water when any water tile that meets there is open
    const mask =
      (open(n) || open(ne) || open(e) ? 1 : 0) |
      (open(e) || open(se) || open(so) ? 2 : 0) |
      (open(so) || open(sw) || open(we) ? 4 : 0) |
      (open(we) || open(nw) || open(n) ? 8 : 0);
    return mask === 0 ? skinLook(biome, true) : mask === 15 ? skinLook(biome, false) : iceLook(biome, mask);
  }
  // each corner takes the lowest-precedence biome among the four tiles meeting there
  const c0 = lowest(biome, n, ne, e),
    c1 = lowest(biome, e, se, so),
    c2 = lowest(biome, so, sw, we),
    c3 = lowest(biome, we, nw, n);
  if (c0 === biome && c1 === biome && c2 === biome && c3 === biome) return skinLook(biome, false);
  // the other biome: the one at most corners (rarely more than one differs)
  let other = -1,
    best = 0;
  for (const cc of [c0, c1, c2, c3]) {
    if (cc === biome) continue;
    const m = +(c0 === cc) + +(c1 === cc) + +(c2 === cc) + +(c3 === cc);
    if (m > best) {
      best = m;
      other = cc;
    }
  }
  const mask = (c0 === other ? 1 : 0) | (c1 === other ? 2 : 0) | (c2 === other ? 4 : 0) | (c3 === other ? 8 : 0);
  return mask === 15 ? skinLook(other as Biome, false) : groundLook(biome, other as Biome, mask);
}
const open = (b: number): boolean => (b & (BASE_WATER | BASE_FROZEN)) === BASE_WATER;
function lowest(biome: Biome, a: number, b: number, c: number): Biome {
  let low = biome;
  const ba = (a & BASE_BIOME_MASK) as Biome,
    bb = (b & BASE_BIOME_MASK) as Biome,
    bc = (c & BASE_BIOME_MASK) as Biome;
  if (RANK[ba] > RANK[low]) low = ba;
  if (RANK[bb] > RANK[low]) low = bb;
  if (RANK[bc] > RANK[low]) low = bc;
  return low;
}

// ---- a chunk's terrain ----
/** A chunk's terrain block is RING_W x RING_W bytes: the chunk and a tile all round it. */
export const ringWidth = (chunk: number): number => chunk + 2;
/** Index in a chunk's terrain block of the chunk's tile (dx, dy) (-1 and `chunk` are the ring). */
export const ringIndex = (dx: number, dy: number, chunk: number): number => (dy + 1) * (chunk + 2) + dx + 1;
