// A sinkhole opened by hand (POST /admin/sinkhole) in a named city, its mayor online. (What it swallows: sinkhole.test.ts.)
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { TestClient, resetServer, server, httpUrl, sleep } from './support/client.ts';
import { at } from './support/fixture.ts';

describe('admin sinkhole', () => {
  let token: string;
  const sinkhole = async (body: unknown, withToken = true): Promise<{ status: number; error: string }> => {
    const r = await fetch(`${httpUrl()}/admin/sinkhole`, {
      method: 'POST',
      headers: { ...(withToken ? { 'x-admin-token': token } : {}), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = r.headers.get('content-type')?.includes('json') ? ((await r.json()) as { error?: string }) : {};
    return { status: r.status, error: j.error ?? '' };
  };

  beforeAll(async () => {
    await resetServer();
    token = fs.readFileSync(path.join(server().dataDir, 'admin-token'), 'utf8').trim();
  });

  it('needs the token and a city there is', async () => {
    expect((await sinkhole({ name: 'Nobody' }, false)).status).toBe(404);
    expect((await sinkhole({})).status).toBe(400);
    expect((await sinkhole({ city: 'Nowhere at all' })).status).toBe(400);
  });

  it('needs dense homes or shops', async () => {
    const a = await TestClient.connect('Hamlet', { v: 'test' });
    const s = (await a.findFree(...at('tornado')))!;
    await a.claim(s.cx, s.cy);
    expect(await sinkhole({ name: 'Hamlet' })).toEqual({ status: 400, error: 'no dense homes or shops there' });
  });

  it('does not open while the mayor is offline', async () => {
    const b = await TestClient.connect('Away', { v: 'test' });
    await b.close();
    let error = '';
    for (let k = 0; k < 50 && !/offline/.test(error); k++) {
      error = (await sinkhole({ name: 'Away' })).error;
      await sleep(100);
    }
    expect(error).toMatch(/offline/);
  });
});
