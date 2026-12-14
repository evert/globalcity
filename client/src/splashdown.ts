// Capsules at sea on the flat map (shared/src/splash.ts): after a splashdown the capsule floats where it came down,
// upright as a real one floats (its heat shield down in the water, its cone up), bobbing in a ring of foam with
// ripples spreading round it and its recovery light blinking on top, while a recovery ship comes over to pick it up.
// Seen from a little above, as the ships and planes on the map are, in whole art pixels at the map's scale.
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

const OUT = '#1f1f1f',
  WHITE = '#ececec',
  GREY = '#a8a8a8',
  DARK = '#6b6b6b',
  WINDOW = '#2f4fa8',
  FOAM = '#d8ecff',
  BEACON = '#ffffff',
  RIPPLE = '#9ad0ff';

/** The capsule floating upright, lit from the left: the docking ring round its blunt top, a window, its cone widening
 *  down to the waterline, where the round of its base curves towards us. Its waterline's middle is at CAPSULE_AT. */
const CAPSULE = [
  '......kkkkk......',
  '.....kwwwwgk.....',
  '.....kdddddk.....',
  '....kwwwwwggk....',
  '....kwkbwwggk....',
  '...kwwwwwwwggk...',
  '...kwwwwwwwggk...',
  '..kwwwwwwwwwgdk..',
  '..kwwwwwwwwggdk..',
  '.kwwwwwwwwwwggdk.',
  '.kkwwwwwwwwwgdkk.',
  '...kkwwwwwgdkk...',
  '.....kkkkkkk.....',
];
/** The foam where the water laps round its base, over the capsule's foot as it bobs down. */
const SPLASH = ['.ff...........ff.', 'lffff.......ffffl', '.llfffffffffffll.'];
const CAPSULE_AT = { x: 8, y: 11 };
const COLOURS: Record<string, string> = { k: OUT, w: WHITE, g: GREY, d: DARK, b: WINDOW, f: FOAM, l: RIPPLE };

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
  const px = Math.max(1, Math.round(art));
  const dot = (ax: number, ay: number, c: string): void => {
    g.fillStyle = c;
    g.fillRect(Math.round(x + ax * px), Math.round(y + ay * px), px, px);
  };
  const k = age / FLOAT_MS;
  // ripples spreading from it over the swell, dotted, as a ship's wake
  for (let n = 0; n < 2; n++) {
    const p = ((age / 2400 + n / 2) % 1) * 6;
    const rx = 10 + p,
      ry = rx * 0.45;
    for (let a = 0; a < 28; a++) {
      if ((a + n) % 3 === 0 || (p > 4 && a % 2 === 0)) continue; // (breaking up as they spread)
      const t = (a / 28) * 2 * Math.PI;
      dot(Math.round(Math.cos(t) * rx), Math.round(Math.sin(t) * ry), RIPPLE);
    }
  }
  // the capsule, bobbing down a pixel now and then, the foam lapping over its foot
  const bob = Math.sin(age / 700) > 0.6 ? 1 : 0;
  const pic = (rows: readonly string[], dy: number): void =>
    rows.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && dot(i - CAPSULE_AT.x, j + dy, COLOURS[ch])));
  pic(CAPSULE, bob - CAPSULE_AT.y);
  pic(SPLASH, 0);
  // the recovery light on its top, flashing
  if (age % 1500 < 250) dot(0, bob - CAPSULE_AT.y - 1, BEACON);
  // the recovery ship, steaming over from the open sea and stopping alongside
  const s = Math.min(1, k / SHIP_THERE),
    e = 1 - (1 - s) * (1 - s);
  const d = SHIP_FROM_TILES * (1 - e) + 2.5;
  ship(x + d * 16 * art * 0.8, y - d * 16 * art * 0.6, -0.8, 0.6);
}
