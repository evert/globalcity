// Santa's sleigh: the server publishes the Christmas trees (the stops) only in December, one per city, and only once
// at least 4 cities have one.
import { describe, it, expect, beforeAll } from 'vitest';
import type { SantaTree } from '@globalcity/shared';
import { TestClient, resetServer, settle, sleep, waitFor, TICK } from './support/client.ts';
import { at } from './support/fixture.ts';

for (const month of [12, 11]) {
  describe(`Santa's stops (month ${month})`, () => {
    let c: TestClient;
    let X: number, Y: number;
    const trees = (): SantaTree[] => c.santa[c.santa.length - 1].trees;
    beforeAll(async () => {
      await resetServer({ seasonMonth: month });
      c = await TestClient.connect('Mayor-Santa', { v: 'test' });
    });

    it('has no stops before there are trees', async () => {
      await waitFor(() => c.santa.length > 0, 'santa on welcome');
      expect(trees()).toEqual([]);
    });

    /** A mayor with a city of their own and `n` Christmas trees in it; returns the top of the first. */
    const cityWithTrees = async (name: string, n: number): Promise<SantaTree> => {
      const m = name === 'Mayor-Santa' ? c : await TestClient.connect(name, { v: 'test' });
      const site = await settle(m, [at('inland'), at('east')], 16, 6, { x0: 2, x1: 39, y0: 2, y1: 49 });
      m.sendRaw({ t: 'devFunds', amount: 100000 });
      await sleep(200);
      for (let k = 0; k < n; k++) {
        m.sendRaw({ t: 'devPlace', tool: 'christmastree', x: site.x + 1 + k * 3, y: site.y + 1 });
        await sleep(150);
      }
      return { x: site.x + 1, y: site.y };
    };
    let first: SantaTree;

    it('needs trees in at least 4 cities: one city with three trees is not enough', async () => {
      first = await cityWithTrees('Mayor-Santa', 3);
      await sleep(TICK * 3);
      expect(c.stats!.inSeason?.includes('christmastree') ?? false, 'in season').toBe(month === 12);
      expect(trees(), 'one city with 3 trees: no Santa').toEqual([]);
    });

    it(month === 12 ? 'flies to one tree in each of 4 cities in December' : 'does not fly outside December', async () => {
      for (const name of ['Mayor-Rudolph', 'Mayor-Dasher', 'Mayor-Vixen']) await cityWithTrees(name, 1);
      await sleep(TICK * 3);
      if (month === 12) {
        expect(trees(), '4 cities in December: Santa stops once in each').toHaveLength(4);
        expect(trees(), "a stop is the top of a tree (footprint x+1, top row), a city's first").toContainEqual(first);
      } else expect(trees(), 'outside December there is no Santa').toEqual([]);
    });
  });
}
