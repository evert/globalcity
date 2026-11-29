// Planes fly great circles: the shortest way on the globe, which bends towards the pole on the flat map.
import { describe, it, expect } from 'vitest';
import { activeFlights, flightDuration, flightTrail, greatCircleAt, FLIGHT_SPEED, WORLD_W, WORLD_H, type AirportInfo } from '../src/index.ts';

/** Tile position of a latitude/longitude (degrees). */
const tile = (lat: number, lon: number): { x: number; y: number } => ({ x: ((lon + 180) / 360) * WORLD_W, y: ((90 - lat) / 180) * WORLD_H });
const latOf = (y: number): number => 90 - (y / WORLD_H) * 180;

describe('great-circle flights', () => {
  it('starts and ends at the airports', () => {
    const a = tile(43.7, -79.4),
      b = tile(51.5, -0.1); // Toronto to London
    const p0 = greatCircleAt(a.x, a.y, b.x, b.y, 0),
      p1 = greatCircleAt(a.x, a.y, b.x, b.y, 1);
    expect(p0.x).toBeCloseTo(a.x, 6);
    expect(p0.y).toBeCloseTo(a.y, 6);
    expect(p1.x).toBeCloseTo(b.x, 6);
    expect(p1.y).toBeCloseTo(b.y, 6);
  });

  it('bends towards the pole between two cities at the same latitude', () => {
    const a = tile(43.7, -79.4),
      b = tile(43.5, 141.0); // Toronto to Sapporo: over the Arctic
    const mid = greatCircleAt(a.x, a.y, a.x + ((b.x - a.x + WORLD_W * 1.5) % WORLD_W) - WORLD_W / 2, b.y, 0.5);
    expect(latOf(mid.y), 'halfway it is far north of both cities (about 70°N)').toBeGreaterThan(65);
    const c = tile(51.5, -0.1),
      d = tile(40.7, -74.0); // London to New York: north of the straight line
    const m2 = greatCircleAt(c.x, c.y, d.x, d.y, 0.5);
    expect(latOf(m2.y)).toBeGreaterThan(51.5);
  });

  it('crosses the date line without jumping', () => {
    const a = tile(35.7, 139.7),
      b = tile(37.6, -122.4); // Tokyo to San Francisco, east over the Pacific
    const f = { fromX: a.x, fromY: a.y, toX: a.x + (b.x + WORLD_W - a.x), toY: b.y, progress: 1 } as Parameters<typeof flightTrail>[0];
    const trail = flightTrail(f, 64);
    for (let i = 1; i < trail.length; i++) expect(Math.abs(trail[i].x - trail[i - 1].x), `step ${i}`).toBeLessThan(WORLD_W / 32);
    expect(Math.max(...trail.map((p) => latOf(p.y))), 'it arcs north over the Pacific').toBeGreaterThan(45);
  });

  it('takes as long as the distance on the globe', () => {
    const a: AirportInfo = { ...tile(0, 0), ownerId: 'a' },
      b: AirportInfo = { ...tile(0, 90), ownerId: 'b' },
      c: AirportInfo = { ...tile(80, 0), ownerId: 'c' },
      d: AirportInfo = { ...tile(80, 90), ownerId: 'd' };
    expect(flightDuration(a, b)).toBeCloseTo((WORLD_W / 4 / FLIGHT_SPEED) * 1000, 0); // a quarter of the equator
    expect(flightDuration(c, d), 'near the pole the same map distance is a short hop').toBeLessThan(flightDuration(a, b) / 4);
  });

  it('heads where the plane goes on the map', () => {
    const airports: AirportInfo[] = [
      { ...tile(43.7, -79.4), ownerId: 'a' },
      { ...tile(43.5, 141.0), ownerId: 'b' },
    ];
    let n = 0;
    for (let t = 0; t < 3_600_000; t += 20_000)
      for (const f of activeFlights(airports, t)) {
        if (f.progress < 0.05 || f.progress > 0.95) continue;
        const later = greatCircleAt(f.fromX, f.fromY, f.toX, f.toY, f.progress + 0.01);
        const here = greatCircleAt(f.fromX, f.fromY, f.toX, f.toY, f.progress);
        const dx = later.x - here.x,
          dy = later.y - here.y;
        expect((dx * f.vx + dy * f.vy) / Math.hypot(dx, dy), f.key).toBeGreaterThan(0.95);
        expect(Math.hypot(f.vx, f.vy)).toBeCloseTo(1, 6);
        n++;
      }
    expect(n).toBeGreaterThan(0);
  });
});
