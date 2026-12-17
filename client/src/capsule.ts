// Small pixel art for the space view, drawn in whole pixels at any angle (as the rocket's sprite sheet is turned): the
// payloads in orbit, the capsule coming home with the fire of re-entry and its parachutes, and the capsule floating
// at sea. In the Micropolis colours, with a dark outline, as the game's sprites.

/** A picture: rows of letters, each a colour of the palette ('.' clear). */
export interface Pixels {
  rows: readonly string[];
  palette: Readonly<Record<string, string>>;
}

const OUT = '#1f1f1f',
  WHITE = '#ececec',
  GREY = '#a8a8a8',
  DARK = '#6b6b6b',
  SHIELD = '#7b4b23',
  WINDOW = '#4f8bd6',
  PANEL = '#2f4fa8',
  PANEL_LIT = '#5a7fdc',
  GOLD = '#d8a838',
  ORANGE = '#ff7f00',
  RED = '#d83c00';

/** The capsule, its heat shield (the blunt end) to the right: the way it flies coming home. */
export const CAPSULE: Pixels = {
  rows: ['.....kk..', '...kkwhk.', '..kwwwhhk', 'kkbwwwghk', '..kggggk.', '...kkgk..', '.....k...'].map((r) => r),
  palette: { k: OUT, w: WHITE, g: GREY, h: SHIELD, b: WINDOW },
};

/** The capsule hanging from its three parachutes (orange and white, as Apollo's), upright: the sky up. */
export const CHUTES: Pixels = {
  rows: [
    '..kkkk...kkkk..',
    '.kowwok.kowwok.',
    'kowwwwokowwwwok',
    'k.k..k.kk.k..k.',
    '.k.k..k..k..k..',
    '..k.k.k.k.k.k..',
    '...k.kk.kk.k...',
    '.....k.k.k.....',
    '......kkk......',
    '.....kwwwk.....',
    '....kbwwggk....',
    '....khhhhhk....',
    '.....kkkkk.....',
  ],
  palette: { k: OUT, w: WHITE, o: ORANGE, g: GREY, h: SHIELD, b: WINDOW },
};

/** The capsule at sea: upright in the water as it floats (its heat shield down, hidden, its cone up), in the greys
 *  of the Micropolis ship, lit from the left, the water lapping white round its base and its shade on the water. */
export const AT_SEA: Pixels = {
  rows: ['...kkk...', '..khhgk..', '..kdddk..', '.khwwggk.', '.khwwgdk.', 'khwwwwgdk', '.fffffffs', '..llllss.'],
  palette: { k: '#000000', h: '#ffffff', w: '#bfbfbf', g: '#7f7f7f', d: '#3f3f3f', f: '#ffffff', l: '#9999ff', s: '#4c4cc0' },
};

/** AT_SEA's capsule on its way down to the sea, under CHUTES' parachutes (the flat map zoomed out). */
export const TO_SEA: Pixels = {
  rows: [
    ...CHUTES.rows.slice(0, 8).map((r) => r.replaceAll('w', 'W').replaceAll('k', 'K')),
    ...AT_SEA.rows.slice(0, 6).map((r) => `...${r}...`),
    '....kkkkkkk....',
  ],
  palette: { ...AT_SEA.palette, K: OUT, W: WHITE, o: ORANGE },
};
/** TO_SEA drawn with its middle at (x, y), `up` px over AT_SEA drawn there: its capsule just where AT_SEA's is. */
export const drawToSea = (g: CanvasRenderingContext2D, x: number, y: number, px: number, up: number): void =>
  drawPixels(g, TO_SEA, x - px / 2, y - 4.5 * px - up, px);

/** The probe: a ball with four aerials, as Sputnik. */
export const PROBE: Pixels = {
  rows: ['k......k', '.k....k.', '..kkkk..', '..kwgk..', '..kggk..', '..kkkk..', '.k....k.', 'k......k'],
  palette: { k: OUT, w: WHITE, g: GREY },
};

/** The round capsule a Venus lander goes in with, its heat shield (brown) down; and as small as it is on its ship
 *  (venuscraft.ts). */
export const VENUS_CAPSULE: Pixels = {
  rows: ['..kkk..', '.kwwgk.', 'kwwwggk', 'kwwgggk', 'ksssshk', '.kshhk.', '..kkk..'],
  palette: { k: OUT, w: WHITE, g: GREY, s: '#a8693a', h: SHIELD },
};
export const VENUS_POD: Pixels = { rows: ['.kkk.', 'kwwgk', 'kwggk', 'kshhk', '.kkk.'], palette: VENUS_CAPSULE.palette };
/** The lander under its three parachutes, and the cloud that closes over it (from far off). */
export const VENUS_CHUTES: Pixels = {
  rows: [
    '.....kkk.....',
    '.kkkkowokkkk.',
    'kowkowwwokwok',
    'kowkowwwokwok',
    '.k.kkkkkkk.k.',
    '..k..k.k..k..',
    '...k.k.k.k...',
    '....kkkkk....',
    '.....k.k.....',
    '...kkwwkk....',
    '..kwwwgggk...',
    '...kkyokk....',
    '...kyyook....',
    '..kwwwgggk...',
    '...kkkkkk....',
  ],
  palette: { k: OUT, w: WHITE, o: ORANGE, g: GREY, y: '#ffff00' },
};
export const VENUS_CLOUD: Pixels = {
  rows: ['......ww.......', '...wwwyyww.....', '..wyyyyyyywww..', '.wyyyyyyyyyyyw.', 'wyyyssyyyyssyyw', '.ssssssssssss..'],
  palette: { w: '#fff8e0', y: '#f7e4b0', s: '#e9ca86' },
};
/** A Venus lander, small (venuslanders.ts draws it on the map): its aerial, brake disc, gold sphere and broad landing
 *  ring; and its wreck. */
export const VENUS_LANDER: Pixels = {
  rows: [
    '.....k.....',
    '....kwk....',
    '..kkkwkkk..',
    '.kwwwwgggk.',
    '..kkkkkkk..',
    '...kyyok...',
    '..kyyyook..',
    '.kwkyookgk.',
    'kw..kkk..gk',
    'kww.....ggk',
    '.kwwwwwggk.',
    '..kkkkkkk..',
  ],
  palette: { k: OUT, w: WHITE, g: GREY, y: '#ffff00', o: ORANGE },
};
export const VENUS_WRECK: Pixels = {
  rows: ['...kk......', '..kggkk.k..', '.kgggddkgk.', '..kkkookkk.', '.kdkoookdk.', 'kd..kkk..dk', 'kdd....kk..', '.kddddk..k.'],
  palette: { k: OUT, g: GREY, d: DARK, o: ORANGE },
};

/** A satellite: its body between two solar panels on grey struts, its dish on top, all in one outline (so it reads
 *  as one craft, not three pieces). The globe draws it from satellite.png, turned and seen from every side: that sheet
 *  is made from these rows by art/prototype/space/satellite_sheet.py, so run it again after changing them. */
export const SATELLITE: Pixels = {
  rows: ['......kkk......', '.....kwwwk.....', 'kkkkkkkykkkkkkk', 'kpqpqgyyygpqpqk', 'kqpqpgyyygqpqpk', 'kkkkkkyyykkkkkk', '.....kkkkk.....'],
  palette: { k: OUT, p: PANEL, q: PANEL_LIT, y: GOLD, w: WHITE, g: GREY },
};

/** The crew in orbit: the capsule and its service module, nose ahead (to the right). */
export const SPACECRAFT: Pixels = {
  rows: ['.kkkkk.kk..', 'kddddddkwk.', 'kgggggggwwk', 'kddddddkwk.', '.kkkkk.kk..'],
  palette: { k: OUT, d: DARK, g: GREY, w: WHITE },
};

/** The crew coming home from the Moon: what is left of the stack, the command and service module (as Apollo's), nose
 *  ahead (to the right): its engine bell, the service module's cylinder, the bright cone of the capsule. Lit from above.
 *  The globe draws it from homeward.png, turned to every heading: that sheet is made from these rows (and
 *  HOMEWARD_FLAME's) by art/prototype/space/homeward_sheet.py, so run it again after changing them. */
export const HOMEWARD: Pixels = {
  rows: [
    '.....kkkkkkkkk.....',
    '.....kwwwwwwdwkk...',
    'kkkkkkwwwwwwdwwwk..',
    'kggggdggggggdwwwwk.',
    'kdddddggggggdwwwwwk',
    'kdddddggggggdggggk.',
    'kkkkkkggggggdgggk..',
    '.....kddddddddkk...',
    '.....kkkkkkkkk.....',
  ],
  palette: { k: OUT, w: WHITE, g: GREY, d: DARK },
};

/** HOMEWARD's engine firing (the burn out of the Moon's orbit, home): the flame behind its bell, rows as HOMEWARD's. */
export const HOMEWARD_FLAME: Pixels = {
  rows: ['.......', '.......', '.......', '..rooyy', 'rrooyyf', '..rooyy', '.......', '.......', '.......'],
  palette: { f: '#fff5b0', y: '#ffd84a', o: ORANGE, r: RED },
};

/**
 * `pic` drawn with its middle at (x, y) (device px), each of its pixels `px` device px square, turned by `angle`
 * (radians, anticlockwise on the screen) in whole pixels: each screen pixel takes the picture's pixel under it.
 */
export function drawPixels(g: CanvasRenderingContext2D, pic: Pixels, x: number, y: number, px: number, angle = 0): void {
  const h = pic.rows.length,
    w = Math.max(...pic.rows.map((r) => r.length));
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const n = Math.ceil(Math.hypot(w, h)) + 1;
  const x0 = Math.round(x - (n * px) / 2),
    y0 = Math.round(y - (n * px) / 2);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      // the screen pixel's middle, from the picture's middle, turned back into the picture (screen y down)
      const dx = i + 0.5 - n / 2,
        dy = j + 0.5 - n / 2;
      const u = c * dx - s * dy + w / 2,
        v = s * dx + c * dy + h / 2;
      const ch = pic.rows[Math.floor(v)]?.[Math.floor(u)];
      const col = ch && ch !== '.' ? pic.palette[ch] : undefined;
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x0 + i * px, y0 + j * px, px, px);
    }
}

/** The fire of re-entry: a plume of hot gas streaming back from the heat shield at (x, y) (device px) as it flies
 *  along `angle` (screen radians, anticlockwise), `heat` 0..1, in whole pixels of `px`; flickering with `t` (ms). */
export function drawPlasma(g: CanvasRenderingContext2D, x: number, y: number, px: number, angle: number, heat: number, t: number): void {
  if (heat <= 0.02) return;
  const fx = Math.cos(angle),
    fy = -Math.sin(angle);
  const len = Math.round(8 + 22 * heat);
  // a cheap shuffle per frame (every 80 ms), so the plume flickers
  let seed = Math.floor(t / 80) * 2654435761;
  const rnd = (): number => {
    seed = (seed ^ (seed >>> 13)) * 1274126177;
    return ((seed >>> 0) % 1000) / 1000;
  };
  const cols = ['#ffffff', '#fff5b0', '#ffd84a', '#ffa21f', ORANGE, RED, '#8a2a00'];
  const cells = new Map<string, string>();
  for (let i = 0; i < len; i++) {
    const f = i / len;
    const half = Math.min(3, 1 + Math.floor(i * 0.14 * heat + rnd() * 1.1));
    for (let k = -half; k <= half; k++) {
      if (rnd() < f * f * 0.9) continue; // (ragged, thinning out at its end)
      const bx = Math.round((-fx * (i + 3) - fy * k) * 1),
        by = Math.round((-fy * (i + 3) + fx * k) * 1);
      const ci = Math.min(cols.length - 1, Math.floor((f + Math.abs(k) / (half + 2)) * cols.length * 0.9 + rnd() * 0.8));
      const key = `${bx},${by}`;
      if (!cells.has(key)) cells.set(key, cols[ci]);
    }
  }
  // the glow on the shield's face
  for (let k = -3; k <= 3; k++) {
    const bx = Math.round(fx * 2 - fy * k),
      by = Math.round(fy * 2 + fx * k);
    cells.set(`${bx},${by}`, Math.abs(k) > 2 ? '#ffd84a' : '#ffffff');
  }
  g.globalAlpha = Math.min(1, 0.35 + heat);
  for (const [key, col] of cells) {
    const [bx, by] = key.split(',').map(Number);
    g.fillStyle = col;
    g.fillRect(Math.round(x + bx * px - px / 2), Math.round(y + by * px - px / 2), px, px);
  }
  g.globalAlpha = 1;
}
