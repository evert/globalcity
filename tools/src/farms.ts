// A farm in the middle of its years beside a city, on a test server (DEV_HOOKS=1): its fields on their plans, tracks, a
// silo, a pasture with cows, tractors, and money to go on (years `new`: only just begun, as a new farmer has it). Prints the links to play the farmer and the mayor next door. A pair for each place
// given; more can be added any time.
//
// Run: npx tsx tools/src/farms.ts [server, http://localhost:8900] [the page's address for the links] [years, 3, or new]
//      [lat,lon ...]
import { CHUNK, FARM_VIEWS, LOTS_X, LOT_H, LOT_W, chunkOf, configureWorld, type FarmOp, type FarmStep, type ServerMsg, type ToolId } from '@globalcity/shared';
import { Mayor, town } from './testcity.ts';

const [server = 'http://localhost:8900', page = server, years = '3', ...places] = process.argv.slice(2);
type Msg<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;
type Mine = NonNullable<Msg<'myFarm'>['farm']>;
const PLANS: FarmStep[][] = [
  ['potato', 'wheat', 'soy'],
  ['wheat', 'canola', 'clover'],
  ['corn', 'soy'],
  ['canola', 'wheat', 'soy'],
  ['soy', 'corn', 'clover'],
  ['clover', 'potato', 'wheat'],
];

/** Farmer m's order, and their farm after it (null: refused). */
async function order(m: Mayor, op: FarmOp): Promise<Mine | null> {
  const n = m.log.length;
  m.send({ t: 'farm', ...op });
  await new Promise((ok) => setTimeout(ok, 220)); // (net.ts FARM_RATE)
  const r = await m.heard<Msg<'myFarm'> | Msg<'toast'>>((x) => x.t === 'myFarm' || (x.t === 'toast' && x.kind === 'error'), n);
  if (r.t === 'myFarm') return r.farm;
  console.warn(`  ${op.op}: ${r.msg}`);
  return null;
}
const link = (m: Mayor): string => {
  const { player } = m.log.find((x): x is Msg<'welcome'> => x.t === 'welcome')!;
  return `${page}/#mayor=${player.id}.${player.token}`;
};

for (const [k, place] of (places.length ? places : ['52.62,1.3']).entries()) {
  const [lat, lon] = place.split(',').map(Number);
  const mayor = await Mayor.join(server, `Neighbour ${k + 1}`);
  const { world } = await mayor.heard<Msg<'welcome'>>((x) => x.t === 'welcome');
  configureWorld(world.w, world.h);
  await town(mayor, `Test Town ${k + 1}`, [lat, lon]);
  const { cx, cy } = (await mayor.heard<Msg<'claim'>>((x) => x.t === 'claim')).claim;
  const farmer = await Mayor.join(server, `Farmer ${k + 1}`);
  let mine: Mine | null = null;
  // (beside the city, on whichever side there's land)
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    mine = await order(farmer, { op: 'found', x: (cx + dx) * CHUNK + (dx < 0 ? 40 : 24), y: (cy + dy) * CHUNK + 30 });
    if (mine) break;
  }
  if (!mine) throw new Error('no land beside the city');
  if (years === 'new') {
    console.log(`${place}: new farm on plot ${mine.cx},${mine.cy}\n  farmer ${link(farmer)}\n  mayor  ${link(mayor)}`);
    farmer.ws.close();
    mayor.ws.close();
    continue;
  }
  const dev = async (money: number, days: number): Promise<void> => {
    const n = farmer.log.length;
    farmer.send({ t: 'devFarm', money, days, level: 9 });
    await farmer.heard((x) => x.t === 'myFarm', n);
  };
  await dev(3_000_000, 0);
  const x0 = mine.cx * CHUNK,
    y0 = mine.cy * CHUNK;
  // two by three lots round the first
  const l0 = mine.s.lots[0],
    lx = Math.min(LOTS_X - 2, l0 % LOTS_X),
    ly = Math.max(0, Math.min(5, Math.floor(l0 / LOTS_X) - 1));
  for (let again = 0; again < 2; again++)
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 2; x++) {
        const lot = (ly + y) * LOTS_X + lx + x;
        if (!mine.s.lots.includes(lot)) mine = (await order(farmer, { op: 'lot', lot })) ?? mine;
      }
  const left = x0 + lx * LOT_W,
    top = y0 + ly * LOT_H,
    home = mine.s.buildings[0],
    yard = { x: x0 + home.x + 1, y: y0 + home.y + 3 };
  const build = async (tool: ToolId, x: number, y: number): Promise<void> => {
    farmer.send({ t: 'build', tool, x, y, seq: 1 });
    await new Promise((ok) => setTimeout(ok, 40));
  };
  // a track down the middle, and one from the yard to it
  const mid = left + LOT_W;
  for (let y = top; y < top + 3 * LOT_H; y++) await build('track', mid, y);
  for (let x = Math.min(mid, yard.x); x <= Math.max(mid, yard.x); x++) await build('track', x, yard.y);
  await order(farmer, { op: 'place', kind: 'silo', x: yard.x + (yard.x < mid ? 1 : -3), y: yard.y + 1 });
  for (let y = 0; y < 3; y++)
    for (const [a, b] of [
      [left, mid - 1],
      [mid + 1, left + 2 * LOT_W - 1],
    ]) {
      const pasture = y === 2 && b < mid;
      const got = await order(farmer, { ...(pasture ? { pasture } : {}), op: 'field', x0: a, y0: top + y * LOT_H, x1: b, y1: top + y * LOT_H + LOT_H - 1 });
      const f = pasture ? undefined : got?.s.fields.at(-1);
      if (f) await order(farmer, { op: 'plan', id: f.id, plan: PLANS[(f.id - 1) % PLANS.length], at: 0 });
    }
  // (the barn's door gives on the pasture)
  await order(farmer, { op: 'unfield', x0: left, y0: top + 2 * LOT_H, x1: left + 3, y1: top + 2 * LOT_H + 1 });
  await order(farmer, { op: 'place', kind: 'cowbarn', x: left, y: top + 2 * LOT_H });
  await order(farmer, { op: 'herd', animal: 'cow', n: 80 });
  await order(farmer, { op: 'auto', crop: 'clover', on: false });
  for (let i = 0; i < 2; i++) await order(farmer, { op: 'tractor' });
  await dev(0, Number(years) * 360);
  await dev(400_000, 0);
  const c = chunkOf(left, top);
  console.log(`${place}: farm on plot ${c.cx},${c.cy} (views: ${FARM_VIEWS.join(', ')})\n  farmer ${link(farmer)}\n  mayor  ${link(mayor)}`);
  farmer.ws.close();
  mayor.ws.close();
}
