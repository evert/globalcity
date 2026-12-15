// Rockets at spaceports (discover.ts: the Moon): one stands on each pad and now and then lifts off, flies out of sight
// and, a while later, a new one stands there again. The schedule is the wall clock's (each pad its own offset), so
// every player sees the same launch at the same moment; nothing about it is in the simulation.
import { PAD_ASCENT_MS, PAD_IGNITE_MS, TILE_PX, TOOLS, type CustomBuilding } from '@globalcity/shared';

/** A launch from each pad this often. */
export const LAUNCH_EVERY_MS = 30 * 60_000;
/** On the pad with its engines lit before it rises, then rising until out of sight, then the empty pad until the next
 *  rocket is rolled out. */
const IGNITE_MS = PAD_IGNITE_MS,
  ASCENT_MS = PAD_ASCENT_MS,
  EMPTY_MS = 10 * 60_000;
/** Where the rocket stands in spaceport.png (its base, art px), and its sprite: rocket.png, frames side by side
 *  (standing, firing, firing), each anchored at its base. */
export const PAD = { x: 92, y: 112 };
export const ROCKET = { frames: 3, baseX: 19, baseY: 44 };
/** How far it climbs (art px) by the end of the ascent, and its drift to the right as it climbs: in the oblique view
 *  an upright thing leans up-right at 45 degrees (the rocket is drawn so), so straight up is one right for one up. */
const CLIMB_PX = 1600,
  DRIFT = 1;
/** ...in tiles. */
export const CLIMB_TILES = CLIMB_PX / TILE_PX;

/** After the ascent its smoke lingers this long, its puffs popping away one by one. */
const LINGER_MS = 30_000;

export type RocketPhase = { kind: 'pad' } | { kind: 'firing'; t: number } | { kind: 'rising'; climb: number; t: number } | { kind: 'gone'; t: number };

/** `?launchIn=3` on the page: every pad launches 3 minutes after the page opened (then on schedule from there), to
 *  watch one without waiting up to half an hour. Only this page's own view changes. */
const LAUNCH_AT = ((): number | null => {
  const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('launchIn');
  return v !== null && Number.isFinite(Number(v)) ? Date.now() + Number(v) * 60_000 : null;
})();
/** Pad (bx, by)'s place in the schedule: each its own, so pads don't all launch at once. */
const padOffset = (bx: number, by: number): number =>
  LAUNCH_AT !== null ? (LAUNCH_EVERY_MS - (LAUNCH_AT % LAUNCH_EVERY_MS)) % LAUNCH_EVERY_MS : ((bx * 7919 + by * 104_729) % 997) * (LAUNCH_EVERY_MS / 997);

/** Real launches (lunar.ts: a lander to the Moon) from pad (bx, by): when each lifted off (ms, this page's clock). */
let missionLaunches: (bx: number, by: number) => readonly number[] = () => [];
/** Where the real launches come from (main.ts: the missions on their way, by the city that owns the pad). */
export function setMissionLaunches(of: (bx: number, by: number) => readonly number[]): void {
  missionLaunches = of;
}
/** ms since pad (bx, by)'s real launch at `now`, while it is still lifting off or its pad stands empty; else null. */
function missionT(bx: number, by: number, now: number): number | null {
  for (const at of missionLaunches(bx, by)) if (now >= at && now - at < IGNITE_MS + ASCENT_MS + EMPTY_MS) return now - at;
  return null;
}

/** Where the middle of a real launch's rocket is `t` ms after its ignition, from the spaceport whose middle tile is
 *  `pad` (FlightInfo.pad), in tiles. */
export function launchedRocketAt(pad: { x: number; y: number }, t: number): { x: number; y: number } {
  const climb = climbAt(t);
  const half = Math.floor(TOOLS.spaceport.w! / 2);
  return { x: pad.x - half + (PAD.x + climb * DRIFT + ROCKET.baseY / 2) / TILE_PX, y: pad.y - half + (PAD.y - climb - ROCKET.baseY / 2) / TILE_PX };
}
/** How high (art px) a rocket is `t` ms after ignition (speeding up). */
const climbAt = (t: number): number => CLIMB_PX * Math.max(0, Math.min(1, (t - IGNITE_MS) / ASCENT_MS)) ** 2;

/** Where pad (bx, by) is in its schedule at `now` (`t`: ms since ignition); a real launch goes first. */
export function rocketPhase(bx: number, by: number, now: number): RocketPhase {
  const offset = padOffset(bx, by);
  const t = missionT(bx, by, now) ?? (now + offset) % LAUNCH_EVERY_MS;
  if (t < IGNITE_MS) return { kind: 'firing', t };
  if (t < IGNITE_MS + ASCENT_MS) {
    return { kind: 'rising', climb: climbAt(t), t };
  }
  if (t < IGNITE_MS + ASCENT_MS + EMPTY_MS) return { kind: 'gone', t };
  return { kind: 'pad' };
}

/** How soon (ms) the drawing of pad (bx, by) changes: every frame while it fires, climbs or its smoke clears, else at
 *  the next phase. */
export function rocketRedrawIn(bx: number, by: number, now: number): number {
  const p = rocketPhase(bx, by, now);
  if (p.kind === 'firing' || p.kind === 'rising') return 16; // (renderer: as smooth as the frames come)
  if (p.kind === 'gone' && p.t < IGNITE_MS + ASCENT_MS + LINGER_MS) return 80;
  if (missionT(bx, by, now) !== null) return IGNITE_MS + ASCENT_MS + EMPTY_MS - missionT(bx, by, now)! + 5;
  const offset = padOffset(bx, by);
  const t = (now + offset) % LAUNCH_EVERY_MS;
  const next = p.kind === 'gone' ? IGNITE_MS + ASCENT_MS + EMPTY_MS : LAUNCH_EVERY_MS;
  return next - t + 5;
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
const hash = (a: number, b: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
function puffSprite(r: number, shape: number, night: boolean): PuffSprite {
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

type Puff = { x: number; y: number; r: number; shape: number };

/** The smoke of a launch `t` ms after ignition, in art px of the spaceport image, with the rocket `climb` px up. */
function smokeOf(t: number, climb: number): Puff[] {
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
  const top = t < ascentEnd ? climb : CLIMB_PX;
  const SPACING = 5;
  for (let k = 0, h = 6; h <= top; k++, h += SPACING) {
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

/**
 * Draw pad b's rocket: `x0, y0` the building's top left on the canvas, `s` canvas px per art px. `lit`: only what
 * shines (drawn after the night shade: the flame, the climbing rocket and its smoke, in night colours when `night`);
 * else only the rocket standing on its pad.
 */
export function drawRocket(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  b: CustomBuilding,
  x0: number,
  y0: number,
  s: number,
  now: number,
  lit: boolean,
  night = false,
): void {
  const p = rocketPhase(b.x, b.y, now);
  if ((p.kind === 'pad') === lit) return;
  if (p.kind !== 'pad') {
    const climb = p.kind === 'rising' ? p.climb : 0;
    const smoke = p.t < IGNITE_MS + ASCENT_MS + LINGER_MS ? smokeOf(p.t, climb) : [];
    const cw = g.canvas.width,
      ch = g.canvas.height;
    const shown: [PuffSprite, number, number][] = [];
    for (const q of smoke) {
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
    if (p.kind === 'gone') return;
  }
  const fw = img.naturalWidth / ROCKET.frames,
    fh = img.naturalHeight;
  const climb = p.kind === 'rising' ? p.climb : 0;
  const bx = x0 + (PAD.x + climb * DRIFT) * s,
    by = y0 + (PAD.y - climb) * s;
  const frame = p.kind === 'pad' ? 0 : 1 + (Math.floor(now / 80) % 2);
  g.drawImage(img, frame * fw, 0, fw, fh, bx - ROCKET.baseX * s, by - ROCKET.baseY * s, fw * s, fh * s);
}

/** The rocket alone, flying, its middle at (x, y) (device px), `s` device px to an art pixel: followed on the zoomed-out
 *  map. */
export function drawRocketFar(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, s: number, now: number): void {
  const fw = img.naturalWidth / ROCKET.frames,
    fh = img.naturalHeight;
  g.imageSmoothingEnabled = false;
  const frame = 1 + (Math.floor(now / 80) % 2);
  g.drawImage(img, frame * fw, 0, fw, fh, Math.round(x - (ROCKET.baseX + ROCKET.baseY / 2) * s), Math.round(y - (ROCKET.baseY / 2) * s), fw * s, fh * s);
}
