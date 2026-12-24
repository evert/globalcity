// A monster let loose by hand (POST /admin/monster), the only way one comes: in a named city, its mayor online.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, Disaster } from '@globalcity/shared';
import { TestClient, resetServer, server, httpUrl, sleep, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

describe('admin monster', () => {
  let token: string, a: TestClient;
  const monster = async (body: unknown, withToken = true): Promise<{ status: number; body: Record<string, unknown> }> => {
    const r = await fetch(`${httpUrl()}/admin/monster`, {
      method: 'POST',
      headers: { ...(withToken ? { 'x-admin-token': token } : {}), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? ((await r.json()) as Record<string, unknown>) : {} };
  };

  beforeAll(async () => {
    await resetServer();
    token = fs.readFileSync(path.join(server().dataDir, 'admin-token'), 'utf8').trim();
    a = await TestClient.connect('Trampled', { v: 'test' });
    const s = (await a.findFree(...at('tornado')))!;
    await a.claim(s.cx, s.cy);
    a.sendRaw({ t: 'devFunds', amount: 100_000 });
    for (let x = 20; x < 40; x++) a.send({ t: 'build', tool: 'road', x: s.cx * CHUNK + x, y: s.cy * CHUNK + 30 });
    await a.sync();
  });

  it('needs the token and a city there is', async () => {
    expect((await monster({ name: 'Trampled' }, false)).status).toBe(404);
    expect((await monster({})).status).toBe(400);
    expect((await monster({ city: 'Nowhere at all' })).status).toBe(400);
  });

  it('comes to the city named, and everyone sees it; one at a time', async () => {
    const r = await monster({ name: 'Trampled' });
    expect(r.body).toMatchObject({ ok: true, id: a.id });
    await waitFor(() => !!a.disasters?.some((d) => d.kind === Disaster.Monster && d.ownerId === a.id), 'the monster');
    expect((await monster({ name: 'Trampled' })).status).toBe(400);
  });

  it('does not come while the mayor is offline', async () => {
    const b = await TestClient.connect('Away', { v: 'test' });
    await b.close();
    let error = '';
    for (let k = 0; k < 50 && !/offline/.test(error); k++) {
      error = String((await monster({ name: 'Away' })).body.error);
      await sleep(100);
    }
    expect(error).toMatch(/offline/);
  });
});
