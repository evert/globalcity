// The Mars base milestone (marsmilestone.ts): earned once, the first time a city's Mars base can take a crew (the base
// side: marsbase.test.ts), and kept; it unlocks the Mars crew rocket (launches.test.ts, client launchpanel.test.ts) and
// Mars mission control on the Earth, one per city, whose city's industry pays MISSION_IND_TAX_BOOST more tax.
import { describe, expect, it } from 'vitest';
import {
  MARSBASE_MILESTONE,
  MARS_PEOPLE,
  MARS_STEPS,
  MISSION_IND_TAX_BOOST,
  SPECIAL_MILESTONES,
  BASE_LEVELS,
  STEEL_MILESTONE,
  TRAINING_MILESTONE,
  TOOLS,
  TAX_PARTS,
  indBuildingCenter,
  marsModuleLock,
  type TaxBy,
} from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players, grantMarsBase, grantMarsPeople, grantMarsSteel, grantMarsStep, taxParts, unlockedOf } from '../src/players.ts';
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

  it('comes after three steps, milestones of their own: each once, a later one with those before it', () => {
    const { p } = city();
    const ids: string[] = MARS_STEPS.map((m) => m.id);
    expect(SPECIAL_MILESTONES.slice(SPECIAL_MILESTONES.indexOf(ids[0]), SPECIAL_MILESTONES.indexOf(MARSBASE_MILESTONE.id) + 1)).toEqual([
      ...ids,
      MARSBASE_MILESTONE.id,
    ]);
    expect(grantMarsStep(p, 0)).toEqual([0]);
    expect(grantMarsStep(p, 0), 'once').toEqual([]);
    expect(p.stats.unlocked.filter((u) => ids.includes(u))).toEqual(ids.slice(0, 1));
    expect(grantMarsStep(p, 2), 'with the one before').toEqual([1, 2]);
    expect(p.stats.unlocked.filter((u) => ids.includes(u))).toEqual(ids);
    expect(grantMarsStep(p, 1)).toEqual([]);
    // (a city with the Mars base milestone from before the steps has them all)
    const q = city().p;
    grantMarsBase(q);
    expect(unlockedOf(q)).toEqual(expect.arrayContaining([...ids, MARSBASE_MILESTONE.id]));
    expect(grantMarsStep(q, 2)).toEqual([]);
  });

  it('starts with the yard’s base levels, all of them, for a city that sent a rover', () => {
    const { p, players } = city();
    const solve = (ids: number[]): void => void (p.roverYard = Object.fromEntries(ids.map((id) => [id, { size: 1, cycles: 1, power: 1, program: '' }])));
    const all = BASE_LEVELS.map((l) => l.id);
    p.roverLaunched = true;
    solve(all.slice(0, -1));
    expect(unlockedOf(p)).not.toContain(TRAINING_MILESTONE.id);
    solve(all);
    expect(unlockedOf(p)).toContain(TRAINING_MILESTONE.id);
    players.abandon(p);
    expect(unlockedOf(p), 'gone with the city').not.toContain(TRAINING_MILESTONE.id);
  });

  it('is followed by the population ladder: each step once, for good', () => {
    const { p, players } = city();
    const [first] = MARS_PEOPLE;
    expect(SPECIAL_MILESTONES).toContain(first.id);
    expect(grantMarsPeople(p, first.people - 1)).toEqual([]);
    expect(unlockedOf(p)).not.toContain(first.id);
    expect(grantMarsPeople(p, first.people)).toEqual([first]);
    expect(p.stats.unlocked).toContain(first.id);
    expect(grantMarsPeople(p, first.people), 'once').toEqual([]);
    expect(grantMarsPeople(p, 0)).toEqual([]);
    expect(unlockedOf(p), 'kept').toContain(first.id);
    players.release(p);
    expect(unlockedOf(p), 'gone with the city').not.toContain(first.id);
  });

  it('the first steel is one, once: it unlocks what makes more', () => {
    const { p, players } = city();
    for (const id of ['soilmine', 'smelter', 'freight', 'track']) expect(marsModuleLock(id, unlockedOf(p)), id).not.toBeNull();
    expect(grantMarsSteel(p)).toBe(true);
    expect(grantMarsSteel(p), 'once').toBe(false);
    expect(unlockedOf(p)).toContain(STEEL_MILESTONE.id);
    for (const id of ['soilmine', 'smelter', 'freight', 'track']) expect(marsModuleLock(id, unlockedOf(p)), id).toBeNull();
    for (const id of ['dome7', 'airplant', 'pipe']) expect(marsModuleLock(id, unlockedOf(p)), id).not.toBeNull();
    // (and track with the dome, for a city that has no steel)
    expect(marsModuleLock('track', ['marspeople16'])).toBeNull();
    players.release(p);
    expect(unlockedOf(p), 'gone with the city').not.toContain(STEEL_MILESTONE.id);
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
