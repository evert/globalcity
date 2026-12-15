// Capsules at sea on the flat map (shared/src/splash.ts): crew coming home float down under three parachutes, the
// capsule's shadow waiting on the water; after the splashdown the parachutes sink beside it and it floats there,
// upright as a real one floats (its heat shield down under the water, its cone up), the water lapping round it and
// ripples spreading, its recovery light blinking on top, while a recovery ship comes over to pick it up. Seen from a
// little above, as the ships and planes on the map are, in the Micropolis colours and whole art pixels at the map's
// scale (shrunk, as the tiles are, a step further out).
import { FLOAT_MS, capsulesNow, nextChutes, type CapsuleNow, type FlightInfo, type SplashInfo } from '@globalcity/shared';

/** The ship sets out from this far (tiles) and is beside the capsule by this share of its time afloat. */
const SHIP_FROM_TILES = 14,
  SHIP_THERE = 0.7;

/** The capsules coming down and those the server says are down at sea, and its clock. */
export class SplashLayer {
  private list: readonly SplashInfo[] = [];
  private flights: readonly FlightInfo[] = [];
  private offset = 0;
  set(list: readonly SplashInfo[], flights: readonly FlightInfo[], serverOffset: number): void {
    this.list = list;
    this.flights = flights;
    this.offset = serverOffset;
  }
  /** Those coming down under their parachutes or floating now. */
  now(at = Date.now()): CapsuleNow[] {
    return this.list.length || this.flights.length ? capsulesNow(this.flights, this.list, at + this.offset) : [];
  }
  /** ms till the next one's parachutes open, or null. */
  nextIn(): number | null {
    const now = Date.now() + this.offset,
      at = nextChutes(this.flights, now);
    return at === null ? null : at - now;
  }
  get any(): boolean {
    return this.list.length > 0;
  }
}

// The Micropolis sprites' colours (the ship's greys and outline) and the water tiles' blue, a step lighter and darker.
const OUT = '#000000',
  LIT = '#ffffff',
  LIGHT = '#bfbfbf',
  MID = '#7f7f7f',
  DARK = '#3f3f3f',
  FOAM = '#ffffff',
  SWELL = '#9999ff',
  SHADE = '#4c4cc0',
  ORANGE = '#ff7f00',
  RUST = '#cc5a00';

/** The capsule floating upright, in the greys of the Micropolis ship, lit from the left: the docking ring round its
 *  blunt top, its windows, its cone widening down to the water, which hides its heat shield. Its waterline's middle
 *  is at CAPSULE_AT. */
const CAPSULE = [
  '......kkkkk......',
  '.....khhhhgk.....',
  '.....kdddddk.....',
  '....khwwwwggk....',
  '....khkkwwggk....',
  '...khwwwwwwggk...',
  '...khwwwwwwggk...',
  '..khwwwwwwwwgdk..',
  '..khwwwwwwwggdk..',
  '.khwwwwwwwwwggdk.',
  '.khwwwwwwwwwggdk.',
  '.khwwwwwwwwwggdk.',
];
/** The water lapping round its base, curving towards us as the round of the capsule does, the swell on the water
 *  in front and its shade on the water to the right (away from the light); two frames, the water rocking. */
const SPLASH = [
  ['f...............f', '.ff...........ffs', '...fffff.fffffss.', '..lll..llll.sss..'],
  ['f...............f', '.ff...........ffs', '...ffff.ffffffss.', '...lll.llll..sss.'],
];
const CAPSULE_AT = { x: 8, y: 11 };
const SPLASH_AT = { x: 8, y: 1 };
const COLOURS: Record<string, string> = { k: OUT, h: LIT, w: LIGHT, g: MID, d: DARK, f: FOAM, l: SWELL, s: SHADE };

/** What of it the water hides as it floats: the foot of its cone and its heat shield, seen as it comes down. */
const CAPSULE_FOOT = ['khwwwwwwwwwwwggdk', 'kdddddddddddddddk', '.kkddddddddddkkk.', '...kkkkkkkkkkk...'];

// ---- the parachutes ----
/** The capsule's parachutes open this high over the water (art px): it floats down from there, the wind carrying it
 *  this many px across for each down. */
const OPEN_PX = 224,
  WIND = 0.5;
/** They fill over this share of the way down, and sink this long after the splashdown (ms). */
const FILL = 0.12,
  SINK_MS = 5000;
/** Each parachute (Apollo's three: one behind, two in front), full: its mouth's middle from the capsule's top, its
 *  half width, height, and how far its crown leans out per px up. */
const CHUTES = [
  { x: 0, y: -22, r: 10, h: 9, lean: 0 },
  { x: -13, y: -17, r: 10, h: 9, lean: -0.35 },
  { x: 13, y: -17, r: 10, h: 9, lean: 0.35 },
] as const;
type Dot = (ax: number, ay: number, c: string) => void;

/** A canopy with its mouth's middle at (cx, cy), `r` half wide and `h` high: gores in orange and white, the east side
 *  in shade, its mouth scalloped between the lines. `sunk`: the share of it under the water (0..1), its outline first. */
function canopy(dot: Dot, cx: number, cy: number, r: number, h: number, lean: number, sunk = 0): void {
  const cells = new Map<string, string>();
  const key = (x: number, y: number): string => `${x},${y}`;
  for (let up = 0; up <= h; up++) {
    const hw = r * Math.sqrt(1 - (up / (h + 0.6)) ** 2);
    for (let i = -r - 5; i <= r + 5; i++) {
      const d = i - lean * up;
      if (Math.abs(d) > hw + 0.2) continue;
      const u = Math.asin(Math.max(-1, Math.min(1, d / (hw + 0.2)))) / (Math.PI / 2); // (round the dome: -1 west, 1 east)
      const gore = Math.min(6, Math.floor(((u + 1) / 2) * 7));
      if (up === 0 && r > 5 && Math.abs(((u + 1) / 2) * 7 - gore - 0.5) < 0.28) continue; // (the scallops)
      const shade = u > 0.42;
      cells.set(key(i, up), gore % 2 === 0 ? (shade ? RUST : ORANGE) : shade ? LIGHT : LIT);
    }
  }
  for (const [k, c] of cells) {
    const [i, up] = k.split(',').map(Number);
    const rim = !cells.has(key(i + 1, up)) || !cells.has(key(i - 1, up)) || !cells.has(key(i, up + 1)) || !cells.has(key(i, up - 1));
    const x = Math.round(cx) + i,
      y = Math.round(cy) - up;
    if (((x * 7 + y * 13 + ((x * y) % 5) * 3) & 15) / 16 >= sunk) dot(x, y, rim ? (sunk > 0 ? SHADE : OUT) : c);
  }
}
/** A line between two points, a pixel at a time. */
function cord(dot: Dot, x0: number, y0: number, x1: number, y1: number): void {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) dot(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), DARK);
}
/** The three parachutes over (x, y), the capsule's top, `full` (0..1) of the way open. */
function chutes(dot: Dot, x: number, y: number, full: number): void {
  const at = CHUTES.map((c) => ({
    x: x + c.x * (0.25 + 0.75 * full),
    y: y + c.y,
    r: Math.max(2, Math.round(c.r * (0.2 + 0.8 * full))),
    h: Math.round(c.h * (0.7 + 0.3 * full)),
    lean: c.lean * full,
  }));
  // (two cords each, so they don't run together into a dark blot at the capsule)
  for (const c of at) for (const e of [-1, 1]) cord(dot, x, y, Math.round(c.x) + e * (c.r - 1), c.y + 1);
  for (const c of at) canopy(dot, c.x, c.y, c.r, c.h, c.lean);
}
/** Cut loose at the splashdown, they come down on the water downwind of the capsule, flatten and sink. */
function sinking(dot: Dot, age: number): void {
  const t = age / SINK_MS;
  if (t >= 1) return;
  const fall = Math.min(1, t / 0.45),
    e = fall * fall;
  const gone = Math.max(0, (t - 0.5) / 0.5);
  CHUTES.forEach((c, n) => {
    const x = c.x + (30 - c.x * 0.35) * (1 - (1 - fall) ** 2),
      y = c.y - CAPSULE_AT.y - 1 + (20 + n * 3 - c.y - 14) * e;
    canopy(dot, x, y, c.r, Math.max(2, Math.round(c.h * (1 - 0.75 * e))), c.lean * (1 - e), gone);
  });
}

/** Where a capsule `down` (0..1) of the way under its parachutes is from its splashdown spot (art px): up, and across
 *  (the wind's, and its swing under them, still as it comes to the water). */
function aloft(down: number, t: number): { x: number; up: number } {
  const up = OPEN_PX * (1 - down);
  return { x: Math.round(up * WIND + Math.sin(t / 900) * 1.6 * Math.min(1, up / 40)), up: Math.round(up) };
}

/** How far a capsule `down` (0..1) of the way under its parachutes is drawn from its spot (tiles), its swing aside. */
export const capsuleOffset = (down: number): { x: number; y: number } => ({ x: (OPEN_PX * (1 - down) * WIND) / 16, y: (-OPEN_PX * (1 - down)) / 16 });

/**
 * A capsule coming down under its parachutes to (x, y) (device px: its spot's middle), `art` device px to an art pixel,
 * `down` (0..1) of the way; `t`: ms, for its swing. `followed`: from the space view, so it doesn't fade in.
 */
export function drawCapsuleDown(g: CanvasRenderingContext2D, x: number, y: number, art: number, down: number, t: number, followed = false): void {
  const at = aloft(down, t);
  // its shadow on the water, where it will come down: small and broken from high up, closing to the capsule's own
  const near = down * down;
  const shadow = (dot: Dot): void => {
    const rx = 5 + 4 * near,
      ry = 1.6 + 1.2 * near;
    for (let j = -3; j <= 3; j++)
      for (let i = -9; i <= 9; i++) if ((i / rx) ** 2 + (j / ry) ** 2 <= 1 && (near > 0.8 || (i + j) % 2 === 0)) dot(i, j + 1, SHADE);
  };
  scene(g, x, y, art, shadow);
  g.globalAlpha = followed ? 1 : Math.min(1, down / 0.04);
  scene(g, x + at.x * art, y - at.up * art, art, (dot) => {
    chutes(dot, 0, -CAPSULE_AT.y - 1, Math.min(1, down / FILL) ** 0.6);
    picture(dot, CAPSULE, CAPSULE_AT);
    // (into the water as it gets there)
    CAPSULE_FOOT.slice(0, at.up).forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && dot(i - CAPSULE_AT.x, j + 1, COLOURS[ch])));
  });
  g.globalAlpha = 1;
}

/** The scene drawn once at an art pixel a device px, to shrink when an art pixel is smaller (zoomed out a step). */
let small: HTMLCanvasElement | null = null;
/** Draw a scene round (x, y) (device px) in art pixels of `art` device px: `paint` gets a pen for one pixel, from there. */
function scene(g: CanvasRenderingContext2D, x: number, y: number, art: number, paint: (dot: Dot) => void): void {
  const pen =
    (c: CanvasRenderingContext2D, x0: number, y0: number, px: number): Dot =>
    (ax, ay, colour) => {
      c.fillStyle = colour;
      c.fillRect(Math.round(x0 + ax * px), Math.round(y0 + ay * px), px, px);
    };
  if (art >= 1) return paint(pen(g, x, y, Math.round(art)));
  // (as the map's tiles and the ship are: drawn whole, then shrunk)
  const R = 56;
  small ??= document.createElement('canvas');
  small.width = small.height = 2 * R;
  const sg = small.getContext('2d');
  if (!sg) return;
  paint(pen(sg, R, R, 1));
  g.imageSmoothingEnabled = false;
  g.drawImage(small, Math.round(x - R * art), Math.round(y - R * art), Math.round(2 * R * art), Math.round(2 * R * art));
}
const picture = (dot: Dot, rows: readonly string[], at: { x: number; y: number }): void =>
  rows.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && dot(i - at.x, j - at.y, COLOURS[ch])));

/**
 * Capsule `s` floating at (x, y) (device px: the middle of its tile), `art` device px to an art pixel (a tile is 16),
 * `age` ms afloat. `ship(x, y, vx, vy)`: draws the recovery ship there, heading (vx, vy).
 */
export function drawSplashdown(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  art: number,
  age: number,
  ship: (x: number, y: number, vx: number, vy: number) => void,
): void {
  const k = age / FLOAT_MS;
  scene(g, x, y, art, (dot) => drawCapsule(dot, age));
  // the recovery ship, steaming over from the open sea and stopping alongside
  const s = Math.min(1, k / SHIP_THERE),
    e = 1 - (1 - s) * (1 - s);
  const d = SHIP_FROM_TILES * (1 - e) + 2.5;
  ship(x + d * 16 * art * 0.8, y - d * 16 * art * 0.6, -0.8, 0.6);
}

/** The capsule, its splash and the ripples round it, and its parachutes sinking beside it at first. */
function drawCapsule(dot: Dot, age: number): void {
  // ripples spreading from it over the swell, dotted, breaking up as they spread
  for (let n = 0; n < 2; n++) {
    const p = ((age / 2400 + n / 2) % 1) * 6;
    const rx = 10 + p,
      ry = rx * 0.45;
    for (let a = 0; a < 28; a++) {
      if ((a + n) % 3 === 0 || (p > 4 && a % 2 === 0)) continue;
      const t = (a / 28) * 2 * Math.PI;
      dot(Math.round(Math.cos(t) * rx), Math.round(Math.sin(t) * ry), SWELL);
    }
  }
  sinking(dot, age);
  // the splash as it hits the water: drops thrown up round it, falling back
  if (age < 900)
    for (let n = 0; n < 14; n++) {
      const a = (n / 14) * 2 * Math.PI + 0.2,
        t = age / 900,
        v = 1 + ((n * 5) % 7) / 7;
      const up = 22 * v * t * (1 - t);
      dot(Math.round(Math.cos(a) * (7 + 9 * v * t)), Math.round(Math.sin(a) * (2 + 4 * t) - up), n % 3 ? FOAM : SWELL);
    }
  picture(dot, CAPSULE, CAPSULE_AT);
  picture(dot, SPLASH[Math.floor(age / 700) % 2], SPLASH_AT);
  // the recovery light on its top, flashing
  if (age % 1500 < 250) dot(0, -CAPSULE_AT.y - 1, LIT);
}
