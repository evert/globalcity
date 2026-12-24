// New Year (server/src/newyear.ts): when the year begins where a city lies, which cities have fireworks and when they
// are news; and on the server, the fireworks and the news as a city's midnight strikes.
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, NEW_YEAR_AHEAD_MS, NEW_YEAR_MS, copy, lonLatToTile, tileToLonLat } from '@globalcity/shared';
import { NewYear, newYearAround, newYearAt } from '../src/newyear.ts';
import type { PlayerRecord, Players } from '../src/players.ts';
import { TestClient, configure, resetServer, settle, waitFor, ticks } from './support/client.ts';
import { at } from './support/fixture.ts';

const iso = (lat: number, lon: number, year = 2027): string => new Date(newYearAt(year, lat, lon)).toISOString().slice(0, 16);

describe('when the year begins', () => {
  it('goes by the time zone of the place, summer time and odd zones too', () => {
    expect(iso(43.7, -79.4), 'Toronto').toBe('2027-01-01T05:00');
    expect(iso(51.5, -0.1), 'London').toBe('2027-01-01T00:00');
    expect(iso(54.35, 18.6), 'Gdańsk').toBe('2026-12-31T23:00');
    expect(iso(27.7, 85.3), 'Kathmandu, 5:45 ahead').toBe('2026-12-31T18:15');
    expect(iso(-33.87, 151.2), 'Sydney, in summer time').toBe('2026-12-31T13:00');
    expect(iso(1.87, -157.4), 'Kiritimati, the first').toBe('2026-12-31T10:00');
    expect(iso(0, -140), 'out at sea').toBe('2027-01-01T09:00');
  });
  it('knows which new year is near', () => {
    const near = (s: string) => newYearAround(Date.parse(s));
    expect(near('2026-12-24T12:00Z')).toBeNull();
    expect(near('2026-12-31T09:59Z')).toBe(2027);
    expect(near('2027-01-01T12:10Z')).toBe(2027);
    expect(near('2027-01-02T00:00Z')).toBeNull();
  });
});

describe('the celebrations', () => {
  const city = (cityName: string, lat: number, lon: number, population: number): PlayerRecord => {
    const { x, y } = lonLatToTile(lon, lat);
    return {
      id: cityName,
      name: 'M',
      cityName,
      chunks: [`${Math.floor(x / CHUNK)},${Math.floor(y / CHUNK)}`],
      stats: { population },
    } as unknown as PlayerRecord;
  };
  const list = [city('Toronto', 44, -79.5, 500), city('Atlanta', 33.5, -84.4, 900), city('Berlin', 52.5, 13.4, 10), city('Empty', 44, -79.5, 0)];
  const players = { players: new Map(list.map((p) => [p.id, p])) } as unknown as Players;
  const midnight = Date.parse('2027-01-01T05:00Z');
  const names = (l: { name: string }[]) => l.map((c) => c.name).sort();

  it('are over each city with people for ten minutes from its midnight', () => {
    const ny = new NewYear(midnight);
    const on = (now: number) => names(ny.celebrations(players, now));
    expect(on(midnight - NEW_YEAR_AHEAD_MS - 1)).toEqual([]);
    expect(on(midnight - NEW_YEAR_AHEAD_MS), 'the pages hear a little ahead').toEqual(['Atlanta', 'Toronto']);
    expect(on(midnight + NEW_YEAR_MS - 1)).toEqual(['Atlanta', 'Toronto']);
    expect(on(midnight + NEW_YEAR_MS)).toEqual([]);
    expect(on(Date.parse('2026-12-31T23:01Z'))).toEqual(['Berlin']);
  });
  it('are news once, the biggest city first, and not when long over', () => {
    const ny = new NewYear(midnight - 5000);
    const struck = (now: number) => ny.struck(ny.celebrations(players, now), now).map((l) => l.map((c) => c.name));
    expect(struck(midnight - 1)).toEqual([]);
    expect(struck(midnight + 1000)).toEqual([['Atlanta', 'Toronto']]);
    expect(struck(midnight + 6000)).toEqual([]);
    const stopped = new NewYear(midnight - 5000);
    expect(stopped.struck(stopped.celebrations(players, midnight + NEW_YEAR_MS), midnight + NEW_YEAR_MS)).toEqual([]);
  });
});

describe('on the server', () => {
  let a: TestClient, b: TestClient;
  let spot: { x: number; y: number };
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Mayor-Eve', { v: 'test' });
    b = await TestClient.connect('Mayor-Other', { v: 'test' });
    const s = await settle(a, [at('inland')], 22, 12, { x0: 3, x1: 39, y0: 3, y1: 47 });
    spot = { x: s.x, y: s.y };
    await a.build('coal', s.x + 1, s.y + 1);
    for (let x = s.x + 4; x < s.x + 20; x++) await a.build('wire', x, s.y + 1);
    for (let i = 0; i < 5; i++) await a.build('residential', s.x + 5 + i * 3, s.y + 3);
    for (let x = s.x; x < s.x + 21; x++) await a.build('road', x, s.y + 5);
    await waitFor(() => (a.stats?.population ?? 0) > 0, 'people', ticks(60));
  }, 60_000);

  it('has no fireworks in the rest of the year', () => {
    expect(a.newYear).toEqual([]);
  });

  it('launches them and tells everyone as midnight strikes', async () => {
    const plot = { x: (Math.floor(spot.x / CHUNK) + 0.5) * CHUNK, y: (Math.floor(spot.y / CHUNK) + 0.5) * CHUNK };
    const { lat, lon } = tileToLonLat(plot.x, plot.y, a.welcome!.world.w, a.welcome!.world.h);
    const midnight = newYearAt(2030, lat, lon);
    await configure({ newYearSkewMs: midnight - Date.now() + 1000 });
    const name = a.stats && [...a.claims.values()].find((c) => c.ownerId === a.id)!.cityName!;
    const msg = copy.cityEvents.newYear.happyNewYearIn([name as string], 0);
    await waitFor(() => [a, b].every((c) => c.toasts.some((t) => t.msg === msg)), 'the news, to both', ticks(5));
    for (const c of [a, b]) {
      expect(c.newYear.map((q) => q.id)).toEqual([a.id]);
      expect(c.newYear[0]).toMatchObject(plot);
      expect(Math.abs(c.newYear[0].at - Date.now()), 'by the real clock').toBeLessThan(10_000);
    }
    await a.waitTicks(2);
    expect(
      a.toasts.filter((t) => t.msg === msg),
      'once',
    ).toHaveLength(1);
    const late = await TestClient.connect('Mayor-Late', { v: 'test' });
    await waitFor(() => late.newYear.length === 1, 'the fireworks, to one who comes later');
  });
});
