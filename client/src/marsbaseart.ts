// The cities' Mars bases on Mars' map, besides what stands in its tiles (their modules, crates, power lines and bare
// landers are the world's custom buildings and wires, drawn as the Moon's: renderer.ts, Mars' own art by custom.ts
// MARS_ART): the landers parked on the landing pads (cargo and crew), those coming down over their spot (Land on its
// way: its dashes), the rovers (marsmap.ts), my own ghosts (my blueprints, lit while a rover of mine holding a crate
// for one faces it; where my lander is to land), the bases' plots. The Rover Test Yard's modules and blueprints are
// drawn here too, in the same pixel style.
import {
  CARGO_LANDING_MS,
  DX,
  DY,
  MARS_BASE,
  MARS_CREW_LANDER_KIND,
  MARS_LANDER_KIND,
  MARS_W,
  defOf,
  plotOf,
  type Dir,
  type MarsBaseInfo,
  type ModuleId,
} from '@globalcity/shared';
import { flame, partsOf } from './landings.ts';
import type { RoverView } from './rovers.ts';

/** A lander's footprint (tiles a side): on its pad's middle, or on the bare ground. */
const LANDER = 3;
/** the dust the landers' engines blow up as they touch down (art/prototype/mars/rockets) */
export const TOUCHDOWN_DUST = 'mars-touchdown-dust';
type LanderKind = 'cargo' | 'crew';
/** A lander's sprite (the parked landers' own, upright, 48 x 48 art px over its 3x3), by kind. */
const LANDER_IMAGE: Record<LanderKind, string> = { cargo: MARS_LANDER_KIND, crew: MARS_CREW_LANDER_KIND };
/** mars-touchdown-dust.png: growing x3, thinning; its ground under the engines at (gx, gy) */
const DUST = { w: 56, h: 16, gx: 28, gy: 13 };
/** In each lander's sprite (art px from its top-left): its engines' bells, and the ground under its middle. */
const ENGINE: Record<LanderKind, { bells: { x: number; y: number }[]; ground: { x: number; y: number } }> = {
  cargo: { bells: [{ x: 17, y: 39 }, { x: 27, y: 39 }], ground: { x: 23, y: 42 } },
  crew: { bells: [{ x: 23, y: 33 }], ground: { x: 24, y: 43 } },
};
/** How high a lander is as it comes into view (art px); its dust flies from this low on. */
const HIGH_PX = 200,
  DUST_PX = 40;

type Img = (name: string) => HTMLImageElement | null;

const WHITE = '#ffffff',
  LIGHT = '#d8d8d8',
  MID = '#a8a8a8',
  GREY = '#808080',
  DARK = '#585858',
  ORANGE = '#ff8000',
  YELLOW = '#ffd800',
  BLUE = '#2850e0',
  SKY = '#58a8ff',
  GREEN = '#38c038',
  RED = '#e02020',
  SHADOW = 'rgba(0,0,0,0.31)';

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};
const px = (g: CanvasRenderingContext2D, c: string, x: number, y: number, w = 1, h = 1): void => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};
/** A box seen at skew 1: its top, its south face, its west face, its shadow east. */
function box(g: CanvasRenderingContext2D, x: number, y: number, w: number, d: number, h: number, top: string, south: string, west: string): void {
  g.fillStyle = SHADOW;
  for (let z = 0; z < h; z++) g.fillRect(x + w + z, y - z + Math.ceil(h / 2), 1, d);
  g.fillStyle = south;
  for (let z = 0; z < h; z++) g.fillRect(x + z, y + d - 1 - z, w, 1);
  g.fillStyle = west;
  for (let z = 0; z < h; z++) g.fillRect(x + z, y - z, 1, d);
  g.fillStyle = top;
  g.fillRect(x + h, y - h, w, d);
}
/** A sphere tank, r px, lit from the upper left; a band of colour round it. */
function sphere(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, band: string): void {
  g.fillStyle = SHADOW;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) g.fillRect(cx + x + 3, cy + y + 2, 1, 1);
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      const l = (x + y) / (2 * r);
      px(g, Math.abs(y) <= 1 ? band : l < -0.35 ? WHITE : l < 0.05 ? LIGHT : l < 0.4 ? MID : GREY, cx + x, cy + y);
    }
}
/** The fuel plant, 3x3: a process hall, the Sabatier column, a methane and an oxygen sphere, pipes. */
function fuelPlant(on: boolean): HTMLCanvasElement {
  const [c, g] = canvas(48, 48);
  px(g, 'rgba(0,0,0,0.18)', 4, 20, 38, 22);
  for (let i = 6; i < 40; i += 4) px(g, YELLOW, i, 41, 2, 1);
  box(g, 5, 24, 20, 14, 9, LIGHT, MID, GREY);
  for (let i = 0; i < 4; i++) px(g, DARK, 17 + i * 3, 17, 2, 3);
  px(g, on ? YELLOW : SKY, 9, 34, 3, 2);
  px(g, on ? YELLOW : SKY, 14, 34, 3, 2);
  px(g, DARK, 20, 32, 3, 5);
  const cx = 32,
    base = 32;
  g.fillStyle = SHADOW;
  for (let z = 0; z < 22; z++) g.fillRect(cx + 4 + Math.floor(z / 2), base - Math.floor(z / 2), 3, 1);
  for (let y = base - 24; y <= base; y++) {
    px(g, WHITE, cx - 3, y, 2);
    px(g, LIGHT, cx - 1, y, 2);
    px(g, MID, cx + 1, y, 2);
    px(g, GREY, cx + 3, y);
  }
  px(g, LIGHT, cx - 2, base - 26, 5, 2);
  for (let y = base - 20; y < base; y += 6) px(g, DARK, cx - 3, y, 7, 1);
  px(g, RED, cx, base - 28, 1, 2);
  sphere(g, 12, 13, 6, ORANGE);
  sphere(g, 40, 38, 5, BLUE);
  px(g, DARK, 18, 13, 12, 1);
  px(g, DARK, 36, 33, 1, 4);
  return c;
}
/** The battery, 3x2: four cabinets on a slab, their charge lamps green while its grid has power. */
function battery(on: boolean): HTMLCanvasElement {
  const [c, g] = canvas(48, 32);
  px(g, 'rgba(0,0,0,0.18)', 3, 9, 42, 20);
  for (let i = 0; i < 4; i++) {
    const x = 5 + i * 10;
    box(g, x, 14, 7, 11, 7, WHITE, LIGHT, MID);
    px(g, on ? GREEN : DARK, x + 1, 22, 5, 1);
    px(g, DARK, x + 2, 19, 3, 1);
  }
  return c;
}
/** A packed module: an upright crate, white with orange corner straps. */
function crate(): HTMLCanvasElement {
  const [c, g] = canvas(16, 16);
  px(g, SHADOW, 5, 13, 10, 2);
  px(g, LIGHT, 3, 4, 10, 2);
  px(g, WHITE, 3, 6, 10, 7);
  px(g, MID, 12, 6, 1, 7);
  px(g, GREY, 3, 12, 10, 1);
  px(g, ORANGE, 3, 6, 1, 7);
  px(g, ORANGE, 11, 6, 1, 7);
  px(g, ORANGE, 3, 4, 10, 1);
  px(g, DARK, 6, 8, 4, 2);
  return c;
}
/** the sprites drawn here, made once (the Rover Test Yard's modules) */
let made: { plant: [HTMLCanvasElement, HTMLCanvasElement]; battery: [HTMLCanvasElement, HTMLCanvasElement]; crate: HTMLCanvasElement } | null = null;
function own(): NonNullable<typeof made> {
  return (made ??= { plant: [fuelPlant(false), fuelPlant(true)], battery: [battery(false), battery(true)], crate: crate() });
}
export const crateImage = (): HTMLCanvasElement => own().crate;

/** A tile's x as close to the view as the map's wrap allows. */
const near = (x: number, v: RoverView): number => x + Math.round((v.x0 + v.x1) / 2 / MARS_W - x / MARS_W) * MARS_W;
const inView = (x: number, y: number, w: number, h: number, v: RoverView): boolean => x + w > v.x0 - 1 && x < v.x1 + 1 && y + h > v.y0 - 3 && y < v.y1 + 1;
/** What of my own base is drawn besides: where my lander picked is to land. */
export interface BaseGhosts {
  land: { x: number; y: number } | null;
}
/** A blueprint of mine to draw: its module, as the sprite `image`, its footprint's top-left; lit while a rover of mine
 *  holding a crate of it faces it. */
export interface PlanGhost {
  id: ModuleId;
  image: string;
  x: number;
  y: number;
  lit: boolean;
}

/** The blueprint colour: a pale blue line. */
const PLAN = '#a8d0ff';
/** A blueprint on the footprint from device px (x0, y0), w x h, `s` device px an art px: the module's sprite (`im`,
 *  standing on the footprint's bottom edge), faint; a dashed line round it. Lit (a rover faces it holding a crate for
 *  it): the sprite plainer, the line solid white. The Mars map's and the Rover Test Yard's. */
export function drawPlan(
  g: CanvasRenderingContext2D,
  im: CanvasImageSource | null,
  x0: number,
  y0: number,
  w: number,
  h: number,
  s: number,
  lit: boolean,
): void {
  if (im) {
    const iw = (im as { width: number }).width,
      ih = (im as { height: number }).height;
    g.globalAlpha = lit ? 0.75 : 0.35;
    g.imageSmoothingEnabled = false;
    g.drawImage(im, x0, y0 + h - Math.round(ih * s), Math.round(iw * s), Math.round(ih * s));
    g.globalAlpha = 1;
  }
  const t = Math.max(1, Math.round(s)),
    d = 2 * t;
  for (const [c, o] of [
    [SHADOW, t],
    [lit ? WHITE : PLAN, 0],
  ] as const) {
    g.fillStyle = c;
    const run = (x: number, y: number, len: number, across: boolean): void => {
      for (let k = 0; k < len; k += lit ? len : 2 * d) {
        const n = Math.min(lit ? len : d, len - k);
        if (across) g.fillRect(x + k + o, y + o, n, t);
        else g.fillRect(x + o, y + k + o, t, n);
      }
    };
    run(x0, y0, w, true);
    run(x0, y0 + h - t, w, true);
    run(x0, y0, h, false);
    run(x0 + w - t, y0, h, false);
  }
}

/** The landers in view: parked on the bases' pads, and coming down. Returns ms till one coming down needs drawing again
 *  (Infinity: none). */
export function drawMarsBases(
  g: CanvasRenderingContext2D,
  v: RoverView,
  close: boolean,
  now: number,
  bases: readonly MarsBaseInfo[],
  img: Img,
  ghosts: BaseGhosts | null,
  mineId: string | undefined,
  plans: readonly PlanGhost[] = [],
): number {
  let next = Infinity;
  const u = v.tile / 16;
  for (const b of bases) {
    const p = plotOf(b.site);
    const px = near(p.x, v);
    if (!inView(px - 4, p.y - 4, p.w + 8, p.h + 8, v)) continue;
    const dxw = px - p.x;
    const list: { y: number; f: () => void }[] = [];
    if (close) {
      const cargo = new Set((b.parkedCargo ?? []).map((q) => `${q.x},${q.y}`));
      for (const l of b.parked ?? [])
        list.push({ y: l.y + LANDER, f: () => drawLander(g, v, img, cargo.has(`${l.x},${l.y}`) ? 'cargo' : 'crew', l.x + dxw, l.y) });
    }
    // landers on their way down: the last CARGO_LANDING_MS over their spot; before, Land on its way, its dashes
    for (const c of b.coming ?? []) {
      const left = c.down - now;
      if (left <= 0) {
        // (down, till the map has it parked: standing there)
        if (close) list.push({ y: c.y + LANDER, f: () => drawLander(g, v, img, c.crew ? 'crew' : 'cargo', c.x + dxw, c.y) });
        continue;
      }
      if (left > CARGO_LANDING_MS) {
        if (b.ownerId === mineId) dashes(g, v, c.x + dxw, c.y);
        next = Math.min(next, left - CARGO_LANDING_MS);
        continue;
      }
      next = 0;
      list.push({ y: c.y + LANDER, f: () => drawDescent(g, v, img, c.crew ? 'crew' : 'cargo', c.x + dxw, c.y, left / CARGO_LANDING_MS) });
    }
    list.sort((a, q) => a.y - q.y);
    for (const d of list) d.f();
  }
  // my own: my blueprints (their sprites only close up), where my lander is to land
  for (const q of plans) {
    const d = defOf(q.id, MARS_BASE),
      x = near(q.x, v);
    if (!inView(x, q.y, d.w, d.h, v)) continue;
    const x0 = Math.round(v.dx(x)),
      y0 = Math.round(v.dy(q.y));
    drawPlan(g, close ? img(q.image) : null, x0, y0, Math.round(v.dx(x + d.w)) - x0, Math.round(v.dy(q.y + d.h)) - y0, Math.max(u, 0.5), q.lit);
  }
  // (not once my lander is on its way down there: it is drawn itself)
  const down = (l: { x: number; y: number }): boolean =>
    bases.some((b) => b.ownerId === mineId && b.coming?.some((c) => c.x === l.x && c.y === l.y && c.down - now <= CARGO_LANDING_MS));
  if (ghosts?.land && !down(ghosts.land)) {
    const l = ghosts.land;
    const x = near(l.x, v);
    if (close) {
      g.globalAlpha = 0.6;
      drawLander(g, v, img, 'cargo', x, l.y);
      g.globalAlpha = 1;
    }
    corners(g, v, x, l.y, LANDER, LANDER, close ? u : Math.max(u, 1));
  }
  return next;
}

/** Lander `kind` standing on the 3x3 tiles from (x, y) (their top-left), its shadow (the sprite's own) east of it. */
export function drawLander(g: CanvasRenderingContext2D, v: RoverView, img: Img, kind: LanderKind, x: number, y: number): void {
  const im = img(LANDER_IMAGE[kind]);
  if (!im) return;
  const u = v.tile / 16,
    h = Math.round(im.naturalHeight * u);
  g.imageSmoothingEnabled = false;
  g.drawImage(im, Math.round(v.dx(x)), Math.round(v.dy(y + LANDER)) - h, Math.round(im.naturalWidth * u), h);
}
/** The dust under lander `kind` on the 3x3 from (x, y), at its feet: frame `f` (growing 0..2, thinning 3), `alpha` of
 *  it. */
function dust(g: CanvasRenderingContext2D, v: RoverView, img: Img, kind: LanderKind, x: number, y: number, f: number, alpha = 1): void {
  const im = img(TOUCHDOWN_DUST);
  if (!im || alpha <= 0) return;
  const u = v.tile / 16,
    at = ENGINE[kind].ground,
    ox = Math.round(v.dx(x) + at.x * u),
    oy = Math.round(v.dy(y + LANDER) - (LANDER * 16 - at.y) * u);
  const left = Math.round(ox - DUST.gx * u),
    top = Math.round(oy - DUST.gy * u);
  g.globalAlpha = alpha;
  g.drawImage(im, f * DUST.w, 0, DUST.w, DUST.h, left, top, Math.round(ox + (DUST.w - DUST.gx) * u) - left, Math.round(oy + (DUST.h - DUST.gy) * u) - top);
  g.globalAlpha = 1;
}
/** A lander's flame (landings.ts flame) `n` art px long, drawn once: its bell at (n + 1, 1). */
const flames = new Map<number, HTMLCanvasElement>();
function flameImage(n: number): HTMLCanvasElement {
  let c = flames.get(n);
  if (c) return c;
  const [cv, g] = canvas(n + 3, n + 3);
  flame((ax, ay, col) => px(g, col, ax, ay), 0, Math.max(0, n - 7) * 70, n, { x: n + 1, y: 1 });
  flames.set(n, (c = cv));
  return c;
}
/** How high a lander coming down is (art px), `left` of its way still to go (1 .. 0): fast at first, then slower and
 *  slower, set down gently. */
export const descentLift = (left: number): number => Math.round(HIGH_PX * left * left);
/** How far a lander coming down is drawn from its spot (tiles): up the oblique view's up, to the right. */
export const descentOffset = (left: number): { x: number; y: number } => ({ x: descentLift(left) / 16, y: -descentLift(left) / 16 });
/** Lander `kind` coming down over the 3x3 from (x, y), `left` of its way still to go (1 .. 0), as the Moon's
 *  (landings.ts): its own sprite, upright, coming down the oblique view's up to just where it then stands; its shadow
 *  (the sprite's own) closing in from the east, darker as it nears; low down the dust its engine blows up, under it,
 *  thinning as it sets down. Its engine's flame: descentFlames, over the night's shade. */
export function drawDescent(g: CanvasRenderingContext2D, v: RoverView, img: Img, kind: LanderKind, x: number, y: number, left: number): void {
  const im = img(LANDER_IMAGE[kind]);
  if (!im) return;
  const { craft, shadow } = partsOf(im);
  const u = v.tile / 16,
    up = descentLift(left),
    w = Math.round(im.naturalWidth * u),
    h = Math.round(im.naturalHeight * u),
    x0 = Math.round(v.dx(x)),
    y0 = Math.round(v.dy(y + LANDER)) - h;
  // (it comes into view, not out of nothing)
  const fade = Math.min(1, (1 - left) / 0.05);
  g.imageSmoothingEnabled = false;
  g.globalAlpha = fade * (0.35 + 0.65 * (1 - up / HIGH_PX) ** 2);
  g.drawImage(shadow, x0 + Math.round(up * 0.6 * u), y0, w, h);
  g.globalAlpha = 1;
  if (up < DUST_PX) dust(g, v, img, kind, x, y, up > 24 ? 0 : up > 10 ? 1 : up > 3 ? 2 : 3, Math.min(1, (DUST_PX - up) / 10, up / 3));
  const lift = Math.round(up * u);
  g.globalAlpha = fade;
  g.drawImage(craft, x0 + lift, y0 - lift, w, h);
  g.globalAlpha = 1;
}
/** The flames of lander `kind` coming down (drawDescent), on its engine all the way: bright by night too (drawn over the
 *  night's shade, as the Moon's). `t` (ms): they flicker. */
function descentFlames(g: CanvasRenderingContext2D, v: RoverView, kind: LanderKind, x: number, y: number, left: number, t: number): void {
  const up = descentLift(left);
  if (up <= 0) return;
  const u = v.tile / 16,
    x0 = Math.round(v.dx(x)),
    y0 = Math.round(v.dy(y + LANDER)) - Math.round(LANDER * 16 * u);
  g.imageSmoothingEnabled = false;
  g.globalAlpha = Math.min(1, (1 - left) / 0.05);
  // (each flickers its own way; never past the ground)
  const e = ENGINE[kind];
  for (const [k, bell] of e.bells.entries()) {
    const n = Math.min(up + e.ground.y - bell.y, 7 + (Math.floor((t + k * 110) / 70) % 3)),
      f = flameImage(n);
    g.drawImage(f, x0 + Math.round((bell.x + up - n - 1) * u), y0 + Math.round((bell.y - up - 1) * u), Math.round(f.width * u), Math.round(f.height * u));
  }
  g.globalAlpha = 1;
}
/** What of the landers on Mars shines, over the night's shade: the flames of those coming down (drawDescent). Returns
 *  ms till it needs drawing again (0: every frame; Infinity: nothing on). */
export function drawMarsLit(g: CanvasRenderingContext2D, v: RoverView, close: boolean, now: number, bases: readonly MarsBaseInfo[]): number {
  if (!close) return Infinity;
  let next = Infinity;
  for (const b of bases)
    for (const c of b.coming ?? []) {
      const left = c.down - now;
      if (left <= 0 || left > CARGO_LANDING_MS) continue;
      const x = near(c.x, v);
      if (!inView(x, c.y - 13, LANDER + 13, LANDER + 13, v)) continue;
      descentFlames(g, v, c.crew ? 'crew' : 'cargo', x, c.y, left / CARGO_LANDING_MS, now);
      next = 0;
    }
  return next;
}
/** Land on its way: white dashes round the 3x3 it lands on. */
function dashes(g: CanvasRenderingContext2D, v: RoverView, x: number, y: number): void {
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.setLineDash([2, 2]);
  g.lineWidth = 1;
  g.strokeRect(Math.round(v.dx(x)) + 0.5, Math.round(v.dy(y)) + 0.5, Math.round(LANDER * v.tile) - 1, Math.round(LANDER * v.tile) - 1);
  g.setLineDash([]);
}
/** White corners round tiles (x, y) w x h, with their shadow. */
function corners(g: CanvasRenderingContext2D, v: RoverView, x: number, y: number, w: number, h: number, u: number): void {
  const x0 = v.dx(x),
    y0 = v.dy(y),
    x1 = v.dx(x + w),
    y1 = v.dy(y + h);
  const L = Math.max(3, Math.round(5 * u)),
    t = Math.max(1, Math.round(u));
  for (const [c, o] of [
    [SHADOW, t],
    [WHITE, 0],
  ] as const) {
    g.fillStyle = c;
    for (const [cx, cy, sx, sy] of [
      [x0, y0, 1, 1],
      [x1, y0, -1, 1],
      [x0, y1, 1, -1],
      [x1, y1, -1, -1],
    ]) {
      const ax = Math.round(cx + o - (sx < 0 ? L : 0)),
        ay = Math.round(cy + o - (sy < 0 ? t : 0));
      g.fillRect(ax, ay, L, t);
      g.fillRect(Math.round(cx + o - (sx < 0 ? t : 0)), Math.round(cy + o - (sy < 0 ? L : 0)), t, L);
    }
  }
}

/** the tile ahead of (x, y) facing dir */
export const aheadTile = (x: number, y: number, dir: Dir): { x: number; y: number } => ({ x: x + DX[dir], y: y + DY[dir] });

/** A thumbnail of a machine, the cable or a supply a cargo rocket carries, for its manifest (moonui.ts; a module's
 *  own: moonui.ts thumb): 32 x 32 art px, the rover sprite's first frame, a coil of cable, a crate. */
export function cargoThumb(id: string): HTMLCanvasElement {
  const [c, g] = canvas(32, 32);
  c.className = 'mb-thumb';
  c.setAttribute('aria-hidden', 'true');
  const fit = (im: CanvasImageSource, sx: number, sy: number, sw: number, sh: number): void => {
    const k = Math.min(32 / sw, 32 / sh, sw <= 16 ? 2 : 1);
    g.imageSmoothingEnabled = false;
    g.drawImage(im, sx, sy, sw, sh, Math.round((32 - sw * k) / 2), Math.round((32 - sh * k) / 2), Math.round(sw * k), Math.round(sh * k));
  };
  const file = (name: string, sw: number, sh: number): void => {
    const im = new Image();
    im.onload = () => fit(im, 0, 0, sw, sh);
    im.src = `/assets/buildings/${name}.png`;
  };
  if (id === 'rover') file('mars-rover', 16, 11);
  else if (id === 'cable') {
    // a drum of cable: black with a yellow stripe, on its side
    px(g, SHADOW, 10, 24, 16, 3);
    px(g, '#1c1c1c', 8, 10, 16, 14);
    px(g, DARK, 8, 10, 16, 2);
    px(g, YELLOW, 8, 16, 16, 2);
    px(g, GREY, 6, 9, 2, 16);
    px(g, GREY, 24, 9, 2, 16);
  } else fit(own().crate, 0, 0, 16, 16);
  return c;
}

/** The bases' plots (plotOf: the CHUNK x CHUNK plot each claimed site is in), outlined in their cities' colours. */
export function drawMarsPlots(
  g: CanvasRenderingContext2D,
  v: RoverView,
  bases: readonly MarsBaseInfo[],
  myId: string | null,
  dpr: number,
  avoid = { left: 0, top: 0 },
): void {
  g.save();
  const font = `${Math.round(12 * dpr)}px ui-monospace, Menlo, Consolas, monospace`;
  for (const b of bases) {
    const p = plotOf(b.site);
    const x = near(p.x, v);
    if (!inView(x, p.y, p.w, p.h, v)) continue;
    // (as the Earth's plots: the city's colour over a dark edge, mine thicker, its name in a chip at the top left)
    const own = b.ownerId === myId;
    const bw = Math.max(2, Math.round((own ? 3 : 2) * dpr)),
      inset = bw / 2 + 1;
    const x0 = Math.round(v.dx(x)) + inset,
      y0 = Math.round(v.dy(p.y)) + inset,
      x1 = Math.round(v.dx(x + p.w)) - inset,
      y1 = Math.round(v.dy(p.y + p.h)) - inset;
    for (const [style, lw] of [
      ['rgba(0,0,0,0.45)', bw + Math.max(2, Math.round(2 * dpr))],
      [b.color, bw],
    ] as [string, number][]) {
      g.strokeStyle = style;
      g.lineWidth = lw;
      g.strokeRect(x0, y0, x1 - x0, y1 - y0);
    }
    if (x1 - x0 < 90 * dpr) continue;
    g.font = font;
    g.textBaseline = 'top';
    g.textAlign = 'left';
    const tw = g.measureText(b.cityName).width,
      px = Math.round(6 * dpr),
      py = Math.round(4 * dpr);
    // (in the plot's part in view, out from under the panels, as the Earth's)
    const il = Math.round(avoid.left * dpr),
      it = Math.round(avoid.top * dpr);
    const lx = x1 - il >= tw + 3 * px ? Math.max(x0, il) : Math.max(x0, 0),
      ly = y1 - it >= 40 * dpr ? Math.max(y0, it) : Math.max(y0, 0);
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(lx + px, ly + py, tw + px, Math.round(16 * dpr));
    g.fillStyle = b.color;
    g.fillText(b.cityName, lx + px + px / 2, ly + py + Math.round(2 * dpr));
  }
  g.restore();
}

/** A module set down in the yard (roverpaint.ts), by its footprint: a solar array (2x2), a battery (3x2), a fuel plant
 *  (3x3); null while its picture loads. */
let yardSolar: HTMLImageElement | null = null;
export function yardModImage(w: number, h: number): CanvasImageSource | null {
  if (w === 3 && h === 2) return own().battery[1];
  if (w === 3 && h === 3) return own().plant[1];
  if (!yardSolar) {
    yardSolar = new Image();
    yardSolar.src = '/assets/buildings/moon_solar.png';
  }
  return yardSolar.complete && yardSolar.naturalWidth ? yardSolar : null;
}
