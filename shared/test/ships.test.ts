// Ships (ships.ts): sailings are dealt per city, not per harbour.
import { it, expect } from 'vitest';
import { activeVoyages, shipPeriodS, type PortInfo, type SeaRoute } from '../src/ships.ts';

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
