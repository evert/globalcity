// The farm as pixel art, 16 pixels a tile: the game's own ground, trees and water, with the fields, buildings and
// tractors drawn over them.
import { lookIn } from '../../../shared/src/looks.ts';
import { lookPixels } from '../../../shared/src/biomeart.ts';
import { LOMASK, RIVER, RIVER_EDGE_TABLE, TREE_EDGE_TABLE, WOODS } from '../../../shared/src/tiles.ts';
import { CROPS, type Farm, H, N, SIZE, W, type BuildingKind } from './sim.ts';

export const TILE = 16;
export const ART_W = W * TILE,
  ART_H = H * TILE;
type RGB = [number, number, number];
const rgb = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rand = (x: number, y: number, s = 0): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const DRY = rgb(0xa9805c),
  WET = rgb(0x6a4632),
  STRAW = rgb(0xb89f68),
  DEAD = rgb(0x86765c),
  STUBBLE = rgb(0xcdb277);
/** each crop's leaf, its shade, what it flowers in, ripe, ripe in shade, and the marks its pest leaves */
const LOOK: Record<string, { leaf: RGB; dark: RGB; bloom: RGB; ripe: RGB; ripeDark: RGB; pest: RGB }> = {
  wheat: { leaf: rgb(0x6fa83c), dark: rgb(0x4d8330), bloom: rgb(0x9dbb50), ripe: rgb(0xe2b94e), ripeDark: rgb(0xbd8f33), pest: rgb(0xa8481c) },
  canola: { leaf: rgb(0x5f9f4a), dark: rgb(0x3f7a38), bloom: rgb(0xf4dc3a), ripe: rgb(0xb5a45c), ripeDark: rgb(0x8d8044), pest: rgb(0x6d5a78) },
  corn: { leaf: rgb(0x3f9440), dark: rgb(0x226a2e), bloom: rgb(0xdcc65a), ripe: rgb(0xcfa75c), ripeDark: rgb(0x97733a), pest: rgb(0x5a3a22) },
  soy: { leaf: rgb(0x56a052), dark: rgb(0x35763a), bloom: rgb(0x8fc07a), ripe: rgb(0xa27a48), ripeDark: rgb(0x765430), pest: rgb(0xe0d060) },
  potato: { leaf: rgb(0x3d7d3c), dark: rgb(0x285a30), bloom: rgb(0xe6dff0), ripe: rgb(0x8c8a4c), ripeDark: rgb(0x64602f), pest: rgb(0x2e2a26) },
  clover: { leaf: rgb(0x4e9e58), dark: rgb(0x357a44), bloom: rgb(0xd98ab4), ripe: rgb(0x6da85a), ripeDark: rgb(0x47824a), pest: rgb(0x47824a) },
};

/** A pixel of a crop, or null where the soil shows. `x`, `y` count across the whole land, so rows run on. */
function plant(id: string, g: number, x: number, y: number): RGB | null {
  const l = LOOK[id],
    r = rand(x, y, 5),
    ripe = g > 0.78 ? Math.min(1, (g - 0.78) / 0.2) : 0;
  const leaf = mix(l.leaf, l.ripe, ripe),
    dark = mix(l.dark, l.ripeDark, ripe);
  const out = g > 0.42 && g < 0.76;
  if (id === 'corn') {
    const row = y & 3;
    if (g < 0.12) return row === 1 && (x & 3) === 1 ? leaf : null;
    if (g < 0.35) return row === 1 || (row === 2 && (x & 1) === 1) ? (r < 0.4 ? dark : leaf) : null;
    if (row === 0) return g > 0.5 && (x & 3) === ((y >> 2) & 1) * 2 ? mix(l.bloom, l.ripeDark, ripe) : leaf;
    return row === 3 ? mix(dark, [20, 30, 20], 0.35) : (x + row) & 1 ? leaf : dark;
  }
  if (id === 'potato') {
    const row = y & 7,
      half = g < 0.12 ? 0 : g < 0.3 ? 1 : ripe > 0.5 ? 2 : 3;
    const far = Math.abs(row - 3);
    if (far > half || (far === half && (((x + (y >> 3) * 2) >> 1) & 1) === 1)) return null;
    if (out && r < 0.13) return l.bloom;
    return row > 3 || r < 0.25 ? dark : leaf;
  }
  if (id === 'soy') {
    const row = y & 3,
      bush = ((x + (y >> 2) * 2) & 3) !== 3;
    if (g < 0.12) return row === 1 && (x & 1) === 0 ? leaf : null;
    if (g < 0.35) return row === 1 || row === 2 ? (bush ? (row === 2 ? dark : leaf) : null) : null;
    return row === 3 ? (bush ? dark : null) : row === 0 && !bush ? dark : r < 0.2 ? dark : out && r > 0.95 ? l.bloom : leaf;
  }
  if (id === 'wheat') {
    const row = y & 1;
    if (g < 0.1) return row === 0 && (y & 3) === 0 && (x & 1) === 0 ? leaf : null;
    if (g < 0.28) return row === 0 && r < 0.85 ? leaf : null;
    return r < 0.16 ? dark : row === 1 && (x & 1) === ((y >> 1) & 1) ? dark : r > 0.93 ? mix(leaf, [255, 245, 200], 0.35) : leaf;
  }
  // canola and clover close over the soil
  if (g < 0.1) return (y & 3) === 1 && (x & 1) === 0 ? leaf : null;
  if (g < 0.28) return r < 0.62 ? (r < 0.2 ? dark : leaf) : null;
  if (id === 'canola') return out ? (r < 0.78 ? l.bloom : r < 0.9 ? mix(l.bloom, l.dark, 0.3) : leaf) : r < 0.35 ? dark : leaf;
  return g > 0.45 && r > 0.9 ? l.bloom : r < 0.3 ? dark : leaf;
}

/** A crop as a small picture, for buttons. */
export function cropIcon(id: string): string {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const g = c.getContext('2d')!,
    img = g.createImageData(TILE, TILE);
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const at = id === 'rest' ? null : plant(id, id === 'canola' ? 0.6 : id === 'potato' || id === 'clover' || id === 'soy' || id === 'corn' ? 0.6 : 1, x, y);
      const p = at ?? mix(DRY, WET, (y & 3) === 3 ? 0.9 : 0.45);
      img.data.set([p[0], p[1], p[2], 255], (y * TILE + x) * 4);
    }
  g.putImageData(img, 0, 0);
  return c.toDataURL();
}

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
};

export class Painter {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly land: HTMLCanvasElement;
  private readonly lg: CanvasRenderingContext2D;
  private readonly crops: HTMLCanvasElement;
  private readonly cg: CanvasRenderingContext2D;
  private readonly sheet: CanvasRenderingContext2D;
  private readonly tiles = new Map<number, HTMLCanvasElement>();
  private treesKey = '';
  private landPx: Uint8ClampedArray = new Uint8ClampedArray();
  constructor(
    private farm: Farm,
    img: HTMLImageElement,
  ) {
    [this.canvas, this.g] = canvas(ART_W, ART_H);
    [this.land, this.lg] = canvas(ART_W, ART_H);
    [this.crops, this.cg] = canvas(ART_W, ART_H);
    const [, s] = canvas(img.width, img.height);
    s.drawImage(img, 0, 0);
    this.sheet = s;
  }
  use(farm: Farm): void {
    this.farm = farm;
    this.treesKey = '';
  }

  private tile(kind: number, look: number): HTMLCanvasElement {
    const key = look * 4096 + kind;
    let c = this.tiles.get(key);
    if (!c) {
      const [made, g] = canvas(TILE, TILE);
      const src = this.sheet.getImageData((kind % 16) * TILE, Math.floor(kind / 16) * TILE, TILE, TILE);
      const out = g.createImageData(TILE, TILE);
      out.data.set(lookPixels(src.data, TILE, look, kind));
      g.putImageData(out, 0, 0);
      this.tiles.set(key, (c = made));
    }
    return c;
  }
  private paintLand(): void {
    const { ground, s } = this.farm;
    const wet = (x: number, y: number): boolean => (ground.base[(y + 1) * (W + 2) + x + 1] & 0x80) !== 0;
    const wood = (x: number, y: number): boolean =>
      x < 0 || y < 0 || x >= W || y >= H ? (ground.base[(y + 1) * (W + 2) + x + 1] & 0x20) !== 0 && !wet(x, y) : s.trees[y * W + x] === 1;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let kind = rand(x, y, 9) < 0.02 ? 1 : 0;
        if (wet(x, y)) {
          const v = RIVER_EDGE_TABLE[+wet(x, y - 1) | (+wet(x + 1, y) << 1) | (+wet(x, y + 1) << 2) | (+wet(x - 1, y) << 3)] & LOMASK;
          kind = v !== RIVER && (x ^ y) & 1 ? v + 1 : v;
        } else if (wood(x, y)) {
          const v = TREE_EDGE_TABLE[+wood(x, y - 1) | (+wood(x + 1, y) << 1) | (+wood(x, y + 1) << 2) | (+wood(x - 1, y) << 3)] & LOMASK;
          // a tree by itself is bare ground in the game: here it is a small wood, as it has to be cleared
          kind = v === 0 ? 33 : v !== WOODS && (x + y) & 1 ? v - 8 : v;
        }
        this.lg.drawImage(this.tile(kind, lookIn(ground.base, W + 2, ground.at(y * W + x), kind)), x * TILE, y * TILE);
      }
  }

  /** Everything that changes by the day. */
  paintFields(): void {
    const { s, ground } = this.farm;
    const key = s.trees.join('');
    if (key !== this.treesKey) {
      this.treesKey = key;
      this.paintLand();
      this.landPx = this.lg.getImageData(0, 0, ART_W, ART_H).data;
    }
    const img = this.cg.createImageData(ART_W, ART_H),
      px = img.data;
    const cover = Math.min(0.93, s.snow / 22);
    const cut = new Set(s.fields.filter((f) => f.cutTiles).map((f) => f.id));
    const set = (o: number, c: RGB): void => {
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
      px[o + 3] = 255;
    };
    const SNOW = rgb(0xf0f4fa),
      SHADE = rgb(0xcfdbe9),
      EDGE = rgb(0x4c3a26);
    for (let i = 0; i < N; i++) {
      const tx = i % W,
        ty = Math.floor(i / W),
        f = s.field[i];
      if (!f && !cover) continue;
      const wood = s.trees[i] === 1;
      const top = f && (ty === 0 || s.field[i - W] !== f),
        left = f && (tx === 0 || s.field[i - 1] !== f),
        right = f && (tx === W - 1 || s.field[i + 1] !== f),
        bottom = f && (ty === H - 1 || s.field[i + W] !== f);
      const c = s.crop[i],
        crop = c ? CROPS[c - 1] : null;
      const wetness = s.water[i] / ground.holds[i],
        soil = mix(DRY, WET, Math.min(1, wetness * 1.05)),
        furrow = mix(soil, [40, 24, 16], 0.28);
      const bad = c ? (1 - s.health[i]) * 0.85 : 0,
        pest = c ? Math.max(0, s.pests[c - 1][i] - 0.12) * 0.5 : 0,
        hungry = c && crop!.takes ? Math.max(0, 0.85 - s.fed[i] / Math.max(0.1, s.grown[i])) : 0;
      const wilt = c && s.grown[i] < 1 ? Math.max(0, 1 - wetness / 0.3) * 0.5 : 0;
      for (let y = 0; y < TILE; y++)
        for (let x = 0; x < TILE; x++) {
          const ax = tx * TILE + x,
            ay = ty * TILE + y,
            o = (ay * ART_W + ax) * 4;
          if (f) {
            if ((top && y === 0) || (left && x === 0) || (right && x === 15) || (bottom && y === 15)) set(o, EDGE);
            else {
              const base = (ay & 3) === 3 ? furrow : rand(ax, ay, 2) < 0.12 ? furrow : soil;
              let p: RGB | null = null;
              if (crop) {
                p = plant(crop.id, s.grown[i], ax, ay);
                if (p) {
                  if (s.dead[i]) p = mix(p, DEAD, 0.8);
                  else {
                    if (hungry) p = mix(p, [205, 200, 90], hungry * 0.5);
                    if (wilt) p = mix(p, STRAW, wilt);
                    const spot = rand(ax >> 1, ay >> 1, 11);
                    if (spot < bad) p = spot < bad * 0.35 ? base : mix(p, STRAW, 0.75);
                    if (rand(ax, ay >> 1, 17) < pest) p = LOOK[crop.id].pest;
                  }
                }
              } else if (cut.has(f) && (ay & 3) === 1 && rand(ax, ay, 3) < 0.6) p = mix(STUBBLE, soil, 0.25);
              set(o, p ?? base);
            }
          }
          if (ground.wet[i] && this.landPx[o + 2] > this.landPx[o]) continue;
          if (cover && rand(ax >> 1, ay, 23) < cover * (wood ? 0.5 : crop && s.grown[i] > 0.3 ? 0.6 : 1)) set(o, rand(ax, ay, 29) < 0.12 ? SHADE : SNOW);
        }
    }
    this.cg.putImageData(img, 0, 0);
  }

  /** The whole picture; `part` is how far into the current step it is. */
  paint(part: number): void {
    const { s } = this.farm,
      g = this.g;
    g.drawImage(this.land, 0, 0);
    g.drawImage(this.crops, 0, 0);
    for (const b of [...s.buildings].sort((a, c) => a.y + SIZE[a.kind][1] - c.y - SIZE[c.kind][1]))
      drawBuilding(g, b.kind, b.x * TILE, b.y * TILE, s.t + part, Math.min(0.93, s.snow / 22));
    for (const t of s.tractors) {
      const k = t.tile >= 0 ? Math.min(1, Math.max(0, (t.of - t.left + part) / t.of)) : 1;
      const x = t.x + (t.fx - t.x) * k,
        y = t.y + (t.fy - t.y) * k;
      const sideways = Math.abs(t.fx - t.x) >= Math.abs(t.fy - t.y);
      const way = t.tile < 0 ? 'right' : sideways ? (t.fx < t.x ? 'left' : 'right') : t.fy < t.y ? 'up' : 'down';
      drawTractor(g, Math.round(x * TILE), Math.round(y * TILE), way, t.tile >= 0 ? t.job : '', Math.floor((s.t + part) * 3));
    }
  }
}

// ---- buildings: seen from the front and a little from above, leaning up and to the right, as the city's ----
type G = CanvasRenderingContext2D;
const r = (g: G, c: string, x: number, y: number, w: number, h: number): void => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};
/** A box: its front at the bottom left, its side going back `d` pixels up and right. */
function box(g: G, x: number, y: number, w: number, h: number, d: number, front: string, side: string, top: string): void {
  for (let k = d; k > 0; k--) r(g, side, x + w - 1 + k, y - k, 1, h);
  for (let k = d; k > 0; k--) r(g, top, x + k, y - k, w, 1);
  r(g, front, x, y, w, h);
}
/** A roof over a box: its slope leans back over the depth, the wall below shows at the side. */
function roof(g: G, x: number, y: number, w: number, d: number, light: string, dark: string, line: string): void {
  const rise = d + 3;
  for (let k = 0; k < rise; k++) {
    const back = Math.round((k * d) / rise);
    r(g, k % 3 === 2 ? line : light, x - 1 + back, y - k, w + 2, 1);
  }
  r(g, dark, x - 1 + d, y - rise, w + 2, 1);
  r(g, dark, x - 1, y, w + 2, 1);
}
export function drawBuilding(g: G, kind: BuildingKind, x: number, y: number, t = 0, snow = 0): void {
  if (kind === 'silo') {
    r(g, 'rgba(0,0,0,.25)', x + 3, y + 27, 13, 3);
    const cols = ['#7f7f7f', '#bfbfbf', '#e6e6e6', '#d2d2d2', '#bfbfbf', '#bfbfbf', '#a4a4a4', '#8f8f8f', '#7f7f7f', '#5f5f5f'];
    cols.forEach((c, k) => r(g, c, x + 3 + k, y + 6, 1, 22 + (k > 1 && k < 8 ? 1 : 0)));
    for (let k = 10; k < 28; k += 5) r(g, 'rgba(0,0,0,.18)', x + 3, y + k, 10, 1);
    r(g, '#8a2f26', x + 3, y + 5, 10, 2);
    r(g, '#b8443a', x + 4, y + 3, 8, 2);
    r(g, '#d0605a', x + 6, y + 2, 4, 1);
    return;
  }
  if (kind === 'pump') {
    r(g, 'rgba(0,0,0,.25)', x + 3, y + 13, 12, 2);
    box(g, x + 2, y + 7, 9, 7, 3, '#4f7fa8', '#355a7a', '#7fb0d8');
    r(g, '#22384c', x + 4, y + 10, 3, 4);
    r(g, '#bfbfbf', x + 12, y + 9, 3, 2);
    r(g, Math.floor(t / 4) % 2 ? '#d8f0ff' : '#7fb0d8', x + 14, y + 11, 1, 3);
    return;
  }
  // the yard, the barn at the back on the left, the house at the front on the right
  r(g, '#b3936a', x, y + 10, 64, 38);
  for (let k = 0; k < 60; k++)
    r(g, rand(k, 1, 4) < 0.5 ? '#9c7d56' : '#c4a67c', x + Math.floor(rand(k, 2, 4) * 63), y + 10 + Math.floor(rand(k, 3, 4) * 37), 2, 1);
  if (snow)
    for (let sy = 0; sy < 38; sy++)
      for (let sx = 0; sx < 64; sx += 2) if (rand((x + sx) >> 1, y + 10 + sy, 23) < snow) r(g, '#f0f4fa', x + sx, y + 10 + sy, 2, 1);
  const white = snow > 0.3;
  r(g, 'rgba(0,0,0,.22)', x + 4, y + 32, 35, 3);
  box(g, x + 3, y + 15, 27, 18, 8, '#a83c32', '#7a2822', '#7a2822');
  for (let k = 5; k < 30; k += 4) r(g, '#93332a', x + k, y + 16, 1, 17);
  roof(g, x + 3, y + 15, 27, 8, white ? '#f0f4fa' : '#8d929a', '#5f646c', white ? '#cfdbe9' : '#70757d');
  r(g, '#e8dccb', x + 11, y + 21, 11, 12);
  r(g, '#8a2f26', x + 12, y + 22, 9, 11);
  for (let k = 0; k < 9; k++) {
    r(g, '#e8dccb', x + 12 + k, y + 22 + k, 1, 1);
    r(g, '#e8dccb', x + 20 - k, y + 22 + k, 1, 1);
  }
  r(g, 'rgba(0,0,0,.22)', x + 43, y + 43, 20, 3);
  box(g, x + 42, y + 33, 14, 11, 5, '#efe6d2', '#c3b698', '#c3b698');
  roof(g, x + 42, y + 33, 14, 5, white ? '#f0f4fa' : '#5b6f8c', '#3e4d63', white ? '#cfdbe9' : '#4b5d77');
  r(g, '#6b4a34', x + 47, y + 38, 3, 6);
  r(g, '#7fb6d8', x + 43, y + 36, 3, 3);
  r(g, '#7fb6d8', x + 52, y + 36, 3, 3);
  r(g, '#8a4a3a', x + 54, y + 22, 3, 6);
  // a tree by the house, bales by the barn
  r(g, '#5a4028', x + 39, y + 42, 2, 4);
  r(g, '#1f5c27', x + 36, y + 35, 7, 7);
  r(g, '#3f9a42', x + 37, y + 34, 4, 5);
  for (const [bx, by] of [
    [5, 38],
    [12, 40],
    [8, 34],
  ]) {
    r(g, '#d9b95c', x + bx, y + by, 6, 4);
    r(g, '#a88a3a', x + bx, y + by + 3, 6, 1);
  }
}
function drawTractor(g: G, x: number, y: number, way: string, job: string, tick: number): void {
  const bob = job && tick % 2 ? 1 : 0;
  const flip = way === 'left';
  g.save();
  if (flip) {
    g.translate(x * 2 + 16, 0);
    g.scale(-1, 1);
  }
  if (way === 'left' || way === 'right') {
    r(g, 'rgba(0,0,0,.3)', x + 2, y + 13, 13, 2);
    if (job) {
      // what it pulls: a seed drill or a cutter
      r(g, job === 'sow' ? '#d9a62c' : '#c9ccd2', x - 5, y + 7, 5, 5);
      r(g, job === 'sow' ? '#a87a18' : '#8b8f98', x - 5, y + 11, 5, 2);
      r(g, '#3c3c3c', x, y + 10, 3, 1);
    }
    r(g, '#c8372d', x + 6, y + 6 + bob, 9, 4);
    r(g, '#e4625a', x + 7, y + 6 + bob, 8, 1);
    r(g, '#8f231c', x + 6, y + 9 + bob, 9, 1);
    r(g, '#c8372d', x + 3, y + 2 + bob, 6, 2);
    r(g, '#a9d4ea', x + 4, y + 4 + bob, 4, 3);
    r(g, '#3c3c3c', x + 12, y + 3 + bob, 1, 3);
    r(g, '#26262a', x + 2, y + 7, 7, 7);
    r(g, '#d9a62c', x + 4, y + 9, 3, 3);
    r(g, '#26262a', x + 11, y + 10, 4, 4);
    r(g, '#d9a62c', x + 12, y + 11, 2, 2);
  } else {
    r(g, 'rgba(0,0,0,.3)', x + 3, y + 13, 11, 2);
    if (job) r(g, job === 'sow' ? '#d9a62c' : '#c9ccd2', x + 1, way === 'up' ? y + 14 : y - 1, 14, 3);
    r(g, '#26262a', x + 2, y + (way === 'up' ? 6 : 4), 3, 8);
    r(g, '#26262a', x + 11, y + (way === 'up' ? 6 : 4), 3, 8);
    r(g, '#c8372d', x + 5, y + 2 + bob, 6, 11);
    r(g, '#8f231c', x + 5, y + 12 + bob, 6, 1);
    r(g, '#a9d4ea', x + 5, y + (way === 'up' ? 7 : 4) + bob, 6, 3);
    r(g, '#e4625a', x + 6, y + (way === 'up' ? 2 : 8) + bob, 4, 3);
  }
  g.restore();
}
