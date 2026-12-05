// The Moon (worlds.ts): one server holds the Earth and the Moon. A socket that says hello to the Moon is a visitor:
// it gets the Moon's size and chunks (regolith), and the Moon's map images at /map/moon/..., but no mayor, nothing
// from the Earth, and anything it asks to build or claim is ignored. While PLAY_WORLDS has it (playWorlds, a dev
// feature) the Moon is played: a game of its own in the same server and save, with its own mayors.
import { describe, it, expect, beforeAll } from 'vitest';
import { BASE_BIOME_MASK, Biome, CHUNK, LOMASK, DIRT, ringIndex } from '@globalcity/shared';
import fs from 'node:fs';
import path from 'node:path';
import { TestClient, resetServer, httpUrl, configure, server, waitFor } from './support/client.ts';
import { MOON_W, MOON_H } from './support/fixture.ts';

describe('the Moon', () => {
  let m: TestClient;
  beforeAll(async () => {
    await resetServer();
    m = await TestClient.connect('Astronaut', { world: 'moon' });
  });

  it('a visitor gets the Moon: its size, no mayor, nobody’s claims', () => {
    const w = m.welcome!;
    expect(w.world).toMatchObject({ w: MOON_W, h: MOON_H, chunk: CHUNK, id: 'moon' });
    expect(w.visitor).toBe(true);
    expect(w.player.id).toBe('visitor');
    expect(w.claims).toEqual([]);
    expect(w.worlds, 'the worlds this server has').toEqual(['earth', 'moon']);
  });

  it('its chunks are regolith, a shade a band', async () => {
    await m.subscribe([
      [0, 0],
      [MOON_W / CHUNK - 1, 0],
    ]);
    expect(m.kind(5, 5) & LOMASK).toBe(DIRT);
    const west = m.terrain.get('0,0')!,
      east = m.terrain.get(`${MOON_W / CHUNK - 1},0`)!;
    expect(west[ringIndex(5, 5, CHUNK)] & BASE_BIOME_MASK).toBe(Biome.Regolith0);
    expect(east[ringIndex(5, 5, CHUNK)] & BASE_BIOME_MASK).toBe(Biome.Regolith5);
  });

  it('it can only look: a build is ignored, and nothing of the Earth arrives', async () => {
    const n = m.log.length;
    m.sendRaw({ t: 'build', tool: 'road', x: 10, y: 10, seq: 1 });
    m.sendRaw({ t: 'claim', cx: 0, cy: 0 });
    const earth = await TestClient.connect('Earthling');
    await earth.waitTicks(2); // (the Moon ticks with the Earth)
    await m.sync(); // (any reply to the build or the claim came before)
    expect(m.kind(10, 10) & LOMASK).toBe(DIRT);
    expect(m.log.slice(n).map((x) => x.t)).not.toContain('built');
    expect(m.log.slice(n).some((x) => x.t === 'presence' || x.t === 'leaderboard' || x.t === 'claim')).toBe(false);
    expect(earth.welcome!.world.id ?? 'earth', 'the Earth as ever').toBe('earth');
  });

  it('its map images are at /map/moon/', async () => {
    const man = (await (await fetch(`${httpUrl()}/map/moon/manifest`)).json()) as { w: string; v: number[] };
    expect(man.w).toContain('moon');
    expect(man.v.length).toBe(Math.ceil(MOON_W / 256) * Math.ceil(MOON_H / 256));
    const png = await fetch(`${httpUrl()}/map/moon/day/1/0/0.png`);
    expect(png.status).toBe(200);
    expect(png.headers.get('content-type')).toBe('image/png');
    expect((await fetch(`${httpUrl()}/map/manifest`)).status, "and the Earth's where it was").toBe(200);
    const top = await fetch(`${httpUrl()}/map/moon/top.png`);
    expect(top.status, 'the whole Moon in one image (for the globe’s sky)').toBe(200);
    expect((await fetch(`${httpUrl()}/map/top.png`)).status, 'and the whole Earth').toBe(200);
  });

  it('only the worlds PLAY_WORLDS names are played', async () => {
    expect((await configure({})).playWorlds, 'none by default').toEqual([]);
    const earth = await TestClient.connect('Earthling');
    expect(earth.welcome!.visitor, 'the Earth is always played').toBeUndefined();
    expect(earth.welcome!.worlds).toEqual(['earth', 'moon']);
    await expect(configure({ playWorlds: ['pluto'] as never })).rejects.toThrow(/world ids/);
  });

  it('with the Moon in playWorlds (PLAY_WORLDS), it is a game of its own: a mayor there claims, builds and grows a city', async () => {
    await configure({ playWorlds: ['moon'] });
    const m = await TestClient.connect('Moon Mayor', { world: 'moon' });
    expect(m.welcome!.world).toMatchObject({ w: MOON_W, h: MOON_H, id: 'moon' });
    expect(m.welcome!.visitor, 'a player, not a visitor').toBeUndefined();
    await m.subscribe([[2, 1]]);
    await m.claim(2, 1);
    m.sendRaw({ t: 'devFunds', amount: 50_000 });
    const X = 2 * CHUNK + 8,
      Y = CHUNK + 8;
    for (let x = X; x < X + 20; x++) expect((await m.build('road', x, Y)).ok, `road at ${x}`).toBe(true);
    // homes, shops and a coal plant side by side along the road (zones and plants pass the power on)
    expect((await m.build('residential', X + 2, Y + 2)).ok).toBe(true);
    expect((await m.build('commercial', X + 5, Y + 2)).ok).toBe(true);
    expect((await m.build('coal', X + 8, Y + 3)).ok).toBe(true);
    await waitFor(() => (m.stats?.population ?? 0) > 0, 'people move in on the Moon', 30_000);
    // the Earth's mayors don't see the Moon's (a world of its own: its own mayors and ranking)
    const earth = await TestClient.connect('Earthling');
    await earth.waitTicks(1);
    expect([...earth.claims.values()].some((c) => c.ownerId === m.welcome!.player.id)).toBe(false);
    // kept in the same save: save/moon, with its own state
    await waitFor(() => fs.existsSync(path.join(server().dataDir, 'moon', 'state.json')), 'the Moon game saved', 15_000);
    await configure({ playWorlds: [] });
  });

  it("a visitor watching the Moon sees its mayor's building, and the mayor gets its tiles before the ack", async () => {
    await resetServer();
    // the visitor came while the Moon was only to be looked at; then the Moon opens and a mayor builds in view
    const v = await TestClient.connect('Watcher', { world: 'moon' });
    expect(v.welcome!.visitor).toBe(true);
    await configure({ playWorlds: ['moon'] });
    const m = await TestClient.connect('Builder', { world: 'moon' });
    expect(m.welcome!.visitor).toBeUndefined();
    await m.subscribe([[3, 2]]);
    await v.subscribe([[3, 2]]);
    await m.claim(3, 2);
    const X = 3 * CHUNK + 4,
      Y = 2 * CHUNK + 10;
    for (let x = X; x < X + 30; x++) {
      expect((await m.build('road', x, Y)).ok, `road at ${x}`).toBe(true);
      expect(m.kind(x, Y) & LOMASK, `the builder has road ${x} with its ack`).not.toBe(DIRT);
    }
    await waitFor(() => {
      for (let x = X; x < X + 30; x++) if (v.kind(x, Y) === DIRT) return false;
      return true;
    }, 'the visitor sees every road tile');
    expect(
      v.log.some((x) => x.t === 'claim' || x.t === 'presence' || x.t === 'leaderboard'),
      'still only a visitor',
    ).toBe(false);
    await configure({ playWorlds: [] });
  });
});
