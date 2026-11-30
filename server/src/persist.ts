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
import { CHUNK, WORLD_TAG, fromMicropolis16, withoutLook } from '@globalcity/shared';
import { World, chunkCoords, chunkIndex, validChunk } from './world.ts';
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
    const tag = fs.existsSync(stamp) ? fs.readFileSync(stamp, 'utf8').trim() : hasSave ? '8192x4096' : WORLD_TAG;
    if (tag !== WORLD_TAG) throw new Error(`${saveDir} is a save of the ${tag} world; this server runs the ${WORLD_TAG} world. Use another DATA_DIR.`);
    fs.mkdirSync(this.chunksDir, { recursive: true });
    fs.writeFileSync(stamp, WORLD_TAG + '\n');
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
    let n = 0,
      old = 0;
    const tiles = CHUNK * CHUNK; // kind + flags only: looks are stamped again on load
    for (const name of fs.readdirSync(this.chunksDir)) {
      const m = /^(\d+)_(\d+)\.bin$/.exec(name);
      if (!m) continue;
      const cx = Number(m[1]),
        cy = Number(m[2]);
      if (!validChunk(cx, cy)) continue;
      const buf = fs.readFileSync(path.join(this.chunksDir, name));
      const data = new Uint32Array(tiles);
      if (buf.length === tiles * 4) for (let i = 0; i < tiles; i++) data[i] = withoutLook(buf.readUInt32LE(i * 4));
      else if (buf.length === tiles * 2) for (let i = 0; i < tiles; i++) data[i] = fromMicropolis16(buf.readUInt16LE(i * 2));
      else {
        warn(`Skipping ${name}: size ${buf.length} is neither ${tiles * 2} (format 1) nor ${tiles * 4} (format 2)`);
        continue;
      }
      this.world.loadChunk(cx, cy, data);
      if (buf.length === tiles * 2) {
        this.world.dirty.add(chunkIndex(cx, cy)); // written back as format 2 on the next flush
        old++;
      }
      n++;
    }
    if (old) log(`${old} chunk(s) in tile format 1: converted, and saved as format ${SAVE_FORMAT} on the next flush`);
    return n;
  }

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
    let chunks = 0;
    for (const ci of this.world.dirty) {
      const { cx, cy } = chunkCoords(ci);
      const view = this.world.chunkView(cx, cy);
      const buf = Buffer.allocUnsafe(view.length * 4);
      for (let i = 0; i < view.length; i++) buf.writeUInt32LE(withoutLook(view[i]), i * 4); // the look is not saved
      atomicWrite(path.join(this.chunksDir, `${cx}_${cy}.bin`), buf);
      chunks++;
    }
    this.world.dirty.clear();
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

function atomicWrite(file: string, data: Buffer | string): void {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
