// Rockets at spaceports: one stands on each pad. When its city launches (missions.ts) it counts down there, venting, and
// then lifts off and flies out of sight (a mission with a rocket of its own swaps it in first, in a cloud of vapour),
// and the pad stands empty till the next one is rolled out from the assembly building, there in time for the next launch
// (PadWait). Everyone sees the same at the same moment: the times are the server's.
import { drawShaded, type Twin } from './nightsprite.ts';
import {
  LIFTOFF_MS,
  PAD_ASCENT_MS,
  PAD_IGNITE_MS,
  liftoffShare,
  TILE_PX,
  TOOLS,
  type CustomBuilding,
  type MissionKind,
  type PadWait,
} from '@globalcity/shared';

/** On the pad with its engines lit before it rises, then rising until out of sight. */
const IGNITE_MS = PAD_IGNITE_MS,
  ASCENT_MS = PAD_ASCENT_MS;
/** The next rocket takes this long along the crawlerway, at the pad as it's ready. */
const ROLL_MS = 30_000;
/** Where the rocket stands in spaceport.png (its base, art px), and its sprite: rocket.png, frames side by side
 *  (standing, firing, firing), each anchored at its base. */
export const PAD = { x: 92, y: 112 };
export interface RocketSprite {
  /** its image's key in the customs layer (custom.ts loads /assets/buildings/<image>.png) */
  image: string;
  frames: number;
  baseX: number;
  baseY: number;
}
/** The rocket every pad has standing, and most missions fly. */
export const ROCKET: RocketSprite = { image: 'rocket', frames: 3, baseX: 19, baseY: 44 };
/** The missions that fly a rocket of their own, laid out as rocket.png (art/prototype/mars/rockets/README.md). */
export const ROCKETS: Partial<Record<MissionKind, RocketSprite>> = {
  marscargo: { image: 'marscargo-rocket', frames: 3, baseX: 23, baseY: 60 },
  marscrew: { image: 'marscrew-rocket', frames: 3, baseX: 26, baseY: 65 },
};
/** The rocket a mission flies. */
export const rocketOf = (kind: MissionKind | undefined): RocketSprite => (kind && ROCKETS[kind]) || ROCKET;

/** A launch whose rocket isn't the one standing on its pad swaps it in first, at the start of the countdown: a cloud of
 *  vapour billows up round the pad, thickest SWAP_THICK_MS in, the one rocket fading into the other in it over
 *  SWAP_FADE_MS, and thins away till it is gone SWAP_CLOUD_MS in. */
const SWAP_THICK_MS = 2_200,
  SWAP_FADE_MS = 1_500,
  SWAP_CLOUD_MS = 9_000;
/** How far the swap is, `t` ms into the countdown: 0 the old rocket, 1 the new. */
export const swapShare = (t: number): number => Math.max(0, Math.min(1, (t - SWAP_THICK_MS + SWAP_FADE_MS / 2) / SWAP_FADE_MS));
/** A rocket sheet's firing frames are its standing one (the first) with the flame: what they share is the rocket's. */
const frameTwin =
  (fw: number): Twin =>
  (x, y) =>
    x >= fw ? [x % fw, y] : null;

/** The crawlerway in spaceport.png, from the assembly building's door to the pad (art px, under the rocket's base). */
const CRAWL: readonly (readonly [number, number])[] = [
  [19, 48],
  [19, 85],
  [44, 110],
  [72, 110],
  [PAD.x, PAD.y],
];
const CRAWL_PX = CRAWL.slice(1).reduce((n, [x, y], i) => n + Math.hypot(x - CRAWL[i][0], y - CRAWL[i][1]), 0);
/** How far it climbs (art px) by the end of the ascent, and its drift to the right as it climbs: in the oblique view
 *  an upright thing leans up-right at 45 degrees (the rocket is drawn so), so straight up is one right for one up. */
const CLIMB_PX = 1600,
  DRIFT = 1;
/** ...in tiles. */
export const CLIMB_TILES = CLIMB_PX / TILE_PX;

/** After the ascent its smoke lingers this long, its puffs popping away one by one. */
const LINGER_MS = 30_000;

/** `rolling`: on its way to the pad, its base at (x, y) (art px); `countdown`: launched, `t` ms ago, standing there
 *  till its ignition `left` ms on. */
export type RocketPhase =
  | { kind: 'pad' }
  | { kind: 'countdown'; t: number; left: number }
  | { kind: 'rolling'; x: number; y: number }
  | { kind: 'firing'; t: number }
  | { kind: 'rising'; climb: number; t: number }
  | { kind: 'gone'; t: number };

/** Pad (bx, by)'s last launch (when it was ordered, its ignition, what it was) and when its next rocket is there
 *  (PadWait; ms, this page's clock); null: none to wait for. From main.ts: by the city that owns the pad. */
type Wait = Pick<PadWait, 'launchAt' | 'readyAt' | 'orderAt' | 'kind'>;
let padWait: (bx: number, by: number) => Wait | null = () => null;
export function setPadWaits(of: (bx: number, by: number) => Wait | null): void {
  padWait = of;
}

/** Where the middle of a real launch's rocket is `t` ms after its ignition, from the spaceport whose middle tile is
 *  `pad` (FlightInfo.pad), in tiles. */
export function launchedRocketAt(pad: { x: number; y: number }, t: number): { x: number; y: number } {
  const climb = climbAt(t);
  const half = Math.floor(TOOLS.spaceport.w! / 2);
  return { x: pad.x - half + (PAD.x + climb * DRIFT + ROCKET.baseY / 2) / TILE_PX, y: pad.y - half + (PAD.y - climb - ROCKET.baseY / 2) / TILE_PX };
}
/** How high (art px) a rocket is `t` ms after ignition, as the space view has it then (liftoff.ts). */
const climbAt = (t: number): number => CLIMB_PX * liftoffShare(t);

/** Which way a rocket's nose is drawn on its climb in the space view (unit; north is `pole`'s way, all from the Earth's
 *  middle), `at` (km) and moving along `way`. Straight up it would be seen end on from above, pointing any way off the
 *  middle of the screen: it leans as the flat map has it, half over to the north-east, and turns from there to the way
 *  it goes as it bends over. */
export function climbNose(at: readonly number[], way: readonly number[], pole: readonly number[]): number[] {
  const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a: readonly number[]): number[] => a.map((v) => v / (Math.hypot(a[0], a[1], a[2]) || 1));
  const up = unit(at),
    flat = (a: readonly number[]): number[] => a.map((v, i) => v - up[i] * dot(a, up));
  const north = unit(flat(pole)),
    east = [north[1] * up[2] - north[2] * up[1], north[2] * up[0] - north[0] * up[2], north[0] * up[1] - north[1] * up[0]];
  const along = flat(way);
  // how far over it goes: 0 straight up, 1 level; by half over it points just the way it goes
  const over = Math.hypot(way[0], way[1], way[2]) > 1e-6 ? Math.atan2(Math.hypot(along[0], along[1], along[2]), dot(way, up)) / (Math.PI / 2) : 0,
    t = Math.max(0, Math.min(1, over * 2)),
    turn = t * t * (3 - 2 * t);
  const to = turn > 0 ? Math.atan2(dot(along, north), dot(along, east)) : Math.PI / 4,
    by = to - Math.PI / 4;
  const a = Math.PI / 4 + Math.atan2(Math.sin(by), Math.cos(by)) * turn,
    lean = Math.max(0.5, over) * (Math.PI / 2);
  return up.map((v, i) => v * Math.cos(lean) + (east[i] * Math.cos(a) + north[i] * Math.sin(a)) * Math.sin(lean));
}

/** The rocket pad (bx, by) shows at `now`: its last launch's from the swap in its countdown till it is out of sight,
 *  else the one rolled out for the next. */
export function padRocket(bx: number, by: number, now: number): RocketSprite {
  const w = padWait(bx, by),
    p = rocketPhase(bx, by, now);
  if (!w) return ROCKET;
  if (p.kind === 'countdown') return swapShare(p.t) >= 0.5 ? rocketOf(w.kind) : ROCKET;
  return p.kind === 'firing' || p.kind === 'rising' || p.kind === 'gone' ? rocketOf(w.kind) : ROCKET;
}
/** ...by the spaceport's middle tile (FlightInfo.pad). */
export const padRocketAt = (pad: { x: number; y: number }, now: number): RocketSprite => {
  const half = Math.floor(TOOLS.spaceport.w! / 2);
  return padRocket(pad.x - half, pad.y - half, now);
};

/** How long the roll-out to a pad waiting as `w` takes: none is under way before the last rocket is out of sight. */
const rollMs = (w: Wait): number => Math.max(0, Math.min(ROLL_MS, w.readyAt - w.launchAt - LIFTOFF_MS));
/** The spot `k` (0..1) of the way along the crawlerway. */
function crawlAt(k: number): { x: number; y: number } {
  let left = k * CRAWL_PX;
  for (let i = 1; i < CRAWL.length; i++) {
    const [ax, ay] = CRAWL[i - 1],
      [x, y] = CRAWL[i],
      d = Math.hypot(x - ax, y - ay);
    if (left < d) return { x: Math.round(ax + ((x - ax) * left) / d), y: Math.round(ay + ((y - ay) * left) / d) };
    left -= d;
  }
  return { ...PAD };
}

/** What pad (bx, by) shows at `now` (`t`: ms since ignition; counting down, since it was launched). */
export function rocketPhase(bx: number, by: number, now: number): RocketPhase {
  const w = padWait(bx, by);
  if (!w || now >= w.readyAt) return { kind: 'pad' };
  if (w.orderAt !== undefined && now >= w.orderAt && now < w.launchAt) return { kind: 'countdown', t: now - w.orderAt, left: w.launchAt - now };
  if (now < w.launchAt) return { kind: 'pad' };
  const t = now - w.launchAt;
  if (t < IGNITE_MS) return { kind: 'firing', t };
  if (t < LIFTOFF_MS) return { kind: 'rising', climb: climbAt(t), t };
  const roll = rollMs(w),
    left = w.readyAt - now;
  return left < roll ? { kind: 'rolling', ...crawlAt(1 - left / roll) } : { kind: 'gone', t };
}

/** How soon (ms) the drawing of pad (bx, by) changes: every frame while it fires, climbs or its smoke clears, each
 *  pixel of the roll-out, else at the next phase (a rocket standing there: not by itself). */
export function rocketRedrawIn(bx: number, by: number, now: number): number {
  const w = padWait(bx, by);
  if (!w || now >= w.readyAt) return Infinity;
  const p = rocketPhase(bx, by, now);
  // (counting down: its vapour drifting, the swap's fade as smooth as the frames come)
  if (p.kind === 'countdown') return Math.min(rocketOf(w.kind) !== ROCKET && swapShare(p.t) > 0 && swapShare(p.t) < 1 ? 16 : 80, p.left + 5);
  if (now < w.launchAt) return (w.orderAt !== undefined && now < w.orderAt ? w.orderAt : w.launchAt) - now + 5;
  if (p.kind === 'firing' || p.kind === 'rising') return 16; // (renderer: as smooth as the frames come)
  if (p.kind === 'rolling') return Math.min(rollMs(w) / CRAWL_PX, w.readyAt - now + 5);
  if (p.kind === 'gone' && p.t < LIFTOFF_MS + LINGER_MS) return 80;
  return w.readyAt - rollMs(w) - now + 5;
}

// ---- smoke: cartoon cloud puffs in the art's own pixels (Micropolis white and greys, a dark outline), pre-drawn
// per size and shape. A cloud bank is drawn as all the puffs' outlines first and then all their insides, so the
// puffs merge into one outlined cloud.
// By night the smoke is in the dusk's blue-greys: only the flame and the rocket's lights shine.
const SMOKE = [
  { fill: '#ffffff', shade: '#bfbfbf', outline: '#3f3f3f' },
  { fill: '#8c93ad', shade: '#5f6680', outline: '#1a1d29' },
];
const SHAPES = 4,
  MAX_R = 9;
type PuffSprite = { outline: HTMLCanvasElement; fill: HTMLCanvasElement; half: number };
const puffs = new Map<number, PuffSprite>();
/** A small hash in 0..1 for the puffs' looks and timing. */
export const hash = (a: number, b: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
export function puffSprite(r: number, shape: number, night: boolean): PuffSprite {
  const key = (r * SHAPES + shape) * 2 + (night ? 1 : 0),
    pal = SMOKE[night ? 1 : 0];
  const hit = puffs.get(key);
  if (hit) return hit;
  // a round body with two or three lobes: a cartoon cloud
  const circles: [number, number, number][] = [[0, 0, r]];
  const lobes = 2 + (shape % 2);
  for (let k = 0; k < lobes; k++) {
    const a = (k / lobes) * Math.PI * 2 + shape * 1.3,
      rr = Math.max(1, r * (0.55 + 0.2 * hash(shape, k)));
    circles.push([Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.6, rr]);
  }
  const half = Math.ceil(r * 1.6) + 2,
    n = half * 2 + 1;
  const inside = (x: number, y: number): boolean => circles.some(([cx, cy, cr]) => (x - cx) ** 2 + (y - cy) ** 2 <= cr * cr + 0.5);
  const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    return [c, c.getContext('2d')!];
  };
  const [outline, go] = make(),
    [fill, gf] = make();
  go.fillStyle = pal.outline;
  const sh = Math.max(1, r * 0.5); // light from the north-west, as on the buildings: the south-east side in shade
  for (let y = -half; y <= half; y++)
    for (let x = -half; x <= half; x++) {
      if (inside(x, y)) {
        gf.fillStyle = inside(x - sh, y - sh) ? pal.fill : pal.shade;
        gf.fillRect(x + half, y + half, 1, 1);
      } else if (inside(x + 1, y) || inside(x - 1, y) || inside(x, y + 1) || inside(x, y - 1)) go.fillRect(x + half, y + half, 1, 1);
    }
  go.drawImage(fill, 0, 0); // the outline layer is the whole silhouette: the insides then cover all but the rim
  const sprite = { outline, fill, half };
  puffs.set(key, sprite);
  return sprite;
}

/** The trail has a puff every so far up (art px). */
const TRAIL_PX = 5;
type Puff = { x: number; y: number; r: number; shape: number };

/** The smoke of a launch `t` ms after ignition, in art px of the spaceport image, with the rocket `climb` px up
 *  (none of the last `apart` px of its trail). */
function smokeOf(t: number, climb: number, apart: number): Puff[] {
  const out: Puff[] = [];
  const ascentEnd = IGNITE_MS + ASCENT_MS;
  const after = Math.max(0, t - ascentEnd); // ms the rocket has been gone
  const gone = (k: number, salt: number): boolean => after > 0 && after > hash(k, salt) * LINGER_MS;
  // the billow: clouds pouring out round the pad from ignition, rolling outward over the ground (most of them south,
  // out of the flame trench) and slowly rising
  const BILLOW = 46;
  for (let k = 0; k < BILLOW; k++) {
    const start = hash(k, 1) * IGNITE_MS * 1.2;
    if (t < start || gone(k, 2)) continue;
    const age = (t - start) / 1000;
    const a = hash(k, 3) * Math.PI * 2,
      south = hash(k, 4) < 0.5;
    const reach = (14 + hash(k, 5) * 34) * (1 - Math.exp(-age / 2.5));
    const dx = Math.cos(a) * reach,
      dy = (south ? Math.abs(Math.sin(a)) : Math.sin(a) * 0.6) * reach;
    const rise = Math.min(14, age * 0.6);
    out.push({
      x: PAD.x + dx + rise + age * 0.3,
      y: PAD.y + 2 + dy - rise,
      r: Math.min(MAX_R, Math.round(3 + hash(k, 6) * 3 + age * 0.35)),
      shape: k % SHAPES,
    });
  }
  // the trail: a puff every few px of the climb, small and tight behind the flame, swelling and drifting east with age
  const top = (t < ascentEnd ? climb : CLIMB_PX) - apart;
  for (let k = 0, h = 6; h <= top; k++, h += TRAIL_PX) {
    if (gone(k, 7)) continue;
    const emitted = IGNITE_MS + Math.sqrt(h / CLIMB_PX) * ASCENT_MS; // when the rocket was at height h
    const age = Math.max(0, (t - emitted) / 1000);
    const wobble = (hash(k, 8) - 0.5) * (2 + Math.min(8, age * 1.5));
    out.push({
      x: PAD.x + h * DRIFT + wobble + age * 0.8,
      y: PAD.y - h - wobble * 0.5,
      r: Math.min(MAX_R, Math.round(2 + hash(k, 9) * 2 + age * 0.5)),
      shape: (k * 3) % SHAPES,
    });
  }
  return out;
}

/** A rocket's length up its lean from its base (art px), near enough: its nose is about as far up as its base is down
 *  its frame. */
const lengthOf = (r: RocketSprite): number => r.baseY * 0.85;
/** The vapour a rocket vents as it counts down, `t` ms in: little white puffs off its side at two places up it,
 *  sinking and drifting off east, each gone in a couple of seconds. */
const VENT_EVERY_MS = 220,
  VENT_LIFE_MS = 2_600;
function ventOf(t: number, r: RocketSprite): Puff[] {
  const out: Puff[] = [];
  const len = lengthOf(r);
  for (let k = Math.max(0, Math.floor((t - VENT_LIFE_MS) / VENT_EVERY_MS)); k * VENT_EVERY_MS <= t; k++) {
    const age = t - k * VENT_EVERY_MS,
      life = VENT_LIFE_MS * (0.6 + 0.4 * hash(k, 21));
    if (age >= life) continue;
    const up = len * (k % 2 ? 0.55 : 0.28),
      a = age / 1000;
    out.push({
      // (off its right side, facing us)
      x: PAD.x + up + 3 + a * (5 + hash(k, 22) * 3),
      y: PAD.y - up + 2 + a * (1.5 + hash(k, 23)),
      r: Math.min(3, 1 + Math.round(a * 0.9 + hash(k, 24))),
      shape: k % SHAPES,
    });
  }
  return out;
}
/** The cloud that hides a swap, `t` ms into the countdown: puffs all along the bigger of the two rockets and round its
 *  foot, swelling to their thickest by SWAP_THICK_MS, then popping away one by one till SWAP_CLOUD_MS. */
const SWAP_PUFFS = 30;
function swapCloudOf(t: number, a: RocketSprite, b: RocketSprite): Puff[] {
  const out: Puff[] = [];
  if (t >= SWAP_CLOUD_MS) return out;
  const len = Math.max(lengthOf(a), lengthOf(b));
  for (let k = 0; k < SWAP_PUFFS; k++) {
    const start = hash(k, 31) * SWAP_THICK_MS * 0.4,
      end = SWAP_THICK_MS + SWAP_FADE_MS / 2 + 400 + hash(k, 32) * (SWAP_CLOUD_MS - SWAP_THICK_MS - SWAP_FADE_MS / 2 - 400);
    if (t < start || t >= end) continue;
    const age = (t - start) / 1000;
    // (a third of them round its foot, the rest up its length)
    const up = k % 3 ? hash(k, 33) * len : 0,
      side = (hash(k, 34) - 0.5) * (k % 3 ? 10 : 30);
    out.push({
      x: PAD.x + up + side * 0.7 + age * 1.5,
      y: PAD.y - up + side * 0.5 + 2 - Math.min(6, age * 1.2),
      r: Math.min(MAX_R, Math.round((5 + hash(k, 35) * 4) * (1 - Math.exp(-age / 0.6)))),
      shape: k % SHAPES,
    });
  }
  return out;
}

/** Puffs (art px of the spaceport image) as one outlined cloud: `x0, y0` the image's top left on the canvas, `s` canvas
 *  px per art px. */
function drawPuffs(g: CanvasRenderingContext2D, cloud: readonly Puff[], x0: number, y0: number, s: number, night: boolean): void {
  const cw = g.canvas.width,
    ch = g.canvas.height;
  const shown: [PuffSprite, number, number][] = [];
  for (const q of cloud) {
    if (q.r < 1) continue;
    const sp = puffSprite(q.r, q.shape, night);
    // snapped to the art's pixels, so the puffs stay as crisp as the buildings
    const px = x0 + (Math.round(q.x) - sp.half) * s,
      py = y0 + (Math.round(q.y) - sp.half) * s,
      size = sp.outline.width * s;
    if (px > cw || py > ch || px + size < 0 || py + size < 0) continue;
    shown.push([sp, px, py]);
  }
  g.imageSmoothingEnabled = false;
  for (const [sp, px, py] of shown) g.drawImage(sp.outline, px, py, sp.outline.width * s, sp.outline.height * s);
  for (const [sp, px, py] of shown) g.drawImage(sp.fill, px, py, sp.fill.width * s, sp.fill.height * s);
}

/** Frame `frame` of rocket `r` (its image `img`) with its base at (bx, by) on the canvas, `s` canvas px per art px,
 *  under the night's `shade` (drawn after it; its flame bright). */
function drawFrame(g: CanvasRenderingContext2D, img: HTMLImageElement, r: RocketSprite, frame: number, bx: number, by: number, s: number, shade = 0): void {
  const fw = img.naturalWidth / r.frames,
    fh = img.naturalHeight;
  drawShaded(g, img, frameTwin(fw), shade, frame * fw, 0, fw, fh, bx - r.baseX * s, by - r.baseY * s, fw * s, fh * s);
}

/**
 * Draw pad b's rocket: `image` the customs' images by key (null: not loaded yet), `x0, y0` the building's top left on
 * the canvas, `s` canvas px per art px. `lit`: only what shines or is drawn over all (after the night shade: the flame,
 * the climbing rocket and its smoke, and a countdown's vapour, in night colours when `night`); else
 * only the rocket standing on its pad, counting down there, or on its way there. `apart`: the rocket is drawn by itself
 * (drawRocketFar), with the trail this far behind it (art px): only the rest of the smoke. `shade`: the night's shade
 * where the pad is (its alpha, as over the spaceport): the rocket drawn after it is shaded so too, its flame isn't.
 */
export function drawRocket(
  g: CanvasRenderingContext2D,
  image: (key: string) => HTMLImageElement | null,
  b: CustomBuilding,
  x0: number,
  y0: number,
  s: number,
  now: number,
  lit: boolean,
  night = false,
  apart = 0,
  shade = 0,
): void {
  const p = rocketPhase(b.x, b.y, now);
  if (p.kind === 'countdown') {
    const mine = rocketOf(padWait(b.x, b.y)?.kind),
      swap = mine !== ROCKET && !!image(mine.image);
    // (in the smoke's night colours by night, as the launch's own)
    if (lit)
      return drawPuffs(g, [...ventOf(p.t, swap && swapShare(p.t) < 0.5 ? ROCKET : mine), ...(swap ? swapCloudOf(p.t, ROCKET, mine) : [])], x0, y0, s, night);
    // (followed, it's drawn by itself: drawRocketFar)
    if (apart) return;
    // (the old one fading out in the cloud as the new one fades in)
    const k = swap ? swapShare(p.t) : 0,
      bx = x0 + PAD.x * s,
      by = y0 + PAD.y * s;
    const old = image(ROCKET.image);
    if (k < 1 && old) {
      g.globalAlpha = 1 - k;
      drawFrame(g, old, ROCKET, 0, bx, by, s);
    }
    if (k > 0) {
      g.globalAlpha = k;
      drawFrame(g, image(mine.image)!, mine, 0, bx, by, s);
    }
    g.globalAlpha = 1;
    return;
  }
  const standing = p.kind === 'pad' || p.kind === 'rolling';
  // (on its pad it's drawn before the night's shade; rolling out of the assembly building, after the building's lit
  //  windows, shaded itself, or they'd shine through it: Dec 21, the user)
  if ((p.kind === 'pad') === lit) return;
  if (p.kind !== 'pad' && p.kind !== 'rolling') {
    const climb = p.kind === 'rising' ? p.climb : 0;
    drawPuffs(g, p.t < IGNITE_MS + ASCENT_MS + LINGER_MS ? smokeOf(p.t, climb, apart) : [], x0, y0, s, night);
    if (p.kind === 'gone' || apart) return;
  }
  // (the next one rolled out and standing: the pad's own; launched, the mission's)
  const r = standing ? ROCKET : rocketOf(padWait(b.x, b.y)?.kind),
    img = image(r.image) ?? image(ROCKET.image);
  if (!img) return;
  const climb = p.kind === 'rising' ? p.climb : 0;
  const at = p.kind === 'rolling' ? p : PAD;
  const frame = standing ? 0 : 1 + (Math.floor(now / 80) % 2);
  // (standing, it is drawn before the night's shade: it falls on it with the spaceport's)
  drawFrame(g, img, img === image(r.image) ? r : ROCKET, frame, x0 + (at.x + climb * DRIFT) * s, y0 + (at.y - climb) * s, s, p.kind === 'pad' ? 0 : shade);
}

/** The trail in the space view (drawTail), `t` ms after ignition on a climb of `climb` ms: whole till the rocket has left
 *  the flat map, then shorter and gone before half of the rest. */
export const climbSmoke = (t: number, climb: number): { t: number; thin: number } => ({
  t,
  thin: Math.max(0, Math.min(1, (t - LIFTOFF_MS) / ((climb - LIFTOFF_MS) * 0.45))),
});

/** Its trail behind a rocket that is drawn apart from its pad, `t` ms after ignition: on the zoomed-out map and in the
 *  space view (globe.ts). The puffs the map has there, the last TAIL_PX of the climb, tapering off; `thin` (0..1): how far
 *  it has got out of the air. From (x, y), the rocket's middle (device px), back along `angle` (its nose: radians,
 *  counter-clockwise from the right), `s` device px to an art pixel; `seen`: how much of its length shows; `half`: how far
 *  its base is below its middle (art px, as the pad draws it). */
export const TAIL_PX = 85;
export function drawTail(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  s: number,
  t: number,
  night: boolean,
  thin = 0,
  seen = 1,
  half = ROCKET.baseY / 2,
): void {
  // (past the map's sight it goes on as fast as it left it)
  const climb = climbAt(t) + Math.max(0, t - LIFTOFF_MS) * ((2 * CLIMB_PX) / ASCENT_MS),
    long = Math.min(climb, TAIL_PX * (1 - thin));
  const shown: [PuffSprite, number, number][] = [];
  for (let k = Math.max(0, Math.ceil((climb - long - 6) / TRAIL_PX)); 6 + k * TRAIL_PX <= climb; k++) {
    const back = climb - 6 - k * TRAIL_PX,
      r = Math.round((2 + hash(k, 9) * 2 + back * 0.01) * Math.sqrt(Math.max(0, 1 - back / long)));
    if (r < 1) continue;
    const sp = puffSprite(r, (k * 3) % SHAPES, night),
      off = (hash(k, 8) - 0.5) * 2.5,
      along = (half + back) * Math.SQRT2 * seen;
    const px = -Math.cos(angle) * along - Math.sin(angle) * off,
      py = Math.sin(angle) * along - Math.cos(angle) * off;
    shown.push([sp, Math.round(x + (Math.round(px) - sp.half) * s), Math.round(y + (Math.round(py) - sp.half) * s)]);
  }
  g.imageSmoothingEnabled = false;
  for (const [sp, px, py] of shown) g.drawImage(sp.outline, px, py, sp.outline.width * s, sp.outline.height * s);
  for (const [sp, px, py] of shown) g.drawImage(sp.fill, px, py, sp.fill.width * s, sp.fill.height * s);
}

/** The rocket alone, flying, its middle at (x, y) (device px), `s` device px to an art pixel: followed on the zoomed-out
 *  map; `shade`: the night's there (drawRocket); `r`: which rocket (its image `img`); `lit`: its engines (not yet as it
 *  counts down). */
export function drawRocketFar(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  s: number,
  now: number,
  shade = 0,
  r: RocketSprite = ROCKET,
  lit = true,
): void {
  g.imageSmoothingEnabled = false;
  const frame = lit ? 1 + (Math.floor(now / 80) % 2) : 0;
  // (its middle half way up its lean: its frame's top left on whole pixels)
  drawFrame(g, img, r, frame, Math.round(x - (r.baseX + r.baseY / 2) * s) + r.baseX * s, Math.round(y - (r.baseY / 2) * s) + r.baseY * s, s, shade);
}
