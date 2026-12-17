// Dust on a Moon base's solar arrays (docs/moon-survival.md, Dusty solar arrays): it gathers slowly, landings and
// launches close by throw more, so do helium 3 mines at work, and the crew with no job cleans it off. An array's dust is the share of its power it
// loses, 0 (clean) to DUST_MAX. lunarlife.ts's steps move it on; the server keeps it (moonbases.ts).

/** What a clean array gathers in a day... */
export const DUST_DAY = 0.01;
/** ... less the dustier it is, and none at this: the most an array loses. */
export const DUST_MAX = 0.4;
/** What a landing or launch throws on a clean array right beside it (less on a dusty one, as above)... */
export const BLAST_DUST = 0.1;
/** ... falling to nothing this many tiles away, from a landing pad or from the bare ground. */
export const BLAST_REACH = 8;
export const BLAST_REACH_BARE = 16;
/** What a helium 3 mine at work throws in a day on a clean array right beside it, falling to nothing this many tiles away. */
export const MINE_DUST_DAY = 0.03;
export const MINE_REACH = 8;
/** What one crew member cleans off in a day: what eight arrays gather. */
export const CLEAN_DAY = 0.08;
/** The map shows an array dusty from here, and very dusty from here. */
export const DUSTY = 0.05;
export const VERY_DUSTY = 0.2;
/** Arrays with less than this aren't worth a word. */
export const DUST_SEEN = 0.01;

/** How an array looks: clean, dusty or very dusty. */
export type DustLook = 0 | 1 | 2;
export const dustLook = (dust: number): DustLook => (dust >= VERY_DUSTY ? 2 : dust >= DUSTY ? 1 : 0);

/** `dust` with `more` thrown on it: less sticks the dustier it is. */
const settle = (dust: number, more: number): number => Math.min(DUST_MAX, dust + more * (1 - dust / DUST_MAX));

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Tiles between the edges of two footprints (0: they touch). */
export const tilesApart = (a: Rect, b: Rect): number => Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w, a.y - b.y - b.h, b.y - a.y - a.h);

/** An array's dust after a landing or launch `tiles` away, on a landing pad or (`pad` false) on the bare ground. */
export const blasted = (dust: number, tiles: number, pad: boolean): number =>
  settle(dust, BLAST_DUST * Math.max(0, 1 - tiles / (pad ? BLAST_REACH : BLAST_REACH_BARE)));

/** What a helium 3 mine `tiles` away throws on a clean array in a day, while it works. */
export const mineDust = (tiles: number): number => MINE_DUST_DAY * Math.max(0, 1 - tiles / MINE_REACH);

/** The array the crew cleans: the one begun (`now`, an index into `dust`) till it's clean, then the dustiest, the first
 *  of equals. So it changes only as each is done. -1: all are clean. */
export function toClean(dust: readonly number[], now = -1): number {
  if (dust[now] > 0) return now;
  let k = -1;
  for (let i = 0; i < dust.length; i++) if (dust[i] > (k < 0 ? 0 : dust[k])) k = i;
  return k;
}

/** The arrays' `dust` moved on by `hours` in place, `crew` cleaning, the one begun first (toClean); `thrown`: what each
 *  gets in a day on top, from mines (mineDust). Returns the one they're at now, or -1. */
export function moveDust(dust: number[], hours: number, crew: number, cleaning = -1, thrown?: readonly number[]): number {
  for (let i = 0; i < dust.length; i++) dust[i] = settle(dust[i], ((DUST_DAY + (thrown?.[i] ?? 0)) * hours) / 24);
  if (crew <= 0) return -1;
  let work = (crew * CLEAN_DAY * hours) / 24;
  let k = toClean(dust, cleaning);
  while (k >= 0 && work > 0) {
    const off = Math.min(work, dust[k]);
    dust[k] -= off;
    work -= off;
    k = toClean(dust, k);
  }
  return k;
}
