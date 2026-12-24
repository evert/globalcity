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
import { perfEnd, perfNow } from './perf.ts';
import { lowGraphics } from './lowgfx.ts';
import { bakeRock } from './rockmap.ts';
import type { AuroraLayer } from './aurora.ts';

/** A game world's map texture is never wider than this (4096 is 128 region images on the Earth). */
const MAX_TEX_W = 4096;
/** The detail on the screen (WorldMap.detail) is never more than this many px either way... */
const DETAIL_MAX_PX = 2048;
/** ...and drawn again no more often than this, as its regions load (ms). */
const DETAIL_EVERY_MS = 250;
/** The whole map is put together again no more often than this as its regions load (ms): each time it is drawn and sent
 *  to the GPU whole, tens of MB. */
const COMPOSE_EVERY_MS = 500;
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

/** A day and a lights texture. */
type Pair = { day: WebGLTexture; lights: WebGLTexture };
/** Each step of making a picture draws this many regions of a row (MAP_REGION px high) and sends them to the GPU... */
const PIECE_PX = 2 * MAP_REGION;
/** ...and it takes steps for this long a call at most (ms; at least one). */
const STEPS_MS = 4;

/**
 * A world's map at one level over a rectangle of it, in a day and a lights texture (the whole of it round the ball, or
 * the part on the screen in more detail). Made again (another level or place, or more of its regions here) into a
 * second pair of textures a few regions a frame, while the one made before is shown, and swapped in once whole: no
 * frame draws it all and sends it all to the GPU (tens of MB), which is what makes a phone's frames stall.
 */
class Picture {
  /** what is shown: its key (level and rectangle; '' none), the tiles' version, when it was made, and where it is (uv:
   *  u0, v0, u1, v1) */
  key = '';
  version = -1;
  at = -Infinity;
  rect: [number, number, number, number] = [0, 0, 1, 1];
  level = -1;
  shown: Pair | null = null;
  private spare: Pair | null = null;
  private readonly day = document.createElement('canvas');
  private readonly lights = document.createElement('canvas');
  /** the next one on its way: `step` of `steps`, each a piece of a row of regions, the day's rows then the lights' */
  private job: { key: string; level: number; version: number; box: readonly number[]; w: number; h: number; step: number; steps: number } | null = null;

  constructor(
    private readonly gl: SpaceGL,
    private readonly tiles: MapTileLayer,
    private readonly wrap: boolean,
  ) {}

  lost(): void {
    this.shown = this.spare = this.job = null;
    this.key = '';
    this.version = this.level = -1;
  }

  /**
   * Have picture `key` (`level` over `box`, tiles: x0, y0, x1, y1, of a world `size`) shown as of tiles version
   * `version`: a few regions a call; all at once when nothing is shown yet nor on its way, unless `steady`. True once
   * it is.
   */
  make(key: string, level: number, box: readonly number[], version: number, size: { w: number; h: number }, steady: boolean): boolean {
    if (this.key === key && this.version === version) return true;
    const all = !steady && !this.shown && this.job?.key !== key;
    // (more regions come in on the way: not started again for them, they are there the next time)
    if (this.job?.key !== key) {
      const w = Math.max(1, (box[2] - box[0]) >> level),
        h = Math.max(1, (box[3] - box[1]) >> level);
      for (const c of [this.day, this.lights])
        if (c.width !== w || c.height !== h) {
          c.width = w;
          c.height = h;
        }
      const gl = this.gl.gl;
      this.spare ??= { day: this.gl.texture(gl.NEAREST, this.wrap), lights: this.gl.texture(gl.NEAREST, this.wrap) };
      this.gl.allocate(this.spare.day, w, h);
      this.gl.allocate(this.spare.lights, w, h);
      this.job = { key, level, version, box, w, h, step: 0, steps: 2 * Math.ceil(h / MAP_REGION) * Math.ceil(w / PIECE_PX) };
    }
    const j = this.job,
      spare = this.spare!;
    const t0 = performance.now();
    const view = { x: (tx: number) => (tx - j.box[0]) / (1 << j.level), y: (ty: number) => (ty - j.box[1]) / (1 << j.level) };
    const pieces = Math.ceil(j.w / PIECE_PX),
      rows = Math.ceil(j.h / MAP_REGION);
    do {
      const row = Math.floor(j.step / pieces),
        kind = row < rows ? 'day' : 'lights',
        x0 = (j.step % pieces) * PIECE_PX,
        x1 = Math.min(j.w, x0 + PIECE_PX),
        y0 = (row % rows) * MAP_REGION,
        y1 = Math.min(j.h, y0 + MAP_REGION);
      const g = (kind === 'day' ? this.day : this.lights).getContext('2d', { willReadFrequently: true })!;
      g.clearRect(x0, y0, x1 - x0, y1 - y0);
      g.imageSmoothingEnabled = false;
      this.tiles.draw(g, kind, j.level, view, x0, y0, x1, y1);
      this.gl.uploadPart(spare[kind], x0, y0, x1 - x0, y1 - y0, g.getImageData(x0, y0, x1 - x0, y1 - y0).data);
    } while (++j.step < j.steps && (all || performance.now() - t0 < STEPS_MS));
    if (j.step < j.steps) return false;
    // (the one shown till now let go: two of each only while the next is on its way)
    this.gl.deleteTexture(this.shown?.day);
    this.gl.deleteTexture(this.shown?.lights);
    this.shown = spare;
    this.spare = null;
    this.job = null;
    this.key = key;
    this.level = j.level;
    this.version = j.version;
    this.at = performance.now();
    this.rect = [j.box[0] / size.w, j.box[1] / size.h, j.box[2] / size.w, j.box[3] / size.h];
    return true;
  }
}

/** A game world's map: the tiles composed into a day and a lights canvas, uploaded when they change. */
class WorldMap {
  readonly tiles: MapTileLayer;
  /** the whole map round the ball, and the part on the screen in more detail */
  private readonly whole: Picture;
  private readonly det: Picture;
  private gpu: { clouds: WebGLTexture; aurora: WebGLTexture | null; none: WebGLTexture } | null = null;
  private cloudVersion = -1;
  private auroraVersion = -1;
  private composeTimer: ReturnType<typeof setTimeout> | null = null;
  /** the whole map's level as last asked for (textures) */
  private wanted = -1;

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
    this.whole = new Picture(gl, this.tiles, true);
    this.det = new Picture(gl, this.tiles, false);
  }

  lost(): void {
    this.gpu = null;
    this.cloudVersion = this.auroraVersion = -1;
    this.whole.lost();
    this.det.lost();
  }

  /** The snow moved (a new hour of weather): draw the map again. */
  snowChanged(): void {
    this.whole.version = this.det.version = -1;
    this.scheduleCompose();
  }

  /** (more regions came in: the map shown is drawn again with them in a moment) */
  private scheduleCompose(): void {
    if (this.composeTimer) return;
    this.composeTimer = setTimeout(() => {
      this.composeTimer = null;
      this.redraw();
    }, COMPOSE_EVERY_MS);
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

  /** Picture `p` as `key` (`level` over `box`) as of the tiles now: again with regions that came in, now and then
   *  (`every` ms). A few regions a call (Picture.make); asks for the next frame while it isn't done. True once it is. */
  private make(p: Picture, key: string, level: number, box: readonly number[], every: number, steady = false): boolean {
    const size = this.tiles.size();
    if (!size) return false;
    const version = this.tiles.versionOf(level);
    // (more regions come in: drawn again with all that came in a while, not as each one comes)
    if (p.key === key && p.version !== version && p.version >= 0 && performance.now() - p.at < every) {
      this.scheduleCompose();
      return true;
    }
    const t0 = perfNow();
    const done = p.make(key, level, box, version, size, steady);
    perfEnd(p === this.whole ? 'space.compose' : 'space.detail', t0);
    if (!done) this.redraw();
    return done;
  }

  /** Its textures for a ball `around` device px round, composing and uploading what changed. */
  textures(around: number): BodyTextures {
    this.tiles.maybeRefresh();
    const level = this.levelFor(around),
      size = this.tiles.size();
    this.wanted = level;
    if (level >= 0 && size) this.make(this.whole, String(level), level, [0, 0, size.w, size.h], COMPOSE_EVERY_MS);
    const gl = this.gl.gl;
    const gpu = (this.gpu ??= { clouds: this.gl.texture(gl.LINEAR), aurora: null, none: this.gl.texture(gl.NEAREST) });
    const wx = this.weather;
    if (wx && wx.ready && this.cloudVersion !== wx.version) {
      const t0 = perfNow();
      this.cloudVersion = wx.version;
      const c = wx.clouds;
      const img = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
      this.gl.upload(gpu.clouds, c.width, c.height, img.data);
      perfEnd('space.clouds', t0);
    }
    // the auroras: a texture only while a storm is on, sent again as they're worked out anew (once a minute)
    const au = this.aurora;
    const auPx = au?.on ? au.pixels : null;
    if (!auPx) {
      this.gl.deleteTexture(gpu.aurora);
      gpu.aurora = null;
      this.auroraVersion = -1;
    } else if (this.auroraVersion !== au!.version || !gpu.aurora) {
      this.auroraVersion = au!.version;
      gpu.aurora ??= this.gl.texture(gl.LINEAR_MIPMAP_LINEAR);
      this.gl.upload(gpu.aurora, au!.canvas.width, au!.canvas.height, auPx, true);
    }
    // (nothing drawn yet: the plain colour, not a blank map)
    const shown = this.tiles.ready ? this.whole.shown : null;
    return {
      day: shown?.day ?? null,
      lights: shown?.lights ?? gpu.none,
      clouds: gpu.clouds,
      cloudsOn: !!wx?.cloudsShown && globeClouds(),
      aurora: gpu.aurora,
    };
  }

  /**
   * Make ready a ball `around` device px round, and its detail over `rect` at `devicePxPerTile` (as textures() and
   * detail() then find them), a few regions a call, so that no frame takes long: true once all is done. Its regions
   * are asked for first (fetch): drawn before they are here, it would be drawn again as they come. The detail first:
   * that is what shows at first, as the flat map hands over.
   */
  prepare(around: number, rect: readonly number[], devicePxPerTile: number): boolean {
    const level = this.levelFor(around),
      size = this.tiles.size();
    if (level < 0 || !size) return false;
    const at = this.detailBox(rect, devicePxPerTile, level);
    if (at && !this.make(this.det, `${at.level}/${at.box.join(',')}`, at.level, at.box, DETAIL_EVERY_MS, true)) return false;
    return this.make(this.whole, String(level), level, [0, 0, size.w, size.h], COMPOSE_EVERY_MS, true);
  }

  /**
   * The part of it on the screen in the flat map's own detail, for a view of `devicePxPerTile` (close to the flat
   * map, the whole map would need to be many times wider than a texture can be): the region images the flat map
   * would draw, over `rect` (tiles: x0, y0, x1, y1), snapped out to whole regions so it is drawn again only as the
   * view moves into new ones (or more of them load). Null when the whole map is fine enough. The one shown before, as
   * the next is made.
   */
  detail(rect: readonly number[], devicePxPerTile: number): BodyTextures['detail'] {
    const at = this.detailBox(rect, devicePxPerTile, this.wanted);
    if (!at) return null;
    const d = this.det;
    this.make(d, `${at.level}/${at.box.join(',')}`, at.level, at.box, DETAIL_EVERY_MS);
    // (one of a level as coarse as the whole map's, from before it was finer: none)
    return d.shown && d.level < this.wanted ? { day: d.shown.day, lights: d.shown.lights, rect: d.rect } : null;
  }
  /** The detail's level and its rectangle (tiles: x0, y0, x1, y1, whole regions) for `rect` at `devicePxPerTile`; null
   *  where the whole map at level `whole` is fine enough. */
  private detailBox(rect: readonly number[], devicePxPerTile: number, whole: number): { level: number; box: number[] } | null {
    const size = this.tiles.size();
    if (!size || whole < 0) return null;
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
    return level >= whole ? null : { level, box }; // (no finer than the whole map's)
  }

  /** Ask for all a ball `around` px round needs, and the detail over `rect` at `devicePxPerTile` (as detail()), without
   *  drawing any of it: true once it is all here. */
  fetch(around: number, rect?: readonly number[], devicePxPerTile = 0): boolean {
    this.tiles.maybeRefresh();
    const level = this.levelFor(around),
      size = this.tiles.size();
    if (level < 0 || !size || !this.tiles.ready) return false;
    for (const kind of ['day', 'lights'] as const) this.tiles.fetch(kind, level, 0, 0, size.w, size.h);
    const d = rect && this.detailBox(rect, devicePxPerTile, level);
    if (d) for (const kind of ['day', 'lights'] as const) this.tiles.fetch(kind, d.level, d.box[0], d.box[1], d.box[2], d.box[3]);
    return this.idle;
  }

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
    this.rockTex = null;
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

  /** Ask for what a world's maps need for a ball `radius` device px across, and its detail over `rect` (as worldDetail),
   *  without drawing them yet: true once all it asked for is here. */
  worldFetch(id: WorldId, radius: number, rect?: readonly number[], devicePxPerTile?: number): boolean {
    return this.world(id).fetch(2 * Math.PI * radius, rect, devicePxPerTile);
  }

  /** Make ready a world's maps for a ball `radius` device px across and its detail over `rect` (as worldTextures and
   *  worldDetail then find them), a part a call: true once done (WorldMap.prepare). */
  worldPrepare(id: WorldId, radius: number, rect: readonly number[], devicePxPerTile: number): boolean {
    return this.world(id).prepare(2 * Math.PI * radius, rect, devicePxPerTile);
  }

  /** The part of a world on the screen in the flat map's detail (WorldMap.detail). */
  worldDetail(id: WorldId, rect: readonly number[], devicePxPerTile: number): BodyTextures['detail'] {
    return this.world(id).detail(rect, devicePxPerTile);
  }

  /** An asteroid's shape (rockmap.ts), the one all have: worked out once first asked for, a few ms at a time (null: not
   *  yet). */
  rock(): WebGLTexture | null {
    if (this.rockTex || this.rockMaking) return this.rockTex;
    this.rockMaking = true;
    const work = bakeRock(lowGraphics() ? 512 : 1024);
    const go = (): void => {
      for (const t = performance.now(); performance.now() - t < STEPS_MS;) {
        const r = work.next();
        if (!r.done) continue;
        this.rockTex = this.gl.numbers(r.value);
        this.rockMaking = false;
        this.redraw();
        return;
      }
      setTimeout(go);
    };
    setTimeout(go);
    return null;
  }
  private rockTex: WebGLTexture | null = null;
  private rockMaking = false;

  /** A body's own map for a ball `radius` device px across (null: none, or not yet). */
  bodyTexture(id: BodyId, radius: number, now: number): BodyTextures | undefined {
    if (!SPACE_MAPS.has(id)) return undefined;
    let b = this.bodies.get(id);
    if (!b) this.bodies.set(id, (b = new BodyMap(id, this.gl, this.redraw)));
    return { day: b.texture(radius, now) };
  }
}
