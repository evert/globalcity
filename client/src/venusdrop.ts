// A mayor's own lander on its way down to Venus (docs/venus.md, "The drop"), from close by: as Land is pressed the flat
// map zooms out to the space view, the camera goes round to the ship, and goes down with the lander it lets go: round
// the planet, behind its heat shield, under its parachutes and into the clouds, which hide the space view making way
// for the flat map; they part over the spot, the lander sinking to it (venuslanders.ts). All of it goes by the server's
// clock (shared/src/venusdrop.ts), so a page opened halfway comes in halfway. A tap, a click or Escape skips to the
// map. Everyone else looking at Venus from space sees the same from where they are (globe.ts drawDrop).
//
// Drawn in art pixels on a canvas of its own over the space view, with the sprites of art/prototype/venus/drop.
import { DROP, DROP_MS, DropClock, SHIP_LANDERS, WORLD_H, WORLD_W, applyFrame, dropAt, dropFire, dropPath, dropRound } from '@globalcity/shared';
import { nightLevelOn, subsolarPointOn, sunElevation } from '@globalcity/shared';
import type { DropPath, FlightInfo, VenusDropInfo } from '@globalcity/shared';
import { versioned } from './assets.ts';
import { VENUS_CAPSULE, drawPixels } from './capsule.ts';
import type { Cam, GlobeDirector, GlobeView } from './globe.ts';
import { reducedMotion } from './motion.ts';
import { sunNow } from './night.ts';
import type { Renderer } from './renderer.ts';
import type { AppState } from './state.ts';
import { SHIP_KM, camBetween, dropCam, eyeOf } from './venusdropcam.ts';

/** venus-drop.png (drop.py's PARTS): the ship, where its landers hang, and its middle. */
const SHIP = { w: 116, h: 70, pods: [55, 68, 81, 94, 107], podY: 46, x: 58, y: 38 };
const LANDER = { x: 120, w: 32, h: 34, atX: 15, atY: 19 },
  CHUTE = { y: 70, w: 60, h: 56, atX: 30, atY: 54 },
  BALL = { y: 126, size: 31, least: 5, most: 14, top: 10, low: 11 };
/** venus-clouds.png: two ridges of cloud; each hides the foot of one this much (art px) behind it. */
const CLOUD = { w: 256, ridge: 96, step: 34 };

/** The flat map zooms out to the space view's scale in this long; the camera has this long to get to the ship, at
 *  least and at most, and is there this long before the lander is let go. */
const OUT_MS = 480,
  FLY_LEAST = 700,
  FLY_MOST = 2_300,
  HOLD_MS = 650;
/** Come in on later than this, it starts right there, out of the clouds. */
const LATE_MS = -1_500;
/** Not worth going up for any more. */
const LAST_MS = DROP.open;
/** The clouds part over the map in this long; skipped, they close in this long. */
const PART_MS = 900,
  CLOSE_MS = 220;
/** The flat map zooms in on the spot in this long. */
const IN_MS = 1_700;
const MAP_ZOOM = 2;
const FIRE = ['#ffffff', '#fff5b0', '#ffd84a', '#ffa21f', '#ff7f00', '#d83c00', '#8a2a00'].map((c) => parseInt(c.slice(1), 16));

const smooth = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const hash = (a: number, b: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};

export interface VenusDropHost {
  state: AppState;
  renderer: Renderer;
  flights(): { list: readonly FlightInfo[]; offset: number };
  /** has the page its view (one just opened hears bit by bit what that is)? */
  settled(): boolean;
  spaceLocked(): boolean;
  globeShown(on: boolean): void;
  /** look at tile (x, y) of the flat map, in `ms` */
  look(x: number, y: number, ms: number): void;
  /** tell the server that its mayor has seen enough */
  skip(): void;
}

/** One drop being watched. */
interface Watch {
  key: string;
  flight: FlightInfo;
  /** out: the flat map zooming out; space: in the space view; map: the flat map under the parting clouds */
  stage: 'out' | 'space' | 'map';
  path: DropPath | null;
  /** performance.now: since the stage, and the time the camera takes to the ship */
  since: number;
  flyMs: number;
  from: Cam | null;
  late: boolean;
  /** when it was skipped (performance.now) */
  skipAt: number;
  ready: boolean;
  /** how dark it is where it goes */
  night: number;
}

export class VenusDrop implements GlobeDirector {
  /** (main.ts: the flat map's camera moved by us, not by the player) */
  quiet = false;
  private w: Watch | null = null;
  /** the last one seen, or skipped */
  private seen = '';
  private readonly clock = new DropClock();
  private readonly art = Object.assign(new Image(), { src: versioned('/assets/venus-drop.png') });
  private readonly clouds = Object.assign(new Image(), { src: versioned('/assets/venus-clouds.png') });
  private readonly canvas = document.createElement('canvas');
  private veil: HTMLCanvasElement | null = null;
  private tinted: { night: number; img: HTMLCanvasElement } | null = null;
  private readonly fire = document.createElement('canvas');
  private timer: ReturnType<typeof setInterval> | null = null;
  /** CSS px to an art px */
  private k = 3;

  constructor(
    private readonly globe: GlobeView,
    private readonly host: VenusDropHost,
  ) {
    const c = this.canvas;
    c.className = 'venus-drop';
    c.style.cssText = 'position:fixed;left:0;top:0;display:none;image-rendering:pixelated;touch-action:none;cursor:pointer';
    globe.canvas.parentElement!.querySelector(':scope > canvas:last-of-type')!.after(c);
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.skip();
    });
    c.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
    host.state.on('moon', () => this.consider());
    host.state.on('venus', () => this.consider());
    document.addEventListener('visibilitychange', () => this.consider());
    // (one opened, or brought back, while it's on its way)
    setInterval(() => this.consider(), 500);
  }

  /** Would a drop be watched from space now? (Else the lander is sent straight down.) */
  get wanted(): boolean {
    return this.globe.supported && !reducedMotion() && !this.host.spaceLocked();
  }
  get active(): boolean {
    return this.w !== null;
  }

  /** My ship's drop, if one is on. */
  private mine(): { f: FlightInfo; d: VenusDropInfo; key: string } | null {
    const me = this.host.state.me?.id,
      f = me ? this.host.flights().list.find((x) => x.kind === 'venus' && x.ownerId === me && x.venus?.drop) : undefined;
    return f ? { f, d: f.venus!.drop!, key: `${f.id}:${f.venus!.left}` } : null;
  }
  private now(): number {
    return Date.now() + this.host.flights().offset;
  }
  /** ms since it was let go */
  private time(): number {
    const m = this.mine();
    // (its ship gone meanwhile: never before its touchdown)
    return m && m.key === this.w?.key ? this.clock.time(m.key, m.d, this.now()) : DROP_MS;
  }

  /** Something was heard: go and watch, if my lander is on its way and nothing keeps us here. */
  private consider(): void {
    const m = this.mine(),
      { state } = this.host;
    if (!m || this.w || m.key === this.seen || document.hidden || !this.host.settled()) return;
    const t = this.clock.time(m.key, m.d, this.now());
    if (t > LAST_MS) return void (this.seen = m.key);
    if (state.here.world !== 'venus' || !state.canLookAt() || this.globe.isShown || !this.wanted) return;
    this.seen = m.key;
    const { x, y } = m.d,
      lat = 90 - ((y + 0.5) / WORLD_H) * 180,
      lon = ((x + 0.5) / WORLD_W) * 360 - 180;
    this.w = {
      key: m.key,
      flight: m.f,
      stage: 'out',
      path: null,
      since: performance.now(),
      flyMs: 0,
      from: null,
      late: t > LATE_MS,
      skipAt: 0,
      ready: false,
      night: nightLevelOn('venus', sunElevation(lat, lon, subsolarPointOn('venus', sunNow()))),
    };
    const r = this.host.renderer,
      to = this.globe.handoverZoom();
    if (!this.w.late && r.cam.zoom > to * 1.02) this.hush(() => r.flyTo(r.cam.x, r.cam.y, to, OUT_MS));
    this.canvas.style.display = 'block';
    this.size();
    // (in the background there are no frames: the flat map has its turn all the same)
    this.timer = setInterval(() => this.step(), 250);
    this.frame();
  }

  /** Straight to the map. */
  skip(): boolean {
    const w = this.w;
    if (!w) return false;
    if (w.stage !== 'map' && !w.skipAt) {
      w.skipAt = performance.now();
      this.host.skip();
    }
    return true;
  }
  /** The player went somewhere else. */
  private stop(): void {
    this.w = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.canvas.style.display = 'none';
  }
  private hush(move: () => void): void {
    this.quiet = true;
    move();
    this.quiet = false;
  }

  private frame(): void {
    if (!this.w) return;
    this.step();
    const w = this.w as Watch | null; // (step() may be the end of it)
    if (!w) return;
    // (in space the globe's own frames draw it, the two together)
    if (w.stage !== 'space') this.paint(null, null);
    requestAnimationFrame(() => this.frame());
  }
  /** On to the next stage, when it's time. */
  private step(): void {
    const w = this.w;
    if (!w) return;
    const t = this.time(),
      now = performance.now(),
      closed = w.skipAt > 0 && now - w.skipAt > CLOSE_MS;
    if (w.stage === 'out') {
      if (this.globe.isShown || this.host.state.here.world !== 'venus') return this.stop();
      const { cam } = this.host.renderer;
      if (closed || t > LAST_MS) return this.toMap();
      const out = w.late || now - w.since > OUT_MS;
      if ((this.globe.warm(cam) && out) || t > LATE_MS + 300) this.toSpace(t);
      return;
    }
    if (w.stage === 'space') {
      if (!this.globe.directedBy(this)) return this.stop(); // (gone somewhere else)
      // (the map's tiles round the spot, made ready under the space view while it stands still)
      if (!w.ready && t > -HOLD_MS + 150) {
        w.ready = true;
        this.hush(() => this.host.renderer.setCamera(w.flight.venus!.drop!.x + 0.5, w.flight.venus!.drop!.y + 0.5, MAP_ZOOM));
      }
      if (closed || t >= DROP.ground - 120) this.toMap();
      return;
    }
    if (this.globe.isShown || this.host.state.here.world !== 'venus' || now - w.since > PART_MS) this.stop();
  }
  private toSpace(t: number): void {
    const w = this.w!,
      { cam } = this.host.renderer;
    w.stage = 'space';
    w.since = performance.now();
    w.flyMs = w.late ? 0 : clamp(-HOLD_MS - t, FLY_LEAST, FLY_MOST);
    this.globe.show(cam.x, cam.y, this.globe.handoverZoom());
    if (!this.globe.isShown) return this.stop();
    this.globe.direct(this);
    this.host.globeShown(true);
  }
  private toMap(): void {
    const w = this.w!,
      r = this.host.renderer,
      { x, y } = w.flight.venus!.drop!;
    w.stage = 'map';
    w.since = performance.now();
    this.hush(() => {
      r.setCamera(x + 0.5, y + 0.5, this.globe.handoverZoom());
      r.render(); // (drawn before the space view goes)
    });
    if (this.globe.isShown) {
      this.globe.hide();
      this.host.globeShown(false);
    }
    this.hush(() => this.host.look(x, y, IN_MS));
  }

  // ---------- the camera ----------
  /** Venus' middle (km from the sun), as the camera was last placed */
  private planet: number[] = [0, 0, 0];
  get near(): boolean {
    return this.gone < 0.1;
  }
  /** how far the camera has come on its way to the ship, 0 to 1 */
  private get gone(): number {
    const w = this.w;
    return w?.flyMs ? smooth((performance.now() - w.since) / w.flyMs) : 1;
  }
  cam(rest: Cam): Cam | null {
    const w = this.w;
    if (!w) return null;
    const planet = (this.planet = [...rest.target]);
    const d = w.flight.venus!.drop!;
    if (!w.path) {
      const at = this.globe.shipAt(w.flight, d.at - DROP_MS);
      if (!at) return null;
      const lat = Math.PI / 2 - ((d.y + 0.5) / WORLD_H) * Math.PI,
        lon = ((d.x + 0.5) / WORLD_W) * 2 * Math.PI - Math.PI;
      w.path = dropPath(at.ship, at.way, applyFrame(at.frame, [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)], true));
    }
    w.from ??= { ...rest, target: [0, 0, 0] };
    const c = camBetween(w.from, dropCam(w.path, this.time()), this.gone);
    return { ...c, target: [0, 1, 2].map((i) => c.target[i] + planet[i]) };
  }

  // ---------- drawing ----------
  private size(): void {
    const { innerWidth: w, innerHeight: h } = window,
      c = this.canvas;
    this.k = clamp(Math.round(Math.min(w, h) / 180), 3, 6);
    const W = Math.ceil(w / this.k),
      H = Math.ceil(h / this.k);
    if (c.width === W && c.height === H) return;
    c.width = W;
    c.height = H;
    c.style.width = `${W * this.k}px`;
    c.style.height = `${H * this.k}px`;
  }
  draw(cam: Cam, place: (p: readonly number[]) => { x: number; y: number; dist: number } | null): void {
    this.paint(cam, place);
  }

  private paint(cam: Cam | null, place: ((p: readonly number[]) => { x: number; y: number; dist: number } | null) | null): void {
    const w = this.w;
    if (!w) return;
    this.size();
    const g = this.canvas.getContext('2d')!,
      { width: W, height: H } = this.canvas,
      t = this.time(),
      now = performance.now();
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;
    if (!this.art.complete || !this.art.naturalWidth || !this.clouds.complete || !this.clouds.naturalWidth) return;
    if (w.stage === 'space' && cam && place && w.path) this.scene(g, W, H, t, cam, place, w.path);
    // the clouds over everything: parting (over the map, or come in on late), or closing as it's skipped
    if (w.stage === 'map') this.cover(g, W, H, (now - w.since) / PART_MS);
    else if (w.skipAt) this.cover(g, W, H, 1 - (now - w.skipAt) / CLOSE_MS);
    else if (w.late) this.cover(g, W, H, w.stage === 'out' ? 0 : (now - w.since) / PART_MS);
  }

  private scene(
    g: CanvasRenderingContext2D,
    W: number,
    H: number,
    t: number,
    cam: Cam,
    place: (p: readonly number[]) => { x: number; y: number; dist: number } | null,
    path: DropPath,
  ): void {
    const { k } = this;
    const { planet } = this;
    const on = (p: readonly number[]): { x: number; y: number; dist: number } | null => {
      const q = place(p.map((v, i) => v + planet[i]));
      return q && { x: q.x / k, y: q.y / k, dist: q.dist };
    };
    const at = dropAt(path, t),
      pod = on(at.pos),
      ship = on(dropAt(path, 0).pos);
    const left = this.w!.flight.venus!.left;
    const deck = this.deck(W, H, t, cam, planet);
    this.ridges(g, W, H, t, deck, false);
    // the ship, smaller the further it is; the lander let go still hangs there till it is
    if (ship && t < DROP.fire) {
      const s = SHIP_KM / ship.dist,
        z = s > 0.93 && s < 1.08 ? 1 : s;
      const x0 = Math.round(ship.x - SHIP.x * z),
        y0 = Math.round(ship.y - SHIP.y * z);
      if (z > 0.12 && x0 < W && y0 < H && x0 > -SHIP.w * z && y0 > -SHIP.h * z) {
        const n = Math.min(SHIP_LANDERS, left + (t < 0 ? 1 : 0));
        for (let i = 0; i < n; i++) this.ball(g, x0 + SHIP.pods[i] * z, y0 + SHIP.podY * z, 6 * z, 0);
        g.drawImage(this.art, 0, 0, SHIP.w, SHIP.h, x0, y0, Math.round(SHIP.w * z), Math.round(SHIP.h * z));
        if (t >= 0 && t < 420) {
          // (the latches blown: a few sparks and a wisp of gas)
          const px = x0 + SHIP.pods[Math.min(left, SHIP_LANDERS - 1)] * z,
            py = y0 + (SHIP.podY - 7) * z;
          for (let i = 0; i < 12; i++) {
            const a = hash(i, 3) * Math.PI * 2,
              r = (3 + 11 * hash(i, 4)) * Math.sqrt(t / 420);
            if (hash(i, 5) < t / 420 - 0.25) continue;
            g.fillStyle = i % 3 ? '#ececec' : '#ffd84a';
            g.fillRect(Math.round(px + Math.cos(a) * r), Math.round(py + Math.sin(a) * r * 0.6), 1, 1);
          }
        }
      }
    }
    if (pod && t >= 0) {
      const s = SHIP_KM / pod.dist,
        off = 1 - smooth(t / 1_100),
        i = Math.min(left, SHIP_LANDERS - 1);
      const x = pod.x + (SHIP.pods[i] - SHIP.x) * off,
        y = pod.y + (SHIP.podY - SHIP.y) * off;
      // (never a mere dot)
      this.lander(g, x, y, Math.max(BALL.least, 6.2 * s), t);
    }
    this.ridges(g, W, H, t, deck, true);
  }

  /** The round capsule, `r` art px to its rim, turned by `turn` (radians; 0: its heat shield down). */
  private ball(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number): void {
    const B = BALL,
      i = clamp(Math.round(r), B.least, B.most) - B.least;
    if (r < 4.2) return drawPixels(g, VENUS_CAPSULE, x, y, 1);
    this.part(g, i, x, y, turn);
  }
  private part(g: CanvasRenderingContext2D, i: number, x: number, y: number, turn: number): void {
    const n = BALL.size;
    g.save();
    g.translate(Math.round(x), Math.round(y));
    if (turn) g.rotate(turn);
    g.drawImage(this.art, i * n, BALL.y, n, n, -(n - 1) / 2, -(n - 1) / 2, n, n);
    g.restore();
  }

  /** The lander on its way, its middle at (x, y): its capsule, in its fire, coming apart, and the lander itself under
   *  its parachutes. */
  private lander(g: CanvasRenderingContext2D, x: number, y: number, r: number, t: number): void {
    // (its shield first, the way it goes: down and on)
    const lean = -1.0 * smooth((t - 1_200) / 2_600) * (1 - smooth((t - DROP.slow + 500) / 600));
    if (t < DROP.shell) {
      const heat = dropFire(t);
      if (heat > 0.02) {
        // (shaken by the air)
        const n = Math.floor(t / 55);
        x += heat > 0.5 ? Math.round(hash(n, 1) * 2 - 1) : 0;
        y += heat > 0.5 ? Math.round(hash(n, 2) * 2 - 1) : 0;
        this.flames(g, x, y, r, lean, heat, t);
      }
      this.ball(g, x, y, r, lean);
      return;
    }
    const u = t - DROP.shell,
      open = t - DROP.open,
      cut = t - DROP.cut;
    const craft = (): void => g.drawImage(this.art, LANDER.x, 0, LANDER.w, LANDER.h, x - LANDER.atX, y - LANDER.atY, LANDER.w, LANDER.h);
    // (by itself it sinks faster than we do)
    if (cut > 0) y += (cut / 1_000) ** 1.6 * 75;
    const swing = open > 500 && cut < 0 ? Math.round(Math.sin(t / 420) * 1.4) : 0;
    x = Math.round(x) + swing;
    y = Math.round(y);
    const chute = (stage: number, cx: number, cy: number): void =>
      g.drawImage(this.art, stage * CHUTE.w, CHUTE.y, CHUTE.w, CHUTE.h, Math.round(cx) - CHUTE.atX, Math.round(cy) - CHUTE.atY, CHUTE.w, CHUTE.h);
    // the shell's top goes up with the small parachute, its shield falls away below
    if (u < 1_400) {
      const up = (u / 1_000) ** 1.7 * 150,
        down = (u / 1_000) ** 2 * 170;
      if (u > 60) chute(0, x - up * 0.35, y - 12 - up);
      this.part(g, BALL.top, x - up * 0.35, y - up, -u / 1_900);
      craft();
      this.part(g, BALL.low, x + down * 0.12, y + down, u / 1_300);
    } else craft();
    // its three, opening, then let go: they stay behind as it sinks on
    if (open >= 0 && cut < 1_100) {
      const stage = open < 260 ? 1 : 2 + (Math.floor(open / 420) % 2),
        away = Math.max(0, cut / 1_000) ** 1.5;
      chute(stage, x - away * 30, y - LANDER.atY + 2 - away * 190);
    }
  }

  /** The fire of the air round a capsule of `r` art px, `lean` the way it goes: a bright front, close on its shield, and a
   *  ragged tail streaming off behind. In flat colours, pixel by pixel. */
  private flames(g: CanvasRenderingContext2D, x: number, y: number, r: number, lean: number, heat: number, t: number): void {
    const c = this.fire,
      S = 190,
      m = S / 2;
    if (c.width !== S) c.width = c.height = S;
    const f = c.getContext('2d')!,
      img = f.createImageData(S, S),
      px = new Uint32Array(img.data.buffer);
    const vx = -Math.sin(lean),
      vy = Math.cos(lean),
      tail = r * (1.5 + 5 * heat),
      tick = Math.floor(t / 60);
    for (let j = 0; j < S; j++)
      for (let i = 0; i < S; i++) {
        const dx = i - m,
          dy = j - m,
          s = dx * vx + dy * vy, // (ahead of its middle)
          n = dx * vy - dy * vx;
        if (s < -tail || s > r * 1.6 || Math.abs(n) > r * 1.9) continue;
        let hot = 0;
        if (s > -r * 0.2) {
          // the front: brightest straight ahead
          const d = Math.hypot(s, n) - r,
            thick = 1.5 + r * 0.42 * heat * (0.55 + (0.45 * s) / r);
          if (d < -1.5 || d > thick + hash(i, j + tick * 7) * 1.2) continue;
          hot = 1.08 - 0.75 * (d / thick) - 0.3 * (1 - s / r);
        } else {
          const back = -s / tail,
            wide = r * (1.12 + 0.28 * Math.sin(back * 3)) * (1 - back ** 1.6);
          // (streaks, running back along it)
          const lane = Math.round(n / 1.7),
            run = Math.floor((s + t * 0.16) / (5 + (hash(lane, 9) * 7) / 1)),
            rough = hash(lane, run);
          const edge = Math.abs(n) / Math.max(0.5, wide);
          if (edge > 1 || rough < back * 1.15 - 0.12) continue;
          hot = 0.95 - back * 0.85 - edge * edge * 0.42 + (rough - 0.5) * 0.3;
        }
        const q = Math.floor((1 - hot * (0.55 + 0.45 * heat)) * FIRE.length);
        if (q >= FIRE.length) continue;
        const rgb = FIRE[Math.max(0, q)];
        px[j * S + i] = 0xff000000 | ((rgb & 0xff) << 16) | (rgb & 0xff00) | (rgb >> 16);
      }
    f.putImageData(img, 0, 0);
    g.drawImage(c, Math.round(x) - m, Math.round(y) - m);
  }

  // ---- the clouds
  /** venus-clouds.png, as dark as it is there. */
  private cloudsNow(): HTMLCanvasElement {
    const night = Math.round((this.w?.night ?? 0) * 8) / 8;
    if (this.tinted?.night === night) return this.tinted.img;
    const img = this.tinted?.img ?? document.createElement('canvas');
    img.width = this.clouds.naturalWidth;
    img.height = this.clouds.naturalHeight;
    const g = img.getContext('2d')!;
    g.drawImage(this.clouds, 0, 0);
    if (night) {
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = `rgba(22,12,34,${0.5 * night})`;
      g.fillRect(0, 0, img.width, img.height);
    }
    this.tinted = { night, img };
    return img;
  }
  /** How high the banks of cloud stand on the screen (art px from its top), the furthest first: coming up from below as it
   *  comes down to them, along the horizon while it burns, and then all of it going up past us. */
  private deck(W: number, H: number, t: number, cam: Cam, planet: readonly number[]): number[] | null {
    if (t < 3_700) return null;
    const eye = eyeOf(cam).map((v, i) => v - planet[i]),
      far = Math.hypot(...eye);
    const down = Math.asin(clamp(cam.k.reduce((s, v, i) => s + (v * eye[i]) / far, 0) / Math.hypot(...cam.k), -1, 1)),
      dip = Math.acos(clamp(6_051.8 / far, 0, 1));
    const f = H / 2 / Math.tan(Math.PI / 9),
      horizon = H / 2 + Math.tan(dip - down) * f;
    this.low = Math.max(horizon, H * 0.6);
    return [0, 1, 2, 3].map((i) => this.bankAt(i, t, H));
  }
  /** where the clouds stand along the horizon (art px) */
  private low = 0;
  private bankAt(i: number, t: number, H: number): number {
    const come = smooth((t - 3_700) / 1_900),
      sink = Math.max(0, (t - DROP.shell) / 2_000) ** 1.5 * 14,
      go = smooth((t - DROP.cut - 250) / 2_000);
    const near = 0.75 + 0.25 * i;
    return this.low + [-9, 15, 46, 80][i] + (1 - come) * (H - this.low + 24 + 40 * i) - sink * near - go * near * H * 1.7;
  }
  /** Those banks behind the lander, or (`front`) before it. */
  private ridges(g: CanvasRenderingContext2D, W: number, H: number, t: number, deck: number[] | null, front: boolean): void {
    if (!deck) return;
    if (!front) for (const i of [0, 1]) this.ridge(g, W, i, Math.round(deck[i]), this.drift(t, i));
    else {
      this.ridge(g, W, 0, Math.round(deck[2]), this.drift(t, 2));
      this.sea(g, W, H, t, deck[3]);
    }
  }
  /** How far bank `i` has gone by to the left. */
  private drift(t: number, i: number): number {
    return (dropRound(t) * clamp(this.w!.path!.far * 500, 130, 700) + (t - DROP.fire) * 0.004) * (0.5 + 0.45 * i);
  }
  private ridge(g: CanvasRenderingContext2D, W: number, n: number, y: number, drift: number): void {
    const { w, ridge } = CLOUD;
    if (y >= g.canvas.height || y <= -ridge) return;
    for (let x = -Math.round((((drift + n * 97) % w) + w) % w); x < W; x += w) g.drawImage(this.cloudsNow(), 0, (n & 1) * ridge, w, ridge, x, y, w, ridge);
  }
  /** Bank before bank of cloud from `y` down, the nearest last. */
  private sea(g: CanvasRenderingContext2D, W: number, H: number, t: number, y: number): void {
    const gone = this.w?.path ? this.drift(t, 3) : 0;
    for (let n = Math.max(0, Math.floor((-CLOUD.ridge - y) / CLOUD.step)); y + n * CLOUD.step < H; n++)
      this.ridge(g, W, n, Math.round(y + n * CLOUD.step), gone);
  }
  /** Clouds over the whole screen with a hole in them, from none (`open` 0) to all of it (1): puffs round its edge, with
   *  their bright rims. */
  private cover(g: CanvasRenderingContext2D, W: number, H: number, open: number): void {
    if (open >= 1) return;
    const v = (this.veil ??= document.createElement('canvas'));
    if (v.width !== W || v.height !== H) {
      v.width = W;
      v.height = H;
    }
    const c = v.getContext('2d')!;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, H);
    c.imageSmoothingEnabled = false;
    // (as they go by already, if they do)
    const t = this.time();
    this.sea(c, W, H, t, Math.min(-CLOUD.ridge, this.low ? this.bankAt(3, t, H) : 0));
    if (open > 0) {
      const night = this.w?.night ?? 0,
        far = Math.hypot(W, H) / 2 + 30,
        R = far * open ** 1.5;
      const n = 15;
      const blobs = (grow: number): void => {
        disc(c, W / 2, H / 2, R + grow - 6);
        for (let i = 0; i < n; i++) {
          const a = ((i + hash(i, 21) * 0.7) / n) * Math.PI * 2,
            r = R * (0.16 + 0.16 * hash(i, 22)) + 2,
            d = R - r * 0.3;
          disc(c, W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d, r + grow);
        }
      };
      c.globalCompositeOperation = 'source-atop';
      for (const [grow, col] of [
        [9, '#e9ca86'],
        [5, '#f7e4b0'],
        [2, '#fff8e0'],
      ] as const) {
        c.fillStyle = night ? dim(col, night) : col;
        blobs(grow);
      }
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = '#000';
      blobs(0);
    }
    g.drawImage(v, 0, 0);
  }
}

/** A disc in whole pixels. */
function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  x = Math.round(x);
  y = Math.round(y);
  for (let j = -Math.floor(r); j <= r; j++) {
    const w = Math.round(Math.sqrt(Math.max(0, r * r - j * j)));
    g.fillRect(x - w, y + j, 2 * w + 1, 1);
  }
}
/** A cloud's colour at night (as cloudsNow()'s). */
function dim(c: string, night: number): string {
  const k = 0.5 * night,
    to = [22, 12, 34];
  return `rgb(${[1, 3, 5].map((i, n) => Math.round(parseInt(c.slice(i, i + 2), 16) * (1 - k) + to[n] * k)).join(',')})`;
}
