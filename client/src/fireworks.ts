// New Year's fireworks (shared newyear.ts): shells going up from all over a celebrating city, bursting above it. In the
// art's own pixels; which shell goes up where and when comes from the plot and the time since midnight alone, so every
// page shows the same show.
import { CHUNK, NEW_YEAR_MS, type NewYearCity } from '@globalcity/shared';
import { hash } from './rockets.ts';

/** A plot is ACROSS x ACROSS cells of CELL tiles; each sends a shell up every EVERY_MS, twice as many in the first minute and the last half. */
const CELL = 16,
  ACROSS = CHUNK / CELL,
  BELOW = 5;
const EVERY_MS = 3000,
  OPENING_MS = 60_000,
  FINALE_MS = 30_000;
const RISE_MS = 900,
  BURST_MS = 2600,
  SHELL_MS = RISE_MS + BURST_MS;
/** No more cells' worth of shells than this at once on the screen, however many it shows. */
const CELLS_AT_ONCE = 14;
/** Zoomed out: a city's little bursts, one every FAR_EVERY_MS. */
const FAR_EVERY_MS = 650,
  FAR_MS = 1100;

/** A shell's colours: its stars when they burst, as they fly, as they go out. */
const COLOURS = [
  ['#ffffff', '#ff5050', '#a02830'],
  ['#ffffff', '#ffc83c', '#a06414'],
  ['#ffffff', '#50dc78', '#1e7840'],
  ['#ffffff', '#5aa0ff', '#2850a0'],
  ['#ffffff', '#d278ff', '#6e329b'],
  ['#ffffff', '#ff82b4', '#a03c64'],
  ['#ffffff', '#6ee6e6', '#28787d'],
] as const;
const GOLD = ['#fff5c8', '#ffcd5a', '#96601e'] as const;
/** ball: stars all round; ring: a tilted hoop round a small ball; willow: gold, slow to go out, drooping; crackle: a ball
 *  whose stars flash white at the end. */
const KINDS = ['ball', 'ball', 'ring', 'willow', 'crackle'] as const;

const kindOf = (seed: number): (typeof KINDS)[number] => KINDS[Math.floor(hash(seed, 1) * KINDS.length)];

/** Drawn less often than this (ms), the show is not heard. */
const HEARD_MS = 400;
/** What a shell just did, where on the screen (device px). */
export type FireworkHeard = (what: 'launch' | 'burst', x: number, y: number, crackles: boolean) => void;
/** How long a shell climbs, in seconds. */
export const RISE_S = RISE_MS / 1000;

type Rect = (x: number, y: number, w: number, c: string) => void;

/** The stars of burst `seed`, `t` ms on: `n` of them, flying `reach` art px out. */
function stars(put: Rect, seed: number, t: number, n: number, reach: number, big = 1): void {
  const kind = kindOf(seed),
    willow = kind === 'willow';
  const main = willow ? GOLD : COLOURS[Math.floor(hash(seed, 2) * COLOURS.length)],
    other = COLOURS[Math.floor(hash(seed, 3) * COLOURS.length)];
  const tilt = hash(seed, 4) * Math.PI,
    drag = willow ? 0.5 : 0.36;
  for (let i = 0; i < n; i++) {
    const life = BURST_MS * (willow ? 0.8 + 0.2 * hash(seed, i + 50) : 0.5 + 0.35 * hash(seed, i + 50));
    if (t >= life) continue;
    // where it flies: evenly over a ball seen from the side, or round the hoop
    const hoop = kind === 'ring' && i % 3 !== 0,
      a = i * 2.39996 + hash(seed, 5) * 6;
    let r = Math.sqrt(1 - (1 - (2 * (i + 0.5)) / n) ** 2) * (kind === 'ring' && !hoop ? 0.4 : 1);
    if (hoop) r = 1;
    let vx = Math.cos(a) * r,
      vy = Math.sin(a) * r;
    if (hoop) [vx, vy] = [vx * Math.cos(tilt) - vy * 0.35 * Math.sin(tilt), vx * Math.sin(tilt) + vy * 0.35 * Math.cos(tilt)];
    const at = (ms: number): [number, number] => {
      const s = Math.max(0, ms) / 1000,
        out = reach * (1 - Math.exp(-s / drag));
      return [vx * out, vy * out + (willow ? 12 : 6) * s * s];
    };
    const k = t / life,
      c = kind === 'ball' && i % 2 ? other : main;
    // going out, a star flickers
    const step = Math.floor(t / 70);
    if (k > 0.7 && hash(seed + i, step) < (k - 0.7) * 2.6) continue;
    for (const [back, colour, w] of [
      [willow ? 330 : 190, c[2], 1],
      [willow ? 220 : 125, c[2], big],
      [willow ? 110 : 60, k < 0.6 ? c[1] : c[2], big],
    ] as const) {
      if (t < back) continue;
      const [x, y] = at(t - back);
      put(x, y, w, colour);
    }
    const [x, y] = at(t);
    const flash = kind === 'crackle' && k > 0.55 && hash(seed + i, step) < 0.45;
    put(x, y, k < 0.35 || flash ? big + 1 : big, flash || k < 0.12 ? c[0] : k < 0.75 ? c[1] : c[2]);
  }
}

/** Its light on what is around it. */
function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number): void {
  if (a <= 0) return;
  const light = g.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, `rgba(255,236,200,${a})`);
  light.addColorStop(0.4, `rgba(255,214,160,${a * 0.35})`);
  light.addColorStop(1, 'rgba(255,200,140,0)');
  g.fillStyle = light;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Rectangles in art px round (x, y), `s` device px to an art px. */
const pen =
  (g: CanvasRenderingContext2D, x: number, y: number, s: number): Rect =>
  (ax, ay, w, c) => {
    g.fillStyle = c;
    const size = Math.max(1, Math.ceil(w * s));
    g.fillRect(Math.round(x + Math.round(ax) * s), Math.round(y + Math.round(ay) * s), size, size);
  };

export class Fireworks {
  private cities = new Map<string, NewYearCity>();
  private offset = 0;
  /** when the shells were last drawn (this page's clock): what they did since then is heard */
  private drawnAt = 0;

  set(cities: readonly NewYearCity[], serverNow: number): void {
    this.cities = new Map((Array.isArray(cities) ? cities : []).map((c) => [c.id, c]));
    if (Number.isFinite(serverNow)) this.offset = serverNow - Date.now();
  }
  /** Some city celebrates, or is about to. */
  get any(): boolean {
    return this.cities.size > 0;
  }
  /** How long city `id` has been celebrating (ms) at `wall` (this page's clock), or null if it isn't. */
  private since(c: NewYearCity | undefined, wall: number): number | null {
    if (!c) return null;
    const t = wall + this.offset - c.at;
    return t >= 0 && t < NEW_YEAR_MS ? t : null;
  }

  /** Zoomed in: the shells over the plots of celebrating cities among `plots` (cx, cy, whose), `art` device px to an art
   *  px, `toPx` a tile's place on the screen. Returns how many are up. */
  drawNear(
    g: CanvasRenderingContext2D,
    plots: readonly { cx: number; cy: number; owner: string }[],
    wall: number,
    art: number,
    toPx: (tx: number, ty: number) => { x: number; y: number },
    view: { x0: number; y0: number; x1: number; y1: number },
    heard?: FireworkHeard,
  ): number {
    const gone = wall - this.drawnAt; // (after a pause, what went by is not made up for)
    this.drawnAt = wall;
    const fresh = (age: number): boolean => gone < HEARD_MS && age >= 0 && age < gone;
    const on = plots.flatMap((p) => {
      const t = this.since(this.cities.get(p.owner), wall);
      return t === null ? [] : [{ ...p, t }];
    });
    // (a cell a little below the view, too: its shells burst up in it)
    const inView = (c: { x: number; y: number }): boolean =>
      (c.x + 1) * CELL > view.x0 && c.x * CELL < view.x1 && (c.y + 1) * CELL > view.y0 && c.y * CELL < view.y1 + BELOW;
    g.imageSmoothingEnabled = false;
    const cells = on.flatMap((p) =>
      Array.from({ length: ACROSS * ACROSS }, (_, i) => ({ x: p.cx * ACROSS + (i % ACROSS), y: p.cy * ACROSS + Math.floor(i / ACROSS), t: p.t })).filter(
        inView,
      ),
    );
    const share = Math.min(1, CELLS_AT_ONCE / cells.length);
    for (const { x, y, t } of cells)
      for (const second of [0, 1])
        for (let k = Math.floor(t / EVERY_MS); k >= 0 && (k + 1) * EVERY_MS > t - SHELL_MS; k--) {
          const seed = Math.floor(hash(x * 16384 + y, k * 2 + second) * 1e9);
          if (hash(seed, 10) > share) continue;
          const up = (k + hash(seed, 11)) * EVERY_MS;
          if (second && up > OPENING_MS && up < NEW_YEAR_MS - FINALE_MS) continue;
          if (up > NEW_YEAR_MS - SHELL_MS) continue; // (none cut off at the end)
          const at = toPx((x + hash(seed, 12)) * CELL, (y + hash(seed, 13)) * CELL);
          if (heard && fresh(t - up)) heard('launch', at.x, at.y, false);
          if (heard && fresh(t - up - RISE_MS)) heard('burst', at.x, at.y, kindOf(seed) === 'crackle');
          this.shell(g, seed, at.x, at.y, art, t - up);
        }
    return on.length;
  }

  /** Shell `seed`, `t` ms after it left the ground at (x, y). */
  private shell(g: CanvasRenderingContext2D, seed: number, x: number, y: number, s: number, t: number): void {
    if (t < 0 || t >= SHELL_MS) return;
    const high = 60 + 44 * hash(seed, 14),
      lean = (hash(seed, 15) - 0.5) * 16;
    if (t < RISE_MS) {
      const put = pen(g, x, y, s);
      for (let i = 4; i >= 0; i--) {
        const k = Math.max(0, t - i * 45) / RISE_MS,
          h = 1 - (1 - k) ** 2;
        put(lean * k + (i > 1 && hash(seed + i, Math.floor(t / 60)) < 0.4 ? 1 : 0), -high * h, 2, GOLD[i === 0 ? 0 : i < 3 ? 1 : 2]);
      }
      return;
    }
    const b = t - RISE_MS,
      bx = x + lean * s,
      by = y - high * s;
    glow(g, bx, by, 105 * s, 0.5 * Math.exp(-b / 320));
    stars(pen(g, bx, by, s), seed, b, 76, 44 + 24 * hash(seed, 16), 2);
  }

  /** Zoomed out: little bursts over each celebrating city (`toPx`: null off the screen), `s` device px to a pixel.
   *  Returns how many cities on the screen celebrate. */
  drawFar(g: CanvasRenderingContext2D, wall: number, s: number, toPx: (tx: number, ty: number) => { x: number; y: number } | null): number {
    let n = 0;
    for (const c of this.cities.values()) {
      const t = this.since(c, wall),
        at = t === null ? null : toPx(c.x, c.y);
      if (t === null || !at) continue;
      n++;
      for (let k = Math.floor(t / FAR_EVERY_MS); k >= 0 && (k + 1) * FAR_EVERY_MS > t - FAR_MS; k--) {
        const seed = Math.floor(hash(Math.floor(c.x) * 4096 + Math.floor(c.y), k) * 1e9),
          b = t - k * FAR_EVERY_MS;
        if (b >= FAR_MS) continue;
        const x = at.x + (hash(seed, 12) - 0.5) * 22 * s,
          y = at.y - (4 + 14 * hash(seed, 13)) * s;
        glow(g, x, y, 16 * s, 0.3 * Math.exp(-b / 260));
        stars(pen(g, x, y, s), seed, b * 1.5, 14, 6 + 4 * hash(seed, 16));
      }
    }
    return n;
  }
}
