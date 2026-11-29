// "Find a random free plot": the server picks a free plot at random, at least half land and outside the polar
// circles while there is one (support/fixture.ts has plenty), so a new mayor doesn't land on a sliver of coast or
// on the ice. The land counts are re-checked on the live tiles the server sends.
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, WORLD_H, chunkLandCount } from '@globalcity/shared';
import { TestClient, resetServer, waitFor } from './support/client.ts';

async function findRandom(c: TestClient): Promise<{ cx: number; cy: number } | null> {
  c.freeSpot = null;
  c.send({ t: 'findRandom' });
  const s = await waitFor(() => c.freeSpot, 'freeSpot');
  return s.cx === null || s.cy === null ? null : { cx: s.cx, cy: s.cy };
}

describe('random free plot', () => {
  let c: TestClient;
  beforeAll(async () => {
    await resetServer();
    c = await TestClient.connect('Wanderer');
  });

  it('picks free plots, half land or more, outside the polar circles, and not always the same one', async () => {
    const seen = new Set<string>();
    for (let k = 0; k < 6; k++) {
      const spot = await findRandom(c);
      expect(spot, 'a plot was found').not.toBeNull();
      const { cx, cy } = spot!;
      seen.add(`${cx},${cy}`);
      const lat = 90 - (((cy + 0.5) * CHUNK) / WORLD_H) * 180;
      expect(Math.abs(lat), `plot ${cx},${cy} is outside the polar circles`).toBeLessThan(66.56);
      await c.subscribe([[cx, cy]]);
      expect(chunkLandCount(c.chunk(cx, cy)), `plot ${cx},${cy} is at least half land`).toBeGreaterThanOrEqual((CHUNK * CHUNK) / 2);
    }
    expect(seen.size, 'six picks are not all the same plot').toBeGreaterThan(1);
  });

  it('can found a city on the plot it picks', async () => {
    const { cx, cy } = (await findRandom(c))!;
    await c.subscribe([[cx, cy]]);
    expect(await c.tryClaim(cx, cy), 'the claim goes through').toBe(true);
  });
});
