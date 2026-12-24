// An asteroid (docs/asteroid.md) on the flat map: while it is on its way, a ring round what it will hit; the last
// seconds, the rock burning up as it comes down out of the north-east; then the blast, whose dust hides the ground
// changing under it. In art pixels and the smoke of the rockets. Nothing is drawn, nor any time spent, without one.
import { IMPACT, TILE_PX, type AsteroidInfo } from '@globalcity/shared';
import { hash, puffSprite } from './rockets.ts';
import { versioned } from './assets.ts';

/** It is seen coming down this long, and its blast this long (ms). */
export const FALL_MS = 7000;
export const BLAST_MS = 9000;
const FIRE = ['#cc3f00', '#ff7f00', '#ffbf00', '#ffff00', '#ffffff'];
/** asteroid.png: the rock turning once, a frame a cell (art/prototype/terrain/crater.py) */
const CELL = 32,
  FRAMES = 12;
let img: HTMLImageElement | null = null;
/** The rock at (x, y) (its middle, device px), `s` device px to an art pixel, as it has turned at `ms`. */
export function drawRock(g: CanvasRenderingContext2D, x: number, y: number, s: number, ms: number, turnMs = 9000): void {
  img ??= Object.assign(new Image(), { src: versioned('/assets/asteroid.png') });
  if (!img.complete || !img.naturalWidth) return;
  const f = ((Math.floor((ms / turnMs) * FRAMES) % FRAMES) + FRAMES) % FRAMES;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, f * CELL, 0, CELL, CELL, Math.round(x - (CELL / 2) * s), Math.round(y - (CELL / 2) * s), CELL * s, CELL * s);
}

/** Is it seen falling, or its blast, at `now` (the server's clock)? */
export const asteroidMoves = (a: AsteroidInfo | null, now: number): boolean =>
  !!a && a.end !== 'missed' && now > a.hitsAt - FALL_MS && now < a.hitsAt + BLAST_MS;

/** On the flat map: where it hits is at (x, y) (device px), a tile `tile` px, an art pixel `s`. `still`: reduced motion. */
export function drawAsteroid(
  g: CanvasRenderingContext2D,
  a: AsteroidInfo,
  now: number,
  x: number,
  y: number,
  tile: number,
  s: number,
  dpr: number,
  night: boolean,
  still: boolean,
): void {
  if (a.end === 'missed') return;
  const left = a.hitsAt - now;
  if (left > 0) {
    ring(g, x, y, Math.max(IMPACT.reach * tile, 9 * dpr), dpr);
    if (left < FALL_MS && !still) fall(g, a, left, x, y, s, night);
  } else if (-left < BLAST_MS && a.end === 'hit') blast(g, a, -left, x, y, Math.max(IMPACT.reach * tile, 26 * dpr), s, night, still);
}

function ring(g: CanvasRenderingContext2D, x: number, y: number, r: number, dpr: number): void {
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,70,40,0.10)';
  g.fill();
  for (const [colour, w] of [
    ['rgba(20,6,4,0.55)', 4],
    ['#ff5a3c', 2],
  ] as const) {
    g.strokeStyle = colour;
    g.lineWidth = w * dpr;
    g.setLineDash([7 * dpr, 5 * dpr]);
    g.stroke();
  }
  g.restore();
}

type Puff = readonly [x: number, y: number, r: number, shape: number];
/** A cloud of puffs, art px round (x, y): all their outlines, then their insides. */
function cloud(g: CanvasRenderingContext2D, x: number, y: number, s: number, puffs: Puff[], night: boolean): void {
  const at = puffs.map(([px, py, r, n]) => {
    const sp = puffSprite(Math.min(9, Math.max(1, Math.round(r))), n % 4, night);
    return [sp, Math.round(x + (Math.round(px) - sp.half) * s), Math.round(y + (Math.round(py) - sp.half) * s)] as const;
  });
  g.imageSmoothingEnabled = false;
  for (const [sp, px, py] of at) g.drawImage(sp.outline, px, py, sp.outline.width * s, sp.outline.height * s);
  for (const [sp, px, py] of at) g.drawImage(sp.fill, px, py, sp.fill.width * s, sp.fill.height * s);
}

/** Down out of the north-east, `left` ms to go: its fire, the smoke it leaves. */
const FROM = { x: 0.74, y: -0.67 },
  WAY_PX = 620;
function fall(g: CanvasRenderingContext2D, a: AsteroidInfo, left: number, x: number, y: number, s: number, night: boolean): void {
  const far = (ms: number): number => WAY_PX * (ms / FALL_MS) ** 0.9;
  const at = (ms: number) => ({ x: FROM.x * far(ms), y: FROM.y * far(ms) });
  const puffs: Puff[] = [];
  for (let ms = Math.ceil(left / 70) * 70; ms < Math.min(FALL_MS, left + 2600); ms += 70) {
    const age = (ms - left) / 2600,
      p = at(ms),
      n = ms / 70;
    const r = 8 * Math.sqrt(1 - age) * Math.min(1, 0.35 + age * 3);
    puffs.push([p.x + (hash(n, 1) - 0.5) * 12 * age, p.y + (hash(n, 2) - 0.5) * 12 * age, r, n]);
  }
  cloud(g, x, y, s, puffs, night);
  const p = at(left),
    px = x + p.x * s,
    py = y + p.y * s;
  const glow = g.createRadialGradient(px, py, 0, px, py, 46 * s);
  glow.addColorStop(0, 'rgba(255,200,90,0.55)');
  glow.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = glow;
  g.fillRect(px - 46 * s, py - 46 * s, 92 * s, 92 * s);
  // the flame behind it, in blocks: cooler and thinner the further back
  const beat = Math.floor(left / 60);
  for (let i = 26; i >= 0; i--) {
    const back = i * 1.6,
      w = Math.max(1, Math.round((11 - i * 0.36) * (0.8 + 0.35 * hash(beat, i))));
    g.fillStyle = FIRE[Math.max(0, 4 - Math.floor(i / 5.5))];
    g.fillRect(
      Math.round(px + Math.round(FROM.x * back - w) * s),
      Math.round(py + Math.round(FROM.y * back - w) * s),
      Math.ceil(w * 2 * s),
      Math.ceil(w * 2 * s),
    );
  }
  drawRock(g, px, py, s, a.hitsAt - left, 1600);
}

/** `t` ms after it hit; `reach`: the blast's (device px). */
function blast(g: CanvasRenderingContext2D, a: AsteroidInfo, t: number, x: number, y: number, reach: number, s: number, night: boolean, still: boolean): void {
  // (the dust: high and thick at once, out over all it wrecks, thinning from the edge in)
  const R = reach / s, // art px
    k = t / BLAST_MS;
  const grow = 1 - Math.exp(-t / 300);
  // (enough puffs to cover it, however close up; no more than is quick to draw)
  const n = Math.min(260, Math.round((R * R) / 90)),
    big = Math.max(1, R / 105);
  const puffs: Puff[] = [];
  for (let i = 0; i < n; i++) {
    const out = Math.sqrt((i + 0.5) / n),
      ang = i * 2.399963 + hash(a.id, i) * 0.5;
    const life = 0.45 + 0.5 * (1 - out) + 0.2 * hash(i, 5);
    const left = 1 - k / life;
    if (left <= 0) continue;
    const d = (out * R * 0.92 * grow) / big;
    puffs.push([Math.cos(ang) * d, Math.sin(ang) * d - ((t / 1000) * 5 * (1 - out)) / big, 9 * Math.sqrt(left) * Math.min(1, 0.3 + t / 500), i]);
  }
  cloud(g, x, y, s * big, puffs, night);
  if (still) return;
  // the fire in the middle of it, cooling
  if (t < 1700) {
    const f = 1 - t / 1700,
      beat = Math.floor(t / 70);
    for (let i = 0; i < 70; i++) {
      const ang = hash(i, 11) * 7,
        d = Math.sqrt(hash(i, 12)) * R * 0.42 * grow,
        w = Math.max(1, Math.round((R / 12) * f * (0.5 + hash(beat, i))));
      g.fillStyle = FIRE[Math.min(4, Math.max(0, Math.floor(f * 6 - (d / R) * 5 + hash(i, beat))))];
      g.fillRect(
        Math.round(x + Math.round(Math.cos(ang) * d - w / 2) * s),
        Math.round(y + Math.round(Math.sin(ang) * d - w / 2) * s),
        Math.ceil(w * s),
        Math.ceil(w * s),
      );
    }
  }
  // the shock wave, out past it all
  if (t < 1500) {
    const u = t / 1500;
    g.strokeStyle = `rgba(255,255,255,${0.75 * (1 - u)})`;
    g.lineWidth = Math.max(1, 5 * s * (1 - u));
    g.beginPath();
    g.arc(x, y, reach * 1.9 * (1 - (1 - u) ** 2), 0, Math.PI * 2);
    g.stroke();
  }
  // the flash: over everything, a moment
  if (t < 650) {
    const flash = g.createRadialGradient(x, y, 0, x, y, reach * 2.4);
    flash.addColorStop(0, `rgba(255,255,240,${1 - t / 650})`);
    flash.addColorStop(0.45, `rgba(255,236,180,${0.8 * (1 - t / 650)})`);
    flash.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = flash;
    g.fillRect(x - reach * 2.4, y - reach * 2.4, reach * 4.8, reach * 4.8);
  }
}
