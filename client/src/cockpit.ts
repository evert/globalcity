// The cockpit (globe.ts): following a craft, the view from inside it. The globe draws what is out of the window (the
// camera in the craft, looking ahead or at a world); this draws the rest over it, in pixel art of an old spacecraft:
// the window's frame with its sight in the middle and the mission's name on it, and under it a panel of instruments.
// Two panels (CockpitStyle): a lander's, for the hop to the Moon (red LEDs count the time since launch and down to
// the next event, a dial shows the speed, amber digits the distances to the worlds that matter, a green screen the
// path, lamps the stages of the flight), and a ship's, for the long way to another planet: three panes in an ivory
// frame, a slate panel twice as tall, the days on the clock in teal, the signal's delay home, the seats taken, and a
// big amber screen with the planets round the sun. Buttons pick where to look, and one leaves. It knows nothing of any
// one mission: what it shows comes worked out (CockpitData, from cockpitfeed.ts). Its own little canvas, scaled up in
// whole pixels; it doesn't catch the pointer: the globe asks it what a click hit (`hit`), and lets drags on the window
// turn the view.
import { BODY, type BodyId, copy } from '@globalcity/shared';
/** An astronomical unit, km: the ship's range past a million km reads in these (Dec 22, the user). */
const AU_KM = 149_597_871;

/** Where the view looks: ahead (the way it flies), or at a world. */
export type CockpitLook = 'ahead' | BodyId;
export type CockpitButton = { look: CockpitLook } | 'exit';

/** What the green screen shows, in its own units (fitted in, the same scale both ways; y up). */
export interface ScopePicture {
  /** its name on the plate */
  title: string;
  /** what to fit in */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** worlds: filled circles, at least `px` pixels across the radius */
  bodies: readonly { x: number; y: number; r: number; px?: number }[];
  /** orbits: dotted circles, faint but for the one it flies on (`on`) */
  rings: readonly { x: number; y: number; r: number; on?: boolean }[];
  /** the path: dots */
  path: readonly { x: number; y: number }[];
  /** the craft: a blinking cross */
  craft: { x: number; y: number };
}

/** What the instruments show, worked out each frame. */
export interface CockpitData {
  /** the label on the window: the city and its mission */
  title: string;
  /** the flight's stages in order (lamps, 10 letters at most), and the one under way */
  stages: readonly string[];
  stage: number;
  burning: boolean;
  /** waiting, and for what ('PICK A SITE'): null when not */
  hold: string | null;
  /** km/s */
  kmS: number;
  /** how far above the worlds that matter (one or two) */
  ranges: readonly { name: string; km: number }[];
  /** ms since launch, and to the next event (its short name), on the clock */
  sinceMs: number;
  next: { name: string; ms: number } | null;
  scope: ScopePicture;
  /** the buttons for where to look ('ahead' and worlds), and where it looks: null once dragged off it */
  looks: readonly CockpitLook[];
  look: CockpitLook | null;
  /** its panel: a lander's (the default) or a ship's */
  style?: CockpitStyle;
  // ---- the ship's panel's ----
  /** what the speed is from */
  kmSFrom?: BodyId;
  /** its seats, and how many are taken */
  crew?: { aboard: number; seats: number };
  /** the lamps of what keeps the crew alive: the oxygen, water and food they carry, and the ship's power */
  life?: Record<'o2' | 'h2o' | 'food' | 'power', LifeLamp>;
  /** how long a signal takes to the Earth (s) */
  delayS?: number;
}
/** A life lamp: dark, lit (enough), amber (little to spare), red (not enough for the way left). */
export type LifeLamp = 'off' | 'ok' | 'low' | 'out';
/** A lander's panel, for the hop to the Moon; a ship's, for the long way to another planet. */
export type CockpitStyle = 'lander' | 'ship';

/** A look's name on its button, and under the sight. */
const lookName = (l: CockpitLook): string => (l === 'ahead' ? copy.cockpit.lookName.ahead : BODY[l].name.toUpperCase());

// ---- the colours: a lander's old panel, grey-green, its lamps and green screen; a ship's for the long way between
// planets, slate blue under an ivory frame, its readouts in teal and its screen amber ----
const LANDER_LOOK = {
  PANEL: '#5a5e51',
  PANEL_HI: '#737869',
  PANEL_LO: '#43463c',
  PANEL_DITHER: '#3a3d34',
  FRAME: '#3b3e36',
  FRAME_HI: '#5d6155',
  FRAME_LO: '#25271f',
  FRAME_DITHER: '#25271f',
  BEZEL: '#16170f',
  INK: '#e6dfc3',
  INK_DIM: '#a39d86',
  RED: '#ff4b2b',
  RED_OFF: '#3b130c',
  AMBER: '#ffb21c',
  AMBER_OFF: '#3a2809',
  GREEN: '#63ff7d',
  GREEN_DIM: '#1f7a33',
  CRT: '#061309',
  SCOPE: '#63ff7d',
  SCOPE_DIM: '#1f7a33',
  SCOPE_FAINT: '#0f4a1e',
  SCOPE_GRID: '#0d2614',
  SCOPE_HOT: '#d8ffe0',
  LAMP_OFF: '#2b2d25',
  LAMP_ON: '#f5efd2',
  LAMP_DONE: '#33452d',
  LAMP_DONE_INK: '#9fc48f',
  BTN: '#3d3f36',
  BTN_HI: '#56594c',
  BTN_LO: '#2c2e27',
  TAPE: '#121212',
  BOLT: '#7d8273',
};
type Look = typeof LANDER_LOOK;
const SHIP_LOOK: Look = {
  PANEL: '#4a5260',
  PANEL_HI: '#646d7d',
  PANEL_LO: '#353b46',
  PANEL_DITHER: '#2f353f',
  FRAME: '#b3ae9f',
  FRAME_HI: '#d2cdbd',
  FRAME_LO: '#8a8679',
  FRAME_DITHER: '#a39f91',
  BEZEL: '#15171b',
  INK: '#e9e6da',
  INK_DIM: '#98a0ad',
  RED: '#ff4b2b',
  RED_OFF: '#3b130c',
  AMBER: '#ffb21c',
  AMBER_OFF: '#3a2809',
  GREEN: '#5ff2d6',
  GREEN_DIM: '#14524a',
  CRT: '#140b03',
  SCOPE: '#ffb547',
  SCOPE_DIM: '#9a5f14',
  SCOPE_FAINT: '#563409',
  SCOPE_GRID: '#2a1a06',
  SCOPE_HOT: '#fff0c8',
  LAMP_OFF: '#2a2f38',
  LAMP_ON: '#f3efe0',
  LAMP_DONE: '#21433f',
  LAMP_DONE_INK: '#83cfc1',
  BTN: '#3a414d',
  BTN_HI: '#535b69',
  BTN_LO: '#2a2f38',
  TAPE: '#e4ddc8',
  BOLT: '#7c8593',
};
/** the ship's paint: the rust stripe along its frame */
const RUST = '#c4572a',
  RUST_LO = '#8e3a1a',
  TEAL_OFF = '#0f2b27';

// ---- two bitmap fonts: 5×7 for readings, 3×5 for the panel's labels (rows, high bit on the left) ----
const F57: Record<string, number[]> = {
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [31, 2, 4, 2, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 17, 31, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [28, 18, 17, 17, 17, 18, 28],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 17, 25, 21, 19, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 21, 10],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 17, 10, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  ':': [0, 12, 12, 0, 12, 12, 0],
  '.': [0, 0, 0, 0, 0, 12, 12],
  '-': [0, 0, 0, 31, 0, 0, 0],
  '/': [0, 1, 2, 4, 8, 16, 0],
  ',': [0, 0, 0, 0, 12, 4, 8],
  "'": [12, 4, 8, 0, 0, 0, 0],
  '&': [12, 18, 20, 8, 21, 18, 13],
  '·': [0, 0, 0, 12, 12, 0, 0],
  '!': [4, 4, 4, 4, 4, 0, 4],
  '?': [14, 17, 1, 2, 4, 0, 4],
};
const F35: Record<string, number[]> = {
  A: [2, 5, 7, 5, 5],
  B: [6, 5, 6, 5, 6],
  C: [3, 4, 4, 4, 3],
  D: [6, 5, 5, 5, 6],
  E: [7, 4, 6, 4, 7],
  F: [7, 4, 6, 4, 4],
  G: [3, 4, 5, 5, 3],
  H: [5, 5, 7, 5, 5],
  I: [7, 2, 2, 2, 7],
  J: [1, 1, 1, 5, 2],
  K: [5, 5, 6, 5, 5],
  L: [4, 4, 4, 4, 7],
  M: [5, 7, 7, 5, 5],
  N: [6, 5, 5, 5, 5],
  O: [2, 5, 5, 5, 2],
  P: [6, 5, 6, 4, 4],
  Q: [2, 5, 5, 6, 3],
  R: [6, 5, 6, 5, 5],
  S: [3, 4, 2, 1, 6],
  T: [7, 2, 2, 2, 2],
  U: [5, 5, 5, 5, 7],
  V: [5, 5, 5, 5, 2],
  W: [5, 5, 7, 7, 5],
  X: [5, 5, 2, 5, 5],
  Y: [5, 5, 2, 2, 2],
  Z: [7, 1, 2, 4, 7],
  '0': [7, 5, 5, 5, 7],
  '1': [2, 6, 2, 2, 7],
  '2': [6, 1, 2, 4, 7],
  '3': [6, 1, 2, 1, 6],
  '4': [5, 5, 7, 1, 1],
  '5': [7, 4, 6, 1, 6],
  '6': [3, 4, 7, 5, 7],
  '7': [7, 1, 1, 2, 2],
  '8': [7, 5, 7, 5, 7],
  '9': [7, 5, 7, 1, 6],
  '.': [0, 0, 0, 0, 2],
  ':': [0, 2, 0, 2, 0],
  '-': [0, 0, 7, 0, 0],
  '/': [1, 1, 2, 4, 4],
  '%': [5, 1, 2, 4, 5],
  '>': [4, 2, 1, 2, 4],
  '·': [0, 0, 2, 0, 0],
};

/** Upper case, without accents; what neither font has, a space. */
const plain = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

/** Seven segments (a top, b top right, c bottom right, d bottom, e bottom left, f top left, g middle) per digit. */
const SEGS: Record<string, string> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abdeg',
  '3': 'abcdg',
  '4': 'bcfg',
  '5': 'acdfg',
  '6': 'acdefg',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
  '-': 'g',
  ' ': '',
};

/** One instrument of the panel: its width (art px), and how to draw it there, `h` high (MODULE_H, or a tall one's
 *  two rows). */
interface Module {
  id: string;
  w: number;
  /** kept first when the panel has no room for them all (0 most) */
  rank: number;
  draw: (x: number, y: number, d: CockpitData, t: number, h: number) => void;
}
/** An instrument where it goes on the panel (art px, from the panel's top left inside its margin). */
interface Placed {
  m: Module;
  x: number;
  y: number;
  h: number;
}

/** The cockpit laid out on a screen (Cockpit.fit). */
interface Fit {
  s: number;
  w: number;
  h: number;
  placed: Placed[];
  frameTop: number;
  panelTop: number;
  left: number;
}

/** A pixel of the art is this many CSS px, at the most and at the least. */
const MAX_SCALE = 6;
const MODULE_H = 46;
/** The panel's margin round its instruments and the gap between them; the window frame's top (art px). */
const PANEL_PAD = 6,
  PANEL_GAP = 5,
  FRAME_TOP = 13;
/** two rows of instruments, and a tall one's height */
const TALL_H = MODULE_H * 2 + PANEL_GAP;

export class Cockpit {
  readonly canvas = document.createElement('canvas');
  /** what it draws on: its canvas, or for a while the ship's frame's (drawShipFrame) */
  private g: CanvasRenderingContext2D;
  /** CSS px per art pixel, and the art's size */
  private s = 2;
  /** the top of the window's frame, below a phone's notch (art px) */
  private frameTop = FRAME_TOP;
  private w = 0;
  private h = 0;
  /** the panel's top (art px), and the buttons as last drawn (art px) */
  private panelTop = 0;
  private buttons: { id: CockpitButton; x: number; y: number; w: number; h: number }[] = [];
  private shown = false;
  private shownOnce = false;
  /** the colours of the panel drawn now */
  private c: Look = LANDER_LOOK;
  private readonly modules: Record<CockpitStyle, Module[]>;
  /** the ship's instruments in columns, side by side in one band two rows high when there is room (a column of one: a
   *  tall one) */
  private readonly shipBand: readonly (readonly string[])[] = [['days', 'range'], ['vel', 'delay'], ['scope'], ['lamps', 'crew'], ['look']];
  private readonly calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

  constructor(after: HTMLElement) {
    Object.assign(this.canvas.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      display: 'none',
      pointerEvents: 'none',
      imageRendering: 'pixelated',
      // (no z-index: over the globe; the page's own elements are hidden in the cockpit: style.css)
    });
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.dataset.cockpit = '';
    after.after(this.canvas);
    this.g = this.canvas.getContext('2d')!;
    // in the order they stand on the panel; `rank` says which stay on a small screen
    this.modules = {
      lander: [
        { id: 'met', w: 104, rank: 1, draw: (x, y, d, t) => this.drawClock(x, y, d, t) },
        { id: 'vel', w: 52, rank: 3, draw: (x, y, d) => this.drawSpeed(x, y, d) },
        { id: 'scope', w: 92, rank: 5, draw: (x, y, d, t, h) => this.drawScope(x, y, 92, h, d, t) },
        { id: 'range', w: 76, rank: 4, draw: (x, y, d) => this.drawRange(x, y, d) },
        { id: 'lamps', w: 92, rank: 2, draw: (x, y, d) => this.drawLamps(x, y, d) },
        { id: 'look', w: 80, rank: 0, draw: (x, y, d, t, h) => this.drawLook(x, y, d, t, h) },
      ],
      ship: [
        { id: 'days', w: 108, rank: 1, draw: (x, y, d, t) => this.drawDays(x, y, d, t) },
        { id: 'range', w: 108, rank: 4, draw: (x, y, d) => this.drawFar(x, y, d) },
        { id: 'vel', w: 64, rank: 3, draw: (x, y, d) => this.drawShipSpeed(x, y, d) },
        { id: 'delay', w: 64, rank: 6, draw: (x, y, d, t) => this.drawDelay(x, y, d, t) },
        { id: 'scope', w: 124, rank: 5, draw: (x, y, d, t, h) => this.drawScope(x, y, 124, h, d, t) },
        { id: 'lamps', w: 92, rank: 2, draw: (x, y, d) => this.drawLamps(x, y, d) },
        { id: 'crew', w: 92, rank: 7, draw: (x, y, d) => this.drawCrew(x, y, d) },
        { id: 'look', w: 84, rank: 0, draw: (x, y, d, t, h) => this.drawLook(x, y, d, t, h) },
      ],
    };
  }
  /** The view's plate: wide enough for a button per look (the ship's, in a tall column, a button above another). */
  private lookWidth(looks: readonly CockpitLook[], style: CockpitStyle): number {
    if (style === 'ship') return 84;
    return Math.max(80, 8 + looks.reduce((a, l) => a + this.textWidth(lookName(l), true) + 5, 0));
  }

  get isShown(): boolean {
    return this.shown;
  }
  show(): void {
    this.shown = true;
    this.canvas.style.display = 'block';
  }
  hide(): void {
    this.shown = false;
    this.canvas.style.display = 'none';
  }

  /** Is this screen point (CSS px) on the panel or the frame, not the window? */
  onPanel(x: number, y: number): boolean {
    return this.shown && x >= 0 && y / this.s >= this.panelTop;
  }
  /** The button at this screen point (CSS px), if any. */
  hit(x: number, y: number): CockpitButton | null {
    if (!this.shown) return null;
    const ax = x / this.s,
      ay = y / this.s;
    for (const b of this.buttons) if (ax >= b.x - 1 && ax < b.x + b.w + 1 && ay >= b.y - 1 && ay < b.y + b.h + 1) return b.id;
    return null;
  }

  /** What a phone's notch and home bar take of the screen's edges (CSS px; style.css --safe-*): looked up now and then,
   *  for a phone turned round. */
  private safe(): { top: number; right: number; bottom: number; left: number } {
    const t = performance.now();
    if (t - this.safeAt > 1000) {
      this.safeAt = t;
      const css = getComputedStyle(document.documentElement);
      const px = (side: string): number => parseFloat(css.getPropertyValue(`--safe-${side}`)) || 0;
      this.safeArea = { top: px('top'), right: px('right'), bottom: px('bottom'), left: px('left') };
    }
    return this.safeArea;
  }
  private safeArea = { top: 0, right: 0, bottom: 0, left: 0 };
  private safeAt = -Infinity;

  /** The art's scale and size on a screen `cssW` × `cssH`, its instruments placed, where the frame and the panel
   *  start, and the panel's left edge (art px): all within the screen's safe area. */
  private fit(cssW: number, cssH: number, looks: readonly CockpitLook[], style: CockpitStyle = 'lander'): Fit {
    const safe = this.safe();
    // whole CSS px per art pixel: about 340 art px high, and room across for the instruments
    const s = Math.max(2, Math.min(MAX_SCALE, Math.round(Math.min(cssH / 340, cssW / 400))));
    const w = Math.ceil(cssW / s),
      h = Math.ceil(cssH / s),
      [top, right, bottom, left] = [safe.top, safe.right, safe.bottom, safe.left].map((px) => Math.ceil(px / s));
    const mods = this.modules[style];
    mods.find((m) => m.id === 'look')!.w = this.lookWidth(looks, style);
    const room = w - left - right,
      most = Math.max(1, Math.floor(((h - top - bottom) * 0.36 - 15) / (MODULE_H + PANEL_GAP)));
    const { placed, high } = (style === 'ship' && most >= 2 && this.band(mods, room)) || this.layout(mods, room, most);
    const panelTop = h - bottom - (high + PANEL_PAD * 2 + 3);
    return { s, w, h, placed, frameTop: top + FRAME_TOP, panelTop, left };
  }
  /** Where the sight in the middle of the window is on the screen (CSS px), as it will be drawn: for the view to be
   *  turned to put what it looks at there. */
  sightAt(cssW: number, cssH: number, looks: readonly CockpitLook[], style?: CockpitStyle): { x: number; y: number } {
    const f = this.fit(cssW, cssH, looks, style);
    return { x: f.s * (Math.floor(f.w / 2) + 0.5), y: f.s * (Math.floor((f.frameTop + f.panelTop) / 2) + 0.5) };
  }

  /** Draw it all for a screen `cssW` × `cssH`. */
  draw(d: CockpitData, cssW: number, cssH: number): void {
    const style = d.style ?? 'lander';
    const { s, w, h, placed, frameTop, panelTop, left } = this.fit(cssW, cssH, d.looks, style);
    this.c = style === 'ship' ? SHIP_LOOK : LANDER_LOOK;
    // (the notice that we're offline goes under the frame: style.css)
    if (!this.shownOnce || frameTop * s !== this.frameTop * this.s) document.documentElement.style.setProperty('--cockpit-frame', `${frameTop * s}px`);
    this.shownOnce = true;
    if (w !== this.canvas.width || h !== this.canvas.height || s !== this.s) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.canvas.style.width = `${w * s}px`;
      this.canvas.style.height = `${h * s}px`;
    }
    this.s = s;
    this.frameTop = frameTop;
    this.w = w;
    this.h = h;
    const t = performance.now();
    // the engine burning shakes it all a little (not for those who ask for less motion)
    const shake = d.burning && !this.calm?.matches ? s * Math.round(Math.random() * 2 - 1) : 0;
    this.canvas.style.transform = shake ? `translate(${shake}px, ${s * Math.round(Math.random() * 2 - 1)}px)` : '';
    const g = this.g;
    g.clearRect(0, 0, w, h);
    this.buttons = [];
    this.panelTop = panelTop;
    if (style === 'ship') this.drawShipFrame(d);
    else this.drawFrame(d);
    this.drawPanel();
    const x0 = left + PANEL_PAD,
      y0 = this.panelTop + 3 + PANEL_PAD;
    for (const p of placed) p.m.draw(x0 + p.x, y0 + p.y, d, t, p.h);
  }

  /** The instruments in rows across the panel (`room` wide), centred: as many as fit in `most` rows. */
  private layout(mods: readonly Module[], room: number, most: number): { placed: Placed[]; high: number } {
    const inside = room - PANEL_PAD * 2;
    const byRank = [...mods].sort((a, b) => a.rank - b.rank);
    let rows: Module[][] = [];
    for (let n = byRank.length; n > 0; n--) {
      const keep = new Set(byRank.slice(0, n));
      rows = [];
      let row: Module[] = [],
        used = 0;
      for (const m of mods) {
        if (!keep.has(m)) continue;
        if (row.length && used + PANEL_GAP + m.w > inside) {
          rows.push(row);
          row = [];
          used = 0;
        }
        used += (row.length ? PANEL_GAP : 0) + m.w;
        row.push(m);
      }
      if (row.length) rows.push(row);
      if (rows.length <= most) break;
    }
    const placed: Placed[] = [];
    rows.forEach((row, i) => {
      const rw = row.reduce((a, m) => a + m.w, 0) + (row.length - 1) * PANEL_GAP;
      let x = Math.floor((inside - rw) / 2);
      for (const m of row) {
        placed.push({ m, x, y: i * (MODULE_H + PANEL_GAP), h: MODULE_H });
        x += m.w + PANEL_GAP;
      }
    });
    return { placed, high: rows.length * MODULE_H + Math.max(0, rows.length - 1) * PANEL_GAP };
  }
  /** The ship's instruments in one band of columns two rows high (shipBand), centred: null without the room across. */
  private band(mods: readonly Module[], room: number): { placed: Placed[]; high: number } | null {
    const inside = room - PANEL_PAD * 2;
    const cols = this.shipBand.map((ids) => ids.map((id) => mods.find((m) => m.id === id)!));
    const wide = (col: readonly Module[]): number => Math.max(...col.map((m) => m.w));
    const all = cols.reduce((a, col) => a + wide(col), 0) + (cols.length - 1) * PANEL_GAP;
    if (all > inside) return null;
    const placed: Placed[] = [];
    let x = Math.floor((inside - all) / 2);
    for (const col of cols) {
      if (col.length === 1) placed.push({ m: col[0], x, y: 0, h: TALL_H });
      else col.forEach((m, i) => placed.push({ m, x, y: i * (MODULE_H + PANEL_GAP), h: MODULE_H }));
      x += wide(col) + PANEL_GAP;
    }
    return { placed, high: TALL_H };
  }

  // ---------- drawing helpers (art px) ----------
  private rect(x: number, y: number, w: number, h: number, c: string): void {
    this.g.fillStyle = c;
    this.g.fillRect(x, y, w, h);
  }
  /** Text in a bitmap font; returns its width. */
  private text(s: string, x: number, y: number, c: string, small = false): number {
    const font = small ? F35 : F57,
      cw = small ? 3 : 5,
      ch = small ? 5 : 7;
    this.g.fillStyle = c;
    let cx = x;
    for (const k of plain(s)) {
      const rows = font[k];
      if (rows)
        for (let r = 0; r < ch; r++) {
          const bits = rows[r];
          if (!bits) continue;
          for (let i = 0; i < cw; i++) if (bits & (1 << (cw - 1 - i))) this.g.fillRect(cx + i, y + r, 1, 1);
        }
      cx += cw + 1;
    }
    return cx - x - 1;
  }
  private textWidth(s: string, small = false): number {
    return plain(s).length * (small ? 4 : 6) - 1;
  }
  /** A sunk dark face with a bevel round it (lit from above): a screen, a dial, a row of lamps. */
  private inset(x: number, y: number, w: number, h: number, face = this.c.BEZEL): void {
    this.rect(x - 1, y - 1, w + 2, 1, this.c.PANEL_LO);
    this.rect(x - 1, y, 1, h, this.c.PANEL_LO);
    this.rect(x, y + h, w + 1, 1, this.c.PANEL_HI);
    this.rect(x + w, y, 1, h, this.c.PANEL_HI);
    this.rect(x, y, w, h, face);
  }
  /** A plate for one instrument: a raised edge, a screw in each corner, its name. */
  private plate(x: number, y: number, w: number, h: number, name: string): void {
    this.rect(x, y, w, h, this.c.PANEL);
    this.rect(x, y, w, 1, this.c.PANEL_HI);
    this.rect(x, y, 1, h, this.c.PANEL_HI);
    this.rect(x, y + h - 1, w, 1, this.c.PANEL_LO);
    this.rect(x + w - 1, y, 1, h, this.c.PANEL_LO);
    for (const [sx, sy] of [
      [x + 2, y + 2],
      [x + w - 4, y + 2],
      [x + 2, y + h - 4],
      [x + w - 4, y + h - 4],
    ]) {
      this.rect(sx, sy, 2, 2, this.c.BOLT);
      this.rect(sx + 1, sy + 1, 1, 1, this.c.PANEL_LO);
    }
    this.text(name, x + Math.floor((w - this.textWidth(name, true)) / 2), y + 2, this.c.INK, true);
  }
  /** A seven-segment digit `w` × `h` with segments `k` thick; the unlit ones faintly there, as on a real one. */
  private digit(ch: string, x: number, y: number, w: number, h: number, k: number, on: string, off: string): void {
    const lit = SEGS[ch] ?? '';
    const mid = Math.floor((h - k) / 2);
    const seg: Record<string, [number, number, number, number]> = {
      a: [x + k, y, w - 2 * k, k],
      b: [x + w - k, y + k, k, mid - k],
      c: [x + w - k, y + mid + k, k, h - mid - 2 * k],
      d: [x + k, y + h - k, w - 2 * k, k],
      e: [x, y + mid + k, k, h - mid - 2 * k],
      f: [x, y + k, k, mid - k],
      g: [x + k, y + mid, w - 2 * k, k],
    };
    for (const [s, r] of Object.entries(seg)) this.rect(r[0], r[1], r[2], r[3], lit.includes(s) ? on : off);
  }
  /** A row of seven-segment digits, ':' and '.' between them narrow; returns its width. */
  private digits(s: string, x: number, y: number, w: number, h: number, k: number, on: string, off: string): number {
    let cx = x;
    for (const ch of s) {
      if (ch === ':' || ch === '.') {
        if (ch === ':') {
          this.rect(cx, y + Math.floor(h * 0.25), k, k, on);
          this.rect(cx, y + Math.floor(h * 0.7), k, k, on);
        } else this.rect(cx, y + h - k, k, k, on);
        cx += k + 1;
        continue;
      }
      this.digit(ch, cx, y, w, h, k, on, off);
      cx += w + Math.max(1, k);
    }
    return cx - x;
  }
  /** A pixel circle (outline, or filled). */
  private circle(cx: number, cy: number, r: number, c: string, fill = false): void {
    this.g.fillStyle = c;
    for (let dy = -r; dy <= r; dy++) {
      const dx = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)));
      if (fill) this.g.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
      else {
        this.g.fillRect(cx - dx, cy + dy, 1, 1);
        this.g.fillRect(cx + dx, cy + dy, 1, 1);
      }
    }
    if (!fill)
      for (let dx = -r; dx <= r; dx++) {
        const dy = Math.round(Math.sqrt(Math.max(0, r * r - dx * dx)));
        this.g.fillRect(cx + dx, cy - dy, 1, 1);
        this.g.fillRect(cx + dx, cy + dy, 1, 1);
      }
  }
  /** A pixel line. */
  private line(x0: number, y0: number, x1: number, y1: number, c: string): void {
    this.g.fillStyle = c;
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.g.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1);
  }
  /** A lamp with its name on it, lit or not. */
  private lamp(x: number, y: number, w: number, name: string, on: boolean, colour = this.c.LAMP_ON): void {
    this.rect(x, y, w, 9, this.c.BEZEL);
    this.rect(x + 1, y + 1, w - 2, 7, on ? colour : this.c.LAMP_OFF);
    if (on) this.rect(x + 1, y + 1, w - 2, 1, '#ffffff55');
    this.text(name, x + Math.ceil((w - this.textWidth(name, true)) / 2), y + 2, on ? '#1a1608' : this.c.INK_DIM, true);
  }
  /** A push button with its name; `on` lights it. */
  private button(id: CockpitButton, x: number, y: number, w: number, h: number, name: string, on: boolean, colour = this.c.AMBER): void {
    this.buttons.push({ id, x, y, w, h });
    this.rect(x, y, w, h, this.c.BEZEL);
    this.rect(x + 1, y + 1, w - 2, h - 2, on ? colour : this.c.BTN);
    this.rect(x + 1, y + 1, w - 2, 1, on ? '#ffffff66' : this.c.BTN_HI);
    this.rect(x + 1, y + h - 2, w - 2, 1, on ? '#00000033' : this.c.BTN_LO);
    this.text(name, x + Math.ceil((w - this.textWidth(name, true)) / 2), y + Math.floor((h - 5) / 2), on ? '#1a1608' : this.c.INK, true);
  }

  // ---------- the frame round the window ----------
  private drawFrame(d: CockpitData): void {
    const { w } = this,
      top = this.frameTop,
      edge = top - FRAME_TOP,
      side = 9,
      bottom = this.panelTop,
      cut = Math.min(34, Math.floor(w / 8)),
      low = 12;
    const g = this.g;
    // the frame, then the window cut out of it row by row (an octagon: deep cuts at the top, small at the bottom)
    this.rect(0, 0, w, bottom, this.c.FRAME);
    this.dither(0, 0, w, bottom, this.c.FRAME_DITHER);
    const span = (y: number): [number, number] => {
      let inset = 0;
      if (y < top + cut) inset = top + cut - y;
      else if (y > bottom - low) inset = y - (bottom - low);
      return [side + inset, w - side - inset];
    };
    for (let y = top; y < bottom; y++) {
      const [l, r] = span(y);
      g.clearRect(l, y, r - l, 1);
      // the window's edge: in shadow along the top and the sides, the frame's lip lit below
      this.rect(l - 1, y, 1, 1, this.c.BEZEL);
      this.rect(r, y, 1, 1, this.c.BEZEL);
      this.rect(l - 2, y, 1, 1, this.c.FRAME_LO);
      this.rect(r + 1, y, 1, 1, this.c.FRAME_HI);
    }
    const [tl, tr] = span(top);
    this.rect(tl - 1, top - 1, tr - tl + 2, 1, this.c.BEZEL);
    this.rect(tl - 1, top - 2, tr - tl + 2, 1, this.c.FRAME_LO);
    // the glass: two faint streaks of a reflection
    g.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = top; y < bottom; y++) {
      const [l, r] = span(y);
      for (const [x0, wd] of [
        [Math.floor(w * 0.62), 14],
        [Math.floor(w * 0.62) + 22, 5],
      ]) {
        const x = x0 - (y - top) * 0.55;
        const a = Math.max(l, Math.round(x)),
          b = Math.min(r, Math.round(x + wd));
        if (b > a) g.fillRect(a, y, b - a, 1);
      }
    }
    // bolts round the frame
    const bolt = (x: number, y: number): void => {
      this.rect(x, y, 2, 2, this.c.BOLT);
      this.rect(x + 1, y + 1, 1, 1, this.c.FRAME_LO);
    };
    for (let x = cut + 24; x < w - cut - 24; x += 40) if (Math.abs(x - w / 2) > 60) bolt(x, edge + 4);
    for (let y = top + cut + 10; y < bottom - 14; y += 36) {
      bolt(3, y);
      bolt(w - 5, y);
    }
    this.drawSight(d, Math.floor(w / 2), Math.floor((top + bottom) / 2));
    // the mission's name on label tape along the top
    const name = d.title;
    const tw = this.textWidth(name);
    const tx = Math.floor((w - tw) / 2);
    this.rect(tx - 6, edge + 2, tw + 12, 10, this.c.TAPE);
    this.rect(tx - 6, edge + 2, tw + 12, 1, '#2a2a2a');
    this.rect(tx - 6, edge + 11, tw + 12, 1, '#000000');
    this.text(name, tx, edge + 3, '#f2f2ea');
  }

  /** The sight in the middle of the window, and where it looks under it (nothing once dragged off it). */
  private drawSight(d: CockpitData, cx: number, cy: number): void {
    const g = this.g,
      c = this.c.GREEN;
    g.globalAlpha = 0.45;
    this.circle(cx, cy, 12, c);
    this.rect(cx - 26, cy, 10, 1, c);
    this.rect(cx + 17, cy, 10, 1, c);
    this.rect(cx, cy - 22, 1, 6, c);
    this.rect(cx, cy + 17, 1, 6, c);
    this.rect(cx, cy, 1, 1, c);
    for (const k of [-6, 6]) {
      this.rect(cx + k, cy - 1, 1, 3, c);
      this.rect(cx - 1, cy + k, 3, 1, c);
    }
    g.globalAlpha = 1;
    if (d.look) {
      const look = lookName(d.look);
      g.globalAlpha = 0.6;
      this.text(look, cx - Math.floor(this.textWidth(look, true) / 2), cy + 26, c, true);
      g.globalAlpha = 1;
    }
  }

  /** A sparse ordered dither of a darker colour over a surface: worn metal. */
  private dither(x: number, y: number, w: number, h: number, c: string): void {
    this.g.fillStyle = c;
    for (let j = y; j < y + h; j += 2) for (let i = x + ((j >> 1) % 2) * 2; i < x + w; i += 4) if ((i * 7 + j * 13) % 5 === 0) this.g.fillRect(i, j, 1, 1);
  }

  private drawPanel(): void {
    const { w, h } = this,
      y = this.panelTop;
    this.rect(0, y, w, h - y, this.c.PANEL_LO);
    this.dither(0, y, w, h - y, this.c.PANEL_DITHER);
    // the lip where the panel meets the window
    this.rect(0, y, w, 1, this.c.BEZEL);
    this.rect(0, y + 1, w, 1, this.c.PANEL_HI);
    this.rect(0, y + 2, w, 1, this.c.PANEL);
  }

  // ---------- the instruments ----------
  /** Red LEDs: the time since launch, and to the next event. */
  private drawClock(x: number, y: number, d: CockpitData, t: number): void {
    this.plate(x, y, 104, MODULE_H, copy.cockpit.drawClock.missionElapsedTime);
    this.inset(x + 5, y + 9, 94, 17);
    const hms = (ms: number): string => {
      const s = Math.max(0, Math.floor(ms / 1000));
      const hh = Math.min(99, Math.floor(s / 3600));
      return `${String(hh).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };
    const big = hms(d.sinceMs);
    // 6 digits 8 wide + 2 colons: centred
    const bw = 6 * 10 + 2 * 3;
    this.digits(big, x + 5 + Math.floor((94 - bw) / 2), y + 11, 8, 13, 2, this.c.RED, this.c.RED_OFF);
    // the next event: its name in amber, the time to it in small LEDs
    this.inset(x + 5, y + 30, 94, 11);
    if (d.hold) {
      const blink = Math.floor(t / 600) % 2 === 0;
      this.text(copy.cockpit.drawClock.hold, x + 8, y + 32, blink ? this.c.AMBER : this.c.AMBER_OFF);
      this.text(d.hold, x + 36, y + 33, this.c.INK_DIM, true);
    } else if (d.next) {
      this.text(copy.cockpit.drawClock.next, x + 8, y + 33, this.c.INK_DIM, true);
      this.text(d.next.name, x + 26, y + 32, this.c.AMBER);
      this.digits(hms(d.next.ms), x + 98 - (6 * 6 + 2 * 2), y + 31, 5, 9, 1, this.c.RED, '#2a0e09');
    }
  }

  /** A dial: the speed, 0 to 12 km/s. */
  private drawSpeed(x: number, y: number, d: CockpitData): void {
    this.plate(x, y, 52, MODULE_H, copy.cockpit.drawSpeed.velocity);
    const cx = x + 26,
      cy = y + 21,
      r = 12;
    this.circle(cx, cy, r + 2, this.c.PANEL_LO, true);
    this.circle(cx, cy, r + 1, this.c.BEZEL, true);
    this.circle(cx, cy, r, '#1d1f19', true);
    // a scale over 270°, from bottom left round the top to bottom right; ticks every km/s, longer every 3
    const ang = (v: number): number => Math.PI * 0.75 + (Math.min(12, Math.max(0, v)) / 12) * Math.PI * 1.5;
    for (let v = 0; v <= 12; v++) {
      const a = ang(v),
        r0 = v % 3 ? r - 2 : r - 4;
      this.line(
        Math.round(cx + Math.cos(a) * r0),
        Math.round(cy + Math.sin(a) * r0),
        Math.round(cx + Math.cos(a) * (r - 1)),
        Math.round(cy + Math.sin(a) * (r - 1)),
        v >= 11 ? this.c.RED : this.c.INK,
      );
    }
    const a = ang(d.kmS);
    this.line(cx, cy, Math.round(cx + Math.cos(a) * (r - 3)), Math.round(cy + Math.sin(a) * (r - 3)), this.c.AMBER);
    this.rect(cx - 1, cy - 1, 2, 2, this.c.BOLT);
    const v = d.kmS.toFixed(2),
      vw = this.textWidth(v, true) + 4 + this.textWidth('KM/S', true);
    this.text(v, cx - Math.floor(vw / 2), y + 38, this.c.GREEN, true);
    this.text('KM/S', cx - Math.floor(vw / 2) + this.textWidth(v, true) + 4, y + 38, this.c.INK_DIM, true);
  }

  /** Amber digits: how far above the worlds that matter (a row each, two at most). */
  private drawRange(x: number, y: number, d: CockpitData): void {
    this.plate(x, y, 76, MODULE_H, copy.cockpit.drawRange.rangeKm);
    const row = (yy: number, name: string, km: number | null): void => {
      this.text(name.slice(0, 6), x + 4, yy + 3, this.c.INK, true);
      this.inset(x + 28, yy, 43, 12);
      // no leading zeros: those digits stay dark (and all of them with nothing to show)
      const s = km === null ? '      ' : String(Math.min(999999, Math.max(0, Math.round(km)))).padStart(6, ' ');
      this.digits(s, x + 32, yy + 2, 5, 8, 1, this.c.AMBER, this.c.AMBER_OFF);
    };
    for (let i = 0; i < 2; i++) {
      const r = d.ranges[i];
      row(y + 11 + i * 17, r?.name ?? '', r?.km ?? null);
    }
  }

  /** The green screen: the picture the mission gives (worlds, orbits, the path), the craft blinking on it. */
  private drawScope(x: number, y: number, w: number, h: number, d: CockpitData, t: number): void {
    const p = d.scope;
    this.plate(x, y, w, h, p.title);
    const sx = x + 5,
      sy = y + 9,
      sw = w - 10,
      sh = h - 13;
    this.inset(sx, sy, sw, sh, this.c.CRT);
    const g = this.g;
    // a faint grid
    g.fillStyle = this.c.SCOPE_GRID;
    for (let i = sx + 4; i < sx + sw; i += 8) for (let j = sy + 2; j < sy + sh; j += 2) g.fillRect(i, j, 1, 1);
    const { x0, y0, x1, y1 } = p.box;
    const k = Math.min((sw - 6) / Math.max(1e-9, x1 - x0), (sh - 6) / Math.max(1e-9, y1 - y0));
    const ox = sx + sw / 2 - ((x0 + x1) / 2) * k,
      oy = sy + sh / 2 + ((y0 + y1) / 2) * k;
    const at = (q: { x: number; y: number }): [number, number] => [Math.round(ox + q.x * k), Math.round(oy - q.y * k)];
    const inside = (px: number, py: number): boolean => px > sx && px < sx + sw - 1 && py > sy && py < sy + sh - 1;
    const dotAt = (px: number, py: number, c: string): void => {
      if (inside(px, py)) this.rect(px, py, 1, 1, c);
    };
    // orbits, faint; the path, dotted; the worlds
    for (const r of p.rings) {
      const [cx, cy] = at(r);
      const rr = Math.round(r.r * k);
      const n = Math.max(16, Math.min(160, Math.round(rr * 4)));
      for (let i = 0; i < n; i += 2) {
        const a = (i / n) * Math.PI * 2;
        dotAt(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr), r.on ? this.c.SCOPE_DIM : this.c.SCOPE_FAINT);
      }
    }
    for (let i = 0; i < p.path.length; i += 2) {
      const [px, py] = at(p.path[i]);
      dotAt(px, py, this.c.SCOPE_DIM);
    }
    for (const b of p.bodies) {
      const [cx, cy] = at(b);
      const rr = Math.max(b.px ?? 1, Math.round(b.r * k));
      if (rr >= 4) {
        this.circle(cx, cy, rr, this.c.SCOPE_DIM, true);
        this.circle(cx, cy, rr, this.c.SCOPE);
      } else this.circle(cx, cy, rr, this.c.SCOPE, true);
    }
    // the craft: a cross, blinking bright and dim
    const [lx, ly] = at(p.craft);
    const bright = Math.floor(t / 400) % 2 === 0 || d.burning;
    dotAt(lx, ly, bright ? this.c.SCOPE_HOT : this.c.SCOPE);
    for (const [ddx, ddy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ])
      dotAt(lx + ddx, ly + ddy, bright ? this.c.SCOPE : this.c.SCOPE_DIM);
    // scan lines, and the corners rounded
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let j = sy + 1; j < sy + sh; j += 2) g.fillRect(sx, j, sw, 1);
    this.rect(sx, sy, 1, 1, this.c.PANEL_LO);
    this.rect(sx + sw - 1, sy, 1, 1, this.c.PANEL_LO);
    this.rect(sx, sy + sh - 1, 1, 1, this.c.PANEL_HI);
    this.rect(sx + sw - 1, sy + sh - 1, 1, 1, this.c.PANEL_HI);
  }

  /** Lamps for the stages of the flight: the one under way lit, those flown dimly green. Eight at a time: with more,
   *  the eight round the one under way. */
  private drawLamps(x: number, y: number, d: CockpitData): void {
    this.plate(x, y, 92, MODULE_H, copy.cockpit.drawLamps.flightPhase);
    const from = Math.max(0, Math.min(d.stages.length - 8, d.stage - 3));
    for (let i = 0; i < 8; i++) {
      const n = from + i,
        name = d.stages[n] ?? '';
      const lx = x + 4 + (i >> 2) * 43,
        ly = y + 9 + (i % 4) * 9;
      if (n < d.stage && name) {
        this.rect(lx, ly, 41, 9, this.c.BEZEL);
        this.rect(lx + 1, ly + 1, 39, 7, this.c.LAMP_DONE);
        this.text(name, lx + Math.ceil((41 - this.textWidth(name, true)) / 2), ly + 2, this.c.LAMP_DONE_INK, true);
      } else this.lamp(lx, ly, 41, name, n === d.stage);
    }
  }

  /** Where to look, the engine and hold lamps, and the way out. */
  private drawLook(x: number, y: number, d: CockpitData, t: number, h: number): void {
    if (h > MODULE_H) return this.drawTallLook(x, y, d, t, h);
    const w = this.lookWidth(d.looks, d.style ?? 'lander');
    this.plate(x, y, w, MODULE_H, copy.cockpit.drawLook.view);
    // a button per look, across the plate
    const names = d.looks.map(lookName),
      room = w - 8 - (names.length - 1),
      text = names.reduce((a, n) => a + this.textWidth(n, true), 0);
    let bx0 = x + 4;
    d.looks.forEach((l, i) => {
      const bw = i === names.length - 1 ? x + w - 4 - bx0 : this.textWidth(names[i], true) + Math.floor((room - text) / names.length);
      this.button({ look: l }, bx0, y + 9, bw, 10, names[i], d.look === l, d.style === 'ship' ? this.c.GREEN : this.c.AMBER);
      bx0 += bw + 1;
    });
    const half = Math.floor((w - 10) / 2);
    this.lamp(x + 4, y + 21, half, copy.cockpit.drawLook.engine, d.burning && Math.floor(t / 90) % 9 !== 0, this.c.AMBER);
    this.lamp(x + w - 4 - half, y + 21, half, copy.cockpit.drawLook.hold, !!d.hold && Math.floor(t / 600) % 2 === 0, this.c.RED);
    this.leaveButton(x + 4, y + 32, w - 8);
  }

  /** The way out: a red button behind black-and-yellow stripes, `bw` wide. */
  private leaveButton(bx: number, by: number, bw: number): void {
    const bh = 10,
      name = copy.cockpit.drawLook.leaveCockpit;
    for (let i = 0; i < bw + bh; i++) {
      const c = Math.floor(i / 3) % 2 ? '#e8b923' : '#151510';
      for (let j = 0; j < bh; j++) {
        const xx = i - j;
        if (xx >= 0 && xx < bw && (j === 0 || j === bh - 1 || xx < 2 || xx >= bw - 2)) this.rect(bx + xx, by + j, 1, 1, c);
      }
    }
    this.button('exit', bx + 2, by + 1, bw - 4, bh - 2, name, false);
    this.rect(bx + 3, by + 2, bw - 6, bh - 4, '#a8231a');
    this.text(name, bx + Math.ceil((bw - this.textWidth(name, true)) / 2), by + 3, this.c.INK, true);
  }

  // ---------- the ship's own: its frame and instruments ----------
  /** The frame drawn once for a size (it doesn't change), and what it was drawn for. */
  private shipArt: HTMLCanvasElement | null = null;
  private shipArtKey = '';
  /** Three panes in an ivory frame: a wide one in the middle, the sight in it, and one each side, their outer
   *  edges slanting in at the top; a sill below with the ship's rust stripe, the mission painted along the top. */
  private drawShipFrame(d: CockpitData): void {
    const { w } = this,
      top = this.frameTop,
      bottom = this.panelTop,
      key = `${w}:${top}:${bottom}:${d.title}`;
    if (key !== this.shipArtKey || !this.shipArt) {
      this.shipArt ??= document.createElement('canvas');
      this.shipArt.width = w;
      this.shipArt.height = Math.max(1, bottom);
      this.shipArtKey = key;
      const g = this.g;
      // (drawn with the same helpers, into its own canvas)
      this.g = this.shipArt.getContext('2d')!;
      try {
        this.paintShipFrame(d.title, w, top, bottom);
      } finally {
        this.g = g;
      }
    }
    this.g.drawImage(this.shipArt, 0, 0);
    this.drawSight(d, Math.floor(w / 2), Math.floor((top + bottom) / 2));
  }
  private paintShipFrame(title: string, w: number, top: number, bottom: number): void {
    const c = this.c,
      g = this.g,
      edge = top - FRAME_TOP,
      side = 9,
      sill = bottom - 8,
      a = Math.floor(w * 0.24),
      post = 8,
      sideTop = top + 9,
      cut = Math.min(30, Math.floor(w / 10));
    this.rect(0, 0, w, bottom, c.FRAME);
    this.dither(0, 0, w, bottom, c.FRAME_DITHER);
    /** the glass on row y: [from, to) for each pane */
    const panes = (y: number): [number, number][] => {
      const out: [number, number][] = [];
      if (y >= sideTop && y < sill) {
        const k = Math.max(0, Math.round(cut - (y - sideTop) * 0.8), y - (sill - 4));
        out.push([side + k, a - post]);
      }
      if (y >= top && y < sill) {
        const k = Math.max(0, top + 6 - y, y - (sill - 3));
        out.push([a + k, w - a - k]);
      }
      if (y >= sideTop && y < sill) {
        const k = Math.max(0, Math.round(cut - (y - sideTop) * 0.8), y - (sill - 4));
        out.push([w - a + post, w - side - k]);
      }
      return out;
    };
    /** what of spans `p` isn't in spans `q` */
    const minus = (p: [number, number][], q: [number, number][]): [number, number][] => {
      const out: [number, number][] = [];
      for (const [l, r] of p) {
        let from = l;
        for (const [ql, qr] of q) {
          if (qr <= from || ql >= r) continue;
          if (ql > from) out.push([from, ql]);
          from = Math.max(from, qr);
        }
        if (from < r) out.push([from, r]);
      }
      return out;
    };
    let prev: [number, number][] = [];
    for (let y = top - 1; y <= sill; y++) {
      const cur = panes(y);
      for (const [l, r] of cur) {
        g.clearRect(l, y, r - l, 1);
        this.rect(l - 1, y, 1, 1, c.BEZEL);
        this.rect(r, y, 1, 1, c.BEZEL);
        this.rect(l - 2, y, 1, 1, c.FRAME_LO);
        this.rect(r + 1, y, 1, 1, c.FRAME_HI);
      }
      // (the top of a pane in shadow, the lip under one lit)
      for (const [l, r] of minus(cur, prev)) {
        this.rect(l - 1, y - 1, r - l + 2, 1, c.BEZEL);
        this.rect(l - 1, y - 2, r - l + 2, 1, c.FRAME_LO);
      }
      for (const [l, r] of minus(prev, cur)) {
        this.rect(l - 1, y, r - l + 2, 1, c.BEZEL);
        this.rect(l - 1, y + 1, r - l + 2, 1, c.FRAME_HI);
      }
      prev = cur;
    }
    // the glass: a faint streak of a reflection across each pane
    g.fillStyle = 'rgba(255,255,255,0.035)';
    for (let y = top; y < sill; y++)
      for (const [l, r] of panes(y))
        for (const [x0, wd] of [
          [l + Math.floor((r - l) * 0.7), 10],
          [l + Math.floor((r - l) * 0.7) + 16, 4],
        ]) {
          const x = x0 - (y - top) * 0.5;
          const p = Math.max(l, Math.round(x)),
            q = Math.min(r, Math.round(x + wd));
          if (q > p) g.fillRect(p, y, q - p, 1);
        }
    // bolts down the posts and along the top
    const bolt = (x: number, y: number): void => {
      this.rect(x, y, 2, 2, c.BOLT);
      this.rect(x + 1, y + 1, 1, 1, c.FRAME_LO);
    };
    for (let y = sideTop + 6; y < sill - 6; y += 22) {
      bolt(a - post + 3, y);
      bolt(w - a + post - 5, y);
      bolt(3, y + 11);
      bolt(w - 5, y + 11);
    }
    // the sill: the rust stripe
    this.rect(0, sill + 3, w, 2, RUST);
    this.rect(0, sill + 5, w, 1, RUST_LO);
    // the mission painted along the top, between two stripes
    const tw = this.textWidth(title),
      tx = Math.floor((w - tw) / 2);
    for (const [x0, x1] of [
      [side + cut + 4, tx - 8],
      [tx + tw + 8, w - side - cut - 4],
    ])
      if (x1 > x0) {
        this.rect(x0, edge + 5, x1 - x0, 2, RUST);
        this.rect(x0, edge + 7, x1 - x0, 1, RUST_LO);
      }
    this.text(title, tx, edge + 3, RUST_LO);
  }

  /** Teal digits: the days, hours, minutes and seconds since launch, and to the next event. */
  private drawDays(x: number, y: number, d: CockpitData, t: number): void {
    const c = this.c;
    this.plate(x, y, 108, MODULE_H, copy.cockpit.drawClock.missionElapsedTime);
    this.inset(x + 5, y + 9, 98, 17);
    /** days (`n` digits), hours, minutes, seconds */
    const dhms = (ms: number, n: number): string => {
      const s = Math.max(0, Math.floor(ms / 1000));
      const dd = Math.min(10 ** n - 1, Math.floor(s / 86_400)),
        two = (k: number): string => String(k).padStart(2, '0');
      return `${String(dd).padStart(n, '0')}:${two(Math.floor((s % 86_400) / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
    };
    // 9 digits 7 wide + 3 colons: centred
    const bw = 9 * 9 + 3 * 3;
    this.digits(dhms(d.sinceMs, 3), x + 5 + Math.floor((98 - bw) / 2), y + 11, 7, 13, 2, c.GREEN, TEAL_OFF);
    this.inset(x + 5, y + 30, 98, 11);
    if (d.hold) {
      const blink = Math.floor(t / 600) % 2 === 0;
      this.text(copy.cockpit.drawClock.hold, x + 8, y + 32, blink ? c.AMBER : c.AMBER_OFF);
      this.text(d.hold, x + 36, y + 33, c.INK_DIM, true);
    } else if (d.next) {
      this.text(copy.cockpit.drawClock.next, x + 7, y + 33, c.INK_DIM, true);
      this.text(d.next.name, x + 24, y + 32, c.AMBER);
      this.digits(dhms(d.next.ms, 2), x + 102 - (8 * 6 + 3 * 2), y + 31, 5, 9, 1, c.GREEN, TEAL_OFF);
    }
  }

  /** How far from the worlds that matter: km near one, millions of km out between them. */
  private drawFar(x: number, y: number, d: CockpitData): void {
    const c = this.c;
    this.plate(x, y, 108, MODULE_H, copy.cockpit.ship.range);
    const row = (yy: number, name: string, km: number | null): void => {
      this.text(name.slice(0, 6), x + 4, yy + 3, c.INK, true);
      this.inset(x + 30, yy, 52, 12);
      const far = km !== null && km >= 1e6,
        s =
          km === null
            ? '      '
            : far
              ? (Math.min(99, km / AU_KM).toFixed(3) as string).padStart(7, ' ')
              : String(Math.max(0, Math.round(km))).padStart(6, ' ');
      this.digits(s, x + 33 + (far ? 0 : 3), yy + 2, 5, 8, 1, c.AMBER, c.AMBER_OFF);
      if (km !== null) this.text(far ? copy.cockpit.ship.au : copy.cockpit.ship.km, x + 85, yy + 4, c.INK_DIM, true);
    };
    for (let i = 0; i < 2; i++) {
      const r = d.ranges[i];
      row(y + 11 + i * 17, r?.name ?? '', r?.km ?? null);
    }
  }

  /** The speed in teal digits, what from, and a bar to 40 km/s. */
  private drawShipSpeed(x: number, y: number, d: CockpitData): void {
    const c = this.c;
    this.plate(x, y, 64, MODULE_H, copy.cockpit.drawSpeed.velocity);
    this.inset(x + 5, y + 9, 54, 17);
    const v = Math.min(99.99, Math.max(0, d.kmS)).toFixed(2).padStart(5, ' ');
    this.digits(v, x + 9, y + 11, 7, 13, 2, c.GREEN, TEAL_OFF);
    const unit = copy.cockpit.ship.kmS,
      from = d.kmSFrom ? BODY[d.kmSFrom].name.toUpperCase() : '';
    this.text(unit, x + 5, y + 29, c.INK_DIM, true);
    this.text(from, x + 59 - this.textWidth(from, true), y + 29, c.GREEN, true);
    // the bar: a tick each 10 km/s
    this.inset(x + 5, y + 37, 54, 4);
    const k = Math.round((54 * Math.min(40, d.kmS)) / 40);
    this.rect(x + 5, y + 38, k, 2, c.GREEN);
    for (let i = 1; i < 4; i++) this.rect(x + 5 + Math.round((54 * i) / 4), y + 37, 1, 4, c.PANEL_LO);
  }

  /** How long a signal takes home, minutes and seconds, and one on its way along a line to the Earth. */
  private drawDelay(x: number, y: number, d: CockpitData, t: number): void {
    const c = this.c;
    this.plate(x, y, 64, MODULE_H, copy.cockpit.ship.signalDelay);
    this.inset(x + 5, y + 9, 54, 17);
    const s = Math.max(0, Math.round(d.delayS ?? 0)),
      mmss = `${String(Math.min(99, Math.floor(s / 60))).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    this.digits(mmss, x + 13, y + 11, 7, 13, 2, c.AMBER, c.AMBER_OFF);
    // the ship, the Earth, the line between them and a signal going along it as fast as it does
    const x0 = x + 8,
      x1 = x + 55,
      ly = y + 36;
    for (let i = x0 + 3; i < x1 - 3; i += 2) this.rect(i, ly, 1, 1, c.GREEN_DIM);
    this.rect(x0 - 1, ly - 1, 3, 3, c.INK);
    this.circle(x1, ly, 2, c.GREEN, true);
    const period = Math.max(600, (d.delayS ?? 0) * 1000),
      k = (t % period) / period;
    const px = Math.round(x0 + 3 + (x1 - x0 - 6) * k);
    this.rect(px - 1, ly, 3, 1, c.AMBER);
    this.rect(px, ly - 1, 1, 3, c.AMBER);
  }

  /** The seats, a helmet lit for each one taken, and the life lamps. */
  private drawCrew(x: number, y: number, d: CockpitData): void {
    const c = this.c;
    this.plate(x, y, 92, MODULE_H, copy.cockpit.ship.crew);
    const seats = Math.min(8, d.crew?.seats ?? 8),
      aboard = Math.min(seats, d.crew?.aboard ?? 0);
    this.inset(x + 4, y + 9, 84, 13);
    const step = Math.floor(84 / seats);
    for (let i = 0; i < seats; i++) this.helmet(x + 4 + i * step + Math.floor((step - 7) / 2), y + 11, i < aboard);
    const lamps = [
      [copy.cockpit.ship.o2, d.life?.o2],
      [copy.cockpit.ship.h2o, d.life?.h2o],
      [copy.cockpit.ship.food, d.life?.food],
      [copy.cockpit.ship.power, d.life?.power],
    ] as const;
    lamps.forEach(([n, l], i) => this.lamp(x + 4 + i * 21, y + 27, 20, n, !!l && l !== 'off', l === 'out' ? c.RED : l === 'low' ? c.AMBER : c.GREEN));
    this.rect(x + 4, y + 38, 84, 1, c.PANEL_LO);
  }
  /** A helmet, 7 × 9: lit for a seat taken. */
  private helmet(x: number, y: number, on: boolean): void {
    const c = this.c,
      shell = on ? c.INK : c.LAMP_OFF,
      visor = on ? c.AMBER : c.BEZEL;
    const rows = ['..###..', '.#####.', '##vvv##', '#vvvvv#', '##vvv##', '.#####.', '#######'];
    rows.forEach((r, j) => {
      for (let i = 0; i < 7; i++) if (r[i] !== '.') this.rect(x + i, y + j, 1, 1, r[i] === 'v' ? visor : shell);
    });
  }

  /** The ship's view plate, two rows high: a button per look one above another, the engine and hold lamps, the way out. */
  private drawTallLook(x: number, y: number, d: CockpitData, t: number, h: number): void {
    const c = this.c,
      w = 84;
    this.plate(x, y, w, h, copy.cockpit.drawLook.view);
    d.looks.forEach((l, i) => this.button({ look: l }, x + 4, y + 9 + i * 14, w - 8, 12, lookName(l), d.look === l, c.GREEN));
    const ly = y + 9 + d.looks.length * 14 + 2;
    this.lamp(x + 4, ly, w - 8, copy.cockpit.drawLook.engine, d.burning && Math.floor(t / 90) % 9 !== 0, c.AMBER);
    this.lamp(x + 4, ly + 11, w - 8, copy.cockpit.drawLook.hold, !!d.hold && Math.floor(t / 600) % 2 === 0, c.RED);
    this.leaveButton(x + 4, y + h - 15, w - 8);
  }
}
