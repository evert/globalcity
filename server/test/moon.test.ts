// The Moon (worlds.ts): one server holds the Earth and the Moon. A socket that says hello to the Moon is a visitor:
// it gets the Moon's size and chunks (regolith), and the Moon's map images at /map/moon/..., but no mayor, nothing
// from the Earth, and anything it asks to build or claim is ignored, unless building there is allowed (MOON_BUILD, a
// dev feature): then it builds anything anywhere, free, and the Moon's edits are saved beside the Earth's.
import { describe, it, expect, beforeAll } from 'vitest';
import { BASE_BIOME_MASK, Biome, CHUNK, LOMASK, DIRT, ringIndex, isRoad, isZoneTile } from '@globalcity/shared';
import fs from 'node:fs';
import path from 'node:path';
import { TestClient, resetServer, sleep, TICK, httpUrl, configure, server, waitFor } from './support/client.ts';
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
    await sleep(TICK * 3);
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

  it('with moonBuild on (MOON_BUILD), a visitor builds anywhere on it, free; others watching see it; it is saved', async () => {
    await configure({ moonBuild: true });
    const b = await TestClient.connect('Builder', { world: 'moon' });
    const watcher = await TestClient.connect('Watcher', { world: 'moon' });
    expect(b.welcome!.canBuild).toBe(true);
    expect(b.welcome!.stats.unlocked, 'every tool').toContain('nuclear');
    await b.subscribe([[1, 1]]);
    await watcher.subscribe([[1, 1]]);
    const X = 70,
      Y = 70;
    for (let x = X; x < X + 6; x++) expect((await b.build('road', x, Y)).ok, `road at ${x}`).toBe(true);
    expect((await b.build('residential', X + 2, Y + 2)).ok).toBe(true);
    expect((await b.build('nuclear', X + 8, Y + 2)).ok, 'even what needs research and a milestone').toBe(true);
    await sleep(TICK * 2);
    expect(isRoad(watcher.tile(X + 3, Y)!), 'the watcher sees the road').toBe(true);
    expect(isZoneTile(watcher.tile(X + 2, Y + 2)!), 'and the zone').toBe(true);
    // kept in the save, beside the Earth's: save/moon/chunks
    await waitFor(() => fs.existsSync(path.join(server().dataDir, 'moon', 'chunks', '1_1.bin')), 'the Moon chunk saved', 15_000);
    await configure({ moonBuild: false });
  });
});
