// What goes on on Venus' map (ServerMsg 'venus'): the cities' landers coming down, at work and as wrecks, the volcano
// that smokes, and the spot picked for my next. All of it is drawn over the ground (venussurface.ts) and the map views
// (venusviews.ts), as that is when a spot is picked, and at every zoom. The sprites (art/prototype/venus) stand upright,
// so it comes straight down, its shadow closing in from the east: the air is as thick as water, so it sinks under its
// brake disc, with no flame, at the same pace all the way, and what it throws up hangs about in clouds.
import {
  LANDER_FALL,
  LANDER_MINUTE_MS,
  VENUS_SQUARE,
  VENUS_W,
  landerLean,
  placeOf,
  wreckStage,
  type LanderJobId,
  type VenusLanderInfo,
  type WreckStage,
} from '@globalcity/shared';
import { VENUS_LANDER, VENUS_WRECK, drawPixels } from './capsule.ts';
import { partsOf } from './landings.ts';

export interface VenusLanderNow extends VenusLanderInfo {
  stage: WreckStage;
  /** my own at work: what it does now (null: it waits, or is done) */
  job?: LanderJobId | null;
  /** its share of the way down (1: on the ground), and ms since its touchdown and since it went silent (below 0: to
   *  come, or not known) */
  down: number;
  age: number;
  dead: number;
}

/** It comes into view this high (art px). */
const HIGH_PX = 160;
/** The middle of its ring on the ground (art px; FOOT of venus.py), which is about the middle of its place (landerLean), and how far
 *  the ring reaches. */
const FOOT = { x: 15, y: 22 },
  RING = { x: 11, y: 5 };
/** How long the dust of a landing and of its end hangs, and the smoke (ms). */
const DUST_MS = 5_000,
  SMOKE_MS = 60_000;
const DUST = ['#dcb057', '#c3943f', '#a77a30'],
  SMOKE = ['#404040', '#7f7f7f', '#bfbfbf'];
const SPRITE = 32;
export const VENUS_LANDER_FRAMES = 6;
/** The strips have those on their side after those that stand: so many looks, so many wrecks. */
const LOOKS = 3,
  WRECKS = 4;
/** It looks browner from these minutes on. */
const BROWNS = [30, 60];

const squareNo = (p: { x: number; y: number }): number => Math.floor(p.y / VENUS_SQUARE) * (VENUS_W / VENUS_SQUARE) + Math.floor(p.x / VENUS_SQUARE);
/** A landing square with what there is in it. */
export interface VenusSquare {
  no: number;
  /** its top left tile */
  x: number;
  y: number;
  /** the last to land first */
  landers: VenusLanderNow[];
  /** how many more came down there */
  older: number;
}

export class VenusLanders {
  private readonly squares = new Map<number, { landers: VenusLanderInfo[]; older: number }>();
  private offset = 0;
  private job: { id: number; job: LanderJobId | null } | null = null;
  smoke: { x: number; y: number } | null = null;
  /** my city's id */
  private me: string | undefined;
  /** job: what my own lander at work does (null: none is, or not known); the others' are only seen to work */
  set(
    landers: readonly VenusLanderInfo[],
    older: Iterable<readonly [number, number]>,
    smoke: { x: number; y: number } | null,
    serverOffset: number,
    job: { id: number; job: LanderJobId | null } | null = null,
    me?: string,
  ): void {
    this.squares.clear();
    const of = (no: number): { landers: VenusLanderInfo[]; older: number } => {
      let q = this.squares.get(no);
      if (!q) this.squares.set(no, (q = { landers: [], older: 0 }));
      return q;
    };
    for (const [no, n] of older) of(no).older = n;
    for (const l of [...landers].sort((a, b) => b.at - a.at)) of(squareNo(l)).landers.push(l);
    this.smoke = smoke;
    this.offset = serverOffset;
    this.job = job;
    this.me = me;
  }
  private nowOf(l: VenusLanderInfo, t: number): VenusLanderNow {
    return {
      ...l,
      ...(this.job?.id === l.id ? { job: this.job.job } : {}),
      stage: wreckStage(l, t),
      down: Math.max(0, Math.min(1, 1 - (l.at - t) / (LANDER_FALL * LANDER_MINUTE_MS))),
      age: t - l.at,
      dead: l.end === undefined ? -1 : t - l.at - l.end * LANDER_MINUTE_MS,
    };
  }
  /** Square number `no` at `at` (ms, this page's clock). */
  private square(no: number, at: number): VenusSquare {
    const q = this.squares.get(no),
      t = at + this.offset,
      w = VENUS_W / VENUS_SQUARE;
    return {
      no,
      x: (no % w) * VENUS_SQUARE,
      y: Math.floor(no / w) * VENUS_SQUARE,
      older: q?.older ?? 0,
      landers: (q?.landers ?? []).map((l) => this.nowOf(l, t)),
    };
  }
  /** The squares where anything is, of those `near` (by their top left tile), the furthest up the map first. */
  now(near: (p: { x: number; y: number }) => boolean = () => true, at = Date.now()): VenusSquare[] {
    const w = VENUS_W / VENUS_SQUARE;
    return [...this.squares.keys()]
      .filter((no) => near({ x: (no % w) * VENUS_SQUARE, y: Math.floor(no / w) * VENUS_SQUARE }))
      .sort((a, b) => a - b)
      .map((no) => this.square(no, at));
  }
  /** What of a square shows zoomed out: my own lander there (the one at work, or the last to land), or that some of mine
   *  fell apart. Others' have to be looked for closer up, except the one `followed`. */
  farOut(q: VenusSquare, followed: (l: VenusLanderNow) => boolean = () => false): { lander?: VenusLanderNow; scrap: number } {
    const mine = q.landers.filter((l) => l.ownerId === this.me || followed(l)),
      up = mine.filter((l) => stands(l) && l.down > 0);
    return { lander: up.find((l) => l.stage === 'works') ?? up[0], scrap: mine.filter((l) => !stands(l)).length };
  }
  /** The square of tile (x, y), and those down there. */
  in(x: number, y: number): VenusSquare {
    const q = this.square(squareNo({ x, y }), Date.now());
    return { ...q, landers: q.landers.filter((l) => l.down === 1) };
  }
  /** The lander or whole wreck that stands at tile (x, y): on the 2 x 2 of its place. */
  at(x: number, y: number): VenusLanderNow | undefined {
    return this.in(x, y).landers.find((l) => stands(l) && placeOf(l) === placeOf({ x, y }));
  }
}
/** Whether it is all there, at work or not. */
export const stands = (l: { stage: WreckStage }): boolean => l.stage === 'works' || l.stage === 'whole';

/** The lander shown last, and the newest there was then (n: each city's own count; 0: none yet). */
export interface LanderSeen {
  n: number;
  newest: number;
}
/** Which of `mine` to show next: the newest, then each time the one before, and round; a new one comes first. */
export function nextLander<T extends { n: number }>(mine: readonly T[], seen: LanderSeen): { lander: T; seen: LanderSeen } | null {
  const all = [...mine].sort((a, b) => b.n - a.n);
  if (!all.length) return null;
  const newest = all[0].n,
    i = seen.newest === newest ? all.findIndex((l) => l.n === seen.n) : -1,
    lander = all[(i + 1) % all.length];
  return { lander, seen: { n: lander.n, newest } };
}

const heightOf = (l: { down: number }): number => Math.round(HIGH_PX * (1 - l.down));
/** How far the middle of its sprite is from the spot it comes down on (landerSpot; tiles), followed on its way down (journey.ts). */
export const fallOffset = (down: number): { x: number; y: number } => ({ x: (SPRITE / 2 - FOOT.x) / 16, y: (SPRITE / 2 - FOOT.y - heightOf({ down })) / 16 });

/** A small hash in 0..1. */
const hash = (a: number, b: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};

/** Lander `l` with its tile's top-left corner at (tx, ty) (device px), `s` device px to an art pixel; `t`: ms; `followed`: in sight
 *  from the start. Returns
 *  whether it moves (the next frame as soon as may be). */
export function drawVenusLander(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  wreck: HTMLImageElement,
  l: VenusLanderNow,
  tx: number,
  ty: number,
  s: number,
  t: number,
  followed = false,
): boolean {
  const size = SPRITE * s,
    { x: ox, y: oy } = landerLean(l),
    x = Math.round(tx + (8 + ox - FOOT.x) * s),
    y = Math.round(ty + (8 + oy - FOOT.y) * s);
  const P = (px: number, py: number, c: string, w = 1, h = 1): void => {
    g.fillStyle = c;
    g.fillRect(x + Math.round(px) * s, y + Math.round(py) * s, Math.ceil(w * s), Math.ceil(h * s));
  };
  g.imageSmoothingEnabled = false;
  // clouds of what it throws up: puffs rolling out low over the ground, thinning as they settle
  const cloud = (age: number, much: number): boolean => {
    if (age < 0 || age > DUST_MS) return false;
    const k = age / DUST_MS;
    for (let i = 0; i < 46 * much; i++) {
      const a = 2 * Math.PI * hash(i, l.n),
        far = 6 + (4 + 13 * hash(i, 3)) * (1 - (1 - k) ** 3),
        r = 1 + Math.round(2 * hash(i, 5) * Math.min(1, k * 4 + 0.3)),
        cx = Math.round(FOOT.x + Math.cos(a) * far),
        cy = Math.round(FOOT.y + Math.sin(a) * far * 0.6 - 3 * hash(i, 9) * Math.sin(Math.PI * k));
      const c = DUST[Math.floor(hash(i, 7) * 3)];
      for (let j = -r; j <= r; j++)
        for (let q = -r; q <= r; q++) if (j * j + q * q <= r * r + 0.5 && hash(i * 31 + j, q) > k * (0.75 + 0.5 * hash(i, 11))) P(cx + q, cy + j, c);
    }
    return true;
  };
  const lies = l.tipped && l.down === 1;

  if (l.dead >= 0) {
    g.drawImage(wreck, (((l.n - 1) % WRECKS) + (lies ? WRECKS : 0)) * SPRITE, 0, SPRITE, SPRITE, x, y, size, size);
    const moving = cloud(l.dead, 0.8);
    if (l.dead < SMOKE_MS) drawVenusSmoke(g, x + 15 * s, y + 13 * s, s, t, 0.7 - 0.5 * (l.dead / SMOKE_MS));
    return moving || l.dead < SMOKE_MS;
  }
  const { craft, shadow } = partsOf(img);
  const look = (BROWNS.filter((k) => l.age >= k * LANDER_MINUTE_MS).length + (lies ? LOOKS : 0)) * SPRITE;
  const up = heightOf(l),
    seen = followed ? 1 : Math.min(1, l.down / 0.06);
  if (up > 0) {
    // (in the air the whole of it shades the ground; the sprite's own shadow is what shows beside it as it stands)
    g.globalAlpha = seen * 0.31 * (0.3 + 0.7 * (1 - up / HIGH_PX) ** 2);
    for (let j = -RING.y; j <= RING.y; j++) {
      const w = Math.round(RING.x * Math.sqrt(1 - (j / (RING.y + 0.3)) ** 2));
      P(FOOT.x + Math.round(up * 0.6) - w, FOOT.y + 1 + j, '#000000', 2 * w + 1);
    }
  } else g.drawImage(shadow, look, 0, SPRITE, SPRITE, x, y, size, size);
  g.globalAlpha = seen;
  const sway = up > 4 ? Math.round(Math.sin(t / 700)) * s : 0;
  g.drawImage(craft, look, 0, SPRITE, SPRITE, x + sway, y - up * s, size, size);
  g.globalAlpha = 1;
  cloud(l.age, 1);
  if (l.down === 1 && l.job) drawJob(P, l.job, t, lies);
  else if (l.down === 1 && Math.floor(t / 500) % 3 === 0) {
    // (a lamp: it works; what at is its own mayor's to see)
    const [lx, ly] = lies ? [30, 19] : [15, 0];
    P(lx, ly, '#58c4ff', 2, 2);
  }
  return true;
}

/** What a job looks like, around a lander drawn with `P` (art px from its sprite's corner). */
function drawJob(P: (x: number, y: number, c: string, w?: number, h?: number) => void, job: LanderJobId, t: number, lies: boolean): void {
  const LIGHT = '#bfbfbf',
    DARK = '#404040',
    WHITE = '#ffffff';
  if (job === 'drill') {
    const bob = Math.floor(t / 160) % 3,
      k0 = Math.floor(t / 180);
    P(21, 15, LIGHT, 8, 1);
    P(21, 16, DARK, 8, 1);
    for (let k = 0; k < 10; k++) P(28, 14 + k + bob, k % 2 ? LIGHT : DARK, 2, 1);
    for (let k = 0; k < 10; k++) P(28.5 + (hash(k, k0) - 0.5) * 12, 26 - hash(k + 40, k0) * 5, k % 2 ? '#c3943f' : '#6e4a1e');
  }
  if (job === 'photo' && Math.floor(t / 350) % 3 === 0) {
    const [x, y] = lies ? [14, 15] : [12, 14];
    P(x, y - 2, WHITE, 1, 5);
    P(x - 2, y, WHITE, 5, 1);
    P(x - 1, y - 1, WHITE, 3, 3);
  }
  if (job === 'air') for (let k = 0; k < 5; k++) P(-6 + ((t / 70 + k * 7) % 20), 10 + ((k * 5) % 8), k % 2 ? WHITE : LIGHT, 2, 1);
  if (job === 'listen') {
    const r = 14 + (Math.floor(t / 240) % 5) * 4;
    for (let k = 0; k < 40; k++) if (k % 4 !== 0) P(FOOT.x + Math.cos((k / 40) * 6.283) * r, FOOT.y + 1 + Math.sin((k / 40) * 6.283) * r * 0.6, '#3a2510');
  }
  if (job === 'send') {
    // (off the point of its aerial)
    const [x, y] = lies ? [30, 18] : [15, 1];
    for (let r = 0; r < 3; r++) {
      if ((Math.floor(t / 200) - r) % 4 === 0) continue;
      for (let k = -3; k <= 3; k++) P(x + (4 + r * 4) * Math.cos(-0.8 + k * 0.13), y + (4 + r * 4) * Math.sin(-0.8 + k * 0.13), '#58c4ff');
    }
  }
}

/** Smoke going up-right from (x, y) (device px): puffs, wider, paler and thinner as they go; `much` 0..1 of it, or more
 *  (a volcano's). */
export function drawVenusSmoke(g: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, much: number): void {
  const n = Math.ceil(9 * Math.min(1, much)),
    big = Math.max(1, much),
    px = Math.max(1, Math.ceil(s));
  for (let i = 0; i < n; i++) {
    const p = t / (4200 * big) + i / n,
      k = p % 1,
      turn = Math.floor(p),
      r = (1 + k * 2.6) * big,
      up = k * 21 * big,
      cx = Math.round(up * 0.75 + (hash(i, turn) - 0.5) * 3 * k),
      cy = Math.round(-up);
    g.fillStyle = SMOKE[Math.min(2, Math.floor(k * 3))];
    const R = Math.ceil(r);
    for (let j = -R; j <= R; j++)
      for (let q = -R; q <= R; q++)
        if (j * j + q * q <= r * r && hash(i * 37 + j, q * 5 + turn) > k * 0.95) g.fillRect(Math.round(x + (cx + q) * s), Math.round(y + (cy + j) * s), px, px);
  }
}

/** A lander seen from further out than its sprite can be drawn: small, its feet at (x, y) (device px). */
export function drawVenusLanderSmall(g: CanvasRenderingContext2D, l: VenusLanderNow, x: number, y: number, px: number, t: number): void {
  if (l.dead >= 0) return drawPixels(g, VENUS_WRECK, x, y - 2 * px, px);
  if (l.down === 1) {
    // (at work: a ring going out from it)
    const r = 5 + (Math.floor(t / 180) % 6);
    g.fillStyle = '#58c4ff';
    for (let k = 0; k < 28; k++)
      if (k % 3) g.fillRect(x + Math.round(Math.cos((k / 28) * 6.283) * r) * px, y - Math.round(Math.sin((k / 28) * 6.283) * r * 0.6) * px, px, px);
  }
  const up = (1 - l.down) * 26;
  drawPixels(g, VENUS_LANDER, x, y - (4 + up) * px, px);
}

/** A square with nothing but scrap, from as far out: a dark heap, bigger where more came down, its middle at (x, y). */
export function drawVenusScrapSmall(g: CanvasRenderingContext2D, x: number, y: number, px: number, many: number): void {
  const n = 3 + Math.min(9, many);
  for (let k = 0; k < n; k++) {
    g.fillStyle = k % 3 ? '#404040' : '#7f7f7f';
    const r = 1 + Math.sqrt(k) * 1.2;
    g.fillRect(Math.round(x / px + Math.cos(k * 2.4) * r) * px, Math.round(y / px + Math.sin(k * 2.4) * r * 0.7) * px, px * (k % 4 ? 1 : 2), px);
  }
}

/** The square picked for the next lander: corners round it, `size` device px wide, never smaller than it can be seen. */
export function drawVenusSpot(g: CanvasRenderingContext2D, x: number, y: number, size: number, dpr: number): void {
  const n = Math.round(Math.max(size, 13 * dpr)),
    x0 = Math.round(x + size / 2 - n / 2),
    y0 = Math.round(y + size / 2 - n / 2),
    w = Math.max(1, Math.round(1.5 * dpr)),
    arm = Math.max(3 * w, Math.round(n * 0.3));
  for (const [c, o] of [
    ['#1a1008', w],
    ['#ffffff', 0],
  ] as const) {
    g.fillStyle = c;
    for (const right of [false, true])
      for (const low of [false, true]) {
        const cx = right ? x0 + n - arm : x0,
          cy = low ? y0 + n - arm : y0;
        g.fillRect(cx - o, (low ? y0 + n - w : y0) - o, arm + 2 * o, w + 2 * o);
        g.fillRect((right ? x0 + n - w : x0) - o, cy - o, w + 2 * o, arm + 2 * o);
      }
  }
}
