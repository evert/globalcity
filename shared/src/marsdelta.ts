// What changed on the Mars map, and in a mayor's rover panel, since the last message (ServerMsg 'marsRoversDelta',
// 'marsRoverDelta'): while rovers drive the server tells each page only that, not every rover's tracks again. A page
// gets the whole state when it starts watching (or asks again, its version not the one a change is from: marsV); a
// change names the version it is from (`base`) and the one it makes (`v`).
import type { MarsRoverInfo, MarsShield, MarsWreck, MyMarsRover, RoverLogEntry, RoverStep } from './marsrover.ts';

/** A list that changed at its ends: the first `drop` of the old one gone, then `add` after what is left. */
export type Tail<T> = [drop: number, add: T[]];

/** old → cur as a Tail: the fewest dropped (in steps of `stride`) for what is left of old to start cur. */
export function tailOf<T>(old: readonly T[], cur: readonly T[], same: (a: T, b: T) => boolean = Object.is, stride = 1): Tail<T> {
  for (let d = 0; d < old.length; d += stride) {
    const n = old.length - d;
    if (n > cur.length) continue;
    let ok = true;
    for (let i = 0; ok && i < n; i++) ok = same(old[d + i], cur[i]);
    if (ok) return [d, cur.slice(n)];
  }
  return [old.length, cur.slice()];
}
export const applyTail = <T>(old: readonly T[], [drop, add]: Tail<T>): T[] => old.slice(drop).concat(add);

const sameStep = (a: RoverStep, b: RoverStep): boolean => a.at === b.at && a.op === b.op && a.x === b.x && a.y === b.y && a.dir === b.dir && a.ms === b.ms;
const sameJson = (a: unknown, b: unknown): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Everyone's Mars map as a page has it (ServerMsg 'marsRovers'), and its version. */
export interface MarsMapState {
  v: number;
  rovers: MarsRoverInfo[];
  wrecks: MarsWreck[];
  shields: MarsShield[];
}
/** A rover that changed: its place (i) in the new list; `r` whole (a new one), or what of it changed: fields set or
 *  gone, its tracks (x, y pairs) and its path as tails. */
export interface MarsRoverPatch {
  i: number;
  r?: MarsRoverInfo;
  set?: Partial<MarsRoverInfo>;
  del?: (keyof MarsRoverInfo)[];
  tracks?: Tail<number>;
  path?: Tail<RoverStep>;
}
/** The map's change from version `base` to `v`: `from` (when the rovers came or went or moved in the list) the old
 *  place of each new one (-1: new, whole in `rovers`); the wrecks and shields whole, when they changed. */
export interface MarsMapDelta {
  base: number;
  v: number;
  from?: number[];
  rovers?: MarsRoverPatch[];
  wrecks?: MarsWreck[];
  shields?: MarsShield[];
}

/** Which rover of the map it is: the working one of a city, or one of its parked ones (by when it parked). */
export const marsRoverKey = (r: MarsRoverInfo): string =>
  r.mid !== undefined ? `${r.ownerId}#${r.mid}` : r.parked !== undefined ? `${r.ownerId}@${r.parked}` : r.ownerId;

function roverPatch(i: number, a: MarsRoverInfo, b: MarsRoverInfo): MarsRoverPatch | null {
  const p: MarsRoverPatch = { i };
  let any = false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof MarsRoverInfo)[]);
  for (const k of keys) {
    if (k === 'tracks' || k === 'path') continue;
    if (b[k] === undefined) {
      if (a[k] !== undefined) (p.del ??= []).push(k);
    } else if (!sameJson(a[k], b[k])) (p.set ??= {} as Record<string, unknown>)[k] = b[k] as never;
  }
  any = !!(p.set || p.del);
  if (a.tracks.length !== b.tracks.length || a.tracks.some((t, j) => t !== b.tracks[j])) {
    p.tracks = tailOf(a.tracks, b.tracks, Object.is, 2);
    any = true;
  }
  if (!b.path) {
    if (a.path) {
      (p.del ??= []).push('path');
      any = true;
    }
  } else if (!a.path) {
    (p.set ??= {}).path = b.path;
    any = true;
  } else if (a.path.length !== b.path.length || a.path.some((s, j) => !sameStep(s, b.path![j]))) {
    p.path = tailOf(a.path, b.path, sameStep);
    any = true;
  }
  return any ? p : null;
}

/** What changed from map a to map b (b's version the delta's). */
export function marsMapDelta(a: MarsMapState, b: MarsMapState): MarsMapDelta {
  const d: MarsMapDelta = { base: a.v, v: b.v };
  const at = new Map<string, number>();
  a.rovers.forEach((r, i) => at.set(marsRoverKey(r), i));
  const from = b.rovers.map((r) => at.get(marsRoverKey(r)) ?? -1);
  // (the same key twice: each new rover is matched to an old one only once)
  const used = new Set<number>();
  for (let i = 0; i < from.length; i++) {
    if (from[i] >= 0 && used.has(from[i])) from[i] = -1;
    used.add(from[i]);
  }
  if (from.length !== a.rovers.length || from.some((f, i) => f !== i)) d.from = from;
  const patches: MarsRoverPatch[] = [];
  b.rovers.forEach((r, i) => {
    if (from[i] < 0) patches.push({ i, r });
    else {
      const p = roverPatch(i, a.rovers[from[i]], r);
      if (p) patches.push(p);
    }
  });
  if (patches.length) d.rovers = patches;
  if (!sameJson(a.wrecks, b.wrecks)) d.wrecks = b.wrecks;
  if (!sameJson(a.shields, b.shields)) d.shields = b.shields;
  return d;
}

/** Map a with delta d: the map d was made from (null: d is not from a's version; ask for the whole map). */
export function applyMarsMapDelta(a: MarsMapState, d: MarsMapDelta): MarsMapState | null {
  if (d.base !== a.v) return null;
  const from = d.from ?? a.rovers.map((_, i) => i);
  const rovers = from.map((f) => (f >= 0 ? a.rovers[f] : undefined)) as MarsRoverInfo[];
  for (const p of d.rovers ?? []) {
    const old = rovers[p.i];
    if (p.r) {
      rovers[p.i] = p.r;
      continue;
    }
    if (!old) return null;
    const r: MarsRoverInfo = { ...old, ...p.set };
    for (const k of p.del ?? []) delete r[k];
    if (p.tracks) r.tracks = applyTail(old.tracks, p.tracks);
    if (p.path) r.path = applyTail(old.path ?? [], p.path);
    rovers[p.i] = r;
  }
  if (rovers.some((r) => !r)) return null;
  return { v: d.v, rovers, wrecks: d.wrecks ?? a.wrecks, shields: d.shields ?? a.shields };
}

/** A mayor's rover panel's change from version `base` to `v`: the fields that changed (`set`) or went (`del`), its
 *  log as a tail. */
export interface MyMarsDelta {
  base: number;
  v: number;
  set?: Partial<MyMarsRover>;
  del?: (keyof MyMarsRover)[];
  log?: Tail<RoverLogEntry>;
}
/** What changed from a mayor's rover a to b (both not null), or null when nothing did. */
export function myMarsDelta(a: MyMarsRover, b: MyMarsRover, base: number, v: number): MyMarsDelta | null {
  const d: MyMarsDelta = { base, v };
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof MyMarsRover)[]);
  for (const k of keys) {
    if (k === 'log') continue;
    if (b[k] === undefined) {
      if (a[k] !== undefined) (d.del ??= []).push(k);
    } else if (!sameJson(a[k], b[k])) (d.set ??= {} as Record<string, unknown>)[k] = b[k] as never;
  }
  const as = a.log.map((e) => JSON.stringify(e)),
    bs = b.log.map((e) => JSON.stringify(e));
  if (as.length !== bs.length || as.some((s, i) => s !== bs[i])) {
    const [drop, add] = tailOf(as, bs);
    d.log = [drop, b.log.slice(b.log.length - add.length)];
  }
  return d.set || d.del || d.log ? d : null;
}
/** Mayor's rover a with delta d (null: not from a's version). */
export function applyMyMarsDelta(a: MyMarsRover, aV: number, d: MyMarsDelta): MyMarsRover | null {
  if (d.base !== aV) return null;
  const r: MyMarsRover = { ...a, ...d.set };
  for (const k of d.del ?? []) delete r[k];
  if (d.log) r.log = applyTail(a.log, d.log);
  return r;
}
