// The number on a rover test yard's roof: the highest level its mayor has solved (ClaimInfo yardLevel), painted in
// the art's own pixels so everyone looking at the city sees it. The font and the spot are the art's
// (art/prototype/mars/roveryard.py NUMBER, FONT): 3x5 digits in the palette's dark grey, centred on column 63, from
// row 5 of the 80x48 px picture. One small canvas a number, made once (there are a dozen levels).

const ART_W = 80,
  ART_H = 48;
const CENTRE_X = 63,
  TOP = 5;
const FONT: Record<string, string> = {
  '0': '111101101101111',
  '1': '010110010010111',
  '2': '111001111100111',
  '3': '111001111001111',
  '4': '101101111001001',
  '5': '111100111001111',
  '6': '111100111101111',
  '7': '111001001001001',
  '8': '111101111101111',
  '9': '111101111001111',
};
const INK = '#3f3f3f';

const made = new Map<number, HTMLCanvasElement>();

/** The number `n` painted, its left column in the art's pixels. */
function numberArt(n: number): { c: HTMLCanvasElement; x: number } {
  const s = String(n);
  const w = s.length * 4 - 1;
  let c = made.get(n);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = 5;
    const g = c.getContext('2d')!;
    g.fillStyle = INK;
    for (let i = 0; i < s.length; i++) {
      const f = FONT[s[i]];
      for (let k = 0; k < 15; k++) if (f[k] === '1') g.fillRect(i * 4 + (k % 3), Math.floor(k / 3), 1, 1);
    }
    made.set(n, c);
  }
  return { c, x: CENTRE_X - Math.floor(w / 2) };
}

/** Paints `n` (> 0, at most 3 digits) on a yard drawn at (x0, y0)–(x1, y1) on `g`. */
export function drawYardNumber(g: CanvasRenderingContext2D, n: number, x0: number, y0: number, x1: number, y1: number): void {
  if (!(n > 0) || n > 999) return;
  const { c, x } = numberArt(n);
  const kx = (x1 - x0) / ART_W,
    ky = (y1 - y0) / ART_H;
  g.drawImage(c, x0 + x * kx, y0 + TOP * ky, c.width * kx, c.height * ky);
}
