// The admin's city reset (POST /admin/reset-city): graffiti and the like. Every plot of the city goes back to the
// untouched landscape, live for everyone watching, its custom buildings gone; the plots are released and the mayor
// starts over as after abandoning (kept off those plots for a while).
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { TestClient, resetServer, server, httpUrl, settle, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

type Json = Record<string, unknown>;

describe('admin city reset', () => {
  let token: string;
  let a: TestClient, watcher: TestClient;
  let site: { cx: number; cy: number; x: number; y: number };
  let pristine: Uint32Array;
  const admin = (p: string, body: unknown, withToken = true): Promise<{ status: number; body: Json }> =>
    fetch(httpUrl() + p, {
      method: 'POST',
      headers: { ...(withToken ? { 'x-admin-token': token } : {}), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, body: r.headers.get('content-type')?.includes('json') ? ((await r.json()) as Json) : {} }));

  beforeAll(async () => {
    await resetServer();
    token = fs.readFileSync(path.join(server().dataDir, 'admin-token'), 'utf8').trim();
    a = await TestClient.connect('Tagger');
    watcher = await TestClient.connect('Watcher');
    site = await settle(a, [at('inland')], 18, 12, { claim: false });
    pristine = a.chunk(site.cx, site.cy).slice();
    await a.claim(site.cx, site.cy);
    a.sendRaw({ t: 'renameCity', name: 'Scribbletown' });
    a.sendRaw({ t: 'devFunds', amount: 100_000 });
    for (let x = site.x; x < site.x + 12; x++) await a.build('road', x, site.y + 2); // the "graffiti"
    expect((await a.build('bigpark', site.x + 2, site.y + 5)).ok, 'a custom building').toBe(true);
    await watcher.subscribe([[site.cx, site.cy]]);
    expect(watcher.chunk(site.cx, site.cy)).not.toEqual(pristine);
  });

  it('needs the token and exactly one city', async () => {
    expect((await admin('/admin/reset-city', { city: 'Scribbletown' }, false)).status).toBe(404);
    expect((await admin('/admin/reset-city', {})).status).toBe(400);
    expect((await admin('/admin/reset-city', { city: 'Nowhere' })).body.error).toMatch(/found 0/);
  });

  it('puts the plot back as it was, for everyone, and starts the mayor over', async () => {
    const r = await admin('/admin/reset-city', { city: 'scribbletown' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, name: 'Tagger', cityName: 'Scribbletown', plots: 1 });
    expect(r.body.tiles).toBeGreaterThan(12);
    await waitFor(() => watcher.unclaims.length > 0, 'the plot released');
    await watcher.waitTicks(1);
    expect(watcher.chunk(site.cx, site.cy)).toEqual(pristine);
    expect(watcher.buildings?.some((b) => b.x >= site.x && b.x < site.x + 18 && b.y >= site.y && b.y < site.y + 12) ?? false, 'the park is gone').toBe(false);
    await a.toastAfter(0, /cleared Scribbletown/);
    await waitFor(() => a.welcome?.claims.every((c) => c.ownerId !== a.welcome!.player.id), 'a fresh start: no plots');
    // kept off the plot for a while, as after abandoning
    const again = await a.build('road', site.x, site.y);
    expect(again.ok).toBe(false);
  });
});
