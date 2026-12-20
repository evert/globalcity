// The maps wrapped round the bodies in the space view (globe.ts, spacegl.ts), each at the detail its size on the
// screen needs. A game world's is the server's zoomed-out map (maptiles.ts: its own region images, at the level whose
// pixels are about one screen pixel round the ball, up to MAX_TEX_W across), with its city lights; the Earth's also
// with the real clouds, and the real snow while the page shows the Earth (the weather's squares are the Earth's tiles
// then), and the auroras while a solar storm is at the Earth (aurora.ts). Any other body has its own map in two sizes (assets/space/<id>-512.jpg and -2048.jpg): the small one as soon
// as it is more than a dot, the large one only while it is big on the screen, let go again a minute after it last was.
import { MAP_REGION, mapLevels, type BodyId, type WorldId } from '@globalcity/shared';
import { versioned } from './assets.ts';
import { MapTileLayer } from './maptiles.ts';
import { WORLD_DEFS } from './worlddefs.ts';
import { mapBase } from './address.ts';
import { globeViewsOf } from './globeviews.ts';
import type { OverlayMode } from './overlays.ts';
import type { BodyTextures, SpaceGL } from './spacegl.ts';
import type { WeatherLayer } from './weather.ts';
import type { AuroraLayer } from './aurora.ts';

/** A game world's map texture is never wider than this (4096 is 128 region images on the Earth). */
const MAX_TEX_W = 4096;
/** The detail on the screen (WorldMap.detail) is never more than this many px either way... */
const DETAIL_MAX_PX = 2048;
/** ...and drawn again no more often than this, as its regions load (ms). */
const DETAIL_EVERY_MS = 250;
/** A body's large map is loaded once it is this big on the screen (radius, device px). */
const LARGE_FROM_PX = 90;
/** ... and let go this long after it last was. */
const LARGE_KEEP_MS = 60_000;
/** The bodies with their own map (assets/space; ATTRIBUTION.md). */
export const SPACE_MAPS: ReadonlySet<BodyId> = new Set<BodyId>([
  'mercury',
  'jupiter',
  'saturn',
  'phobos',
  'deimos',
  'io',
  'europa',
  'ganymede',
  'callisto',
  'enceladus',
  'tethys',
  'dione',
  'rhea',
  'titan',
  'iapetus',
  'titania',
  'oberon',
  'triton',
]);

/** A game world's map: the tiles composed into a day and a lights canvas, uploaded when they change. */
class WorldMap {
  readonly tiles: MapTileLayer;
  private readonly day = document.createElement('canvas');
  private readonly lights = document.createElement('canvas');
  private gpu: { day: WebGLTexture; lights: WebGLTexture; clouds: WebGLTexture; aurora: WebGLTexture | null } | null = null;
  private level = -1;
  private composedVersion = -1;
  private uploadedVersion = -1;
  private cloudVersion = -1;
  private auroraVersion = -1;
  private composeTimer: ReturnType<typeof setTimeout> | null = null;
  /** composed afresh since the last upload */
  private dirty = false;

  constructor(
    readonly world: WorldId,
    private readonly gl: SpaceGL,
    private readonly redraw: () => void,
    private readonly weather: WeatherLayer | null,
    here: () => WorldId,
    private readonly aurora: AuroraLayer | null = null,
  ) {
    const foreign = (): boolean => world !== here();
    this.tiles = new MapTileLayer(mapBase(world), foreign);
    if (weather)
      this.tiles.snow = {
        get snowVersion() {
          return foreign() ? -1 : weather.snowVersion;
        },
        isSnowy: (tx, ty) => !foreign() && weather.isSnowy(tx, ty),
      };
    this.tiles.onUpdate = () => this.scheduleCompose();
  }

  lost(): void {
    this.gpu = null;
    this.uploadedVersion = this.cloudVersion = this.auroraVersion = -1;
    this.det.gpu = null;
    this.det.key = '';
  }

  /** The snow moved (a new hour of weather): draw the map again. */
  snowChanged(): void {
    this.composedVersion = -1;
    this.scheduleCompose();
  }

  private scheduleCompose(): void {
    if (this.composeTimer) return;
    this.composeTimer = setTimeout(() => {
      this.composeTimer = null;
      this.composedVersion = -1;
      this.redraw();
    }, 500);
  }

  /** The level to draw at for a ball `around` device px round its equator. */
  private levelFor(around: number): number {
    const size = this.tiles.size();
    if (!size) return -1;
    const levels = mapLevels(size);
    const finest = Math.ceil(Math.log2(size.w / Math.min(MAX_TEX_W, size.w)));
    return Math.min(levels - 1, Math.max(finest, 0, Math.round(Math.log2(size.w / Math.max(1, around)))));
  }

  /** All it asked for is here. */
  get idle(): boolean {
    return this.tiles.idle;
  }

  /** Its textures for a ball `around` device px round, composing and uploading what changed. */
  textures(around: number): BodyTextures {
    this.tiles.maybeRefresh();
    const level = this.levelFor(around);
    const size = this.tiles.size();
    if (level >= 0 && size && (level !== this.level || this.composedVersion !== this.tiles.version)) {
      this.level = level;
      this.composedVersion = this.tiles.version;
      const w = Math.max(1, size.w >> level),
        h = Math.max(1, size.h >> level);
      for (const c of [this.day, this.lights])
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
      const view = { x: (tx: number) => (tx / size.w) * w, y: (ty: number) => (ty / size.h) * h };
      const dg = this.day.getContext('2d', { willReadFrequently: true })!;
      dg.imageSmoothingEnabled = false;
      this.tiles.draw(dg, 'day', level, view, 0, 0, w, h);
      const lg = this.lights.getContext('2d', { willReadFrequently: true })!;
      lg.clearRect(0, 0, w, h);
      lg.imageSmoothingEnabled = false;
      this.tiles.draw(lg, 'lights', level, view, 0, 0, w, h);
      this.dirty = true;
    }
    const gl = this.gl.gl;
    this.gpu ??= { day: this.gl.texture(gl.NEAREST), lights: this.gl.texture(gl.NEAREST), clouds: this.gl.texture(gl.LINEAR), aurora: null };
    if (this.dirty || this.uploadedVersion < 0) {
      this.dirty = false;
      this.uploadedVersion = this.composedVersion;
      for (const [c, t] of [
        [this.day, this.gpu.day],
        [this.lights, this.gpu.lights],
      ] as const) {
        if (!c.width) continue;
        const img = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
        this.gl.upload(t, c.width, c.height, img.data);
      }
    }
    const wx = this.weather;
    if (wx && wx.ready && this.cloudVersion !== wx.version) {
      this.cloudVersion = wx.version;
      const c = wx.clouds;
      const img = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
      this.gl.upload(this.gpu.clouds, c.width, c.height, img.data);
    }
    // the auroras: a texture only while a storm is on, sent again as they're worked out anew (once a minute)
    const au = this.aurora;
    const auPx = au?.on ? au.pixels : null;
    if (!auPx) {
      this.gl.deleteTexture(this.gpu.aurora);
      this.gpu.aurora = null;
      this.auroraVersion = -1;
    } else if (this.auroraVersion !== au!.version || !this.gpu.aurora) {
      this.auroraVersion = au!.version;
      this.gpu.aurora ??= this.gl.texture(gl.LINEAR_MIPMAP_LINEAR);
      this.gl.upload(this.gpu.aurora, au!.canvas.width, au!.canvas.height, auPx, true);
    }
    // (nothing drawn yet: the plain colour, not a blank map)
    const has = this.composedVersion >= 0 && this.tiles.ready;
    return {
      day: has ? this.gpu.day : null,
      lights: this.gpu.lights,
      clouds: this.gpu.clouds,
      cloudsOn: !!wx?.cloudsShown && globeClouds(),
      aurora: this.gpu.aurora,
    };
  }

  /**
   * The part of it on the screen in the flat map's own detail, for a view of `devicePxPerTile` (close to the flat
   * map, the whole map would need to be many times wider than a texture can be): the region images the flat map
   * would draw, over `rect` (tiles: x0, y0, x1, y1), snapped out to whole regions so it is drawn again only as the
   * view moves into new ones (or more of them load). Null when the whole map is fine enough.
   */
  detail(rect: readonly number[], devicePxPerTile: number): BodyTextures['detail'] {
    const size = this.tiles.size();
    if (!size || this.level < 0) return null;
    let level = MapTileLayer.levelFor(devicePxPerTile);
    const levels = mapLevels(size);
    const x0 = Math.max(0, rect[0]),
      y0 = Math.max(0, rect[1]),
      x1 = Math.min(size.w, rect[2]),
      y1 = Math.min(size.h, rect[3]);
    if (x1 <= x0 || y1 <= y0) return null;
    let box: number[] = [];
    for (; level < levels; level++) {
      const span = MAP_REGION << level;
      box = [
        Math.floor(x0 / span) * span,
        Math.floor(y0 / span) * span,
        Math.min(size.w, Math.ceil(x1 / span) * span),
        Math.min(size.h, Math.ceil(y1 / span) * span),
      ];
      if ((box[2] - box[0]) >> level <= DETAIL_MAX_PX && (box[3] - box[1]) >> level <= DETAIL_MAX_PX) break;
    }
    if (level >= this.level) return null; // (no finer than the whole map's)
    const key = `${level}/${box.join(',')}`;
    const now = performance.now();
    const d = this.det;
    if (d.key !== key || (d.version !== this.tiles.version && now - d.at > DETAIL_EVERY_MS)) {
      d.key = key;
      d.version = this.tiles.version;
      d.at = now;
      const w = (box[2] - box[0]) >> level,
        h = (box[3] - box[1]) >> level;
      const view = { x: (tx: number) => (tx - box[0]) / (1 << level), y: (ty: number) => (ty - box[1]) / (1 << level) };
      for (const [c, kind] of [
        [d.day, 'day'],
        [d.lights, 'lights'],
      ] as const) {
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
        const g = c.getContext('2d', { willReadFrequently: true })!;
        g.clearRect(0, 0, w, h);
        g.imageSmoothingEnabled = false;
        this.tiles.draw(g, kind, level, view, 0, 0, w, h);
      }
      const gl = this.gl.gl;
      d.gpu ??= { day: this.gl.texture(gl.NEAREST, false), lights: this.gl.texture(gl.NEAREST, false) };
      for (const [c, t] of [
        [d.day, d.gpu.day],
        [d.lights, d.gpu.lights],
      ] as const)
        this.gl.upload(t, w, h, c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data);
      d.rect = [box[0] / size.w, box[1] / size.h, box[2] / size.w, box[3] / size.h];
    }
    // (more of it still loading: drawn again in a moment)
    if (d.version !== this.tiles.version) setTimeout(this.redraw, DETAIL_EVERY_MS);
    return d.gpu ? { day: d.gpu.day, lights: d.gpu.lights, rect: d.rect } : null;
  }
  private readonly det: {
    key: string;
    version: number;
    at: number;
    day: HTMLCanvasElement;
    lights: HTMLCanvasElement;
    gpu: { day: WebGLTexture; lights: WebGLTexture } | null;
    rect: [number, number, number, number];
  } = { key: '', version: -1, at: 0, day: document.createElement('canvas'), lights: document.createElement('canvas'), gpu: null, rect: [0, 0, 0, 0] };

  /** How many tiles wide its map is (null before its manifest says). */
  width(): number | null {
    return this.tiles.size()?.w ?? null;
  }
}

/** A body's own map, small and large. */
class BodyMap {
  private small: WebGLTexture | null = null;
  private large: WebGLTexture | null = null;
  private asked = { small: false, large: false };
  private largeUsed = 0;

  constructor(
    readonly id: BodyId,
    private readonly gl: SpaceGL,
    private readonly redraw: () => void,
  ) {}

  lost(): void {
    this.small = this.large = null;
    this.asked = { small: false, large: false };
  }

  private load(which: 'small' | 'large'): void {
    this.asked[which] = true;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      const gl = this.gl.gl;
      const t = this.gl.texture(gl.LINEAR_MIPMAP_LINEAR);
      this.gl.upload(t, c.width, c.height, g.getImageData(0, 0, c.width, c.height).data, true);
      this[which] = t;
      this.redraw();
    };
    img.onerror = () => {
      /* no map: its colour */
    };
    img.src = versioned(`/assets/space/${this.id}-${which === 'small' ? 512 : 2048}.jpg`);
  }

  /** Its map for a ball `radius` device px across the screen, asking for what it needs. */
  texture(radius: number, now: number): WebGLTexture | null {
    if (!this.asked.small) this.load('small');
    if (radius >= LARGE_FROM_PX) {
      this.largeUsed = now;
      if (!this.asked.large) this.load('large');
    } else if (this.large && now - this.largeUsed > LARGE_KEEP_MS) {
      this.gl.deleteTexture(this.large);
      this.large = null;
      this.asked.large = false;
    }
    return (radius >= LARGE_FROM_PX * 0.7 && this.large) || this.small || this.large;
  }
}

/** Every body's map, made as it is first needed. */
/** Does this player see the clouds on the globe? Only with a weather satellite at work (missions.ts; main.ts sets
 *  it from the flights). The flat map's weather is everyone's. */
let globeClouds = (): boolean => true;
export function setGlobeClouds(f: () => boolean): void {
  globeClouds = f;
}

export class SpaceMaps {
  private readonly worlds = new Map<WorldId, WorldMap>();
  private readonly bodies = new Map<BodyId, BodyMap>();

  constructor(
    private readonly gl: SpaceGL,
    private readonly redraw: () => void,
    private readonly weather: WeatherLayer,
    /** the world on the screen */
    private readonly here: () => WorldId,
    /** the Earth's auroras (aurora.ts) */
    private readonly aurora: AuroraLayer | null = null,
  ) {}

  /** The GPU lost everything: start again. */
  lost(): void {
    for (const w of this.worlds.values()) w.lost();
    for (const b of this.bodies.values()) b.lost();
    this.views.clear();
  }

  snowChanged(): void {
    this.worlds.get('earth')?.snowChanged();
  }

  private world(id: WorldId): WorldMap {
    let w = this.worlds.get(id);
    // (the real weather is the Earth's)
    if (!w)
      this.worlds.set(
        id,
        (w = new WorldMap(id, this.gl, this.redraw, WORLD_DEFS[id].weather ? this.weather : null, this.here, id === 'earth' ? this.aurora : null)),
      );
    return w;
  }

  /** A game world's maps for a ball `radius` device px across. */
  worldTextures(id: WorldId, radius: number): BodyTextures {
    return this.world(id).textures(2 * Math.PI * radius);
  }

  /** World `id`'s map view `mode` at `px` device px a tile; null: none, or not here yet. */
  worldView(id: WorldId, mode: OverlayMode, px: number): WebGLTexture | null {
    const v = globeViewsOf(id);
    if (!v?.has(mode)) return null;
    const level = v.level(px),
      key = `${id}/${mode}/${level}`;
    let t = this.views.get(key);
    if (!t) {
      const img = v.image(mode, level);
      if (!img) {
        void v.load().then((here) => here && this.redraw());
        return null;
      }
      t = this.gl.texture(this.gl.gl.NEAREST);
      this.gl.upload(t, img.w, img.h, img.px);
      this.views.set(key, t);
    }
    return t;
  }
  private readonly views = new Map<string, WebGLTexture>();
  /** Get all of world `id`'s map views ready at that size while there's nothing else to do, a part at a time, so that
   *  turning one on takes no longer than any frame. */
  viewsAhead(id: WorldId, px: number): void {
    const v = globeViewsOf(id);
    if (!v || this.ahead) return;
    const level = v.level(px),
      mode = v.modes.find((m) => !this.views.has(`${id}/${m}/${level}`));
    if (!mode) return;
    this.ahead = true;
    const next = (): void => {
      this.ahead = false;
      if (v.ahead(mode, level) || this.worldView(id, mode, px)) this.viewsAhead(id, px);
    };
    if ('requestIdleCallback' in window) requestIdleCallback(next);
    else setTimeout(next, 50);
  }
  private ahead = false;

  /** All that a world's maps asked for is here. */
  worldIdle(id: WorldId): boolean {
    return this.world(id).idle;
  }

  /** The part of a world on the screen in the flat map's detail (WorldMap.detail). */
  worldDetail(id: WorldId, rect: readonly number[], devicePxPerTile: number): BodyTextures['detail'] {
    return this.world(id).detail(rect, devicePxPerTile);
  }

  /** A body's own map for a ball `radius` device px across (null: none, or not yet). */
  bodyTexture(id: BodyId, radius: number, now: number): BodyTextures | undefined {
    if (!SPACE_MAPS.has(id)) return undefined;
    let b = this.bodies.get(id);
    if (!b) this.bodies.set(id, (b = new BodyMap(id, this.gl, this.redraw)));
    return { day: b.texture(radius, now) };
  }
}
