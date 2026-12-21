// The cities' Mars bases on Mars' map (shared/src/marsbase.ts): what each has built, packed and landed on its claimed
// site, as everyone sees it. The game's own sprites where they fit, as the play test had them (the Moon's solar
// arrays, ice mine and tank), the cargo and crew landers' own (CARGO_LANDER), and the few drawn here
// in the same pixel style: the fuel plant and the battery (oblique, skew 1), packed crates (upright), the tanks with a
// band of colour for what they hold, the cable on the ground. Drawn by the renderer under the machines (marsmap.ts),
// only what is in view; the sprites made once. A cargo lander on its way down comes down over its spot, firing, over the
// dust it blows up; Land on its way there, the spot's dashes.
import {
  CARGO_LANDING_MS,
  DX,
  DY,
  LANDER_W,
  MARS_CARGO,
  MARS_W,
  dropRect,
  type BaseModId,
  type Dir,
  type MarsBaseInfo,
  type MarsCargoId,
  plotOf,
} from '@globalcity/shared';
import type { RoverView } from './rovers.ts';

/** The images the customs layer loads (custom.ts): the Moon's modules; the landers' own (CARGO_LANDER) and the repair
 *  crews' robots load besides. */
export const MARS_BASE_IMAGES = {
  solar: 'moon_solar',
  icemine: 'moon_icemine',
  tank: 'moon_tank',
} as const;
/** the cargo and crew rockets' landers (client/public/assets/buildings/<name>.png, art/prototype/mars/rockets), and the
 *  dust their engines blow up as they touch down */
export const CARGO_LANDER = 'marscargo-lander',
  CREW_LANDER = 'marscrew-lander',
  TOUCHDOWN_DUST = 'mars-touchdown-dust';
/** Their frames, side by side, each w x h art px, standing on the ground at (gx, gy); upright, the plume of the firing
 *  ones hanging below the feet. The cargo lander: standing, firing, firing, unloaded; the crew's: standing, firing,
 *  firing. */
type LanderKind = 'cargo' | 'crew';
export type LanderFrame = 'standing' | 'firing' | 'unloaded';
const LANDER_ART: Record<LanderKind, { image: string; w: number; h: number; gx: number; gy: number }> = {
  cargo: { image: CARGO_LANDER, w: 48, h: 44, gx: 24, gy: 33 },
  crew: { image: CREW_LANDER, w: 32, h: 60, gx: 16, gy: 46 },
};
/** mars-touchdown-dust.png: growing x3, thinning; its ground under the engines at (gx, gy) */
const DUST = { w: 56, h: 16, gx: 28, gy: 13 };
/** How long the dust takes to thin after touchdown (ms). */
const DUST_AFTER_MS = 1_500;
/** the robots: the repair depots' crew sprite (crews.ts), 11 x 9 art px a frame: east, west, working east, working west */
export const ROBOT_IMAGE = 'crew';
const ROBOT_W = 11,
  ROBOT_H = 9;

type Img = (name: string) => CanvasImageSource | null;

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
/** what each tank's band says it holds */
const BAND: Record<'tankch4' | 'tanko2' | 'tankh2o', string> = { tankch4: ORANGE, tanko2: BLUE, tankh2o: SKY };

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
/** The Moon's tank with a band of colour round its middle: what it holds. */
function bandedTank(tank: CanvasImageSource, color: string): HTMLCanvasElement {
  const [c, g] = canvas(32, 32);
  g.drawImage(tank, 0, 0);
  const d = g.getImageData(0, 0, 32, 32);
  const [r, gg, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  for (let y = 0; y < 32; y++)
    for (let x = 0; x < 32; x++) {
      const k = (y * 32 + x) * 4;
      if (d.data[k + 3] < 250) continue;
      const v = d.data[k];
      if (Math.abs(x - y + 3) > 1 || v < 120 || d.data[k] !== d.data[k + 1]) continue;
      const l = v / 255;
      d.data[k] = r * l;
      d.data[k + 1] = gg * l;
      d.data[k + 2] = b * l;
    }
  g.putImageData(d, 0, 0);
  return c;
}

/** the sprites drawn here, made once (the tanks once the Moon's tank has loaded) */
let made: { plant: [HTMLCanvasElement, HTMLCanvasElement]; battery: [HTMLCanvasElement, HTMLCanvasElement]; crate: HTMLCanvasElement } | null = null;
const tanks = new Map<string, HTMLCanvasElement>();
function own(): NonNullable<typeof made> {
  return (made ??= { plant: [fuelPlant(false), fuelPlant(true)], battery: [battery(false), battery(true)], crate: crate() });
}
/** The crew stage's modules: the Moon's pictures (custom.ts loads them). */
export const MARS_CREW_IMAGES = { habitat: 'moon_habitat', lab: 'moon_lab', greenhouse: 'moon_hydroponics' } as const;
/** Module `kind`'s picture (on: working), or null while its image loads. */
export function modImage(kind: BaseModId, on: boolean, img: Img): CanvasImageSource | null {
  if (kind === 'fuelplant') return own().plant[on ? 1 : 0];
  if (kind === 'battery') return own().battery[on ? 1 : 0];
  if (kind === 'solar') return img(MARS_BASE_IMAGES.solar);
  if (kind === 'icemine') return img(MARS_BASE_IMAGES.icemine);
  if (kind === 'habitat' || kind === 'lab' || kind === 'greenhouse') return img(MARS_CREW_IMAGES[kind]);
  const tank = img(MARS_BASE_IMAGES.tank);
  if (!tank) return null;
  let t = tanks.get(kind);
  if (!t) tanks.set(kind, (t = bandedTank(tank, BAND[kind])));
  return t;
}
export const crateImage = (): HTMLCanvasElement => own().crate;

/** A tile's x as close to the view as the map's wrap allows. */
const near = (x: number, v: RoverView): number => x + Math.round((v.x0 + v.x1) / 2 / MARS_W - x / MARS_W) * MARS_W;
const inView = (x: number, y: number, w: number, h: number, v: RoverView): boolean => x + w > v.x0 - 1 && x < v.x1 + 1 && y + h > v.y0 - 3 && y < v.y1 + 1;
/** An image over tiles (x, y) w x h, its art 16 px a tile (taller ones reach up past the tile row). */
function put(g: CanvasRenderingContext2D, v: RoverView, im: CanvasImageSource, x: number, y: number, w: number, h: number, alpha = 1): void {
  const iw = (im as { width: number }).width,
    ih = (im as { height: number }).height;
  const s = v.tile / 16;
  const left = Math.round(v.dx(x)),
    bottom = Math.round(v.dy(y + h));
  if (alpha < 1) g.globalAlpha = alpha;
  g.drawImage(im, left, bottom - Math.round(ih * s), Math.round(iw * s), Math.round(ih * s));
  if (alpha < 1) g.globalAlpha = 1;
  void w;
}

/** What of my own base is drawn besides: where my robot picked would set down what it holds (its ghost), and where my
 *  cargo lander picked is to land (ok: it can). */
export interface BaseGhosts {
  drop: { kind: BaseModId; x: number; y: number; dir: Dir } | null;
  land: { x: number; y: number; ok: boolean } | null;
}

/** The bases in view (close: the map's tiles drawn; else a dot of the city's colour a module). Returns ms till a lander
 *  coming down needs drawing again (Infinity: none). */
export function drawMarsBases(
  g: CanvasRenderingContext2D,
  v: RoverView,
  close: boolean,
  now: number,
  bases: readonly MarsBaseInfo[],
  img: Img,
  ghosts: BaseGhosts | null,
  mineId: string | undefined,
): number {
  let next = Infinity;
  const u = v.tile / 16;
  for (const b of bases) {
    // (what stands anywhere in its plot, and the tall art over its edge: a few tiles round it)
    const p = plotOf(b.site);
    const px = near(p.x, v);
    if (!inView(px - 4, p.y - 4, p.w + 8, p.h + 8, v)) continue;
    const dxw = px - p.x;
    if (!close) {
      for (const m of b.mods) {
        const x0 = Math.round(v.dx(m.x + dxw)),
          y0 = Math.round(v.dy(m.y));
        g.fillStyle = b.color;
        g.fillRect(x0, y0, Math.max(2, Math.round(m.w * v.tile)), Math.max(2, Math.round(m.h * v.tile)));
      }
      continue;
    }
    // the cable on the ground, joined to its neighbours and to the modules it touches
    const cables = new Set<number>();
    for (let i = 0; i < b.cables.length; i += 2) cables.add(b.cables[i + 1] * MARS_W + b.cables[i]);
    const modAt = (x: number, y: number): boolean => b.mods.some((m) => x >= m.x && y >= m.y && x < m.x + m.w && y < m.y + m.h);
    for (let i = 0; i < b.cables.length; i += 2) {
      const x = b.cables[i],
        y = b.cables[i + 1];
      const link = (dx: number, dy: number): boolean => cables.has((y + dy) * MARS_W + ((x + dx + MARS_W) % MARS_W)) || modAt(x + dx, y + dy);
      const ox = v.dx(x + dxw),
        oy = v.dy(y);
      const r = (ax: number, ay: number, w: number, h: number, c: string): void => {
        g.fillStyle = c;
        g.fillRect(Math.round(ox + ax * u), Math.round(oy + ay * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(h * u)));
      };
      if (link(0, -1)) r(7, 0, 2, 9, '#1c1c1c');
      if (link(0, 1)) r(7, 8, 2, 8, '#1c1c1c');
      if (link(-1, 0)) r(0, 8, 9, 2, '#1c1c1c');
      if (link(1, 0)) r(7, 8, 9, 2, '#1c1c1c');
      r(6, 7, 4, 4, '#1c1c1c');
      r(7, 8, 2, 1, YELLOW);
    }
    // what stands, by its bottom row: modules, crates, landers
    const list: { y: number; f: () => void }[] = [];
    for (const m of b.mods)
      list.push({
        y: m.y + m.h,
        f: () => {
          const im = modImage(m.kind, !!m.on, img);
          // (one on a grid with no power: greyed, as the Moon's standing still)
          if (m.off) g.filter = 'grayscale(1) brightness(0.75)';
          if (im) put(g, v, im, m.x + dxw, m.y, m.w, m.h);
          g.filter = 'none';
          v.hits?.add('marsBase', { ownerId: b.ownerId, what: 'mod', id: m.id }, v.dx(m.x + dxw), v.dy(m.y), v.dx(m.x + dxw + m.w), v.dy(m.y + m.h));
        },
      });
    for (const c of b.crates)
      list.push({
        y: c.y + 1,
        f: () => {
          put(g, v, crateImage(), c.x + dxw, c.y, 1, 1);
          v.hits?.add('marsBase', { ownerId: b.ownerId, what: 'crate', id: c.id }, v.dx(c.x + dxw), v.dy(c.y), v.dx(c.x + dxw + 1), v.dy(c.y + 1));
        },
      });
    b.landers.forEach((l, k) => {
      // (a cargo lander unloaded, a crew lander standing; the dust still settling just after touchdown)
      const crew = !!l.crew,
        settling = now - l.at < DUST_AFTER_MS;
      if (settling) next = 0;
      list.push({
        y: l.y + 2,
        f: () => {
          if (crew) drawCrewLander(g, v, img, l.x + dxw, l.y, 'standing');
          else drawLander(g, v, img, 'cargo', l.x + dxw, l.y, 'unloaded');
          if (settling) dust(g, v, img, l.x + dxw, l.y, 3, 1 - (now - l.at) / DUST_AFTER_MS);
          v.hits?.add('marsBase', { ownerId: b.ownerId, what: 'lander', id: k }, v.dx(l.x + dxw), v.dy(l.y), v.dx(l.x + dxw + 2), v.dy(l.y + 2));
        },
      });
    });
    // cargo landers on their way down: the last CARGO_LANDING_MS over their spot; before, Land on its way, its dashes
    for (const c of b.coming ?? []) {
      const left = c.down - now;
      if (left <= 0) continue;
      if (left > CARGO_LANDING_MS) {
        if (b.ownerId === mineId) dashes(g, v, c.x + dxw, c.y);
        next = Math.min(next, left - CARGO_LANDING_MS);
        continue;
      }
      next = 0;
      const kind = c.crew ? 'crew' : 'cargo';
      list.push({ y: c.y + 2, f: () => drawDescent(g, v, img, kind, c.x + dxw, c.y, left / CARGO_LANDING_MS, now) });
    }
    list.sort((a, q) => a.y - q.y);
    for (const d of list) d.f();
  }
  // my own: the module my robot would set down, where my cargo lander is to land
  if (close && ghosts?.drop) {
    const d = ghosts.drop,
      def = MARS_CARGO[d.kind];
    const r = dropRect(d.x, d.y, d.dir, def.w!, def.h!);
    const im = modImage(d.kind, false, img);
    const x = near(r.x, v);
    if (im) put(g, v, im, x, r.y, r.w, r.h, 0.45);
    corners(g, v, x, r.y, r.w, r.h, u);
  }
  if (ghosts?.land) {
    const l = ghosts.land;
    const x = near(l.x, v);
    if (close) {
      if (!l.ok) g.filter = 'grayscale(1) brightness(0.6)';
      g.globalAlpha = 0.6;
      drawLander(g, v, img, 'cargo', x, l.y, 'standing', 0, false);
      g.globalAlpha = 1;
      g.filter = 'none';
    }
    corners(g, v, x, l.y, 2, 2, close ? u : Math.max(u, 1));
  }
  return next;
}

/** Lander `kind` standing on the 2x2 tiles from (x, y) (their top-left), its ground point on their middle, `lift` art px
 *  up off the ground, in `frame` (firing: one of its two by `now`); its shadow on the ground east of it (`shade`). */
export function drawLander(
  g: CanvasRenderingContext2D,
  v: RoverView,
  img: Img,
  kind: LanderKind,
  x: number,
  y: number,
  frame: LanderFrame,
  lift = 0,
  shade = true,
  now = 0,
): void {
  const a = LANDER_ART[kind],
    im = img(a.image);
  if (!im) return;
  const u = v.tile / 16,
    ox = Math.round(v.dx(x + LANDER_W / 2)),
    oy = Math.round(v.dy(y + LANDER_W / 2));
  if (shade) shadow(g, ox + Math.round((2 + lift * 0.5) * u), oy, (a.w / 2 - 4) * u, 3 * u, lift > 60 ? 0.08 : 0.3 - lift / 300);
  const f = frame === 'standing' ? 0 : frame === 'unloaded' && kind === 'cargo' ? 3 : frame === 'firing' ? 1 + (Math.floor(now / 90) % 2) : 0;
  const left = Math.round(ox - a.gx * u),
    top = Math.round(oy - (a.gy + lift) * u);
  g.imageSmoothingEnabled = false;
  // (a plume never below the ground it fires at: cut off at the feet's line)
  const cut = frame === 'firing';
  if (cut) {
    g.save();
    g.beginPath();
    g.rect(left, top, Math.round(a.w * u) + 2, oy + Math.round(u) - top);
    g.clip();
  }
  g.drawImage(im, f * a.w, 0, a.w, a.h, left, top, Math.round(ox + (a.w - a.gx) * u) - left, Math.round(oy + (a.h - a.gy - lift) * u) - top);
  if (cut) g.restore();
}
/** A crew lander on the 2x2 tiles from (x, y) (drawLander). */
export const drawCrewLander = (
  g: CanvasRenderingContext2D,
  v: RoverView,
  img: Img,
  x: number,
  y: number,
  frame: 'standing' | 'firing',
  lift = 0,
  now = 0,
): void => drawLander(g, v, img, 'crew', x, y, frame, lift, true, now);
/** A dark oval on the ground round (cx, cy) (device px), rx x ry. */
function shadow(g: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, alpha: number): void {
  if (alpha <= 0.02) return;
  g.globalAlpha *= alpha;
  g.fillStyle = '#000000';
  g.beginPath();
  g.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha /= alpha;
}
/** The dust under a lander on the 2x2 from (x, y): frame `f` (growing 0..2, thinning 3), `alpha` of it. */
function dust(g: CanvasRenderingContext2D, v: RoverView, img: Img, x: number, y: number, f: number, alpha = 1): void {
  const im = img(TOUCHDOWN_DUST);
  if (!im || alpha <= 0) return;
  const u = v.tile / 16,
    ox = Math.round(v.dx(x + LANDER_W / 2)),
    oy = Math.round(v.dy(y + LANDER_W / 2));
  const left = Math.round(ox - DUST.gx * u),
    top = Math.round(oy - DUST.gy * u);
  g.globalAlpha = alpha;
  g.drawImage(im, f * DUST.w, 0, DUST.w, DUST.h, left, top, Math.round(ox + (DUST.w - DUST.gx) * u) - left, Math.round(oy + (DUST.h - DUST.gy) * u) - top);
  g.globalAlpha = 1;
}
/** How high a lander coming down is (art px), `left` of its way still to go (1 .. 0). */
export const descentLift = (left: number): number => Math.round(left * left * 200);
/** Lander `kind` coming down over the 2x2 from (x, y), `left` of its way still to go (1 .. 0): high up, its engines
 *  firing all the way, slowing; its shadow closing in from the east, and the dust it blows up as it nears the ground. */
export function drawDescent(g: CanvasRenderingContext2D, v: RoverView, img: Img, kind: LanderKind, x: number, y: number, left: number, now: number): void {
  const lift = descentLift(left);
  drawLander(g, v, img, kind, x, y, 'firing', lift, true, now);
  // (the dust: blown up as the plume reaches the ground, growing as it comes down)
  if (lift < 36) dust(g, v, img, x, y, lift > 22 ? 0 : lift > 8 ? 1 : 2, Math.min(1, (36 - lift) / 8));
}
/** Land on its way: white dashes round the 2x2 it lands on. */
function dashes(g: CanvasRenderingContext2D, v: RoverView, x: number, y: number): void {
  g.strokeStyle = 'rgba(255,255,255,0.8)';
  g.setLineDash([2, 2]);
  g.lineWidth = 1;
  g.strokeRect(Math.round(v.dx(x)) + 0.5, Math.round(v.dy(y)) + 0.5, Math.round(2 * v.tile) - 1, Math.round(2 * v.tile) - 1);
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

/** A robot at (x, y) (its tile's middle, fractional on its way) facing `dir` (east or west as last faced), working or
 *  not; what its arm holds as a little crate over it. */
export function drawRobot(
  g: CanvasRenderingContext2D,
  v: RoverView,
  im: CanvasImageSource,
  x: number,
  y: number,
  west: boolean,
  working: boolean,
  carry: boolean,
  u: number,
): void {
  const s = Math.max(u, 0.5);
  const left = Math.round(v.dx(x) - 5.5 * s),
    top = Math.round(v.dy(y) - 3.5 * s);
  g.drawImage(im, ((working ? 2 : 0) + (west ? 1 : 0)) * ROBOT_W, 0, ROBOT_W, ROBOT_H, left, top, Math.round(ROBOT_W * s), Math.round(ROBOT_H * s));
  if (carry) {
    const r = (ax: number, ay: number, w: number, h: number, c: string): void => {
      g.fillStyle = c;
      g.fillRect(Math.round(left + ax * s), Math.round(top + ay * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
    };
    r(2, -4, 7, 5, WHITE);
    r(2, -4, 1, 5, ORANGE);
    r(8, -4, 1, 5, ORANGE);
    r(2, 0, 7, 1, MID);
  }
}
/** the tile ahead of (x, y) facing dir */
export const aheadTile = (x: number, y: number, dir: Dir): { x: number; y: number } => ({ x: x + DX[dir], y: y + DY[dir] });

/** A thumbnail of what a cargo rocket carries, for its manifest (moonui.ts): 32 x 32 art px, the module's own picture
 *  (the Moon's from its file, as it loads), a robot or rover sprite's first frame, a coil of cable. */
export function cargoThumb(id: MarsCargoId): HTMLCanvasElement {
  const [c, g] = canvas(32, 32);
  c.className = 'mb-thumb';
  c.setAttribute('aria-hidden', 'true');
  const fit = (im: CanvasImageSource, sx: number, sy: number, sw: number, sh: number): void => {
    const k = Math.min(32 / sw, 32 / sh, sw <= 16 ? 2 : 1);
    g.imageSmoothingEnabled = false;
    g.drawImage(im, sx, sy, sw, sh, Math.round((32 - sw * k) / 2), Math.round((32 - sh * k) / 2), Math.round(sw * k), Math.round(sh * k));
  };
  const file = (name: string, sx: number, sy: number, sw: number, sh: number, then?: (im: HTMLImageElement) => CanvasImageSource): void => {
    const im = new Image();
    im.onload = () => {
      const src = then ? then(im) : im;
      fit(src, sx, sy, sw || (src as HTMLImageElement).width, sh || (src as HTMLImageElement).height);
    };
    im.src = `/assets/buildings/${name}.png`;
  };
  if (id === 'fuelplant') fit(own().plant[0], 0, 0, 48, 48);
  else if (id === 'battery') fit(own().battery[1], 0, 0, 48, 32);
  else if (id === 'solar') file(MARS_BASE_IMAGES.solar, 0, 0, 32, 32);
  else if (id === 'icemine') file(MARS_BASE_IMAGES.icemine, 0, 0, 80, 80);
  else if (id === 'habitat' || id === 'lab' || id === 'greenhouse') file(MARS_CREW_IMAGES[id], 0, 0, 0, 0);
  else if (id === 'water' || id === 'oxygen' || id === 'food') fit(own().crate, 0, 0, 16, 16);
  else if (id === 'tankch4' || id === 'tanko2' || id === 'tankh2o') file(MARS_BASE_IMAGES.tank, 0, 0, 32, 32, (im) => bandedTank(im, BAND[id]));
  else if (id === 'robot') file(ROBOT_IMAGE, 0, 0, ROBOT_W, ROBOT_H);
  else if (id === 'rover') file('mars-rover', 0, 0, 16, 11);
  else {
    // a drum of cable: black with a yellow stripe, on its side
    px(g, SHADOW, 10, 24, 16, 3);
    px(g, '#1c1c1c', 8, 10, 16, 14);
    px(g, DARK, 8, 10, 16, 2);
    px(g, YELLOW, 8, 16, 16, 2);
    px(g, GREY, 6, 9, 2, 16);
    px(g, GREY, 24, 9, 2, 16);
  }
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
    yardSolar.src = `/assets/buildings/${MARS_BASE_IMAGES.solar}.png`;
  }
  return yardSolar.complete && yardSolar.naturalWidth ? yardSolar : null;
}
