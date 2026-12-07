// Tile pictures in their looks (shared/src/looks.ts): the Micropolis tile sheet recoloured for a biome, frozen, or
// frayed into another biome at a border (lookPixels). Each (look, kind) is made the first time it is drawn and
// kept on atlas pages, so only what is on the map is ever made.
import { TILE_PX, ART_KINDS, lookPixels } from '@globalcity/shared';
import type { SpriteSheet } from './assets.ts';
import { perfEnd, perfNow } from './perf.ts';

/** Tiles per side of an atlas page (2048 px). */
const PAGE_TILES = 128;

export class TileSkins {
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

  /** How many pictures have been made (the console, tests). */
  get size(): number {
    return this.slots.size;
  }

  /** Draw art kind `kind` in look `look` at (dx, dy), dw x dh. */
  draw(g: CanvasRenderingContext2D, look: number, kind: number, dx: number, dy: number, dw: number, dh: number): void {
    if (kind < 0 || kind >= this.sheet.count) kind = 0;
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
    const t0 = perfNow();
    this.tile.data.set(lookPixels(px, T, look, kind));
    perfEnd('skin.pixels', t0);
    const slot = this.slots.size,
      per = PAGE_TILES * PAGE_TILES;
    if (slot % per === 0) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PAGE_TILES * T;
      this.pages.push({ canvas, g: canvas.getContext('2d')! });
    }
    const i = slot % per;
    const t1 = perfNow();
    this.pages[this.pages.length - 1].g.putImageData(this.tile, (i % PAGE_TILES) * T, Math.floor(i / PAGE_TILES) * T);
    perfEnd('skin.put', t1);
    this.slots.set(key, slot);
    return slot;
  }
}
