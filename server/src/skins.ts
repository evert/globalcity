// Tile pictures in their looks (shared/src/looks.ts), made here rather than in every browser: GET /skins/<look>.png
// is the look's picture sheet. A plain biome's sheet has every tile of tiles.png recoloured for that biome, laid out
// as tiles.png is; any other look's (a border, ice, frozen water) only the kinds that can be drawn in it
// (lookSheetKinds), LOOK_SHEET_COLS a row. Sheets are made the first time they are asked for and kept (a few hundred
// looks are in use on the whole Earth); the tile sheet is read again when it changes on disk (a deploy).
import fs from 'node:fs';
import crypto from 'node:crypto';
import type http from 'node:http';
import { TILE_PX, ART_KINDS, LOOK_SHEET_COLS, lookPixels, lookSheetKinds, validLook } from '@globalcity/shared';
import { decodePng, encodeRgbPng } from './png.ts';

/** Sheets kept: every look in use on the Earth is about 600 (each 2-150 KB). */
const MAX_SHEETS = 2000;
/** How often (ms) to look whether tiles.png changed. */
const STAT_MS = 10_000;

interface Sheet {
  png: Buffer;
  etag: string;
}

export class SkinSheets {
  private src: { rgba: Uint8ClampedArray; w: number; count: number; mtime: number; hash: string } | null = null;
  private checkedAt = -Infinity;
  private readonly sheets = new Map<number, Sheet>();

  constructor(private readonly tilesFile: string) {}

  /** The tile sheet, read again when the file changed since. Null when it can't be read. */
  private source(): SkinSheets['src'] {
    const now = Date.now();
    if (this.src && now - this.checkedAt < STAT_MS) return this.src;
    this.checkedAt = now;
    let mtime: number;
    try {
      mtime = fs.statSync(this.tilesFile).mtimeMs;
    } catch {
      return this.src;
    }
    if (this.src && this.src.mtime === mtime) return this.src;
    const buf = fs.readFileSync(this.tilesFile);
    const { w, h, rgba } = decodePng(buf);
    const count = Math.min(ART_KINDS, Math.floor(w / TILE_PX) * Math.floor(h / TILE_PX));
    this.src = { rgba, w, count, mtime, hash: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12) };
    this.sheets.clear();
    return this.src;
  }

  /** Look `look`'s sheet, or null for a look there is none of (or no tile sheet). */
  sheet(look: number): Sheet | null {
    if (!validLook(look)) return null;
    const src = this.source();
    if (!src) return null;
    const had = this.sheets.get(look);
    if (had) {
      // (most recently used last: the first ones are the first to go)
      this.sheets.delete(look);
      this.sheets.set(look, had);
      return had;
    }
    const T = TILE_PX,
      cols = Math.floor(src.w / T);
    const kinds = lookSheetKinds(look) ?? Array.from({ length: src.count }, (_, i) => i);
    const rows = Math.ceil(kinds.length / LOOK_SHEET_COLS),
      W = LOOK_SHEET_COLS * T,
      H = rows * T;
    const rgb = new Uint8Array(W * H * 3);
    const px = new Uint8ClampedArray(T * T * 4);
    kinds.forEach((kind, i) => {
      if (kind >= src.count) return;
      const sx = (kind % cols) * T,
        sy = Math.floor(kind / cols) * T;
      for (let y = 0; y < T; y++) px.set(src.rgba.subarray(((sy + y) * src.w + sx) * 4, ((sy + y) * src.w + sx + T) * 4), y * T * 4);
      const out = lookPixels(px, T, look, kind);
      const dx = (i % LOOK_SHEET_COLS) * T,
        dy = Math.floor(i / LOOK_SHEET_COLS) * T;
      for (let y = 0; y < T; y++)
        for (let x = 0; x < T; x++) {
          const o = (y * T + x) * 4,
            d = ((dy + y) * W + dx + x) * 3;
          rgb[d] = out[o];
          rgb[d + 1] = out[o + 1];
          rgb[d + 2] = out[o + 2];
        }
    });
    const s: Sheet = { png: encodeRgbPng(W, H, rgb, 6), etag: `"${src.hash}-${look}"` };
    this.sheets.set(look, s);
    if (this.sheets.size > MAX_SHEETS) this.sheets.delete(this.sheets.keys().next().value!);
    return s;
  }

  /** Answer GET /skins/<look>.png; false for any other address. */
  handle(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): boolean {
    const m = /^\/skins\/(\d{1,6})\.png$/.exec(pathname);
    if (!m) return false;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end();
      return true;
    }
    let s: Sheet | null;
    try {
      s = this.sheet(Number(m[1]));
    } catch (e) {
      console.warn('[skins]', (e as Error).message);
      s = null;
    }
    if (!s) {
      res.writeHead(404);
      res.end();
      return true;
    }
    // the client asks with its build version (?v=): a new build asks afresh; within one, a day's caching (and the
    // etag for after that) keeps the art in step with the tile sheet on disk
    const headers = { etag: s.etag, 'cache-control': 'public, max-age=86400' };
    if (req.headers['if-none-match'] === s.etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }
    res.writeHead(200, { ...headers, 'content-type': 'image/png', 'content-length': s.png.length });
    res.end(req.method === 'HEAD' ? undefined : s.png);
    return true;
  }
}
