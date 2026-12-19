// The rover on a rover test yard: the Moon rover's sprite (rovers.ts ROVER_IMAGE) driving the yard's course round and
// round over the art (art/prototype/mars/roveryard.py COURSE, which draws its worn tracks), an art pixel at a time:
// out of the shed's door, a scan on the marked tile, a slalom between the rocks, a scan by the flag, back to the door.
// Every page sees the same (wall clock); each yard is at its own place in the loop.

/** The course: the sprite's top left in the yard's 80x48 art pixels, how long it stands there (ms), and whether it
 *  scans while it does. Keep it as roveryard.py COURSE has it. */
const COURSE: readonly (readonly [
  x: number,
  y: number,
  stopMs: number,
  scan: boolean,
])[] = [
  [44, 19, 3000, false],
  [44, 25, 2500, true],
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
/** the sprite (rovers.ts ROVER_W x ROVER_H): facing east, then west */
const SPRITE_W = 14,
  SPRITE_H = 10;
/** an art pixel driven every STEP_MS */
const STEP_MS = 160;
/** the camera's light while it scans: on, then off */
const SCAN_BLINK_MS = 300;
/** below this many device pixels a tile the rover stands at the door (an art pixel on is less than half a pixel) */
const YARD_ROVER_MIN_TILE = 8;

type Leg = {
  x: number;
  y: number;
  dx: number;
  dy: number;
  n: number;
  stop: number;
  scan: boolean;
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
    const [x, y, stop, scan] = COURSE[i],
      [bx, by] = COURSE[(i + 1) % COURSE.length];
    const n = Math.max(Math.abs(bx - x), Math.abs(by - y));
    const leg = {
      x,
      y,
      dx: bx - x,
      dy: by - y,
      n,
      stop,
      scan,
      facing: facing(i),
      stopFacing: facing(i - 1),
      ms: stop + n * STEP_MS,
    };
    LEGS.push(leg);
    LOOP_MS += leg.ms;
  }
}

/** Where the rover is (its sprite's top left, art pixels), its frame, and its scan light: one object, reused. */
const at = { x: 0, y: 0, frame: 0, light: -1 };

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
      if (!l.scan) {
        at.light = -1;
        return l.stop - t + 5;
      }
      // (blinking: on, off)
      at.light = Math.floor(t / SCAN_BLINK_MS) % 2;
      return Math.min(SCAN_BLINK_MS - (t % SCAN_BLINK_MS), l.stop - t) + 5;
    }
    const d = t - l.stop,
      k = Math.floor(d / STEP_MS);
    at.x = l.x + Math.round((l.dx * k) / l.n);
    at.y = l.y + Math.round((l.dy * k) / l.n);
    at.frame = l.facing;
    at.light = -1;
    return STEP_MS - (d % STEP_MS) + 5;
  }
  return STEP_MS;
}

// ---- the scan: the camera lit yellow, a dotted beam from it down to the ground ahead, its dots running down. Drawn
// once per facing and blink (pictures SCAN_W wide, the sprite's left at SCAN_X in them).
const SCAN_X = 6,
  SCAN_W = SPRITE_W + 2 * SCAN_X;
const YELLOW = "#ffff00";
/** the camera, then the beam's dots ahead of it (the sprite's pixels), facing east and facing west (its mast leans
 *  up-right either way, so not a mirror) */
const LENS = [
  [11, 0],
  [6, 0],
] as const;
const BEAM = [
  [
    [12, 1],
    [13, 2],
    [14, 4],
    [15, 5],
    [16, 7],
    [17, 8],
  ],
  [
    [4, 1],
    [3, 2],
    [1, 4],
    [0, 5],
    [-2, 7],
    [-3, 8],
  ],
] as const;
const scans: HTMLCanvasElement[] = [];
function scanImage(frame: number, light: number): HTMLCanvasElement {
  const i = frame * 2 + light;
  let c = scans[i];
  if (!c) {
    c = document.createElement("canvas");
    c.width = SCAN_W;
    c.height = SPRITE_H;
    const g = c.getContext("2d")!;
    g.fillStyle = YELLOW;
    if (light === 0) g.fillRect(SCAN_X + LENS[frame][0], LENS[frame][1], 1, 1);
    BEAM[frame].forEach(([x, y], k) => {
      if (Math.floor(k / 2) % 2 === light) g.fillRect(SCAN_X + x, y, 1, 1);
    });
    scans[i] = c;
  }
  return c;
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
    at.light = -1;
  }
  // (in whole art pixels, as the yard is drawn)
  const left = Math.round(x0 + at.x * k),
    top = Math.round(y0 + at.y * k),
    w = Math.round(SPRITE_W * k),
    h = Math.round(SPRITE_H * k);
  g.drawImage(img, at.frame * SPRITE_W, 0, SPRITE_W, SPRITE_H, left, top, w, h);
  if (at.light >= 0) {
    const s = scanImage(at.frame, at.light);
    g.drawImage(
      s,
      left - Math.round(SCAN_X * k),
      top,
      Math.round(SCAN_W * k),
      h,
    );
  }
  return next;
}
