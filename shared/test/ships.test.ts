// Ships (ships.ts): sailings are dealt per city, not per harbour.
import { describe, it, expect } from 'vitest';
import { activeVoyages, shipPeriodS, type PortInfo, type SeaRoute, type Voyage } from '../src/ships.ts';

it('ships go to each city alike, however many harbours it has', () => {
  const ports: PortInfo[] = [];
  for (let i = 0; i < 30; i++) ports.push({ x: 100 + i * 3, y: 100, ownerId: 'many' });
  ports.push({ x: 500, y: 300, ownerId: 'b' }, { x: 900, y: 100, ownerId: 'c' });
  const routes: SeaRoute[] = [];
  for (let i = 0; i < ports.length; i++)
    for (let j = i + 1; j < ports.length; j++)
      if (ports[i].ownerId !== ports[j].ownerId) routes.push({ a: i, b: j, pts: [ports[i].x, ports[i].y, ports[j].x, ports[j].y] });
  const sent = new Map<string, number>(),
    got = new Map<string, number>(),
    seen = new Set<string>();
  const step = (shipPeriodS(3) * 1000) / 4;
  for (let t = 0; t < 2000 * shipPeriodS(3) * 1000; t += step)
    for (const v of activeVoyages(ports, routes, t)) {
      if (seen.has(v.key)) continue;
      seen.add(v.key);
      expect(v.from.ownerId).not.toBe(v.to.ownerId);
      sent.set(v.from.ownerId, (sent.get(v.from.ownerId) ?? 0) + 1);
      got.set(v.to.ownerId, (got.get(v.to.ownerId) ?? 0) + 1);
    }
  // each city sends the same number of ships
  const s = ['many', 'b', 'c'].map((id) => sent.get(id) ?? 0);
  expect(Math.max(...s) - Math.min(...s)).toBeLessThanOrEqual(2);
  // and receives about a third of them (b and c also send half theirs to each other)
  const total = s.reduce((a, b) => a + b, 0);
  for (const id of ['many', 'b', 'c']) {
    const share = (got.get(id) ?? 0) / total;
    expect(share, id).toBeGreaterThan(0.28);
    expect(share, id).toBeLessThan(0.39);
  }
});

describe('the ships worked out again and again from the same ports and routes', () => {
  /** A made-up sea: ports of a few cities, routes of a few legs between most of them. */
  const sea = (seed: number, n = 14): { ports: PortInfo[]; routes: SeaRoute[] } => {
    let s = seed;
    const r = (k: number): number => (s = (Math.imul(s, 1103515245) + 12345) >>> 1) % k;
    const ports = Array.from({ length: n }, () => ({ x: r(16384), y: r(8192), ownerId: `city${r(6)}` }));
    const routes: SeaRoute[] = [];
    for (let a = 0; a < n; a++)
      for (let b = a + 1; b < n; b++)
        if (ports[a].ownerId !== ports[b].ownerId && r(4))
          routes.push({ a, b, pts: [ports[a].x, ports[a].y, ...Array.from({ length: 2 * r(5) }, () => r(8192)), ports[b].x + 16384 * r(2), ports[b].y] });
    return { ports, routes };
  };
  /** As if never asked before: new arrays (and ports and routes) of the same. */
  const afresh = ({ ports, routes }: { ports: PortInfo[]; routes: SeaRoute[] }, t: number): Voyage[] =>
    activeVoyages(structuredClone(ports), structuredClone(routes), t);

  it('are the same as from new ones, at any time, forth and back', () => {
    for (const seed of [1, 2, 3]) {
      const w = sea(seed);
      let any = 0;
      for (let i = 0; i < 300; i++) {
        const t = 1_766_000_000_000 + (i % 7 === 6 ? -i : i) * 733_331;
        const got = activeVoyages(w.ports, w.routes, t);
        any += got.length;
        expect(got).toEqual(afresh(w, t));
      }
      expect(any).toBeGreaterThan(1000);
    }
  });
  it('follow the ports and the routes when these change', () => {
    const a = sea(5),
      t = 1_766_000_000_000;
    const was = activeVoyages(a.ports, a.routes, t);
    // the same routes with a port in other hands; then a route less; then the first again
    const b = { ...a, ports: a.ports.map((p, i) => (i === 3 ? { ...p, ownerId: 'new' } : p)) };
    const c = { ports: b.ports, routes: b.routes.slice(1) };
    for (const w of [b, c, a, b]) expect(activeVoyages(w.ports, w.routes, t)).toEqual(afresh(w, t));
    expect(activeVoyages(b.ports, b.routes, t)).not.toEqual(was);
    expect(activeVoyages(a.ports, a.routes, t)).toEqual(was);
  });
  it('are handed out anew: changing one changes none of the next', () => {
    const w = sea(1),
      t = 1_766_000_000_000;
    for (const v of activeVoyages(w.ports, w.routes, t)) v.trail.length = v.x = 0;
    expect(activeVoyages(w.ports, w.routes, t)).toEqual(afresh(w, t));
  });
});
