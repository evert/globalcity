// Persistence: edited chunks as raw little-endian tile files (tile kind + flags; looks follow from the map) and players/claims as state.json.
// Writes are atomic (temp file + rename). Flushed every 10 s if dirty and on shutdown.
//
// The save's tile format is in format.txt (a save without one is format 1):
//   1  Micropolis' 16-bit tiles, 2 bytes a tile (kind in bits 0-9, flags 10-15): every save made before format 2,
//      and what the `main` branch writes
//   2  4 bytes a tile: kind in bits 0-15, flags 16-21 (shared/src/tiles.ts)
// Each chunk file is read by its size, so a save half way from 1 to 2 still loads; format 1 chunks are written back
// as format 2 on the next flush. The `main` branch reads format 2 too (kinds it doesn't know become bare ground),
// so a save can go back to it.

import fs from 'node:fs';
import path from 'node:path';
import { CHUNK, fromMicropolis16, withoutLook } from '@globalcity/shared';
import { World } from './world.ts';
import { Players, type StateFile } from './players.ts';
import { log, warn } from './util.ts';

const FLUSH_INTERVAL_MS = 10_000;
/** The tile format this server writes (see the top of this file). */
export const SAVE_FORMAT = 2;

export class Persist {
  private readonly chunksDir: string;
  private readonly stateFile: string;
  private readonly buildingsFile: string;
  private readonly formatFile: string;
  private formatWritten = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly world: World,
    private readonly players: Players,
    saveDir: string,
  ) {
    this.chunksDir = path.join(saveDir, 'chunks');
    this.stateFile = path.join(saveDir, 'state.json');
    this.buildingsFile = path.join(saveDir, 'buildings.json');
    this.formatFile = path.join(saveDir, 'format.txt');
    // A save belongs to one world size. Saves from before the stamp are from the 8192x4096 world.
    const stamp = path.join(saveDir, 'world.txt');
    const hasSave = fs.existsSync(path.join(saveDir, 'state.json')) || (fs.existsSync(this.chunksDir) && fs.readdirSync(this.chunksDir).length > 0);
    const worldTag = `${world.W}x${world.H}`;
    const tag = fs.existsSync(stamp) ? fs.readFileSync(stamp, 'utf8').trim() : hasSave ? '8192x4096' : worldTag;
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

  /** Overlay every saved chunk file onto the world (either format, by its size). Returns the number loaded. */
  loadChunks(): number {
    return loadChunkFiles(this.world, this.chunksDir);
  }

  /** Another world's edits, kept in the same save (`dir`, e.g. save/moon): its chunks and buildings are loaded now
   *  and written with the Earth's from then on. Returns the chunks loaded. */
  addWorld(world: World, dir: string): number {
    const chunksDir = path.join(dir, 'chunks'),
      buildingsFile = path.join(dir, 'buildings.json');
    fs.mkdirSync(chunksDir, { recursive: true });
    if (fs.existsSync(buildingsFile)) {
      try {
        world.buildings.load(JSON.parse(fs.readFileSync(buildingsFile, 'utf8')));
      } catch (e) {
        warn(`Could not load ${buildingsFile}: ${(e as Error).message}`);
      }
    }
    this.extras.push({ world, chunksDir, buildingsFile });
    return loadChunkFiles(world, chunksDir);
  }
  private readonly extras: { world: World; chunksDir: string; buildingsFile: string }[] = [];

  loadState(): boolean {
    if (fs.existsSync(this.buildingsFile)) {
      try {
        this.world.buildings.load(JSON.parse(fs.readFileSync(this.buildingsFile, 'utf8')));
      } catch (e) {
        warn(`Could not load ${this.buildingsFile}: ${(e as Error).message}`);
      }
    }
    if (!fs.existsSync(this.stateFile)) return false;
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

  /** Write dirty chunks and (if dirty) state.json. */
  flush(): { chunks: number; state: boolean } {
    let chunks = writeDirtyChunks(this.world, this.chunksDir);
    for (const x of this.extras) {
      chunks += writeDirtyChunks(x.world, x.chunksDir);
      if (x.world.buildings.dirty) {
        atomicWrite(x.buildingsFile, JSON.stringify(x.world.buildings.list()));
        x.world.buildings.dirty = false;
      }
    }
    // every chunk file is format 2 now (format 1 ones were marked dirty on load and just written)
    if (!this.formatWritten) {
      atomicWrite(this.formatFile, `${SAVE_FORMAT}\n`);
      this.formatWritten = true;
    }
    if (this.world.buildings.dirty) {
      atomicWrite(this.buildingsFile, JSON.stringify(this.world.buildings.list()));
      this.world.buildings.dirty = false;
    }
    let state = false;
    if (this.players.dirty) {
      atomicWrite(this.stateFile, JSON.stringify(this.players.serialize()));
      this.players.dirty = false;
      state = true;
    }
    return { chunks, state };
  }

  /** Delete the save (chunk files, state.json, buildings.json), leaving the directory as a fresh boot finds it (devReset). */
  wipe(): void {
    for (const name of fs.readdirSync(this.chunksDir)) fs.rmSync(path.join(this.chunksDir, name), { force: true });
    fs.rmSync(this.stateFile, { force: true });
    fs.rmSync(this.buildingsFile, { force: true });
  }

  start(): void {
    this.timer = setInterval(() => {
      try {
        const r = this.flush();
        if (r.chunks > 0) log(`Saved ${r.chunks} chunk(s)`);
      } catch (e) {
        warn('Save failed:', e);
      }
    }, FLUSH_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

/** Overlay a world's saved chunk files (either tile format, by size); a format 1 chunk is marked to be written back
 *  as format 2. Returns how many were loaded. */
function loadChunkFiles(world: World, chunksDir: string): number {
  let n = 0,
    old = 0;
  const tiles = CHUNK * CHUNK; // kind + flags only (old saves' look bits are cleared)
  for (const name of fs.readdirSync(chunksDir)) {
    const m = /^(\d+)_(\d+)\.bin$/.exec(name);
    if (!m) continue;
    const cx = Number(m[1]),
      cy = Number(m[2]);
    if (!Number.isInteger(cx) || !Number.isInteger(cy) || cx >= world.CX || cy >= world.CY) continue;
    const buf = fs.readFileSync(path.join(chunksDir, name));
    const data = new Uint32Array(tiles);
    if (buf.length === tiles * 4) for (let i = 0; i < tiles; i++) data[i] = withoutLook(buf.readUInt32LE(i * 4));
    else if (buf.length === tiles * 2) for (let i = 0; i < tiles; i++) data[i] = fromMicropolis16(buf.readUInt16LE(i * 2));
    else {
      warn(`Skipping ${name}: size ${buf.length} is neither ${tiles * 2} (format 1) nor ${tiles * 4} (format 2)`);
      continue;
    }
    world.loadChunk(cx, cy, data);
    if (buf.length === tiles * 2) {
      world.dirty.add(world.ci(cx, cy)); // written back as format 2 on the next flush
      old++;
    }
    n++;
  }
  if (old) log(`${old} chunk(s) in tile format 1: converted, and saved as format ${SAVE_FORMAT} on the next flush`);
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

function atomicWrite(file: string, data: Buffer | string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
