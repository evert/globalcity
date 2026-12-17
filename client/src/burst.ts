// A launch that fails (docs/rockets.md), on the flat map and in the space view alike, at the same place and time: where
// the rocket was, a flash, a puff of fire that turns to smoke, and its pieces falling away, the first of them smoking,
// till they are too small to see. In the rocket's own pixels and colours, a few seconds in all.
import { BURST_MS } from '@globalcity/shared';
import { hash, puffSprite } from './rockets.ts';

/** The fire's colours as it cools, the last of it gone by FIRE_MS; the smoke it leaves by SMOKE_MS. */
const FIRE = ['#ffffff', '#ffff00', '#ffbf00', '#ff7f00', '#cc3f00'],
  FIRE_MS = 800,
  SMOKE_MS = 3400;
const PUFFS = 8,
  PIECES = 11;
/** What the rocket was made of: a piece's colour and its size (art px). */
const PARTS = [
  ['#ffffff', 5, 3],
  ['#bfbfbf', 4, 3],
  ['#ffffff', 3, 2],
  ['#3f3f3f', 3, 3],
  ['#ff7f00', 3, 2],
  ['#7f7f7f', 2, 2],
] as const;
/** A piece flies off this fast (art px a second), slowed by the air in DRAG_S, and falls ever faster. */
const SPEED = 34,
  DRAG_S = 1.1,
  FALL = 5.5;

type Piece = { x: number; y: number };
/** Piece `n` of burst `seed`, `s` seconds on: art px from where the rocket was (y down). `angle`: the way it was going. */
function pieceAt(seed: number, n: number, s: number, angle: number): Piece {
  const a = (n / PIECES) * Math.PI * 2 + hash(seed, n) * 0.5,
    v = SPEED * (0.35 + 0.65 * hash(seed, n + 40)),
    out = DRAG_S * (1 - Math.exp(-s / DRAG_S));
  return {
    x: (Math.cos(a) * v + Math.cos(angle) * SPEED * 0.45) * out,
    y: (Math.sin(a) * v * 0.8 - Math.sin(angle) * SPEED * 0.45) * out + (FALL * s * s) / 2,
  };
}

/** Burst `key` at (x, y) (device px), `t` ms on, `s` device px to an art pixel; `angle`: the way the rocket was going on the
 *  screen (radians, counter-clockwise from the right). False once there is nothing left of it. */
export function drawBurst(g: CanvasRenderingContext2D, key: string, x: number, y: number, s: number, t: number, angle: number, night: boolean): boolean {
  if (t < 0 || t >= BURST_MS) return false;
  let seed = 0;
  for (let i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) | 0;
  g.imageSmoothingEnabled = false;
  const dot = (ax: number, ay: number, w: number, h: number, c: string): void => {
    g.fillStyle = c;
    g.fillRect(Math.round(x + Math.round(ax) * s), Math.round(y + Math.round(ay) * s), Math.ceil(w * s), Math.ceil(h * s));
  };
  const puffs: [number, number, number, number][] = [];
  const left = 1 - t / BURST_MS;
  // the pieces' own smoke, the first seconds of their way
  for (let n = 0; n < PIECES; n += 2)
    for (let at = 120; at < Math.min(t, 1700); at += 130) {
      const r = Math.round(2.6 * (1 - (t - at) / 1100));
      if (r < 1 || t - at > 1100) continue;
      const p = pieceAt(seed, n, at / 1000, angle);
      puffs.push([p.x, p.y, r, n + at]);
    }
  // the rocket's: out fast, then hanging there, thinner and thinner
  for (let n = 0; n < PUFFS; n++) {
    const a = hash(seed, n + 80) * Math.PI * 2,
      out = (n ? 4 + 7 * hash(seed, n + 90) : 0) * (1 - Math.exp(-t / 260));
    const k = t / (SMOKE_MS * (0.6 + 0.4 * hash(seed, n + 60)));
    const r = Math.round((4 + 4 * hash(seed, n + 70)) * Math.min(1, 0.4 + t / 350) * Math.sqrt(Math.max(0, 1 - k)));
    if (r > 0) puffs.push([Math.cos(a) * out, Math.sin(a) * out * 0.8 - t / 900, r, n]);
  }
  const sprites = puffs.map(([px, py, r, n]) => {
    const sp = puffSprite(r, n % 4, night);
    return [sp, Math.round(x + (Math.round(px) - sp.half) * s), Math.round(y + (Math.round(py) - sp.half) * s)] as const;
  });
  for (const [sp, px, py] of sprites) g.drawImage(sp.outline, px, py, sp.outline.width * s, sp.outline.height * s);
  for (const [sp, px, py] of sprites) g.drawImage(sp.fill, px, py, sp.fill.width * s, sp.fill.height * s);
  // the pieces: tumbling, smaller as they get further down
  for (let n = 0; n < PIECES; n++) {
    const life = left - 0.3 * hash(seed, n + 20);
    if (life <= 0) continue;
    const [c, w, h] = PARTS[n % PARTS.length],
      p = pieceAt(seed, n, t / 1000, angle),
      over = Math.floor(t / (140 + 90 * hash(seed, n + 30))) % 2 === 0,
      k = Math.min(1, 0.25 + 1.5 * life);
    const pw = Math.max(1, Math.round((over ? w : h) * k)),
      ph = Math.max(1, Math.round((over ? h : w) * k));
    if (pw > 1) dot(p.x - pw / 2 - 1, p.y - ph / 2 - 1, pw + 2, ph + 2, '#000000');
    dot(p.x - pw / 2, p.y - ph / 2, pw, ph, c);
  }
  // the fire: whole discs of pixels, the hottest in the middle and gone last
  if (t < FIRE_MS) {
    const k = t / FIRE_MS,
      big = 11 * Math.min(1, 0.5 + t / 160) * (1 - k * k);
    for (let ring = FIRE.length - 1; ring >= 0; ring--) {
      const r = Math.round(big * ((ring + 1) / FIRE.length) - k * 3 * (FIRE.length - 1 - ring) * 0.6);
      for (let dy = -r; dy <= r && r > 0; dy++) {
        const half = Math.round(Math.sqrt(r * r + r * 0.8 - dy * dy) - hash(dy + seed, ring + Math.floor(t / 70)) * 1.6);
        if (half >= 0) dot(-half, dy, 2 * half + 1, 1, FIRE[ring]);
      }
    }
  }
  return true;
}
