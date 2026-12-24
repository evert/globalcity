// The Mars workshop's loader (docs/mars-colony.md, stage 4): while it builds, a small loader drives a plate to the
// outline being built and comes back for the next. Only a look: drawn from the clock, the server knows nothing of it.
import { planRect, shopAhead, shopPlans, shopRows, wrapX, MARS_BASE, MARS_W, CHUNK, plotOf, type MarsPlan, type MyMarsBase } from '@globalcity/shared';
import type { RoverView } from './rovers.ts';

/** Its frames (art/prototype/mars/modules/new.py loader): facing north, east, south, west, each empty then loaded. */
export const LOADER_IMAGE = 'mars_loader';
const W = 16,
  H = 13;
/** An art pixel's drive, as the workshop's own frames (tools.ts workFrameMs: the map is drawn again no more often). */
export const LOADER_PX_MS = 200;
/** Standing at either end, in art pixels of driving. */
const WAIT = 16;
const DX = [0, 1, 0, -1],
  DY = [-1, 0, 1, 0];

/** The shortest way on the plot at (x0, y0) from a tile beside `from` (its south side first) to one beside `to`, round
 *  what is `blocked`: its tiles, or null. */
export function loaderWay(
  x0: number,
  y0: number,
  from: { x: number; y: number; w: number; h: number },
  to: { x: number; y: number; w: number; h: number },
  blocked: (x: number, y: number) => boolean,
): { x: number; y: number }[] | null {
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < CHUNK && y < CHUNK;
  /** the plot's tile (x, y) beside rect r, not by a corner only */
  const beside = (r: typeof from, x: number, y: number): boolean => {
    const rx = r.x - x0,
      ry = r.y - y0;
    const dx = x < rx ? rx - x : x >= rx + r.w ? x - (rx + r.w - 1) : 0,
      dy = y < ry ? ry - y : y >= ry + r.h ? y - (ry + r.h - 1) : 0;
    return dx + dy === 1;
  };
  const prev = new Int16Array(CHUNK * CHUNK).fill(-2);
  const q: number[] = [];
  const start = (x: number, y: number): void => {
    const i = y * CHUNK + x;
    if (!on(x, y) || prev[i] !== -2 || blocked(x + x0, y + y0)) return;
    prev[i] = -1;
    q.push(i);
  };
  const fx = from.x - x0,
    fy = from.y - y0;
  for (let k = 0; k < from.w; k++) start(fx + k, fy + from.h);
  for (let k = from.h - 1; k >= 0; k--) {
    start(fx - 1, fy + k);
    start(fx + from.w, fy + k);
  }
  for (let k = 0; k < q.length; k++) {
    const i = q[k],
      x = i % CHUNK,
      y = Math.floor(i / CHUNK);
    if (beside(to, x, y)) {
      const way: { x: number; y: number }[] = [];
      for (let j = i; j >= 0; j = prev[j]) way.unshift({ x: x0 + (j % CHUNK), y: y0 + Math.floor(j / CHUNK) });
      return way;
    }
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d],
        ny = y + DY[d],
        n = ny * CHUNK + nx;
      if (!on(nx, ny) || prev[n] !== -2 || blocked(nx + x0, ny + y0)) continue;
      prev[n] = i;
      q.push(n);
    }
  }
  return null;
}

/** Where the loader is `t` ms after it set off on `way`: its tile (in fractions), facing, and whether it's loaded. */
export function loaderAt(way: readonly { x: number; y: number }[], t: number): { x: number; y: number; d: number; loaded: boolean } {
  const run = (way.length - 1) * 16,
    lap = 2 * (run + WAIT);
  const k = Math.floor(t / LOADER_PX_MS) % lap;
  // (loaded at the workshop, out; a stop at the site, back empty)
  const out = k < run + WAIT;
  const px = out ? Math.max(0, k - WAIT / 2) : run - Math.max(0, k - run - WAIT - WAIT / 2);
  const at = Math.max(0, Math.min(run, px));
  const i = Math.min(way.length - 2, Math.floor(at / 16));
  if (i < 0) return { ...way[0], d: 1, loaded: out };
  const a = way[i],
    b = way[i + 1],
    f = at / 16 - i;
  const d = b.y < a.y ? 0 : b.x > a.x ? 1 : b.y > a.y ? 2 : 3;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, d: out ? d : (d + 2) % 4, loaded: out && k < run + WAIT / 2 + WAIT / 4 };
}

/** What it is building now: the first outline its materials take further, or the end of that line of cable. */
const siteOf = (base: MyMarsBase): MarsPlan | undefined => {
  const queue = shopPlans(base.plans),
    at = queue[shopAhead(queue, base.goods, MARS_BASE).findIndex((a) => a.can > 0)];
  return (
    at &&
    shopRows(base.plans)
      .find((r) => r.includes(at))
      ?.at(-1)
  );
};

export class MarsLoader {
  private way: { x: number; y: number }[] | null = null;
  /** the base and map its way was worked out for, and the outline */
  private seen: readonly unknown[] = [];
  private site = '';
  private since = 0;

  /** Draw it on its way at `now`, if my base's workshop is at work. Returns ms till it moves on (Infinity: not in view). */
  draw(
    g: CanvasRenderingContext2D,
    v: RoverView,
    now: number,
    base: MyMarsBase | null,
    map: unknown,
    blocked: (x: number, y: number) => boolean,
    img: HTMLImageElement | null,
  ): number {
    if (!base || !img) return Infinity;
    if (this.seen[0] !== base || this.seen[1] !== map) {
      this.seen = [base, map];
      this.plan(base, now, blocked);
    }
    if (!this.way) return Infinity;
    const at = loaderAt(this.way, now - this.since);
    const x = at.x + Math.round((v.x0 + v.x1) / 2 / MARS_W - at.x / MARS_W) * MARS_W;
    if (x < v.x0 - 1 || x > v.x1 + 1 || at.y < v.y0 - 1 || at.y > v.y1 + 1) return Infinity;
    const u = v.tile / W;
    g.imageSmoothingEnabled = false;
    g.drawImage(img, (at.d * 2 + (at.loaded ? 1 : 0)) * W, 0, W, H, Math.round(v.dx(x)), Math.round(v.dy(at.y) + 2 * u), Math.round(v.tile), Math.round(H * u));
    return LOADER_PX_MS - (now % LOADER_PX_MS) + 5;
  }

  private plan(base: MyMarsBase, now: number, blocked: (x: number, y: number) => boolean): void {
    const shop = base.life?.modules.find((m) => m.id === 'workshop' && m.state === 'running');
    const site = shop && siteOf(base);
    if (!site) {
      this.way = null;
      this.site = '';
      return;
    }
    const k = `${site.id},${site.x},${site.y}`;
    if (k !== this.site) this.since = now - (now % LOADER_PX_MS);
    this.site = k;
    const p = plotOf(base.site);
    // (one tile's drive at least, to be seen as one)
    const way = loaderWay(p.x, p.y, { x: shop.x, y: shop.y, w: 4, h: 4 }, planRect(site), (x, y) => blocked(wrapX(x), y));
    this.way = way && way.length > 1 ? way : null;
  }
}
