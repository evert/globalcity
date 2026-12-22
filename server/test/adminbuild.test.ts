// The admin's build (POST /admin/build): one click of a build tool for the mayor who owns the plot, free.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, CONDBIT, LHRAIL, LOMASK, RAILHPOWERV, TOOLS, ZONEBIT } from '@globalcity/shared';
import { TestClient, resetServer, server, httpUrl, settle, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

type Json = Record<string, unknown>;

describe('admin build', () => {
  let token: string;
  let c: TestClient;
  let X: number, Y: number;
  const admin = (body: unknown, withToken = true): Promise<{ status: number; body: Json }> =>
    fetch(httpUrl() + '/admin/build', {
      method: 'POST',
      headers: { ...(withToken ? { 'x-admin-token': token } : {}), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, body: r.headers.get('content-type')?.includes('json') ? ((await r.json()) as Json) : {} }));

  beforeAll(async () => {
    await resetServer();
    token = fs.readFileSync(path.join(server().dataDir, 'admin-token'), 'utf8').trim();
    c = await TestClient.connect('Owner');
    ({ x: X, y: Y } = await settle(c, [at('inland')], 8, 8));
  });

  it('needs the token, a build tool and a tile', async () => {
    expect((await admin({ tool: 'wire', x: X, y: Y }, false)).status).toBe(404);
    for (const bad of [null, {}, { tool: 'wire', x: X }, { tool: 'wire', x: X + 0.5, y: Y }, { x: X, y: Y }]) expect((await admin(bad)).status).toBe(400);
    for (const tool of ['query', 'bulldozer', 'toString', 'nope']) expect((await admin({ tool, x: X, y: Y })).body.error).toMatch(/not a build tool/);
  });

  it('only builds in a city', async () => {
    expect((await admin({ tool: 'wire', x: X + 2 * CHUNK, y: Y })).body.error).toMatch(/nobody owns/);
    expect((await admin({ tool: 'wire', x: -1, y: Y })).status).toBe(400);
  });

  it('lays a power line across a railway, seen at once', async () => {
    for (let x = X; x <= X + 4; x++) await c.build('rail', x, Y + 2);
    expect(c.kind(X + 2, Y + 2)).toBe(LHRAIL);
    const r = await admin({ tool: 'wire', x: X + 2, y: Y + 2 });
    expect(r.body).toMatchObject({ ok: true, name: 'Owner' });
    await waitFor(() => (c.tile(X + 2, Y + 2)! & LOMASK) === RAILHPOWERV, 'the crossing');
    expect(c.tile(X + 2, Y + 2)! & CONDBIT).toBeTruthy();
  });

  it('builds what the mayor cannot pay for, and charges them nothing', async () => {
    const cost = TOOLS.coal.cost;
    const [x, y] = [X + 1, Y + 5];
    for (let n = 0; n < 40 && (await c.build('coal', x, y)).ok; n++) await c.build('bulldozer', x, y);
    await c.sync();
    const before = c.stats!.funds;
    expect(before, 'too poor for a coal plant').toBeLessThan(cost + 20); // (and $1 a tile of rubble)
    expect(c.tile(x, y)! & ZONEBIT).toBeFalsy();
    expect((await admin({ tool: 'coal', x, y })).body).toMatchObject({ ok: true });
    await waitFor(() => c.tile(x, y)! & ZONEBIT, 'the plant');
    await c.sync();
    expect(c.stats!.funds).toBeGreaterThan(before - cost / 2); // (upkeep may land meanwhile)
  });

  it('keeps to the build rules', async () => {
    const r = await admin({ tool: 'wire', x: X + 2, y: Y + 2 }); // there is one already
    expect(r.status).toBe(400);
    expect(r.body.ok).toBe(false);
  });
});
