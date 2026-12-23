// The container terminal (docs/goods-market.md): unlocked by a city's first trade. It is a station for freight trains, its
// track running through it as Grand Central's does, and with open water beside it a port for container ships too: a quay
// on that side, where a ship lies while the crane works it. The five kinds are one building: four with their quay to
// the north, south, east or west, and one inland without.
import { GOODS, MARKET_GOOD_IDS, type GoodId, type GoodsStock } from './goods.ts';
import { copy } from './copy/index.ts';

/** The milestone it comes with: goods bought or sold, and delivered (PlayerRecord.traded). */
export const TRADE_MILESTONE = { id: 'firsttrade', name: copy.market.milestone.name, unlock: copy.market.milestone.unlock } as const;

export const TERMINAL_W = 8,
  TERMINAL_H = 5;
export const TERMINAL_SIDES = ['n', 's', 'e', 'w'] as const;
export type TerminalSide = (typeof TERMINAL_SIDES)[number];
export type TerminalKind = `terminal_${TerminalSide | 'inland'}`;
export const TERMINAL_KINDS: readonly TerminalKind[] = [...TERMINAL_SIDES.map((s) => `terminal_${s}` as const), 'terminal_inland'];
export const isTerminal = (kind: string | undefined): kind is TerminalKind => !!kind && (TERMINAL_KINDS as readonly string[]).includes(kind);
/** The side its quay is on (null: inland). */
export const terminalSide = (kind: TerminalKind): TerminalSide | null => (kind === 'terminal_inland' ? null : (kind.slice(-1) as TerminalSide));
/** The footprint row its track is on: away from the quay (to the east or west the track runs up to it). */
export const terminalRailRow = (kind: TerminalKind): number => (kind === 'terminal_s' ? 0 : TERMINAL_H - 1);

/** A ship lies along this many tiles of open water... */
const BERTH_LONG = 4,
  // ...of which, right against the quay, this many at least (a slanting shore: the ship lies a little further out)
  BERTH_TOUCH = 2;
export interface Berth {
  x: number;
  y: number;
  /** how far a ship closes in from there to lie at the quay (tiles) */
  close: number;
}
/** Where a ship lies at a terminal at (x0, y0) with its quay to `side`: the water tile a ship
 *  sails to, by its middle, and how far it closes in from there; the stretch of open water nearest the quay's middle, a straight one first. Null: there is
 *  none. */
export function terminalBerth(side: TerminalSide, x0: number, y0: number, open: (x: number, y: number) => boolean): Berth | null {
  const across = side === 'n' || side === 's';
  const long = across ? TERMINAL_W : TERMINAL_H,
    mid = (long - BERTH_LONG) / 2;
  const at = (i: number, d: number): boolean =>
    side === 'n'
      ? open(x0 + i, y0 - d)
      : side === 's'
        ? open(x0 + i, y0 + TERMINAL_H - 1 + d)
        : side === 'e'
          ? open(x0 + TERMINAL_W - 1 + d, y0 + i)
          : open(x0 - d, y0 + i);
  let best: { s: number; full: boolean } | null = null;
  const starts = Array.from({ length: long - BERTH_LONG + 1 }, (_, i) => i).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  for (const s of starts) {
    const row = [0, 1, 2, 3].map((i) => s + i);
    if (!row.every((i) => at(i, 2))) continue;
    const touch = row.filter((i) => at(i, 1)).length,
      full = touch === BERTH_LONG;
    if (touch >= BERTH_TOUCH && (!best || (full && !best.full))) best = { s, full };
  }
  if (!best) return null;
  const m = best.s + BERTH_LONG / 2,
    // (a ship's middle lies half a tile off the quay, or one; a tile's corner is one off to the south and east, two to
    // the north and west)
    close = (best.full ? 0.5 : 0) + (side === 'n' || side === 'w' ? 1 : 0);
  if (side === 'n') return { x: x0 + m, y: y0 - 2, close };
  if (side === 's') return { x: x0 + m, y: y0 + TERMINAL_H + 1, close };
  return { x: side === 'e' ? x0 + TERMINAL_W + 1 : x0 - 2, y: y0 + m, close };
}
/** Which terminal stands at (x0, y0): its quay where a ship can lie (south first: it shows best), or inland. */
export function terminalKindAt(x0: number, y0: number, open: (x: number, y: number) => boolean): TerminalKind {
  const side = (['s', 'n', 'e', 'w'] as const).find((s) => terminalBerth(s, x0, y0, open));
  return side ? `terminal_${side}` : 'terminal_inland';
}

/** The most a city holds of a good. */
export const cityHolds = (good: GoodId, built: Record<string, number> | undefined): number =>
  (built?.terminal ?? 0) > 0 ? GOODS[good].terminalMax : GOODS[good].cityMax;
/** Its yard's pictures: how high its containers stand for what it holds, 0 (hardly any) to STACK_LEVELS - 1; and again
 *  with steel coils beside them, from COILS_FROM_T; and all those again with racks of glass, from PANES_FROM_T. */
export const STACK_LEVELS = 5,
  STACK_FRAMES = 4 * STACK_LEVELS;
const COILS_FROM_T = 100,
  PANES_FROM_T = 50;
export function stacksOf(goods: GoodsStock | undefined): number {
  const full = Math.max(0, ...MARKET_GOOD_IDS.map((g) => (goods?.[g] ?? 0) / GOODS[g].terminalMax));
  return (
    Math.min(STACK_LEVELS - 1, Math.ceil(full * (STACK_LEVELS - 1))) +
    ((goods?.steel ?? 0) >= COILS_FROM_T ? STACK_LEVELS : 0) +
    ((goods?.glass ?? 0) >= PANES_FROM_T ? 2 * STACK_LEVELS : 0)
  );
}
/** Goods change between a train and a ship here in this long; and a train or ship stands this long as it loads before
 *  its journey and unloads after. */
export const TERMINAL_TRANSFER_MS = 5000;
