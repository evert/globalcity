// Buried power lines: laid on bare ground only, drawn by the sides they link; anything can be built on them, which then
// conducts, and the line shows again once the ground is bare; saved with the world.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyBuildRules,
  copy,
  techById,
  BURIEDBASE,
  CONDBIT,
  DIRT,
  LOMASK,
  WOODS,
  BLBNBIT,
  isBuried,
  isRoad,
  MILESTONE_BUILDINGS,
  MILESTONE_LADDER,
  milestonePercent,
  milestoneSecret,
  nextMilestone,
  type BuildPlayer,
  type ToolId,
} from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Persist } from '../src/persist.ts';

const player = (sciencePool = techById('buried')!.cost, unlocked: string[] = ['buried', 'residential']): BuildPlayer => ({
  funds: 100_000,
  ownsChunk: () => true,
  unlocked: () => unlocked,
  inSeason: () => true,
  railLinked: false,
  countMilestone: () => 0,
  countCustom: () => 0,
  sciencePool,
});
const N = 1,
  E = 2,
  S = 4,
  W = 8;

describe('buried power lines', () => {
  const fresh = (): World => {
    const w = new World(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) w.tiles[y * 128 + x] = DIRT;
    return w;
  };
  const build = (w: World, tool: ToolId, x: number, y: number, p = player()) => applyBuildRules(w, p, tool, x, y);

  it('waits for the research and 350,000 people', () => {
    const w = fresh();
    expect(build(w, 'buried', 10, 10, player(techById('buried')!.cost - 1)).ok).toBe(false);
    expect(build(w, 'buried', 10, 10, player(undefined, [])).ok).toBe(false);
    expect(w.get(10, 10)).toBe(DIRT);
    expect(MILESTONE_BUILDINGS.buried.pop).toBe(350_000);
  });

  it('is a secret till researched: no milestone to count, never the next step', () => {
    const pool = techById('buried')!.cost;
    expect(nextMilestone(320_000, pool - 1)?.building).toBe('airport');
    expect(nextMilestone(320_000, pool)?.building).toBe('buried');
    expect(nextMilestone(320_000)?.building, 'without a pool: everything researched').toBe('buried');
    expect(milestoneSecret('buried', pool - 1)).toBe(true);
    expect(milestoneSecret('offshore', 0), 'the others show while researched').toBe(false);
    // not counted (nor missed) before it is researched
    const all = MILESTONE_LADDER.filter((b) => b !== 'buried');
    expect(milestonePercent(all, pool - 1)).toBeGreaterThan(milestonePercent(all, pool));
    expect(milestonePercent([...all, 'buried'], pool)).toBeGreaterThan(milestonePercent(all, pool));
  });

  it('goes on bare ground only', () => {
    const w = fresh();
    w.set(20, 20, WOODS | BLBNBIT);
    expect(build(w, 'buried', 20, 20)).toMatchObject({ ok: false, msg: copy.buildRules.layBuried.onlyOnBareGround });
    expect(build(w, 'road', 21, 20).ok).toBe(true);
    expect(build(w, 'buried', 21, 20)).toMatchObject({ ok: false, msg: copy.buildRules.layBuried.onlyOnBareGround });
    expect(build(w, 'buried', 22, 20)).toMatchObject({ ok: true, cost: 15 });
    expect(build(w, 'buried', 22, 20)).toMatchObject({ ok: false, msg: copy.buildRules.layBuried.alreadyBuried });
  });

  it('takes its shape from the lines beside it', () => {
    const w = fresh();
    for (const [x, y] of [
      [10, 10],
      [11, 10],
      [12, 10],
      [12, 11],
    ])
      expect(build(w, 'buried', x, y).ok).toBe(true);
    const k = (x: number, y: number): number => (w.get(x, y) & LOMASK) - BURIEDBASE;
    expect([k(10, 10), k(11, 10), k(12, 10), k(12, 11)]).toEqual([E, E | W, W | S, N]);
    expect(w.get(10, 10) & CONDBIT).toBeTruthy();
    // an overhead line beside it links too
    expect(build(w, 'wire', 9, 10).ok).toBe(true);
    expect(k(10, 10)).toBe(E | W);
  });

  it('carries power under what is built on it, and shows again when that is bulldozed', () => {
    const w = fresh();
    for (let x = 30; x <= 34; x++) expect(build(w, 'buried', x, 30).ok).toBe(true);
    // a road across it: still a road, conducting; the lines either side keep linking through it
    expect(build(w, 'road', 32, 30).ok).toBe(true);
    expect(isRoad(w.get(32, 30))).toBe(true);
    expect(w.get(32, 30) & CONDBIT).toBeTruthy();
    expect((w.get(31, 30) & LOMASK) - BURIEDBASE).toBe(E | W);
    // a zone on it
    expect(build(w, 'residential', 34, 31).ok).toBe(true);
    expect(isBuried(w.get(34, 30))).toBe(false);
    expect(w.get(34, 30) & CONDBIT).toBeTruthy();
    // bulldozing the road: the line again
    expect(build(w, 'bulldozer', 32, 30).ok).toBe(true);
    expect(w.get(32, 30) & LOMASK).toBe(BURIEDBASE + (E | W));
    // and bulldozing the line itself: dug up, gone for good
    expect(build(w, 'bulldozer', 32, 30).ok).toBe(true);
    expect(w.get(32, 30)).toBe(DIRT);
    expect(w.buriedAt(32, 30)).toBe(false);
    expect((w.get(31, 30) & LOMASK) - BURIEDBASE).toBe(W);
    expect(build(w, 'road', 32, 30).ok).toBe(true);
    expect(w.get(32, 30) & CONDBIT).toBe(0);
  });

  it('is saved with the world', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'buried-'));
    try {
      const w = fresh();
      for (let x = 40; x <= 42; x++) build(w, 'buried', x, 40);
      build(w, 'road', 41, 40);
      new Persist(w, null, dir, '128x128').flush();
      const again = new World(128, 128);
      new Persist(again, null, dir, '128x128').loadMap();
      expect([40, 41, 42].map((x) => again.buriedAt(x, 40))).toEqual([true, true, true]);
      again.set(41, 40, DIRT);
      expect(isBuried(again.get(41, 40))).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
