// The cows on a farm's pasture: where each stands and what it does is this page's own, calm and by chance; the server
// only says which pasture and how many (FarmShow.cows).
import { CHUNK, LOMASK, describeField, pastureOf, type FarmShow } from '@globalcity/shared';

type Get = (x: number, y: number) => number | undefined;
/** rows of an animal in cows.png */
export const COW_POSES = { graze: 0, look: 1, lie: 2, stand: 3, walk: 4, step: 5 } as const;
const ANIMALS = 5,
  /** tiles a second, ms a step */
  SPEED = 0.3,
  STEP_MS = 450;
/** how often a walking cow is drawn */
const WALK_MS = 150;

interface Cow {
  animal: number;
  x: number;
  y: number;
  dir: number;
  pose: number;
  /** walking to (tx, ty) since `from`; till `until` in any case */
  tx: number;
  ty: number;
  from: number;
  until: number;
}
/** The tiles of the pasture that tile (x, y) is of, on its plot; those the map has. */
export function pastureTiles(get: Get, x: number, y: number): Set<number> {
  const x0 = Math.floor(x / CHUNK) * CHUNK,
    y0 = Math.floor(y / CHUNK) * CHUNK,
    at = (i: number): number => (get(x0 + (i % CHUNK), y0 + Math.floor(i / CHUNK)) ?? 0) & LOMASK;
  const first = (y - y0) * CHUNK + x - x0,
    out = new Set<number>();
  if (pastureOf(at(first)) < 0) return out;
  const { field } = describeField(at(first)),
    todo = [first];
  out.add(first);
  for (let i = todo.pop(); i !== undefined; i = todo.pop())
    for (const j of [i % CHUNK ? i - 1 : -1, i % CHUNK < CHUNK - 1 ? i + 1 : -1, i - CHUNK, i + CHUNK]) {
      if (j < 0 || j >= CHUNK * CHUNK || out.has(j) || pastureOf(at(j)) < 0 || describeField(at(j)).field !== field) continue;
      out.add(j);
      todo.push(j);
    }
  return out;
}

export class CowHerd {
  readonly cows: Cow[] = [];
  private tiles: number[] = [];
  private has = new Set<number>();
  private key = '';
  private looked = -Infinity;
  private readonly x0: number;
  private readonly y0: number;
  constructor(
    show: FarmShow,
    private readonly rnd: () => number = Math.random,
  ) {
    this.x0 = show.cx * CHUNK;
    this.y0 = show.cy * CHUNK;
  }

  /** The farm's cows as last told, on the map as it is now. */
  update(show: FarmShow, get: Get, now: number): void {
    const key = show.cows?.join() ?? '';
    // (a pasture not all there yet, or cut in two: looked at again now and then)
    if (key === this.key && (!show.cows || this.has.size === show.cows[3] || now - this.looked < 2000)) return;
    this.key = key;
    this.looked = now;
    if (!show.cows) return void (this.cows.length = 0);
    const [x, y, n] = show.cows;
    this.has = pastureTiles(get, x, y);
    this.tiles = [...this.has];
    if (!this.tiles.length) return void (this.cows.length = 0);
    this.cows.length = Math.min(this.cows.length, n);
    this.cows.forEach((c, k) => {
      if (!this.in(c.x, c.y) || !this.in(c.tx, c.ty)) this.cows[k] = this.placed(k, now);
    });
    while (this.cows.length < n) this.cows.push(this.placed(this.cows.length, now));
  }
  private in(x: number, y: number): boolean {
    const i = Math.floor(x) - this.x0,
      j = Math.floor(y) - this.y0;
    return i >= 0 && j >= 0 && i < CHUNK && j < CHUNK && this.has.has(j * CHUNK + i);
  }
  /** Room for a cow round (x, y), clear of the fence? */
  private clear(x: number, y: number): boolean {
    return this.in(x - 0.4, y - 0.4) && this.in(x + 0.4, y - 0.4) && this.in(x - 0.4, y + 0.4) && this.in(x + 0.4, y + 0.4);
  }
  private placed(k: number, now: number): Cow {
    const i = this.tiles[Math.floor(this.rnd() * this.tiles.length)],
      x = this.x0 + (i % CHUNK) + 0.5,
      y = this.y0 + Math.floor(i / CHUNK) + 0.5;
    // (one in ten is brown)
    const c: Cow = {
      animal: k % 10 === 4 ? ANIMALS - 1 : (k * 3) % (ANIMALS - 1),
      x,
      y,
      tx: x,
      ty: y,
      dir: Math.floor(this.rnd() * 8),
      pose: 0,
      from: 0,
      until: 0,
    };
    this.rest(c, now);
    return c;
  }
  private rest(c: Cow, now: number): void {
    const r = this.rnd();
    c.pose = r < 0.6 ? COW_POSES.graze : r < 0.78 ? COW_POSES.look : r < 0.9 ? COW_POSES.stand : COW_POSES.lie;
    c.from = now;
    c.until = now + (c.pose === COW_POSES.lie ? 30_000 : 6000) * (1 + this.rnd());
  }
  /** Move them on to `now`; ms until one looks different. */
  live(now: number): number {
    let next = Infinity;
    for (const c of this.cows) {
      if (c.pose === COW_POSES.walk && now >= c.until) {
        [c.x, c.y] = [c.tx, c.ty];
        this.rest(c, now);
      } else if (c.pose !== COW_POSES.walk && now >= c.until) this.rouse(c, now);
      next = Math.min(next, c.pose === COW_POSES.walk ? WALK_MS : c.until - now);
    }
    return next;
  }
  /** It has stood long enough: a few steps to another spot, or something else where it is. */
  private rouse(c: Cow, now: number): void {
    for (let k = 0; k < 4 && this.rnd() < 0.8; k++) {
      // (mostly the way it looks)
      const dir = (c.dir + Math.floor(this.rnd() * 5) + 6) % 8,
        far = 0.5 + 1.5 * this.rnd(),
        a = (dir / 8) * 2 * Math.PI,
        [dx, dy] = [Math.sin(a) * far, -Math.cos(a) * far];
      if (![0.25, 0.5, 0.75, 1].every((f) => this.clear(c.x + dx * f, c.y + dy * f))) continue;
      if (this.cows.some((o) => o !== c && Math.hypot(o.tx - c.x - dx, o.ty - c.y - dy) < 0.6)) continue;
      Object.assign(c, { dir, tx: c.x + dx, ty: c.y + dy, pose: COW_POSES.walk, from: now, until: now + (far / SPEED) * 1000 });
      return;
    }
    this.rest(c, now);
  }
  /** Where cow c is now, and its frame. */
  at(c: Cow, now: number): { x: number; y: number; row: number; col: number } {
    const walks = c.pose === COW_POSES.walk,
      f = walks ? Math.min(1, (now - c.from) / (c.until - c.from)) : 0;
    const pose = walks && Math.floor((now - c.from) / STEP_MS) % 2 ? COW_POSES.step : c.pose;
    return { x: c.x + (c.tx - c.x) * f, y: c.y + (c.ty - c.y) * f, row: c.animal * 6 + pose, col: c.dir };
  }
}
