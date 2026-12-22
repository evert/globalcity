// The test yard's pictures (roveryard.ts): a level's piece of Mars as seen from orbit (MOLA heights as terraces, the
// game's six rusts), its rocks, sand, marked tiles, flag and photo target, the rover's tracks, what it found, and the rover (the
// Mars rover's sprite, marsroversprite.ts). Art pixels, 16 to a tile, with the tiles' X and Y numbered along the top
// and left. From the prototype (tools/prototype/mars-rover/paint.ts, branch mars-rover).
import { versioned } from './assets.ts';
import { MARS_ROVER } from './marsroversprite.ts';
import { CROP } from './rovercrop.ts';
import { DX, DY, planBuilt, yardPlanAt, type Dir, type Level, type YardRun, type YardTest } from '@globalcity/shared';
import { crateImage, drawPlan, yardModImage } from './marsbaseart.ts';
export const CELL = 16;
/** the margin for the numbers: left, top */
export const ML = 9,
  MT = 8;
const CW = CROP.w,
  CH = CROP.h,
  FULL_W = CW * CELL,
  FULL_H = CH * CELL;
// Mars' rusts (shared/src/biomeart.ts Rust0..Rust5): ground and specks
const GROUND = [0x5b4336, 0x724b37, 0x8b5739, 0xa3653f, 0xba784b, 0xcf9060],
  SPECK = [0x3f2d24, 0x55352a, 0x693f29, 0x7d4a2e, 0x925935, 0xa86d45];
const SHADOW = 0x2e211b,
  DUNE = 0x4a3429,
  DUNE_CREST = 0x6a4c3b,
  DUNE_TROUGH = 0x35251d;
/** the game's ice (biomeart.ts ICE) and a few Micropolis colours */
const ICE_LIGHT = '#d2e6f4',
  ICE_DARK = '#9cc4e0',
  WHITE = '#ffffff',
  BLACK = '#000000',
  ORANGE = '#ff7f00',
  YELLOW = '#ffcf3f',
  MUTED = '#8b95a8';

const MIX = { base: 2.2, shade: 0.3, elev: 0.35, lit: 0.8, div: 300, rim: 1.2, shadow: 1.3 };
const TERRACE0 = -3480,
  TERRACE = 360,
  SEED = 7;

export const hash = (a: number, b: number, c = 0): number => {
  let h = (a * 374_761_393 + b * 668_265_263 + c * 2_147_483_647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  h = Math.imul(h ^ (h >>> 15), 1_103_515_245);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
function noise(x: number, y: number, s: number, salt: number): number {
  const fx = x / s,
    fy = y / s,
    x0 = Math.floor(fx),
    y0 = Math.floor(fy);
  const u = fx - x0,
    v = fy - y0,
    su = u * u * (3 - 2 * u),
    sv = v * v * (3 - 2 * v);
  const q = (a: number, b: number): number => hash(a, b, salt);
  return (q(x0, y0) * (1 - su) + q(x0 + 1, y0) * su) * (1 - sv) + (q(x0, y0 + 1) * (1 - su) + q(x0 + 1, y0 + 1) * su) * sv;
}
const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
const mix = (a: number, b: number, t: number): number => {
  const ch = (s: number): number => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const cat = (i: number): number => i;
const tileOf = (a: number, b: number): number => Math.max(0, Math.min(CH - 1, b)) * CW + Math.max(0, Math.min(CW - 1, a));

/** Catmull-Rom between the tiles' middles; (x, y) in tiles. */
function smooth(of: (i: number) => number, x: number, y: number): number {
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    u = x - x0,
    v = y - y0;
  const cr = (p0: number, p1: number, p2: number, p3: number, t: number): number =>
    p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const q = (a: number, b: number): number => of(cat(tileOf(a, b)));
  const row = (b: number): number => cr(q(x0 - 1, b), q(x0, b), q(x0 + 1, b), q(x0 + 2, b), u);
  return cr(row(y0 - 1), row(y0), row(y0 + 1), row(y0 + 2), v);
}
function soft(of: (i: number) => number, x: number, y: number): number {
  const x0 = Math.floor(x),
    y0 = Math.floor(y);
  const s = (t: number): number => t * t * (3 - 2 * t),
    u = s(x - x0),
    v = s(y - y0);
  const q = (a: number, b: number): number => of(tileOf(a, b));
  return (q(x0, y0) * (1 - u) + q(x0 + 1, y0) * u) * (1 - v) + (q(x0, y0 + 1) * (1 - u) + q(x0 + 1, y0 + 1) * u) * v;
}

/** The whole crop from orbit, as RGB numbers a pixel (once). */
let relief: Uint32Array | null = null;
function paintRelief(): Uint32Array {
  if (relief) return relief;
  const px = new Uint32Array(FULL_W * FULL_H);
  const elev = (i: number): number => CROP.elev[i],
    shade = (i: number): number => CROP.shade[i];
  const s = SEED;
  const E = new Float32Array(FULL_W * FULL_H);
  for (let y = 0; y < FULL_H; y++) for (let x = 0; x < FULL_W; x++) E[y * FULL_W + x] = smooth(elev, (x + 0.5) / CELL - 0.5, (y + 0.5) / CELL - 0.5);
  const e = (x: number, y: number): number => E[Math.max(0, Math.min(FULL_H - 1, y)) * FULL_W + Math.max(0, Math.min(FULL_W - 1, x))];
  // the mesas as terraces: a level for each step of TERRACE m, the edges a little ragged
  const L = new Int8Array(FULL_W * FULL_H);
  for (let y = 0; y < FULL_H; y++)
    for (let x = 0; x < FULL_W; x++) {
      const k = y * FULL_W + x;
      L[k] = Math.floor((E[k] - TERRACE0 + (noise(x, y, 9, s + 3) - 0.5) * 120 + (noise(x, y, 3, s + 4) - 0.5) * 40) / TERRACE);
    }
  const lv = (x: number, y: number): number => L[Math.max(0, Math.min(FULL_H - 1, y)) * FULL_W + Math.max(0, Math.min(FULL_W - 1, x))];
  for (let y = 0; y < FULL_H; y++)
    for (let x = 0; x < FULL_W; x++) {
      const here = lv(x, y);
      // a lit rim where the ground drops away to the upper left, a shadow below an edge to the upper left
      let edge = 0;
      if (lv(x - 1, y - 1) < here || lv(x - 1, y) < here || lv(x, y - 1) < here) edge = MIX.rim;
      else if (lv(x - 2, y - 2) < here) edge = MIX.rim * 0.4;
      else
        for (let d = 1; d <= 4; d++)
          if (lv(x - d, y - d) > here) {
            edge = -MIX.shadow * (d <= 2 ? 1 : 0.6);
            break;
          }
      const gx = (e(x + 1, y) - e(x - 1, y)) * (CELL / 2),
        gy = (e(x, y + 1) - e(x, y - 1)) * (CELL / 2);
      const gl = -(gx + gy) / MIX.div;
      const lit = Math.max(-2.4, Math.min(1.8, Math.sign(gl) * Math.abs(gl) ** 0.8));
      const v = MIX.base + (soft(shade, (x + 0.5) / CELL - 0.5, (y + 0.5) / CELL - 0.5) - 3) * MIX.shade + here * MIX.elev + lit * MIX.lit + edge;
      const k = Math.max(0, Math.min(5, Math.floor(v + 0.5 + (hash(x, y, s) - 0.5) * 0.7)));
      px[y * FULL_W + x] = hash(x, y, s + 1) < 0.04 ? SPECK[k] : GROUND[k];
    }
  return (relief = px);
}

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};
const dot = (g: CanvasRenderingContext2D, x: number, y: number, c: string, w = 1, h = 1): void => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
};
/** a tile's middle, art px on the canvas */
export const midX = (t: number): number => ML + t * CELL + CELL / 2;
export const midY = (t: number): number => MT + t * CELL + CELL / 2;

let roverImg: HTMLImageElement | null = null;
/** The rover's picture, loaded once; `then` when it is there. */
export function loadArt(then: () => void): void {
  if (roverImg) return then();
  const im = new Image();
  im.onload = () => {
    roverImg = im;
    then();
  };
  im.src = versioned(`/assets/buildings/${MARS_ROVER.image}.png`);
}
/** the crop under a level's map, for drawing */
const cropAt = (l: Level, x: number, y: number): number => (l.y0 + y) * CROP.w + l.x0 + x;

// 3 x 5 digits
const DIGITS = [
  '111101101101111',
  '010110010010111',
  '111001111100111',
  '111001111001111',
  '101101111001001',
  '111100111001111',
  '111100111101111',
  '111001001001001',
  '111101111101111',
  '111101111001111',
];
function number(g: CanvasRenderingContext2D, n: number, cx: number, y: number, c: string): void {
  const s = String(n),
    w = s.length * 4 - 1;
  let x = Math.round(cx - w / 2);
  for (const ch of s) {
    const d = DIGITS[Number(ch)];
    for (let k = 0; k < 15; k++) if (d[k] === '1') dot(g, x + (k % 3), y + Math.floor(k / 3), c);
    x += 4;
  }
}

export interface Anim {
  /** the rover's middle, art px */
  x: number;
  y: number;
  dir: Dir;
  /** the way the picture faces: 1 east, -1 west */
  face: 1 | -1;
  sunk: boolean;
  doing?: 'drill' | 'look' | 'photo' | 'air';
  /** how far through it (0..1) */
  t?: number;
}

/** What a rover does where it stands, round its middle (x, y), in art pixels put down by `put`; here and on Mars' map
 *  (marsmap.ts). Under the rover: Photo's flash and what the camera takes in (a widening wedge ahead, gone at 0.6),
 *  Look's beam to the tile ahead. Over it: Drill's dust (`t` thrice round), Air's specks drawn into the intake at the
 *  mast, the sun's glint running along the solar deck (Wait, by day). `t`: how far through (0..1). */
export type Doing = 'drill' | 'look' | 'photo' | 'air' | 'sun';
export type Dot = (x: number, y: number, c: string, w?: number, h?: number) => void;
export function doingUnder(put: Dot, x: number, y: number, dir: Dir, doing: Doing, t: number): void {
  const dx = [0, 1, 0, -1][dir],
    dy = [-1, 0, 1, 0][dir];
  if (doing === 'photo') {
    if (t < 0.6)
      for (let k = 6; k < 6 + Math.round((t / 0.6) * 26); k += 2)
        for (const s of [-1, 1]) {
          const w = Math.round(((k - 6) / 26) * 9) * s;
          put(x + dx * k - dy * w, y - 1 + dy * k + dx * w, '#fff6c8');
        }
    if (t < 0.2) put(x - 1 + dx * 4, y - 2 + dy * 4, WHITE, 3, 3);
  }
  if (doing === 'look') for (let k = 6; k < 6 + Math.round(t * 14); k += 2) put(x + dx * k, y - 1 + dy * k, '#ff5f5f');
}
/** the air intake by the mast's foot, from the middle (facing east; mirrored west) */
const INTAKE = [3, -6] as const;
/** the solar deck's top row, from the middle: its first and last pixel */
const DECK = [-3, -7, 6] as const;
export function doingOver(put: Dot, x: number, y: number, face: 1 | -1, doing: Doing, t: number): void {
  if (doing === 'drill')
    for (let k = 0; k < 6; k++) {
      const p = (t * 3 + k / 6) % 1;
      put(x + (face > 0 ? 7 : -8) + (hash(k, 1) - 0.5) * 6 * p, y + 4 - p * 7, css(SPECK[4 - (k % 3)]));
    }
  if (doing === 'air') {
    // (four specks, each from its own way, closing on the intake)
    const ix = x + (face > 0 ? INTAKE[0] : -INTAKE[0] - 1),
      iy = y + INTAKE[1];
    for (let k = 0; k < 4; k++) {
      const p = (t + k / 4) % 1,
        a = (k / 4) * Math.PI * 2 + 0.6,
        r = 8 * (1 - p);
      put(ix + Math.cos(a) * r * (face > 0 ? 1 : -1), iy + Math.sin(a) * r * 0.7, css(k % 2 ? SPECK[5] : GROUND[5]));
    }
    put(ix, iy, BLACK);
  }
  if (doing === 'sun' && t < 0.4) {
    // (a glint along the deck, then a while of none)
    const [dy, x0, x1] = DECK,
      gx = Math.round(x0 + ((x1 - x0) * t) / 0.4);
    put(x + (face > 0 ? gx : -gx - 1), y + dy, WHITE);
    put(x + (face > 0 ? gx - 1 : -gx), y + dy + 1, '#cfe3ff');
  }
}

/** A small chevron on the side a rover faces, round its middle (cx, cy) (east and west: clear of its deck's tips); here
 *  and on Mars' map (marsmap.ts). */
export function chevron(put: Dot, cx: number, cy: number, dir: Dir): void {
  const [ox, oy] = [
    [0, -10],
    [11, 0],
    [0, 8],
    [-11, 0],
  ][dir];
  const pts = [
    [
      [0, 0],
      [-1, 1],
      [1, 1],
      [-2, 2],
      [2, 2],
    ],
    [
      [0, 0],
      [-1, -1],
      [-1, 1],
      [-2, -2],
      [-2, 2],
    ],
    [
      [0, 1],
      [-1, 0],
      [1, 0],
      [-2, -1],
      [2, -1],
    ],
    [
      [0, 0],
      [1, -1],
      [1, 1],
      [2, -2],
      [2, 2],
    ],
  ][dir];
  for (const [u, v] of pts) put(cx + ox + u + 1, cy + oy + v + 1, BLACK);
  for (const [u, v] of pts) put(cx + ox + u, cy + oy + v, WHITE);
}

export class Painter {
  readonly w: number;
  readonly h: number;
  private readonly ground: HTMLCanvasElement;
  private readonly base: Uint32Array;
  private readonly img: ImageData;
  private readonly worn: HTMLCanvasElement;
  private readonly wq: CanvasRenderingContext2D;
  private laid = 0;
  private readonly plain: string;

  constructor(
    readonly level: Level,
    readonly test: YardTest,
  ) {
    this.w = ML + test.w * CELL + 5;
    this.h = MT + test.h * CELL + 4;
    const all = paintRelief();
    const gw = test.w * CELL,
      gh = test.h * CELL;
    this.base = new Uint32Array(gw * gh);
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        const c = cropAt(level, Math.floor(x / CELL), Math.floor(y / CELL));
        const fx = (c % CW) * CELL + (x % CELL),
          fy = Math.floor(c / CW) * CELL + (y % CELL);
        this.base[y * gw + x] = all[fy * FULL_W + fx];
      }
    // sand: dark rippled patches
    for (const i of test.sand) {
      const tx = i % test.w,
        ty = Math.floor(i / test.w);
      for (let v = -2; v < CELL + 2; v++)
        for (let u = -2; u < CELL + 2; u++) {
          const x = tx * CELL + u,
            y = ty * CELL + v;
          if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
          const d = Math.hypot((u - 7.5) / 9.5, (v - 7.5) / 8.5) + (noise(x, y, 4, 31) - 0.5) * 0.45;
          if (d > 1) continue;
          const r = ((((x * 0.78 + y * 0.42 + noise(x, y, 9, 32) * 5) / 3.6) % 1) + 1) % 1;
          let c = r < 0.22 ? DUNE_CREST : r < 0.45 ? DUNE_TROUGH : DUNE;
          if (d > 0.85) c = mix(c, this.base[y * gw + x], 0.5);
          this.base[y * gw + x] = c;
        }
    }
    // (the ground's own colour, for sand filled in: the mean of the tiles with no sand)
    const sand = new Set(test.sand);
    let rr = 0,
      gg = 0,
      bb = 0,
      k = 0;
    for (let y = 0; y < gh; y += 3)
      for (let x = 0; x < gw; x += 3) {
        if (sand.has(Math.floor(y / CELL) * test.w + Math.floor(x / CELL))) continue;
        const c = this.base[y * gw + x];
        rr += (c >> 16) & 255;
        gg += (c >> 8) & 255;
        bb += c & 255;
        k++;
      }
    this.plain = k ? `rgb(${Math.round(rr / k)},${Math.round(gg / k)},${Math.round(bb / k)})` : '#b06a40';
    // the ground with its tracks
    [this.worn, this.wq] = canvas(gw, gh);
    this.img = this.wq.createImageData(gw, gh);
    [this.ground] = canvas(gw, gh);
    this.reset();
  }

  reset(): void {
    const d = this.img.data;
    this.base.forEach((c, k) => {
      d[k * 4] = (c >> 16) & 255;
      d[k * 4 + 1] = (c >> 8) & 255;
      d[k * 4 + 2] = c & 255;
      d[k * 4 + 3] = 255;
    });
    this.laid = 0;
    this.wq.putImageData(this.img, 0, 0);
  }
  /** Lays the tracks not yet on the ground. */
  sync(m: YardRun): void {
    if (m.tracks.length < this.laid) this.reset();
    const tw = this.test.w;
    for (; this.laid < m.tracks.length; this.laid++) {
      const [a, b] = m.tracks[this.laid];
      this.lay((a % tw) * CELL + 8, Math.floor(a / tw) * CELL + 8, (b % tw) * CELL + 8, Math.floor(b / tw) * CELL + 8, 1);
    }
    this.wq.putImageData(this.img, 0, 0);
  }
  private lay(x0: number, y0: number, x1: number, y1: number, share: number): void {
    const gw = this.test.w * CELL,
      gh = this.test.h * CELL,
      d = this.img.data;
    const dx = Math.sign(x1 - x0),
      dy = Math.sign(y1 - y0),
      len = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * share;
    for (let k = 0; k <= len; k++) {
      // treads: two pixels pressed, one not
      if (k % 3 === 2) continue;
      const t = k % 3 === 0 ? 0.64 : 0.76;
      for (const side of [-3, 3]) {
        const x = x0 + dx * k + (dy ? side : 0),
          y = y0 + dy * k + (dx ? side + 1 : 0);
        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
        const o = (y * gw + x) * 4,
          c = this.base[y * gw + x];
        d[o] = ((c >> 16) & 255) * t;
        d[o + 1] = ((c >> 8) & 255) * t;
        d[o + 2] = (c & 255) * t;
      }
    }
  }

  draw(g: CanvasRenderingContext2D, m: YardRun, a: Anim, now: number, pick: number): void {
    const t = this.test;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#0b0f17';
    g.fillRect(0, 0, this.w, this.h);
    g.drawImage(this.worn, ML, MT);
    // the numbers along the edges, and a dot at each tile corner
    for (let x = 0; x < t.w; x++) number(g, x, midX(x), 1, MUTED);
    for (let y = 0; y < t.h; y++) number(g, y, ML / 2 - 0.5, midY(y) - 2, MUTED);
    for (let y = 1; y < t.h; y++) for (let x = 1; x < t.w; x++) dot(g, ML + x * CELL, MT + y * CELL, 'rgba(30,20,15,0.45)');
    // (a photo's mark is done once the photo is taken)
    const shot = this.level.goal === 'photo' && m.m.end === 'pass';
    for (const i of t.marks) this.mark(g, i % t.w, Math.floor(i / t.w), m.drilled.has(i) || shot);
    if (pick >= 0) this.corners(g, pick % t.w, Math.floor(pick / t.w));
    // (the base levels: ground cleared, cable laid, modules set down, crates not yet taken up)
    for (const i of m.cleared) if (!t.rocks.has(i)) this.filled(g, i % t.w, Math.floor(i / t.w));
    for (const i of t.rocks) if (!m.cleared.has(i)) this.rock(g, i % t.w, Math.floor(i / t.w), i);
    for (const i of m.cables) this.cable(g, i % t.w, Math.floor(i / t.w), m);
    // (blueprints not yet built: lit while the rover faces one holding a crate for it)
    const ax = Math.floor((a.x - ML) / CELL) + DX[a.dir],
      ay = Math.floor((a.y - MT) / CELL) + DY[a.dir];
    const facing = m.carry ? yardPlanAt(t, m, ax, ay) : null;
    for (const p of t.plans ?? []) {
      if (planBuilt(m, p)) continue;
      const lit = p === facing && m.carry![0] === p.w && m.carry![1] === p.h;
      drawPlan(g, yardModImage(p.w, p.h), ML + p.x * CELL, MT + p.y * CELL, p.w * CELL, p.h * CELL, 1, lit);
    }
    for (const p of m.placed) {
      const im = yardModImage(p.w, p.h);
      if (im) g.drawImage(im, ML + p.x * CELL, MT + (p.y + p.h) * CELL - (im as HTMLCanvasElement).height);
    }
    for (const [i] of t.crates ?? []) if (!m.taken.has(i)) g.drawImage(crateImage(), ML + (i % t.w) * CELL, MT + Math.floor(i / t.w) * CELL);
    for (const [i] of m.dropped) g.drawImage(crateImage(), ML + (i % t.w) * CELL, MT + Math.floor(i / t.w) * CELL);
    for (const [i, ice] of m.drilled) this.hole(g, i % t.w, Math.floor(i / t.w), ice);
    if (t.flag >= 0) this.flag(g, t.flag % t.w, Math.floor(t.flag / t.w), now);
    if (t.target >= 0) this.target(g, t.target % t.w, Math.floor(t.target / t.w));
    this.rover(g, a, now);
  }

  /** a sand tile filled in: the ground's own colour over the dunes */
  private filled(g: CanvasRenderingContext2D, x: number, y: number): void {
    g.fillStyle = this.plain;
    g.fillRect(ML + x * CELL - 1, MT + y * CELL - 1, CELL + 2, CELL + 2);
  }
  /** cable on tile (x, y), joined to the cable next to it and the modules it touches */
  private cable(g: CanvasRenderingContext2D, x: number, y: number, m: YardRun): void {
    const t = this.test;
    const link = (dx: number, dy: number): boolean => {
      const tx = x + dx,
        ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= t.w || ty >= t.h) return false;
      return m.cables.has(ty * t.w + tx) || m.placed.some((p) => tx >= p.x && ty >= p.y && tx < p.x + p.w && ty < p.y + p.h);
    };
    const r = (ax: number, ay: number, w: number, h: number, c: string): void => {
      g.fillStyle = c;
      g.fillRect(ML + x * CELL + ax, MT + y * CELL + ay, w, h);
    };
    if (link(0, -1)) r(7, 0, 2, 9, '#1c1c1c');
    if (link(0, 1)) r(7, 8, 2, 8, '#1c1c1c');
    if (link(-1, 0)) r(0, 8, 9, 2, '#1c1c1c');
    if (link(1, 0)) r(7, 8, 9, 2, '#1c1c1c');
    r(6, 7, 4, 4, '#1c1c1c');
    r(7, 8, 2, 1, '#f0c020');
  }

  /** Tile (x, y) of its map as a picture (a sandbox tool's): its ground (and sand), and a rock or the rover on it. */
  icon(x: number, y: number, what: 'rock' | 'rover' | ''): HTMLCanvasElement {
    const [c, g] = canvas(CELL, CELL);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.worn, x * CELL, y * CELL, CELL, CELL, 0, 0, CELL, CELL);
    g.translate(-ML - x * CELL, -MT - y * CELL);
    if (what === 'rock') this.rock(g, x, y, 1);
    if (what === 'rover') this.rover(g, { x: midX(x), y: midY(y), dir: 1, face: 1, sunk: false }, 0);
    return c;
  }

  /** a marked tile: a dotted square inside it, yellow until drilled */
  private mark(g: CanvasRenderingContext2D, x: number, y: number, done: boolean): void {
    const x0 = ML + x * CELL + 1,
      y0 = MT + y * CELL + 1,
      n = CELL - 2,
      c = done ? '#e8e0c8' : YELLOW;
    for (let k = 0; k < n; k += 2) {
      dot(g, x0 + k, y0, c);
      dot(g, x0 + n - 1 - k, y0 + n - 1, c);
      dot(g, x0, y0 + n - 1 - k, c);
      dot(g, x0 + n - 1, y0 + k, c);
    }
  }
  private corners(g: CanvasRenderingContext2D, x: number, y: number): void {
    const x0 = ML + x * CELL,
      y0 = MT + y * CELL;
    for (const [u, v] of [
      [0, 0],
      [CELL - 3, 0],
      [0, CELL - 3],
      [CELL - 3, CELL - 3],
    ]) {
      dot(g, x0 + u + (u ? 2 : 0), y0 + v, WHITE, 1, 3);
      dot(g, x0 + u, y0 + v + (v ? 2 : 0), WHITE, 3, 1);
    }
  }
  /** a boulder, lit from the upper left, its shadow to the lower right */
  private rock(g: CanvasRenderingContext2D, x: number, y: number, i: number): void {
    const cx = ML + x * CELL + 7.5 + (hash(i, 1) - 0.5) * 2,
      cy = MT + y * CELL + 8.5;
    const rx = 5.2 + hash(i, 2) * 1.6,
      ry = 4.2 + hash(i, 3) * 1.2;
    const inside = (u: number, v: number): boolean => ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2 + (hash(Math.round(u), Math.round(v), i) - 0.5) * 0.25 <= 1;
    for (let v = Math.floor(cy - ry - 1); v <= cy + ry + 3; v++)
      for (let u = Math.floor(cx - rx - 1); u <= cx + rx + 3; u++) {
        if (inside(u, v)) {
          const l = ((u - cx) / rx + (v - cy) / ry) / 2;
          const k = l < -0.45 ? '#a08670' : l < -0.1 ? '#7a6252' : l < 0.3 ? '#5e4a3e' : '#45362d';
          dot(g, u, v, inside(u - 1, v) && inside(u, v - 1) && inside(u + 1, v) && inside(u, v + 1) ? k : '#2a1e18');
        } else if (inside(u - 2, v - 2)) dot(g, u, v, css(SHADOW));
      }
  }
  private flag(g: CanvasRenderingContext2D, x: number, y: number, now: number): void {
    const px = ML + x * CELL + 6,
      py = MT + y * CELL + 2;
    dot(g, px + 1, py + 12, css(SHADOW), 3, 1);
    dot(g, px, py, WHITE, 1, 12);
    const wave = Math.floor(now / 300) % 2;
    dot(g, px + 1, py, ORANGE, 5, 2);
    dot(g, px + 1, py + 2, ORANGE, 4 + wave, 2);
    dot(g, px + 1, py + 4, '#c85a00', 3, 1);
  }
  /** the photo's target: a black and white board on a post, as surveyors set out, its shadow to the lower right */
  private target(g: CanvasRenderingContext2D, x: number, y: number): void {
    const x0 = ML + x * CELL,
      y0 = MT + y * CELL;
    // shadow: the post's and the board's
    dot(g, x0 + 9, y0 + 14, css(SHADOW), 4, 1);
    dot(g, x0 + 5, y0 + 10, css(SHADOW), 9, 2);
    // the post, lit on its left
    dot(g, x0 + 7, y0 + 9, '#c8c8c8', 1, 5);
    dot(g, x0 + 8, y0 + 9, '#7a7a7a', 1, 5);
    dot(g, x0 + 6, y0 + 14, '#45362d', 4, 1);
    // the board: an outline, then 2x2 squares, black and white by turns
    dot(g, x0 + 3, y0 + 1, BLACK, 10, 10);
    for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) dot(g, x0 + 4 + u * 2, y0 + 2 + v * 2, (u + v) % 2 ? '#1c1c1c' : WHITE, 2, 2);
    // (a red middle, to aim at)
    dot(g, x0 + 7, y0 + 5, '#ff5f5f', 2, 2);
  }
  /** a drill hole, and by it a small diamond, the ice it found: the shallower, the lighter */
  private hole(g: CanvasRenderingContext2D, x: number, y: number, ice: number): void {
    dot(g, ML + x * CELL + 10, MT + y * CELL + 9, BLACK, 2, 2);
    dot(g, ML + x * CELL + 10, MT + y * CELL + 11, css(SHADOW), 2, 1);
    const cx = ML + x * CELL + 4,
      cy = MT + y * CELL + 11;
    const c = ice <= 150 ? WHITE : ice <= 300 ? ICE_LIGHT : ice <= 450 ? ICE_DARK : '#6a8fb0';
    for (const [u, v] of [
      [0, -2],
      [-1, -1],
      [1, -1],
      [-2, 0],
      [2, 0],
      [-1, 1],
      [1, 1],
      [0, 2],
    ])
      dot(g, cx + u, cy + v, BLACK);
    for (const [u, v] of [
      [0, -1],
      [-1, 0],
      [0, 0],
      [1, 0],
      [0, 1],
    ])
      dot(g, cx + u, cy + v, c);
  }
  private rover(g: CanvasRenderingContext2D, a: Anim, now: number): void {
    const x = Math.round(a.x),
      y = Math.round(a.y);
    const put: Dot = (px, py, c, w, h) => dot(g, px, py, c, w, h);
    if (a.doing && a.t !== undefined) doingUnder(put, x, y, a.dir, a.doing, a.t);
    // (sunk: its wheels under the sand, the dune over its legs)
    const { w, h, midX, midY } = MARS_ROVER,
      sh = a.sunk ? h - 2 : h;
    let sx = x - midX;
    const sy = y - midY + (a.sunk ? 2 : 0);
    if (a.doing === 'drill' && a.t !== undefined) sx += Math.floor(now / 60) % 2;
    if (roverImg) g.drawImage(roverImg, a.face > 0 ? 0 : w, 0, w, sh, sx, sy, w, sh);
    if (a.sunk) for (let k = 0; k < w; k++) if (k % 3 !== 1) dot(g, sx + k, sy + h - 3, css(k % 2 ? DUNE : DUNE_CREST), 1, 2);
    if (a.doing && a.t !== undefined) doingOver(put, x, y, a.face, a.doing, a.t);
    chevron(put, x, y, a.dir);
  }
}
