// Persistence: edited chunks as raw little-endian u16 files and players/claims as state.json.
// Writes are atomic (temp file + rename). Flushed every 10 s if dirty and on shutdown.
//
// The save's tile format is in format.txt (a save without one is format 1):
//   1  Micropolis' 16-bit tiles, 2 bytes a tile (kind in bits 0-9, flags 10-15): what this branch writes
//   2  4 bytes a tile: kind in bits 0-15, flags 16-21 (written by the `next` branch, whose tile kind is wider)
// Each chunk file is read by its size, so a save can come back here from `next`: format 2 chunks are converted
// (a kind this branch doesn't know becomes bare ground) and written back as format 1 on the next flush.

import fs from 'node:fs';
import path from 'node:path';
import { CHUNK, LOMASK } from '@globalcity/shared';
import { World, chunkCoords, chunkIndex, validChunk } from './world.ts';
import { Players, type StateFile } from './players.ts';
import { log, warn } from './util.ts';

const FLUSH_INTERVAL_MS = 10_000;
/** The tile format this server writes (see the top of this file). */
export const SAVE_FORMAT = 1;

/** A format 2 tile (kind 0-15, flags 16-21) as a 16-bit Micropolis tile; null for a kind beyond Micropolis' 1023. */
export function fromFormat2(v: number): number | null {
  const kind = v & 0xffff;
  return kind > LOMASK ? null : kind | (((v >>> 16) & 0x3f) << 10);
}

export class Persist {
  private readonly chunksDir: string;
  private readonly stateFile: string;
  private readonly buildingsFile: string;
  private readonly formatFile: string;
  private formatWritten = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly world: World, private readonly players: Players, saveDir: string) {
    this.chunksDir = path.join(saveDir, 'chunks');
    this.stateFile = path.join(saveDir, 'state.json');
    this.buildingsFile = path.join(saveDir, 'buildings.json');
    this.formatFile = path.join(saveDir, 'format.txt');
    fs.mkdirSync(this.chunksDir, { recursive: true });
  }

  /** The save's tile format (format.txt; 1 when there is none). */
  get format(): number {
    try { return Number(fs.readFileSync(this.formatFile, 'utf8').trim()) || 1; } catch { return 1; }
  }

  /** Overlay every saved chunk file onto the world (either format, by its size). Returns the number loaded. */
  loadChunks(): number {
    let n = 0, newer = 0, unknown = 0;
    const tiles = CHUNK * CHUNK;
    for (const name of fs.readdirSync(this.chunksDir)) {
      const m = /^(\d+)_(\d+)\.bin$/.exec(name);
      if (!m) continue;
      const cx = Number(m[1]), cy = Number(m[2]);
      if (!validChunk(cx, cy)) continue;
      const buf = fs.readFileSync(path.join(this.chunksDir, name));
      const data = new Uint16Array(tiles);
      if (buf.length === tiles * 2) for (let i = 0; i < tiles; i++) data[i] = buf.readUInt16LE(i * 2);
      else if (buf.length === tiles * 4) {
        for (let i = 0; i < tiles; i++) {
          const v = fromFormat2(buf.readUInt32LE(i * 4));
          if (v === null) unknown++;
          data[i] = v ?? 0;
        }
      } else { warn(`Skipping ${name}: size ${buf.length} is neither ${tiles * 2} (format 1) nor ${tiles * 4} (format 2)`); continue; }
      this.world.loadChunk(cx, cy, data);
      if (buf.length === tiles * 4) { this.world.dirty.add(chunkIndex(cx, cy)); newer++; }
      n++;
    }
    if (newer) log(`${newer} chunk(s) in tile format 2: converted (${unknown} tile(s) of kinds this branch doesn't know are now bare ground), and saved as format ${SAVE_FORMAT} on the next flush`);
    return n;
  }

  loadState(): boolean {
    if (fs.existsSync(this.buildingsFile)) {
      try { this.world.buildings.load(JSON.parse(fs.readFileSync(this.buildingsFile, 'utf8'))); }
      catch (e) { warn(`Could not load ${this.buildingsFile}: ${(e as Error).message}`); }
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
      const buf = Buffer.allocUnsafe(view.length * 2);
      for (let i = 0; i < view.length; i++) buf.writeUInt16LE(view[i], i * 2);
      atomicWrite(path.join(this.chunksDir, `${cx}_${cy}.bin`), buf);
      chunks++;
    }
    this.world.dirty.clear();
    // every chunk file is format 1 now (format 2 ones were marked dirty on load and just written)
    if (!this.formatWritten) { atomicWrite(this.formatFile, `${SAVE_FORMAT}\n`); this.formatWritten = true; }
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
