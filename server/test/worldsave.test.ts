// Another world's save (DATA_DIR/<id>) across restarts, on a server of this file's own (the worker's shared one
// never restarts): a Moon mayor's city is there again after a restart, and devReset leaves a server alone whose Moon
// booted from a save, even with no Earth save beside it.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { CHUNK, chunkKey, decodeChunk, isRoad, type ServerMsg } from '@globalcity/shared';
import { server, waitFor } from './support/client.ts';

const serverDir = path.resolve(import.meta.dirname, '..');
/** Out of the way of the workers' servers (TEST_PORT + 0..n-1). */
const port = (): number => server().port + 100;
const url = (): string => `ws://127.0.0.1:${port()}/ws`;

let proc: ChildProcess | null = null;
let log = '';

async function up(): Promise<boolean> {
  try {
    return (await fetch(`http://127.0.0.1:${port()}/health`, { signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
}

/** Boot a server on the fixture worlds and `dataDir`, with the Moon played; resolves once it answers. */
async function boot(dataDir: string): Promise<void> {
  if (await up()) throw new Error(`something already listens on ${port()}`);
  const work = path.resolve(server().dataDir, '../..'); // (global-setup.ts: the fixture worlds are there)
  const out = fs.openSync(log, 'a');
  const p = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: serverDir,
    env: {
      ...process.env,
      DEV_HOOKS: '1',
      TICK_MS: '500',
      STEPS_PER_MONTH: '1',
      HOST: '127.0.0.1',
      PORT: String(port()),
      WORLD_DIR: path.join(work, 'world'),
      MOON_DIR: path.join(work, 'moon'),
      DATA_DIR: dataDir,
      PLAY_WORLDS: 'moon',
      WEATHER: 'off',
      ROUTE_CHECK: '0',
      ENV_FILE: '',
    },
    stdio: ['ignore', out, out],
  });
  fs.closeSync(out);
  proc = p;
  const t0 = Date.now();
  while (!(await up())) {
    if (p.exitCode !== null || Date.now() - t0 > 60_000) throw new Error(`server did not start:\n${fs.readFileSync(log, 'utf8').slice(-2000)}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

/** Stop it the way a deploy does (SIGTERM: the final save). */
async function stop(): Promise<void> {
  const p = proc;
  proc = null;
  if (!p || p.exitCode !== null) return;
  await new Promise<void>((res) => {
    const kill = setTimeout(() => p.kill('SIGKILL'), 10_000);
    p.once('exit', () => {
      clearTimeout(kill);
      res();
    });
    p.kill('SIGTERM');
  });
}

/** A bare socket that keeps every JSON message and every chunk it is sent. */
class Sock {
  ws: WebSocket;
  log: (ServerMsg | Record<string, unknown>)[] = [];
  chunks = new Map<string, Uint32Array>();
  constructor() {
    this.ws = new WebSocket(url());
    this.ws.binaryType = 'arraybuffer';
    this.ws.on('message', (d, bin) => {
      if (!bin) this.log.push(JSON.parse(d.toString()));
      const c = bin ? decodeChunk(d as ArrayBuffer) : null;
      if (c) this.chunks.set(chunkKey(c.cx, c.cy), c.tiles);
    });
  }
  async open(): Promise<this> {
    await new Promise<void>((res, rej) => {
      this.ws.once('open', () => res());
      this.ws.once('error', rej);
    });
    return this;
  }
  send(m: object): void {
    this.ws.send(JSON.stringify(m));
  }
  async next<T extends string>(t: T, pred: (m: Record<string, unknown>) => boolean = () => true): Promise<Record<string, unknown>> {
    return waitFor(() => this.log.find((m) => (m as { t: string }).t === t && pred(m as Record<string, unknown>)) as Record<string, unknown>, t, 10_000);
  }
  close(): void {
    this.ws.close();
  }
}

describe("another world's save", () => {
  let dataDir: string;
  let mayor: { id: string; token: string };
  const cx = 2,
    cy = 1;
  const X = cx * CHUNK + 6,
    Y = cy * CHUNK + 6;

  beforeAll(() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-worldsave-'));
    dataDir = path.join(dir, 'save');
    log = path.join(dir, 'server.log');
  });
  afterAll(stop);

  it('a Moon mayor builds on a fresh server', async () => {
    await boot(dataDir);
    const s = await new Sock().open();
    s.send({ t: 'hello', name: 'Moon Mayor', world: 'moon' });
    const w = (await s.next('welcome')) as Extract<ServerMsg, { t: 'welcome' }>;
    expect(w.visitor, 'played (PLAY_WORLDS=moon)').toBeUndefined();
    expect(w.world.id).toBe('moon');
    mayor = { id: w.player.id, token: w.player.token };
    s.send({ t: 'claim', cx, cy });
    await s.next('claim');
    for (let x = X; x < X + 5; x++) s.send({ t: 'build', tool: 'road', x, y: Y, seq: x });
    await s.next('built', (m) => m.seq === X + 4);
    expect(s.log.filter((m) => (m as { t: string }).t === 'built' && (m as { ok: boolean }).ok).length).toBe(5);
    s.close();
    await stop();
    expect(fs.existsSync(path.join(dataDir, 'moon', 'state.json')), 'saved in DATA_DIR/moon').toBe(true);
    expect(fs.readdirSync(path.join(dataDir, 'moon', 'chunks')).length).toBeGreaterThan(0);
  });

  it('after a restart (with no Earth save) the mayor and the city are there again', async () => {
    // only the Moon's save is left
    fs.rmSync(path.join(dataDir, 'state.json'), { force: true });
    fs.rmSync(path.join(dataDir, 'chunks'), { recursive: true, force: true });
    await boot(dataDir);
    const s = await new Sock().open();
    s.send({ t: 'hello', world: 'moon', ...mayor });
    const w = (await s.next('welcome')) as Extract<ServerMsg, { t: 'welcome' }>;
    expect(w.player.id, 'the same mayor').toBe(mayor.id);
    expect(
      w.claims.some((c) => c.cx === cx && c.cy === cy && c.ownerId === mayor.id),
      'its plot',
    ).toBe(true);
    // its roads, in the chunk as the server sends it
    s.send({ t: 'sub', chunks: [[cx, cy]] });
    const tiles = await waitFor(() => s.chunks.get(chunkKey(cx, cy)), 'the chunk');
    for (let x = X; x < X + 5; x++) expect(isRoad(tiles[(Y - cy * CHUNK) * CHUNK + x - cx * CHUNK]), `road at ${x},${Y}`).toBe(true);
    s.close();
  });

  it('devReset leaves it alone: the Moon booted from a save', async () => {
    const s = await new Sock().open();
    s.send({ t: 'devReset' });
    const r = await s.next('devReset');
    expect(r.ok).toBe(false);
    expect(String(r.error)).toMatch(/moon/);
    s.close();
    expect(fs.existsSync(path.join(dataDir, 'moon', 'state.json')), 'the Moon save is still there').toBe(true);
    await stop();
  });
});
