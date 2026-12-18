// Smog and new cities: below SMOG_FROM_PEAK a city's homes grow tall even beside a coal plant; from it on, heavy
// smog keeps them low.
import { describe, it, expect, beforeAll } from 'vitest';
import { FREEZ, HOSPITALBASE, LOMASK, RZB, SMOG_FROM_PEAK } from '@globalcity/shared';
import { TestClient, resetServer, settle, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

/** A coal plant with two homes beside it (both in heavy smog), and a road within reach. Few enough people that the
 *  city's demand for homes stays up without jobs. */
async function town(c: TestClient): Promise<{ x: number; y: number }[]> {
  const s = await settle(c, [at('inland')], 14, 10, { x0: 20, y0: 20 });
  c.sendRaw({ t: 'devFunds', amount: 100_000 });
  expect((await c.build('coal', s.x + 6, s.y + 6)).ok).toBe(true);
  const homes = [
    { x: s.x + 3, y: s.y + 6 },
    { x: s.x + 10, y: s.y + 6 },
  ];
  for (const h of homes) expect((await c.build('residential', h.x, h.y)).ok).toBe(true);
  for (let x = s.x + 1; x <= s.x + 12; x++) expect((await c.build('road', x, s.y + 3)).ok).toBe(true);
  return homes;
}

/** A home lot's density: -1 still houses, 0..3 a building (a hospital or church only comes past 0). */
function density(c: TestClient, h: { x: number; y: number }): number {
  const id = c.tile(h.x, h.y)! & LOMASK;
  if (id === FREEZ) return -1;
  if (id >= HOSPITALBASE) return 1;
  return Math.floor((id - RZB) / 9) % 4;
}

describe('smog in a new city', () => {
  let small: TestClient, big: TestClient;
  let smallHomes: { x: number; y: number }[], bigHomes: { x: number; y: number }[];

  beforeAll(async () => {
    await resetServer();
    small = await TestClient.connect('Mayor of Smallton');
    big = await TestClient.connect('Mayor of Bigton');
    big.sendRaw({ t: 'devPeak', pop: SMOG_FROM_PEAK });
    smallHomes = await town(small);
    bigHomes = await town(big);
  });

  it('lets homes beside a coal plant grow tall below the peak, and keeps them low from it on', { timeout: 130_000 }, async () => {
    await waitFor(
      () => smallHomes.some((h) => density(small, h) >= 1) && bigHomes.every((h) => density(big, h) >= 0),
      'a small-city home past the first step, both big-city lots a building',
      100_000,
    );
    // long enough for unsmogged homes to grow a step, most likely
    await big.waitTicks(20);
    expect(bigHomes.map((h) => density(big, h))).toEqual([0, 0]);
  });
});
