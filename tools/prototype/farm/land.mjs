// Cuts the farms' land out of the real map, a tile of margin all round: node tools/prototype/farm/land.mjs
import { openSync, readSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORLD = resolve(HERE, '../../../../main/data/world-16384x8192/base.bin');
const W = 16384,
  COLS = 46,
  ROWS = 30;
// the map tile at the top left, margin included
const AT = { norfolk: [4509, 2134], flevoland: [8447, 1711], saskatoon: [3324, 1706] };
const f = openSync(WORLD);
const out = {};
for (const [id, [x, y]] of Object.entries(AT)) {
  const all = Buffer.alloc(COLS * ROWS);
  for (let r = 0; r < ROWS; r++) readSync(f, all, r * COLS, COLS, (y + r) * W + x);
  out[id] = all.toString('base64');
}
writeFileSync(resolve(HERE, 'land.json'), JSON.stringify(out, null, 2) + '\n');
