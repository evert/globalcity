// An Earth mayor on another world's page (the Moon's here: test servers have no Mars) still has their city there, as
// on the Earth's: its stats in the welcome and as they change, the world's research, their rank, their news, and the
// dock's panels answered by the Earth's Net (net.ts cityMessage). They launch from there too; their city is built and
// run only from the Earth's page.
import { describe, it, expect, beforeAll } from 'vitest';
import { TECHS, MOON_TECH, chunkKey, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, waitFor, settle, sleep } from './support/client.ts';
import { at } from './support/fixture.ts';

type Of<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;
const last = <T extends ServerMsg['t']>(c: TestClient, t: T, from = 0): Of<T> | undefined =>
  [...c.log.slice(from)].reverse().find((m): m is Of<T> => m.t === t);

describe('my city on another world’s page', () => {
  let a: TestClient, m: TestClient, site: { cx: number; cy: number; x: number; y: number };

  beforeAll(async () => {
    await resetServer({ missionSpeed: 100_000, launchFails: false, smallCityReleaseMs: 1e12 }); // (a launch can fail by chance: not here)
    a = await TestClient.connect('Faraway');
    site = await settle(a, [at('inland')], 13, 9);
    a.send({ t: 'renameCity', name: 'Homeport' });
    a.sendRaw({ t: 'devFunds', amount: 10_000_000 });
    a.sendRaw({ t: 'devPlace', tool: 'spaceport', x: site.x + 1, y: site.y + 1 });
    await a.sync();
    expect((await a.build('coal', site.x + 10, site.y + 1)).ok, 'a coal plant beside the spaceport').toBe(true);
    a.sendRaw({ t: 'devScience', amount: TECHS.find((t) => t.id === MOON_TECH)!.cost });
    await a.sync();
    m = await TestClient.connect('Faraway on the Moon', { world: 'moon', earth: { id: a.welcome!.player.id, token: a.welcome!.player.token } });
  });

  it('comes with the welcome: the city’s stats, the research, the rank, the news', async () => {
    expect(m.welcome!.visitor).toBe(true);
    expect(m.welcome!.player).toMatchObject({ id: a.id, cityName: 'Homeport', token: '' });
    expect(m.welcome!.stats.chunks, 'my city’s plot, not the Moon’s').toBe(1);
    expect(m.welcome!.stats.funds).toBeGreaterThan(9_000_000);
    await waitFor(() => last(m, 'science') && last(m, 'leaderboard') && last(m, 'inbox'), 'the research, the top list, my inbox');
    expect(last(m, 'science')!.pool, 'the Earth’s research').toBeGreaterThanOrEqual(TECHS.find((t) => t.id === MOON_TECH)!.cost);
  });

  it('follows the city as it changes', async () => {
    const funds = m.stats!.funds;
    a.sendRaw({ t: 'devFunds', amount: 1_000 });
    await waitFor(() => m.stats!.funds !== funds, 'new stats on the Moon’s page');
    expect(m.stats!.funds).toBe(a.stats!.funds);
  });

  it('answers the dock’s panels from the Earth', async () => {
    const n = m.log.length;
    a.send({ t: 'worldStats' });
    m.send({ t: 'worldStats' });
    m.send({ t: 'leaderboard' });
    m.send({ t: 'cityHistory' });
    await waitFor(() => last(m, 'worldStats', n) && last(m, 'leaderboard', n) && last(m, 'cityHistory', n), 'the panels’ answers');
    await waitFor(() => a.worldStats, 'the Earth’s page’s world stats');
    expect(m.worldStats!.plots, 'the Earth’s plots').toBe(a.worldStats!.plots);
    expect(m.worldStats!.cities).toBe(a.worldStats!.cities);
    expect(last(m, 'cityHistory', n)!.city?.id, 'my own city’s history').toBe(a.id);
  });

  it('launches from there', async () => {
    const funds = a.stats!.funds;
    let k = m.toasts.length;
    m.send({ t: 'launch', kind: 'crewed' });
    await m.toastAfter(k, /First fly the probe/);
    k = m.toasts.length;
    m.send({ t: 'launch', kind: 'probe' });
    await m.toastAfter(k, /Liftoff/);
    await waitFor(() => m.stats!.funds < funds && a.stats!.funds === m.stats!.funds, 'the launch paid for, on both pages');
    // (my space programme, asked for from there: the probe flown)
    const t0 = Date.now();
    for (;;) {
      const n = m.log.length;
      m.send({ t: 'moonBase' });
      const mine = await waitFor(() => last(m, 'myMoonBase', n), 'my space programme');
      if (mine.space?.done.includes('probe')) break;
      if (Date.now() - t0 > 15_000) throw new Error('the probe never got there');
      await sleep(250);
    }
  });

  it('but builds, claims and runs the city only from the Earth’s page', async () => {
    const mine = () => [...a.claims.values()].find((c) => c.ownerId === a.id)!;
    await waitFor(() => mine().cityName === 'Homeport', 'my city’s name');
    const before = { chunks: a.stats!.chunks, debt: a.stats!.debt ?? 0 };
    const near = await a.findFree(site.cx, site.cy);
    m.send({ t: 'renameCity', name: 'Taken' });
    m.send({ t: 'rename', name: 'Nobody' });
    if (near) m.send({ t: 'claim', cx: near.cx, cy: near.cy });
    m.send({ t: 'lifeline' });
    m.send({ t: 'abandon' });
    m.send({ t: 'monument' });
    m.send({ t: 'fund', x: site.x, y: site.y, funding: 0 });
    // a road on the Earth's coordinates: the Moon's page builds on the Moon, never the Earth
    const road = { x: site.x + 4, y: site.y + 8 };
    const tile = (await a.query(road.x, road.y)).tile;
    m.send({ t: 'build', tool: 'road', x: road.x, y: road.y, seq: 1 });
    await m.sync();
    await sleep(600);
    await a.sync();
    expect(mine()).toMatchObject({ cityName: 'Homeport', ownerName: 'Faraway' });
    expect(a.stats!.chunks).toBe(before.chunks);
    expect(a.stats!.debt ?? 0).toBe(before.debt);
    expect((await a.query(road.x, road.y)).tile, 'the Earth’s tile as it was').toBe(tile);
    expect(m.built.find((b) => b.seq === 1)?.ok ?? false, 'refused').toBe(false);
  });

  it('the Moon stats: anyone asks for the Moon bases as they are now, from any page', async () => {
    const v = await TestClient.connect('Moon watcher', { world: 'moon' });
    for (const c of [a, m, v]) {
      const n = c.log.length;
      c.send({ t: 'moonBases' });
      await waitFor(() => last(c, 'moonBases', n), 'the bases');
    }
  });

  it('a visitor without a city gets none of it', async () => {
    const v = await TestClient.connect('Just looking', { world: 'moon' });
    expect(v.welcome!.stats.chunks).toBe(0);
    v.send({ t: 'worldStats' });
    v.send({ t: 'leaderboard' });
    v.send({ t: 'launch', kind: 'probe' });
    await v.sync();
    await sleep(300);
    expect(v.log.some((x) => x.t === 'worldStats' || x.t === 'leaderboard' || x.t === 'science' || x.t === 'inbox' || x.t === 'stats')).toBe(false);
    expect(v.toasts).toEqual([]);
  });

  it('counts as online everywhere, and plays their city on, whichever world’s page they are on', async () => {
    const b = await TestClient.connect('Neighbour');
    expect(b.welcome!.online, 'two mayors, one of them on both pages').toBe(2);
    const online = (c: TestClient, n: number): Promise<unknown> => waitFor(() => last(c, 'time')?.online === n, `${n} online for ${c.name}`);
    await a.close(); // (only on the Moon's page now)
    await b.waitTicks(1);
    expect(last(b, 'time')!.online, 'seen from the Earth').toBe(2);
    await online(m, 2);
    const months = (c: TestClient): number => last(c, 'time')!.time.year * 12 + last(c, 'time')!.time.month;
    expect(Math.abs(months(m) - months(b)), 'the same date on both').toBeLessThanOrEqual(1);
    // not away: anything from the Moon's page counts as seen
    const idle = (): number | undefined => b.claims.get(chunkKey(site.cx, site.cy))?.idleDays;
    b.sendRaw({ t: 'devIdle', id: a.id, days: 2 });
    await waitFor(() => idle() === 2, 'two days away');
    m.sendRaw({ t: 'ping' });
    await waitFor(() => idle() === 0, 'back, on the Moon’s page');
    await m.close();
    await online(b, 1);
  });
});
