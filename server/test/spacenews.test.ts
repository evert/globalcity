// Space stays a secret: the breakthrough news of Space missions and the techs after it goes only to mayors whose city
// has discovered the Moon (which unlocks the spaceport) or has a spaceport. Other news goes to everyone.
import { describe, it, expect, beforeAll } from 'vitest';
import { TECHS, isSpaceTech, techById } from '@globalcity/shared';
import { TestClient, resetServer, waitFor } from './support/client.ts';

describe('space news is a secret', () => {
  let a: TestClient, b: TestClient, away: { id: string; token: string };
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Moonwatcher');
    b = await TestClient.connect('Groundling');
    const c = await TestClient.connect('Traveller');
    away = { id: c.welcome!.player.id, token: c.welcome!.player.token };
    await c.close();
  });

  it('the space techs are Space missions and the ones kept secret till it is in', () => {
    const i = TECHS.findIndex((t) => t.id === 'spaceflight');
    expect(TECHS.filter(isSpaceTech)).toEqual(TECHS.slice(i).filter((t) => t.id === 'spaceflight' || t.hiddenUntil === 'spaceflight'));
    expect(isSpaceTech(techById('offshore')!)).toBe(false);
    expect(isSpaceTech(techById('buried')!)).toBe(false);
  });

  it('only the mayor who found the Moon hears of space missions; both hear of the rest', async () => {
    const n = a.toasts.length;
    a.sendRaw({ t: 'bodiesSeen', ids: ['moon'] });
    await a.toastAfter(n, /You discovered the Moon!/);
    const na = a.toasts.length,
      nb = b.toasts.length;
    // (a tick first: the first after a reset takes the pool as it finds it, no news)
    const ticks = a.log.filter((m) => m.t === 'time').length;
    await waitFor(() => a.log.filter((m) => m.t === 'time').length > ticks, 'a tick', 20_000);
    const cost = techById('weathersat')!.cost;
    a.sendRaw({ t: 'devScience', amount: cost });
    for (const c of [a, b]) await waitFor(() => [...c.log].reverse().find((x) => x.t === 'science' && x.pool >= cost), 'researched', 20_000);
    await a.toastAfter(na, /New research: Space missions!/, 20_000);
    await a.toastAfter(na, /New research: Weather satellites!/, 20_000);
    await b.sync();
    expect(b.hasToast(/New research: Offshore wind!/, nb), 'other news for everyone').toBe(true);
    expect(b.hasToast(/Space missions|Weather satellites|[Ss]paceport/, nb), 'nothing of space').toBe(false);
  });

  it('Heat-proof electronics is news without a word of Venus, in the inbox too', async () => {
    const na = a.toasts.length,
      nb = b.toasts.length;
    a.sendRaw({ t: 'devScience', amount: techById('heatproof')!.cost });
    await a.toastAfter(na, /New research: Heat-proof electronics! Electronics can now work at 460 °C\.$/, 20_000);
    await b.sync();
    expect(b.hasToast(/Heat-proof/, nb)).toBe(false);
    for (const c of [a, b]) expect(JSON.stringify(c.log.filter((m) => m.t === 'toast' || m.t === 'inbox'))).not.toMatch(/Venus/);
  });

  it('nor when they come back after being away', async () => {
    const back = await TestClient.connect('Traveller', { resume: away });
    await back.sync();
    expect(back.hasToast(/New research: Offshore wind!/)).toBe(true);
    expect(back.hasToast(/Space missions|Weather satellites/)).toBe(false);
  });
});
