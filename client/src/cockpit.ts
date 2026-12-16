// The cockpit (globe.ts): following a craft, the view from inside it. The globe draws what is out of the window (the
// camera in the craft, looking ahead or at a world); this draws the rest over it, in pixel art of an old spacecraft:
// the window's frame with its sight in the middle and the mission's name on a strip of label tape, and under it a
// panel of instruments. Red LEDs count the time since launch and down to the next event, a dial shows the speed, amber
// digits the distances to the worlds that matter, a green screen the path, and lamps light for the stages of the
// flight; buttons pick where to look, and one leaves. It knows nothing of any one mission: what it shows comes worked
// out (CockpitData, from cockpitfeed.ts). Its own little canvas, scaled up in whole pixels; it doesn't catch the
// pointer: the globe asks it what a click hit (`hit`), and lets drags on the window turn the view.
import { BODY, type BodyId, copy } from '@globalcity/shared';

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
}

/** A look's name on its button, and under the sight. */
const lookName = (l: CockpitLook): string => (l === 'ahead' ? copy.cockpit.lookName.ahead : BODY[l].name.toUpperCase());

// ---- the colours: an old panel's grey-green, its lamps and screens ----
const PANEL = '#5a5e51',
  PANEL_HI = '#737869',
  PANEL_LO = '#43463c',
  FRAME = '#3b3e36',
  FRAME_HI = '#5d6155',
  FRAME_LO = '#25271f',
  BEZEL = '#16170f',
  INK = '#e6dfc3',
  INK_DIM = '#a39d86',
  RED = '#ff4b2b',
  RED_OFF = '#3b130c',
  AMBER = '#ffb21c',
  AMBER_OFF = '#3a2809',
  GREEN = '#63ff7d',
  GREEN_DIM = '#1f7a33',
  CRT = '#061309',
  LAMP_OFF = '#2b2d25',
  LAMP_ON = '#f5efd2',
  LAMP_DONE = '#33452d',
  TAPE = '#121212',
  BOLT = '#7d8273';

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

/** One instrument of the panel: its size (art px) and how to draw it there. */
interface Module {
  id: string;
  w: number;
  h: number;
  /** kept first when the panel has no room for them all (0 most) */
  rank: number;
  draw: (x: number, y: number, d: CockpitData, t: number) => void;
}

/** The cockpit laid out on a screen (Cockpit.fit). */
interface Fit {
  s: number;
  w: number;
  h: number;
  rows: Module[][];
  frameTop: number;
  panelTop: number;
  left: number;
  room: number;
}

/** A pixel of the art is this many CSS px, at the most and at the least. */
const MAX_SCALE = 6;
const MODULE_H = 46;
/** The panel's margin round its instruments and the gap between them; the window frame's top (art px). */
const PANEL_PAD = 6,
  PANEL_GAP = 5,
  FRAME_TOP = 13;

export class Cockpit {
  readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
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
  private readonly modules: Module[];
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
    this.modules = [
      { id: 'met', w: 104, h: MODULE_H, rank: 1, draw: (x, y, d, t) => this.drawClock(x, y, d, t) },
      { id: 'vel', w: 52, h: MODULE_H, rank: 3, draw: (x, y, d) => this.drawSpeed(x, y, d) },
      { id: 'scope', w: 92, h: MODULE_H, rank: 5, draw: (x, y, d, t) => this.drawScope(x, y, d, t) },
      { id: 'range', w: 76, h: MODULE_H, rank: 4, draw: (x, y, d) => this.drawRange(x, y, d) },
      { id: 'lamps', w: 92, h: MODULE_H, rank: 2, draw: (x, y, d) => this.drawLamps(x, y, d) },
      { id: 'look', w: 80, h: MODULE_H, rank: 0, draw: (x, y, d, t) => this.drawLook(x, y, d, t) },
    ];
  }
  /** The view's plate: wide enough for a button per look. */
  private lookWidth(looks: readonly CockpitLook[]): number {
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

  /** The art's scale and size on a screen `cssW` × `cssH`, its instruments in rows, where the frame and the panel
   *  start, and the room across for the instruments, from `left` (art px): all within the screen's safe area. */
  private fit(cssW: number, cssH: number, looks: readonly CockpitLook[]): Fit {
    const safe = this.safe();
    // whole CSS px per art pixel: about 340 art px high, and room across for the instruments
    const s = Math.max(2, Math.min(MAX_SCALE, Math.round(Math.min(cssH / 340, cssW / 400))));
    const w = Math.ceil(cssW / s),
      h = Math.ceil(cssH / s),
      [top, right, bottom, left] = [safe.top, safe.right, safe.bottom, safe.left].map((px) => Math.ceil(px / s));
    this.modules.find((m) => m.id === 'look')!.w = this.lookWidth(looks);
    const room = w - left - right,
      rows = this.layout(room, h - top - bottom);
    const panelTop = h - bottom - (rows.length * MODULE_H + (rows.length - 1) * PANEL_GAP + PANEL_PAD * 2 + 3);
    return { s, w, h, rows, frameTop: top + FRAME_TOP, panelTop, left, room };
  }
  /** Where the sight in the middle of the window is on the screen (CSS px), as it will be drawn: for the view to be
   *  turned to put what it looks at there. */
  sightAt(cssW: number, cssH: number, looks: readonly CockpitLook[]): { x: number; y: number } {
    const f = this.fit(cssW, cssH, looks);
    return { x: f.s * (Math.floor(f.w / 2) + 0.5), y: f.s * (Math.floor((f.frameTop + f.panelTop) / 2) + 0.5) };
  }

  /** Draw it all for a screen `cssW` × `cssH`. */
  draw(d: CockpitData, cssW: number, cssH: number): void {
    const { s, w, h, rows, frameTop, panelTop, left, room } = this.fit(cssW, cssH, d.looks);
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
    const PAD = PANEL_PAD,
      GAP = PANEL_GAP;
    this.drawFrame(d);
    this.drawPanel();
    let y = this.panelTop + 3 + PAD;
    for (const row of rows) {
      const rw = row.reduce((a, m) => a + m.w, 0) + (row.length - 1) * GAP;
      let x = left + Math.floor((room - rw) / 2);
      for (const m of row) {
        m.draw(x, y, d, t);
        x += m.w + GAP;
      }
      y += MODULE_H + GAP;
    }
  }

  /** The instruments in rows across the panel: as many as fit, the panel no more than about a third of the height. */
  private layout(w: number, h: number): Module[][] {
    const room = w - 12,
      most = Math.max(1, Math.floor((h * 0.36 - 15) / (MODULE_H + 5)));
    const byRank = [...this.modules].sort((a, b) => a.rank - b.rank);
    for (let n = byRank.length; n > 0; n--) {
      const keep = new Set(byRank.slice(0, n));
      const rows: Module[][] = [];
      let row: Module[] = [],
        used = 0;
      for (const m of this.modules) {
        if (!keep.has(m)) continue;
        if (row.length && used + 5 + m.w > room) {
          rows.push(row);
          row = [];
          used = 0;
        }
        used += (row.length ? 5 : 0) + m.w;
        row.push(m);
      }
      if (row.length) rows.push(row);
      if (rows.length <= most || n === 1) return rows;
    }
    return [];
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
  private inset(x: number, y: number, w: number, h: number, face = BEZEL): void {
    this.rect(x - 1, y - 1, w + 2, 1, PANEL_LO);
    this.rect(x - 1, y, 1, h, PANEL_LO);
    this.rect(x, y + h, w + 1, 1, PANEL_HI);
    this.rect(x + w, y, 1, h, PANEL_HI);
    this.rect(x, y, w, h, face);
  }
  /** A plate for one instrument: a raised edge, a screw in each corner, its name. */
  private plate(x: number, y: number, w: number, h: number, name: string): void {
    this.rect(x, y, w, h, PANEL);
    this.rect(x, y, w, 1, PANEL_HI);
    this.rect(x, y, 1, h, PANEL_HI);
    this.rect(x, y + h - 1, w, 1, PANEL_LO);
    this.rect(x + w - 1, y, 1, h, PANEL_LO);
    for (const [sx, sy] of [
      [x + 2, y + 2],
      [x + w - 4, y + 2],
      [x + 2, y + h - 4],
      [x + w - 4, y + h - 4],
    ]) {
      this.rect(sx, sy, 2, 2, BOLT);
      this.rect(sx + 1, sy + 1, 1, 1, PANEL_LO);
    }
    this.text(name, x + Math.floor((w - this.textWidth(name, true)) / 2), y + 2, INK, true);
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
  private lamp(x: number, y: number, w: number, name: string, on: boolean, colour = LAMP_ON): void {
    this.rect(x, y, w, 9, BEZEL);
    this.rect(x + 1, y + 1, w - 2, 7, on ? colour : LAMP_OFF);
    if (on) this.rect(x + 1, y + 1, w - 2, 1, '#ffffff55');
    this.text(name, x + Math.ceil((w - this.textWidth(name, true)) / 2), y + 2, on ? '#1a1608' : INK_DIM, true);
  }
  /** A push button with its name; `on` lights it. */
  private button(id: CockpitButton, x: number, y: number, w: number, h: number, name: string, on: boolean, colour = AMBER): void {
    this.buttons.push({ id, x, y, w, h });
    this.rect(x, y, w, h, BEZEL);
    this.rect(x + 1, y + 1, w - 2, h - 2, on ? colour : '#3d3f36');
    this.rect(x + 1, y + 1, w - 2, 1, on ? '#ffffff66' : '#56594c');
    this.rect(x + 1, y + h - 2, w - 2, 1, on ? '#00000033' : '#2c2e27');
    this.text(name, x + Math.ceil((w - this.textWidth(name, true)) / 2), y + Math.floor((h - 5) / 2), on ? '#1a1608' : INK, true);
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
    this.rect(0, 0, w, bottom, FRAME);
    this.dither(0, 0, w, bottom, FRAME_LO);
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
      this.rect(l - 1, y, 1, 1, BEZEL);
      this.rect(r, y, 1, 1, BEZEL);
      this.rect(l - 2, y, 1, 1, FRAME_LO);
      this.rect(r + 1, y, 1, 1, FRAME_HI);
    }
    const [tl, tr] = span(top);
    this.rect(tl - 1, top - 1, tr - tl + 2, 1, BEZEL);
    this.rect(tl - 1, top - 2, tr - tl + 2, 1, FRAME_LO);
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
      this.rect(x, y, 2, 2, BOLT);
      this.rect(x + 1, y + 1, 1, 1, FRAME_LO);
    };
    for (let x = cut + 24; x < w - cut - 24; x += 40) if (Math.abs(x - w / 2) > 60) bolt(x, edge + 4);
    for (let y = top + cut + 10; y < bottom - 14; y += 36) {
      bolt(3, y);
      bolt(w - 5, y);
    }
    // the sight in the middle of the window
    const cx = Math.floor(w / 2),
      cy = Math.floor((top + bottom) / 2);
    g.globalAlpha = 0.45;
    this.circle(cx, cy, 12, GREEN);
    this.rect(cx - 26, cy, 10, 1, GREEN);
    this.rect(cx + 17, cy, 10, 1, GREEN);
    this.rect(cx, cy - 22, 1, 6, GREEN);
    this.rect(cx, cy + 17, 1, 6, GREEN);
    this.rect(cx, cy, 1, 1, GREEN);
    for (const k of [-6, 6]) {
      this.rect(cx + k, cy - 1, 1, 3, GREEN);
      this.rect(cx - 1, cy + k, 3, 1, GREEN);
    }
    g.globalAlpha = 1;
    // where it looks, small under the sight (nothing once dragged off it)
    if (d.look) {
      const look = lookName(d.look);
      g.globalAlpha = 0.6;
      this.text(look, cx - Math.floor(this.textWidth(look, true) / 2), cy + 26, GREEN, true);
      g.globalAlpha = 1;
    }
    // the mission's name on label tape along the top
    const name = d.title;
    const tw = this.textWidth(name);
    const tx = Math.floor((w - tw) / 2);
    this.rect(tx - 6, edge + 2, tw + 12, 10, TAPE);
    this.rect(tx - 6, edge + 2, tw + 12, 1, '#2a2a2a');
    this.rect(tx - 6, edge + 11, tw + 12, 1, '#000000');
    this.text(name, tx, edge + 3, '#f2f2ea');
  }

  /** A sparse ordered dither of a darker colour over a surface: worn metal. */
  private dither(x: number, y: number, w: number, h: number, c: string): void {
    this.g.fillStyle = c;
    for (let j = y; j < y + h; j += 2) for (let i = x + ((j >> 1) % 2) * 2; i < x + w; i += 4) if ((i * 7 + j * 13) % 5 === 0) this.g.fillRect(i, j, 1, 1);
  }

  private drawPanel(): void {
    const { w, h } = this,
      y = this.panelTop;
    this.rect(0, y, w, h - y, PANEL_LO);
    this.dither(0, y, w, h - y, '#3a3d34');
    // the lip where the panel meets the window
    this.rect(0, y, w, 1, BEZEL);
    this.rect(0, y + 1, w, 1, PANEL_HI);
    this.rect(0, y + 2, w, 1, PANEL);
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
    this.digits(big, x + 5 + Math.floor((94 - bw) / 2), y + 11, 8, 13, 2, RED, RED_OFF);
    // the next event: its name in amber, the time to it in small LEDs
    this.inset(x + 5, y + 30, 94, 11);
    if (d.hold) {
      const blink = Math.floor(t / 600) % 2 === 0;
      this.text(copy.cockpit.drawClock.hold, x + 8, y + 32, blink ? AMBER : AMBER_OFF);
      this.text(d.hold, x + 36, y + 33, INK_DIM, true);
    } else if (d.next) {
      this.text(copy.cockpit.drawClock.next, x + 8, y + 33, INK_DIM, true);
      this.text(d.next.name, x + 26, y + 32, AMBER);
      this.digits(hms(d.next.ms), x + 98 - (6 * 6 + 2 * 2), y + 31, 5, 9, 1, RED, '#2a0e09');
    }
  }

  /** A dial: the speed, 0 to 12 km/s. */
  private drawSpeed(x: number, y: number, d: CockpitData): void {
    this.plate(x, y, 52, MODULE_H, copy.cockpit.drawSpeed.velocity);
    const cx = x + 26,
      cy = y + 21,
      r = 12;
    this.circle(cx, cy, r + 2, PANEL_LO, true);
    this.circle(cx, cy, r + 1, BEZEL, true);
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
        v >= 11 ? RED : INK,
      );
    }
    const a = ang(d.kmS);
    this.line(cx, cy, Math.round(cx + Math.cos(a) * (r - 3)), Math.round(cy + Math.sin(a) * (r - 3)), AMBER);
    this.rect(cx - 1, cy - 1, 2, 2, BOLT);
    const v = d.kmS.toFixed(2),
      vw = this.textWidth(v, true) + 4 + this.textWidth('KM/S', true);
    this.text(v, cx - Math.floor(vw / 2), y + 38, GREEN, true);
    this.text('KM/S', cx - Math.floor(vw / 2) + this.textWidth(v, true) + 4, y + 38, INK_DIM, true);
  }

  /** Amber digits: how far above the worlds that matter (a row each, two at most). */
  private drawRange(x: number, y: number, d: CockpitData): void {
    this.plate(x, y, 76, MODULE_H, copy.cockpit.drawRange.rangeKm);
    const row = (yy: number, name: string, km: number | null): void => {
      this.text(name.slice(0, 6), x + 4, yy + 3, INK, true);
      this.inset(x + 28, yy, 43, 12);
      // no leading zeros: those digits stay dark (and all of them with nothing to show)
      const s = km === null ? '      ' : String(Math.min(999999, Math.max(0, Math.round(km)))).padStart(6, ' ');
      this.digits(s, x + 32, yy + 2, 5, 8, 1, AMBER, AMBER_OFF);
    };
    for (let i = 0; i < 2; i++) {
      const r = d.ranges[i];
      row(y + 11 + i * 17, r?.name ?? '', r?.km ?? null);
    }
  }

  /** The green screen: the picture the mission gives (worlds, orbits, the path), the craft blinking on it. */
  private drawScope(x: number, y: number, d: CockpitData, t: number): void {
    const p = d.scope;
    this.plate(x, y, 92, MODULE_H, p.title);
    const sx = x + 5,
      sy = y + 9,
      sw = 82,
      sh = 33;
    this.inset(sx, sy, sw, sh, CRT);
    const g = this.g;
    // a faint grid
    g.fillStyle = '#0d2614';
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
        dotAt(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr), r.on ? GREEN_DIM : '#0f4a1e');
      }
    }
    for (let i = 0; i < p.path.length; i += 2) {
      const [px, py] = at(p.path[i]);
      dotAt(px, py, GREEN_DIM);
    }
    for (const b of p.bodies) {
      const [cx, cy] = at(b);
      const rr = Math.max(b.px ?? 1, Math.round(b.r * k));
      if (rr >= 4) {
        this.circle(cx, cy, rr, GREEN_DIM, true);
        this.circle(cx, cy, rr, GREEN);
      } else this.circle(cx, cy, rr, GREEN, true);
    }
    // the craft: a cross, blinking bright and dim
    const [lx, ly] = at(p.craft);
    const bright = Math.floor(t / 400) % 2 === 0 || d.burning;
    dotAt(lx, ly, bright ? '#d8ffe0' : GREEN);
    for (const [ddx, ddy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ])
      dotAt(lx + ddx, ly + ddy, bright ? GREEN : GREEN_DIM);
    // scan lines, and the corners rounded
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (let j = sy + 1; j < sy + sh; j += 2) g.fillRect(sx, j, sw, 1);
    this.rect(sx, sy, 1, 1, PANEL_LO);
    this.rect(sx + sw - 1, sy, 1, 1, PANEL_LO);
    this.rect(sx, sy + sh - 1, 1, 1, PANEL_HI);
    this.rect(sx + sw - 1, sy + sh - 1, 1, 1, PANEL_HI);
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
        this.rect(lx, ly, 41, 9, BEZEL);
        this.rect(lx + 1, ly + 1, 39, 7, LAMP_DONE);
        this.text(name, lx + Math.ceil((41 - this.textWidth(name, true)) / 2), ly + 2, '#9fc48f', true);
      } else this.lamp(lx, ly, 41, name, n === d.stage);
    }
  }

  /** Where to look, the engine and hold lamps, and the way out. */
  private drawLook(x: number, y: number, d: CockpitData, t: number): void {
    const w = this.lookWidth(d.looks);
    this.plate(x, y, w, MODULE_H, copy.cockpit.drawLook.view);
    // a button per look, across the plate
    const names = d.looks.map(lookName),
      room = w - 8 - (names.length - 1),
      text = names.reduce((a, n) => a + this.textWidth(n, true), 0);
    let bx0 = x + 4;
    d.looks.forEach((l, i) => {
      const bw = i === names.length - 1 ? x + w - 4 - bx0 : this.textWidth(names[i], true) + Math.floor((room - text) / names.length);
      this.button({ look: l }, bx0, y + 9, bw, 10, names[i], d.look === l);
      bx0 += bw + 1;
    });
    const half = Math.floor((w - 10) / 2);
    this.lamp(x + 4, y + 21, half, copy.cockpit.drawLook.engine, d.burning && Math.floor(t / 90) % 9 !== 0, AMBER);
    this.lamp(x + w - 4 - half, y + 21, half, copy.cockpit.drawLook.hold, !!d.hold && Math.floor(t / 600) % 2 === 0, RED);
    // the way out: a red button behind black-and-yellow stripes
    const bx = x + 4,
      by = y + 32,
      bw = w - 8,
      bh = 10;
    for (let i = 0; i < bw + bh; i++) {
      const c = Math.floor(i / 3) % 2 ? '#e8b923' : '#151510';
      for (let j = 0; j < bh; j++) {
        const xx = i - j;
        if (xx >= 0 && xx < bw && (j === 0 || j === bh - 1 || xx < 2 || xx >= bw - 2)) this.rect(bx + xx, by + j, 1, 1, c);
      }
    }
    this.button('exit', bx + 2, by + 1, bw - 4, bh - 2, copy.cockpit.drawLook.leaveCockpit, false);
    this.rect(bx + 3, by + 2, bw - 6, bh - 4, '#a8231a');
    this.text(copy.cockpit.drawLook.leaveCockpit, bx + Math.ceil((bw - this.textWidth(copy.cockpit.drawLook.leaveCockpit, true)) / 2), by + 3, INK, true);
  }
}
