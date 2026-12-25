// The cities' Mars bases on Mars' map, besides what stands in its tiles (their modules, crates, power lines and bare
// landers are the world's custom buildings and wires, drawn as the Moon's: renderer.ts, Mars' own art by custom.ts
// MARS_ART): the landers parked on the landing pads (cargo and crew), those coming down over their spot (Land on its
// way: its dashes), the rovers (marsmap.ts), my own ghosts (my blueprints, lit while a rover of mine holding a crate
// for one faces it; where my lander is to land), the bases' plots. The Rover Test Yard's modules and blueprints are
// drawn here too, in the same pixel style.
import {
  CARGO_LANDING_MS,
  DX,
  LANDER_UP_MS,
  DY,
  MARS_CREW_LANDER_KIND,
  MARS_LANDER_KIND,
  MARS_W,
  isLineId,
  isRoomId,
  planRect,
  stationKind,
  type StationSide,
  CHUNK,
  hasPlot,
  plotOf,
  type PlotAt,
  type Dir,
  type MarsBaseInfo,
  type MarsWreck,
  type ShopId,
  MARS_BASE,
  isDomeId,
  wrapX,
} from '@globalcity/shared';
import { FLAME, drawAloft, liftOf, onDevice, partsOf } from './landings.ts';
import { domeBuild, domeStage, roomLayer } from './marsdome.ts';
import { STATION_KINDS, stationPicture } from './marsstation.ts';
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
  cargo: {
    bells: [
      { x: 17, y: 39 },
      { x: 27, y: 39 },
    ],
    ground: { x: 23, y: 42 },
  },
  crew: { bells: [{ x: 23, y: 33 }], ground: { x: 24, y: 43 } },
};
/** How high a lander is as it comes into view (art px); its dust flies from this low on. */
const DUST_PX = 40;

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
/** A line of art px from (x0, y0) to (x1, y1), `w` px thick. */
function line(g: CanvasRenderingContext2D, c: string, x0: number, y0: number, x1: number, y1: number, w = 1): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) px(g, c, Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), w, w);
}
/** A cargo lander that crashed, 48 x 48 art px over its 3x3, from its sprite's own pixels (`craft`: landings.ts
 *  partsOf): tipped over on the scorched ground, its west end dug in, its east legs in the air, one leg torn off and
 *  lying by it, its cargo burst, bits of it strewn about. */
function landerWreck(craft: HTMLCanvasElement): HTMLCanvasElement {
  const [c, g] = canvas(48, 48);
  const src = craft.getContext('2d')!.getImageData(0, 0, 48, 48).data;
  const at = (x: number, y: number): string | null => {
    const i = (y * 48 + x) * 4;
    return src[i + 3] === 255 ? `rgb(${src[i]},${src[i + 1]},${src[i + 2]})` : null;
  };
  // (the same bits each time)
  let seed = 7;
  const rnd = (): number => (seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff) / 0x7fffffff;
  // the scorch: dark in the middle, out to its ragged edge
  for (let y = 0; y < 48; y++)
    for (let x = 0; x < 48; x++) {
      const d = Math.hypot((x - 23) / 22, (y - 35) / 12) + 0.16 * Math.sin(x * 0.9 + y * 0.4) * Math.cos(y * 0.7 - x * 0.3);
      // (blast streaks out from it)
      const ray = Math.cos(Math.atan2((y - 35) * 1.8, x - 23) * 7) > 0.6 ? 0.25 : 0;
      if (d < 0.5) px(g, 'rgba(24,12,6,0.62)', x, y);
      else if (d < 0.8) px(g, 'rgba(24,12,6,0.45)', x, y);
      else if (d < 1.05 + ray && (x + y) % 2 === 0) px(g, 'rgba(24,12,6,0.32)', x, y);
    }
  // bits strewn about: panels, grey scraps, the cargo's orange
  for (let i = 0; i < 40; i++) {
    const a = rnd() * 2 * Math.PI,
      r = 0.45 + rnd() * 0.6;
    const x = Math.round(23 + Math.cos(a) * r * 22),
      y = Math.round(35 + Math.sin(a) * r * 11);
    if (x < 1 || x > 46 || y < 22 || y > 46) continue;
    const k = rnd();
    const col = k < 0.3 ? WHITE : k < 0.55 ? LIGHT : k < 0.75 ? GREY : k < 0.88 ? ORANGE : DARK;
    const big = rnd() < 0.3;
    px(g, SHADOW, x + 1, y, 1, 1);
    px(g, col, x, y, big ? 2 : 1, 1);
  }
  // the hull tipped over: the sprite turned (its west end down), dug into the ground; the shadow east
  const TOP = 26,
    BOTTOM = 44,
    GROUND = 41,
    TURN = -0.45;
  // (the leg at the front left torn off: drawn lying apart)
  const torn = (x: number, y: number): boolean => x < 11 && y > 32;
  const cos = Math.cos(TURN),
    sin = Math.sin(TURN),
    mx = 24,
    my = GROUND - 9;
  const from = (X: number, Y: number): string | null => {
    // (where (X, Y) comes from: turned back)
    const x = Math.round(mx + (X - mx) * cos + (Y - my) * sin),
      y = Math.round(my - (X - mx) * sin + (Y - my) * cos) + (BOTTOM - GROUND);
    if (x < 0 || x > 47 || y < TOP || y > BOTTOM || torn(x, y)) return null;
    return at(x, y);
  };
  const hull: [number, number, string][] = [];
  for (let Y = 0; Y < 48; Y++)
    for (let X = 0; X < 48; X++) {
      const col = from(X, Y);
      if (col) hull.push([X, Y, col]);
    }
  // (its lowest part a pixel into the ground)
  const sink = GROUND + 2 - Math.max(...hull.map((q) => q[1]));
  for (const [X, Y] of hull) px(g, SHADOW, X + 3, Math.max(Y + sink + 2, GROUND - 3 + ((X + Y) % 3)));
  for (const [X, Y, col] of hull) px(g, col, X, Y + sink);
  // (burnt: soot over its west end, dug in; a gash torn in its side)
  for (const [X, Y] of hull) if (Math.imul(X * 73 + Y * 151, 2_654_435_761) >>> 28 < (26 - X) / 2) px(g, 'rgba(20,12,8,0.55)', X, Y + sink);
  line(g, '#1c1c1c', 18, GROUND - 2, 23, GROUND - 7);
  line(g, DARK, 19, GROUND - 2, 24, GROUND - 7);
  // the torn-off leg, lying on the ground to the west
  for (let y = 33; y <= BOTTOM; y++)
    for (let x = 0; x < 11; x++) {
      const col = at(x, y);
      if (!col) continue;
      // (on its side: turned a quarter)
      const lx = 2 + (BOTTOM - y),
        ly = 46 - (10 - x);
      px(g, SHADOW, lx + 1, ly + 1);
      px(g, col, lx, ly);
    }
  // the burst cargo: a crate on its side, split, its straps orange
  box(g, 36, 44, 7, 4, 3, LIGHT, WHITE, MID);
  px(g, ORANGE, 40, 41, 1, 4);
  px(g, '#1c1c1c', 41, 42, 2, 1);
  px(g, ORANGE, 44, 46, 2, 1);
  return c;
}
/** the sprites drawn here, made once (the Rover Test Yard's modules) */
let made: { plant: [HTMLCanvasElement, HTMLCanvasElement]; battery: [HTMLCanvasElement, HTMLCanvasElement]; crate: HTMLCanvasElement } | null = null;
function own(): NonNullable<typeof made> {
  return (made ??= { plant: [fuelPlant(false), fuelPlant(true)], battery: [battery(false), battery(true)], crate: crate() });
}
/** The crashed lander's picture (landerWreck), made once lander sprite `im` is in. */
const wrecks = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
export function landerWreckImage(im: HTMLImageElement): HTMLCanvasElement {
  let c = wrecks.get(im);
  if (!c) wrecks.set(im, (c = landerWreck(partsOf(im).craft)));
  return c;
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
  id: ShopId;
  image: string;
  x: number;
  y: number;
  /** a freight station's: the gate of a dome it goes at */
  side?: StationSide;
  lit: boolean;
  /** the workshop's: how much of it is made, 0..1 */
  done?: number;
}

/** The blueprint colour: a pale blue line. */
const PLAN = '#a8d0ff';
/** A blueprint on the footprint from device px (x0, y0), w x h, `s` device px an art px: the module's sprite (`im`,
 *  standing on the footprint's bottom edge), faint; a dashed line round it. Lit (a rover faces it holding a crate for
 *  it): the sprite plainer, the line solid white. `done` (0..1): that much of it stands, from the ground up, the edge
 *  it has got to in the line's colour. The Mars map's and the Rover Test Yard's. */
export function drawPlan(
  g: CanvasRenderingContext2D,
  im: CanvasImageSource | null,
  x0: number,
  y0: number,
  w: number,
  h: number,
  s: number,
  lit: boolean,
  done = 0,
): void {
  if (im) {
    const iw = (im as { width: number }).width,
      ih = (im as { height: number }).height;
    g.globalAlpha = lit ? 0.75 : 0.35;
    g.imageSmoothingEnabled = false;
    g.drawImage(im, x0, y0 + h - Math.round(ih * s), Math.round(iw * s), Math.round(ih * s));
    g.globalAlpha = 1;
    const rows = Math.round(ih * done),
      dh = Math.round(rows * s);
    if (rows > 0) {
      g.drawImage(im, 0, ih - rows, iw, rows, x0, y0 + h - dh, Math.round(iw * s), dh);
      if (rows < ih) {
        g.fillStyle = PLAN;
        g.globalAlpha = 0.6;
        g.fillRect(x0, y0 + h - dh, Math.round(w), Math.max(1, Math.round(s)));
        g.globalAlpha = 1;
      }
    }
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

/** The tiles of power cable, track and pipe to be laid: a dashed line through the middle of each, the way its line goes; two
 *  for track, a thick one for pipe. All at once: there may be hundreds. */
function drawLinePlans(g: CanvasRenderingContext2D, v: RoverView, plans: readonly PlanGhost[], s: number): void {
  const lines = plans.filter((q) => isLineId(q.id));
  if (!lines.length) return;
  const on = new Set(lines.map((q) => `${q.id}:${wrapX(q.x)},${q.y}`)),
    t = Math.max(1, Math.round(s));
  const rects: number[] = [];
  for (const q of lines) {
    const x = near(q.x, v);
    if (!inView(x, q.y, 1, 1, v)) continue;
    const at = (dx: number, dy: number): boolean => on.has(`${q.id}:${wrapX(q.x + dx)},${q.y + dy}`);
    const down = at(0, -1) || at(0, 1),
      across = at(-1, 0) || at(1, 0) || !down;
    const x0 = Math.round(v.dx(x)),
      y0 = Math.round(v.dy(q.y)),
      n = Math.round(v.dx(x + 1)) - x0,
      mid = Math.floor((n - t) / 2);
    for (let k = t; k < n; k += 4 * t) {
      const len = Math.min(2 * t, n - k);
      for (const r of q.id === 'track' ? [-2 * t, 2 * t] : q.id === 'pipe' ? [-t, 0, t] : [0]) {
        if (across) rects.push(x0 + k, y0 + mid + r, len, t);
        if (down) rects.push(x0 + mid + r, y0 + k, t, len);
      }
    }
  }
  for (const [c, o] of [
    [SHADOW, t],
    [PLAN, 0],
  ] as const) {
    g.fillStyle = c;
    g.beginPath();
    for (let i = 0; i < rects.length; i += 4)
      g.rect(rects[i] + (rects[i + 2] === t ? o : 0), rects[i + 1] + (rects[i + 2] === t ? 0 : o), rects[i + 2], rects[i + 3]);
    g.fill();
  }
}

/** Base `b`'s plots, its site's first (it has that one before anything has landed too). */
const landOfBase = (b: MarsBaseInfo): PlotAt[] => {
  const p = plotOf(b.site);
  return [[p.cx, p.cy], ...(b.plots ?? [])];
};

/** The images key of a base's iron meteorite, 1 tile. */
export const METEORITE_IMAGE = 'mars_meteorite',
  /** in a rover's arm, 7 x 5 art px (marsmap.ts); melting in a workshop: its frames, as its work's */
  METEORITE_HELD = 'mars_meteorite-held',
  MELT_IMAGE = 'mars_workshop-melt';
/** The meteorites on the ground, and the landers in view: parked on the bases' pads, and coming down. Returns ms till one coming down needs drawing again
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
    const plots = landOfBase(b),
      x0 = plots[0][0] * CHUNK,
      dxw = near(x0, v) - x0;
    // (its iron meteorite, out past the plots)
    const rock = close && b.meteorite ? img(METEORITE_IMAGE) : null;
    if (rock) {
      const { x, y } = b.meteorite!,
        mx = near(x, v);
      if (inView(mx, y, 1, 1, v)) {
        const px = Math.round(v.dx(mx)),
          py = Math.round(v.dy(y));
        g.imageSmoothingEnabled = false;
        g.drawImage(rock, px, py, Math.round(v.dx(mx + 1)) - px, Math.round(v.dy(y + 1)) - py);
      }
    }
    // (its landers in the air are up and to the right of it)
    const air = b.leaving?.length ? CLIMB_PX / 16 : b.coming?.length ? 13 : 0;
    if (!plots.some(([cx, cy]) => inView(cx * CHUNK + dxw - 4, cy * CHUNK - 4 - air, CHUNK + 8 + air, CHUNK + 8 + air, v))) continue;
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
      list.push({ y: c.y + LANDER, f: () => drawDescent(g, v, img, c.crew ? 'crew' : 'cargo', c.x + dxw, c.y, { down: 1 - left / CARGO_LANDING_MS }) });
    }
    // landers lifting off, for LANDER_UP_MS
    for (const q of b.leaving ?? []) {
      const l = liftoffNow(q, now);
      if (!l) continue;
      next = 0;
      list.push({ y: q.y + LANDER, f: () => drawDescent(g, v, img, q.crew ? 'crew' : 'cargo', q.x + dxw, q.y, l) });
    }
    list.sort((a, q) => a.y - q.y);
    for (const d of list) d.f();
  }
  // my own: my blueprints (their sprites only close up), where my lander is to land
  drawLinePlans(g, v, plans, Math.max(u, 0.5));
  for (const q of plans) {
    if (isLineId(q.id)) continue;
    const d = planRect(q),
      x = near(q.x, v);
    if (!inView(x, q.y, d.w, d.h, v)) continue;
    const x0 = Math.round(v.dx(x)),
      y0 = Math.round(v.dy(q.y));
    const w = Math.round(v.dx(x + d.w)) - x0,
      h = Math.round(v.dy(q.y + d.h)) - y0;
    // (a room's picture stands out past its floor: marsdome.ts; a freight station's, mine's or smelter's too: marsstation.ts)
    const room = (isRoomId(q.id) || STATION_KINDS.has(`moon_${q.id}`)) && close ? img(q.image) : null;
    if (room) {
      const l = isRoomId(q.id) ? roomLayer({ id: q.id, x: 0, y: 0 }) : stationPicture(q.side ? stationKind(q.side) : `moon_${q.id}`, 0, 0),
        done = Math.round(room.naturalHeight * (q.done ?? 0));
      g.imageSmoothingEnabled = false;
      const at = (from: number, rows: number, a: number): void => {
        if (rows <= 0) return;
        const y1 = Math.round(v.dy(q.y + l.y) + from * u);
        g.globalAlpha = a;
        g.drawImage(
          room,
          0,
          from,
          room.naturalWidth,
          rows,
          Math.round(v.dx(x + l.x)),
          y1,
          Math.round(room.naturalWidth * u),
          Math.round(v.dy(q.y + l.y) + (from + rows) * u) - y1,
        );
        g.globalAlpha = 1;
      };
      at(0, room.naturalHeight - done, 0.35);
      at(room.naturalHeight - done, done, 1);
    }
    // (a dome goes up in stages of its own)
    if (close && isDomeId(q.id) && q.done) {
      const need = MARS_BASE.recipes[q.id]!,
        l = domeBuild(q.id),
        sheet = img(l.image);
      if (sheet) {
        const fw = sheet.naturalWidth / l.frames,
          x1 = Math.round(v.dx(x + l.x)),
          y1 = Math.round(v.dy(q.y + l.y));
        g.imageSmoothingEnabled = false;
        g.drawImage(
          sheet,
          domeStage(q.done * (need.steel + need.glass), need) * fw,
          0,
          fw,
          sheet.naturalHeight,
          x1,
          y1,
          Math.round(v.dx(x + l.x + l.w)) - x1,
          Math.round(v.dy(q.y + l.y + l.h)) - y1,
        );
        drawPlan(g, null, x0, y0, w, h, Math.max(u, 0.5), q.lit);
        continue;
      }
    }
    drawPlan(g, close && !room ? img(q.image) : null, x0, y0, w, h, Math.max(u, 0.5), q.lit, q.done);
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
/** A lander's flame `n` art px long, straight down as the landers stand, drawn once: its bell at (2, 0). */
const flames = new Map<number, HTMLCanvasElement>();
function flameImage(n: number): HTMLCanvasElement {
  let c = flames.get(n);
  if (c) return c;
  const [cv, g] = canvas(5, Math.max(1, n));
  for (let i = 0; i < n; i++) {
    const half = i < 1 ? 1 : i < n * 0.6 ? 2 : i < n - 1 ? 1 : 0;
    for (let k = -half; k <= half; k++) px(g, Math.abs(k) === 2 ? '#ff7f00' : FLAME[Math.floor((i / n) * FLAME.length)], 2 + k, i);
  }
  flames.set(n, (c = cv));
  return c;
}
/** The crew lander alone, lifting off, its middle at (x, y) (device px), `s` device px to an art px: followed between the
 *  map and the space view. `t` (ms): its flame flickers. */
export function drawCrewLanderFar(g: CanvasRenderingContext2D, im: HTMLImageElement, x: number, y: number, s: number, t: number): void {
  const { craft } = partsOf(im),
    f = flameImage(flameLength(t)),
    e = ENGINE.crew.bells[0];
  const x0 = Math.round(x - (craft.width * s) / 2),
    y0 = Math.round(y - (craft.height * s) / 2);
  g.imageSmoothingEnabled = false;
  g.drawImage(f, x0 + Math.round((e.x - 2) * s), y0 + Math.round(e.y * s), Math.round(f.width * s), Math.round(f.height * s));
  g.drawImage(craft, x0, y0, Math.round(craft.width * s), Math.round(craft.height * s));
}
/** A flame's length at `t` (ms; art px): it flickers. */
const flameLength = (t: number): number => 9 + (Math.floor(t / 70) % 3) * 2;
/** How high a lander coming down is (art px), `left` of its way still to go (1 .. 0): as the Moon's (landings.ts). */
export const descentLift = (left: number): number => liftOf(1 - left);
/** How far a lander coming down is drawn from its spot (tiles): up the oblique view's up, to the right. */
export const descentOffset = (left: number): { x: number; y: number } => ({ x: descentLift(left) / 16, y: -descentLift(left) / 16 });
/** How high a lander lifting off is (art px), a share `s` of LANDER_UP_MS after its engines light: faster and faster, its
 *  tanks emptying. */
const CLIMB_PX = 420;
const climbLift = (s: number): number => CLIMB_PX * s ** 2.2;
/** How far it is drawn from its spot (tiles), as descentOffset. */
export const climbOffset = (s: number): { x: number; y: number } => ({ x: climbLift(s) / 16, y: -climbLift(s) / 16 });
/** How high lander `l` is (art px), on its way down or up. */
const aloftLift = (l: Aloft): number => (l.up ? climbLift(1 - l.down) : liftOf(l.down));
/** A lander on its way down or up: `down` of its way down done (0 .. 1); `up`: lifting off
 *  (`down` then the share of its way up still to go), `age` ms since it lit its engines. As the Moon's LanderNow. */
type Aloft = { down: number; up?: true; age?: number };
/** Lander q of a base lifting off, at `now`: on its way up, or null (not yet, or gone). */
const liftoffNow = (q: { up: number }, now: number): Aloft | null => {
  const age = now - q.up;
  return age >= 0 && age < LANDER_UP_MS ? { down: 1 - age / LANDER_UP_MS, up: true, age } : null;
};
/** Lander `kind` over the 3x3 from (x, y), on its way down or up (`l`), as the Moon's (landings.ts drawAloft): its own
 *  sprite, upright, on the oblique view's up, just where it stands at the bottom; its shadow closing in from the east,
 *  darker as it nears; low down the dust its engine blows up, under it, thinning as it sets down (lifting off: the
 *  other way round). Its engine's flame: flamesOf, over the night's shade. */
export function drawDescent(g: CanvasRenderingContext2D, v: RoverView, img: Img, kind: LanderKind, x: number, y: number, l: Aloft): void {
  const im = img(LANDER_IMAGE[kind]);
  if (!im) return;
  const u = v.tile / 16,
    up = onDevice(aloftLift(l), u);
  const dusty =
    up < DUST_PX ? () => dust(g, v, img, kind, x, y, up > 24 ? 0 : up > 10 ? 1 : up > 3 ? 2 : 3, Math.min(1, (DUST_PX - up) / 10, up / 3)) : undefined;
  // (it comes into view, not out of nothing; lifting off, it goes out of it)
  drawAloft(g, im, Math.round(v.dx(x)), Math.round(v.dy(y + LANDER)) - Math.round(im.naturalHeight * u), u, up, Math.min(1, l.down / 0.05), dusty);
}
/** The flames of lander `kind` over the 3x3 from (x, y), on its way down or up (`l`: drawDescent), on its engine all
 *  the way: bright by night too (drawn over the night's shade, as the Moon's). `t` (ms): they flicker. */
function flamesOf(g: CanvasRenderingContext2D, v: RoverView, kind: LanderKind, x: number, y: number, l: Aloft, t: number): void {
  const up = onDevice(aloftLift(l), v.tile / 16);
  // (lifting off: lit a moment after, from as it stood)
  if (l.up ? (l.age ?? 0) < 100 : up <= 0) return;
  const u = v.tile / 16,
    x0 = Math.round(v.dx(x)),
    y0 = Math.round(v.dy(y + LANDER)) - Math.round(LANDER * 16 * u);
  g.imageSmoothingEnabled = false;
  g.globalAlpha = Math.min(1, l.down / 0.05);
  // (each flickers its own way; never past the ground)
  const e = ENGINE[kind];
  for (const [k, bell] of e.bells.entries()) {
    const n = Math.min(Math.ceil(up) + e.ground.y - bell.y, flameLength(t + k * 110)),
      f = flameImage(n);
    g.drawImage(
      f,
      x0 + Math.round(up * u) + Math.round((bell.x - 2) * u),
      y0 - Math.round(up * u) + Math.round(bell.y * u),
      Math.round(f.width * u),
      Math.round(f.height * u),
    );
  }
  g.globalAlpha = 1;
}
// ---- a cargo lander crashed (its wreck: MarsWreck lander) ----

/** How long its crash goes on (ms): the flash, then the dust settling. */
const FLASH_MS = 1_200,
  CRASH_MS = 2_400;
/** A crash heard of this long after it (ms), or later, is not shown going on: its wreck alone. */
const CRASH_HEARD_MS = 5_000;
/** When each crash heard of in time is shown from (ms; a crash by its spot and time): as it is first drawn. */
const crashes = new Map<string, number>();
/** How far into its crash wreck w is shown (ms; null: none, or over). */
function crashAge(w: Pick<MarsWreck, 'x' | 'y' | 'at'>, now: number): number | null {
  const k = `${w.x},${w.y},${w.at}`;
  let from = crashes.get(k);
  if (from === undefined) {
    if (now - w.at > CRASH_HEARD_MS) return null;
    crashes.set(k, (from = Math.max(now, w.at)));
    // (forget those over)
    for (const [q, t] of crashes) if (now - t > CRASH_MS) crashes.delete(q);
  }
  const age = now - from;
  return age < CRASH_MS ? Math.max(0, age) : null;
}
/** Crashed lander w's wreck on the 3x3 from (x, y) (w.x as near the view as it wraps): its picture over the scorch it
 *  left, the dust it blew up round it thinning. Returns ms till it needs drawing again (Infinity: once over). */
export function drawLanderWreck(g: CanvasRenderingContext2D, v: RoverView, img: Img, w: MarsWreck, x: number, now: number): number {
  const im = img(MARS_LANDER_KIND);
  if (!im) return Infinity;
  const pic = landerWreckImage(im);
  const u = v.tile / 16,
    size = Math.round(48 * u);
  g.imageSmoothingEnabled = false;
  const age = crashAge(w, now);
  // (it comes out of the flash)
  if (age !== null && age < FLASH_MS / 3) g.globalAlpha = age / (FLASH_MS / 3);
  g.drawImage(pic, Math.round(v.dx(x)), Math.round(v.dy(w.y + LANDER)) - size, size, size);
  g.globalAlpha = 1;
  if (age === null) return Infinity;
  // the dust thrown up, growing, then thinning
  const f = age / CRASH_MS;
  dust(g, v, img, 'cargo', x, w.y, Math.min(3, Math.floor(f * 6)), Math.min(1, (1 - f) * 2.5));
  return 0;
}
/** Bits flung from a crash: (angle, speed, colour) each. */
const SPARKS: [number, number, string][] = Array.from({ length: 16 }, (_, i) => [
  Math.PI * (1.05 + (i / 16) * 0.9) + 0.2 * Math.sin(i * 7.3),
  0.5 + 0.5 * Math.abs(Math.sin(i * 3.7)),
  i % 3 ? YELLOW : ORANGE,
]);
/** Crashed lander w's flash, in its first moments, on the 3x3 from (x, y): a ball of fire out of its middle, white to red
 *  out to its edge, burning down; bits flung out of it. Bright by night (over the night's shade). Whether it's on. */
function crashFlash(g: CanvasRenderingContext2D, v: RoverView, w: MarsWreck, x: number, now: number): boolean {
  const age = crashAge(w, now);
  if (age === null) return false;
  const u = v.tile / 16,
    s = Math.max(1, Math.round(u)),
    cx = v.dx(x) + 24 * u,
    cy = v.dy(w.y) + 36 * u;
  const dot = (ax: number, ay: number, c: string): void => {
    g.fillStyle = c;
    g.fillRect(Math.round(cx + ax * u), Math.round(cy + ay * u), s, s);
  };
  const p = age / FLASH_MS;
  if (p < 1) {
    const r = 7 + 15 * Math.sqrt(p);
    for (let ay = -Math.ceil(r); ay <= Math.ceil(r * 0.4); ay++)
      for (let ax = -Math.ceil(r); ax <= Math.ceil(r); ax++) {
        const d = Math.hypot(ax, ay / 0.8) / r + 0.08 * Math.sin(ax * 1.7 + ay * 2.3);
        if (d > 1) continue;
        // (burning down: its middle goes from white to red, and it thins out from the edge in)
        const k = d * (0.7 + 0.3 * p) + p * 0.8;
        if (k > 1.15 || (k > 0.9 && (ax + ay) % 2 === 0)) continue;
        dot(ax, ay, k < 0.3 ? WHITE : k < 0.6 ? YELLOW : k < 0.9 ? ORANGE : RED);
      }
  }
  // the bits flung out: up and out and down again
  const t = age / 1000;
  if (t < 1.2)
    for (const [a, sp, c] of SPARKS) {
      const ax = Math.cos(a) * sp * 40 * t,
        ay = Math.sin(a) * sp * 34 * t + 60 * t * t;
      if (ay < 6) dot(Math.round(ax), Math.round(ay), c);
    }
  return true;
}
/** What of the landers on Mars shines, over the night's shade: the flames of those coming down or lifting off
 *  (drawDescent), and the flash of one that just crashed. Returns ms till it needs drawing again (0: every frame; Infinity: nothing on). */
export function drawMarsLit(
  g: CanvasRenderingContext2D,
  v: RoverView,
  close: boolean,
  now: number,
  bases: readonly MarsBaseInfo[],
  wrecks: readonly MarsWreck[],
): number {
  if (!close) return Infinity;
  let next = Infinity;
  for (const b of bases)
    for (const c of b.coming ?? []) {
      const left = c.down - now;
      if (left <= 0 || left > CARGO_LANDING_MS) continue;
      const x = near(c.x, v);
      if (!inView(x, c.y - 13, LANDER + 13, LANDER + 13, v)) continue;
      flamesOf(g, v, c.crew ? 'crew' : 'cargo', x, c.y, { down: 1 - left / CARGO_LANDING_MS }, now);
      next = 0;
    }
  for (const b of bases)
    for (const q of b.leaving ?? []) {
      const l = liftoffNow(q, now);
      const x = near(q.x, v);
      if (!l || !inView(x, q.y - CLIMB_PX / 16, LANDER + CLIMB_PX / 16, LANDER + CLIMB_PX / 16, v)) continue;
      flamesOf(g, v, q.crew ? 'crew' : 'cargo', x, q.y, l, now);
      next = 0;
    }
  for (const w of wrecks) {
    if (!w.lander || now - w.at > CRASH_HEARD_MS + CRASH_MS) continue;
    const x = near(w.x, v);
    if (inView(x - 2, w.y - 3, LANDER + 4, LANDER + 4, v) && crashFlash(g, v, w, x, now)) next = 0;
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
 *  own: moonui.ts thumb): 32 x 32 art px, the rover sprite's first frame, a coil of cable, steel, glass, a crate. */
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
  } else if (id === 'steel') {
    // two coils, side on
    for (const x of [2, 16]) {
      px(g, SHADOW, x + 2, 24, 14, 3);
      px(g, '#96a0b0', x + 2, 10, 10, 14);
      px(g, '#96a0b0', x, 12, 14, 10);
      px(g, '#dee4ec', x + 2, 10, 10, 2);
      px(g, '#6c7484', x + 4, 14, 6, 6);
      px(g, '#1c1c1c', x + 5, 15, 4, 4);
    }
  } else if (id === 'glass') {
    // panes in a timber rack
    px(g, SHADOW, 6, 24, 24, 3);
    px(g, '#78bec4', 5, 8, 22, 14);
    px(g, '#cef0f0', 5, 8, 22, 2);
    for (const x of [8, 18]) for (let i = 0; i < 4; i++) px(g, '#cef0f0', x + i * 2, 18 - i * 2, 2, 2);
    for (const x of [3, 15, 27]) px(g, '#966c46', x, 6, 2, 18);
    px(g, '#966c46', 3, 22, 26, 2);
  } else fit(own().crate, 0, 0, 16, 16);
  return c;
}

/** The bases' plots, outlined in their cities' colours: round all of a base's as one, its name on the first in view. */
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
    const plots = landOfBase(b),
      first = plots[0][0] * CHUNK,
      dxw = near(first, v) - first;
    const seen = plots.filter(([cx, cy]) => inView(cx * CHUNK + dxw, cy * CHUNK, CHUNK, CHUNK, v));
    if (!seen.length) continue;
    // (as the Earth's plots: the city's colour over a dark edge, mine thicker, its name in a chip at the top left)
    const own = b.ownerId === myId;
    const bw = Math.max(2, Math.round((own ? 3 : 2) * dpr)),
      inset = bw / 2 + 1;
    // (each plot's sides that face land not the base's, in from them; on along a side that goes on)
    const box = ([cx, cy]: PlotAt): [number, number, number, number] => {
      const on = (dx: number, dy: number): number => (hasPlot(plots, cx + dx, cy + dy) ? 0 : inset);
      return [
        Math.round(v.dx(cx * CHUNK + dxw)) + on(-1, 0),
        Math.round(v.dy(cy * CHUNK)) + on(0, -1),
        Math.round(v.dx((cx + 1) * CHUNK + dxw)) - on(1, 0),
        Math.round(v.dy((cy + 1) * CHUNK)) - on(0, 1),
      ];
    };
    g.beginPath();
    for (const p of seen) {
      const [ax, ay, bx, by] = box(p),
        [cx, cy] = p;
      if (plots.length === 1) {
        g.rect(ax, ay, bx - ax, by - ay);
        continue;
      }
      const side = (dx: number, dy: number, ...l: [number, number, number, number]): void => {
        if (hasPlot(plots, cx + dx, cy + dy)) return;
        g.moveTo(l[0], l[1]);
        g.lineTo(l[2], l[3]);
      };
      side(0, -1, ax, ay, bx, ay);
      side(1, 0, bx, ay, bx, by);
      side(0, 1, bx, by, ax, by);
      side(-1, 0, ax, by, ax, ay);
    }
    for (const [style, lw] of [
      ['rgba(0,0,0,0.45)', bw + Math.max(2, Math.round(2 * dpr))],
      [b.color, bw],
    ] as [string, number][]) {
      g.strokeStyle = style;
      g.lineWidth = lw;
      g.stroke();
    }
    const [x0, y0, x1, y1] = box(seen[0]);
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

/** The plots my base can have one of (marsplots.ts), in dashes in my city's colour; the one pointed at tinted. */
export function drawPlotPick(
  g: CanvasRenderingContext2D,
  v: RoverView,
  plots: readonly PlotAt[],
  color: string,
  at: { x: number; y: number } | null,
  dpr: number,
): void {
  g.save();
  const bw = Math.max(2, Math.round(2 * dpr)),
    inset = bw / 2 + 1 + Math.round(2 * dpr);
  for (const [cx, cy] of plots) {
    if (!inView(cx * CHUNK, cy * CHUNK, CHUNK, CHUNK, v)) continue;
    const x0 = Math.round(v.dx(cx * CHUNK)) + inset,
      y0 = Math.round(v.dy(cy * CHUNK)) + inset,
      w = Math.round(v.dx((cx + 1) * CHUNK)) - inset - x0,
      h = Math.round(v.dy((cy + 1) * CHUNK)) - inset - y0;
    if (at && Math.floor(at.x / CHUNK) === cx && Math.floor(at.y / CHUNK) === cy) {
      g.globalAlpha = 0.25;
      g.fillStyle = color;
      g.fillRect(x0, y0, w, h);
      g.globalAlpha = 1;
    }
    for (const [style, lw] of [
      ['rgba(0,0,0,0.45)', bw + Math.max(2, Math.round(2 * dpr))],
      [color, bw],
    ] as [string, number][]) {
      g.setLineDash([Math.round(10 * dpr), Math.round(7 * dpr)]);
      g.strokeStyle = style;
      g.lineWidth = lw;
      g.strokeRect(x0, y0, w, h);
    }
  }
  g.restore();
}
