// Capsules at sea on the flat map (shared/src/splash.ts): after a splashdown the capsule floats where it came down,
// upright as a real one floats (its heat shield down under the water, its cone up), the water lapping round it and
// ripples spreading, its recovery light blinking on top, while a recovery ship comes over to pick it up. Seen from a
// little above, as the ships and planes on the map are, in the Micropolis colours and whole art pixels at the map's
// scale (shrunk, as the tiles are, a step further out).
import { FLOAT_MS, floating, type SplashInfo } from '@globalcity/shared';

/** The ship sets out from this far (tiles) and is beside the capsule by this share of its time afloat. */
const SHIP_FROM_TILES = 14,
  SHIP_THERE = 0.7;

/** The capsules the server says are down at sea, and its clock. */
export class SplashLayer {
  private list: readonly SplashInfo[] = [];
  private offset = 0;
  set(list: readonly SplashInfo[], serverOffset: number): void {
    this.list = list;
    this.offset = serverOffset;
  }
  /** Those floating now, each with how long it has floated (ms). */
  afloat(): { s: SplashInfo; age: number }[] {
    const now = Date.now() + this.offset;
    return this.list.filter((s) => floating(s, now)).map((s) => ({ s, age: now - s.at }));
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
  SHADE = '#4c4cc0';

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

/** The scene drawn once at an art pixel a device px, to shrink when an art pixel is smaller (zoomed out a step). */
let small: HTMLCanvasElement | null = null;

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
  if (art >= 1) drawCapsule(g, x, y, Math.round(art), age);
  else {
    // (as the map's tiles and the ship are: drawn whole, then shrunk)
    const R = 24;
    small ??= document.createElement('canvas');
    small.width = small.height = 2 * R;
    const sg = small.getContext('2d');
    if (sg) {
      drawCapsule(sg, R, R, 1, age);
      g.imageSmoothingEnabled = false;
      g.drawImage(small, Math.round(x - R * art), Math.round(y - R * art), Math.round(2 * R * art), Math.round(2 * R * art));
    }
  }
  // the recovery ship, steaming over from the open sea and stopping alongside
  const s = Math.min(1, k / SHIP_THERE),
    e = 1 - (1 - s) * (1 - s);
  const d = SHIP_FROM_TILES * (1 - e) + 2.5;
  ship(x + d * 16 * art * 0.8, y - d * 16 * art * 0.6, -0.8, 0.6);
}

/** The capsule, its splash and the ripples round it at (x, y) (device px), `px` device px an art pixel. */
function drawCapsule(g: CanvasRenderingContext2D, x: number, y: number, px: number, age: number): void {
  const dot = (ax: number, ay: number, c: string): void => {
    g.fillStyle = c;
    g.fillRect(Math.round(x + ax * px), Math.round(y + ay * px), px, px);
  };
  const pic = (rows: readonly string[], at: { x: number; y: number }): void =>
    rows.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && dot(i - at.x, j - at.y, COLOURS[ch])));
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
  pic(CAPSULE, CAPSULE_AT);
  pic(SPLASH[Math.floor(age / 700) % 2], SPLASH_AT);
  // the recovery light on its top, flashing
  if (age % 1500 < 250) dot(0, -CAPSULE_AT.y - 1, LIT);
}
