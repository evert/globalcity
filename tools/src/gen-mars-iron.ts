// Generates the iron of Mars' ground (shared/src/marsironmap.ts): the 5 degree grid of the Gamma Ray Spectrometer on
// NASA's 2001 Mars Odyssey (iron, weight percent, smoothed over 10 degrees; June 2002 to April 2005), public domain:
// PDS Geosciences Node, ODY-M-GRS-5-ELEMENTS-V1.0, W. Boynton et al. 2007, JGR Planets 112, E12S99. It has nothing
// nearer the poles than about 50 to 57 degrees, where the ice in the ground hides the iron: there each column goes on
// from its last reading towards the mean of the rows round the data's edge, halfway to it each step.
// Run: npx tsx tools/src/gen-mars-iron.ts <fe_sr_5x5.tab> (from .../ody-m-grs-5-elements-v1/odgm_xxxx/data/smoothed/)
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const COLS = 72,
  ROWS = 36,
  NONE = 9999;
const grid = new Float64Array(COLS * ROWS).fill(NaN);
for (const line of readFileSync(process.argv[2], 'latin1').split('\n')) {
  const [lat, lon, fe] = line.trim().split(/\s+/).map(Number);
  if (!(fe < NONE)) continue;
  // (rows from the north; the game's map starts at 180 degrees west, the grid's longitudes go east from 0)
  const y = Math.floor((90 - lat) / 5),
    x = (Math.floor(lon / 5) + COLS / 2) % COLS;
  grid[y * COLS + x] = fe;
}
for (const [from, to, d] of [
  [ROWS / 2 - 1, -1, -1],
  [ROWS / 2, ROWS, 1],
]) {
  // (the mean of the last row with most of its readings)
  let edge = from;
  const read = (y: number): number[] => [...grid.subarray(y * COLS, (y + 1) * COLS)].filter((v) => !Number.isNaN(v));
  while (read(edge + d).length > COLS / 2) edge += d;
  const mean = read(edge).reduce((a, v) => a + v, 0) / read(edge).length;
  for (let y = from; y !== to; y += d)
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x;
      if (Number.isNaN(grid[i])) grid[i] = (grid[i - d * COLS] + mean) / 2;
    }
}
// (a letter for each ninth of a percent from 10)
const rows = Array.from({ length: ROWS }, (_, y) =>
  [...grid.subarray(y * COLS, (y + 1) * COLS)].map((v) => String.fromCharCode(33 + Math.max(0, Math.min(93, Math.round((v - 10) * 9))))).join(''),
);
const out = resolve(import.meta.dirname, '../../shared/src/marsironmap.ts');
writeFileSync(
  out,
  `// Made by tools/src/gen-mars-iron.ts: iron in Mars' ground (2001 Mars Odyssey's Gamma Ray Spectrometer, NASA/PDS), 5\n// degrees a letter, from 90 north and 180 west: ninths of a percent over 10, from '!'.\nexport const IRON_ROWS: readonly string[] = [\n${rows.map((r) => `  '${r.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}',`).join('\n')}\n];\n`,
);
