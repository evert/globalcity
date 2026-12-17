// Tile pictures in their looks (shared/src/looks.ts): the Micropolis tile sheet recoloured for a biome, frozen, or
// frayed into another biome at a border. The server makes them (server/src/skins.ts: GET /skins/<look>.png, a sheet
// per look). A look's sheet is fetched the first time one of its tiles is drawn, and decoded off the main thread;
// until it is here the tile is drawn as near as can be (its biome's plain sheet, or the plain Micropolis tile) and
// draw() says so, for the caller to draw it again once onSheet(look) is called. Where the server has no sheet (an
// older server, offline), the pictures are made here instead, on atlas pages, as they were before there were sheets.
import { TILE_PX, ART_KINDS, LOOK_SHEET_COLS, describeLook, lookPixels, lookSheetKinds, skinLook } from '@globalcity/shared';
import { drawTile, versioned, type SpriteSheet } from './assets.ts';
import { SheetPixels, plainPixels } from './chunkbuild.ts';
import { perfCount, perfEnd, perfNow } from './perf.ts';

/** Sheets fetched at once. */
const MAX_INFLIGHT = 6;

interface Sheet {
  img: ImageBitmap | null;
  /** no sheet to be had: the pictures are made here */
  failed: boolean;
  /** art kind -> place on the sheet (-1: not on it); null: the kind itself (a plain biome's sheet, laid out as tiles.png) */
  index: Int16Array | null;
  /** its pictures' pixels, for put() */
  px: SheetPixels | null;
}

/** What put() did: nothing (draw() it), the picture, or a stand-in for it (see draw). */
export const PUT_NOT = 0,
  PUT_DONE = 1,
  PUT_STAND_IN = 2;

export class TileSkins {
  private readonly sheets = new Map<number, Sheet>();
  private readonly queue: number[] = [];
  private inflight = 0;
  private local: LocalSkins | null = null;
  /** A look's sheet arrived (or turned out not to be had): draw its stand-ins again. */
  onSheet: (look: number) => void = () => {};

  constructor(private readonly sheet: SpriteSheet) {}

  /** Sheets here, and pictures made here (the perf overlay, tests). */
  get size(): string {
    let n = 0;
    for (const s of this.sheets.values()) if (s.img) n++;
    return `${n}/${this.sheets.size} sheets${this.local ? `, ${this.local.size} made` : ''}`;
  }

  /**
   * Draw art kind `kind` in look `look` at (dx, dy), dw x dh. False when a stand-in was drawn: the look's sheet is on
   * its way, and onSheet(look) will say when to draw it again.
   */
  draw(g: CanvasRenderingContext2D, look: number, kind: number, dx: number, dy: number, dw: number, dh: number): boolean {
    if (kind < 0 || kind >= this.sheet.count) kind = 0;
    const s = this.want(look);
    if (this.blit(g, s, kind, dx, dy, dw, dh)) return true;
    if (s.img || s.failed) {
      // no sheet, or this kind isn't on it (a kind drawn in a look it doesn't usually come in): made here
      (this.local ??= new LocalSkins(this.sheet)).draw(g, look, kind, dx, dy, dw, dh);
      return true;
    }
    // on its way: the nearest look there is a sheet of (a border's or ice's own biome), else the plain tile
    const ns = this.near(look);
    if (!ns || !this.blit(g, ns, kind, dx, dy, dw, dh)) drawTile(g, this.sheet, kind, dx, dy, dw, dh);
    return false;
  }

  /** The same into `out` (pixels, `stride` a row) from place `o`, `res` px wide and high: PUT_*. */
  put(out: Uint32Array, o: number, stride: number, look: number, kind: number, res: number): number {
    if (kind < 0 || kind >= this.sheet.count) kind = 0;
    const s = this.want(look);
    if (this.putFrom(s, out, o, stride, kind, res)) return PUT_DONE;
    if (s.img || s.failed) return PUT_NOT;
    const ns = this.near(look);
    return (ns && this.putFrom(ns, out, o, stride, kind, res)) || plainPixels(this.sheet).put(out, o, stride, kind, res) ? PUT_STAND_IN : PUT_NOT;
  }
  private putFrom(s: Sheet, out: Uint32Array, o: number, stride: number, kind: number, res: number): boolean {
    if (!s.img) return false;
    const i = s.index ? s.index[kind] : kind;
    return i >= 0 && (s.px ??= new SheetPixels(s.img, LOOK_SHEET_COLS, s.img.height)).put(out, o, stride, i, res);
  }

  /** The sheet nearest to a look's whose own is on its way, if there is one to look for. */
  private near(look: number): Sheet | undefined {
    const d = describeLook(look);
    const near = d.kind === 'ground' ? skinLook(d.a, false) : d.kind === 'ice' ? skinLook(d.biome, true) : null;
    return near === null ? undefined : this.sheets.get(near);
  }

  /** Draw from a sheet that is here and has the kind; false otherwise. */
  private blit(g: CanvasRenderingContext2D, s: Sheet, kind: number, dx: number, dy: number, dw: number, dh: number): boolean {
    if (!s.img) return false;
    const i = s.index ? s.index[kind] : kind;
    const T = TILE_PX;
    if (i < 0 || (Math.floor(i / LOOK_SHEET_COLS) + 1) * T > s.img.height) return false;
    g.drawImage(s.img, (i % LOOK_SHEET_COLS) * T, Math.floor(i / LOOK_SHEET_COLS) * T, T, T, dx, dy, dw, dh);
    return true;
  }

  /** Look `look`'s sheet, asked for if it hasn't been. */
  private want(look: number): Sheet {
    let s = this.sheets.get(look);
    if (s) return s;
    const kinds = lookSheetKinds(look);
    let index: Int16Array | null = null;
    if (kinds) {
      index = new Int16Array(ART_KINDS).fill(-1);
      kinds.forEach((k, i) => (index![k] = i));
    }
    s = { img: null, failed: false, index, px: null };
    this.sheets.set(look, s);
    this.queue.push(look);
    this.pump();
    return s;
  }

  private pump(): void {
    while (this.inflight < MAX_INFLIGHT && this.queue.length) {
      const look = this.queue.shift()!;
      const s = this.sheets.get(look)!;
      this.inflight++;
      fetch(versioned(`/skins/${look}.png`))
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((b) => createImageBitmap(b))
        .then((img) => {
          s.img = img;
          perfCount('skin.sheet');
        })
        .catch((e) => {
          if (!this.local) console.warn('[skins] no sheets from the server, making them here:', (e as Error).message);
          s.failed = true;
        })
        .finally(() => {
          this.inflight--;
          this.onSheet(look);
          this.pump();
        });
    }
  }
}

/** Tiles per side of an atlas page (2048 px). */
const PAGE_TILES = 128;

/** The pictures made in the browser, each the first time it is drawn, kept on atlas pages (no sheets to be had). */
class LocalSkins {
  /** the source sheet's pixels, RGBA */
  private readonly src: Uint8ClampedArray;
  private readonly srcW: number;
  private readonly pages: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D }[] = [];
  /** look * ART_KINDS + kind -> slot (page * PAGE_TILES^2 + position) */
  private readonly slots = new Map<number, number>();
  private readonly tile = new ImageData(TILE_PX, TILE_PX);

  constructor(private readonly sheet: SpriteSheet) {
    const c = document.createElement('canvas');
    c.width = sheet.cols * TILE_PX;
    c.height = Math.ceil(sheet.count / sheet.cols) * TILE_PX;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(sheet.image, 0, 0);
    this.src = g.getImageData(0, 0, c.width, c.height).data;
    this.srcW = c.width;
  }

  get size(): number {
    return this.slots.size;
  }

  draw(g: CanvasRenderingContext2D, look: number, kind: number, dx: number, dy: number, dw: number, dh: number): void {
    const key = look * ART_KINDS + kind;
    let slot = this.slots.get(key);
    if (slot === undefined) {
      const t0 = perfNow();
      slot = this.make(key, look, kind);
      perfEnd('skin.make', t0);
    }
    const per = PAGE_TILES * PAGE_TILES,
      p = this.pages[Math.floor(slot / per)],
      i = slot % per;
    g.drawImage(p.canvas, (i % PAGE_TILES) * TILE_PX, Math.floor(i / PAGE_TILES) * TILE_PX, TILE_PX, TILE_PX, dx, dy, dw, dh);
  }

  private make(key: number, look: number, kind: number): number {
    const T = TILE_PX,
      sx = (kind % this.sheet.cols) * T,
      sy = Math.floor(kind / this.sheet.cols) * T;
    const px = new Uint8ClampedArray(T * T * 4);
    for (let y = 0; y < T; y++) px.set(this.src.subarray(((sy + y) * this.srcW + sx) * 4, ((sy + y) * this.srcW + sx + T) * 4), y * T * 4);
    this.tile.data.set(lookPixels(px, T, look, kind));
    const slot = this.slots.size,
      per = PAGE_TILES * PAGE_TILES;
    if (slot % per === 0) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PAGE_TILES * T;
      this.pages.push({ canvas, g: canvas.getContext('2d')! });
    }
    const i = slot % per;
    this.pages[this.pages.length - 1].g.putImageData(this.tile, (i % PAGE_TILES) * T, Math.floor(i / PAGE_TILES) * T);
    this.slots.set(key, slot);
    return slot;
  }
}
