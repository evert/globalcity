// What the test city tools share (venus-cities.ts, mars-cities.ts): a mayor on a test server (DEV_HOOKS=1), a free plot,
// and a small town with a spaceport, an observatory and a university on it.
import WebSocket from 'ws';
import { CHUNK, TOOLS, chunkKey, decodeChunk, isWater, lonLatToTile, type ClientMsg, type ServerMsg, type ToolId } from '@globalcity/shared';

export class Mayor {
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
  static async join(server: string, name: string): Promise<Mayor> {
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
/** A free plot with room for the city, anywhere or `near` a place (lat, lon): its top-left tile. */
async function land(m: Mayor, near?: readonly [number, number]): Promise<{ x: number; y: number }> {
  for (let i = 0; i < 60; i++) {
    let n = m.log.length;
    let cx: number | null, cy: number | null;
    if (near) {
      // (outwards from there, a plot at a time, in a spiral)
      const c = lonLatToTile(near[1], near[0]),
        r = Math.sqrt(i),
        a = i * 2.39996;
      cx = Math.floor(c.x / CHUNK) + Math.round(r * Math.cos(a));
      cy = Math.floor(c.y / CHUNK) + Math.round(r * Math.sin(a));
    } else {
      m.send({ t: 'findRandom' });
      ({ cx, cy } = await m.heard<Extract<ServerMsg, { t: 'freeSpot' }>>((x) => x.t === 'freeSpot', n));
    }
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

/** A small town of mayor m's on a free plot (`near` a place, if given), named `name`, with the money to go on. */
export async function town(m: Mayor, name: string, near?: readonly [number, number]): Promise<void> {
  m.send({ t: 'devSetFunds', amount: 90_000_000 });
  const { x, y } = await land(m, near);
  m.send({ t: 'renameCity', name });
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
}
