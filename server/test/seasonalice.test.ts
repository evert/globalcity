// Seasonal ice (ice.bin): water freezes and thaws with the month. The fixture's winter lake is frozen from December
// to March: an offshore wind farm, which needs open water, goes on it in July, is refused in January, and goes on it
// again in April; the lake's tiles look frozen in January (the chunk comes again when the month turns).
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, LOMASK, OFFSHORE, describeLook } from '@globalcity/shared';
import { TestClient, resetServer, configure, waitFor, ticks } from './support/client.ts';
import { site } from './support/fixture.ts';

describe('seasonal ice', () => {
  let c: TestClient;
  const { cx, cy } = site('winterLake');
  const X = cx * CHUNK + 16,
    Y = cy * CHUNK + 16; // the lake's top-left corner
  const toasts = (r: { toasts: { kind: string; msg: string }[] }): string => r.toasts.map((t) => `${t.kind}: ${t.msg}`).join(' | ');
  const frozenLook = (x: number, y: number): boolean => {
    const d = describeLook(c.look(x, y));
    return d.kind === 'ice' || (d.kind === 'skin' && d.frozen);
  };

  beforeAll(async () => {
    await resetServer({ seasonMonth: 7 });
    c = await TestClient.connect('Mayor-Ice', { v: 'test' });
    await c.claim(cx, cy);
    await c.subscribe([[cx, cy]]);
    c.sendRaw({ t: 'devFunds', amount: 100000 });
    c.sendRaw({ t: 'devScience', amount: 1e9 }); // every power plant researched (science.test.ts covers research)
    c.sendRaw({ t: 'devPeak', pop: 1500000 }); // offshore wind unlocks at 300,000
    // July comes on the next tick, and the chunk again
    await waitFor(() => !frozenLook(X + 10, Y + 10), 'the lake open in July', ticks(3)).catch(() => undefined); // (checked below)
  });

  it('open water in July: an offshore wind farm goes on the lake', async () => {
    expect(frozenLook(X + 10, Y + 10)).toBe(false);
    const r = await c.build('offshore', X + 3, Y + 3);
    expect(c.kind(X + 3, Y + 3) & LOMASK, toasts(r)).toBe(OFFSHORE);
  });

  it('frozen in January: the lake looks frozen and a second farm is refused', async () => {
    await configure({ seasonMonth: 1 });
    // the month turns on the next tick, and the chunk comes again
    await waitFor(() => frozenLook(X + 20, Y + 10), 'the lake frozen', ticks(3)).catch(() => undefined); // (checked below)
    expect(frozenLook(X + 20, Y + 10)).toBe(true);
    const r = await c.build('offshore', X + 13, Y + 3);
    expect(toasts(r)).toMatch(/open water, not ice/);
  });

  it('thawed in April: it goes on again', async () => {
    await configure({ seasonMonth: 4 });
    await waitFor(() => !frozenLook(X + 20, Y + 10), 'the lake thawed', ticks(3)).catch(() => undefined);
    expect(frozenLook(X + 20, Y + 10)).toBe(false);
    const r = await c.build('offshore', X + 13, Y + 3);
    expect(c.kind(X + 13, Y + 3) & LOMASK, toasts(r)).toBe(OFFSHORE);
  });
});
