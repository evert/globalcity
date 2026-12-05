// The releaseIdleCities setting (settings.ts): with it off, a small city whose mayor is away is not released (nor
// would an idle one be); it is kept in settings.json; turned back on, the release happens as usual.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { CHUNK } from '@globalcity/shared';
import { TestClient, resetServer, server, httpUrl } from './support/client.ts';
import { at } from './support/fixture.ts';

const WAIT = 3000;
type Json = Record<string, unknown>;

describe('releaseIdleCities setting', () => {
  let token: string;
  const admin = (method: string, p: string, body?: unknown): Promise<{ status: number; body: Json }> =>
    fetch(httpUrl() + p, {
      method,
      headers: { 'x-admin-token': token, 'content-type': 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }).then(async (r) => ({ status: r.status, body: (await r.json()) as Json }));

  beforeAll(async () => {
    await resetServer({ smallCityReleaseMs: WAIT });
    token = fs.readFileSync(path.join(server().dataDir, 'admin-token'), 'utf8').trim();
  });
  afterAll(async () => {
    await admin('POST', '/admin/settings', { releaseIdleCities: true }); // the other tests expect the default
  });

  it('is on by default, and the admin can turn it off (kept in settings.json)', async () => {
    expect((await admin('GET', '/admin/settings')).body.releaseIdleCities).toBe(true);
    expect((await admin('POST', '/admin/settings', { releaseIdleCities: 'no' })).status, 'true or false only').toBe(400);
    expect((await admin('POST', '/admin/settings', { nonsense: true })).status, 'an unknown setting').toBe(400);
    expect((await admin('POST', '/admin/settings', { releaseIdleCities: false })).body.releaseIdleCities).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(server().dataDir, 'settings.json'), 'utf8')).releaseIdleCities).toBe(false);
    expect((await fetch(httpUrl() + '/admin/settings')).status, 'the settings need the token').toBe(404);
  });

  it('tells the clients, so the map shows idle and abandoned cities only while releases are on', async () => {
    const V = await TestClient.connect('Viewer');
    const settingsMsgs = () => V.log.filter((m) => m.t === 'settings') as { releaseIdleCities: boolean }[];
    const welcome = V.log.find((m) => m.t === 'welcome') as { releaseIdleCities?: boolean } | undefined;
    expect(welcome?.releaseIdleCities, 'the welcome says off (the previous test turned it off)').toBe(false);
    // (the broadcast goes out before the admin's reply; the round trip brings it in)
    await admin('POST', '/admin/settings', { releaseIdleCities: true });
    await V.sync();
    expect(settingsMsgs().at(-1)?.releaseIdleCities).toBe(true);
    await admin('POST', '/admin/settings', { releaseIdleCities: false });
    await V.sync();
    expect(settingsMsgs().at(-1)?.releaseIdleCities).toBe(false);
    await V.close();
  });

  it('keeps a small city whose mayor left while it is off, and releases it once it is on again', async () => {
    const W = await TestClient.connect('Watcher'),
      S = await TestClient.connect('Small');
    const s = (await S.findFree(...at('inland')))!;
    await S.claim(s.cx, s.cy);
    for (let k = 0; k < 3; k++) expect((await S.build('road', s.cx * CHUNK + 10 + k, s.cy * CHUNK + 10)).ok).toBe(true);
    await S.close();
    const key = `${s.cx},${s.cy}`;
    // the wait, then 8 ticks on the server to release it in
    for (const t0 = Date.now(); Date.now() - t0 < WAIT;) {
      W.send({ t: 'ping' });
      await W.waitTicks(0);
    }
    for (let k = 0; k < 8; k++) {
      W.send({ t: 'ping' });
      await W.waitTicks(0);
    }
    expect(W.unclaims, 'not released with the setting off').not.toContain(key);
    expect((await admin('POST', '/admin/settings', { releaseIdleCities: true })).body.releaseIdleCities).toBe(true);
    for (let k = 0; k < 8 && !W.unclaims.includes(key); k++) {
      W.send({ t: 'ping' });
      await W.waitTicks(0);
    }
    expect(W.unclaims, 'released once it is on').toContain(key);
    await W.close();
  });
});
