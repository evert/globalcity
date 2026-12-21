// The zoomed-out map, drawn from server-rendered region images (shared/src/maptiles.ts). Only the regions on
// screen are fetched, at the level whose pixels are about one screen pixel, so the work per frame and the data
// per visit stay the same however many cities there are. Images are decoded off the main thread
// (createImageBitmap) and kept in a small LRU; a region that isn't loaded yet is drawn from a coarser level.
import {
  MAP_REGION,
  MAP_PALETTE,
  MAP_TERRAIN_BASE,
  BIOME_COUNT,
  Biome,
  mapLevels,
  mapL0Cols,
  mapRegionGrid,
  mapRegionSize,
  mapRegionVersion,
  configuredSize,
  type MapManifest,
  type WorldSize,
} from '@globalcity/shared';
import { perfCount, perfEnd, perfNow } from './perf.ts';

/** Where snow lies (the real weather, weather.ts): the day map draws snowy ground there. */
export interface SnowSource {
  /** bumped whenever where it is snowy may have changed */
  snowVersion: number;
  isSnowy(tx: number, ty: number): boolean;
}
/** Ground and tree colours of the day palette (packed RGB) -> the same in the snowy biome (boreal: snowy ground,
 *  snow-laden forest, which reads dark green from afar). Ice sheets and snowy ground stay as they are. */
const SNOWY: Map<number, number> = (() => {
  const m = new Map<number, number>();
  const pack = (c: readonly number[]): number => (c[0] << 16) | (c[1] << 8) | c[2];
  for (let b = 0; b < BIOME_COUNT; b++) {
    if (b === Biome.Boreal || b === Biome.Snow) continue;
    for (let k = 0; k < 4; k++) m.set(pack(MAP_PALETTE[MAP_TERRAIN_BASE + b * 4 + k]), pack(MAP_PALETTE[MAP_TERRAIN_BASE + Biome.Boreal * 4 + k]));
  }
  return m;
})();

export type MapKind = 'day' | 'lights';
const MANIFEST_MS = 30_000;
const MAX_BITMAPS = 240; // 256x256 each: about 60 MB at most
const MAX_INFLIGHT = 6;

interface Entry {
  img: ImageBitmap;
  ver: number;
  /** the world (manifest.w) it was drawn for: the landscape can change too (the season's ice) */
  w: string;
  lastUse: number;
  /** the image with snowy ground where it snows (null: none here), for snow version snowVer */
  snowy?: HTMLCanvasElement | null;
  snowVer?: number;
}

/** Maps world tile coordinates to device pixels on the canvas being drawn. */
export interface MapView {
  x(tx: number): number;
  y(ty: number): number;
}

export class MapTileLayer {
  private manifest: MapManifest | null = null;
  private lit = new Set<number>();
  private readonly bitmaps = new Map<string, Entry>();
  private readonly inflight = new Set<string>();
  private queue: { key: string; url: string; ver: number; w: string }[] = [];
  private fetchedAt = -Infinity;
  private manifestInflight = false;
  private frame = 0;
  /** bumped when an image arrives or the manifest changes: anything cached from the old state is stale */
  version = 0;
  /** `version` as the manifest last changed, and as an image of each level last arrived (versionOf) */
  private manifestVersion = 0;
  private readonly levelVersions: number[] = [];
  onUpdate: () => void = () => {};
  /** the whole world at the top level (256 x 128), once loaded: the corner minimap */
  onWorldImage: (img: ImageBitmap) => void = () => {};

  /** where snow lies: the day map shows snowy ground there */
  snow: SnowSource | null = null;

  /** `base`: the world's map address (mapBase); `foreign`: another world than the page's, whose size comes from its
   *  manifest (the page's own is configureWorld's); asked each time when a function (the page moves between worlds). */
  constructor(
    private readonly base = '/map',
    private readonly foreign: boolean | (() => boolean) = false,
  ) {}

  /** The world's size in tiles: the page's own, or (another world) its manifest's; null before that is known. */
  size(): WorldSize | null {
    if (!(typeof this.foreign === 'function' ? this.foreign() : this.foreign)) return configuredSize();
    const m = this.manifest;
    if (!m) return null;
    if (m.size) return { w: m.size[0], h: m.size[1] };
    // (an older server: every world is twice as wide as it is high, in MAP_REGION squares)
    const rows = Math.round(Math.sqrt(m.v.length / 2));
    return { w: rows * 2 * MAP_REGION, h: rows * MAP_REGION };
  }
  /** Done with it (the page shows another world): its images go, and what is still on its way comes to nothing. */
  close(): void {
    this.closed = true;
    this.queue = [];
    for (const e of this.bitmaps.values()) e.img.close();
    this.bitmaps.clear();
    this.onUpdate = this.onWorldImage = () => {};
  }
  private closed = false;

  private get sz(): WorldSize {
    return this.size() ?? configuredSize();
  }

  /** A day image as it is drawn: with snowy ground where the snow lies (worked out once per region per hour). */
  private withSnow(e: Entry, level: number, rx: number, ry: number): ImageBitmap | HTMLCanvasElement {
    const snow = this.snow;
    if (!snow) return e.img;
    if (e.snowVer !== snow.snowVersion) {
      const t0 = perfNow();
      e.snowVer = snow.snowVersion;
      e.snowy = null;
      const w = e.img.width,
        h = e.img.height,
        span = MAP_REGION << level,
        step = 1 << level;
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(e.img, 0, 0);
      const im = g.getImageData(0, 0, w, h),
        d = im.data;
      let n = 0;
      for (let y = 0, o = 0; y < h; y++) {
        const ty = ry * span + y * step + step / 2;
        for (let x = 0; x < w; x++, o += 4) {
          const to = SNOWY.get((d[o] << 16) | (d[o + 1] << 8) | d[o + 2]);
          if (to === undefined || !snow.isSnowy(rx * span + x * step + step / 2, ty)) continue;
          d[o] = to >> 16;
          d[o + 1] = (to >> 8) & 255;
          d[o + 2] = to & 255;
          n++;
        }
      }
      if (n) {
        g.putImageData(im, 0, 0);
        e.snowy = c;
      }
      perfEnd('map.snow', t0);
    }
    return e.snowy ?? e.img;
  }

  /** `version` as last changed for what a drawing at `level` shows: its own images, the coarser ones that stand in for
   *  those still missing, and the finer ones drawn over them (draw). */
  versionOf(level: number): number {
    let v = this.manifestVersion;
    for (let L = Math.max(0, level - 1); L < this.levelVersions.length; L++) v = Math.max(v, this.levelVersions[L] ?? 0);
    return v;
  }

  get ready(): boolean {
    return this.manifest !== null;
  }

  /** Nothing of it on its way. */
  get idle(): boolean {
    return this.manifest !== null && !this.inflight.size && !this.queue.length;
  }

  /** Fetch the manifest if the last one is older than MANIFEST_MS (call while the map is on screen). */
  maybeRefresh(now = Date.now()): void {
    if (this.closed || this.manifestInflight || now - this.fetchedAt < MANIFEST_MS) return;
    this.manifestInflight = true;
    this.fetchedAt = now;
    fetch(`${this.base}/manifest`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((m: MapManifest) => {
        if (this.closed) return;
        const changed = !this.manifest || this.manifest.w !== m.w || this.manifest.v.some((v, i) => v !== m.v[i]);
        this.manifest = m;
        this.lit = new Set(m.lit);
        if (changed) {
          this.manifestVersion = ++this.version;
          this.onUpdate();
        }
        this.want('day', mapLevels(this.sz) - 1, 0, 0); // the whole world, for the minimap and as the fallback under everything
      })
      .catch((e) => console.warn('[map] manifest failed:', (e as Error).message))
      .finally(() => {
        this.manifestInflight = false;
      });
  }

  /** Level whose pixels are at least one device pixel, for `devicePxPerTile`. */
  static levelFor(devicePxPerTile: number): number {
    if (devicePxPerTile >= 1) return 0;
    return Math.min(mapLevels() - 1, Math.max(0, Math.ceil(Math.log2(1 / devicePxPerTile) - 1e-9)));
  }

  private hasLights(level: number, rx: number, ry: number): boolean {
    const n = 1 << level;
    for (let y = ry * n; y < (ry + 1) * n; y++) for (let x = rx * n; x < (rx + 1) * n; x++) if (this.lit.has(y * mapL0Cols(this.sz) + x)) return true;
    return false;
  }

  private url(kind: MapKind, level: number, rx: number, ry: number, ver: number): string {
    return `${this.base}/${kind}/${level}/${rx}/${ry}.png?w=${encodeURIComponent(this.manifest?.w ?? '')}&v=${ver}`;
  }

  /** The current image for a region, starting a fetch when it's missing or out of date. */
  private want(kind: MapKind, level: number, rx: number, ry: number): ImageBitmap | null {
    if (!this.manifest) return null;
    const key = `${kind}/${level}/${rx}/${ry}`;
    const ver = mapRegionVersion(this.manifest.v, level, rx, ry, this.sz);
    const e = this.bitmaps.get(key);
    if (e) e.lastUse = this.frame;
    const w = this.manifest.w;
    if ((!e || e.ver !== ver || e.w !== w) && !this.inflight.has(key) && !this.queue.some((q) => q.key === key)) {
      this.queue.push({ key, url: this.url(kind, level, rx, ry, ver), ver, w });
      this.pump();
    }
    return e?.img ?? null; // an out-of-date image is still better than nothing while the new one loads
  }

  private pump(): void {
    while (this.inflight.size < MAX_INFLIGHT && this.queue.length) {
      const { key, url, ver, w } = this.queue.shift()!;
      this.inflight.add(key);
      fetch(url)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((b) => createImageBitmap(b))
        .then((img) => {
          if (this.closed) return img.close();
          this.bitmaps.get(key)?.img.close();
          this.bitmaps.set(key, { img, ver, w, lastUse: this.frame });
          perfCount('map.img');
          if (key === `day/${mapLevels(this.sz) - 1}/0/0`) this.onWorldImage(img);
          this.evict();
          this.levelVersions[Number(key.split('/')[1])] = ++this.version;
          this.onUpdate();
        })
        .catch((e) => console.warn('[map] image failed:', key, (e as Error).message))
        .finally(() => {
          this.inflight.delete(key);
          this.pump();
        });
    }
  }

  private evict(): void {
    if (this.bitmaps.size <= MAX_BITMAPS) return;
    const top = `day/${mapLevels(this.sz) - 1}/0/0`;
    const old = [...this.bitmaps.entries()].filter(([k]) => k !== top).sort((a, b) => a[1].lastUse - b[1].lastUse);
    for (let i = 0; i < old.length && this.bitmaps.size > MAX_BITMAPS; i++) {
      if (old[i][1].lastUse === this.frame) break; // on screen now
      old[i][1].img.close();
      this.bitmaps.delete(old[i][0]);
    }
  }

  /**
   * Draw `kind` for the screen rectangle (rx0, ry0)-(rx1, ry1) (device pixels) at `level`. Missing regions are
   * filled from the nearest coarser level that is loaded, and the next finer one. Returns how many regions are still loading.
   */
  draw(g: CanvasRenderingContext2D, kind: MapKind, level: number, view: MapView, rx0: number, ry0: number, rx1: number, ry1: number): number {
    if (!this.manifest) return 0;
    this.frame++;
    const span = MAP_REGION << level;
    const { cols, rows } = mapRegionGrid(level, this.sz);
    const { w: W, h: H } = this.sz;
    // visible region range from the screen rectangle
    const tx = (px: number) => {
      const a = view.x(0),
        b = view.x(W);
      return ((px - a) / (b - a)) * W;
    };
    const ty = (py: number) => {
      const a = view.y(0),
        b = view.y(H);
      return ((py - a) / (b - a)) * H;
    };
    const c0 = Math.max(0, Math.floor(tx(rx0) / span)),
      c1 = Math.min(cols - 1, Math.floor((tx(rx1) - 1e-6) / span));
    const r0 = Math.max(0, Math.floor(ty(ry0) / span)),
      r1 = Math.min(rows - 1, Math.floor((ty(ry1) - 1e-6) / span));
    let missing = 0;
    for (let ry = r0; ry <= r1; ry++)
      for (let rx = c0; rx <= c1; rx++) {
        if (kind === 'lights' && !this.hasLights(level, rx, ry)) continue;
        const { w, h } = mapRegionSize(level, rx, ry, this.sz);
        const wx0 = rx * span,
          wy0 = ry * span,
          wx1 = wx0 + (w << level),
          wy1 = wy0 + (h << level);
        const dx0 = view.x(wx0),
          dy0 = view.y(wy0),
          dw = view.x(wx1) - dx0,
          dh = view.y(wy1) - dy0;
        const img = this.want(kind, level, rx, ry);
        if (img) {
          const e = this.bitmaps.get(`${kind}/${level}/${rx}/${ry}`)!;
          g.drawImage(kind === 'day' ? this.withSnow(e, level, rx, ry) : img, 0, 0, w, h, dx0, dy0, dw, dh);
          continue;
        }
        missing++;
        // fall back to a coarser level that is loaded (never fetch for it: the top level is always on its way)
        for (let L = level + 1; L < mapLevels(this.sz); L++) {
          const aspan = MAP_REGION << L,
            ax = Math.floor(wx0 / aspan),
            ay = Math.floor(wy0 / aspan);
          const e = this.bitmaps.get(`${kind}/${L}/${ax}/${ay}`);
          if (!e) continue;
          const sx = (wx0 - ax * aspan) >> L,
            sy = (wy0 - ay * aspan) >> L;
          const sw = Math.max(1, (w << level) >> L),
            sh = Math.max(1, (h << level) >> L);
          g.drawImage(kind === 'day' ? this.withSnow(e, L, ax, ay) : e.img, sx, sy, sw, sh, dx0, dy0, dw, dh);
          break;
        }
        // and over that the finer level's, where it is loaded (zooming out)
        for (let i = 0; level > 0 && i < 4; i++) {
          const L = level - 1,
            fx = rx * 2 + (i & 1),
            fy = ry * 2 + (i >> 1);
          const e = this.bitmaps.get(`${kind}/${L}/${fx}/${fy}`);
          if (!e) continue;
          const x0 = view.x(fx * (MAP_REGION << L)),
            y0 = view.y(fy * (MAP_REGION << L));
          const x1 = view.x(fx * (MAP_REGION << L) + (e.img.width << L)),
            y1 = view.y(fy * (MAP_REGION << L) + (e.img.height << L));
          g.drawImage(kind === 'day' ? this.withSnow(e, L, fx, fy) : e.img, x0, y0, x1 - x0, y1 - y0);
        }
      }
    return missing;
  }

  /** Ask for `kind`'s regions at `level` over tiles (x0, y0)-(x1, y1) without drawing them, to have them here before
   *  they are drawn. */
  fetch(kind: MapKind, level: number, x0: number, y0: number, x1: number, y1: number): void {
    if (!this.manifest) return;
    const span = MAP_REGION << level;
    const { cols, rows } = mapRegionGrid(level, this.sz);
    const c1 = Math.min(cols - 1, Math.floor((x1 - 1e-6) / span)),
      r1 = Math.min(rows - 1, Math.floor((y1 - 1e-6) / span));
    for (let ry = Math.max(0, Math.floor(y0 / span)); ry <= r1; ry++)
      for (let rx = Math.max(0, Math.floor(x0 / span)); rx <= c1; rx++) if (kind === 'day' || this.hasLights(level, rx, ry)) this.want(kind, level, rx, ry);
  }

  /** Draw the world's tiles (tx, ty) and n on, both ways, from the closest day image that is here (nothing is fetched,
   *  nothing worked out for it), over a rectangle of the screen. False: there is none. */
  drawPiece(g: CanvasRenderingContext2D, tx: number, ty: number, n: number, x: number, y: number, w: number, h: number): boolean {
    if (!this.manifest) return false;
    for (let level = 0; level < mapLevels(this.sz); level++) {
      const span = MAP_REGION << level,
        rx = Math.floor(tx / span),
        ry = Math.floor(ty / span);
      const e = this.bitmaps.get(`day/${level}/${rx}/${ry}`);
      if (!e) continue;
      const px = n / 2 ** level;
      g.drawImage((e.snowVer === this.snow?.snowVersion && e.snowy) || e.img, (tx - rx * span) / 2 ** level, (ty - ry * span) / 2 ** level, px, px, x, y, w, h);
      return true;
    }
    return false;
  }

  /** Test hook: number of decoded region images held. */
  get bitmapCount(): number {
    return this.bitmaps.size;
  }
}
