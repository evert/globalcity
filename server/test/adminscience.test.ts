// The admin's science grant (POST /admin/science): into the world's research pool, credited to a mayor or (world: true)
// to nobody.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import type { ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, server, httpUrl, waitFor } from './support/client.ts';

type Json = Record<string, unknown>;
type ScienceMsg = Extract<ServerMsg, { t: 'science' }>;

describe('admin science grant', () => {
  let token: string;
  const admin = (body: unknown): Promise<{ status: number; body: Json }> =>
    fetch(httpUrl() + '/admin/science', {
      method: 'POST',
      headers: { 'x-admin-token': token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, body: (await r.json()) as Json }));
  const last = (c: TestClient): ScienceMsg | undefined => c.log.filter((m): m is ScienceMsg => m.t === 'science').at(-1);

  beforeAll(async () => {
    await resetServer();
    token = fs.readFileSync(path.join(server().dataDir, 'admin-token'), 'utf8').trim();
  });

  it('needs a mayor or the world', async () => {
    expect((await admin({ amount: 100 })).status).toBe(400);
    expect((await admin({ world: 'yes', amount: 100 })).status).toBe(400);
  });

  it('a world grant adds to the pool and credits nobody', async () => {
    const a = await TestClient.connect('Watcher');
    await waitFor(() => !!last(a), 'the science message');
    const before = last(a)!.pool;
    const r = await admin({ world: true, amount: 1234 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, pool: before + 1234 });
    expect(r.body.name).toBeUndefined();
    await waitFor(() => last(a)!.pool === before + 1234, 'the new pool');
    expect(last(a)!.top.some((q) => q.science === 1234)).toBe(false);
  });
});
