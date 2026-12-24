// The Launch panel's planets (client/public/assets/ui/planets.png, client/src/launchart.ts): node strip.mjs out.png
// The rows of SPIN, a turn each from left to right, then one of STILL. Needs playwright-core (PW: its folder), a
// Chromium (CHROME: its path) and the prototype's maps (MAPS: tools/prototype/planets/maps on branch planet-dither,
// whose bodies.ts, render.ts and noise.ts these are, with the icy moons added).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const HERE = dirname(fileURLToPath(import.meta.url)),
  SPACE = resolve(HERE, '../../../client/public/assets/space');
const out = process.argv[2],
  MAPS = resolve(process.env.MAPS ?? resolve(HERE, 'maps')),
  CELL = 60,
  TURN = 64;
// body: its radius (px), and the turn it starts at (0..1)
const SPIN = { earth: [21, 0.75], moon: [21, 0.75], mars: [21, 0.25], venus: [21, 0], saturn: [12, 0] };
const STILL = {
  sun: [21, 0.5], mercury: [19, 0.6], phobos: [15, 0.1], deimos: [13, 0.1], jupiter: [21, 0], io: [17, 0], europa: [16, 0],
  ganymede: [19, 0], callisto: [18, 0], enceladus: [15, 0], tethys: [15, 0.2], dione: [15, 0.75], rhea: [16, 0], titan: [19, 0],
  iapetus: [16, 0], uranus: [13, 0], titania: [16, 0], oberon: [16, 0], neptune: [21, 0.8], triton: [17, 0],
};
const { chromium } = await import(process.env.PW ? pathToFileURL(resolve(process.env.PW, 'index.mjs')).href : 'playwright-core');
const urls = {};
for (const f of readdirSync(MAPS))
  if (f.endsWith('.png')) urls[f.slice(0, -4)] = `data:image/png;base64,${readFileSync(resolve(MAPS, f), 'base64')}`;
for (const f of readdirSync(SPACE)) if (f.endsWith('-512.jpg')) urls[f.slice(0, -8)] ??= `data:image/jpeg;base64,${readFileSync(resolve(SPACE, f), 'base64')}`;
const { outputFiles } = await build({ entryPoints: [resolve(HERE, 'strip.ts')], bundle: true, write: false, format: 'iife', target: 'es2022' });
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await b.newPage();
await p.addScriptTag({ content: outputFiles[0].text });
const url = await p.evaluate(([rows, cell, urls]) => window.strip(rows, cell, urls), [
  [...Object.entries(SPIN).map(([id, [r, from]]) => [[id, TURN, r, from]]), Object.entries(STILL).map(([id, [r, from]]) => [id, 1, r, from])],
  CELL,
  urls,
]);
writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
await b.close();
