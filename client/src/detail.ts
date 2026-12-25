// The land at 32 px a tile, for a farmer (docs/farms.md): twice the pixels of the map's own pictures, made only when a
// farm is played (renderer.ts). Its sheets are laid out as art/prototype/farm/README.md has it. A tile's picture is put
// together once for its look (looks.ts) and place, and kept.
import {
  Biome,
  LOMASK,
  LASTPARK,
  PARKBASE,
  WOODS_LOW,
  WOODS_HIGH,
  WOODS2,
  WOODS5,
  CITYHALLBASE,
  LASTCITYHALL,
  LASTRIVEDGE,
  lookPixels,
  onWaterId,
} from '@globalcity/shared';
import { loadImage, versioned } from './assets.ts';

export const DETAIL_PX = 32;
export const DETAIL_DIR = '/assets/farm32/';
/** kinds a row in tiles.png */
const COLS = 16;
/** the cities' buildings that have a picture here (DETAIL_DIR/buildings) */
export const DETAIL_BUILDINGS = [
  ...['christmastree', 'depot', 'fusion', 'grandcentral', 'groundstation', 'helibase', 'missioncontrol', 'moonrockmuseum', 'observatory'],
  ...['park_bandstand', 'park_community', 'park_formal', 'park_japanese', 'park_playground', 'park_pond'],
  ...['roveryard', 'solar', 'spaceport', 'tidal', 'university', 'windturbine'],
] as const;

/** colours.json: [part][biome] = {from: to} */
export type DetailPart = 'ground' | 'shore' | 'woods' | 'parks' | 'other' | 'fields' | 'track' | 'fence' | 'pasture' | 'buildings';
type Swap = ReadonlyMap<number, number>;
type Colours = Record<DetailPart, Record<string, Record<string, string>>> & { ice: Record<string, string> };

/** Is stored tile `v` woods here (woods.png)? */
export const isWoods = (v: number): boolean => {
  const id = v & LOMASK;
  return (id >= WOODS_LOW && id < WOODS_HIGH - 1) || (id >= WOODS2 && id <= WOODS5);
};
/** Which colours of kind `kind` go by its biome. */
export function partOf(kind: number): DetailPart {
  if (kind < 2) return 'ground';
  if (kind <= LASTRIVEDGE) return 'shore';
  if (isWoods(kind)) return 'woods';
  if ((kind >= PARKBASE && kind <= LASTPARK) || (kind >= CITYHALLBASE && kind <= LASTCITYHALL)) return 'parks';
  return 'other';
}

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
/** The cells of woods.png for the woods on (x, y): the piece for its neighbours, then the corners between them. */
export function woodsCells(get: Get, x: number, y: number): number[] {
  const at = (dx: number, dy: number): boolean => isWoods(get(x + dx, y + dy) ?? 0);
  let sides = 0;
  SIDES.forEach(([dx, dy], k) => (sides |= at(dx, dy) ? 1 << k : 0));
  const row = ((x & 3) + 4 * (y & 3)) * 20;
  return [row + sides, ...CORNERS.flatMap(([dx, dy], k) => (at(dx, 0) && at(0, dy) && at(dx, dy) ? [row + 16 + k] : []))];
}

/** pictures kept: pages of PAGE x PAGE of them, this many at most (then all are made anew) */
const PAGE = 32,
  PAGES = 8;

export class Detail {
  private tiles: ImageBitmap | HTMLImageElement | null = null;
  private ground: HTMLImageElement | null = null;
  private woods: HTMLImageElement | null = null;
  private colours: Colours | null = null;
  private readonly swaps = new Map<string, Swap>();
  private readonly slots = new Map<string, number>();
  private readonly pages: CanvasRenderingContext2D[] = [];
  private readonly buildings = new Map<string, HTMLImageElement | null>();
  private readonly work: CanvasRenderingContext2D;

  /** `onReady`: it can draw now; or one of its buildings came. */
  constructor(private readonly onReady: () => void) {
    const c = document.createElement('canvas');
    c.width = c.height = DETAIL_PX;
    this.work = c.getContext('2d', { willReadFrequently: true })!;
    const image = (name: string): Promise<HTMLImageElement> => loadImage(versioned(`${DETAIL_DIR}${name}.png`));
    void Promise.all([image('tiles'), image('ground'), image('woods'), fetch(versioned(`${DETAIL_DIR}colours.json`)).then((r) => r.json() as Promise<Colours>)])
      .then(([tiles, ground, woods, colours]) => {
        Object.assign(this, { tiles, ground, woods, colours });
        onReady();
      })
      .catch((e) => console.warn('[detail] the map stays as it is:', (e as Error).message)); // (its own 16 px pictures)
  }
  get ready(): boolean {
    return this.colours !== null;
  }

  /** The colours of `part` in `biome`, from -> to. */
  swap(part: DetailPart, biome: number, frozen = false): Swap {
    const key = `${part}|${biome}|${frozen}`;
    let m = this.swaps.get(key);
    if (!m) {
      const n = (s: string): number => parseInt(s.slice(1), 16);
      const c = this.colours!;
      const list = { ...c[part][Biome[biome]?.toLowerCase()], ...(frozen ? c.ice : {}) };
      m = new Map(Object.entries(list).map(([a, b]) => [n(a), n(b)]));
      this.swaps.set(key, m);
    }
    return m;
  }

  /** Draw art kind `kind` of tile (x, y) in look `look`, a tile wide, at (dx, dy). */
  draw(g: CanvasRenderingContext2D, look: number, kind: number, get: Get, x: number, y: number, dx: number, dy: number): void {
    const T = DETAIL_PX,
      woods = isWoods(kind),
      cells = woods ? woodsCells(get, x, y) : [kind === 0 ? (x & 3) + 4 * (y & 3) : kind];
    const key = `${look}|${woods ? 'w' : kind === 0 ? 'g' : ''}${cells.join()}`;
    let slot = this.slots.get(key);
    if (slot === undefined) slot = this.make(key, look, kind, woods, cells);
    const page = this.pages[Math.floor(slot / PAGE ** 2)],
      i = slot % PAGE ** 2;
    g.drawImage(page.canvas, (i % PAGE) * T, Math.floor(i / PAGE) * T, T, T, dx, dy, T, T);
  }
  private make(key: string, look: number, kind: number, woods: boolean, cells: readonly number[]): number {
    const T = DETAIL_PX,
      w = this.work,
      [img, cols] = woods ? [this.woods!, 20] : kind === 0 ? [this.ground!, 4] : [this.tiles!, COLS];
    w.clearRect(0, 0, T, T);
    for (const c of cells) w.drawImage(img, (c % cols) * T, Math.floor(c / cols) * T, T, T, 0, 0, T, T);
    const d = w.getImageData(0, 0, T, T),
      part = partOf(kind);
    d.data.set(lookPixels(d.data, T, look, kind, (px, variant) => swapColours(px, this.swap(part, variant >> 1, (variant & 1) === 1 && onWaterId(kind)))));
    if (this.slots.size >= PAGES * PAGE ** 2) this.slots.clear();
    const slot = this.slots.size,
      p = Math.floor(slot / PAGE ** 2),
      i = slot % PAGE ** 2;
    if (!this.pages[p]) {
      const c = document.createElement('canvas');
      c.width = c.height = PAGE * T;
      this.pages.push(c.getContext('2d')!);
    }
    this.pages[p].putImageData(d, (i % PAGE) * T, Math.floor(i / PAGE) * T);
    this.slots.set(key, slot);
    return slot;
  }

  /** Building `kind`'s picture here (null: on its way, or it has none). */
  building(kind: string): HTMLImageElement | null {
    if (!(DETAIL_BUILDINGS as readonly string[]).includes(kind)) return null;
    let img = this.buildings.get(kind);
    if (img === undefined) {
      this.buildings.set(kind, (img = null));
      loadImage(versioned(`${DETAIL_DIR}buildings/${kind}.png`))
        .then((got) => {
          this.buildings.set(kind, got);
          this.onReady();
        })
        .catch(() => {});
    }
    return img;
  }
}

/** Put the colours of `m` in place of theirs in RGBA pixels `px` (see-through ones stay). */
export function swapColours(px: Uint8ClampedArray, m: Swap): void {
  if (!m.size) return;
  for (let i = 0; i < px.length; i += 4) {
    const to = m.get((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    if (to === undefined || px[i + 3] !== 255) continue;
    px[i] = to >> 16;
    px[i + 1] = (to >> 8) & 255;
    px[i + 2] = to & 255;
  }
}
