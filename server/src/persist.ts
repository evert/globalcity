// Persistence: a world's edited chunks as raw little-endian tile files (tile kind + flags; looks follow from the map) and
// its custom buildings (buildings.json); beside the Earth's, the game's players/claims (state.json).
// Writes are atomic (temp file + rename). Flushed every 10 s if dirty and on shutdown. The simulation changes state.json
// every tick (time, funds, stats): that alone (Players.progress) is written at most every STATE_PROGRESS_MS, so a crash
// loses at most that much; what mayors do (Players.dirty: claims, builds, names) is written within 10 s.
// Mayors away too long with nothing to keep are forgotten every PRUNE_EVERY_MS (Players.prune).
//
// The save's tile format is in format.txt (a save without one is format 1):
//   1  Micropolis' 16-bit tiles, 2 bytes a tile (kind in bits 0-9, flags 10-15): every save made before format 2,
//      and what the `main` branch writes
//   2  4 bytes a tile: kind in bits 0-15, flags 16-21 (shared/src/tiles.ts); bits 22-30 may hold an old look
//   3  as 2, with bit 22 BURIEDBIT (a buried power line under the tile) and 23-30 clear
// Each chunk file is read by its size, so a save half way from 1 to 2 still loads. A chunk of an older format is
// written back in this one on the next flush (format.txt only after: from 2, bits 22-30 are cleared on loading, as
// they may be an old look; from 3 on, bit 22 is kept). Older servers read format 3 too (they clear bit 22: a buried
// line under something stops conducting there, a bare one is drawn as bare ground), so a save can go back.

import fs from 'node:fs';
import path from 'node:path';
import { CHUNK, fixStationTrack, fromMicropolis16, withoutLook, withoutOldLook } from '@globalcity/shared';
import { World } from './world.ts';
import { Players, type StateFile } from './players.ts';
import { log, warn } from './util.ts';

const FLUSH_INTERVAL_MS = 10_000;
/** state.json is written at least this far apart when only the simulation moved on (Players.progress) */
export const STATE_PROGRESS_MS = 60_000;
/** how often mayors with nothing to keep are looked for (Players.prune) */
const PRUNE_EVERY_MS = 60 * 60_000;
/** The tile format this server writes (see the top of this file). */
export const SAVE_FORMAT = 3;

/** The world the Earth's saves from before the world.txt stamp are of (Persist's `unstamped`). */
export const OLD_EARTH_SAVE = '8192x4096';

export class Persist {
  private readonly chunksDir: string;
  private readonly stateFile: string;
  private readonly buildingsFile: string;
  private readonly formatFile: string;
  private formatWritten = false;
  private timer: NodeJS.Timeout | null = null;
  private pruneTimer: NodeJS.Timeout | null = null;
  private stateWrittenAt = 0;

  /** `players`: the mayors kept in this save (the Earth's: the game sets them, again after a devReset; null: another
   *  world's, which has none). `unstamped`: the world a save without world.txt is of (the Earth's saves from before the stamp: OLD_EARTH_SAVE;
   *  another world's: its own size) */
  constructor(
    private readonly world: World,
    public players: Players | null,
    saveDir: string,
    unstamped: string,
  ) {
    this.chunksDir = path.join(saveDir, 'chunks');
    this.stateFile = path.join(saveDir, 'state.json');
    this.buildingsFile = path.join(saveDir, 'buildings.json');
    this.formatFile = path.join(saveDir, 'format.txt');
    // A save belongs to one world size. Saves from before the stamp are `unstamped`'s.
    const stamp = path.join(saveDir, 'world.txt');
    const hasSave = fs.existsSync(path.join(saveDir, 'state.json')) || (fs.existsSync(this.chunksDir) && fs.readdirSync(this.chunksDir).length > 0);
    const worldTag = `${world.W}x${world.H}`;
    const tag = fs.existsSync(stamp) ? fs.readFileSync(stamp, 'utf8').trim() : hasSave ? unstamped : worldTag;
    if (tag !== worldTag) throw new Error(`${saveDir} is a save of the ${tag} world; this server runs the ${worldTag} world. Use another DATA_DIR.`);
    fs.mkdirSync(this.chunksDir, { recursive: true });
    fs.writeFileSync(stamp, worldTag + '\n');
  }

  /** The save's tile format (format.txt; 1 when there is none). */
  get format(): number {
    try {
      return Number(fs.readFileSync(this.formatFile, 'utf8').trim()) || 1;
    } catch {
      return 1;
    }
  }

  /** The world as saved: its custom buildings, and every saved chunk file overlaid (either format, by its size).
   *  Returns the number of chunks loaded. */
  loadMap(): number {
    if (fs.existsSync(this.buildingsFile)) {
      try {
        this.world.buildings.load(JSON.parse(fs.readFileSync(this.buildingsFile, 'utf8')));
      } catch (e) {
        warn(`Could not load ${this.buildingsFile}: ${(e as Error).message}`);
      }
    }
    const n = loadChunkFiles(this.world, this.chunksDir, this.format);
    // (track laid along a station before Dec 21 2026 was joined to it)
    for (const b of this.world.buildings.list()) fixStationTrack(this.world, b);
    return n;
  }

  /** The players and claims. False when there were none saved. */
  loadState(): boolean {
    if (!this.players || !fs.existsSync(this.stateFile)) return false;
    try {
      const state = JSON.parse(fs.readFileSync(this.stateFile, 'utf8')) as StateFile;
      if (state.version !== 1 || !Array.isArray(state.players) || !Array.isArray(state.claims)) throw new Error('bad shape');
      this.players.load(state);
      return true;
    } catch (e) {
      warn(`Could not load ${this.stateFile}: ${(e as Error).message}. Starting with empty state.`);
      return false;
    }
  }

  /** Write dirty chunks and (if anything changed) state.json. `lazy` (the periodic save): state.json only if dirty, or
   *  if the simulation moved on and the last write is STATE_PROGRESS_MS old. */
  flush(lazy = false, now = Date.now()): { chunks: number; state: boolean } {
    const chunks = writeDirtyChunks(this.world, this.chunksDir);
    // every chunk file is format 2 now (format 1 ones were marked dirty on load and just written)
    if (!this.formatWritten) {
      atomicWrite(this.formatFile, `${SAVE_FORMAT}\n`);
      this.formatWritten = true;
    }
    if (this.world.buildings.dirty) {
      atomicWrite(this.buildingsFile, JSON.stringify(this.world.buildings.saveList()));
      this.world.buildings.dirty = false;
    }
    let state = false;
    const p = this.players;
    const progress = p?.progress && (!lazy || now - this.stateWrittenAt >= STATE_PROGRESS_MS);
    if (p && (p.dirty || progress)) {
      atomicWrite(this.stateFile, JSON.stringify(p.serialize()));
      p.dirty = false;
      p.progress = false;
      this.stateWrittenAt = now;
      state = true;
    }
    return { chunks, state };
  }

  /** Delete the save (chunk files, state.json, buildings.json), leaving the directory as a fresh boot finds it (devReset). */
  wipe(): void {
    for (const name of fs.readdirSync(this.chunksDir)) fs.rmSync(path.join(this.chunksDir, name), { force: true });
    if (this.players) fs.rmSync(this.stateFile, { force: true });
    fs.rmSync(this.buildingsFile, { force: true });
    this.stateWrittenAt = 0;
  }

  start(): void {
    this.timer = setInterval(() => {
      try {
        const r = this.flush(true);
        if (r.chunks > 0) log(`Saved ${r.chunks} chunk(s)`);
      } catch (e) {
        warn('Save failed:', e);
      }
    }, FLUSH_INTERVAL_MS);
    if (!this.players) return;
    const prune = (): void => {
      try {
        const n = this.players?.prune() ?? 0;
        if (n > 0) log(`Forgot ${n} mayor(s) away too long with nothing to keep`);
      } catch (e) {
        warn('Prune failed:', e);
      }
    };
    prune();
    this.pruneTimer = setInterval(prune, PRUNE_EVERY_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.pruneTimer) clearInterval(this.pruneTimer);
    this.timer = null;
    this.pruneTimer = null;
  }
}

/** Overlay a world's saved chunk files (2 or 4 bytes a tile, by size) of a save in tile format `format`; a chunk of an
 *  older format than SAVE_FORMAT is marked to be written back in it. Returns how many were loaded. */
function loadChunkFiles(world: World, chunksDir: string, format: number): number {
  let n = 0,
    old = 0;
  const tiles = CHUNK * CHUNK; // kind + flags only (old saves' look bits are cleared)
  const clean = format >= 3 ? withoutLook : withoutOldLook;
  for (const name of fs.readdirSync(chunksDir)) {
    const m = /^(\d+)_(\d+)\.bin$/.exec(name);
    if (!m) continue;
    const cx = Number(m[1]),
      cy = Number(m[2]);
    if (!Number.isInteger(cx) || !Number.isInteger(cy) || cx >= world.CX || cy >= world.CY) continue;
    const buf = fs.readFileSync(path.join(chunksDir, name));
    const data = new Uint32Array(tiles);
    if (buf.length === tiles * 4) for (let i = 0; i < tiles; i++) data[i] = clean(buf.readUInt32LE(i * 4));
    else if (buf.length === tiles * 2) for (let i = 0; i < tiles; i++) data[i] = fromMicropolis16(buf.readUInt16LE(i * 2));
    else {
      warn(`Skipping ${name}: size ${buf.length} is neither ${tiles * 2} (format 1) nor ${tiles * 4} (format 2 on)`);
      continue;
    }
    world.loadChunk(cx, cy, data);
    if (buf.length === tiles * 2 || format < SAVE_FORMAT) {
      world.dirty.add(world.ci(cx, cy)); // written back in this format on the next flush
      old++;
    }
    n++;
  }
  if (old) log(`${old} chunk(s) in tile format ${format}: converted, and saved as format ${SAVE_FORMAT} on the next flush`);
  return n;
}

/** Write a world's changed chunks (kind and flags) and forget they changed. Returns how many. */
function writeDirtyChunks(world: World, chunksDir: string): number {
  let n = 0;
  for (const ci of world.dirty) {
    const cx = ci % world.CX,
      cy = Math.floor(ci / world.CX);
    const view = world.chunkView(cx, cy);
    const buf = Buffer.allocUnsafe(view.length * 4);
    for (let i = 0; i < view.length; i++) buf.writeUInt32LE(withoutLook(view[i]), i * 4);
    atomicWrite(path.join(chunksDir, `${cx}_${cy}.bin`), buf);
    n++;
  }
  world.dirty.clear();
  return n;
}

export function atomicWrite(file: string, data: Buffer | string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
