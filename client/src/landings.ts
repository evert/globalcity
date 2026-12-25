// Landers coming down on the Moon's map (shared/src/lunar.ts landersNow): the last of the descent to their pad, or the
// bare ground, on the engine alone (no parachutes: there's no air). The lander is the parked one's own sprite
// (moon_lander.png), so it ends just as it then stands there. In the oblique view it comes down from up-right, as
// the rocket on the Earth climbs, its shadow closing in under it along the ground; low down its flame blows dust out
// over the ground, in straight streaks and not in clouds, as it flies with no air. One leaving for home lifts off the
// same way, backwards.
import { landersNow, nextLanding, type FlightInfo, type LanderNow } from '@globalcity/shared';

/** The landers on their way to the Moon, and the server's clock. */
export class LandingLayer {
  private flights: readonly FlightInfo[] = [];
  private offset = 0;
  set(flights: readonly FlightInfo[], serverOffset: number): void {
    this.flights = flights;
    this.offset = serverOffset;
  }
  /** Those coming down at `at` (ms, this page's clock), just down, or lifting off. */
  now(at = Date.now()): LanderNow[] {
    return this.flights.length ? landersNow(this.flights, at + this.offset) : [];
  }
  /** ms till the next one comes into view, or null. */
  nextIn(): number | null {
    const now = Date.now() + this.offset,
      at = nextLanding(this.flights, now);
    return at === null ? null : at - now;
  }
}

/** It comes into view this high (art px), and is drawn up to so many tiles from its spot (Mars' landers too). */
export const HIGH_PX = 200;
export const LANDING_REACH_TILES = HIGH_PX / 16 + 3;
/** The engine's bell in moon_lander.png (art px), and the middle of the lander's feet on the ground. */
const BELL = { x: 14, y: 19 },
  FEET = { x: 15, y: 22 };
/** Dust flies from this low (art px) on, and settles this long after the touchdown (ms). */
const DUST_PX = 56,
  SETTLE_MS = 900;
const FLAME = ['#ffffff', '#ffff00', '#ffff00', '#ff7f00', '#ff7f00', '#ff0000'];
const DUST = ['#d8d4cc', '#bfbfbf', '#7f7f7f'];

/** moon_lander.png in two: the lander itself (its solid pixels), and its shadow on the ground (the see-through ones). */
const parts = new WeakMap<HTMLImageElement, { craft: HTMLCanvasElement; shadow: HTMLCanvasElement }>();
export function partsOf(img: HTMLImageElement): { craft: HTMLCanvasElement; shadow: HTMLCanvasElement } {
  const had = parts.get(img);
  if (had) return had;
  const cut = (solid: boolean): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height);
    for (let i = 3; i < px.data.length; i += 4) if ((px.data[i] === 255) !== solid) px.data[i] = 0;
    g.putImageData(px, 0, 0);
    return c;
  };
  const cutOut = { craft: cut(true), shadow: cut(false) };
  parts.set(img, cutOut);
  return cutOut;
}
/** A small hash in 0..1, for the dust's grains. */
const hash = (a: number, b: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
/** How high a lander is (art px), `down` of its way down done (0 .. 1; lifting off, of its way up still to go): fast at
 *  first, slower and slower, set down gently. Mars' landers too (marsbaseart.ts). */
export const liftOf = (down: number): number => HIGH_PX * (1 - down) ** 1.7;
/** `up` art px on whole device px, `s` to an art px: it moves a device px at a time, not an art px, and its flame with it. */
export const onDevice = (up: number, s: number): number => Math.round(up * s) / s;
const heightOf = (l: LanderNow): number => liftOf(l.down);

/** How far lander `l` is drawn from its spot (tiles): up and to the right. */
export const landingOffset = (l: LanderNow): { x: number; y: number } => ({ x: heightOf(l) / 16, y: -heightOf(l) / 16 });
export type Dot = (ax: number, ay: number, c: string) => void;
/** The flame out of the bell (art px in the sprite) of a lander `up` art px up, the way it points (down-left), at
 *  most `most` px long; `long`: how long, it flickers else. Mars' landers' too (marsbaseart.ts). */
export function flame(dot: Dot, up: number, t: number, most = Infinity, bell = BELL, long = 7 + (Math.floor(t / 70) % 3)): void {
  const n = Math.min(most, long);
  for (let i = 0; i < n; i++) {
    const c = FLAME[Math.min(FLAME.length - 1, Math.floor((i / n) * FLAME.length))];
    const half = i < 1 ? 1 : i < n * 0.6 ? 2 : 1;
    for (let k = -half; k <= half; k++) dot(bell.x + up - i + Math.ceil(k / 2), bell.y - up + i + Math.floor(k / 2), Math.abs(k) === 2 ? '#ff7f00' : c);
  }
}
/** The lander alone, its middle at (x, y) (device px), `s` device px to an art pixel: followed on the zoomed-out map, and in the
 *  space view on the way to or from there (of a strip of `frames`, the first). `t` (ms): on its engine, for the flame. `lit` (0..1): how much of the night's shade is off it. */
export function drawLanderFar(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, s: number, frames = 1, t?: number, lit = 1): void {
  const { craft } = partsOf(img);
  const w = craft.width / frames;
  g.imageSmoothingEnabled = false;
  if (t !== undefined) {
    const x0 = Math.round(x - (w * s) / 2),
      y0 = Math.round(y - (craft.height * s) / 2),
      size = Math.max(1, Math.round(s));
    flame(
      (ax, ay, c) => {
        g.fillStyle = c;
        g.fillRect(Math.round(x0 + ax * s), Math.round(y0 + ay * s), size, size);
      },
      0,
      t,
    );
  }
  g.globalAlpha = lit;
  g.drawImage(craft, 0, 0, w, craft.height, Math.round(x - (w * s) / 2), Math.round(y - (craft.height * s) / 2), w * s, craft.height * s);
  g.globalAlpha = 1;
}

/**
 * Lander `l` over its spot, whose top-left corner is at (x, y) (device px), `s` device px to an art pixel; `t`: ms, for
 * the flame and the dust. `lit`: only what shines (drawn after the night shade: the flame); else the rest. `followed`:
 * from the space view or on to it, so it doesn't fade in or out.
 */
export function drawLanding(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  l: LanderNow,
  x: number,
  y: number,
  s: number,
  t: number,
  lit: boolean,
  followed = false,
): void {
  const up = onDevice(heightOf(l), s);
  const size = Math.max(1, Math.round(s));
  const dot: Dot = (ax, ay, c) => {
    g.fillStyle = c;
    g.fillRect(Math.round(x + ax * s), Math.round(y + ay * s), size, size);
  };
  if (lit) {
    if (up <= 0 && !l.up) return;
    // (never past the ground under it)
    flame(dot, up, t, Math.ceil(up) + 1);
    return;
  }
  const fade = followed ? 1 : Math.min(1, l.down / 0.05);
  drawAloft(g, img, x, y, s, up, fade, () => grains(dot, up > 0 || l.up ? Math.max(0, 1 - up / DUST_PX) : Math.max(0, 1 - l.age / SETTLE_MS), t));
}
/** The dust a lander's engine blows up on the Moon, `blow` of it (0 .. 1): grains streaking out flat over the ground
 *  from under the engine, more and further the lower it is. `t` (ms): they fly. */
function grains(dot: Dot, blow: number, t: number): void {
  if (blow > 0)
    for (let n = 0; n < 60; n++) {
      const cycle = 420 + 260 * hash(n, 1),
        at = t / cycle + hash(n, 2),
        p = at % 1,
        turn = Math.floor(at);
      if (hash(n, turn) > blow) continue;
      const a = 2 * Math.PI * hash(n, turn + 7),
        r = 5 + p * (12 + 22 * blow);
      const c = DUST[Math.min(2, Math.floor(p * 3))];
      for (let k = 0; k < (p < 0.6 ? 2 : 1); k++) dot(Math.round(FEET.x + Math.cos(a) * (r + k)), Math.round(FEET.y + Math.sin(a) * (r + k) * 0.5), c);
    }
}
/** Lander sprite `img` `up` art px over its spot (its top-left corner at (x, y), device px; `s` device px to an art
 *  pixel), up the oblique view's up and to the right: `fade` of it; its shadow (the sprite's own) on the ground east of
 *  it, as the light is from the west, darker as it closes in; `dust` drawn between. On the ground (up 0, fade 1, no
 *  dust) just as the sprite stands. The Moon's landers and Mars' (marsbaseart.ts). */
export function drawAloft(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  s: number,
  up: number,
  fade: number,
  dust?: () => void,
): void {
  const { craft, shadow } = partsOf(img);
  const w = img.naturalWidth * s,
    h = img.naturalHeight * s;
  g.imageSmoothingEnabled = false;
  g.globalAlpha = fade * (0.35 + 0.65 * Math.max(0, 1 - up / HIGH_PX) ** 2);
  g.drawImage(shadow, x + Math.round(up * 0.6 * s), y, w, h);
  g.globalAlpha = 1;
  dust?.();
  g.globalAlpha = fade;
  g.drawImage(craft, x + up * s, y - up * s, w, h);
  g.globalAlpha = 1;
}
