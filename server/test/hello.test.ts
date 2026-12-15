// A socket's hello as the clients have sent it since the other worlds came: the Earth's with its id and token, another
// world's with `world`, the identity kept under that world (an onlooker's: 'visitor' without a token) and, for a mayor,
// their Earth identity in `earth`. Pages open over a deploy and the Android app say it still (docs/one-simulation.md).
import { describe, it, expect, beforeAll } from 'vitest';
import { TestClient, resetServer, configure, waitFor } from './support/client.ts';
import { MOON_W, MOON_H } from './support/fixture.ts';

const creds = (c: TestClient) => ({ id: c.welcome!.player.id, token: c.welcome!.player.token });
/** what a page has kept for another world since it last looked at it */
const kept = { id: 'visitor', token: '' };

describe('an older client’s hello', () => {
  let a: TestClient;
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Oldtimer');
  });

  it('the Earth’s page: the same mayor again, with everything of the Earth', async () => {
    const b = await TestClient.connect('Oldtimer', { resume: creds(a), v: 'old' });
    expect(b.welcome!.player).toEqual(a.welcome!.player);
    expect(b.welcome!.visitor).toBeUndefined();
    expect(b.welcome!.world.id).toBeUndefined();
    await b.sync();
    for (const t of ['leaderboard', 'airports', 'santa', 'shipping', 'buildings', 'science', 'moonBases', 'inbox'] as const)
      expect(
        b.log.some((m) => m.t === t),
        t,
      ).toBe(true);
    await b.close();
  });

  it('another world’s page: that world, the Earth mayor, no token to keep there', async () => {
    const m = await TestClient.connect('Visitor', { world: 'moon', resume: kept, earth: creds(a), v: 'old' });
    expect(m.welcome).toMatchObject({ visitor: true, world: { id: 'moon', w: MOON_W, h: MOON_H }, claims: [] });
    expect(m.welcome!.player).toMatchObject({ id: a.id, token: '' });
    await m.sync();
    for (const t of ['leaderboard', 'buildings', 'science', 'moonBases', 'myMoonBase', 'inbox'] as const)
      expect(
        m.log.some((x) => x.t === t),
        t,
      ).toBe(true);
    for (const t of ['airports', 'santa', 'shipping', 'disasters'] as const)
      expect(
        m.log.some((x) => x.t === t),
        `${t}: the Earth’s map`,
      ).toBe(false);
    await m.close();
  });

  it('without a mayor, or with a wrong token, another world’s page only looks', async () => {
    await configure({ newMayorLimit: true }); // (nor does it count as a new mayor)
    const before = a.welcome!.online;
    for (const earth of [undefined, { id: a.id, token: 'wrong' }]) {
      const v = await TestClient.connect('Visitor', { world: 'moon', resume: kept, earth });
      expect(v.welcome!.player.id).toBe('visitor');
      expect(v.welcome!.online).toBe(before);
      await v.close();
    }
    await configure({ newMayorLimit: false });
  });

  it('a world this server hasn’t is the Earth, as the same mayor', async () => {
    const m = await TestClient.connect('Visitor', { world: 'mars', earth: creds(a) });
    expect(m.welcome!.world.id).toBeUndefined();
    expect(m.welcome!.player.id).toBe(a.id);
    await m.close();
  });

  it('mayors see each other on the world they look at, not across worlds; an onlooker sees nobody', async () => {
    const b = await TestClient.connect('Neighbour');
    const [am, bm] = [await TestClient.connect('A', { world: 'moon', earth: creds(a) }), await TestClient.connect('B', { world: 'moon', earth: creds(b) })];
    const v = await TestClient.connect('Looker', { world: 'moon' });
    am.send({ t: 'view', x: 100, y: 50, zoom: 2 });
    const seen = await waitFor(() => bm.presence.find((p) => p.players.length), 'A on the Moon');
    expect(seen.players).toMatchObject([{ id: a.id, x: 100, y: 50 }]);
    await b.waitTicks(1);
    expect(
      b.presence.flatMap((p) => p.players),
      'not on the Earth',
    ).toEqual([]);
    expect(v.presence).toEqual([]);
  });
});
