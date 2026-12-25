// Who is playing now ('onlineMayors'): every mayor connected, once, with the world they look at.
import { describe, it, expect, beforeAll } from 'vitest';
import type { OnlineMayor, ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, waitFor } from './support/client.ts';

async function ask(c: TestClient): Promise<OnlineMayor[]> {
  const n = c.log.length;
  c.send({ t: 'onlineMayors' });
  return (await waitFor(() => c.log.slice(n).find((m): m is Extract<ServerMsg, { t: 'onlineMayors' }> => m.t === 'onlineMayors'), 'the list')).mayors;
}
const worlds = async (c: TestClient): Promise<Record<string, string>> => Object.fromEntries((await ask(c)).map((m) => [m.name, m.world]));

describe('the mayors online', () => {
  let a: TestClient, b: TestClient;
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Ann');
    b = await TestClient.connect('Bob');
  });

  it('lists each with their world, which follows them', async () => {
    expect(await worlds(a)).toEqual({ Ann: 'earth', Bob: 'earth' });
    b.send({ t: 'watch', world: 'moon' });
    await b.sync();
    expect(await worlds(a)).toEqual({ Ann: 'earth', Bob: 'moon' });
  });

  it('lists a mayor with two tabs once, where they moved last', async () => {
    const { id, token } = b.welcome!.player;
    const tab = await TestClient.connect('Bob', { resume: { id, token } });
    tab.send({ t: 'view', x: 5, y: 5, zoom: 1 });
    await tab.sync();
    await new Promise((r) => setTimeout(r, 20));
    b.send({ t: 'view', x: 5, y: 5, zoom: 1 });
    await b.sync();
    expect(await ask(a)).toHaveLength(2);
    expect((await worlds(a)).Bob).toBe('moon');
    await new Promise((r) => setTimeout(r, 300));
    tab.send({ t: 'view', x: 6, y: 5, zoom: 1 });
    await tab.sync();
    expect((await worlds(a)).Bob).toBe('earth');
    tab.close();
  });

  it('drops who left', async () => {
    b.close();
    await waitFor(async () => (await ask(a)).length === 1, 'Bob gone');
  });
});
