// The bodies a mayor has found in space (clicked: named from then on, client/src/bodiesseen.ts): kept with the mayor,
// only real bodies, and given back in the welcome on another device.
import { describe, it, expect, beforeAll } from 'vitest';
import { TestClient, resetServer } from './support/client.ts';

describe('bodies found in space', () => {
  beforeAll(async () => {
    await resetServer();
  });

  it('a new mayor has found none', async () => {
    const a = await TestClient.connect('Stargazer');
    expect(a.welcome!.bodiesSeen).toEqual([]);
  });

  it('keeps the real ones, once each, for the mayor’s next visit', async () => {
    const a = await TestClient.connect('Astronomer');
    a.sendRaw({ t: 'bodiesSeen', ids: ['mars', 'pluto', 'io', 'mars', 42, 'constructor'] });
    a.sendRaw({ t: 'bodiesSeen', ids: ['titan'] });
    await a.sync();
    const again = await TestClient.connect('Astronomer', { resume: { id: a.welcome!.player.id, token: a.welcome!.player.token } });
    expect(again.welcome!.bodiesSeen).toEqual(['mars', 'io', 'titan']);
    const moon = await TestClient.connect('Astronomer', { world: 'moon', resume: { id: a.welcome!.player.id, token: a.welcome!.player.token } });
    expect(moon.welcome!.bodiesSeen, 'whichever world they look at').toEqual(['mars', 'io', 'titan']);
  });

  it('ignores a list that isn’t one', async () => {
    const a = await TestClient.connect('Doodler');
    a.sendRaw({ t: 'bodiesSeen', ids: 'saturn' });
    await a.sync();
    const again = await TestClient.connect('Doodler', { resume: { id: a.welcome!.player.id, token: a.welcome!.player.token } });
    expect(again.welcome!.bodiesSeen).toEqual([]);
  });
});
