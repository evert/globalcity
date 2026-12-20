// A rover coming down on Mars' map, as everyone watching there sees it (MarsRoverInfo.landed, ROVER_LANDING_MS), after
// Spirit and Opportunity: the air is thin, so the parachute only slows it; the lander is let down on its bridle, its
// airbags blow up, the backshell's rockets fire a few metres up and the bridle is cut. The ball drops, bounces and
// rolls on, throwing up dust each time; the bags let out their air, the petals open, and the rover stands on them.
// The sprites (art/prototype/mars/landing.py) stand upright; the shadows close in from the east. Drawn by marsmap.ts
// only while it is in view, from the cached strip, with nothing made anew each frame; marsmap.ts draws the rover
// itself once it is out (REVEAL_MS on). Its heat shield, under the packed lander, lets go early and falls away to
// where it crashes, far off (marsground.ts heatShieldAt), and lies there (art/prototype/mars/heatshield.py).
import { ROVER_LANDING_MS, SHIELD_DROP_MS, SHIELD_FALL_MS } from '@globalcity/shared';
import type { RoverView } from './rovers.ts';

/** The strip's name among custom.ts' images: /assets/buildings/mars-landing.png. */
export const LANDING_IMAGE = 'mars-landing';
/** The heat shield's (heatshield.py): /assets/buildings/mars-shield.png, SHIELD_CELL art px cells, falling and down,
 *  each standing on its SHIELD_ANCHOR. */
export const SHIELD_IMAGE = 'mars-shield';
const SHIELD_CELL = 16,
  SHIELD_AX = 8,
  SHIELD_AY = 12;
/** Its cells (landing.py FRAMES), each CELL art px square, and the point of each that is on the ground (ANCHOR), or for
 *  the chute the bridle's knot. */
const CELL = 24,
  ANCHOR_X = 12,
  ANCHOR_Y = 21,
  KNOT_Y = 17;
const CHUTE = 0,
  FIRE = 1,
  PACKED = 3,
  BALL = 4,
  SQUASH = 7,
  SAG = 8,
  FLAT = 10,
  PETALS = 11;
/** How tall the hanging ones are (art px), from the top of their cell's drawing to ANCHOR: packed, the three balls. */
const TALL = [5, 8, 12, 16];
/** The ground under the rover, art px below its tile's middle (the bottom of MARS_ROVER's wheels). */
const GROUND_Y = 3;

/** Its timetable (ms into the landing, which ends ROVER_LANDING_MS after it starts): the bridle let down, the bags
 *  blown up, the rockets, the cut; the ball's bounces; the bags let down, the petals; the rover out. */
const LOWER_AT = 5_000,
  LOWER_MS = 3_000,
  INFLATE_AT = 9_000,
  INFLATE_MS = 1_000,
  FIRE_AT = 14_500,
  CUT_AT = 16_500,
  SAG_AT = 21_000,
  SAG_MS = 1_200,
  PETALS_AT = 24_600,
  PETALS_MS = 1_600;
export const REVEAL_MS = 27_400;
/** The petals and the last dust show this long after (ms). */
export const AFTER_MS = 3_000;
/** From high up, under the chute (the knot, art px over the ground), to where the rockets stop it; the bridle. */
const HIGH_PX = 170,
  STOP_PX = 36,
  BRIDLE_PX = 12;
/** The ball comes down this far west of its tile (art px) and bounces and rolls on to it. */
const WEST_PX = 9;
/** The drop from the cut, then each bounce: how long (ms) and how high (art px); then it rolls for ROLL_MS. */
const DROP_MS = 420;
const BOUNCE_MS = [1_400, 900, 560],
  BOUNCE_PX = [14, 6, 2],
  ROLL_MS = 800;
const BOUNCES_END = CUT_AT + DROP_MS + BOUNCE_MS[0] + BOUNCE_MS[1] + BOUNCE_MS[2];
/** Dust: how long a puff takes to settle (ms), and its colours (Mars' dust, light to dark). */
const DUST_MS = 2_600;
const DUST = ['#cc7f66', '#a8714f', '#8b5739'];

/** A small hash in 0..1. */
const hash = (a: number, b: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};

/** Art px to a tile. */
const ART_TILE = 16;
/** Where the camera that follows a landing down looks (crafts.ts), `t` ms into it, from the middle of its tile
 *  (tiles): at its bridle's knot under the chute, close up; once cut, down to the ground by its tile. */
export function marsLandingOffset(t: number): { x: number; y: number } {
  const knot =
    t < FIRE_AT
      ? HIGH_PX - (HIGH_PX - STOP_PX - 6) * (Math.max(0, t) / FIRE_AT)
      : t < CUT_AT
        ? STOP_PX + 6 * (1 - Math.min(1, (t - FIRE_AT) / (CUT_AT - FIRE_AT - 400))) ** 2
        : STOP_PX * (1 - ease((t - CUT_AT) / 1_500));
  return { x: (-WEST_PX * (1 - ease((t - CUT_AT) / 3_000))) / ART_TILE, y: (GROUND_Y - knot) / ART_TILE };
}
const ease = (k: number): number => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

/** ms into a rover's landing at `now` (server ms; below 0: to come, as pages hear of it a little early); Infinity when
 *  there is none, or it is over (LANDING_SHOWN_MS on). */
export function landingAge(landed: number | undefined, now: number): number {
  return landed === undefined ? Infinity : now - landed + ROVER_LANDING_MS;
}
export const LANDING_SHOWN_MS = ROVER_LANDING_MS + AFTER_MS;

/** Whether a landing on tile (x, y) can show in view: the chute high above it, its shadow far east. */
export const landingInView = (x: number, y: number, v: RoverView): boolean =>
  x > v.x0 - 8 && x < v.x1 + 3 && y > v.y0 - 3 && y < v.y1 + HIGH_PX / 16 + 3;

/** The canvas: where the art pixel (ax, ay) from the ground point goes, with ox, oy its device px (whole). */
let ox = 0,
  oy = 0,
  u = 1;
const X = (ax: number): number => ox + Math.round(ax * u);
const Y = (ay: number): number => oy + Math.round(ay * u);

/** Cell `f` of the strip, its ANCHOR (or knot) at art px (ax, ay) from the ground point. */
function cell(g: CanvasRenderingContext2D, strip: CanvasImageSource, f: number, ax: number, ay: number, knot = false): void {
  const left = X(ax - ANCHOR_X),
    top = Y(ay - (knot ? KNOT_Y : ANCHOR_Y));
  g.drawImage(strip, f * CELL, 0, CELL, CELL, left, top, X(ax - ANCHOR_X + CELL) - left, Y(ay - (knot ? KNOT_Y : ANCHOR_Y) + CELL) - top);
}
/** A shadow on the ground: an oval rx x ry art px round (cx, cy). */
function shadow(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, alpha: number): void {
  if (alpha <= 0.02) return;
  g.globalAlpha = alpha;
  g.fillStyle = '#000000';
  for (let j = -ry; j <= ry; j++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.3)) ** 2)));
    g.fillRect(X(cx - w), Y(cy + j), X(cx + w + 1) - X(cx - w), Math.max(1, Y(cy + j + 1) - Y(cy + j)));
  }
  g.globalAlpha = 1;
}
/** Dust thrown up at (cx, 0) `age` ms ago: puffs rolling out low, thinning as they settle; `much` 0..1. */
function puff(g: CanvasRenderingContext2D, cx: number, age: number, much: number, seed: number): void {
  if (age < 0 || age > DUST_MS) return;
  const k = age / DUST_MS,
    p = Math.max(1, Math.ceil(u));
  for (let i = 0; i < 22 * much; i++) {
    const a = 2 * Math.PI * hash(i, seed),
      far = 3 + (3 + 10 * much * hash(i, seed + 3)) * (1 - (1 - k) ** 3),
      r = Math.round(1 + 1.6 * hash(i, seed + 5) * Math.min(1, k * 4 + 0.3)),
      px = Math.round(cx + Math.cos(a) * far),
      py = Math.round(Math.sin(a) * far * 0.45 - 3 * hash(i, seed + 9) * Math.sin(Math.PI * k));
    g.fillStyle = DUST[Math.floor(hash(i, seed + 7) * 3)];
    for (let j = -r; j <= r; j++)
      for (let q = -r; q <= r; q++) if (j * j + q * q <= r * r + 0.5 && hash(i * 31 + j, q + seed) > k * (0.7 + 0.5 * hash(i, seed + 11))) g.fillRect(X(px + q), Y(py + j), p, p);
  }
}

/** Where the ball is after the cut, `s` ms on: art px east of the ground point and up off the ground, and the last
 *  impact's time and how hard (0..1), in `ball`. */
const ball = { x: 0, up: 0, hitAt: -1, hard: 0 };
function bounce(s: number): void {
  const all = BOUNCES_END - CUT_AT + ROLL_MS;
  ball.x = -WEST_PX * (1 - Math.min(1, s / all) ** 0.8);
  ball.hitAt = -1;
  ball.hard = 0;
  if (s < DROP_MS) {
    const k = s / DROP_MS;
    ball.up = (STOP_PX - BRIDLE_PX - TALL[3]) * (1 - k * k);
    return;
  }
  let t = s - DROP_MS,
    hit = DROP_MS;
  ball.up = 0;
  ball.hitAt = hit;
  ball.hard = 1;
  for (let i = 0; i < BOUNCE_MS.length; i++) {
    if (t < BOUNCE_MS[i]) {
      const k = t / BOUNCE_MS[i];
      ball.up = 4 * BOUNCE_PX[i] * k * (1 - k);
      return;
    }
    t -= BOUNCE_MS[i];
    hit += BOUNCE_MS[i];
    ball.hitAt = hit;
    ball.hard = BOUNCE_PX[i] / BOUNCE_PX[0];
  }
}

/** The landing `t` ms in, on the tile whose middle is (x, y) (tiles), close up (the map's tiles drawn) or from far out.
 *  `u`: device px to an art pixel. Returns ms till its next frame. */
export function drawMarsLanding(
  g: CanvasRenderingContext2D,
  v: RoverView,
  close: boolean,
  x: number,
  y: number,
  t: number,
  artPx: number,
  strip: CanvasImageSource | null,
  seed: number,
): number {
  if (!close || !strip) return drawFar(g, v, x, y, t, artPx);
  u = artPx;
  ox = Math.round(v.dx(x));
  oy = Math.round(v.dy(y) + GROUND_Y * u);
  g.imageSmoothingEnabled = false;
  if (t < CUT_AT) {
    // under the chute: down at its pace, swaying; slowed hard as the rockets fire
    const knot =
      t < FIRE_AT
        ? HIGH_PX - (HIGH_PX - STOP_PX - 6) * (t / FIRE_AT)
        : STOP_PX + 6 * (1 - Math.min(1, (t - FIRE_AT) / (CUT_AT - FIRE_AT - 400))) ** 2;
    const sway = knot > STOP_PX + 8 ? Math.round(Math.sin(t / 900)) : 0,
      cx = -WEST_PX + sway;
    const bridle = t < LOWER_AT ? 0 : BRIDLE_PX * Math.min(1, (t - LOWER_AT) / LOWER_MS),
      f = t < INFLATE_AT ? PACKED : BALL + Math.min(2, Math.floor((t - INFLATE_AT) / (INFLATE_MS / 3))),
      tall = TALL[f - PACKED],
      low = knot - bridle - tall;
    const near = 1 - knot / HIGH_PX;
    shadow(g, cx + Math.round(knot * 0.5), 0, 7, 2, 0.12 + 0.2 * near * near);
    shadow(g, cx + Math.round(low * 0.5), 0, Math.max(2, Math.round(tall / 2)), 1, 0.1 + 0.25 * near * near);
    // (the bridle, from the knot to the top of the lander)
    if (bridle >= 1) {
      g.fillStyle = '#7f7f7f';
      g.fillRect(X(cx), Y(-knot), Math.max(1, Math.round(u)), Math.max(1, Y(-knot + bridle) - Y(-knot)));
    }
    cell(g, strip, f, cx, -low);
    const firing = t >= FIRE_AT;
    cell(g, strip, firing ? FIRE + (Math.floor(t / 90) % 2) : CHUTE, cx, -knot, true);
    if (firing) puff(g, cx, t - FIRE_AT, 0.45, seed + 101);
    return 40;
  }
  // the backshell and chute away, up and east, its rockets still burning a moment
  const away = t - CUT_AT;
  if (away < 3_000) {
    const k = away / 3_000;
    g.globalAlpha = 1 - k;
    cell(g, strip, away < 900 ? FIRE + (Math.floor(t / 90) % 2) : CHUTE, -WEST_PX + Math.round(60 * k * k + 10 * k), -STOP_PX - Math.round(26 * k), true);
    g.globalAlpha = 1;
  }
  if (t < SAG_AT) {
    // the ball: dropped, bouncing, rolling on to its spot
    bounce(away);
    const bx = Math.round(ball.x),
      up = Math.round(ball.up);
    shadow(g, bx + 2 + Math.round(up * 0.5), 0, 6, 1, 0.3 - Math.min(0.15, up / 80));
    for (let i = 0; i < 4; i++) {
      // (each impact's dust: the drop's, then each bounce's)
      let at = DROP_MS;
      for (let j = 0; j < i; j++) at += BOUNCE_MS[j];
      const hard = i === 0 ? 1 : BOUNCE_PX[i - 1] / BOUNCE_PX[0] + 0.2;
      const xAt = -WEST_PX * (1 - Math.min(1, at / (BOUNCES_END - CUT_AT + ROLL_MS)) ** 0.8);
      puff(g, Math.round(xAt), away - at, Math.min(1, hard), seed + i * 17);
    }
    const squashed = ball.hitAt >= 0 && away - ball.hitAt < 140 * ball.hard && up === 0;
    cell(g, strip, squashed ? SQUASH : BALL + 2, bx, -up);
    return 40;
  }
  // on its spot: the bags let down, the petals open, the rover out (marsmap.ts draws it on top)
  const f =
    t < SAG_AT + 2 * SAG_MS
      ? SAG + Math.floor((t - SAG_AT) / SAG_MS)
      : t < PETALS_AT
        ? FLAT
        : t < PETALS_AT + PETALS_MS
          ? PETALS
          : PETALS + 1;
  const fade = t < ROVER_LANDING_MS ? 1 : 1 - (t - ROVER_LANDING_MS) / AFTER_MS;
  g.globalAlpha = fade;
  shadow(g, 2, 0, f >= PETALS ? 11 : 8, 1, 0.25);
  g.globalAlpha = fade;
  cell(g, strip, f, 0, 0);
  g.globalAlpha = 1;
  // (the last bounce's dust still settling)
  const last = DROP_MS + BOUNCE_MS[0] + BOUNCE_MS[1];
  puff(g, -Math.round(WEST_PX * (1 - Math.min(1, last / (BOUNCES_END - CUT_AT + ROLL_MS)) ** 0.8)), away - last, 0.4, seed + 51);
  return t < REVEAL_MS ? 80 : 120;
}

/** From far out: the ball the size of a rover's dot (marsmap.ts), white, under its chute a white and orange bar, coming
 *  down over its spot, then bouncing; the dot itself once the rover is out. */
function drawFar(g: CanvasRenderingContext2D, v: RoverView, x: number, y: number, t: number, artPx: number): number {
  if (t >= REVEAL_MS) return Infinity;
  drawMarsFar(g, Math.round(v.dx(x)), Math.round(v.dy(y)), t, Math.max(3, Math.round(3 * Math.max(1, artPx * 4))));
  return 80;
}
/** The landing `t` ms in from far out, over the ground point (cx, cy) (device px), its ball `s` device px across a half:
 *  as drawFar has it (the space view draws it so too, as the map takes over: globe.ts). */
export function drawMarsFar(g: CanvasRenderingContext2D, cx: number, cy: number, t: number, s: number): void {
  if (t >= REVEAL_MS) return;
  let up = 0;
  if (t < CUT_AT) {
    up = Math.round(s * (0.5 + 5 * (1 - t / CUT_AT)));
    const top = cy - up - s - Math.round(1.6 * s),
      h = Math.max(2, Math.round(s * 0.6));
    g.fillStyle = '#1b1009';
    g.fillRect(cx - Math.round(1.5 * s) - 1, top - 1, 3 * s + 2, h + 2);
    g.fillStyle = '#ffffff';
    g.fillRect(cx - Math.round(1.5 * s), top, Math.round(1.5 * s), h);
    g.fillStyle = '#ff7f00';
    g.fillRect(cx, top, 3 * s - Math.round(1.5 * s), h);
    g.fillStyle = '#bfbfbf';
    g.fillRect(cx, top + h, 1, cy - up - s - top - h);
  } else if (t < SAG_AT) {
    bounce(t - CUT_AT);
    up = Math.round((ball.up * s) / 6);
  }
  g.fillStyle = '#1b1009';
  g.fillRect(cx - s - 1, cy - up - s - 1, 2 * s + 2, 2 * s + 2);
  g.fillStyle = t < SAG_AT ? '#ffffff' : '#bfbfbf';
  g.fillRect(cx - s, cy - up - s, 2 * s, 2 * s);
}

/** A heat shield lying where it fell, on the tile whose middle is (x, y). */
export function drawShield(g: CanvasRenderingContext2D, v: RoverView, img: CanvasImageSource, x: number, y: number, artPx: number): void {
  shieldCell(g, img, 1, Math.round(v.dx(x)), Math.round(v.dy(y) + GROUND_Y * artPx), artPx);
}
function shieldCell(g: CanvasRenderingContext2D, img: CanvasImageSource, f: number, gx: number, gy: number, artPx: number): void {
  const left = gx - Math.round(SHIELD_AX * artPx),
    top = gy - Math.round(SHIELD_AY * artPx);
  g.imageSmoothingEnabled = false;
  g.drawImage(img, f * SHIELD_CELL, 0, SHIELD_CELL, SHIELD_CELL, left, top, Math.round(SHIELD_CELL * artPx), Math.round(SHIELD_CELL * artPx));
}

/** A landing's heat shield `t` ms into it, the landing on the tile whose middle is (x, y), the shield falling to (sx,
 *  sy) (tiles; as near the view as the map's wrap allows): under the packed lander till SHIELD_DROP_MS, then dropping
 *  away and streaking off to its spot over SHIELD_FALL_MS, the dust it throws up there settling. Drawn before the
 *  landing (which hangs over it). Returns ms till its next frame (Infinity: over). */
export function drawShieldFall(
  g: CanvasRenderingContext2D,
  v: RoverView,
  close: boolean,
  x: number,
  y: number,
  sx: number,
  sy: number,
  t: number,
  artPx: number,
  img: CanvasImageSource | null,
): number {
  const hit = SHIELD_DROP_MS + SHIELD_FALL_MS;
  if (t < 0 || t > hit + DUST_MS) return Infinity;
  // (where it lets go: under the packed lander, as drawMarsLanding hangs it, art px from the landing's ground point)
  const hangAt = (s: number): { ax: number; up: number } => {
    const knot = HIGH_PX - (HIGH_PX - STOP_PX - 6) * (s / FIRE_AT);
    return { ax: -WEST_PX + Math.round(Math.sin(s / 900)), up: knot - TALL[0] - 3 };
  };
  const gx0 = v.dx(x),
    gy0 = v.dy(y) + GROUND_Y * artPx,
    gx1 = v.dx(sx),
    gy1 = v.dy(sy) + GROUND_Y * artPx;
  if (!close) {
    // (far out: a grey dot off to its spot, a faint streak behind it)
    if (t < SHIELD_DROP_MS || t > hit) return t < SHIELD_DROP_MS ? SHIELD_DROP_MS - t : Infinity;
    const k = (t - SHIELD_DROP_MS) / SHIELD_FALL_MS,
      s = Math.max(2, Math.round(2 * Math.max(1, artPx * 4)));
    const px = Math.round(gx0 + (gx1 - gx0) * k),
      py = Math.round(gy0 + (gy1 - gy0) * k - 6 * s * (1 - k * k));
    g.globalAlpha = 0.5;
    g.strokeStyle = '#bfbfbf';
    g.lineWidth = Math.max(1, Math.round(s / 2));
    g.beginPath();
    const k0 = Math.max(0, k - 0.12);
    g.moveTo(Math.round(gx0 + (gx1 - gx0) * k0), Math.round(gy0 + (gy1 - gy0) * k0 - 6 * s * (1 - k0 * k0)));
    g.lineTo(px, py);
    g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = '#1b1009';
    g.fillRect(px - s - 1, py - s - 1, 2 * s + 2, 2 * s + 2);
    g.fillStyle = '#997f4c';
    g.fillRect(px - s, py - s, 2 * s, 2 * s);
    return 40;
  }
  if (!img) return 200;
  u = artPx;
  if (t < SHIELD_DROP_MS) {
    const h = hangAt(t);
    shieldCell(g, img, 0, Math.round(gx0 + h.ax * u), Math.round(gy0 - h.up * u), u);
    return 40;
  }
  if (t < hit) {
    // dropping: its ground point slides off to the spot as it falls, faster and faster, a streak of dots behind
    const h = hangAt(SHIELD_DROP_MS),
      sgx = gx0 + h.ax * u;
    const at = (k: number): [number, number] => [sgx + (gx1 - sgx) * k ** 1.5, gy0 + (gy1 - gy0) * k ** 1.5 - h.up * u * (1 - k * k)];
    const k = (t - SHIELD_DROP_MS) / SHIELD_FALL_MS;
    // (in whole art pixels, thinning out behind it)
    const p = Math.max(1, Math.round(u));
    g.fillStyle = '#ffffff';
    for (let i = 1; i <= 16; i++) {
      if (k - i * 0.016 < 0) break;
      const [ax, ay] = at(k - i * 0.016);
      g.globalAlpha = 0.65 * (1 - i / 17);
      g.fillRect(Math.round(ax - p / 2), Math.round(ay - p / 2), p, p);
    }
    g.globalAlpha = 1;
    const [px, py] = at(k);
    shieldCell(g, img, 0, Math.round(px), Math.round(py), u);
    return 40;
  }
  // down: the dust it threw up where it hit (the shield itself is the map's, marsmap.ts)
  ox = Math.round(gx1);
  oy = Math.round(gy1);
  puff(g, 0, t - hit, 0.6, Math.round(sx * 13 + sy));
  return 60;
}
