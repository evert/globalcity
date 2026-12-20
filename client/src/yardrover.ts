// The rover on a rover test yard: the Mars rover's sprite (marsroversprite.ts) driving the yard's course round and
// round over the art (art/prototype/mars/roveryard.py COURSE, which draws its worn tracks), an art pixel at a time:
// out of the shed's door, a drill on the marked tile, a slalom between the rocks, a drill by the flag, back to the door.
// Every page sees the same (wall clock); each yard is at its own place in the loop.
import { MARS_ROVER } from './marsroversprite.ts';

/** The course: a 14x10 sprite's top left in the yard's 80x48 art pixels (the Moon rover's, which drove it first:
 *  the Mars rover's middle goes where its middle was, COURSE_MID), how long it stands there (ms), and whether it
 *  drills while it does. Keep it as roveryard.py COURSE has it. */
const COURSE: readonly (readonly [x: number, y: number, stopMs: number, drill: boolean])[] = [
  [44, 19, 3000, false],
  [47, 25, 2500, true],
  [60, 33, 0, false],
  [48, 29, 0, false],
  [38, 34, 0, false],
  [28, 29, 0, false],
  [18, 34, 0, false],
  [11, 25, 2500, true],
  [22, 15, 0, false],
  [36, 15, 0, false],
];
const ART_W = 80;
/** the sprite: facing east, then west */
const SPRITE_W = MARS_ROVER.w,
  SPRITE_H = MARS_ROVER.h;
/** where the middle is in COURSE's 14x10 box, and so how far the sprite's top left is from the course's */
const COURSE_MID_X = 7,
  COURSE_MID_Y = 6,
  OFF_X = COURSE_MID_X - MARS_ROVER.midX,
  OFF_Y = COURSE_MID_Y - MARS_ROVER.midY;
/** an art pixel driven every STEP_MS */
const STEP_MS = 160;
/** each picture of a drill: the head two pixels down, a puff of dust, the head two pixels up */
const DRILL_STEP_MS = 200;
/** below this many device pixels a tile the rover stands at the door (an art pixel on is less than half a pixel) */
const YARD_ROVER_MIN_TILE = 8;

type Leg = {
  x: number;
  y: number;
  dx: number;
  dy: number;
  n: number;
  stop: number;
  drill: boolean;
  facing: number;
  stopFacing: number;
  ms: number;
};
const LEGS: Leg[] = [];
let LOOP_MS = 0;
{
  const facing = (i: number): number => {
    // (driving straight north or south: as it was)
    for (let k = 0; k < COURSE.length; k++) {
      const a = COURSE[(i - k + 2 * COURSE.length) % COURSE.length],
        b = COURSE[(i - k + 1 + 2 * COURSE.length) % COURSE.length];
      if (b[0] !== a[0]) return b[0] > a[0] ? 0 : 1;
    }
    return 0;
  };
  for (let i = 0; i < COURSE.length; i++) {
    const [x, y, stop, drill] = COURSE[i],
      [bx, by] = COURSE[(i + 1) % COURSE.length];
    const n = Math.max(Math.abs(bx - x), Math.abs(by - y));
    const leg = {
      x,
      y,
      dx: bx - x,
      dy: by - y,
      n,
      stop,
      drill,
      facing: facing(i),
      stopFacing: facing(i - 1),
      ms: stop + n * STEP_MS,
    };
    LEGS.push(leg);
    LOOP_MS += leg.ms;
  }
}

/** Where the rover is (its sprite's top left, art pixels), its frame, and its drill (head -1: none): one object,
 *  reused. */
const at = { x: 0, y: 0, frame: 0, head: -1, dust: -1 };

/** The rover of a yard at tile (bx, by) at `now`; returns ms till it next looks different. */
function place(bx: number, by: number, now: number): number {
  let t = (((now + (bx * 7 + by * 13) * 997) % LOOP_MS) + LOOP_MS) % LOOP_MS;
  for (const l of LEGS) {
    if (t >= l.ms) {
      t -= l.ms;
      continue;
    }
    if (t < l.stop) {
      at.x = l.x;
      at.y = l.y;
      at.frame = l.stopFacing;
      at.dust = -1;
      if (!l.drill) {
        at.head = -1;
        return l.stop - t + 5;
      }
      return drillHead(t, l.stop);
    }
    const d = t - l.stop,
      k = Math.floor(d / STEP_MS);
    at.x = l.x + Math.round((l.dx * k) / l.n);
    at.y = l.y + Math.round((l.dy * k) / l.n);
    at.frame = l.facing;
    at.head = -1;
    return STEP_MS - (d % STEP_MS) + 5;
  }
  return STEP_MS;
}

// ---- the drill: a rig at the rover's front, leaning up-right as heights do, its head running down it into the ground,
// dust kicked up at its foot while it turns, then the head back up. Drawn once per facing, head and dust (pictures
// DRILL_W wide and DRILL_H high, the sprite's top left at DRILL_X, 0 in them).
const DRILL_X = 4,
  DRILL_W = SPRITE_W + 2 * DRILL_X,
  DRILL_H = SPRITE_H + 1;
const RIG_LIT = '#bfbfbf',
  RIG_SIDE = '#7f7f7f',
  HEAD = '#000000',
  TIP = '#ff7f00',
  DUST_LIGHT = '#bfbfbf',
  DUST_DARK = '#997f4c';
/** the rig's pixels from its foot up (the sprite's pixels; the side one to the right of each), facing east and west:
 *  in front of the front wheels, under the deck's tip */
const RIG = [
  [
    [15, 9],
    [15, 8],
    [15, 7],
    [16, 6],
    [16, 5],
    [16, 4],
  ],
  [
    [-2, 9],
    [-2, 8],
    [-2, 7],
    [-1, 6],
    [-1, 5],
    [-1, 4],
  ],
] as const;
/** two puffs of dust at its foot, shown in turn, facing east and west */
const DUST = [
  [
    [
      [14, 10],
      [17, 10],
      [18, 9],
    ],
    [
      [13, 10],
      [14, 11],
      [18, 10],
      [19, 9],
    ],
  ],
  [
    [
      [-3, 10],
      [0, 10],
      [1, 9],
    ],
    [
      [-4, 10],
      [-3, 11],
      [1, 10],
      [2, 9],
    ],
  ],
] as const;
const drills: HTMLCanvasElement[] = [];
/** `head`: where the head is on the rig (0 its foot); `dust`: which puff, -1 none */
function drillImage(frame: number, head: number, dust: number): HTMLCanvasElement {
  const i = (frame * RIG[0].length + head) * 3 + dust + 1;
  let c = drills[i];
  if (!c) {
    c = document.createElement('canvas');
    c.width = DRILL_W;
    c.height = DRILL_H;
    const g = c.getContext('2d')!;
    const px = (x: number, y: number, colour: string): void => {
      g.fillStyle = colour;
      g.fillRect(DRILL_X + x, y, 1, 1);
    };
    const rig = RIG[frame];
    for (const [x, y] of rig) {
      px(x, y, RIG_LIT);
      px(x + 1, y, RIG_SIDE);
    }
    px(rig[rig.length - 1][0], rig[rig.length - 1][1] - 1, TIP);
    px(rig[head][0], rig[head][1], HEAD);
    px(rig[head][0] + 1, rig[head][1], HEAD);
    if (dust >= 0) DUST[frame][dust].forEach(([x, y], k) => px(x, y, k % 2 ? DUST_LIGHT : DUST_DARK));
    drills[i] = c;
  }
  return c;
}

/** A drill `t` ms into its `ms`: the head down the rig, dust puffs in turn while it is in, and back up (into `at`);
 *  returns ms till it next looks different. */
function drillHead(t: number, ms: number): number {
  const top = RIG[0].length - 1,
    k = Math.floor(t / DRILL_STEP_MS),
    left = Math.floor((ms - 1 - t) / DRILL_STEP_MS);
  at.dust = -1;
  if (2 * k < top) at.head = top - 2 * k;
  else if (2 * left < top) at.head = top - 2 * left;
  else {
    at.head = 0;
    at.dust = k % 2;
  }
  return Math.min(DRILL_STEP_MS - (t % DRILL_STEP_MS), ms - t) + 5;
}

/** A rover's drill, `t` ms into its `ms`, as the yard's: over the sprite drawn facing `frame` (0 east, 1 west) with
 *  its top left at (left, top), `k` device px an art pixel (Mars' map, marsmap.ts). Returns ms till it next looks
 *  different. */
export function drawDrill(g: CanvasRenderingContext2D, frame: number, t: number, ms: number, left: number, top: number, k: number): number {
  const next = drillHead(t, ms);
  g.drawImage(drillImage(frame, at.head, at.dust), left - Math.round(DRILL_X * k), top, Math.round(DRILL_W * k), Math.round(DRILL_H * k));
  return next;
}

/** Draws the rover of the yard at tile (bx, by), drawn at (x0, y0)–(x1, …) on `g`, with `img` the rover sprite.
 *  `moving`: on its course (otherwise it stands at the door). Returns ms till the next frame (Infinity: none). */
export function drawYardRover(
  g: CanvasRenderingContext2D,
  img: CanvasImageSource,
  bx: number,
  by: number,
  x0: number,
  y0: number,
  x1: number,
  now: number,
  moving: boolean,
): number {
  const k = (x1 - x0) / ART_W;
  let next = Infinity;
  if (moving && k * 16 >= YARD_ROVER_MIN_TILE) next = place(bx, by, now);
  else {
    at.x = COURSE[0][0];
    at.y = COURSE[0][1];
    at.frame = LEGS[0].stopFacing;
    at.head = -1;
  }
  // (in whole art pixels, as the yard is drawn)
  const left = Math.round(x0 + (at.x + OFF_X) * k),
    top = Math.round(y0 + (at.y + OFF_Y) * k),
    w = Math.round(SPRITE_W * k),
    h = Math.round(SPRITE_H * k);
  g.drawImage(img, at.frame * SPRITE_W, 0, SPRITE_W, SPRITE_H, left, top, w, h);
  if (at.head >= 0) g.drawImage(drillImage(at.frame, at.head, at.dust), left - Math.round(DRILL_X * k), top, Math.round(DRILL_W * k), Math.round(DRILL_H * k));
  return next;
}
