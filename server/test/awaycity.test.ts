// One game, whichever world's page a mayor is on (docs/one-simulation.md; the Moon's here: test servers have no Mars):
// their city's stats, the research, their rank, their news and every answer are the same there as on the Earth's page,
// and what they ask for their city means the same. Only a place is the watched world's: a road goes on the map they see.
import { describe, it, expect, beforeAll } from 'vitest';
import { STARTING_FUNDS, TECHS, MOON_TECH, Disaster, chunkKey, copy, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, waitFor, settle, sleep, textRe } from './support/client.ts';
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
    // (a month may close between the two pages' stats: they agree by the next)
    await waitFor(() => m.stats!.funds !== funds && m.stats!.funds === a.stats!.funds, 'the same new funds on the Moon’s page');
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

  it('names the city and the mayor from there, and is told why there is no lifeline or monument', async () => {
    const mine = () => [...a.claims.values()].find((c) => c.ownerId === a.id)!;
    m.send({ t: 'renameCity', name: 'Moonport' });
    m.send({ t: 'rename', name: 'Farther' });
    await waitFor(() => mine().cityName === 'Moonport' && mine().ownerName === 'Farther', 'both names, on the Earth’s page');
    let k = m.toasts.length;
    m.send({ t: 'lifeline' });
    await m.toastAfter(k, /A lifeline is only for cities with less than/);
    k = m.toasts.length;
    m.send({ t: 'monument' });
    await m.toastAfter(k, /can become a monument/);
    m.send({ t: 'renameCity', name: 'Homeport' });
    m.send({ t: 'rename', name: 'Faraway' });
    await waitFor(() => mine().cityName === 'Homeport' && mine().ownerName === 'Faraway', 'the old names again');
  });

  it('but a place is the Moon’s there: nothing is built, claimed or funded on the Earth', async () => {
    const before = a.stats!.chunks;
    const near = await a.findFree(site.cx, site.cy);
    if (near) m.send({ t: 'claim', cx: near.cx, cy: near.cy });
    m.send({ t: 'fund', x: site.x, y: site.y, funding: 0 });
    const n = m.log.length;
    m.send({ t: 'findFree', cx: site.cx, cy: site.cy });
    // a road on the Earth's coordinates: the Moon's page builds on the Moon, never the Earth
    const road = { x: site.x + 4, y: site.y + 8 };
    const tile = (await a.query(road.x, road.y)).tile;
    m.send({ t: 'build', tool: 'road', x: road.x, y: road.y, seq: 1 });
    await m.sync();
    await a.sync();
    expect(a.stats!.chunks).toBe(before);
    expect(near && a.claims.has(chunkKey(near.cx, near.cy)), 'the plot is still free').toBeFalsy();
    expect(last(m, 'freeSpot', n)).toBeUndefined();
    expect((await a.query(road.x, road.y)).tile, 'the Earth’s tile as it was').toBe(tile);
    expect(m.built.find((b) => b.seq === 1)?.ok, 'refused').toBe(false);
    expect((await m.query(10, 10)).owner, 'nobody’s city is on the Moon').toBeUndefined();
  });

  it('hears the same news: a new city, a grant of science, its own city’s troubles', async () => {
    const [na, nm] = [a.toasts.length, m.toasts.length];
    const b = await TestClient.connect('Newcomer');
    await settle(b, [at('inland')], 3, 3);
    const onEarth = await a.toastAfter(na, /A new city/);
    const onMoon = await m.toastAfter(nm, /A new city/);
    expect(onMoon.msg).toBe(onEarth.msg);
    expect(onEarth.at, 'a click away on the Earth’s map').toBeDefined();
    expect(onMoon.at, 'which the Moon’s page hasn’t').toBeUndefined();
    const n = m.log.length;
    a.sendRaw({ t: 'devDisaster', kind: Disaster.Earthquake });
    const quake = await a.toastAfter(na, /earthquake/i);
    await m.toastAfter(nm, new RegExp(quake.msg.slice(0, 20).replace(/[^\w ]/g, '.')));
    await m.waitTicks(1);
    for (const t of ['disasters', 'airports', 'shipping', 'santa', 'claim', 'unclaim', 'building'] as const)
      expect(last(m, t, n), `${t}: the Earth’s map`).toBeUndefined();
    await b.close();
  });

  it('gets the same answers to the same questions', async () => {
    const strip = (x: unknown): string => JSON.stringify(x, (k, v) => (k === 'now' || k === 'online' ? undefined : v));
    const ask = async (c: TestClient, msg: Parameters<TestClient['send']>[0], t: ServerMsg['t']): Promise<string> => {
      const n = c.log.length;
      c.send(msg);
      return strip(await waitFor(() => last(c, t, n), t));
    };
    for (const [msg, t] of [
      [{ t: 'leaderboard' }, 'leaderboard'],
      [{ t: 'worldStats' }, 'worldStats'],
      [{ t: 'moonBase' }, 'myMoonBase'],
    ] as const) {
      // (asked again if a tick came between: the city lives on)
      let same = false;
      for (let k = 0; k < 10 && !same; k++) same = (await ask(a, msg, t)) === (await ask(m, msg, t));
      expect(same, t).toBe(true);
    }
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
    const online = (c: TestClient, k: number): Promise<unknown> => waitFor(() => last(c, 'time')?.online === k, `${k} online for ${c.name}`);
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
  });

  it('gives the city up from there as well, and starts over still looking at the Moon', async () => {
    const b = await TestClient.connect('Heir');
    const n = m.welcomes;
    m.send({ t: 'abandon' });
    await waitFor(() => m.welcomes > n, 'the welcome again');
    expect(m.welcome!.world.id).toBe('moon');
    expect(m.welcome!.stats.chunks).toBe(0);
    expect(m.hasToast(textRe(copy.replies.message.youLeft('Homeport', STARTING_FUNDS)))).toBe(true);
    await waitFor(() => b.unclaims.includes(chunkKey(site.cx, site.cy)), 'the plot free again, on the Earth');
    await b.close();
  });
});
