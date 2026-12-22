// The discoveries (discover.ts): a world found in the Earth's sky, by going to its page or flying to it there. Its page
// says hello with the Earth mayor's identity; the Earth's server credits the hidden milestone once, tells that page, and tells everyone else.
import { describe, it, expect, beforeAll } from 'vitest';
import { copy, milestonePercent, MILESTONE_TOTAL, techById } from '@globalcity/shared';
import { TestClient, resetServer, waitFor, settle, textRe, ticks } from './support/client.ts';
import { at } from './support/fixture.ts';

describe('discovering the Moon', () => {
  let a: TestClient, b: TestClient;
  const creds = () => ({ id: a.welcome!.player.id, token: a.welcome!.player.token });
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Explorer');
    b = await TestClient.connect('Bystander');
  });

  it('a stranger’s identity counts for nothing', async () => {
    const m = await TestClient.connect('Impostor', { world: 'moon', earth: { id: a.welcome!.player.id, token: 'wrong' } });
    await m.sync();
    expect(m.hasToast(/Milestone/)).toBe(false);
    expect(a.stats?.unlocked ?? []).not.toContain('discover_moon');
  });

  it('the first visit: the milestone, told on the Moon page and to everyone else; the tidal plant unlocked', async () => {
    const nb = b.toasts.length,
      na = a.toasts.length;
    const m = await TestClient.connect('Explorer on the Moon', { world: 'moon', earth: creds() });
    await m.toastAfter(0, /success: 🌙 You discovered the Moon! You can build a tidal power plant now/);
    await b.toastAfter(nb, /discovered the Moon/);
    await waitFor(() => a.stats?.unlocked?.includes('discover_moon'), 'the Earth mayor has it');
    await a.sync();
    expect(a.hasToast(/discovered the Moon/, na), 'the discoverer is told on the page they went to, not twice').toBe(false);
    // (buried power lines: a secret till researched, not counted)
    expect(milestonePercent(a.stats!.unlocked!, 0)).toBe(Math.round(100 / (MILESTONE_TOTAL - 1)));
  });

  it('its tidal plant goes on the coast and feeds the grid from the tides', async () => {
    // the west coast plot: open sea in its first 24 columns, land after
    const site = await settle(a, [at('coast')], 4, 3, { x0: 24, x1: 24, y0: 20, y1: 30 });
    a.sendRaw({ t: 'devFunds', amount: 100000 });
    await a.sync();
    expect((await a.build('tidal', site.x + 30, site.y + 1)).toasts.map((t) => t.msg).join(), 'inland').toMatch(/on the coast/);
    expect((await a.build('tidal', site.x + 1, site.y + 1)).ok).toBe(true);
    const src = await waitFor(() => a.stats?.powerSources?.find((x) => x.kind === 'tidal'), 'a tidal source');
    expect(src).toMatchObject({ count: 1, max: 500 });
    expect(src.mw).toBeGreaterThanOrEqual(0);
    expect(src.mw).toBeLessThanOrEqual(500);
  });

  it('only the first time', async () => {
    const nb = b.toasts.length;
    const m = await TestClient.connect('Explorer again', { world: 'moon', earth: creds() });
    await m.sync();
    await b.sync();
    expect(m.hasToast(/Milestone/)).toBe(false);
    expect(b.hasToast(/discovered/, nb)).toBe(false);
  });

  it('a world this server doesn’t have can’t be discovered (no Mars on test servers)', async () => {
    const nb = b.toasts.length;
    const m = await TestClient.connect('Explorer on Mars', { world: 'mars', earth: creds() });
    await m.sync();
    await b.sync();
    expect(b.hasToast(/discovered Mars/, nb)).toBe(false);
    expect(a.stats?.unlocked).not.toContain('discover_mars');
  });
});

// Flying to a world in the Earth's sky (globe.ts: a double-click names it, bodiesseen.ts) discovers it just the same.
describe('discovering a world in the Earth’s sky', () => {
  let a: TestClient, b: TestClient;
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Stargazer');
    b = await TestClient.connect('Neighbour');
  });

  it('a world found there is discovered: the milestone, told to its finder and to everyone else', async () => {
    const na = a.toasts.length,
      nb = b.toasts.length;
    a.sendRaw({ t: 'bodiesSeen', ids: ['mars', 'io'] });
    await a.toastAfter(na, /success: 🔴 You discovered Mars!$/);
    await b.toastAfter(nb, /discovered Mars/);
    await waitFor(() => a.stats?.unlocked?.includes('discover_mars'), 'the milestone in the stats');
    expect(a.hasToast(/Milestone/, na + 1), 'once, and not for a moon of Jupiter').toBe(false);
  });

  it('only the first time', async () => {
    const na = a.toasts.length;
    a.sendRaw({ t: 'bodiesSeen', ids: ['mars'] });
    await a.sync();
    expect(a.hasToast(/Milestone/, na)).toBe(false);
  });

  it('comes back with it, and isn’t told again', async () => {
    const back = await TestClient.connect('Stargazer', { resume: { id: a.welcome!.player.id, token: a.welcome!.player.token } });
    await back.sync();
    expect(back.welcome!.stats.unlocked).toContain('discover_mars');
    expect(back.hasToast(/Milestone/)).toBe(false);
  });
});

// The spaceport comes with the Moon (since Dec 13 2026), still with its research and its 600,000 people; Mars brings
// nothing for now. The discovery's news leaves the spaceport out until the world has researched space missions.
describe('the spaceport comes with the Moon, not Mars', () => {
  let a: TestClient, b: TestClient;
  let site: { x: number; y: number };
  const ready = async (c: TestClient) => {
    const site = await settle(c, [at('inland')], 9, 12);
    c.sendRaw({ t: 'devFunds', amount: 5_000_000 });
    c.sendRaw({ t: 'devPeak', pop: 600_000 });
    await c.sync();
    return site;
  };
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Moonwatcher');
    b = await TestClient.connect('Marswatcher');
  });

  it('before space missions, the Moon’s news names the tidal plant only', async () => {
    const n = a.toasts.length;
    a.sendRaw({ t: 'bodiesSeen', ids: ['moon'] });
    await a.toastAfter(n, /You discovered the Moon! You can build a tidal power plant now/);
    expect(a.toastText(n)).not.toMatch(/spaceport/);
  });

  it('Mars unlocks no building', async () => {
    a.sendRaw({ t: 'devScience', amount: techById('spaceflight')!.cost });
    await waitFor(() => [...b.log].reverse().find((x) => x.t === 'science' && x.pool >= techById('spaceflight')!.cost), 'researched', 20_000);
    const n = b.toasts.length;
    b.sendRaw({ t: 'bodiesSeen', ids: ['mars'] });
    await b.toastAfter(n, /You discovered Mars!$/);
    expect(b.toastText(n)).not.toMatch(/unlocks/);
    const site = await ready(b);
    const r = await b.build('spaceport', site.x + 1, site.y + 1);
    expect(r.ok).toBe(false);
    expect(r.toasts.map((t) => t.msg).join()).toMatch(/spaceport unlocks when you discover the Moon/);
  });

  it('the Moon does: the spaceport, with its research and population', async () => {
    const na = a.toasts.length;
    site = await ready(a);
    expect((await a.build('residential', site.x + 1, site.y + 10)).ok, 'a zone: a city that is simulated').toBe(true);
    // (the Moon came first: the spaceport is news when its 600,000 people come)
    const news = copy.cityEvents.cityStep.people(600_000, copy.discoveries.discoveries.discover_moon.news.spaceport);
    await a.toastAfter(na, textRe(news), ticks(3));
    expect((await a.build('spaceport', site.x + 1, site.y + 1)).ok).toBe(true);
    const n = b.toasts.length;
    b.sendRaw({ t: 'bodiesSeen', ids: ['moon'] });
    await b.toastAfter(n, /You can build a tidal power plant and a spaceport now/);
  });

  it('a fire never catches on it', async () => {
    const n = a.toasts.length;
    a.sendRaw({ t: 'devIgnite', x: site.x + 4, y: site.y + 4 });
    await a.toastAfter(n, /not burnable/);
    expect((await a.query(site.x + 1, site.y + 1)).name).toMatch(/spaceport/i);
  });
});
