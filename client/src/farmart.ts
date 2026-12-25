// The farms' pictures (art/prototype/farm/README.md): fields, dirt track, the buildings under snow, tractors, and what
// falls on their land. Every sheet and its size is named here, so that another set (more pixels a tile) is one more
// FarmArtSet. The renderer asks for them tile by tile (drawOn), over the land it has drawn.
import {
  Biome,
  CHUNK,
  CROPS,
  CROP_STAGES,
  CROP_STATES,
  CUSTOMCENTRE,
  FARM_BUILDINGS,
  FIELD_SOILS,
  GROUND_PALETTES,
  MP,
  LOMASK,
  PARKBASE,
  TICK_MS,
  chunkKey,
  describeField,
  describeLook,
  groundLook,
  isCustomTile,
  isFieldTile,
  isRoad,
  isTrack,
  isTrackId,
  pastureOf,
  recolourPixels,
  skinLook,
  TRACKBASE,
  type CropId,
  type FarmShow,
} from '@globalcity/shared';
import { versioned } from './assets.ts';
import { CowHerd } from './farmcows.ts';

/** A set of sheets: where, and how many pixels a tile has in them. */
export interface FarmArtSet {
  dir: string;
  px: number;
  /** a tractor's frame, in tiles */
  vehicle: number;
  /** track has other grass on every second tile: two more rows */
  oddTrack?: boolean;
  /** its colours by biome; absent: biomeart.ts' */
  swap?: (part: Part, biome: number) => ReadonlyMap<number, number>;
}
/** which colours of a sheet go by its biome (detail.ts colours.json) */
type Part = 'fields' | 'track' | 'pasture' | 'fence';
/** The map's own, 16 px a tile like the rest of it. */
export const MAP_SET: FarmArtSet = { dir: '/assets/farm/', px: 16, vehicle: 2 };

/** each sheet, and its cells' size in tiles */
const SHEETS = {
  /** 4x4 tiles a cell; columns: stage, rows: crop * 4 + state */
  fields: 4,
  /** dry, wet, stubble, corn stubble; dry, stubble, corn stubble under snow */
  soil: 4,
  /** columns: the open sides (1 N, 2 E, 4 S, 8 W), then the inner corners NE SE SW NW */
  edge: 1,
  /** columns: the sides they go on to; rows: light, heavy */
  ruts: 1,
  /** columns: the sides it joins, then over a road beside track to its N E S W; rows: bare, under snow */
  track: 1,
  /** columns: heading (0 north, clockwise); rows: tractor, with the drill, with the harvester */
  vehicles: 2,
  /** 2x2 tiles a cell: lush, grazed, bare */
  pasture: 2,
  /** columns: the open sides; a gate N E S W in place of that side; the inner corners NE SE SW NW */
  fence: 1,
  /** columns: heading; rows: animal * 6 + pose (farmcows.ts) */
  cows: 0.75,
} as const;
type Sheet = keyof typeof SHEETS;
const BUILDINGS = Object.values(FARM_BUILDINGS).map((b) => b.custom);
/** their pictures under snow */
const SNOWY: Readonly<Record<string, string>> = { farmhouse: 'yard_red-snow', farmsilo: 'silo-snow', farmpump: 'pump-snow', farmcowbarn: 'cowbarn-snow' };

type Get = (x: number, y: number) => number | undefined;
const SIDES = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
const CORNERS = [
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
] as const;
const SWAPS: Readonly<Record<Part, readonly ('dirt' | 'bank' | 'leaf' | 'leafDark')[]>> = {
  fields: ['leafDark', 'leaf'],
  track: ['leafDark', 'bank'],
  pasture: ['dirt', 'bank', 'leaf', 'leafDark'],
  fence: ['bank'],
};
/** Is there a gate in the fence of pasture tile (x, y) on side k: where a track ends at it, and below its barn's door
 *  (a barn's one ZONEBIT tile), or across the track that runs there? */
function gateAt(get: Get, x: number, y: number, k: number): boolean {
  const [sx, sy] = SIDES[k],
    v = get(x + sx, y + sy) ?? 0,
    door = (dy: number): boolean => k === 0 && ((get(x, y - dy) ?? 0) & LOMASK) === CUSTOMCENTRE && isCustomTile(get(x + 1, y - dy) ?? 0);
  if (isTrack(v)) {
    const m = (v & LOMASK) - TRACKBASE;
    return m === 1 << k || door(2);
  }
  return door(1);
}
const hex = (h: number): [number, number, number] => [h >> 16, (h >> 8) & 255, h & 255];

const summers = new Map<number, number>();
/** Look `look` on a farm's land while no snow lies there: land white all year is green there, as its own seasons go. */
export function farmLook(look: number): number {
  let l = summers.get(look);
  if (l === undefined) {
    const d = describeLook(look),
      warm = (b: Biome): Biome => (b === Biome.Boreal || b === Biome.Snow ? Biome.Oceanic : b);
    if (d.kind === 'skin') l = skinLook(warm(d.biome), d.frozen);
    else if (d.kind === 'ground') l = warm(d.a) === warm(d.b) ? skinLook(warm(d.a), false) : groundLook(warm(d.a), warm(d.b), d.mask);
    else l = look;
    summers.set(look, l);
  }
  return l;
}
/** The biome whose colours a farm's plants and yards have. */
export const farmBiome = (biome: number, snow: boolean): number =>
  snow ? Biome.Boreal : biome === Biome.Boreal || biome === Biome.Snow ? Biome.Oceanic : biome;

/** A tile that farm pictures are drawn on: field, track, or a road that track joins. */
export const hasFarmArt = (v: number): boolean => (v & LOMASK) >= TRACKBASE;

/** A tractor somewhere along its way today. */
interface Place {
  x: number;
  y: number;
  dir: number;
}
/** Where on `trail` (x, y, step of the day) it is at step `t`. */
export function alongTrail(trail: readonly (readonly [number, number, number])[], t: number): Place | null {
  if (!trail.length) return null;
  let k = 0;
  while (k < trail.length - 1 && trail[k + 1][2] <= t) k++;
  const a = trail[k],
    b = trail[k + 1];
  const heading = (p: readonly number[], q: readonly number[]): number =>
    ((Math.round((Math.atan2(q[0] - p[0], p[1] - q[1]) / (2 * Math.PI)) * 8) % 8) + 8) % 8;
  if (!b) {
    let j = k;
    while (j > 0 && trail[j][0] === trail[j - 1][0] && trail[j][1] === trail[j - 1][1]) j--;
    return { x: a[0], y: a[1], dir: j > 0 ? heading(trail[j - 1], trail[j]) : 2 };
  }
  const f = Math.max(0, Math.min(1, (t - a[2]) / (b[2] - a[2] || 1)));
  return {
    x: a[0] + (b[0] - a[0]) * f,
    y: a[1] + (b[1] - a[1]) * f,
    dir: a[0] === b[0] && a[1] === b[1] ? (k > 0 ? heading(trail[k - 1], a) : 2) : heading(a, b),
  };
}

interface Seen {
  show: FarmShow;
  /** performance.now() as it came */
  at: number;
}

/** A set's sheets, fetched when first drawn from. */
class Sheets {
  private readonly images = new Map<string, HTMLImageElement>();
  private readonly tinted = new Map<string, CanvasImageSource>();
  constructor(
    readonly set: FarmArtSet,
    private readonly onReady: () => void,
  ) {}

  /** Picture `name`; null while it is on its way (`then`: when it is here). */
  image(name: string, then?: () => void): HTMLImageElement | null {
    let img = this.images.get(name);
    if (!img) {
      img = new Image();
      img.onload = () => this.onReady();
      img.src = versioned(`${this.set.dir}${name}.png`);
      this.images.set(name, img);
    }
    if (img.complete && img.naturalWidth > 0) return img;
    if (then) img.addEventListener('load', then, { once: true });
    return null;
  }
  /** Sheet `name` with the colours of its `part` those of `biome`. */
  sheet(name: Sheet, biome: number, part: Part = 'fields'): CanvasImageSource | null {
    const img = this.image(name);
    if (!img || biome === Biome.Temperate) return img;
    const key = `${name}|${biome}`;
    let c = this.tinted.get(key);
    if (!c) {
      if (this.set.swap) c = recoloured(img, this.set.swap(part, biome));
      const p = GROUND_PALETTES[biome as Biome] ?? GROUND_PALETTES[Biome.Temperate];
      c ??= recoloured(img, new Map(SWAPS[part].map((k) => [MP[k], p[k]] as const)));
      this.tinted.set(key, c);
    }
    return c;
  }
  cell(g: CanvasRenderingContext2D, s: CanvasImageSource, sheet: Sheet, col: number, row: number, dx: number, dy: number, px: number): void {
    const P = this.set.px * (sheet === 'vehicles' ? this.set.vehicle : SHEETS[sheet]);
    g.drawImage(s, col * P, row * P, P, P, dx, dy, px, px);
  }
}

export class FarmLayer {
  /** farms in the plots we watch, by plot */
  private readonly farms = new Map<string, Seen>();
  /** ...and their cows */
  private readonly herds = new Map<string, CowHerd>();
  private readonly map = new Sheets(MAP_SET, () => this.onChange(null));
  /** the farmer's own, more pixels a tile (detail.ts); null: not played here */
  private detail: Sheets | null = null;
  /** a sheet came, or a farm looks different: draw the farm on this plot (null: every farm) again */
  onChange: (key: string | null) => void = () => {};

  setDetail(set: FarmArtSet | null): void {
    this.detail = set && new Sheets(set, () => this.onChange(null));
  }
  /** The sheets for pictures `px` a tile. */
  private at32(px: number): Sheets {
    return this.detail && px >= this.detail.set.px ? this.detail : this.map;
  }

  /** News of some farms; true for those whose land must be drawn again goes through onChange. */
  heard(list: readonly FarmShow[]): void {
    for (const show of list) {
      const key = chunkKey(show.cx, show.cy),
        was = this.farms.get(key);
      this.farms.set(key, { show, at: performance.now() });
      if (was?.show.snow !== show.snow) this.onChange(key);
    }
  }
  gone(cx: number, cy: number): void {
    this.farms.delete(chunkKey(cx, cy));
    this.herds.delete(chunkKey(cx, cy));
  }
  clear(): void {
    this.farms.clear();
    this.herds.clear();
  }
  at(cx: number, cy: number): FarmShow | undefined {
    return this.farms.get(chunkKey(cx, cy))?.show;
  }
  snowAt(cx: number, cy: number): boolean {
    return this.farms.size > 0 && !!this.at(cx, cy)?.snow;
  }
  all(): Iterable<Seen> {
    return this.farms.values();
  }
  get any(): boolean {
    return this.farms.size > 0;
  }

  /** Building `kind`'s picture under snow, once here; undefined: `kind` is no farm's. */
  snowy(kind: string, detail = false): HTMLImageElement | null | undefined {
    return BUILDINGS.includes(kind) ? (detail && this.detail?.image(SNOWY[kind])) || this.map.image(SNOWY[kind]) : undefined;
  }
  /** The farmer's own picture of building `kind` with no snow. */
  bare(kind: string): HTMLImageElement | null {
    return BUILDINGS.includes(kind) ? (this.detail?.image(SNOWY[kind].replace('-snow', '')) ?? null) : null;
  }

  /** Draw what farming adds to tile (x, y), `v`, over its land: `px` device pixels a side, its corner at (dx, dy). */
  drawOn(g: CanvasRenderingContext2D, get: Get, v: number, x: number, y: number, biome: number, snow: boolean, dx: number, dy: number, px: number): void {
    const id = v & LOMASK,
      art = this.at32(px);
    if (isTrackId(id)) {
      const s = art.sheet('track', farmBiome(biome, snow), 'track');
      if (s) art.cell(g, s, 'track', id - TRACKBASE, (snow ? 1 : 0) + (art.set.oddTrack && (x + y) & 1 ? 2 : 0), dx, dy, px);
    } else if (isFieldTile(v)) this.field(art, g, get, id, x, y, farmBiome(biome, snow), snow, dx, dy, px);
    else if (isRoad(v)) {
      for (let k = 0; k < 4; k++) {
        if (!isTrack(get(x + SIDES[k][0], y + SIDES[k][1]) ?? 0)) continue;
        const s = art.sheet('track', farmBiome(biome, snow), 'track');
        if (s) art.cell(g, s, 'track', 16 + k, snow ? 1 : 0, dx, dy, px);
      }
    }
  }
  private field(
    art: Sheets,
    g: CanvasRenderingContext2D,
    get: Get,
    id: number,
    x: number,
    y: number,
    biome: number,
    snow: boolean,
    dx: number,
    dy: number,
    px: number,
  ): void {
    if (pastureOf(id) >= 0) return this.pasture(art, g, get, id, x, y, biome, snow, dx, dy, px);
    const { look, ruts, field } = describeField(id),
      crop = look - FIELD_SOILS,
      P = art.set.px;
    const same = ([sx, sy]: readonly [number, number]): boolean => {
      const n = (get(x + sx, y + sy) ?? 0) & LOMASK;
      return isFieldTile(n) && describeField(n).field === field;
    };
    const ox = (x & 3) * P,
      oy = (y & 3) * P,
      C = 4 * P;
    if (crop < 0) {
      // (under snow the wet soil is as the dry)
      const s = art.sheet('soil', Biome.Temperate);
      if (s) g.drawImage(s, (snow ? (look < 2 ? 4 : 3 + look) : look) * C + ox, oy, P, P, dx, dy, px, px);
    } else {
      const s = art.sheet('fields', biome),
        k = Math.floor(crop / CROP_STATES);
      if (s) g.drawImage(s, (k % CROP_STAGES) * C + ox, (Math.floor(k / CROP_STAGES) * CROP_STATES + (crop % CROP_STATES)) * C + oy, P, P, dx, dy, px, px);
    }
    if (ruts) {
      let on = 0;
      for (let k = 0; k < 4; k++) {
        const n = get(x + SIDES[k][0], y + SIDES[k][1]) ?? 0;
        if (isTrack(n) || isRoad(n) || (isFieldTile(n) && describeField(n & LOMASK).ruts)) on |= 1 << k;
      }
      const s = art.sheet('ruts', Biome.Temperate);
      if (s) art.cell(g, s, 'ruts', on, ruts - 1, dx, dy, px);
    }
    let open = 0;
    for (let k = 0; k < 4; k++) if (!same(SIDES[k])) open |= 1 << k;
    const s = art.sheet('edge', biome);
    if (!s) return;
    if (open) art.cell(g, s, 'edge', open, 0, dx, dy, px);
    for (let k = 0; k < 4; k++) {
      const [cx, cy] = CORNERS[k];
      if (!(open & (cy < 0 ? 1 : 4)) && !(open & (cx > 0 ? 2 : 8)) && !same(CORNERS[k])) art.cell(g, s, 'edge', 16 + k, 0, dx, dy, px);
    }
  }
  private pasture(
    art: Sheets,
    g: CanvasRenderingContext2D,
    get: Get,
    id: number,
    x: number,
    y: number,
    biome: number,
    snow: boolean,
    dx: number,
    dy: number,
    px: number,
  ): void {
    const { field } = describeField(id),
      P = art.set.px;
    const same = ([sx, sy]: readonly [number, number]): boolean => {
      const n = (get(x + sx, y + sy) ?? 0) & LOMASK;
      return pastureOf(n) >= 0 && describeField(n).field === field;
    };
    // (under snow only the fence shows)
    const s = snow ? null : art.sheet('pasture', biome, 'pasture');
    if (s) g.drawImage(s, pastureOf(id) * 2 * P + (x & 1) * P, (y & 1) * P, P, P, dx, dy, px, px);
    const f = art.sheet('fence', biome, 'fence');
    if (!f) return;
    let open = 0,
      gates = 0;
    for (let k = 0; k < 4; k++) {
      if (same(SIDES[k])) continue;
      if (gateAt(get, x, y, k)) gates |= 1 << k;
      else open |= 1 << k;
    }
    if (open) art.cell(g, f, 'fence', open, 0, dx, dy, px);
    for (let k = 0; k < 4; k++) {
      if (gates & (1 << k)) art.cell(g, f, 'fence', 16 + k, 0, dx, dy, px);
      const [cx, cy] = CORNERS[k];
      if (!((open | gates) & ((cy < 0 ? 1 : 4) | (cx > 0 ? 2 : 8))) && !same(CORNERS[k])) art.cell(g, f, 'fence', 20 + k, 0, dx, dy, px);
    }
  }
  /** The cows in view (as drawTractors); ms until they look different. */
  drawCows(g: CanvasRenderingContext2D, get: Get, to: (x: number, y: number) => { x: number; y: number } | null, tile: number, still: boolean): number {
    let next = Infinity;
    const now = performance.now(),
      art = this.at32(tile),
      size = 0.75 * tile;
    for (const [key, { show }] of this.farms) {
      if (!show.cows && !this.herds.has(key)) continue;
      // (plots out of view: their cows stand till they are looked at again)
      const x = Math.max(show.cx * CHUNK, Math.min((show.cx + 1) * CHUNK, this.eye.x)),
        y = Math.max(show.cy * CHUNK, Math.min((show.cy + 1) * CHUNK, this.eye.y));
      if (!to(x, y)) continue;
      const img = art.sheet('cows', Biome.Temperate);
      if (!img) continue;
      let herd = this.herds.get(key);
      if (!herd) this.herds.set(key, (herd = new CowHerd(show)));
      herd.update(show, get, now);
      if (!still) next = Math.min(next, herd.live(now));
      for (const c of herd.cows) {
        const p = herd.at(c, now),
          s = to(p.x, p.y);
        if (s) art.cell(g, img, 'cows', p.col, p.row, Math.round(s.x - size / 2), Math.round(s.y - size / 2), size);
      }
    }
    return next;
  }
  /** the middle of the screen, on the map */
  readonly eye = { x: 0, y: 0 };

  /** The tractors in view, `to` the screen; `tile`: device pixels a tile. True: some move. */
  drawTractors(g: CanvasRenderingContext2D, to: (x: number, y: number) => { x: number; y: number } | null, tile: number, still: boolean): boolean {
    const art = this.at32(tile),
      size = art.set.vehicle * tile;
    let moving = false;
    for (const { show, at } of this.farms.values()) {
      const s = (performance.now() - at) / TICK_MS;
      for (const t of show.tractors) {
        const p = alongTrail(t.trail, still ? Infinity : s * 16);
        const c = p && to(p.x + 0.5, p.y + 0.5);
        if (!p || !c) continue;
        const img = art.sheet('vehicles', Biome.Temperate);
        if (!img) continue;
        art.cell(
          g,
          img,
          'vehicles',
          p.dir,
          t.job === 'sow' ? 1 : t.job === 'cut' || t.job === 'haul' ? 2 : 0,
          Math.round(c.x - size / 2),
          Math.round(c.y - size / 2),
          size,
        );
        if (!still && s < 1 && t.trail.length > 1) moving = true;
      }
    }
    return moving;
  }

  /** A cow, side on, `css` px square. */
  cowIcon(css: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 12;
    c.className = 'farm-crop';
    c.style.width = c.style.height = `${css}px`;
    const paint = (): void => {
      const img = this.map.image('cows', paint);
      if (img) c.getContext('2d')!.drawImage(img, 2 * 12, 3 * 12, 12, 12, 0, 0, 12, 12);
    };
    paint();
    return c;
  }
  /** Crop `id`'s icon: a tile of it ripe, `css` px square. */
  icon(id: CropId | 'rest', css: number): HTMLCanvasElement {
    const c = document.createElement('canvas'),
      P = MAP_SET.px;
    c.width = c.height = P;
    c.className = 'farm-crop';
    c.style.width = c.style.height = `${css}px`;
    const paint = (): void => {
      const img = this.map.image(id === 'rest' ? 'soil' : 'fields', paint);
      if (!img) return;
      const g = c.getContext('2d')!,
        k = CROPS.findIndex((q) => q.id === id);
      g.drawImage(img, id === 'rest' ? 0 : (CROP_STAGES - 1) * 4 * P, id === 'rest' ? 0 : k * CROP_STATES * 4 * P, P, P, 0, 0, P, P);
      inGreen(c);
    };
    paint();
    return c;
  }
}

/** A farm picture shown in a button or a panel, its raw greens made grass. */
export function inGreen(c: HTMLCanvasElement): void {
  const g = c.getContext('2d')!,
    d = g.getImageData(0, 0, c.width, c.height);
  recolourPixels(d.data, Biome.Oceanic * 2, PARKBASE);
  g.putImageData(d, 0, 0);
}
function recoloured(img: HTMLImageElement, swap: ReadonlyMap<number, number>): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height),
    px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const to = swap.get((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    if (to !== undefined) [px[i], px[i + 1], px[i + 2]] = hex(to);
  }
  g.putImageData(d, 0, 0);
  return c;
}

/** The plots round and with (cx, cy). */
export const nearPlots = (cx: number, cy: number): [number, number][] => [[cx, cy], ...SIDES.map(([dx, dy]): [number, number] => [cx + dx, cy + dy])];
