// The Mars base milestone (marsmilestone.ts): earned once, the first time a city's Mars base can take a crew (the base
// side: marsbase.test.ts), and kept; it unlocks the Mars crew rocket (launches.test.ts, client launchpanel.test.ts) and
// Mars mission control on the Earth, one per city, whose city's industry pays MISSION_IND_TAX_BOOST more tax.
import { describe, expect, it } from 'vitest';
import { MARSBASE_MILESTONE, MISSION_IND_TAX_BOOST, SPECIAL_MILESTONES, TOOLS, TAX_PARTS, indBuildingCenter, type TaxBy } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players, grantMarsBase, taxParts, unlockedOf } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Sim } from '../src/sim.ts';
import { applyBuild } from '../src/tools.ts';
import { plopZone } from '../src/zones.ts';

function city() {
  const world = new World(256, 128);
  const players = new Players(world, new Places());
  const p = players.create('Marswatcher');
  p.funds = 1_000_000;
  expect(players.claim(p, 0, 0).ok).toBe(true);
  const build = (tool: 'missioncontrol' | 'coal' | 'wire' | 'road' | 'industrial', x: number, y: number) =>
    applyBuild({ world, players } as never, p, tool, x, y);
  return { world, players, p, build };
}

describe('the Mars base milestone', () => {
  it('is a milestone of its own, earned once and kept', () => {
    const { p } = city();
    expect(SPECIAL_MILESTONES).toContain(MARSBASE_MILESTONE.id);
    expect(unlockedOf(p)).not.toContain(MARSBASE_MILESTONE.id);
    expect(grantMarsBase(p)).toBe(true);
    expect(unlockedOf(p)).toContain(MARSBASE_MILESTONE.id);
    expect(p.stats.unlocked).toContain(MARSBASE_MILESTONE.id);
    expect(grantMarsBase(p), 'once').toBe(false);
    expect(p.stats.unlocked.filter((u) => u === MARSBASE_MILESTONE.id)).toHaveLength(1);
  });

  it('unlocks Mars mission control: 6×4, one per city', () => {
    const { p, build } = city();
    const t = TOOLS.missioncontrol;
    expect([t.w, t.h]).toEqual([6, 4]);
    expect(build('missioncontrol', 10, 10).ok, 'before the milestone').toBe(false);
    grantMarsBase(p);
    expect(build('missioncontrol', 10, 10)).toMatchObject({ ok: true });
    expect(build('missioncontrol', 10, 20).ok, 'one per city').toBe(false);
  });
});

describe('Mars mission control’s taxes', () => {
  it('industry pays MISSION_IND_TAX_BOOST more, its seaport exports too; the parts still add up', () => {
    const c = { R: 900, C: 40, I: 60, civicJobs: 3, seaport: true };
    const without = taxParts(c, true, 0.1, 0.05),
      withIt = taxParts({ ...c, mission: true }, true, 0.1, 0.05);
    expect(without.parts.mission).toBe(0);
    expect(withIt.parts.mission).toBeCloseTo((withIt.parts.ind! + withIt.parts.port!) * MISSION_IND_TAX_BOOST, 9);
    const sum = (by: TaxBy) => TAX_PARTS.reduce((s, k) => s + (by[k] ?? 0), 0);
    expect(sum(withIt.parts)).toBeCloseTo(withIt.total, 6);
    expect(withIt.total).toBeGreaterThan(without.total);
  });

  it('counts only while it has power', () => {
    const { world, players, p, build } = city();
    // (a coal plant, a road, and grown factories by it)
    expect(build('coal', 2, 2)).toMatchObject({ ok: true });
    for (let x = 0; x < 40; x++) build('road', x, 6);
    for (let i = 0; i < 6; i++) {
      build('industrial', 6 + i * 3, 8);
      plopZone(world, 6 + i * 3, 8, indBuildingCenter(3, 0) - 4);
    }
    grantMarsBase(p);
    expect(build('missioncontrol', 30, 2)).toMatchObject({ ok: true });
    const sim = new Sim(world, players, { randomFires: false });
    for (let i = 0; i < 5; i++) sim.tick();
    expect(p.stats.built.missioncontrol).toBe(1);
    expect(p.yearBook?.taxBy?.ind, 'industry pays').toBeGreaterThan(0);
    expect(p.yearBook?.taxBy?.mission ?? 0, 'no power: no more').toBe(0);
    // a power line to it
    for (let x = 1; x < 36; x++) build('wire', x, 5);
    const ind = p.yearBook!.taxBy!.ind!;
    for (let i = 0; i < 5; i++) sim.tick();
    const by = p.yearBook!.taxBy!;
    expect(by.mission).toBeCloseTo((by.ind! - ind) * MISSION_IND_TAX_BOOST, 6);
  });
});
