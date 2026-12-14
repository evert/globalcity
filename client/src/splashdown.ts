// Capsules at sea on the flat map (shared/src/splash.ts): after a splashdown the capsule floats where it came down,
// bobbing on the waves, its parachutes spread on the water beside it and the green dye marker spreading round it,
// while a recovery ship comes over to pick it up. Pixel art in the game's oblique view (an upright thing leans up and
// to the right), drawn in whole art pixels at the map's scale.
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

/** A cheap hash of two integers, 0..1 (the dye's ragged edge). */
const noise = (a: number, b: number): number => {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const OUT = '#1f1f1f',
  WHITE = '#ececec',
  GREY = '#a8a8a8',
  DARK = '#6b6b6b',
  WINDOW = '#4f8bd6',
  SHIELD = '#7b4b23',
  ORANGE = '#ff7f00',
  FOAM = '#d8ecff';

/** The three parachutes spread on the water, fanned out from their lines: orange and white panels, flat on the sea
 *  (top-down, as the ground is). */
const CHUTE = [
  '...kkkk.......',
  '..kowowk......',
  '.kowowowk.....',
  '.kwowowowkkk..',
  '..kowowokowok.',
  '.kkkkkkkowowok',
  'kowowokkwowowk',
  'kwowowowkowok.',
  '.kowowowkkkk..',
  '..kowowok.....',
  '...kkkkk......',
];

/** The capsule standing in the water, as everything upright leans in the oblique view (its top up and to the right),
 *  lit from the left: its heat shield's rim at the waterline, a window, and on its top the three balloons that keep
 *  it upright. Its waterline's middle is at CAPSULE_AT. */
const CAPSULE = [
  '.........kk.k.',
  '........kwwkwk',
  '.......kkkkkk.',
  '......kwwwgk..',
  '.....kwwwwggk.',
  '....kwwwwwggk.',
  '...kwwwwwwggk.',
  '..kwwbwwwwggk.',
  '.kwwwwwwwgggk.',
  'kwwwwwwwwggdk.',
  'kwwwwwwwggddk.',
  '.kwwwwgggddk..',
  '.khhhhhhhhhk..',
  '..kkkkkkkkk...',
];
const CAPSULE_AT = { x: 6, y: 12 };
const CAPSULE_COLOURS: Record<string, string> = { k: OUT, w: WHITE, g: GREY, d: DARK, b: WINDOW, h: SHIELD };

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
  // the dye marker: fluorescent green, spreading over the first minutes, fading at the end
  const r = 5 + 11 * Math.min(1, k * 3);
  g.globalAlpha = 0.45 * Math.min(1, (1 - k) * 6);
  for (let ay = -Math.ceil(r); ay <= Math.ceil(r); ay++)
    for (let ax = -Math.ceil(r); ax <= Math.ceil(r); ax++) {
      const d = Math.hypot(ax + 2, ay - 1) / r;
      if (d < 0.75 + 0.3 * noise(ax, ay)) dot(ax + 2, ay - 1, '#4fe04f');
    }
  g.globalAlpha = 1;
  // the parachutes on the water, down to the left, their lines to the capsule
  const cx = -20,
    cy = 0;
  CHUTE.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && dot(cx + i, cy + j, ch === 'k' ? OUT : ch === 'o' ? ORANGE : WHITE)));
  for (let i = 1; i < 6; i++) dot(cx + 13 + i, cy + 5 - Math.round(i * 0.5), OUT);
  // the foam ring at the waterline, the capsule bobbing in it
  const bob = Math.round(Math.sin(age / 700) * 0.6);
  for (let a = 0; a < 16; a++) {
    if ((a + Math.floor(age / 500)) % 3 === 0) continue;
    const t = (a / 16) * 2 * Math.PI;
    dot(Math.round(Math.cos(t) * 5.5), Math.round(Math.sin(t) * 5.5), FOAM);
  }
  CAPSULE.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && dot(i - CAPSULE_AT.x, j - CAPSULE_AT.y + bob, CAPSULE_COLOURS[ch])));
  // the recovery ship, steaming over from the open sea and stopping alongside
  const s = Math.min(1, k / SHIP_THERE),
    e = 1 - (1 - s) * (1 - s);
  const d = SHIP_FROM_TILES * (1 - e) + 2.5;
  ship(x + d * 16 * art * 0.8, y - d * 16 * art * 0.6, -0.8, 0.6);
}
