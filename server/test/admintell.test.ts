// The admin's message to one mayor (POST /admin/tell): into their inbox, and a toast now if they're on, else once on
// their next visit.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { TestClient, resetServer, server, httpUrl, settle, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

type Json = Record<string, unknown>;

describe('admin message to a mayor', () => {
  let token: string;
  const admin = (body: unknown, withToken = true): Promise<{ status: number; body: Json }> =>
    fetch(httpUrl() + '/admin/tell', {
      method: 'POST',
      headers: { ...(withToken ? { 'x-admin-token': token } : {}), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, body: r.headers.get('content-type')?.includes('json') ? ((await r.json()) as Json) : {} }));

  beforeAll(async () => {
    await resetServer();
    token = fs.readFileSync(path.join(server().dataDir, 'admin-token'), 'utf8').trim();
  });

  it('needs the token, a message and exactly one mayor', async () => {
    expect((await admin({ name: 'Nobody', msg: 'hi' }, false)).status).toBe(404);
    expect((await admin({ name: 'Nobody' })).status).toBe(400);
    expect((await admin({ msg: 'hi' })).status).toBe(400);
    expect((await admin({ name: 'Nobody', msg: 'x'.repeat(501) })).status).toBe(400);
    expect((await admin({ name: 'Nobody', msg: 'hi' })).body.error).toMatch(/found 0/);
  });

  it('a mayor who is on gets it now, in a toast and the inbox', async () => {
    const a = await TestClient.connect('Online');
    const r = await admin({ name: 'Online', msg: 'Tip one' });
    expect(r.body).toMatchObject({ ok: true, name: 'Online', shown: true });
    await waitFor(() => a.toasts.some((t) => t.msg === 'Tip one' && t.kind === 'info'), 'the toast');
    const again = await TestClient.connect('Online', { resume: { id: a.welcome!.player.id, token: a.welcome!.player.token } });
    await again.waitTicks(1);
    expect(
      again.toasts.some((t) => t.msg === 'Tip one'),
      'not again on the next visit',
    ).toBe(false);
  });

  it('a mayor who is away gets it on their next visit, once, found by city', async () => {
    const b = await TestClient.connect('Away');
    await settle(b, [at('inland')], 8, 8);
    b.sendRaw({ t: 'renameCity', name: 'Smogville' });
    await waitFor(() => b.welcome !== null, 'welcome');
    const resume = { id: b.welcome!.player.id, token: b.welcome!.player.token };
    await b.waitTicks(1);
    await b.close();
    const r = await admin({ city: 'smogville', msg: 'Tip two' });
    expect(r.body).toMatchObject({ ok: true, name: 'Away', cityName: 'Smogville', shown: false });
    const back = await TestClient.connect('Away', { resume });
    await waitFor(() => back.toasts.some((t) => t.msg === 'Tip two' && t.kind === 'info'), 'the toast on the next visit');
    const later = await TestClient.connect('Away', { resume });
    await later.waitTicks(1);
    expect(
      later.toasts.some((t) => t.msg === 'Tip two'),
      'only once',
    ).toBe(false);
  });
});
