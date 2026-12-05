// Bad requests never take the server down: an address URL parsing rejects ("//") answers 400, an oversized socket
// message is refused (the socket closed), and the server goes on answering everyone else.
import http from 'node:http';
import { describe, it, expect, beforeAll } from 'vitest';
import WebSocket from 'ws';
import { TestClient, resetServer, server, wsUrl, sleep } from './support/client.ts';

/** A raw GET with the path exactly as given (no URL normalising on the way). */
const get = (path: string): Promise<number> =>
  new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: server().port, path }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
  });

describe('robustness', () => {
  beforeAll(async () => {
    await resetServer();
  });

  it('an address that is not one (//) answers 400, and the server lives on', async () => {
    expect(await get('//')).toBe(400);
    expect(await get('/health')).toBe(200);
  });

  it('an oversized socket message is refused; the server lives on', async () => {
    const ws = new WebSocket(wsUrl());
    await new Promise((r) => ws.once('open', r));
    const closed = new Promise<number>((r) => ws.once('close', (code) => r(code)));
    ws.send(JSON.stringify({ t: 'hello', name: 'x'.repeat(200_000) }));
    expect(await closed, 'message too big').toBe(1009);
    await sleep(100);
    const c = await TestClient.connect('Still here');
    expect(c.welcome).toBeTruthy();
    expect(await get('/health')).toBe(200);
  });
});
