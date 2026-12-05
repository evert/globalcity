// A flood of hellos without a key can't fill the save: new mayors are rate limited per address (players.ts allowNew),
// and a refused socket is told and closed (the client tries again later). Mayors coming back are never refused.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import WebSocket from 'ws';
import { resetServer, closeAll, TestClient, waitFor, wsUrl } from './support/client.ts';

/** Say hello as a new mayor on a socket of its own: 'welcome', or the close code it was refused with. */
async function hello(name: string): Promise<'welcome' | number> {
  const ws = new WebSocket(wsUrl());
  await new Promise<void>((res, rej) => {
    ws.once('open', res);
    ws.once('error', rej);
  });
  const r = new Promise<'welcome' | number>((res) => {
    ws.on('message', (d, bin) => {
      if (!bin && JSON.parse(d.toString()).t === 'welcome') res('welcome');
    });
    ws.on('close', (code) => res(code));
  });
  ws.send(JSON.stringify({ t: 'hello', name }));
  const out = await r;
  ws.close();
  return out;
}

describe('new mayor limit', () => {
  let first: TestClient;
  beforeAll(async () => {
    await resetServer({ newMayorLimit: true });
    first = await TestClient.connect('First');
  });
  afterAll(closeAll);

  it('refuses new mayors from one address past a few, but lets mayors back in', async () => {
    const got: ('welcome' | number)[] = [];
    for (let i = 0; i < 6; i++) got.push(await hello(`Flood ${i}`));
    // 'First' took one of the five
    expect(got.slice(0, 4)).toEqual(['welcome', 'welcome', 'welcome', 'welcome']);
    expect(got.slice(4)).toEqual([1013, 1013]);
    first.close();
    await waitFor(() => first.closeCode !== null, 'closed');
    const back = await TestClient.connect('First', { resume: { id: first.id, token: first.token } });
    expect(back.id, 'the same mayor').toBe(first.id);
  });
});
