// What farms cost the server: npx tsx tools/prototype/farm/load.ts [farms] [years]. Big ones (9 lots, 4 tractors, eight
// fields and tracks between them; with `cows` two pastures, two barns and 200 cows in place of two of the fields), a day at a time, with their tiles put on the map, their messages made and their save.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, CROPS, LOT_H, LOT_W, type FarmStep } from '@globalcity/shared';
import { Farms } from '../../../server/src/farms.ts';
import { Places } from '../../../server/src/places.ts';
import { Players } from '../../../server/src/players.ts';
import { World } from '../../../server/src/world.ts';

const N = Number(process.argv[2] ?? 50),
  YEARS = Number(process.argv[3] ?? 3),
  cows = process.argv.includes('cows');
const world = new World(256 * CHUNK, 128 * CHUNK),
  players = new Players(world, new Places()),
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farmload-')),
  file = path.join(dir, 'farms.json');
players.time = { year: 2000, month: 2, step: 15 };
let seed = 1;
const farms = new Farms(file, world, players, () => (seed = (seed * 48271) % 2147483647) / 2147483647);
let sent = 0,
  tiles = 0;
farms.hooks.show = (l) => (sent += JSON.stringify(l).length);
farms.hooks.day = (id) => (sent += JSON.stringify(farms.day(id)).length);
for (let k = 0; k < N; k++) {
  const p = players.create(),
    { cx, cy } = farms.findRandom()!;
  const a = farms.act(p, { op: 'found', x: cx * CHUNK + 20, y: cy * CHUNK + 12 });
  if (!a.ok) throw new Error(a.msg);
  const r = farms.farms.get(p.id)!,
    f = r.farm;
  f.s.level = 4;
  f.s.money = 1e7;
  for (const lot of [4, 5, 6, 7, 8, 9, 10, 11]) farms.act(p, { op: 'lot', lot });
  for (let t = 0; t < 3; t++) farms.act(p, { op: 'tractor' });
  // eight fields, 2 across and 4 down, a track round each
  const plans = CROPS.map((c): FarmStep => c.id);
  for (let j = 0; j < 8; j++) {
    const x0 = cx * CHUNK + (j % 2) * 2 * LOT_W,
      y0 = cy * CHUNK + LOT_H + Math.floor(j / 2) * 4;
    const pasture = cows && j > 5;
    farms.act(p, { op: 'field', x0: x0 + 1, y0: y0 + 1, x1: x0 + 2 * LOT_W - 1, y1: y0 + 3, ...(pasture ? { pasture } : {}) });
    if (pasture) farms.act(p, { op: 'place', kind: 'cowbarn', x: x0 + 1, y: y0 + 1 });
    else farms.act(p, { op: 'plan', id: j + 1, plan: [plans[j % 6], plans[(j + 1) % 6], plans[(j + 3) % 6]], at: 0 });
    for (let x = x0; x < x0 + 2 * LOT_W; x++) farms.build(p, 'track', x, y0);
    for (let y = y0; y < y0 + 4; y++) farms.build(p, 'track', x0, y);
  }
  if (cows) farms.act(p, { op: 'herd', animal: 'cow', n: 200 });
}
sent = 0;
world.pending.clear();
const ms: number[] = [];
let searches = 0;
for (const r of farms.farms.values()) searches -= r.farm.searches;
for (let d = 0; d < YEARS * 360; d++) {
  const t = players.time;
  t.step = (t.step ?? 0) + 1;
  if (t.step === 30) {
    t.step = 0;
    if (++t.month === 12) {
      t.month = 0;
      t.year++;
    }
  }
  const t0 = performance.now();
  farms.tick();
  ms.push(performance.now() - t0);
  for (const u of world.pending.values()) tiles += u.length / 3;
  world.pending.clear();
  for (const r of farms.farms.values()) r.farm.s.money = 1e7;
}
for (const r of farms.farms.values()) searches += r.farm.searches;
const t0 = performance.now();
farms.flush();
const saved = performance.now() - t0;
ms.sort((a, b) => a - b);
const mean = ms.reduce((a, b) => a + b, 0) / ms.length;
console.log(
  `${N} farms${cows ? ` (${[...farms.farms.values()].reduce((n, r) => n + r.farm.s.herds[0].n, 0)} cows)` : ''}, ${YEARS} years: ${mean.toFixed(2)} ms a step (median ${ms[ms.length >> 1].toFixed(2)}, 99% ${ms[Math.floor(ms.length * 0.99)].toFixed(2)}, most ${ms.at(-1)!.toFixed(1)}), ${(searches / ms.length).toFixed(1)} ways looked for`,
  `\nsave: ${saved.toFixed(0)} ms, ${(fs.statSync(file).size / 1024).toFixed(0)} KB; a farm and step: ${(tiles / N / ms.length).toFixed(1)} tiles changed, ${Math.round(sent / N / ms.length)} bytes of messages`,
);
fs.unlinkSync(file);
fs.rmdirSync(dir);
