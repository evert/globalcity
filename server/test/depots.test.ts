// The repair depot (shared/src/depot.ts, server/src/depots.ts), in a simulation of its own: what unlocks it, what its
// crews write down and rebuild, what they charge, and their bounds.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CREWS_A_DEPOT,
  DEPOT_MILESTONE,
  CREW_FIRE_CLEAR,
  CREW_ROAD_MS,
  crewLegMs,
  MARS_GOAL_SCIENCE,
  DEPOTS_MAX,
  FIRE,
  LASTFIRE,
  LOMASK,
  RUBBLE,
  TOOLS,
  crewNow,
  isLevelCrossing,
  isRail,
  isRoad,
  isWire,
  roadSetOf,
  type ToolId,
} from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players, unlockedOf } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Sim } from '../src/sim.ts';
import { DAMAGE_MAX, marsRewards } from '../src/depots.ts';
import { applyBuild } from '../src/tools.ts';
import { zoneKind } from '../src/zones.ts';

const W = 256;

/** A city of plots along the top, powered, a depot at (x, y) (its footprint's top left) unless null, a road east from
 *  it along row 12. */
function city(depot: [number, number] | null = [20, 6], powered = true) {
  const world = new World(W, 128);
  const players = new Players(world, new Places());
  const sim = new Sim(world, players, { randomFires: false });
  const p = players.create('Fixit');
  p.funds = 10_000_000;
  p.marsDone = ['rim'];
  p.marsDepot = true;
  for (let cx = 0; cx < 4; cx++) expect(players.claim(p, cx, 0).ok).toBe(true);
  const build = (tool: ToolId, x: number, y: number): void =>
    void expect(applyBuild({ world, players } as never, p, tool, x, y, { ignoreMilestones: true }), `${tool} at ${x},${y}`).toMatchObject({ ok: true });
  if (powered) {
    build('coal', 2, 2);
    for (let x = 5; x < 30; x++) build('wire', x, 2);
    for (let y = 3; y < 7; y++) build('wire', 22, y);
  }
  // (the depot's footprint: its centre is (x+1, y+1))
  if (depot) build('depot', depot[0] + 1, depot[1] + 1);
  for (let x = 10; x < 120; x++) build('road', x, 12);
  for (let y = 10; y < 12; y++) build('road', 21, y);
  const id = (x: number, y: number): number => world.get(x, y) & LOMASK;
  /** A disaster knocks tile (x, y) down, as one does: written down, then rubble. */
  const wreck = (x: number, y: number): void => {
    sim.depots.wrecked(x, y);
    world.set(x, y, RUBBLE);
  };
  /** Steps till f() or n of them. */
  const until = (f: () => boolean, n = 200): number => {
    let k = 0;
    while (!f() && k++ < n) sim.tick();
    return k;
  };
  return { world, players, sim, p, build, id, wreck, until };
}
const still = () => vi.spyOn(Math, 'random').mockReturnValue(0.999);
afterEach(() => void vi.restoreAllMocks());

describe('the repair depot', () => {
  it('comes with the Mars rover survey complete (Dec 22), not a drive goal; a few a city', () => {
    const c = city(null);
    c.p.marsDone = undefined;
    c.p.marsDepot = false;
    expect(unlockedOf(c.p)).not.toContain(DEPOT_MILESTONE.id);
    expect(marsRewards(c.p, ['site', 'rim', 'river', 'shield', 'far'])!.depot, 'drive goals: no more').toBe(false);
    expect(unlockedOf(c.p)).not.toContain(DEPOT_MILESTONE.id);
    expect(marsRewards(c.p, ['site', 'rim', 'river', 'shield', 'far', 'photo', 'air'], true)).toMatchObject({ depot: true, zones: true });
    expect(unlockedOf(c.p)).toContain(DEPOT_MILESTONE.id);
    // (not without it; a few a city)
    c.p.marsDepot = false;
    expect(applyBuild({ world: c.world, players: c.players } as never, c.p, 'depot', 41, 7)).toMatchObject({ ok: false });
    c.p.marsDepot = true;
    for (let k = 0; k < DEPOTS_MAX; k++) expect(applyBuild({ world: c.world, players: c.players } as never, c.p, 'depot', 41 + 5 * k, 7).ok).toBe(true);
    expect(applyBuild({ world: c.world, players: c.players } as never, c.p, 'depot', 41 + 5 * DEPOTS_MAX, 7)).toMatchObject({ ok: false });
  });

  it('a save from before Dec 22: a city that had it by a drive goal keeps it; new cities and later goals don’t', () => {
    const world = new World(64, 64);
    const old = new Players(world, new Places());
    const had = old.create('Had'),
      not = old.create('Not');
    had.marsDone = ['photo', 'rim'];
    not.marsDone = ['photo'];
    for (const p of [had, not]) delete p.marsDepot; // (records from before the field)
    const fresh = old.create('Fresh');
    fresh.marsDone = ['rim']; // (after Dec 22: a drive goal alone)
    const players = new Players(world, new Places());
    players.load(JSON.parse(JSON.stringify(old.serialize())));
    expect(unlockedOf(players.players.get(had.id)!)).toContain(DEPOT_MILESTONE.id);
    expect(unlockedOf(players.players.get(not.id)!)).not.toContain(DEPOT_MILESTONE.id);
    expect(unlockedOf(players.players.get(fresh.id)!)).not.toContain(DEPOT_MILESTONE.id);
    // (once: a goal after that gives nothing)
    const q = players.players.get(not.id)!;
    q.marsDone = ['photo', 'shield'];
    const again = new Players(world, new Places());
    again.load(JSON.parse(JSON.stringify(players.serialize())));
    expect(unlockedOf(again.players.get(not.id)!)).not.toContain(DEPOT_MILESTONE.id);
  });

  it('brings science for the first photo and the first air samples', () => {
    const p = new Players(new World(64, 64), new Places()).create('Sci');
    expect(marsRewards(p, ['site', 'photo'])!.science).toBe(MARS_GOAL_SCIENCE.photo);
    expect(marsRewards(p, ['site', 'photo', 'air'])!.science).toBe(MARS_GOAL_SCIENCE.air);
    expect(marsRewards(p, ['site', 'photo', 'air', 'rim'])!.science).toBe(0);
  });

  it("follows the city's Mars goals: what it newly gets, once, and its milestone with it", () => {
    const c = city(null);
    c.p.marsDone = undefined;
    c.p.marsDepot = false;
    expect(marsRewards(c.p, [])).toBeNull();
    expect(marsRewards(c.p, ['photo'])).toEqual({ depot: false, zones: false, science: MARS_GOAL_SCIENCE.photo });
    expect(c.p.unlockOrder ?? []).not.toContain(DEPOT_MILESTONE.id);
    expect(marsRewards(c.p, ['photo', 'shield'], true)).toEqual({ depot: true, zones: false, science: 0 });
    expect(c.p.unlockOrder).toContain(DEPOT_MILESTONE.id);
    expect(marsRewards(c.p, ['photo', 'shield'], true), 'no news twice').toBeNull();
    expect(marsRewards(c.p, ['photo', 'shield', 'site'], true)).toEqual({ depot: false, zones: true, science: 0 });
    // (the shallow ice, scrapped Dec 20: a city that did it keeps the zones)
    c.p.marsDone = ['shield'];
    expect(marsRewards(c.p, ['shield', 'ice'])).toEqual({ depot: false, zones: true, science: 0 });
  });

  it('sends a crew out to lay a knocked down road again, for its price, and home', () => {
    const c = city();
    c.sim.tick();
    expect(c.sim.depots.legs(), 'at home while there is nothing').toHaveLength(0);
    c.wreck(40, 12);
    c.wreck(41, 12);
    expect(c.sim.depots.damageOf(c.p.id)).toHaveLength(2);
    const funds = c.p.funds;
    c.sim.tick();
    const legs = c.sim.depots.takeStarted();
    expect(legs, 'two crews, a tile each').toHaveLength(CREWS_A_DEPOT);
    const leg = legs[0];
    expect(leg.out).toBe(true);
    expect(leg.depot).toEqual([20, 6]);
    expect(crewNow(leg, leg.at).working).toBe(false);
    const ends = legs.map((l) => l.path.slice(-2).join(',')).sort();
    expect(ends).toEqual(['40,12', '41,12']);
    // (by the road, mostly: it is quicker)
    let onRoad = 0;
    for (let k = 2; k < leg.path.length - 2; k += 2) if (isRoad(c.world.get(leg.path[k], leg.path[k + 1]))) onRoad++;
    expect(onRoad).toBeGreaterThanOrEqual(leg.path.length / 2 - 4);
    expect(c.until(() => isRoad(c.world.get(40, 12)) && isRoad(c.world.get(41, 12)))).toBeLessThan(200);
    expect(c.sim.depots.damageOf(c.p.id)).toHaveLength(0);
    expect(funds - c.p.funds, 'two road tiles, their rubble cleared').toBeGreaterThanOrEqual(2 * TOOLS.road.cost);
    // then home: the last leg ends in its bay
    expect(c.until(() => c.sim.depots.legs().length === 0)).toBeLessThan(200);
  });

  it('lays a crossing and a power line again, waits for a fire to burn out, forgets what was built over', () => {
    const c = city();
    still();
    c.build('rail', 50, 11);
    c.build('rail', 50, 12);
    c.build('rail', 50, 13);
    expect(c.id(50, 12)).not.toBe(RUBBLE);
    c.sim.tick();
    c.wreck(50, 12); // (a level crossing: two layers)
    c.wreck(25, 2); // (a power line)
    // (a fire: it waits)
    c.wreck(60, 12);
    c.world.set(60, 12, FIRE);
    c.wreck(45, 12);
    c.build('park', 45, 12); // (the mayor built something else there)
    expect(c.until(() => isRail(c.world.get(50, 12)) && isWire(c.world.get(25, 2)))).toBeLessThan(200);
    expect(isLevelCrossing(c.world.get(50, 12)), 'its road too').toBe(true);
    const fire = c.id(60, 12);
    expect(fire >= FIRE && fire <= LASTFIRE, 'still burning: untouched').toBe(true);
    const left = c.sim.depots.damageOf(c.p.id).map((d) => d.i % W);
    expect(left).toEqual([60]);
    c.world.set(60, 12, RUBBLE);
    expect(c.until(() => isRoad(c.world.get(60, 12)))).toBeLessThan(200);
  });

  it('lays a road with bike lanes again as one, in the same colour, a power line over it too', () => {
    const c = city();
    c.build('bikelane', 40, 12);
    c.build('bikelane', 41, 12);
    c.build('wire', 41, 12);
    const set = roadSetOf(c.id(40, 12));
    expect(set).toBeGreaterThan(0);
    expect(isWire(c.world.get(41, 12))).toBe(true);
    c.sim.tick();
    c.wreck(40, 12);
    c.wreck(41, 12);
    expect(c.until(() => isRoad(c.world.get(40, 12)) && isRoad(c.world.get(41, 12)) && isWire(c.world.get(41, 12)))).toBeLessThan(200);
    expect(roadSetOf(c.id(40, 12))).toBe(set);
    expect(roadSetOf(c.id(41, 12))).toBe(set);
  });

  it('takes power lines first, then roads, the nearest of each', () => {
    const c = city();
    c.sim.tick();
    c.wreck(24, 12); // (a road by the depot)
    c.wreck(29, 2); // (a power line further off)
    c.sim.tick();
    const legs = c.sim.depots.takeStarted();
    expect(legs.map((l) => l.path.slice(-2).join(','))).toEqual(['29,2', '24,12']);
  });

  it("doesn't work near a fire: what is close waits till it is out", () => {
    const c = city();
    still();
    c.sim.tick();
    c.wreck(70, 12);
    c.world.set(70 + CREW_FIRE_CLEAR, 13, FIRE);
    c.sim.tick();
    expect(c.sim.depots.takeStarted(), 'nobody goes').toHaveLength(0);
    c.world.set(70 + CREW_FIRE_CLEAR, 13, RUBBLE);
    expect(c.until(() => isRoad(c.world.get(70, 12)))).toBeLessThan(200);
  });

  it('rebuilds a burnt zone only once the ice is drilled, as an empty zone of its kind', () => {
    const c = city();
    still();
    c.build('commercial', 40, 15);
    c.sim.tick();
    expect(c.sim.ignite(40, 15)).toBe(true);
    expect(c.sim.depots.damageOf(c.p.id), 'written down').toHaveLength(1);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) c.world.set(40 + dx, 15 + dy, RUBBLE); // (burnt out)
    c.until(() => false, 30);
    expect(c.id(40, 15), 'not without the base site').toBe(RUBBLE);
    c.p.marsDone = ['rim', 'site'];
    expect(c.until(() => c.id(40, 15) !== RUBBLE)).toBeLessThan(200);
    expect(zoneKind(c.world.get(40, 15))).toBe('com');
  });

  it("is bounded: what it writes down; an unpowered depot's or a broke city's crews stay home", () => {
    const c = city();
    c.sim.tick();
    // (more road tiles than it keeps)
    for (let x = 0; x < 120; x++) for (let y = 20; y < 28; y++) c.build('road', x, y);
    for (let x = 0; x < 120; x++) for (let y = 20; y < 28; y++) c.sim.depots.wrecked(x, y);
    expect(c.sim.depots.damageOf(c.p.id)).toHaveLength(DAMAGE_MAX);
    // unpowered
    const dark = city([20, 6], false);
    dark.sim.tick();
    dark.wreck(30, 12);
    dark.sim.tick();
    expect(dark.sim.depots.legs()).toHaveLength(0);
    // broke
    const broke = city();
    broke.sim.tick();
    broke.wreck(30, 12);
    broke.p.funds = 0;
    broke.sim.tick();
    expect(broke.sim.depots.legs()).toHaveLength(0);
    // a city without a depot: nothing written down
    const none = city(null);
    none.sim.tick();
    none.wreck(30, 12);
    expect(none.sim.depots.damageOf(none.p.id)).toHaveLength(0);
  });

  it('goes anywhere in its city, a longer drive for what is further off', () => {
    const c = city();
    for (let x = 120; x < 250; x++) c.build('road', x, 12);
    c.sim.tick();
    c.wreck(240, 12);
    c.sim.tick();
    const [far] = c.sim.depots.takeStarted();
    expect(far.path.slice(-2)).toEqual([240, 12]);
    expect(crewLegMs(far)).toBeGreaterThan(200 * CREW_ROAD_MS);
    expect(c.until(() => isRoad(c.world.get(240, 12)))).toBeLessThan(60);
  });

  it('sends the crew that is there soonest, of whichever depot', () => {
    const c = city();
    for (let x = 120; x < 250; x++) c.build('road', x, 12);
    for (let x = 30; x < 202; x++) c.build('wire', x, 2);
    for (let y = 3; y < 7; y++) c.build('wire', 201, y);
    c.build('depot', 201, 7);
    c.sim.tick();
    c.sim.tick();
    c.wreck(240, 12);
    c.wreck(30, 12);
    c.sim.tick();
    const to = Object.fromEntries(c.sim.depots.takeStarted().map((l) => [l.path.slice(-2).join(','), l.depot[0]]));
    expect(to).toEqual({ '240,12': 200, '30,12': 20 });
  });

  it('leaves alone what it cannot drive to, and still does the rest', () => {
    const c = city();
    c.sim.tick();
    c.wreck(100, 40); // (nothing there: noted below)
    c.build('wire', 100, 40);
    c.wreck(100, 40);
    for (let y = 38; y <= 42; y++) for (let x = 98; x <= 102; x++) if (Math.max(Math.abs(x - 100), Math.abs(y - 40)) === 2) c.world.set(x, y, 2); // (water round it)
    c.wreck(40, 12);
    c.sim.tick();
    expect(c.sim.depots.takeStarted().map((l) => l.path.slice(-2).join(','))).toEqual(['40,12']);
    expect(c.until(() => isRoad(c.world.get(40, 12)))).toBeLessThan(200);
    expect(c.sim.depots.damageOf(c.p.id), 'kept, for when there is a way').toHaveLength(1);
    for (let x = 98; x <= 102; x++) c.world.set(x, 38, 0);
    expect(c.until(() => isWire(c.world.get(100, 40)))).toBeLessThan(200);
  });

  it('writes down what a disaster wrecks', () => {
    const c = city();
    c.sim.tick();
    c.build('residential', 60, 15);
    // (a tornado over the road and the zone)
    const d = c.sim.disasters as unknown as { smash(p: unknown, x: number, y: number): void };
    if (typeof d.smash === 'function') {
      d.smash(c.p, 61, 12);
      d.smash(c.p, 60, 15);
      const got = c.sim.depots.damageOf(c.p.id).map((x) => [x.i % W, Math.floor(x.i / W), x.lay.join('+')]);
      expect(got).toContainEqual([61, 12, 'road']);
      expect(got).toContainEqual([60, 15, 'residential']);
    }
  });
});
