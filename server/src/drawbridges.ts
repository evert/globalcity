// Drawbridges (Micropolis simulate.cpp doBridge, GPLv3; see ATTRIBUTION.md): a straight bridge of at least 5 tiles opens
// for a ship sailing near (within OPEN_RANGE tiles) and closes once none is (beyond CLOSE_RANGE, a little later). Open,
// its middle three deck tiles become water (the middle one BRWH/BRWV) and the decks either side are drawn as raised
// halves (HBRDG0-3 / VBRDG0-3), exactly as Micropolis lays them out; the road is cut while it is open. Micropolis only
// opens bridges over its shipping channel; GlobalCity has none, so a long enough bridge opens wherever it is.
import { LOMASK, BULLBIT, HBRIDGE, VBRIDGE, BRWH, BRWV, HBRDG0, VBRDG0, RIVER, CHUNK, isWater, inWorld } from '@globalcity/shared';
import type { World } from './world.ts';

/** Micropolis' ship distances (300 and 340 px, Manhattan), in tiles. */
export const OPEN_RANGE = 19;
export const CLOSE_RANGE = 21;
/** Micropolis closes an open bridge on one pass in four once the ship has gone. */
const CLOSE_CHANCE = 0.25;
/** The shortest bridge that opens: the gap and a raised half on either side. */
const MIN_SPAN = 5;

// Micropolis' tables: offsets from the middle of the bridge, and the tiles of the open bridge (HBRTAB / VBRTAB)
const H_OFFS: readonly [number, number][] = [
  [-2, -1],
  [2, -1],
  [-2, 0],
  [-1, 0],
  [0, 0],
  [1, 0],
  [2, 0],
];
const H_OPEN = [HBRDG0 + 1, HBRDG0 + 3, HBRDG0, RIVER, BRWH, RIVER, HBRDG0 + 2];
const V_OFFS: readonly [number, number][] = [
  [0, -2],
  [1, -2],
  [0, -1],
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 2],
];
const V_OPEN = [VBRDG0, VBRDG0 + 1, RIVER, BRWV, RIVER, VBRDG0 + 2, VBRDG0 + 3];

interface OpenBridge {
  /** the tiles written when it opened, and what was there before (restored on closing, if still as written) */
  tiles: { x: number; y: number; was: number; now: number }[];
  x: number;
  y: number;
}

export class Drawbridges {
  /** open bridges by the world index of their middle tile */
  readonly open = new Map<number, OpenBridge>();

  /** One tick: open the bridges near ships (positions in tiles), close those no ship is near any more. */
  step(world: World, ships: readonly { x: number; y: number }[], random: () => number = Math.random): void {
    for (const s of ships) {
      const sx = Math.round(s.x),
        sy = Math.round(s.y);
      for (let dy = -OPEN_RANGE; dy <= OPEN_RANGE; dy++)
        for (let dx = -OPEN_RANGE + Math.abs(dy); dx <= OPEN_RANGE - Math.abs(dy); dx++) {
          const x = sx + dx,
            y = sy + dy;
          if (!inWorld(x, y, world.W, world.H)) continue;
          const id = world.get(x, y) & LOMASK;
          if (id === HBRIDGE || id === VBRIDGE) this.tryOpen(world, x, y);
        }
    }
    for (const [i, b] of this.open) {
      const near = ships.some((s) => Math.abs(Math.round(s.x) - b.x) + Math.abs(Math.round(s.y) - b.y) <= CLOSE_RANGE);
      if (!near && random() < CLOSE_CHANCE) {
        for (const t of b.tiles) if (world.get(t.x, t.y) === t.now) world.set(t.x, t.y, t.was); // (unless bulldozed or rebuilt)
        this.open.delete(i);
      }
    }
  }

  /** Open the bridge that bridge tile (x, y) is part of, if it can open (drawbridgeAt). */
  private tryOpen(world: World, x: number, y: number): void {
    const at = drawbridgeAt(world, x, y);
    if (!at) return;
    const { cx, cy, horizontal } = at;
    const key = cy * world.W + cx;
    if (this.open.has(key)) return;
    const offs = horizontal ? H_OFFS : V_OFFS,
      tiles = horizontal ? H_OPEN : V_OPEN;
    const b: OpenBridge = { x: cx, y: cy, tiles: [] };
    for (let k = 0; k < offs.length; k++) {
      const tx = cx + offs[k][0],
        ty = cy + offs[k][1];
      const was = world.get(tx, ty);
      world.set(tx, ty, tiles[k] === RIVER ? RIVER : tiles[k] | BULLBIT);
      b.tiles.push({ x: tx, y: ty, was, now: world.get(tx, ty) });
    }
    this.open.set(key, b);
  }
}

/**
 * The drawbridge that closed bridge tile (x, y) is part of: its middle tile, when it can open (at least MIN_SPAN deck
 * tiles, and water beside the deck where the raised halves stand); null otherwise. Ships sail through its middle three
 * tiles (shipping.ts).
 */
export function drawbridgeAt(world: Pick<World, 'get' | 'W' | 'H'>, x: number, y: number): { cx: number; cy: number; horizontal: boolean } | null {
  const id = world.get(x, y) & LOMASK;
  if (id !== HBRIDGE && id !== VBRIDGE) return null;
  const horizontal = id === HBRIDGE;
  const [ax, ay] = horizontal ? [1, 0] : [0, 1];
  const isDeck = (k: number): boolean => inWorld(x + ax * k, y + ay * k, world.W, world.H) && (world.get(x + ax * k, y + ay * k) & LOMASK) === id;
  let lo = 0,
    hi = 0;
  while (isDeck(lo - 1)) lo--;
  while (isDeck(hi + 1)) hi++;
  if (hi - lo + 1 < MIN_SPAN) return null;
  const mid = lo + Math.floor((hi - lo) / 2);
  const cx = x + ax * mid,
    cy = y + ay * mid;
  // the raised halves stand over water beside the deck
  for (const [ox, oy] of horizontal ? H_OFFS : V_OFFS) {
    const tx = cx + ox,
      ty = cy + oy;
    if (!inWorld(tx, ty, world.W, world.H)) return null;
    const v = world.get(tx, ty);
    if ((v & LOMASK) !== id && !isWater(v)) return null;
  }
  return { cx, cy, horizontal };
}

/** Boot: close every bridge a save left open, in these plots (its record went with the old server): the deck back
 *  across the gap, water where the raised halves were. Returns how many. */
export function closeSavedBridges(world: World, chunks: Iterable<{ cx: number; cy: number }>): number {
  let n = 0;
  for (const { cx, cy } of chunks)
    for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++)
      for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) {
        const id = world.get(x, y) & LOMASK;
        if (id !== BRWH && id !== BRWV) continue;
        const offs = id === BRWH ? H_OFFS : V_OFFS,
          open = id === BRWH ? H_OPEN : V_OPEN,
          deck = id === BRWH ? HBRIDGE : VBRIDGE;
        for (let k = 0; k < offs.length; k++) {
          const tx = x + offs[k][0],
            ty = y + offs[k][1];
          if (!inWorld(tx, ty, world.W, world.H)) continue;
          const t = world.get(tx, ty) & LOMASK;
          if (t !== open[k] && !(open[k] === RIVER && isWater(world.get(tx, ty)))) continue;
          // the deck is where the open bridge's deck row (or column) is; the raised halves' tops go back to water
          const onDeck = id === BRWH ? offs[k][1] === 0 : offs[k][0] === 0;
          world.set(tx, ty, onDeck ? deck | BULLBIT : RIVER);
        }
        n++;
      }
  return n;
}
