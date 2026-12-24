// A save across restarts, on a server of this file's own (the worker's shared one never restarts): the city, its Moon
// base (save/moon) and the landers on their way are there again, also in a save an older server made; devReset leaves a
// server alone that booted from a save, even when only the Moon's is left.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, CUSTOMCENTRE, LOMASK, TECHS, isRoad, type MyMoonBase, type ServerMsg } from '@globalcity/shared';
import { TestClient, closeAll, server, settle, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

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

/** Boot a server on the fixture worlds and `dataDir`; resolves once it answers. */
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
      WEATHER: 'off',
      ROUTE_CHECK: '0',
      LIFTOFF_MS: '0',
      COUNTDOWN_MS: '0',
      NEW_MAYOR_LIMIT: '0',
      NOTIFY_DB: '',
      MARS_DIR: path.join(work, 'no-mars'),
      GENERATE_WORLDS: '0',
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

/** A mayor's socket on this file's server. */
const join = (name: string, opts: Parameters<typeof TestClient.connect>[1] = {}): Promise<TestClient> => TestClient.connect(name, { ...opts, url: url() });
type Of<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;
/** Ask, and the answer. */
async function ask<T extends ServerMsg['t']>(c: TestClient, t: T, m: Parameters<TestClient['send']>[0]): Promise<Of<T>> {
  const n = c.log.length;
  c.send(m);
  return waitFor(() => c.log.slice(n).find((x): x is Of<T> => x.t === t), t);
}

/** What every server before the one simulation (docs/one-simulation.md) left in save/moon: an empty game's clock. */
const OLD_MOON_STATE = JSON.stringify({
  version: 1,
  time: { year: 1903, month: 11, step: 0 },
  players: [],
  claims: [],
  popHistory: [[1900, 0]],
  climate: { co2: 295.76, temp: 0.24, emissions: 0, forest: 0, sources: { power: 0, industry: 0, traffic: 0, land: 0 } },
  climateHistory: [[1900, 0]],
  science: 0,
  fallout: [],
});

describe('a save across restarts', () => {
  let dataDir: string, moonState: string;
  let mayor: { id: string; token: string };
  let site: { cx: number; cy: number; x: number; y: number };
  let before: { base: MyMoonBase; funds: number; moon: unknown[]; time: number };
  /** the base's plot */
  const PX = 2,
    PY = 1;
  const months = (t: { year: number; month: number }): number => t.year * 12 + t.month;

  beforeAll(() => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-worldsave-'));
    dataDir = path.join(dir, 'save');
    moonState = path.join(dataDir, 'moon', 'state.json');
    log = path.join(dir, 'server.log');
  });
  afterAll(async () => {
    await closeAll();
    await stop();
  });

  it('a city, its Moon base and a lander under way are saved', async () => {
    await boot(dataDir);
    const a = await join('Keeper');
    mayor = { id: a.id, token: a.token };
    a.sendRaw({ t: 'devConfig', missionSpeed: 100_000, bareCrashOdds: 0, smallCityReleaseMs: 1e12 });
    site = await settle(a, [at('inland')], 13, 11);
    a.send({ t: 'renameCity', name: 'Keepsake' });
    a.sendRaw({ t: 'devFunds', amount: 10_000_000 });
    a.sendRaw({ t: 'devPlace', tool: 'spaceport', x: site.x + 1, y: site.y + 1 });
    a.sendRaw({ t: 'devScience', amount: Math.max(...TECHS.map((t) => t.cost)) });
    a.sendRaw({ t: 'devSpace', done: ['probe', 'crewed'] });
    await a.sync();
    expect((await a.build('coal', site.x + 10, site.y + 1)).ok).toBe(true);
    for (let x = site.x; x < site.x + 5; x++) expect((await a.build('road', x, site.y + 10)).ok).toBe(true);
    await a.waitTicks(2); // (the spaceport gets its power)
    const m = await join('Keeper', { world: 'moon', earth: mayor });
    a.send({ t: 'launch', manifest: { habitat: 1, fuelcell: 1, solar: 3, pad: 1 }, crew: 2 });
    await m.toastAfter(0, /orbiting the Moon/, 15_000);
    m.send({ t: 'moonSite', cx: PX, cy: PY });
    await m.toastAfter(0, /Touchdown/, 15_000);
    expect((await m.build('moon_pad', PX * CHUNK + 21, PY * CHUNK + 4)).ok).toBe(true);
    expect((await m.build('moon_solar', PX * CHUNK + 7, PY * CHUNK + 6)).ok).toBe(true);
    // one more, at the real pace: still on its way over the restart
    a.sendRaw({ t: 'devConfig', missionSpeed: 10 });
    const n = a.toasts.length;
    a.send({ t: 'launch', manifest: { food: 100 } });
    await a.toastAfter(n, /Liftoff/);
    const { base } = await ask(a, 'myMoonBase', { t: 'moonBase' });
    expect(base!.inFlight).toHaveLength(1);
    const look = await join('Passer-by', { world: 'moon' });
    before = { base: base!, funds: a.stats!.funds, moon: look.buildings!, time: months(a.time!.time) };
    expect(before.moon.length).toBeGreaterThan(2);
    await closeAll();
    await stop();
    expect(fs.readdirSync(path.join(dataDir, 'moon', 'chunks')).length).toBeGreaterThan(0);
    expect(fs.existsSync(moonState), 'the Moon has no players or clock of its own').toBe(false);
    fs.writeFileSync(moonState, OLD_MOON_STATE);
  });

  it('after a restart all of it is there again', async () => {
    await boot(dataDir);
    const a = await join('Keeper', { resume: mayor });
    expect(a.welcome!.player).toMatchObject({ id: mayor.id, cityName: 'Keepsake' });
    expect(a.myClaims().map((c) => [c.cx, c.cy])).toEqual([[site.cx, site.cy]]);
    expect(Math.abs(a.stats!.funds - before.funds), 'its money (but for a month or two of income)').toBeLessThan(20_000);
    expect(months(a.welcome!.time), 'the date goes on').toBeGreaterThanOrEqual(before.time);
    await a.subscribe([[site.cx, site.cy]]);
    for (let x = site.x; x < site.x + 5; x++) expect(isRoad(a.tile(x, site.y + 10)!), `road at ${x}`).toBe(true);
    const { base } = await ask(a, 'myMoonBase', { t: 'moonBase' });
    expect(base).toMatchObject({ cx: PX, cy: PY, crew: 2, stock: before.base.stock, launches: 2 });
    expect(
      base!.inFlight.map((f) => f.arriveAt),
      'the lander on its way',
    ).toEqual(before.base.inFlight.map((f) => f.arriveAt));
    const m = await join('Keeper', { world: 'moon', earth: mayor });
    expect(m.buildings, 'what stands on the Moon').toEqual(before.moon);
    expect(m.welcome!.claims).toMatchObject([{ cx: PX, cy: PY }]);
    expect(months(m.welcome!.time), 'one calendar, not the old Moon clock').toBeGreaterThanOrEqual(before.time);
    expect(fs.readFileSync(moonState, 'utf8'), 'an older server can still run on the save').toBe(OLD_MOON_STATE);
    await closeAll();
  });

  it('an asteroid’s crater is there for good, and the next one still on its way', async () => {
    let a = await join('Keeper', { resume: mayor });
    await a.subscribe([[site.cx, site.cy]]);
    const craters = (c: TestClient) => (c.buildings ?? []).filter((b) => b.kind === 'crater');
    const rock = (c: TestClient) => c.log.filter((m): m is Of<'asteroid'> => m.t === 'asteroid').at(-1)?.asteroid;
    a.sendRaw({ t: 'devAsteroid', minutes: 0.03 });
    await waitFor(() => rock(a)?.end === 'hit', 'it hits', 8000);
    // the server crashes there and then: no final save, and none periodic yet
    const crashed = proc!;
    proc = null;
    await new Promise((res) => {
      crashed.once('exit', res);
      crashed.kill('SIGKILL');
    });
    await closeAll();
    const file = path.join(dataDir, 'asteroid.json'),
      saved = JSON.parse(fs.readFileSync(file, 'utf8')) as { asteroid: { end?: string } };
    expect(saved.asteroid.end).toBe('hit');
    await boot(dataDir);
    a = await join('Keeper', { resume: mayor });
    await a.subscribe([[site.cx, site.cy]]);
    expect(craters(a), 'saved at once').toHaveLength(1);
    const was = craters(a)[0];
    expect((a.tile(was.x + 1, was.y + 1) ?? 0) & LOMASK).toBe(CUSTOMCENTRE);
    // as if it crashed before it wrote that it hit, too: it comes down again, on its own crater
    await closeAll();
    await stop();
    delete saved.asteroid.end;
    fs.writeFileSync(file, JSON.stringify(saved));
    await boot(dataDir);
    a = await join('Keeper', { resume: mayor });
    await a.subscribe([[site.cx, site.cy]]);
    await waitFor(() => rock(a)?.end === 'hit', 'it hits again', 8000);
    await a.waitTicks(1);
    expect(craters(a), 'one crater').toEqual([was]);
    a.sendRaw({ t: 'devAsteroid', minutes: 600, need: 3 });
    await waitFor(() => rock(a)?.need === 3, 'another one found');
    const next = rock(a)!;
    await closeAll();
    await stop();
    await boot(dataDir);
    const b = await join('Keeper', { resume: mayor });
    await b.subscribe([[site.cx, site.cy]]);
    expect(craters(b)).toHaveLength(1);
    const { x, y } = craters(b)[0];
    expect((b.tile(x + 1, y + 1) ?? 0) & LOMASK).toBe(CUSTOMCENTRE);
    expect((await b.build('bulldozer', x + 1, y + 1)).ok).toBe(false);
    expect(rock(b)).toEqual(next);
    await closeAll();
  });

  it('devReset leaves it alone, also with only the Moon’s save left', async () => {
    const refused = async (): Promise<string> => {
      const c = await join('Resetter');
      const n = c.log.length;
      c.sendRaw({ t: 'devReset' });
      const r = await waitFor(() => c.log.slice(n).find((m) => (m as { t: string }).t === 'devReset') as unknown as { ok: boolean; error: string }, 'devReset');
      expect(r.ok).toBe(false);
      await closeAll();
      return r.error;
    };
    expect(await refused()).toMatch(/earth, moon/);
    await stop();
    fs.rmSync(path.join(dataDir, 'state.json'));
    fs.rmSync(path.join(dataDir, 'chunks'), { recursive: true });
    await boot(dataDir);
    expect(await refused()).toMatch(/moon/);
    expect(fs.readdirSync(path.join(dataDir, 'moon', 'chunks')).length).toBeGreaterThan(0);
  });
});
