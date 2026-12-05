// The Moon (worlds.ts): one server holds the Earth and the Moon. A socket that says hello to the Moon is a visitor:
// it gets the Moon's size and chunks (regolith), and the Moon's map images at /map/moon/..., but no mayor, nothing
// from the Earth, and anything it asks to build or claim is ignored. With MOON_BUILD (a dev feature) the Moon is played:
// a game of its own in the same server and save, with its own mayors.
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

  it('with moonBuild on (MOON_BUILD), the Moon is a game of its own: a mayor there claims, builds and grows a city', async () => {
    await configure({ moonBuild: true });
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
    await configure({ moonBuild: false });
  });
});
