// The rovers on Mars' map (shared/src/marsrover.ts), as the Earth sees them: every city's rover with the tracks it
// left, the wrecks of the lost ones, and for my own its goals, and where I mean it to land. Drawn by the renderer over
// the map, only what is in view, with nothing made anew each frame. The rover is its own sprite with solar panels, upright
// (marsroversprite.ts), coming down as marslanding.ts draws it; its tracks two dark ruts, its goals small markers in
// the yard's pixel style: stakes, cones, a flag. The landings' heat shields lie where they fell (marslanding.ts).
import { MARS_W, sunAt, type Dir, type MarsGoal, type MarsGoalKind, type MarsRoverInfo, type MarsShield, type MarsWreck, type RoverStep } from '@globalcity/shared';
import type { RoverView } from './rovers.ts';
import { MARS_ROVER } from './marsroversprite.ts';
import { LANDING_SHOWN_MS, REVEAL_MS, drawMarsLanding, drawShield, drawShieldFall, landingAge, landingInView } from './marslanding.ts';
import { DRAWN_BEHIND_MS, drawnPose } from './marsprogram.ts';
import { chevron, doingOver, doingUnder, type Doing, type Dot } from './roverpaint.ts';
import { drawDrill } from './yardrover.ts';

/** The rover's frames (MARS_ROVER): facing east, then west; ROVER_W x ROVER_H art pixels. */
const { w: ROVER_W, h: ROVER_H, midX: MID_X, midY: MID_Y } = MARS_ROVER;
/** the tracks' and markers' colours (the Mars map's rust, darker; the yard's flag and cones) */
const RUT = 'rgba(58,30,18,0.55)',
  ORANGE = '#e8742c',
  WHITE = '#f4ecdc',
  DONE = '#7ccf6a',
  PHOTO = '#4f8fe8',
  SHADOW = 'rgba(0,0,0,0.35)';

/** the two ruts either side of a tile's middle (art pixels) */
const RUTS = [-3, 3] as const;
/** the landing target's corners: art pixels from the tile's top left, and their size */
const CORNERS: readonly (readonly [number, number, number, number])[] = [
  [-2, -2, 5, 1],
  [-2, -2, 1, 5],
  [13, -2, 5, 1],
  [17, -2, 1, 5],
  [-2, 17, 5, 1],
  [-2, 13, 1, 5],
  [13, 17, 5, 1],
  [17, 13, 1, 5],
];

/** What of my own is drawn: my rover's goals (done ones greyed), and the tile picked to land on. */
export interface MarsMine {
  goals: readonly MarsGoal[];
  done: Partial<Record<MarsGoalKind, number>>;
  /** the base site's tiles drilled, as seen (a bit a tile, row by row) */
  site: number;
  /** a landing spot is being picked: the night side shaded (renderer.ts) */
  shade: boolean;
  pick: { x: number; y: number } | null;
  /** the base site a landing there would have: the plot picked with it */
  plot?: { x: number; y: number; w: number; h: number } | null;
}

/** A tile's x as close to the view as the map's wrap allows (the rover near x 0 seen from x 8191). */
const near = (x: number, v: RoverView): number => {
  const mid = (v.x0 + v.x1) / 2;
  return x + Math.round((mid - x) / MARS_W) * MARS_W;
};
const inView = (x: number, y: number, v: RoverView, pad: number): boolean => x > v.x0 - pad && x < v.x1 + pad && y > v.y0 - pad && y < v.y1 + pad;

/** Draws them, each rover DRAWN_BEHIND_MS behind `now` (marsprogram.ts drawnPose); returns ms till one in view moves
 *  (0: one does now, Infinity: none will). `close`: the map's tiles are drawn (else the overview: rovers as dots, no
 *  markers). */
export function drawMars(
  g: CanvasRenderingContext2D,
  v: RoverView,
  close: boolean,
  now: number,
  rovers: readonly MarsRoverInfo[],
  wrecks: readonly MarsWreck[],
  mine: MarsMine | null,
  img: CanvasImageSource | null,
  dim: CanvasImageSource | null,
  meId: string | undefined,
  landing: CanvasImageSource | null = null,
  shields: readonly MarsShield[] = [],
  shieldImg: CanvasImageSource | null = null,
): number {
  const u = v.tile / 16;
  let next = Infinity;
  // (where each is drawn: a moment behind, through its latest steps)
  const drawnAt = now - DRAWN_BEHIND_MS;
  const poses = rovers.map((r) => (r.path?.length ? drawnPose(r.path, drawnAt) : { x: r.x, y: r.y, dir: r.dir, ahead: 0, k: 1, wait: Infinity }));
  // tracks: two ruts from tile to tile
  if (close) {
    g.strokeStyle = RUT;
    g.lineWidth = Math.max(1, Math.round(u));
    g.beginPath();
    for (let n = 0; n < rovers.length; n++) {
      // (only as far as it is drawn: none on the tiles it has yet to reach, the one it drives onto part way)
      const { ahead, k } = poses[n],
        t = rovers[n].tracks,
        end = t.length - 2 * ahead;
      for (let i = 0; i + 3 < end; i += 2) {
        const ax = near(t[i], v),
          ay = t[i + 1];
        let bx = near(t[i + 2], v);
        if (Math.abs(bx - ax) > 1) bx = ax + Math.sign(bx - ax); // (across the wrap)
        let by = t[i + 3];
        if (i + 4 === end && k < 1) {
          bx = ax + (bx - ax) * k;
          by = ay + (by - ay) * k;
        }
        if (!inView(ax, ay, v, 2)) continue;
        for (const off of RUTS) {
          const ox = ay === by ? 0 : off,
            oy = ay === by ? off : 0;
          g.moveTo(Math.round(v.dx(ax + 0.5) + ox * u), Math.round(v.dy(ay + 0.5) + oy * u));
          g.lineTo(Math.round(v.dx(bx + 0.5) + ox * u), Math.round(v.dy(by + 0.5) + oy * u));
        }
      }
    }
    g.stroke();
  }
  // the heat shields where they fell (once they have: their fall is the landing's)
  if (close && shieldImg)
    for (const q of shields) {
      const x = near(q.x, v);
      if (q.at <= now && inView(x, q.y, v, 1)) drawShield(g, v, shieldImg, x + 0.5, q.y + 0.5, u);
    }
  // my goals
  if (mine && close) {
    for (const goal of mine.goals) {
      if (goal.kind === 'air') continue;
      const gx = near(goal.x, v);
      const done = mine.done[goal.kind] !== undefined;
      // (the photo's hill a few tiles off, and the way to look at it from its place: in view on their own)
      if (goal.hill) {
        const hx = near(goal.hill.x, v);
        if (!done && (inView(gx, goal.y, v, 8) || inView(hx, goal.hill.y, v, 8))) sight(g, v, gx, goal.y, hx, goal.hill.y, u);
        if (inView(hx, goal.hill.y, v, 2)) peak(g, v, hx, goal.hill.y, u, done);
      }
      // (the crater's rim: a photo's flag, and the way in towards the crater's middle, a few tiles of it)
      if (goal.kind === 'rim' && goal.centre && !done) {
        const cx = near(goal.centre.x, v),
          k = Math.min(1, 4 / Math.max(1, Math.hypot(cx - gx, goal.centre.y - goal.y)));
        if (inView(gx, goal.y, v, 6)) sight(g, v, gx, goal.y, gx + (cx - gx) * k, goal.y + (goal.centre.y - goal.y) * k, u, true);
      }
      if (!inView(gx, goal.y, v, goal.w + 1)) continue;
      if (goal.kind === 'far') flag(g, v, gx, goal.y, u, done);
      else if (goal.kind === 'photo' || goal.kind === 'rim') {
        flag(g, v, gx, goal.y, u, done, true);
      } else if (goal.kind === 'shield') {
        target(g, v, gx, goal.y, u, done ? DONE : PHOTO);
      } else {
        // a drill area: taped round, a mark on each tile to drill (a hole once drilled), the site's corners coned
        tape(g, v, gx, goal.y, goal.w, goal.h, u, done);
        for (let dy = 0; dy < goal.h; dy++)
          for (let dx = 0; dx < goal.w; dx++) {
            const holed = (goal.kind === 'site' && (done || (mine.site >> (dy * goal.w + dx)) & 1)) || (goal.kind === 'river' && done);
            if (holed) hole(g, v, gx + dx, goal.y + dy, u);
            else if (goal.kind === 'ice') stake(g, v, gx + dx, goal.y + dy, u, done);
            else drillMark(g, v, gx + dx, goal.y + dy, u);
          }
        if (goal.kind === 'site') {
          cone(g, v, gx, goal.y, u, done);
          cone(g, v, gx + goal.w - 1, goal.y, u, done);
          cone(g, v, gx, goal.y + goal.h - 1, u, done);
          cone(g, v, gx + goal.w - 1, goal.y + goal.h - 1, u, done);
        }
      }
    }
  }
  // wrecks: the rover greyed, on its side of the tile
  for (const w of wrecks) {
    const x = near(w.x, v);
    if (!inView(x, w.y, v, 1)) continue;
    if (close && (dim ?? img)) sprite(g, v, dim ?? img!, x + 0.5, w.y + 0.5, w.dir === 3 ? 1 : 0, u);
    else dot(g, v, x + 0.5, w.y + 0.5, '#777', u, close);
    // (a click on it is one on its tile)
    v.hits?.around('tile', null, v.dx(x + 0.5), v.dy(w.y + 0.5), close ? 8 * u : 6, w.x, w.y);
  }
  // the rovers, driving where they are on their way to the next tile
  for (let n = 0; n < rovers.length; n++) {
    const r = rovers[n],
      pose = poses[n];
    const x = near(pose.x, v) + 0.5,
      y = pose.y + 0.5;
    if (pose.wait < Infinity && inView(x, y, v, 2)) next = Math.min(next, pose.wait);
    // (coming down: till the rover is out of its lander, the landing alone; nothing before it starts)
    const age = landingAge(r.landed, now);
    if (age < LANDING_SHOWN_MS) {
      if (age < 0) {
        next = Math.min(next, -age);
        continue;
      }
      // (its heat shield falling away, in view or not as the landing is)
      if (r.shield) next = Math.min(next, drawShieldFall(g, v, close, x, y, near(r.shield.x, v) + 0.5, r.shield.y + 0.5, age, u, shieldImg));
      if (!landingInView(x, y, v)) continue;
      next = Math.min(next, drawMarsLanding(g, v, close, x, y, age, u, landing, r.x * 7 + r.y));
      // (still coming down: clicked at the tile it lands on)
      if (age < REVEAL_MS) {
        v.hits?.around('marsRover', r.ownerId, v.dx(x), v.dy(y), close ? 8 * u : 6);
        continue;
      }
    }
    if (!inView(x, y, v, 2)) continue;
    const d = close && img ? pose.doing : undefined;
    if (d) next = Math.min(next, doing(g, v, x, y, pose.dir, d, drawnAt, u, false));
    if (close && img) {
      sprite(g, v, img, x, y, pose.dir === 3 ? 1 : 0, u);
      if (d) next = Math.min(next, doing(g, v, x, y, pose.dir, d, drawnAt, u, true));
      // (the way it faces, as on the test yard: not once parked, nor while its drill out in front says so)
      if (r.parked === undefined && !(d?.op === 'DRL' && pose.dir % 2)) chevron(artDot(g, v.dx(x), v.dy(y), u), 0, 0, pose.dir);
    } else dot(g, v, x, y, r.color, u, close, r.ownerId === meId);
    v.hits?.around('marsRover', r.ownerId, v.dx(x), v.dy(y), close ? 8 * u : 6);
  }
  // where I mean it to land, and the plot of its base site
  const plot = mine?.plot;
  if (plot && close) {
    const x = near(plot.x, v);
    if (inView(x, plot.y, v, plot.w + 1)) tape(g, v, x, plot.y, plot.w, plot.h, u, false, true);
  }
  if (mine?.pick) {
    const x = near(mine.pick.x, v);
    if (inView(x, mine.pick.y, v, 1)) target(g, v, x, mine.pick.y, close ? u : Math.max(u, 1));
  }
  return next;
}

function sprite(g: CanvasRenderingContext2D, v: RoverView, img: CanvasImageSource, x: number, y: number, frame: number, u: number): void {
  // (in whole screen pixels, not art ones: smooth on its way, a tile's middle the same either way)
  const left = Math.round(v.dx(x - MID_X / 16)),
    top = Math.round(v.dy(y - MID_Y / 16));
  g.drawImage(img, frame * ROVER_W, 0, ROVER_W, ROVER_H, left, top, Math.round(ROVER_W * u), Math.round(ROVER_H * u));
}
/** Puts art pixels (whole ones) round (cx, cy) on the canvas, `u` device px each: the test yard's drawings on the map. */
const artDot =
  (g: CanvasRenderingContext2D, cx: number, cy: number, u: number): Dot =>
  (ax, ay, c, w = 1, h = 1) => {
    const x0 = Math.round(cx + Math.round(ax) * u),
      y0 = Math.round(cy + Math.round(ay) * u);
    g.fillStyle = c;
    g.fillRect(x0, y0, Math.max(1, Math.round(cx + (Math.round(ax) + w) * u) - x0), Math.max(1, Math.round(cy + (Math.round(ay) + h) * u) - y0));
  };
/** Each of the rovers' doings a loop this long (ms): Air's specks, Photo's flash and wedge, Look's beam, the sun's
 *  glint while it Waits; and their pictures this far apart. */
const LOOPS: Partial<Record<RoverStep['op'], number>> = { AIR: 1200, PIC: 2500, LOOK: 1500, WAIT: 3000 },
  DOING_FRAME_MS = 100;
const DOING: Partial<Record<RoverStep['op'], Doing>> = { AIR: 'air', PIC: 'photo', LOOK: 'look', WAIT: 'sun' };
/** What rover (x, y) does where it stands, `t` (its drawn time), as the test yard draws it (roverpaint.ts doingUnder,
 *  doingOver; the drill as the yard's, yardrover.ts drawDrill): under its sprite or `over` it. Returns ms till it next
 *  looks different. */
function doing(g: CanvasRenderingContext2D, v: RoverView, x: number, y: number, dir: Dir, d: RoverStep, t: number, u: number, over: boolean): number {
  const el = t - d.at,
    face = dir === 3 ? -1 : 1,
    cx = v.dx(x),
    cy = v.dy(y);
  if (d.op === 'DRL') {
    if (!over) return Infinity;
    return drawDrill(g, face > 0 ? 0 : 1, el, d.ms, Math.round(v.dx(x - MID_X / 16)), Math.round(v.dy(y - MID_Y / 16)), u);
  }
  const what = DOING[d.op],
    loop = LOOPS[d.op];
  if (!what || !loop) return Infinity;
  // (the sun's glint by day only)
  if (what === 'sun' && sunAt(d.x, d.y, t) <= 0) return Math.min(d.at + d.ms - t, 60_000);
  const put = artDot(g, cx, cy, u);
  const k = (el % loop) / loop;
  if (over) doingOver(put, 0, 0, face, what, k);
  else doingUnder(put, 0, 0, dir, what, k);
  // (the glint's loop is mostly still)
  if (what === 'sun' && k >= 0.4) return loop - (el % loop);
  return DOING_FRAME_MS - (el % DOING_FRAME_MS);
}
/** A rover far out: a dot in its city's colour, ringed (mine in white). */
function dot(g: CanvasRenderingContext2D, v: RoverView, x: number, y: number, color: string, u: number, close: boolean, me = false): void {
  const s = Math.max(3, Math.round(close ? 4 * u : 3 * Math.max(1, u * 4)));
  const cx = Math.round(v.dx(x)),
    cy = Math.round(v.dy(y));
  g.fillStyle = me ? WHITE : '#1b1009';
  g.fillRect(cx - s - 1, cy - s - 1, 2 * s + 2, 2 * s + 2);
  g.fillStyle = color;
  g.fillRect(cx - s, cy - s, 2 * s, 2 * s);
}
/** A rect in art pixels from tile (tx, ty)'s top left. */
function px(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, ax: number, ay: number, w: number, h: number, u: number, c: string): void {
  g.fillStyle = c;
  const x0 = Math.round(v.dx(tx) + ax * u),
    y0 = Math.round(v.dy(ty) + ay * u);
  g.fillRect(x0, y0, Math.max(1, Math.round((ax + w) * u) - Math.round(ax * u)), Math.max(1, Math.round((ay + h) * u) - Math.round(ay * u)));
}
/** A flag on its pole, as on the yard (`photo`: a white one). */
function flag(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number, done: boolean, photo = false): void {
  px(g, v, tx, ty, 8, 14, 4, 1, u, SHADOW);
  px(g, v, tx, ty, 7, 3, 1, 12, u, WHITE);
  px(g, v, tx, ty, 8, 3, 5, 2, u, done ? DONE : photo ? PHOTO : ORANGE);
  px(g, v, tx, ty, 8, 5, 3, 1, u, done ? DONE : photo ? PHOTO : ORANGE);
}
/** A traffic cone at a corner of the site. */
function cone(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number, done: boolean): void {
  const c = done ? DONE : ORANGE;
  px(g, v, tx, ty, 6, 13, 6, 1, u, SHADOW);
  px(g, v, tx, ty, 7, 6, 2, 2, u, c);
  px(g, v, tx, ty, 6, 8, 4, 1, u, WHITE);
  px(g, v, tx, ty, 6, 9, 4, 2, u, c);
  px(g, v, tx, ty, 5, 11, 6, 2, u, c);
}
/** A small stake where to drill. */
function stake(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number, done: boolean): void {
  px(g, v, tx, ty, 8, 11, 2, 1, u, SHADOW);
  px(g, v, tx, ty, 7, 7, 1, 4, u, WHITE);
  px(g, v, tx, ty, 6, 6, 3, 2, u, done ? DONE : ORANGE);
}
/** A drill area's tape: orange and white dashes round w x h tiles, an art pixel inside their edge (`plain`: white
 *  dashes and gaps, the plot picked to land on). */
function tape(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, w: number, h: number, u: number, done: boolean, plain = false): void {
  const x0 = Math.round(v.dx(tx) + u),
    y0 = Math.round(v.dy(ty) + u),
    x1 = Math.round(v.dx(tx + w) - u),
    y1 = Math.round(v.dy(ty + h) - u),
    t = Math.max(1, Math.round(u)),
    d = Math.max(2, Math.round(3 * u));
  // (each edge's dashes taking turns from its own corner, orange first)
  const dash = (k: number, x: number, y: number, dw: number, dh: number): void => {
    if (plain && k % 2) return;
    g.fillStyle = done ? DONE : k % 2 || plain ? WHITE : ORANGE;
    g.fillRect(x, y, dw, dh);
  };
  for (let x = x0, k = 0; x < x1; x += d, k++) {
    const dw = Math.min(d, x1 - x);
    dash(k, x, y0, dw, t);
    dash(k, x, y1 - t, dw, t);
  }
  for (let y = y0 + d, k = 1; y < y1 - t; y += d, k++) {
    const dh = Math.min(d, y1 - t - y);
    dash(k, x0, y, t, dh);
    dash(k, x1 - t, y, t, dh);
  }
}
/** A tile of the site still to drill: a small cross. */
function drillMark(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number): void {
  px(g, v, tx, ty, 6, 7, 4, 2, u, ORANGE);
  px(g, v, tx, ty, 7, 6, 2, 4, u, ORANGE);
}
/** A tile drilled: a dark hole, its spoil round it. */
function hole(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number): void {
  px(g, v, tx, ty, 5, 7, 6, 3, u, '#c9a27a');
  px(g, v, tx, ty, 6, 7, 4, 2, u, '#2a160c');
}
/** The way to look at the photo's hill from its place: white dots between them (`open`: to the very end). */
function sight(g: CanvasRenderingContext2D, v: RoverView, ax: number, ay: number, bx: number, by: number, u: number, open = false): void {
  const x0 = v.dx(ax + 0.5),
    y0 = v.dy(ay + 0.5),
    x1 = v.dx(bx + 0.5),
    y1 = v.dy(by + 0.5);
  const len = Math.hypot(x1 - x0, y1 - y0),
    step = 5 * u,
    s = Math.max(1, Math.round(u));
  g.fillStyle = WHITE;
  for (let k = 8 * u; k < len - (open ? 0 : 6 * u); k += step) g.fillRect(Math.round(x0 + ((x1 - x0) * k) / len), Math.round(y0 + ((y1 - y0) * k) / len), s, s);
}
/** The photo's hill: a little white peak. */
function peak(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number, done: boolean): void {
  const c = done ? DONE : WHITE;
  px(g, v, tx, ty, 7, 5, 2, 1, u, c);
  px(g, v, tx, ty, 6, 6, 4, 1, u, c);
  px(g, v, tx, ty, 5, 7, 6, 1, u, c);
}
/** Where to land: four corners closing on the tile (and round the heat shield to photograph, in the photo's blue). */
function target(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number, c = WHITE): void {
  for (const [ax, ay, w, h] of CORNERS) px(g, v, tx, ty, ax, ay, w, h, u, c);
}
