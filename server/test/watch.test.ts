// Watching another world on an open socket ('watch', docs/one-simulation.md): the map messages change worlds, the mayor
// and their news stay.
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, TECHS, MOON_TECH, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, settle, waitFor } from './support/client.ts';
import { at, MOON_W, MOON_H } from './support/fixture.ts';

type Of<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;
/** Watch `world`; resolves with the answer, and where in c.log it is. */
async function watch(c: TestClient, world: 'earth' | 'moon' | 'mars'): Promise<Of<'watching'> & { from: number }> {
  const n = c.log.length;
  c.send({ t: 'watch', world });
  await c.sync();
  const from = c.log.findIndex((m, k) => k >= n && m.t === 'watching');
  c.chunks.clear();
  return { ...(c.log[from] as Of<'watching'>), from };
}
const kinds = (c: TestClient, from: number): string[] => c.log.slice(from).map((m) => m.t);

describe('watching another world on the same connection', () => {
  let a: TestClient, b: TestClient, site: { cx: number; cy: number; x: number; y: number };
  const PX = 2,
    PY = 1;
  beforeAll(async () => {
    await resetServer({ missionSpeed: 100_000, bareCrashOdds: 0, smallCityReleaseMs: 1e12 });
    a = await TestClient.connect('Traveller');
    b = await TestClient.connect('Stay-at-home');
    site = await settle(a, [at('inland')], 13, 11);
    a.sendRaw({ t: 'devFunds', amount: 10_000_000 });
    a.sendRaw({ t: 'devPlace', tool: 'spaceport', x: site.x + 1, y: site.y + 1 });
    a.sendRaw({ t: 'devScience', amount: TECHS.find((t) => t.id === MOON_TECH)!.cost });
    a.sendRaw({ t: 'devSpace', done: ['probe', 'crewed'] });
    await a.sync();
    expect((await a.build('coal', site.x + 10, site.y + 1)).ok).toBe(true);
    await a.waitTicks(2);
  });

  it('the Moon: its size, plots and buildings, and it is discovered; no second welcome', async () => {
    const n = a.toasts.length;
    const w = await watch(a, 'moon');
    expect(w.world).toEqual({ w: MOON_W, h: MOON_H, chunk: CHUNK, id: 'moon' });
    expect(w.claims).toEqual([]);
    expect(kinds(a, w.from).slice(0, 4)).toEqual(['watching', 'buildings', 'moonBases', 'myMoonBase']);
    expect(a.hasToast(/You discovered the Moon/, n)).toBe(true);
    expect(a.welcomes).toBe(1);
    expect((await a.query(5, 5)).name, 'a tile of the Moon').not.toMatch(/water/i);
  });

  it('the Earth’s map is heard no more, the city and the news are', async () => {
    const n = a.log.length,
      nt = a.toasts.length;
    await b.subscribe([[site.cx, site.cy]]);
    const other = await settle(b, [at('inland')], 3, 3);
    expect((await b.build('road', other.x, other.y)).ok).toBe(true);
    await a.toastAfter(nt, /A new city/);
    const founded = a.log.slice(n).find((m) => m.t === 'toast' && /A new city/.test(m.msg));
    expect(founded, 'a place on the Earth, said to be there (`at` alone is for a page on it)').toMatchObject({ place: { world: 'earth' } });
    expect(founded).not.toHaveProperty('at');
    await a.waitTicks(2);
    for (const t of ['claim', 'claims', 'tiles', 'airports', 'shipping', 'disasters']) expect(kinds(a, n), t).not.toContain(t);
    expect(kinds(a, n)).toContain('time');
  });

  it('builds there by the Moon’s rules: the base', async () => {
    a.send({ t: 'launch', manifest: { habitat: 1, fuelcell: 1, solar: 3, pad: 1 }, crew: 2 });
    await a.toastAfter(0, /orbiting the Moon/, 15_000);
    a.send({ t: 'moonSite', cx: PX, cy: PY });
    await a.toastAfter(0, /Touchdown/, 15_000);
    await a.subscribe([[PX, PY]]);
    const [x, y] = [PX * CHUNK + 7, PY * CHUNK + 6];
    const before = a.kind(x, y);
    expect((await a.build('moon_solar', x, y)).ok).toBe(true);
    expect(a.kind(x, y), 'its tiles come with it').not.toBe(before);
    expect((await a.build('road', x + 8, y)).ok, 'no roads').toBe(false);
    const n = a.log.length;
    expect((await a.build('moon_habitat', x + 10, y + 10)).ok).toBe(true);
    const dark = a.log.slice(n).find((m) => m.t === 'toast' && /Not powered yet/.test(m.msg));
    expect(dark, 'a place on the Moon').toMatchObject({ place: { world: 'moon', x: x + 10, y: y + 10 }, at: { x: x + 10, y: y + 10 } });
  });

  it('mayors see each other where they look', async () => {
    const m = await TestClient.connect('On the Moon', { world: 'moon', earth: { id: b.id, token: b.token } });
    a.send({ t: 'view', x: 100, y: 50, zoom: 2 });
    await waitFor(() => m.presence.at(-1)?.players.some((p) => p.id === a.id), 'the traveller on the Moon');
    m.send({ t: 'view', x: 10, y: 10, zoom: 2 });
    await waitFor(() => a.presence.at(-1)?.players.some((p) => p.id === b.id), 'and the other');
    await watch(a, 'earth');
    await waitFor(() => m.presence.at(-1)?.players.length === 0, 'gone from the Moon');
    await waitFor(() => a.presence.at(-1)?.players.length === 0, 'nobody on the Earth');
    await m.close();
  });

  it('back on the Earth: its claims, buildings and state, its tiles, and the city is built again', async () => {
    const w = await watch(a, 'moon').then(() => watch(a, 'earth'));
    expect(w.world.id).toBeUndefined();
    expect(w.claims.filter((c) => c.ownerId === a.id)).toMatchObject([{ cx: site.cx, cy: site.cy }]);
    expect(kinds(a, w.from)).toEqual(expect.arrayContaining(['airports', 'santa', 'shipping', 'buildings']));
    await a.subscribe([[site.cx, site.cy]]);
    expect((await a.build('road', site.x, site.y + 10)).ok).toBe(true);
    // an ack still due goes out before the world changes
    const n = a.log.length;
    a.sendRaw({ t: 'build', tool: 'road', x: site.x + 1, y: site.y + 10, seq: 999 });
    await watch(a, 'moon');
    const k = kinds(a, n);
    expect(k.indexOf('built')).toBeGreaterThanOrEqual(0);
    expect(k.indexOf('tiles')).toBeLessThan(k.indexOf('built'));
    expect(k.indexOf('built')).toBeLessThan(k.indexOf('watching'));
  });

  it('a world this server hasn’t: still on the one before, its chunks too', async () => {
    await watch(a, 'earth');
    await a.subscribe([[site.cx, site.cy]]);
    const n = a.log.length;
    a.send({ t: 'watch', world: 'mars' });
    const w = await waitFor(() => a.log.slice(n).find((m): m is Of<'watching'> => m.t === 'watching'), 'the answer');
    expect(w.world.id).toBeUndefined();
    a.sendRaw({ t: 'watch', world: 'pluto' }); // (dropped: no such world)
    expect((await a.build('road', site.x + 2, site.y + 10)).ok).toBe(true);
    expect(
      a.log.slice(n).some((m) => m.t === 'tiles'),
      'tiles still',
    ).toBe(true);
  });

  it('an onlooker looks at the Moon only, till a hello for the Earth makes them a mayor', async () => {
    const v = await TestClient.connect('Looker', { world: 'moon' });
    expect((await watch(v, 'earth')).world.id, 'not without a mayor').toBe('moon');
    expect((await watch(v, 'moon')).world.id).toBe('moon');
    v.send({ t: 'hello', name: 'Settler' });
    await waitFor(() => v.welcomes === 2, 'a welcome to the Earth');
    expect(v.welcome!.player).toMatchObject({ name: 'Settler' });
    expect(v.token).not.toBe('');
    expect(v.welcome!.world.id).toBeUndefined();
    expect((await watch(v, 'moon')).world.id).toBe('moon');
    v.send({ t: 'hello', name: 'Again' }); // (a mayor's second hello is nothing)
    await v.sync();
    expect(v.welcomes).toBe(2);
  });
});
