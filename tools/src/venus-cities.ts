// Three cities to play the Venus landers with, on a test server with an empty save (DEV_HOOKS=1): together they have
// all twelve requests, each has its probe at Venus and a ship there with five landers and a full hold, so Venus' map is
// open to it. Prints the link to play each as. Start the server with MISSION_SPEED=40000, and a next ship is there
// within half a minute of its launch.
//
// Run: npx tsx tools/src/venus-cities.ts [server, http://localhost:5280] [its DATA_DIR] [the page's address for the links]
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
import {
  CHUNK,
  TECHS,
  TOOLS,
  chunkKey,
  configureWorld,
  decodeChunk,
  isWater,
  type ClientMsg,
  type ServerMsg,
  type ToolId,
  type VenusAsk,
} from '@globalcity/shared';

const [server = 'http://localhost:5280', dataDir = 'data/save-venus', page = server] = process.argv.slice(2);
const CITIES: { name: string; mayor: string; asks: VenusAsk[] }[] = [
  { name: 'Frostford', mayor: 'Tester A', asks: ['frost', 'gas', 'floor', 'quakes'] },
  { name: 'Echo Falls', mayor: 'Tester B', asks: ['twice', 'smoke', 'channel', 'hour'] },
  { name: 'Longwatch', mayor: 'Tester C', asks: ['late', 'peak', 'rocks', 'airs'] },
];

class Mayor {
  readonly log: ServerMsg[] = [];
  readonly tiles = new Map<string, Uint32Array>();
  constructor(readonly ws: WebSocket) {
    ws.binaryType = 'arraybuffer';
    ws.on('message', (d, bin) => {
      if (!bin) return void this.log.push(JSON.parse(d.toString()) as ServerMsg);
      const c = decodeChunk(d as ArrayBuffer);
      if (c) this.tiles.set(chunkKey(c.cx, c.cy), c.tiles);
    });
  }
  static async join(name: string): Promise<Mayor> {
    const ws = new WebSocket(`${server.replace(/^http/, 'ws')}/ws`);
    await new Promise((ok, no) => ws.once('open', ok).once('error', no));
    const m = new Mayor(ws);
    m.send({ t: 'hello', name });
    await m.heard((x) => x.t === 'welcome');
    return m;
  }
  send(m: ClientMsg | Record<string, unknown>): void {
    this.ws.send(JSON.stringify(m));
  }
  /** The first message like that since number `from`. */
  async heard<T extends ServerMsg>(is: (m: ServerMsg) => boolean, from = 0): Promise<T> {
    for (let i = 0; i < 500; i++) {
      const m = this.log.slice(from).find(is);
      if (m) return m as T;
      await new Promise((ok) => setTimeout(ok, 20));
    }
    throw new Error('no answer from the server');
  }
  async place(tool: ToolId, x: number, y: number): Promise<void> {
    const n = this.log.length;
    this.send({ t: 'devPlace', tool, x, y });
    const r = await this.heard<Extract<ServerMsg, { t: 'toast' }>>((m) => m.t === 'toast' && m.msg.startsWith('devPlace'), n);
    if (r.kind === 'error') console.warn(`  ${tool}: ${r.msg}`);
  }
}

const W = 34,
  H = 18;
/** A free plot with room for the city: its top-left tile. */
async function land(m: Mayor): Promise<{ x: number; y: number }> {
  for (let i = 0; i < 60; i++) {
    let n = m.log.length;
    m.send({ t: 'findRandom' });
    const { cx, cy } = await m.heard<Extract<ServerMsg, { t: 'freeSpot' }>>((x) => x.t === 'freeSpot', n);
    if (cx === null || cy === null) continue;
    m.send({ t: 'sub', chunks: [[cx, cy]] });
    for (let k = 0; k < 100 && !m.tiles.has(chunkKey(cx, cy)); k++) await new Promise((ok) => setTimeout(ok, 20));
    const t = m.tiles.get(chunkKey(cx, cy));
    if (!t) continue;
    const dry = (x: number, y: number): boolean => {
      for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) if (isWater(t[(y + v) * CHUNK + x + u])) return false;
      return true;
    };
    if (!dry(14, 22)) continue;
    n = m.log.length;
    m.send({ t: 'claim', cx, cy });
    await m.heard((x) => x.t === 'claim' && x.claim.cx === cx && x.claim.cy === cy, n);
    return { x: cx * CHUNK + 14, y: cy * CHUNK + 22 };
  }
  throw new Error('no dry plot found');
}

async function city(c: (typeof CITIES)[number]): Promise<string> {
  const m = await Mayor.join(c.mayor),
    { player } = await m.heard<Extract<ServerMsg, { t: 'welcome' }>>((x) => x.t === 'welcome');
  m.send({ t: 'devSetFunds', amount: 90_000_000 });
  const { x, y } = await land(m);
  m.send({ t: 'renameCity', name: c.name });
  for (let i = 0; i < W; i++) await m.place('road', x + i, y + 8);
  await m.place('coal', x + 1, y + 5);
  const row: ToolId[] = ['residential', 'residential', 'residential', 'commercial', 'fire', 'residential', 'commercial', 'industrial', 'industrial'];
  for (const [i, t] of row.entries()) await m.place(t, x + 5 + i * 3, y + 6);
  for (const v of [8, 9]) await m.place('wire', x + 1, y + v);
  for (let i = 2; i < 30; i++) await m.place('wire', x + i, y + 9);
  let at = x + 2;
  for (const t of ['spaceport', 'observatory', 'university'] as ToolId[]) {
    await m.place(t, at + 1, y + 11);
    at += (TOOLS[t].w ?? TOOLS[t].size) + 1;
  }
  const n = m.log.length;
  m.send({ t: 'bodiesSeen', ids: ['venus'] });
  m.send({ t: 'devSpace', done: ['probe'] });
  m.send({ t: 'devVenus', fresh: true, asks: c.asks, ship: true });
  await m.heard((z) => z.t === 'myVenus' && !!z.mine?.ship, n);
  m.ws.close();
  return `${c.name.padEnd(11)} ${page}/?world=venus#mayor=${player.id}.${player.token}\n${' '.repeat(12)}${c.asks.join(', ')}`;
}

configureWorld(16384, 8192);
const token = fs.readFileSync(path.join(dataDir, 'admin-token'), 'utf8').trim();
const set = await fetch(`${server}/admin/settings`, { method: 'POST', headers: { 'x-admin-token': token }, body: JSON.stringify({ venusLanders: true }) });
if (!set.ok) throw new Error(`settings: ${set.status}`);
// (all the world's research done, so that a next ship can go: by someone who was there before them, or it's news to them)
const scientist = await Mayor.join('Scientist');
scientist.send({ t: 'devScience', amount: TECHS.at(-1)!.cost });
await new Promise((ok) => setTimeout(ok, 3000)); // (the server's next tick counts it; the news of it isn't for someone without a spaceport)
scientist.ws.close();
for (const c of CITIES) console.log(await city(c));
process.exit(0);
