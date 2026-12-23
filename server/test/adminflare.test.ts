// A solar flare fired by hand (POST /admin/flare): the Sun fires none by itself unless the solarFlares setting is on.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import type { FlareInfo } from '@globalcity/shared';
import { TestClient, resetServer, server, httpUrl, waitFor } from './support/client.ts';

type Json = Record<string, unknown>;

describe('admin solar flare', () => {
  let token: string;
  const admin = (method: string, url: string, body?: unknown, withToken = true): Promise<{ status: number; body: Json }> =>
    fetch(httpUrl() + url, {
      method,
      headers: { ...(withToken ? { 'x-admin-token': token } : {}), 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, body: r.headers.get('content-type')?.includes('json') ? ((await r.json()) as Json) : {} }));

  beforeAll(async () => {
    await resetServer();
    token = fs.readFileSync(path.join(server().dataDir, 'admin-token'), 'utf8').trim();
  });

  it('is off by default, and needs the token and an aim', async () => {
    expect((await admin('GET', '/admin/settings')).body.solarFlares).toBe(false);
    expect((await admin('POST', '/admin/flare', { aim: 'earth' }, false)).status).toBe(404);
    expect((await admin('POST', '/admin/flare', { aim: 'venus' })).status).toBe(400);
    expect((await admin('POST', '/admin/flare', { aim: 'earth', half: 0 })).status).toBe(400);
  });

  it('fires one aimed at the Earth, a world, or a longitude, and every page hears of it', async () => {
    const a = await TestClient.connect('Watcher');
    const r = await admin('POST', '/admin/flare', { aim: 'earth', half: 20 });
    expect(r.body).toMatchObject({ ok: true, half: 20 });
    expect((r.body.hits as { world: string }[]).map((h) => h.world)).toEqual(['earth']);
    await waitFor(() => a.log.some((m) => m.t === 'flares' && (m.list as FlareInfo[]).some((f) => f.id === r.body.id)), 'the flare');
    expect(((await admin('POST', '/admin/flare', { aim: 'mars', half: 20 })).body.hits as { world: string }[]).map((h) => h.world)).toEqual(['mars']);
    expect((await admin('POST', '/admin/flare', { aim: 200.25, half: 15 })).body).toMatchObject({ ok: true, lon: 200.25 });
  });

  it('makes the storm on or coming at a world stronger, that one only', async () => {
    await resetServer();
    expect((await admin('POST', '/admin/storm', { world: 'earth', by: 2 })).status, 'no storm').toBe(400);
    const { id, hits } = (await admin('POST', '/admin/flare', { aim: 'earth', half: 20 })).body as unknown as FlareInfo;
    expect((await admin('POST', '/admin/storm', { world: 'earth', by: 2 }, false)).status).toBe(404);
    expect((await admin('POST', '/admin/storm', { world: 'moon', by: 2 })).status).toBe(400);
    expect((await admin('POST', '/admin/storm', { world: 'earth', by: 50 })).status).toBe(400);
    expect((await admin('POST', '/admin/storm', { world: 'earth', by: 2 })).body).toMatchObject({ ok: true, by: 2, start: hits[0].start, end: hits[0].end });
    const saved = JSON.parse(fs.readFileSync(path.join(server().dataDir, 'flares.json'), 'utf8')) as { flares: FlareInfo[] };
    expect(saved.flares.find((f) => f.id === id)!.hits[0].strength).toMatchObject({ by: 2 });
  });
});
