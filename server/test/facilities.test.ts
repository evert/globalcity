// Facilities (facilities.ts): a big city's residents expect a park (woods, water) and a powered elementary school near
// home (a university counts as a school; a rover test yard as a school and a park). The mayor is warned before, told when it starts, and the city's stats say how many homes have each.
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, PARK_REACH, PARKS_FROM, SCHOOL_RANGE, UNIVERSITY_SCHOOL_RANGE, copy, isParkLike } from '@globalcity/shared';
import { TestClient, resetServer, settle, textRe, waitFor } from './support/client.ts';

const news = copy.cityEvents.facilityNews;
const PARK_TEXT = news.park(PARK_REACH);
const SCHOOL_TEXT = news.poweredSchoolNearHome(SCHOOL_RANGE, UNIVERSITY_SCHOOL_RANGE);
import { at } from './support/fixture.ts';

describe('facilities', () => {
  let a: TestClient;
  let site: { cx: number; cy: number; x: number; y: number };
  // a home lot (3x3, centred here) in the middle of a dry 24x24 site with nothing green or wet around it
  const home = () => ({ x: site.x + 12, y: site.y + 12 });
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Mayor of Plainsville');
    // away from the inland plot's grove (its top-left corner)
    site = await settle(a, [at('inland')], 24, 24, { x0: 30, y0: 30, x1: 38, y1: 38 });
    a.sendRaw({ t: 'devFunds', amount: 200_000 });
    const tiles = a.chunk(site.cx, site.cy);
    const h = home();
    for (let y = h.y - PARK_REACH; y <= h.y + PARK_REACH; y++)
      for (let x = h.x - PARK_REACH; x <= h.x + PARK_REACH; x++) {
        const v = tiles[(y - site.cy * CHUNK) * CHUNK + (x - site.cx * CHUNK)];
        if (isParkLike(v)) await a.build('bulldozer', x, y); // (clear any tree: this test wants none)
      }
    expect((await a.build('residential', h.x, h.y)).ok).toBe(true);
  });

  it('says nothing to a small city', async () => {
    await a.waitTicks(2);
    expect(a.stats?.facilities).toBeUndefined();
  });

  it('warns the mayor before residents start to care', async () => {
    a.sendRaw({ t: 'devPeak', pop: PARKS_FROM - 10_000 });
    await a.toastAfter(0, textRe(news.parkSoon(PARKS_FROM, PARK_TEXT)), 10_000);
    await waitFor(() => a.stats?.facilities, 'the facilities in the stats');
    expect(a.stats!.facilities).toMatchObject({ school: 0, park: 0, schoolStrength: 0, parkStrength: 0 });
  });

  it('bites, after a grace period, once the city is big', async () => {
    const n = a.toasts.length;
    a.sendRaw({ t: 'devPeak', pop: 400_000 });
    await a.toastAfter(n, textRe(news.yourResidentsNowExpectHome(PARK_TEXT, '0%')), 10_000);
    await a.toastAfter(n, textRe(news.yourResidentsNowExpect(SCHOOL_TEXT, '0%')), 10_000);
    // a month a step on the test servers: the grace (12 game months) is over in a few seconds
    await waitFor(() => a.stats?.facilities?.schoolStrength === 1 && a.stats.facilities.parkStrength === 1, 'in full', 20_000);
  });

  it('counts a park and a powered school near the home', async () => {
    const h = home();
    expect((await a.build('park', h.x + 4, h.y)).ok).toBe(true);
    await waitFor(() => a.stats?.facilities?.park === 1, 'the park counts');
    // a school with a coal plant beside it (buildings pass power on to their neighbours)
    expect((await a.build('school', h.x, h.y - 6)).ok).toBe(true);
    expect((await a.build('coal', h.x + 3, h.y - 6)).ok).toBe(true);
    await waitFor(() => a.stats?.facilities?.school === 1, 'the powered school counts', 15_000);
  });

  it('counts a powered university as a school', async () => {
    const h = home();
    await a.build('bulldozer', h.x, h.y - 6);
    await waitFor(() => a.stats?.facilities?.school === 0, 'no school', 15_000);
    // in the school's place, beside the coal plant
    const r = await a.build('university', h.x - 2, h.y - 7);
    expect(r.ok, JSON.stringify(r.toasts)).toBe(true);
    await waitFor(() => a.stats?.facilities?.school === 1, 'the university counts', 15_000);
  });

  it('counts a rover test yard as a school and a park, without power', async () => {
    const h = home();
    await a.build('bulldozer', h.x + 4, h.y);
    await a.build('bulldozer', h.x - 2, h.y - 7);
    await waitFor(() => a.stats?.facilities?.school === 0 && a.stats?.facilities?.park === 0, 'no school, no park', 15_000);
    a.sendRaw({ t: 'devPlace', tool: 'roveryard', x: h.x + 5, y: h.y + 4 });
    await waitFor(() => a.stats?.facilities?.school === 1 && a.stats?.facilities?.park === 1, 'the yard counts as both', 15_000);
  });
});
