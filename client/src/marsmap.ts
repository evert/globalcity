// The rovers on Mars' map (shared/src/marsrover.ts), as the Earth sees them: every city's rover with the tracks it
// left, the wrecks of the lost ones, and for my own its goals, and where I mean it to land. Drawn by the renderer over
// the map, only what is in view, with nothing made anew each frame. The rover is its own sprite with solar panels, upright
// (marsroversprite.ts), coming down as marslanding.ts draws it; its tracks two ruts where the yard lays its treads, its
// goals survey gear in the yard's colours: a flag on a pole where to go (orange to drive to, blue to take a photo
// from), yellow-topped pegs on the tiles to drill inside orange and white tape, the yard's black and white board on
// the hill to photograph; once done the tape and pegs are gone, a green flag left, and the holes. The landings'
// heat shields lie where they fell (marslanding.ts). The ground's things (drawMars) under the night's shade, as the
// ground, but for the goals' flags, pegs and board, which stand up off it: over the shade (drawMarsMarks), so that they
// read at night, unless a rover is in front of one. Where to land (drawMarsPick) over it too.
import {
  DX,
  DY,
  MARS_W,
  sunAt,
  type ArmLoad,
  type Dir,
  type MarsGoal,
  type MarsGoalKind,
  type MarsRoverInfo,
  type MarsShield,
  type MarsSite,
  type MarsWreck,
  type RoverStep,
} from '@globalcity/shared';
import type { RoverView } from './rovers.ts';
import { MARS_ROVER } from './marsroversprite.ts';
import { LANDING_SHOWN_MS, REVEAL_MS, drawMarsLanding, drawShield, drawShieldFall, landingAge, landingInView } from './marslanding.ts';
import { DRAWN_BEHIND_MS, drawnPose } from './marsprogram.ts';
import { chevron, doingOver, doingUnder, type Doing, type Dot } from './roverpaint.ts';
import { drawDrill } from './yardrover.ts';
import { drawLanderWreck } from './marsbaseart.ts';

/** The rover's frames (MARS_ROVER): facing east, then west; ROVER_W x ROVER_H art pixels; the wreck's WRECK frames on;
 *  the half-size ones (MINI). */
const { w: ROVER_W, h: ROVER_H, midX: MID_X, midY: MID_Y, wreck: WRECK, mini: MINI } = MARS_ROVER;
/** the yard's colours (roverpaint.ts): its flag's orange, white, the drill mark's yellow; the photo's blue, done's
 *  green, each with a darker shade for the side away from the light; shadows as the sprites' (KEY_SHADE) */
const ORANGE = '#ff7f00',
  ORANGE_DARK = '#c85a00',
  WHITE = '#ffffff',
  YELLOW = '#ffcf3f',
  YELLOW_DARK = '#c8961f',
  BLUE = '#4f8fe8',
  BLUE_DARK = '#2f5fb0',
  GREEN = '#7ccf6a',
  GREEN_DARK = '#3f8f3f',
  SHADOW = 'rgba(0,0,0,0.31)',
  /** a drill hole and the dust round it (the drill's dust, roverpaint.ts doingOver) */
  PIT = '#1e120b',
  SPOIL = '#a86d45',
  SPOIL_DARK = '#693f29';
/** the ruts: the ground darkened, as the yard presses its treads (roverpaint.ts lay), but all along */
const RUT_SHADE = 'rgba(0,0,0,0.26)';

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
  /** its survey complete: the markers gone, the holes drilled stay (Dec 22, the user) */
  over?: boolean;
}

/** A tile's x as close to the view as the map's wrap allows (the rover near x 0 seen from x 8191). */
const near = (x: number, v: RoverView): number => {
  const mid = (v.x0 + v.x1) / 2;
  return x + Math.round((mid - x) / MARS_W) * MARS_W;
};
const inView = (x: number, y: number, v: RoverView, pad: number): boolean => x > v.x0 - pad && x < v.x1 + pad && y > v.y0 - pad && y < v.y1 + pad;

/** Draws them but where to land (drawMarsPick), each rover DRAWN_BEHIND_MS behind `now` (marsprogram.ts drawnPose);
 *  returns ms till one in view moves (0: one does now, Infinity: none will). `close`: the map's tiles are drawn (else
 *  the overview: rovers as dots, no markers). */
export function drawMars(
  g: CanvasRenderingContext2D,
  v: RoverView,
  close: boolean,
  now: number,
  rovers: readonly MarsRoverInfo[],
  wrecks: readonly MarsWreck[],
  mine: MarsMine | null,
  img: CanvasImageSource | null,
  meId: string | undefined,
  landing: CanvasImageSource | null = null,
  shields: readonly MarsShield[] = [],
  shieldImg: CanvasImageSource | null = null,
  sites: readonly MarsSite[] = [],
  imgs: ((name: string) => HTMLImageElement | null) | null = null,
): number {
  const u = v.tile / 16;
  let next = Infinity;
  // (where each is drawn: a moment behind, through its latest steps)
  const drawnAt = now - DRAWN_BEHIND_MS;
  const poses = rovers.map((r) => (r.path?.length ? drawnPose(r.path, drawnAt) : { x: r.x, y: r.y, dir: r.dir, ahead: 0, k: 1, wait: Infinity }));
  if (close) ruts(g, v, rovers, poses, u);
  // the heat shields where they fell (once they have: their fall is the landing's)
  if (close && shieldImg)
    for (const q of shields) {
      const x = near(q.x, v);
      if (q.at <= now && inView(x, q.y, v, 1)) drawShield(g, v, shieldImg, x + 0.5, q.y + 0.5, u);
    }
  // (where each rover is drawn, as boxes: a goal's marker behind one is drawn under it, not over the night's shade)
  covers.length = 0;
  if (mine && close)
    for (let n = 0; n < rovers.length; n++) {
      const pose = poses[n],
        x = near(pose.x, v) + 0.5,
        y = pose.y + 0.5;
      if (landingAge(rovers[n].landed, now) < LANDING_SHOWN_MS) covers.push(x - 1, y - 12, x + 1, y + 1);
      else covers.push(x - MID_X / 16 - 0.25, y - MID_Y / 16 - 0.25, x + (ROVER_W - MID_X) / 16 + 0.25, y + (ROVER_H - MID_Y) / 16 + 0.25);
    }
  if (mine && close) goals(g, v, mine, u, 'under', sites);
  // wrecks: dusty, the mast snapped off (the sprite's own frames); a crashed lander's (marsbaseart.ts)
  for (const w of wrecks) {
    const x = near(w.x, v);
    if (w.lander) {
      if (!inView(x + 1.5, w.y + 1.5, v, 3)) continue;
      if (close && imgs) next = Math.min(next, drawLanderWreck(g, v, imgs, w, x, now));
      else dot(g, v, x + 1.5, w.y + 1.5, '#777', u, close);
      v.hits?.around('tile', null, v.dx(x + 1.5), v.dy(w.y + 1.5), close ? 20 * u : 6, w.x + 1, w.y + 1);
      continue;
    }
    if (!inView(x, w.y, v, 1)) continue;
    if (close && img) sprite(g, v, img, x + 0.5, w.y + 0.5, WRECK + (w.dir === 3 ? 1 : 0), u);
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
    // (zoomed out to half an art pixel: the small sprite, and nothing of what it does)
    const small = u < 1;
    const d = close && img && !small ? pose.doing : undefined;
    if (d) next = Math.min(next, doing(g, v, x, y, pose.dir, d, drawnAt, u, false));
    const ref = r.mid !== undefined ? `${r.ownerId}#${r.mid}` : r.ownerId;
    if (close && img) {
      sprite(g, v, img, x, y, pose.dir === 3 ? 1 : 0, u);
      if (d) next = Math.min(next, doing(g, v, x, y, pose.dir, d, drawnAt, u, true));
      // (a base rover's arm holding a crate)
      if (r.carry && !small) held(artDot(g, v.dx(x), v.dy(y), u), pose.dir === 3, r.carry);
      if (r.parked !== undefined) pennant(artDot(g, v.dx(x), v.dy(y), small ? 1 : u), pose.dir === 3, small);
      // (the way it faces, as on the test yard: not once parked, nor while its drill out in front says so)
      else if (small) miniChevron(artDot(g, v.dx(x), v.dy(y), 1), pose.dir);
      else if (!(d?.op === 'DRL' && pose.dir % 2)) chevron(artDot(g, v.dx(x), v.dy(y), u), 0, 0, pose.dir);
    } else dot(g, v, x, y, r.color, u, close, r.ownerId === meId);
    v.hits?.around('marsRover', ref, v.dx(x), v.dy(y), close ? 8 * u : 6);
  }
  return next;
}

/** The cities' claimed base sites, under the rovers: a rope in the city's colour round the plot between stakes at its
 *  corners, and the city's flag at its north-east corner; far out, the plot's outline in that colour. */
export function drawMarsSites(g: CanvasRenderingContext2D, v: RoverView, close: boolean, sites: readonly MarsSite[]): void {
  const u = v.tile / 16;
  for (const s of sites) {
    const x = near(s.x, v);
    // (its base's landing pad on it: the square gone, Dec 22, the user)
    if (s.zone || !inView(x, s.y, v, s.w + 2)) continue;
    if (!close || u < 0.5) {
      // (an outline, a screen pixel or two wide, dark round it)
      const x0 = Math.round(v.dx(x)),
        y0 = Math.round(v.dy(s.y)),
        w = Math.max(3, Math.round(v.dx(x + s.w)) - x0),
        h = Math.max(3, Math.round(v.dy(s.y + s.h)) - y0);
      g.fillStyle = '#1b1009';
      g.fillRect(x0 - 2, y0 - 2, w + 4, h + 4);
      g.fillStyle = s.color;
      g.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
      g.fillStyle = '#1b1009';
      if (w > 4 && h > 4) g.fillRect(x0 + 1, y0 + 1, w - 2, h - 2);
      v.hits?.around('marsSite', s.ownerId, x0 + w / 2, y0 + h / 2, Math.max(w, 6));
      continue;
    }
    const dark = shade(s.color);
    // a rope in the city's colour round the plot, a little inside it, from stake to stake (its shadow east and south)
    const x1 = 16 * s.w - 3,
      y1 = 16 * s.h - 3;
    px(g, v, x, s.y, 3, y1 + 1, x1 - 1, 1, u, SHADOW);
    px(g, v, x, s.y, x1 + 1, 3, 1, y1 - 1, u, SHADOW);
    px(g, v, x, s.y, 2, 2, x1 - 1, 1, u, s.color);
    px(g, v, x, s.y, 2, y1, x1 - 1, 1, u, dark);
    px(g, v, x, s.y, 2, 3, 1, y1 - 3, u, s.color);
    px(g, v, x, s.y, x1, 3, 1, y1 - 3, u, dark);
    // the stakes at its corners: short plain posts, grey, so only the claim's flag reads as a flag (the north ones first)
    for (const [ax, ay] of [
      [1, 0],
      [x1 - 1, 0],
      [1, y1 - 2],
      [x1 - 1, y1 - 2],
    ]) {
      px(g, v, x, s.y, ax + 1, ay + 5, 2, 1, u, SHADOW);
      px(g, v, x, s.y, ax, ay + 1, 1, 4, u, STAKE);
      px(g, v, x, s.y, ax + 1, ay + 1, 1, 4, u, STAKE_DARK);
    }
    // the flag, tall, in the middle of the north side: between two tiles, off the holes drilled in their middles
    const fx = 8 * s.w;
    px(g, v, x, s.y, fx + 1, 16, 4, 1, u, SHADOW);
    px(g, v, x, s.y, fx, -2, 1, 18, u, WHITE);
    px(g, v, x, s.y, fx + 1, -2, 7, 2, u, s.color);
    px(g, v, x, s.y, fx + 1, 0, 6, 2, u, s.color);
    px(g, v, x, s.y, fx + 1, 2, 4, 1, u, dark);
    v.hits?.around('marsSite', s.ownerId, v.dx(x + (fx + 3) / 16), v.dy(s.y + 0.4), 10 * u);
  }
}
/** A claimed site's corner stakes: a plain grey post, its shaded side. */
const STAKE = '#9a9a9a',
  STAKE_DARK = '#5e5e5e';
/** A city colour's darker side (the flag's fold): its channels at 0.6. */
function shade(c: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  if (!m) return c;
  const n = parseInt(m[1], 16);
  const f = (k: number): string =>
    Math.round(((n >> k) & 255) * 0.6)
      .toString(16)
      .padStart(2, '0');
  return `#${f(16)}${f(8)}${f(0)}`;
}
/** My rover's goals' markers that stand up off the ground (flags, pegs, the photo's board), over the night's shade, but
 *  for those a rover stands in front of (drawn by drawMars, under it): after drawMars, in the same frame. */
export function drawMarsMarks(g: CanvasRenderingContext2D, v: RoverView, close: boolean, mine: MarsMine | null, sites: readonly MarsSite[] = []): void {
  if (mine && close) goals(g, v, mine, v.tile / 16, 'over', sites);
}
/** Rover boxes of the frame drawMars drew last (tiles: x0, y0, x1, y1 each, as near the view as drawn). */
const covers: number[] = [];
/** Is the box (tiles) behind a rover drawn this frame? */
function covered(x0: number, y0: number, x1: number, y1: number): boolean {
  for (let i = 0; i < covers.length; i += 4) if (x0 < covers[i + 2] && covers[i] < x1 && y0 < covers[i + 3] && covers[i + 1] < y1) return true;
  return false;
}

/** Where I mean my rover to land, and the plot of its base site: over the night's shade (as the panel's picking is). */
export function drawMarsPick(g: CanvasRenderingContext2D, v: RoverView, close: boolean, mine: MarsMine | null): void {
  const u = v.tile / 16;
  const plot = mine?.plot;
  if (plot && close) {
    const x = near(plot.x, v);
    if (inView(x, plot.y, v, plot.w + 1)) tape(g, v, x, plot.y, plot.w, plot.h, u, true);
  }
  if (mine?.pick) {
    const x = near(mine.pick.x, v);
    if (inView(x, mine.pick.y, v, 1)) target(g, v, x, mine.pick.y, close ? u : Math.max(u, 1));
  }
}

/** The tracks: two ruts from tile to tile where the yard lays its treads, joined at the turns, in whole art pixels; only
 *  as far as each rover is drawn (none on the tiles it has yet to reach, the one it drives onto part way). */
function ruts(g: CanvasRenderingContext2D, v: RoverView, rovers: readonly MarsRoverInfo[], poses: readonly { ahead: number; k: number }[], u: number): void {
  const U = Math.max(1, Math.round(u));
  // (a rect for each wheel of each straight run, filled at once)
  g.beginPath();
  for (let n = 0; n < rovers.length; n++) {
    const { ahead, k } = poses[n],
      t = rovers[n].tracks,
      end = t.length - 2 * ahead;
    // (each step's way, across the wrap the short way: 0 north, 1 east, 2 south, 3 west; -1 none)
    const way = (i: number): number => {
      if (i < 0 || i + 3 >= end) return -1;
      let dx = t[i + 2] - t[i];
      if (Math.abs(dx) > 1) dx = -Math.sign(dx);
      const dy = t[i + 3] - t[i + 1];
      return dx > 0 ? 1 : dx < 0 ? 3 : dy > 0 ? 2 : dy < 0 ? 0 : -1;
    };
    let before = -1;
    for (let i = 0; i + 3 < end;) {
      const d = way(i);
      if (d < 0) {
        before = d;
        i += 2;
        continue;
      }
      // (the run: steps one way from tile i on, `steps` of them, the last part way while it is driven onto)
      let j = i + 2;
      while (way(j) === d) j += 2;
      const after = way(j),
        steps = (j - i) / 2,
        part = j + 2 >= end && k < 1 ? k : 1,
        long = steps - 1 + part;
      const ax = near(t[i], v),
        ay = t[i + 1],
        s = d === 1 || d === 2 ? 1 : -1;
      const bx = d % 2 ? ax + s * long : ax,
        by = d % 2 ? ay : ay + s * long;
      if (Math.max(ax, bx) > v.x0 - 2 && Math.min(ax, bx) < v.x1 + 2 && Math.max(ay, by) > v.y0 - 2 && Math.min(ay, by) < v.y1 + 2) {
        const ox = v.dx(ax),
          oy = v.dy(ay);
        for (const side of [0, 1] as const) {
          // (in art px of the tile it starts on: the tread's row (driven east or west) or column, and its first pixel
          // along and the one after its last: from the tile's middle to the last one's, or at a turn from or to where
          // the other way's tread is, so that they meet)
          const at = 8 + RUT[d][side],
            first = 8 + (before >= 0 && before % 2 !== d % 2 ? RUT[before][side] : 0),
            stop = 8 + Math.round(16 * s * long) + (part === 1 && after >= 0 && after % 2 !== d % 2 ? RUT[after][side] : 0);
          if (first === stop) continue;
          // (its pixels' edges on whole screen pixels; driven west or north, from the far edge of its first pixel)
          const lo = Math.min(first, stop + 1),
            hi = Math.max(first + 1, stop);
          if (d % 2) {
            const x0 = Math.round(ox + lo * u),
              y0 = Math.round(oy + at * u);
            g.rect(x0, y0, Math.round(ox + hi * u) - x0, U);
          } else {
            const x0 = Math.round(ox + at * u),
              y0 = Math.round(oy + lo * u);
            g.rect(x0, y0, U, Math.round(oy + hi * u) - y0);
          }
        }
      }
      before = d;
      i = j;
    }
  }
  g.fillStyle = RUT_SHADE;
  g.fill();
}
/** Each way's two treads (art px from a tile's middle, across the way), the rover's left wheels' first: as the yard
 *  lays them, east and west at 2 above the middle and 4 below (the wheels' row), north and south 3 either side. */
const RUT: readonly (readonly [number, number])[] = [
  [-3, 3],
  [-2, 4],
  [3, -3],
  [4, -2],
];

/** My rover's goals: open ones' survey gear, done ones' green flag and the holes left. Drawn in two passes: 'under'
 *  the night's shade, what lies on the ground (and the markers a rover stands in front of: covered); 'over' it, the
 *  markers that stand up (Mark). */
function goals(g: CanvasRenderingContext2D, v: RoverView, mine: MarsMine, u: number, pass: Pass, sites: readonly MarsSite[]): void {
  const under = pass === 'under';
  for (const goal of mine.goals) {
    if (goal.kind === 'air') continue;
    // (a base site its base's landing pad stands on: gone under it, Dec 22, the user)
    if (goal.kind === 'site' && sites.some((s) => s.zone && s.x === goal.x && s.y === goal.y)) continue;
    const gx = near(goal.x, v);
    const done = mine.done[goal.kind] !== undefined;
    // (the survey over: only the holes, nothing to click)
    if (mine.over) {
      if (under && done && (goal.kind === 'site' || goal.kind === 'river') && inView(gx, goal.y, v, goal.w + 1))
        for (let dy = 0; dy < goal.h; dy++) for (let dx = 0; dx < goal.w; dx++) hole(g, v, gx + dx, goal.y + dy, u);
      continue;
    }
    // (the photo's hill a few tiles off, in view on its own)
    if (goal.hill && !done) {
      const hx = near(goal.hill.x, v);
      if (inView(hx, goal.hill.y, v, 2)) {
        board(g, v, hx, goal.hill.y, u, pass);
        if (under) v.hits?.around('marsGoal', goal.kind, v.dx(hx + 0.5), v.dy(goal.hill.y + 0.4), 7 * u);
      }
    }
    // (clicked: its card. Under, as rovers are drawn after: one standing on it is what a click finds)
    if (under && inView(gx, goal.y, v, goal.w + 1)) v.hits?.add('marsGoal', goal.kind, v.dx(gx), v.dy(goal.y), v.dx(gx + goal.w), v.dy(goal.y + goal.h));
    // (the photo's and the rim's: the way the rover must face from its place, straight, SIGHT_TILES long)
    if (under && goal.facing !== undefined && !done && inView(gx, goal.y, v, SIGHT_TILES + 2))
      sight(g, v, gx, goal.y, gx + DX[goal.facing] * SIGHT_TILES, goal.y + DY[goal.facing] * SIGHT_TILES, u);

    if (!inView(gx, goal.y, v, goal.w + 1)) continue;
    if (goal.kind === 'far') flag(g, v, gx, goal.y, 6, u, done ? 'done' : 'drive', pass);
    else if (goal.kind === 'photo' || goal.kind === 'rim') flag(g, v, gx, goal.y, 6, u, done ? 'done' : 'photo', pass);
    // (the heat shield's: beside it, at the tile's west edge, behind it)
    else if (goal.kind === 'shield') flag(g, v, gx, goal.y, 0, u, done ? 'done' : 'photo', pass, -4);
    else {
      // a drill area: taped round, a peg on each tile to drill, a hole once drilled; done: the holes, a green flag
      if (under && !done) tape(g, v, gx, goal.y, goal.w, goal.h, u);
      for (let dy = 0; dy < goal.h; dy++)
        for (let dx = 0; dx < goal.w; dx++) {
          const holed = (goal.kind === 'site' && (done || (mine.site >> (dy * goal.w + dx)) & 1)) || (goal.kind === 'river' && done);
          if (holed) {
            if (under) hole(g, v, gx + dx, goal.y + dy, u);
          } else if (!done) peg(g, v, gx + dx, goal.y + dy, 7, 6, u, YELLOW, YELLOW_DARK, pass);
        }
      // (done: a green flag, but the base site's holes say so, and its claim's flag stands there)
      if (done && goal.kind !== 'site') flag(g, v, gx, goal.y, 1, u, 'done', pass);
    }
  }
}
/** A goals pass (goals()): under the night's shade or over it. */
type Pass = 'under' | 'over';
/** What of a marker standing up (art px from tile (tx, ty)'s top left: ax, ay, w, h) a pass draws: under the shade its
 *  shadow, and all of it when a rover stands in front; over the shade the rest. */
function mark(pass: Pass, tx: number, ty: number, ax: number, ay: number, w: number, h: number): Mark {
  const behind = covered(tx + ax / 16, ty + ay / 16, tx + (ax + w) / 16, ty + (ay + h) / 16);
  return pass === 'under' ? (behind ? 'all' : 'shadow') : behind ? 'none' : 'head';
}
type Mark = 'all' | 'shadow' | 'head' | 'none';

function sprite(g: CanvasRenderingContext2D, v: RoverView, img: CanvasImageSource, x: number, y: number, frame: number, u: number): void {
  // (in whole screen pixels, not art ones: smooth on its way, a tile's middle the same either way; zoomed out to half an
  // art pixel, its own half-size frame, a screen pixel an art pixel of it)
  if (u < 1) {
    const s = 2 * u;
    const left = Math.round(v.dx(x) - MINI.midX * s),
      top = Math.round(v.dy(y) - MINI.midY * s);
    g.drawImage(img, MINI.x + frame * MINI.w, 0, MINI.w, MINI.h, left, top, Math.round(MINI.w * s), Math.round(MINI.h * s));
    return;
  }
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
/** The way a small rover faces: three pixels by its side, white on a dark one. */
function miniChevron(put: Dot, dir: Dir): void {
  const [ox, oy] = [
    [0, -5],
    [6, -1],
    [0, 3],
    [-7, -1],
  ][dir];
  const pts = [
    [
      [0, 0],
      [-1, 1],
      [1, 1],
    ],
    [
      [0, 0],
      [-1, -1],
      [-1, 1],
    ],
    [
      [0, 1],
      [-1, 0],
      [1, 0],
    ],
    [
      [0, 0],
      [1, -1],
      [1, 1],
    ],
  ][dir];
  for (const [a, b] of pts) put(ox + a + 1, oy + b + 1, '#000000');
  for (const [a, b] of pts) put(ox + a, oy + b, WHITE);
}
/** What a base rover's arm holds: a packed crate on its deck, between the aerial and the mast (white, orange ends). */
function held(put: Dot, west: boolean, what: ArmLoad): void {
  const x = west ? -2 : -4;
  if (what === 'meteorite') {
    // (dark and shiny, as it lay: mars_meteorite.png)
    put(x, -8, '#4a4a52', 6, 4);
    put(x + 1, -9, '#8c8c98', 3, 1);
    put(x + 1, -8, '#c8c8d2', 1, 1);
    put(x + 3, -7, '#26262c', 2, 1);
    put(x, -5, '#26262c', 6, 1);
    return;
  }
  put(x, -8, WHITE, 6, 4);
  put(x, -8, ORANGE, 1, 4);
  put(x + 5, -8, ORANGE, 1, 4);
  put(x, -5, ORANGE_DARK, 6, 1);
}
/** A rover parked for good, its survey done: a green pennant on its aerial (at its back), round its middle. */
function pennant(put: Dot, west: boolean, small: boolean): void {
  if (small) {
    const x = west ? 2 : -3;
    put(x, -6, WHITE, 1, 3);
    put(x + 1, -6, GREEN, 2, 1);
    put(x + 1, -5, GREEN_DARK, 1, 1);
    return;
  }
  // (the aerial: the sprite's art px 2 (east) or 13 (west) from its left, up to its row 1)
  const x = west ? 5 : -6;
  put(x, -10, WHITE, 1, 4);
  put(x + 1, -10, GREEN, 3, 1);
  put(x + 1, -9, GREEN, 2, 1);
  put(x + 1, -8, GREEN_DARK, 1, 1);
}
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
/** A rect in art pixels from tile (tx, ty)'s top left (whole art pixels: their edges on whole screen pixels). */
function px(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, ax: number, ay: number, w: number, h: number, u: number, c: string): void {
  g.fillStyle = c;
  const ox = v.dx(tx),
    oy = v.dy(ty);
  const x0 = Math.round(ox + ax * u),
    y0 = Math.round(oy + ay * u);
  g.fillRect(x0, y0, Math.max(1, Math.round(ox + (ax + w) * u) - x0), Math.max(1, Math.round(oy + (ay + h) * u) - y0));
}
/** What a flag on a goal says: drive here (orange, the yard's), take a photo from here (blue), done (green). */
type FlagKind = 'drive' | 'photo' | 'done';
const FLAG: Record<FlagKind, readonly [string, string]> = { drive: [ORANGE, ORANGE_DARK], photo: [BLUE, BLUE_DARK], done: [GREEN, GREEN_DARK] };
/** A flag on its pole, as on the yard (roverpaint.ts flag; still): its pole at art px `ax` of tile (tx, ty), its top
 *  at `ay`. */
function flag(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, ax: number, u: number, kind: FlagKind, pass: Pass, ay = 2): void {
  const [c, dark] = FLAG[kind];
  const m = mark(pass, tx, ty, ax, ay, 6, 13);
  if (m === 'none') return;
  if (m !== 'head') px(g, v, tx, ty, ax + 1, ay + 12, 3, 1, u, SHADOW);
  if (m === 'shadow') return;
  px(g, v, tx, ty, ax, ay, 1, 12, u, WHITE);
  px(g, v, tx, ty, ax + 1, ay, 5, 2, u, c);
  px(g, v, tx, ty, ax + 1, ay + 2, 4, 2, u, c);
  px(g, v, tx, ty, ax + 1, ay + 4, 3, 1, u, dark);
}
/** A survey peg, its head at art px (ax, ay) of tile (tx, ty): a painted head (its shaded side from 2 screen pixels an
 *  art one) on a short white stake, its shadow. */
function peg(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, ax: number, ay: number, u: number, c: string, dark: string, pass: Pass): void {
  const m = mark(pass, tx, ty, ax, ay, 3, 4);
  if (m === 'none') return;
  if (m !== 'head') px(g, v, tx, ty, ax + 1, ay + 3, 2, 1, u, SHADOW);
  if (m === 'shadow') return;
  px(g, v, tx, ty, ax, ay + 2, 1, 2, u, WHITE);
  px(g, v, tx, ty, ax, ay, 2, 2, u, c);
  if (u >= 2) px(g, v, tx, ty, ax + 1, ay + 1, 1, 1, u, dark);
}
/** A drill area's tape round w x h tiles, an art pixel inside their edge: orange and white by turns, a post at each
 *  corner, its shadow under it (`plan`: the plot picked to land on, white dashes and posts). */
function tape(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, w: number, h: number, u: number, plan = false): void {
  // (in art px from (tx, ty): the tape's outer edge round 1 .. 16 w - 1, its dashes D long)
  const x1 = 16 * w - 2,
    y1 = 16 * h - 2,
    D = 3;
  px(g, v, tx, ty, 2, y1 + 1, x1 - 1, 1, u, SHADOW);
  px(g, v, tx, ty, x1 + 1, 2, 1, y1 - 1, u, SHADOW);
  // (white all round, then every other dash orange: each edge's from its own corner; the plan's dashes white alone)
  if (!plan) {
    px(g, v, tx, ty, 1, 1, x1, 1, u, WHITE);
    px(g, v, tx, ty, 1, y1, x1, 1, u, WHITE);
    px(g, v, tx, ty, 1, 2, 1, y1 - 2, u, WHITE);
    px(g, v, tx, ty, x1, 2, 1, y1 - 2, u, WHITE);
  }
  const c = plan ? WHITE : ORANGE;
  for (let a = 1; a < x1 + 1; a += 2 * D) {
    const n = Math.min(D, x1 + 1 - a);
    px(g, v, tx, ty, a, 1, n, 1, u, c);
    px(g, v, tx, ty, x1 + 2 - a - n, y1, n, 1, u, c);
  }
  for (let a = 2 + D; a < y1; a += 2 * D) {
    const n = Math.min(D, y1 - a);
    px(g, v, tx, ty, 1, y1 + 2 - a - n, 1, n, u, c);
    px(g, v, tx, ty, x1, a, 1, n, u, c);
  }
  // (the posts: a head on each corner)
  for (const [a, b] of [
    [0, 0],
    [x1 - 1, 0],
    [0, y1 - 1],
    [x1 - 1, y1 - 1],
  ]) {
    px(g, v, tx, ty, a + 1, b + 2, 2, 1, u, SHADOW);
    px(g, v, tx, ty, a, b, 2, 2, u, c);
  }
}
/** A tile drilled: a dark hole, the dust it threw up round it (lit from the upper left). */
function hole(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number): void {
  px(g, v, tx, ty, 7, 6, 2, 1, u, SPOIL);
  px(g, v, tx, ty, 6, 7, 1, 2, u, SPOIL);
  px(g, v, tx, ty, 9, 7, 1, 2, u, SPOIL_DARK);
  px(g, v, tx, ty, 7, 9, 2, 1, u, SPOIL_DARK);
  px(g, v, tx, ty, 7, 7, 2, 2, u, PIT);
}
/** How long the arrow the way to face is (tiles). */
const SIGHT_TILES = 3;
/** The way to face from a photo's place (tile a to tile b): white dots and an arrowhead, each with its shadow (`open`:
 *  to the very end, else stopping short of b's middle). */
function sight(g: CanvasRenderingContext2D, v: RoverView, ax: number, ay: number, bx: number, by: number, u: number, open = true): void {
  const x0 = v.dx(ax + 0.5),
    y0 = v.dy(ay + 0.5),
    x1 = v.dx(bx + 0.5),
    y1 = v.dy(by + 0.5);
  const len = Math.hypot(x1 - x0, y1 - y0),
    step = 5 * u,
    s = Math.max(1, Math.round(u));
  for (const [c, o] of [
    [SHADOW, s],
    [WHITE, 0],
  ] as const) {
    g.fillStyle = c;
    for (let k = 8 * u; k < len - (open ? 0 : 6 * u); k += step)
      g.fillRect(Math.round(x0 + ((x1 - x0) * k) / len) + o, Math.round(y0 + ((y1 - y0) * k) / len) + o, s, s);
    // its head: a solid chevron at its end (the board's edge, when it ends at one), pointing the way to look
    if (len < 14 * u) continue;
    const ux = (x1 - x0) / len,
      uy = (y1 - y0) / len,
      tip = len - (open ? 0 : 6 * u),
      tx = x0 + ux * tip,
      ty = y0 + uy * tip;
    for (let i = 0; i <= 5; i++)
      for (const side of [-1, 1]) {
        const b = i * u * 0.75;
        g.fillRect(Math.round(tx - ux * b - side * uy * b) + o, Math.round(ty - uy * b + side * ux * b) + o, s, s);
      }
  }
}
/** The photo's hill: the yard's target, a black and white board on a post (roverpaint.ts target). */
function board(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number, pass: Pass): void {
  const m = mark(pass, tx, ty, 3, 1, 11, 14);
  if (m === 'none') return;
  if (m !== 'head') {
    px(g, v, tx, ty, 9, 14, 4, 1, u, SHADOW);
    px(g, v, tx, ty, 5, 10, 9, 2, u, SHADOW);
  }
  if (m === 'shadow') return;
  px(g, v, tx, ty, 7, 9, 1, 5, u, '#c8c8c8');
  px(g, v, tx, ty, 8, 9, 1, 5, u, '#7a7a7a');
  px(g, v, tx, ty, 3, 1, 10, 10, u, '#000000');
  px(g, v, tx, ty, 4, 2, 8, 8, u, WHITE);
  for (let b = 0; b < 4; b++) for (let a = 1 - (b % 2); a < 4; a += 2) px(g, v, tx, ty, 4 + a * 2, 2 + b * 2, 2, 2, u, '#1c1c1c');
  px(g, v, tx, ty, 7, 5, 2, 2, u, '#ff5f5f');
}
/** Where to land: four corners closing on the tile, as the yard's pick (roverpaint.ts corners), each with its shadow. */
function target(g: CanvasRenderingContext2D, v: RoverView, tx: number, ty: number, u: number): void {
  for (const [c, o] of [
    [SHADOW, 1],
    [WHITE, 0],
  ] as const)
    for (const [ax, ay, w, h] of CORNERS) px(g, v, tx, ty, ax + o, ay + o, w, h, u, c);
}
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
