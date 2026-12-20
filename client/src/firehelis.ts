// The fire helicopters in the air (shared/src/fireheli.ts): the server sends each leg as it starts, and all see the same
// flight from it and the clock. Drawn as the airport's is, in red, up off its base's pad (where the renderer draws it while it isn't out: out()); over a fire it lets its
// water fall, and steam hangs about for a while after.
import { heliNow, type HeliLeg } from '@globalcity/shared';
import { versioned } from './assets.ts';
import { dirFrame } from './sprites.ts';

const FRAME = 32;
/** The middle of the rotor in each frame (art px). */
const ROTOR: readonly [number, number][] = [
  [15.5, 11.5],
  [17.5, 13.5],
  [19.5, 15.5],
  [18.5, 17.5],
  [17.5, 19.5],
  [15.5, 17.5],
  [11.5, 15.5],
  [16.5, 13.5],
];
/** How high it flies (art px up from where it is on the map). */
const HIGH = 26;
/** Its steam goes on for this long after it leaves (ms). */
const STEAM_MS = 3000;
/** A leg whose next never came (the connection was lost) is dropped this long after it was due (ms). */
const LATE_MS = 20_000;

interface Steam {
  x: number;
  y: number;
  from: number;
  to: number;
}
export interface HeliView {
  x: number;
  y: number;
  up: number;
  over: number;
  dx: number;
  dy: number;
  base: readonly [number, number];
}

export class FireHeliLayer {
  private legs = new Map<number, HeliLeg>();
  private steam: Steam[] = [];
  /** server clock less ours (ms) */
  private offset = 0;

  /** Legs started (`all`: these are all there are). */
  set(legs: readonly HeliLeg[], serverNow: number, all = false): void {
    this.offset = serverNow - Date.now();
    if (all) {
      this.legs.clear();
      this.steam = [];
    }
    for (const l of legs) {
      const was = this.legs.get(l.id);
      if (was) {
        const over = heliNow(was, l.at).over;
        if (over > 0) this.steam.push({ x: was.x1, y: was.y1, from: was.at + was.fly, to: l.at + STEAM_MS });
      }
      this.legs.set(l.id, l);
    }
  }
  /** Is the helicopter of the base with centre tile (x, y) out (off its pad)? */
  out(x: number, y: number, now = this.now()): boolean {
    for (const l of this.legs.values()) if (l.base[0] === x && l.base[1] === y && !this.over(l, now)) return true;
    return false;
  }
  /** Has one landed since this was last asked? */
  landed(): boolean {
    const was = this.anyLanded;
    this.anyLanded = false;
    return was;
  }
  private anyLanded = false;
  /** Is it home again (or its next leg never came)? */
  private over(l: HeliLeg, now: number): boolean {
    return heliNow(l, now).done || now > l.at + Math.max(l.till, l.fly) + LATE_MS;
  }
  get any(): boolean {
    return this.legs.size > 0 || this.steam.length > 0;
  }
  now(): number {
    return Date.now() + this.offset;
  }
  /** Those in the air (`base`: its base's centre tile). */
  flying(now = this.now()): HeliView[] {
    const out: HeliView[] = [];
    for (const [id, l] of this.legs) {
      if (this.over(l, now)) {
        this.legs.delete(id);
        this.anyLanded = true;
        continue;
      }
      const p = heliNow(l, now);
      out.push({ x: p.x, y: p.y, up: p.up, over: p.over, dx: l.x1 - l.x0, dy: l.y1 - l.y0, base: l.base });
    }
    return out;
  }
  /** The steam over fires being put out or just out: since when (ms), and how much of it is left (0..1). */
  steaming(now = this.now()): { x: number; y: number; age: number; left: number }[] {
    this.steam = this.steam.filter((s) => now < s.to);
    const out = this.steam.map((s) => ({ x: s.x, y: s.y, age: now - s.from, left: Math.min(1, (s.to - now) / STEAM_MS) }));
    for (const l of this.legs.values()) {
      const over = heliNow(l, now).over;
      if (over > 0) out.push({ x: l.x1, y: l.y1, age: over, left: 1 });
    }
    return out;
  }
}

const hash = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** Steam rising off a fire at device px (x, y), `px` to an art pixel. */
export function drawSteam(g: CanvasRenderingContext2D, x: number, y: number, px: number, age: number, left: number): void {
  const N = 6,
    LIFE = 1800;
  for (let k = 0; k < N; k++) {
    const t = age - (k * LIFE) / N;
    if (t < 0) continue;
    const turn = Math.floor(t / LIFE),
      a = (t % LIFE) / LIFE,
      r = 2 + Math.round(a * 3);
    if (hash(k * 7 + turn) > left) continue; // (fewer and fewer)
    const cx = Math.round((hash(k + turn * 13) - 0.5) * 12 + a * 6),
      cy = Math.round(2 - a * 16);
    g.globalAlpha = 0.85 * (1 - a);
    g.fillStyle = k % 2 ? '#ffffff' : '#bfbfbf';
    for (let j = -r; j <= r; j++) {
      const w = Math.floor(Math.sqrt(r * r + r * 0.5 - j * j));
      g.fillRect(Math.round(x + (cx - w) * px), Math.round(y + (cy + j) * px), Math.ceil((2 * w + 1) * px), Math.ceil(px));
    }
  }
  g.globalAlpha = 1;
}

const WATER = ['#6666e6', '#ffffff', '#6666e6', '#0000e6'];
let image: HTMLImageElement | null = null;

/** A helicopter over device px (x, y) on the map, `px` to an art pixel. */
export function drawFireHeli(g: CanvasRenderingContext2D, x: number, y: number, px: number, h: HeliView, onReady: () => void): void {
  if (!image) {
    image = new Image();
    image.onload = onReady;
    image.src = versioned('/assets/fire-helicopter.png');
  }
  const bob = h.over > 0 && Math.floor(h.over / 300) % 2 ? 1 : 0,
    high = Math.round(HIGH * h.up) + bob;
  if (h.over > 0)
    for (let k = 0; k < 22; k++) {
      const t = h.over / 420 + hash(k);
      if (h.over < hash(k) * 420) continue;
      const a = t % 1,
        dx = Math.round((hash(k * 3 + Math.floor(t) * 5) - 0.5) * (5 + a * 9)),
        dy = Math.round(-high + 5 + a * (high - 2));
      g.fillStyle = WATER[k % WATER.length];
      g.fillRect(Math.round(x + dx * px), Math.round(y + dy * px), Math.ceil(px), Math.ceil(2 * px));
    }
  if (!image.complete || !image.naturalWidth) return;
  const f = dirFrame(h.dx, h.dy),
    [rx, ry] = ROTOR[f];
  g.imageSmoothingEnabled = false;
  g.drawImage(image, f * FRAME, 0, FRAME, FRAME, Math.round(x - rx * px), Math.round(y - (ry + high) * px), Math.round(FRAME * px), Math.round(FRAME * px));
}
