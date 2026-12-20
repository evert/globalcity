// The Sun's active regions and their flares (server/src/flares.ts): they fire, the next is kept to the server, all of
// it bounded over months.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { FLARE_SHOWN_MS, footOf, lonApart } from '@globalcity/shared';
import { FLARES_KEPT, REGION_MAX, Flares } from '../src/flares.ts';

const HOUR = 3_600_000;
/** Seeded dice (mulberry32). */
function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const T0 = Date.parse('2026-12-19T00:00:00Z');

describe('flares on the server', () => {
  it('fires now and then, shows only what has flashed, and stays bounded over months', () => {
    const f = new Flares(null, dice(7));
    const seen = new Set<number>();
    for (let t = T0; t < T0 + 120 * 24 * HOUR; t += 10 * 60_000) {
      if (f.tick(t)) for (const x of f.list(t)) seen.add(x.id);
      for (const x of f.list(t)) expect(x.at).toBeLessThanOrEqual(t);
      const s = f.sizes();
      expect(s.regions).toBeLessThanOrEqual(REGION_MAX);
      expect(s.flares).toBeLessThanOrEqual(FLARES_KEPT);
    }
    const flashes = seen.size;
    // (120 days: about one flare in 10 h, about one in seven aimed at the Earth)
    expect(flashes).toBeGreaterThan((120 * 24) / 30);
    expect(flashes).toBeLessThan((120 * 24) / 4);
  });

  it('aims each flare where its region is then: a region turns with the Sun', () => {
    const f = new Flares(null, dice(3));
    const lons: { at: number; lon: number; lat: number }[] = [];
    for (let t = T0; t < T0 + 30 * 24 * HOUR; t += 10 * 60_000) {
      f.tick(t);
      for (const x of f.flashed(t)) if (!lons.some((l) => l.at === x.at)) lons.push(x);
    }
    // (two flares from one region (same latitude): apart by the Sun's turn in between)
    const byLat = new Map<number, typeof lons>();
    for (const l of lons) byLat.set(l.lat, [...(byLat.get(l.lat) ?? []), l]);
    const pair = [...byLat.values()].find((v) => v.length >= 2)!;
    expect(pair).toBeDefined();
    const [a, b] = pair;
    const turned = (360 * (b.at - a.at)) / (25.38 * 24 * HOUR);
    expect(Math.abs(lonApart(b.lon - a.lon, turned))).toBeLessThan(0.1);
  });

  it('keeps itself across a restart, and fires no flares out of a long past', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flares-'));
    const file = path.join(dir, 'flares.json');
    const a = new Flares(file, dice(1));
    a.tick(T0);
    const f = a.devFire(T0, 'earth', 20);
    const b = new Flares(file, dice(2));
    expect(b.list(T0).map((x) => x.id)).toEqual([f.id]);
    // (down for a month: no storm comes out of it, the old ones gone)
    b.tick(T0 + 30 * 24 * HOUR);
    expect(b.flashed(T0 + 30 * 24 * HOUR).every((x) => x.at > T0 + 30 * 24 * HOUR - FLARE_SHOWN_MS)).toBe(true);
    fs.rmSync(dir, { recursive: true });
  });

  it('devFire aims at a world, or away from both', () => {
    const f = new Flares(null, dice(5));
    const e = f.devFire(T0, 'earth', 20);
    expect(e.hits.map((h) => h.world)).toEqual(['earth']);
    expect(Math.abs(lonApart(e.lon, footOf('earth', T0)))).toBeLessThanOrEqual(10);
    expect(f.devFire(T0, 'mars', 20).hits.map((h) => h.world)).toEqual(['mars']);
    expect(f.devFire(T0, 'none', 20).hits).toEqual([]);
    // (`ago`: flashed a while back)
    expect(f.devFire(T0, 'earth', 20, 2 * HOUR).at).toBe(T0 - 2 * HOUR);
  });

  it('fires nothing by itself while off; a flare by hand still shows, aimed at a longitude', () => {
    const f = new Flares(null, dice(7));
    for (let t = T0; t < T0 + 20 * 24 * HOUR; t += 10 * 60_000) f.tick(t, false);
    expect(f.sizes()).toMatchObject({ regions: 0, flares: 0 });
    const t1 = T0 + 20 * 24 * HOUR;
    const x = f.devFire(t1, 123.5, 25);
    expect(x.lon).toBe(123.5);
    expect(f.tick(t1, false)).toBe(true);
    expect(f.list(t1).map((y) => y.id)).toEqual([x.id]);
    // (on again: the regions come back)
    for (let t = t1; t < t1 + 20 * 24 * HOUR; t += 10 * 60_000) f.tick(t, true);
    expect(f.sizes().regions).toBeGreaterThan(0);
  });
});
