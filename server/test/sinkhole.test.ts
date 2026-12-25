// A sinkhole (server/src/disasters.ts, shared/src/sinkhole.ts) swallows one building of a city's dense downtown, and what
// lies beside it for a few steps; it stays inside its city, and stays until the mayor fills it in. On a made-up city.
import { describe, it, expect, afterEach } from 'vitest';
import {
  BLBNBIT,
  BNCNBIT,
  BULLBIT,
  BURIEDBIT,
  CHUNK,
  CZB,
  DIRT,
  Disaster,
  LOMASK,
  RIVER,
  ROADS,
  RZB,
  SINKHOLEBASE,
  SINKHOLE_FILL_COST,
  SINKHOLE_SHAPES,
  SINKHOLE_WIDER_MAX,
  ZONEBIT,
  applyBuildRules,
  chunkKey,
  hazardBit,
  isRoad,
  isSinkhole,
  type BuildPlayer,
} from '@globalcity/shared';
import { config, resetConfig } from '../src/config.ts';
import { Disasters } from '../src/disasters.ts';
import { settings } from '../src/settings.ts';
import { World } from '../src/world.ts';

afterEach(() => {
  settings.sinkholes = false;
  resetConfig();
});

/** A city on the left plot of two, the right one its neighbour's: blocks of towers (shops at the densest) with roads
 *  between them in its north-west, small shops elsewhere. `dense` false: small ones all over. */
function town(dense = true, hazards = 0) {
  const w = new World(CHUNK * 2, CHUNK);
  w.tiles.fill(DIRT);
  const towers = new Set<number>();
  const shop = (x: number, y: number, level: number): void => {
    const base = CZB - 4 + level * 9;
    for (let k = 0; k < 9; k++) w.set(x - 1 + (k % 3), y - 1 + Math.floor(k / 3), (base + k) | BNCNBIT | (k === 4 ? ZONEBIT | BULLBIT : 0));
  };
  for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK * 2; x++) if (x % 4 === 0 || y % 4 === 0) w.set(x, y, ROADS | BLBNBIT);
  for (let y = 2; y < CHUNK - 1; y += 4)
    for (let x = 2; x < CHUNK * 2 - 1; x += 4) {
      const tower = dense && x < 24 && y < 24;
      shop(x, y, tower ? 4 : 0);
      if (tower) towers.add(y * w.W + x);
    }
  const p = { id: 'a', name: 'A', cityName: 'Towerton', chunks: [chunkKey(0, 0)], stats: { population: 50_000 } };
  const players = {
    players: new Map([[p.id, p]]),
    claims: new Map([
      [chunkKey(0, 0), 'a'],
      [chunkKey(1, 0), 'b'],
    ]),
    dirty: false,
  };
  const wrecked: number[] = [];
  const d = new Disasters(w, players as never, new Uint8Array(2).fill(hazards), { at: () => 100 } as never, {
    ignite: () => false,
    isFrozen: () => false,
    wrecked: (x, y) => void wrecked.push(y * w.W + x),
  });
  return { w, p, d, towers, wrecked };
}
const holes = (w: World): number[] => [...w.tiles.keys()].filter((i) => isSinkhole(w.tiles[i]));
const mayor = (funds: number): BuildPlayer => ({
  funds,
  ownsChunk: () => true,
  unlocked: () => [],
  inSeason: () => true,
  railLinked: false,
  countMilestone: () => 0,
  countCustom: () => 0,
  sciencePool: 0,
});

describe('a sinkhole', () => {
  it('swallows one tower downtown, then what lies beside it, never another building', () => {
    for (let n = 0; n < 30; n++) {
      const { w, p, d, towers, wrecked } = town();
      const before = w.tiles.slice();
      expect(d.start(p as never, Disaster.Sinkhole, 0)).toBe(true);
      expect(holes(w)).toHaveLength(9);
      const mid = holes(w)[4];
      expect(towers.has(mid)).toBe(true);
      expect(wrecked, 'written down for the repair crews').toContain(mid);
      for (let k = 0; k < 30; k++) d.step([], k, false);
      const all = holes(w);
      expect(all.length).toBeGreaterThan(9);
      expect(all.length).toBeLessThanOrEqual(9 + SINKHOLE_WIDER_MAX);
      const core = new Set([-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => mid + dy * w.W + dx)));
      for (const i of all) if (!core.has(i)) expect(isRoad(before[i])).toBe(true);
      // (whatever else changed is road taking its shape again)
      before.forEach((v, i) => void (!isSinkhole(w.tiles[i]) && w.tiles[i] !== v && expect(isRoad(v) && isRoad(w.tiles[i])).toBe(true)));
    }
  });

  it('stays inside its city, and out of the water', () => {
    for (let n = 0; n < 30; n++) {
      const { w, p, d, towers } = town(false);
      // the only tower: at the border, water south of it
      const x = CHUNK - 2,
        y = 30;
      for (let k = 0; k < 9; k++) w.set(x - 1 + (k % 3), y - 1 + Math.floor(k / 3), (CZB - 4 + 36 + k) | BNCNBIT | (k === 4 ? ZONEBIT | BULLBIT : 0));
      for (let dx = -3; dx <= 1; dx++) w.set(x + dx, y + 2, RIVER);
      expect(towers.size).toBe(0);
      expect(d.start(p as never, Disaster.Sinkhole, 0)).toBe(true);
      for (let k = 0; k < 30; k++) d.step([], k, false);
      for (const i of holes(w)) {
        expect(i % w.W).toBeLessThan(CHUNK);
        expect(Math.floor(i / w.W)).toBeLessThan(y + 2);
      }
    }
  });

  it('finds nothing in a town of small buildings', () => {
    const { w, p, d } = town(false);
    expect(d.start(p as never, Disaster.Sinkhole, 0)).toBe(false);
    expect(holes(w)).toHaveLength(0);
  });

  it('takes homes too, and a buried power line with them', () => {
    const { w, p, d } = town(false);
    for (let k = 0; k < 9; k++) w.set(9 + (k % 3), 9 + Math.floor(k / 3), (RZB - 4 + 27 + k) | BNCNBIT | BURIEDBIT | (k === 4 ? ZONEBIT | BULLBIT : 0));
    w.tiles[10 * w.W + 10] |= BURIEDBIT;
    expect(d.start(p as never, Disaster.Sinkhole, 0)).toBe(true);
    expect(w.buriedAt(10, 10)).toBe(false);
    expect(isSinkhole(w.get(10, 10))).toBe(true);
  });

  it('is filled in a tile at a time, for a price, and nothing is built on it before', () => {
    const { w, p, d } = town();
    d.start(p as never, Disaster.Sinkhole, 0);
    const mid = holes(w)[4],
      x = mid % w.W,
      y = Math.floor(mid / w.W),
      cost = SINKHOLE_FILL_COST!;
    const shape = (dx: number, dy: number): number => SINKHOLE_SHAPES[(w.get(x + dx, y + dy) & LOMASK) - SINKHOLEBASE];
    expect(shape(0, 0)).toBe(255);
    expect(shape(-1, -1), 'the north-west corner: the hole goes on east, south and between them').toBe(2 | 4 | 32);
    expect(applyBuildRules(w, mayor(1e6), 'road', x, y).ok).toBe(false);
    expect(applyBuildRules(w, mayor(1e6), 'residential', x, y).ok).toBe(false);
    // only at a price the mayor said yes to
    expect(applyBuildRules(w, mayor(1e6), 'bulldozer', x, y).ok).toBe(false);
    expect(applyBuildRules(w, mayor(1e6), 'bulldozer', x, y, { max: 1 }).ok, 'priced as the road it was').toBe(false);
    expect(applyBuildRules(w, mayor(cost - 1), 'bulldozer', x, y, { max: cost }).ok).toBe(false);
    expect(isSinkhole(w.get(x, y))).toBe(true);
    expect(applyBuildRules(w, mayor(cost), 'bulldozer', x, y, { max: cost })).toMatchObject({ ok: true, cost });
    expect(w.get(x, y)).toBe(DIRT);
    expect(shape(-1, -1), 'its corner is gone').toBe(2 | 4);
    expect(applyBuildRules(w, mayor(1e6), 'road', x, y).ok).toBe(true);
  });

  it('strikes by itself only with the sinkholes setting on, and far less often than the hazards of the land', () => {
    config.disasterEveryMs = 1; // (one is due at every step)
    const strikes = (n: number, hazards: number): Map<Disaster, number> => {
      const came = new Map<Disaster, number>();
      for (let k = 0; k < n; k++) {
        const { p, d } = town(true, hazards);
        d.step([p as never], Date.now(), true);
        for (const a of d.active()) came.set(a.kind, (came.get(a.kind) ?? 0) + 1);
      }
      return came;
    };
    const tornado = hazardBit(Disaster.Tornado);
    expect(strikes(100, tornado).has(Disaster.Sinkhole)).toBe(false);
    settings.sinkholes = true;
    const on = strikes(600, tornado);
    expect(on.get(Disaster.Sinkhole)).toBeGreaterThan(0);
    expect(on.get(Disaster.Sinkhole)!).toBeLessThan(on.get(Disaster.Tornado)! / 3);
    expect(strikes(100, 0).size, 'a city with no hazards on its land is spared').toBe(0);
  });
});
