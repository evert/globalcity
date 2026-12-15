// Scenic mode (a hidden shortcut: Shift+Alt+S): the UI goes and the camera drifts over the world's cities, a slow
// pan over each, fading through black between them. The next city is chosen by its size (bigger ones come up more,
// never the same city twice in a row). While black, the camera jumps to one of its plots and holds still until it is
// drawn (the map loads its chunks once the camera settles), moves over the busiest part of the city there (where the
// most buildings stand close together), and holds still again till that is drawn, then fades in and pans: under a chunk, so the pan stays inside what was loaded.
// Any key, click, tap or wheel ends it.
import { CHUNK, TILE_PX, WORLD_W, WORLD_H, ZONEBIT } from '@globalcity/shared';
import type { Renderer } from './renderer.ts';
import type { AppState } from './state.ts';

/** How long each city is shown (ms), fades included. */
const SCENE_MS = 14_000;
/** The fade to black and back (ms). */
const FADE_MS = 900;
/** The longest to wait for a city to be drawn before fading in anyway (ms). */
const LOAD_MAX_MS = 6_000;
/** The zooms the shots are taken at (tile mode: 0.5 up to 3). */
const ZOOMS = [0.75, 1, 1.5, 2];
/** A city's busiest spot is found in squares this many tiles across (busiest). */
const BUSY_CELL = 8;
/** How fast the camera drifts, in CSS px a second at any zoom. */
const PAN_PX_S = 28;

interface Shot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  zoom: number;
  /** performance.now() the pan starts (null: holding at the start, waiting for the city to be drawn) */
  t0: number | null;
}

export class Scenic {
  private run = 0; // (bumped on stop: an old run's awaits find out they are over)
  private shot: Shot | null = null;
  private raf = 0;
  private lastOwner: string | null = null;
  private readonly fade: HTMLDivElement;

  constructor(
    private readonly renderer: Renderer,
    private readonly state: AppState,
    /** before it starts: the globe put away (false: scenic mode can't run here now) */
    private readonly prepare: () => boolean,
  ) {
    this.fade = document.createElement('div');
    this.fade.id = 'scenicFade';
    this.fade.style.opacity = '0';
    this.fade.style.transition = `opacity ${FADE_MS}ms ease-in-out`;
  }

  get active(): boolean {
    return this.run % 2 === 1;
  }

  toggle(): void {
    if (this.active) this.stop();
    else this.start();
  }

  start(): void {
    if (this.active || !this.prepare()) return;
    this.run++;
    document.body.append(this.fade);
    void this.fade.offsetWidth; // (laid out see-through first, so it fades)
    document.body.classList.add('scenic');
    this.renderer.scenic = true;
    this.renderer.invalidate();
    // (from the next event on: the key that started it doesn't end it)
    setTimeout(() => {
      if (!this.active) return;
      addEventListener('keydown', this.onInput, true);
      addEventListener('pointerdown', this.onInput, true);
      addEventListener('wheel', this.onInput, { capture: true, passive: false });
    });
    void this.loop(this.run);
  }

  stop(): void {
    if (!this.active) return;
    this.run++;
    cancelAnimationFrame(this.raf);
    this.shot = null;
    removeEventListener('keydown', this.onInput, true);
    removeEventListener('pointerdown', this.onInput, true);
    removeEventListener('wheel', this.onInput, true);
    document.body.classList.remove('scenic');
    this.renderer.scenic = false;
    this.renderer.invalidate();
    this.fade.style.opacity = '0';
    setTimeout(() => {
      if (!this.active) this.fade.remove();
    }, FADE_MS);
  }

  /** Any input ends it, and does nothing else (a key isn't a tool, a click doesn't build). */
  private readonly onInput = (e: Event): void => {
    if (e instanceof KeyboardEvent && ['Shift', 'Alt', 'Control', 'Meta'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    this.stop();
  };

  private async loop(run: number): Promise<void> {
    const live = (): boolean => this.run === run;
    for (;;) {
      await this.fadeTo(1);
      if (!live()) return;
      const plot = this.nextPlot();
      const zoom = ZOOMS[Math.floor(Math.random() * ZOOMS.length)];
      this.renderer.setCamera(plot.x, plot.y, zoom);
      await this.drawn(live);
      if (!live()) return;
      // over the busiest part of the city, once its tiles are here
      const spot = plot.cx === null ? null : this.busiest(plot.cx, plot.cy!);
      this.shot = this.shotAt(spot ?? plot, zoom);
      this.renderer.setCamera(this.shot.x0, this.shot.y0, zoom);
      await this.drawn(live);
      if (!live()) return;
      this.shot.t0 = performance.now();
      this.raf = requestAnimationFrame(this.pan);
      await this.fadeTo(0);
      await sleep(SCENE_MS - 2 * FADE_MS);
      if (!live()) return;
    }
  }

  /** Wait till the view is drawn (or LOAD_MAX_MS): at least long enough for the camera to settle and ask for it. */
  private async drawn(live: () => boolean): Promise<void> {
    const t = performance.now();
    while (live() && performance.now() - t < LOAD_MAX_MS && !(performance.now() - t > 400 && this.renderer.viewDrawn())) await sleep(100);
  }

  private readonly pan = (now: number): void => {
    const s = this.shot;
    if (!s || s.t0 === null || !this.active) return;
    const k = Math.min(1, (now - s.t0) / SCENE_MS);
    this.renderer.setCamera(s.x0 + (s.x1 - s.x0) * k, s.y0 + (s.y1 - s.y0) * k, s.zoom);
    if (k < 1) this.raf = requestAnimationFrame(this.pan);
  };

  private fadeTo(opacity: number): Promise<void> {
    if (this.fade.style.opacity === String(opacity)) return Promise.resolve();
    this.fade.style.opacity = String(opacity);
    return sleep(FADE_MS);
  }

  /** The next plot to show: one of a city's, by the city's size (not the last city); with no cities, somewhere. */
  private nextPlot(): { x: number; y: number; cx: number | null; cy: number | null } {
    const cities = new Map<string, { pop: number; chunks: { cx: number; cy: number }[] }>();
    for (const c of this.state.here.claims.values()) {
      const city = cities.get(c.ownerId) ?? { pop: c.pop, chunks: [] };
      city.chunks.push({ cx: c.cx, cy: c.cy });
      cities.set(c.ownerId, city);
    }
    if (cities.size > 1 && this.lastOwner) cities.delete(this.lastOwner);
    const list = [...cities.entries()];
    if (!list.length) return { x: Math.random() * WORLD_W, y: WORLD_H * (0.2 + 0.5 * Math.random()), cx: null, cy: null };
    let r = Math.random() * list.reduce((a, [, c]) => a + 1 + Math.sqrt(c.pop), 0);
    let pick = list[0];
    for (const e of list) {
      r -= 1 + Math.sqrt(e[1].pop);
      if (r <= 0) {
        pick = e;
        break;
      }
    }
    this.lastOwner = pick[0];
    const ch = pick[1].chunks[Math.floor(Math.random() * pick[1].chunks.length)];
    return { x: (ch.cx + 0.5) * CHUNK, y: (ch.cy + 0.5) * CHUNK, cx: ch.cx, cy: ch.cy };
  }

  /** The busiest spot of the city with plot (cx, cy), over its plots whose tiles are here (the plot's neighbours load
   *  with it): in BUSY_CELL squares, the one with the most buildings (zone centres) in and around it, picked at random
   *  among the busiest few; there, one of its buildings. Null when none of them has any. */
  private busiest(cx: number, cy: number): { x: number; y: number } | null {
    const owner = this.state.here.claimAt(cx, cy)?.ownerId;
    const cells = new Map<number, { x: number; y: number }[]>(); // (cell key: cy * 1e6 + cx, in cells)
    const plots = owner ? [...this.state.here.claims.values()].filter((c) => c.ownerId === owner) : [{ cx, cy }];
    for (const p of plots) {
      const tiles = this.renderer.map.getChunk(p.cx, p.cy);
      if (!tiles) continue;
      for (let i = 0; i < tiles.length; i++) {
        if (!(tiles[i] & ZONEBIT)) continue;
        const x = p.cx * CHUNK + (i % CHUNK),
          y = p.cy * CHUNK + Math.floor(i / CHUNK);
        const k = Math.floor(y / BUSY_CELL) * 1e6 + Math.floor(x / BUSY_CELL);
        const list = cells.get(k);
        if (list) list.push({ x, y });
        else cells.set(k, [{ x, y }]);
      }
    }
    if (!cells.size) return null;
    const around = (k: number): number => {
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) n += cells.get(k + dy * 1e6 + dx)?.length ?? 0;
      return n;
    };
    const ranked = [...cells.keys()].map((k) => ({ k, n: around(k) })).sort((a, b) => b.n - a.n);
    const top = ranked.slice(0, Math.min(3, ranked.length));
    const list = cells.get(top[Math.floor(Math.random() * top.length)].k)!;
    const p = list[Math.floor(Math.random() * list.length)];
    return { x: p.x + 0.5, y: p.y + 0.5 };
  }

  /** A shot drifting a random way through (x, y). */
  private shotAt(mid: { x: number; y: number }, zoom: number): Shot {
    const dist = Math.min(CHUNK * 0.8, (PAN_PX_S * SCENE_MS) / 1000 / (TILE_PX * zoom));
    const a = Math.random() * 2 * Math.PI;
    const dx = (Math.cos(a) * dist) / 2,
      dy = (Math.sin(a) * dist) / 2;
    return { x0: mid.x - dx, y0: mid.y - dy, x1: mid.x + dx, y1: mid.y + dy, zoom, t0: null };
  }
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
