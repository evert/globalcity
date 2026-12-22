// The fire helicopters (shared/src/fireheli.ts, server/src/firehelis.ts), in a simulation of its own: who has them,
// which one goes where, what it does there, and that it comes home.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FIRE,
  FIRE_HELI_DOUSE_S,
  FIRE_HELI_SPEED,
  LASTFIRE,
  LASTRUBBLE,
  LOMASK,
  RUBBLE,
  UPKEEP_HELIBASE,
  HELIPORTS_MAX,
  FIRE_SPREAD_P,
  heliportRange,
  TOOLS,
  copy,
  heliNow,
  helipadAt,
  type HeliLeg,
  type ToolId,
} from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players, unlockedOf } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Sim } from '../src/sim.ts';
import { applyBuild } from '../src/tools.ts';

const W = 256;

/** A city of four plots along the top with helicopter bases (or fire stations) on one power line, its mayor's landers
 *  done. */
function city(landers: number, bases: [number, number][], powered = true, what: ToolId = 'helibase') {
  const world = new World(W, 128);
  const players = new Players(world, new Places());
  const sim = new Sim(world, players, { randomFires: false });
  const p = players.create('Firewatch');
  p.funds = 100_000_000;
  p.peakPop = 1_000_000;
  p.fireLevel = landers;
  for (let cx = 0; cx < 4; cx++) expect(players.claim(p, cx, 0).ok).toBe(true);
  const build = (tool: ToolId, x: number, y: number): void =>
    void expect(applyBuild({ world, players } as never, p, tool, x, y, { ignoreMilestones: true }), `${tool} at ${x},${y}`).toMatchObject({ ok: true });
  if (powered) {
    build('coal', 2, 2);
    for (let x = 5; x < 250; x++) build('wire', x, 2);
  }
  for (const [x, y] of bases) build(what, x, y);
  /** The base at (x, y) is gone. */
  const raze = (x: number, y: number): void => void expect(applyBuild({ world, players } as never, p, 'bulldozer', x, y, {})).toMatchObject({ ok: true });
  /** Set a park on fire there. */
  const light = (x: number, y: number): void => {
    build('park', x, y);
    expect(sim.ignite(x, y)).toBe(true);
  };
  const id = (x: number, y: number): number => world.get(x, y) & LOMASK;
  const burning = (x: number, y: number): boolean => id(x, y) >= FIRE && id(x, y) <= LASTFIRE;
  const legs = (): HeliLeg[] => sim.helis.legs();
  return { world, players, sim, p, build, raze, light, id, burning, legs };
}
/** No fire spreads or burns out by itself (chance(p) is r < p). */
const still = () => vi.spyOn(Math, 'random').mockReturnValue(0.999);
afterEach(() => void vi.restoreAllMocks());

describe('the fire helicopters', () => {
  it('go from the nearest base, put the fire out and fly home', () => {
    const c = city(4, [
      [10, 4],
      [100, 4],
    ]);
    c.sim.tick();
    still();
    c.light(80, 10);
    c.light(81, 10);
    c.sim.tick();
    expect(c.legs(), 'one is sent').toHaveLength(1);
    const leg = c.legs()[0],
      pad = helipadAt(100, 4);
    expect(leg.up).toBe(true);
    expect(leg.base, 'everyone is told whose it is').toEqual([100, 4]);
    expect([leg.x0, leg.y0]).toEqual([expect.closeTo(pad.x, 1), expect.closeTo(pad.y, 1)]);
    let n = 0;
    while (c.burning(80, 10) && n++ < 20) c.sim.tick();
    expect(n * 5000, 'when it has got there, and has hovered a while').toBeGreaterThanOrEqual(leg.fly);
    expect(n * 5000).toBeLessThanOrEqual(leg.till);
    expect(c.burning(81, 10), 'and what burned beside it').toBe(false);
    expect(c.id(80, 10), 'a burnt-out park is bare ground').toBe(0);
    expect(c.legs()[0]).toMatchObject({ home: true });
    expect(heliNow(c.legs()[0], c.legs()[0].at + c.legs()[0].fly)).toMatchObject({ done: true, up: 0 });
    for (let k = 0; k < 6; k++) c.sim.tick();
    expect(c.legs(), 'home, and gone').toHaveLength(0);
    expect(c.p.stats.fires).toBe(0);
  });

  it('leave rubble of a building', () => {
    const c = city(4, [[10, 4]]);
    c.sim.tick();
    still();
    expect(applyBuild({ world: c.world, players: c.players } as never, c.p, 'residential', 30, 8, { ignoreMilestones: true }).ok).toBe(true);
    expect(c.sim.ignite(30, 8)).toBe(true);
    for (let k = 0; k < 8; k++) c.sim.tick();
    expect(c.id(30, 8)).toBeGreaterThanOrEqual(RUBBLE);
    expect(c.id(30, 8)).toBeLessThanOrEqual(LASTRUBBLE);
  });

  it('come with the fourth lander, and need a powered base: a fire station sends none', () => {
    for (const [landers, powered, what] of [
      [3, true, 'helibase'],
      [4, false, 'helibase'],
      [4, true, 'fire'],
    ] as const) {
      const c = city(landers, [[10, 4]], powered, what);
      c.sim.tick();
      still();
      c.light(30, 10);
      for (let k = 0; k < 10; k++) c.sim.tick();
      expect(c.legs(), `${landers} landers, power ${powered}, ${what}`).toHaveLength(0);
      expect(c.burning(30, 10)).toBe(true);
    }
  });

  const three: [number, number][] = [
    [10, 4],
    [100, 4],
    [200, 4],
  ];
  /** Which bases' helicopters are out (their leg started from its pad). */
  const from = (c: ReturnType<typeof city>): number[] =>
    c.legs().map((l) => three.findIndex(([x, y]) => Math.abs(helipadAt(x, y).x - l.x0) < 0.1 && l.up && y === 4));

  it('one each for fires in different parts of the city', () => {
    const c = city(4, three);
    c.sim.tick();
    still();
    c.light(20, 30);
    c.light(90, 30);
    c.light(230, 60);
    c.sim.tick();
    expect(from(c).sort()).toEqual([0, 1, 2]);
    for (let k = 0; k < 40; k++) c.sim.tick();
    expect(c.p.stats.fires).toBe(0);
    expect(c.legs()).toHaveLength(0);
  });

  it('only one for several close together, which sees to them one by one', () => {
    const c = city(4, three);
    c.sim.tick();
    still();
    // (midway between the first two bases: some tiles nearer the one, some the other, all one blaze)
    for (const x of [51, 53, 55, 57, 59]) c.light(x, 20);
    let most = 0;
    for (let k = 0; (k < 60 && c.p.stats.fires !== 0) || k === 0; k++) {
      c.sim.tick();
      most = Math.max(most, c.legs().length);
    }
    expect(most).toBe(1);
    expect(c.p.stats.fires).toBe(0);
  });

  it('a fire waits for its own base’s, though another is free', () => {
    const c = city(4, three);
    c.sim.tick();
    still();
    c.light(20, 20);
    c.sim.tick();
    c.light(40, 20);
    c.sim.tick();
    expect(from(c), 'the first is out').toEqual([0]);
    expect(Math.floor(c.legs()[0].x1)).toBe(20);
    while (c.burning(20, 20)) c.sim.tick();
    expect(c.legs(), 'and then on to the next').toHaveLength(1);
    expect(Math.floor(c.legs()[0].x1)).toBe(40);
  });

  it('a base’s fires go to the next nearest once it has lost its power', () => {
    const c = city(4, three);
    c.sim.tick();
    still();
    c.light(50, 40);
    c.sim.tick();
    expect(from(c)).toEqual([0]);
    c.raze(10, 4);
    c.sim.tick();
    expect(
      c
        .legs()
        .map((l) => !!l.home)
        .sort(),
      'one turns back, another sets out',
    ).toEqual([false, true]);
    while (c.burning(50, 40)) c.sim.tick();
    for (let k = 0; k < 12; k++) c.sim.tick();
    expect(c.legs()).toHaveLength(0);
  });

  it('go however far it is', () => {
    const c = city(4, [[10, 4]]);
    c.sim.tick();
    still();
    c.light(250, 60);
    let n = 0;
    while (c.burning(250, 60) && n++ < 60) c.sim.tick();
    expect(c.burning(250, 60)).toBe(false);
    expect(n * 5).toBeGreaterThan(240 / FIRE_HELI_SPEED + FIRE_HELI_DOUSE_S);
  });

  it('keep a step quick with a lot burning', () => {
    const c = city(
      4,
      Array.from({ length: 40 }, (_, k) => [8 + k * 6, 4] as [number, number]),
    );
    c.sim.tick();
    still();
    for (let y = 10; y < 60; y++) for (let x = 0; x < 250; x += 1 + (y % 3) + (x % 40 === 20 ? 12 : 0)) if ((c.world.get(x, y) & LOMASK) === 0) c.light(x, y);
    const t = performance.now();
    (c.sim as unknown as { sendHelis(): void }).sendHelis();
    const ms = performance.now() - t;
    console.log(
      `${c.world.tiles.filter((v) => (v & LOMASK) >= FIRE && (v & LOMASK) <= LASTFIRE).length} tiles burning, ${c.legs().length} helicopters: ${ms.toFixed(1)} ms`,
    );
    expect(ms).toBeLessThan(100);
  });

  it('turn home when the fire burns out on its own, or their base is gone', () => {
    const c = city(4, [[10, 4]]);
    c.sim.tick();
    still();
    c.light(120, 10);
    c.sim.tick();
    c.sim.tick();
    c.raze(10, 4);
    c.world.set(120, 10, 0);
    c.sim.tick();
    const l = c.legs()[0];
    expect(l.home).toBe(true);
    expect(l.x0, 'from where it was').toBeGreaterThan(20);
    expect(l.x0).toBeLessThan(60);
    for (let k = 0; k < 6; k++) c.sim.tick();
    expect(c.legs()).toHaveLength(0);
  });

  it('tells a leg once, as it starts', () => {
    const c = city(4, [[10, 4]]);
    c.sim.tick();
    still();
    c.light(60, 10);
    c.sim.tick();
    expect(c.sim.helis.takeStarted()).toHaveLength(1);
    c.sim.tick();
    expect(c.sim.helis.takeStarted()).toHaveLength(0);
  });

  it('cost their base’s upkeep, powered or not, and one that burns goes as any building', () => {
    const c = city(4, [[10, 4]]);
    /** What a budget line costs in a year of 12 steps. */
    const line = (k: 'services' | 'heliports'): number => {
      const was = c.p.yearBook?.[k] ?? 0;
      c.sim.tick();
      return 12 * ((c.p.yearBook?.[k] ?? 0) - was);
    };
    c.sim.tick();
    expect(line('heliports'), 'the one it has').toBeCloseTo(UPKEEP_HELIBASE, 3);
    const services = line('services');
    c.build('helibase', 60, 4);
    c.build('helibase', 100, 40); // (no power)
    expect(line('heliports'), 'on a line of its own').toBeCloseTo(3 * UPKEEP_HELIBASE, 3);
    expect(line('services'), 'not in services').toBeCloseTo(services, 3);
    expect(c.sim.ignite(60, 4)).toBe(true);
    expect(c.world.buildings.at(60, 4)).toBeUndefined();
  });
});

describe('the helicopter base', () => {
  it('covers what is around it as a fire station does, 2 tiles further', () => {
    expect([3, 4].map(heliportRange)).toEqual([16, 16]);
    /** Does a fire `d` tiles from the base spread to the park below it, on a roll that a station in reach stops? */
    const spreads = (d: number, powered = true): boolean => {
      const c = city(4, [[40, 20]], false);
      if (powered) {
        c.build('coal', 40, 12);
        for (let y = 15; y < 19; y++) c.build('wire', 40, y);
      }
      c.build('park', 40 + d, 20);
      c.build('park', 40 + d, 21);
      c.sim.tick();
      expect(c.p.stats.fireStations).toBe(powered ? 1 : 0);
      expect(c.sim.ignite(40 + d, 20)).toBe(true);
      const inside = c.sim as unknown as { fireStep(): void };
      inside.fireStep(); // (a fire burns for a tick before it spreads)
      vi.spyOn(Math, 'random').mockReturnValue(FIRE_SPREAD_P * 0.75);
      inside.fireStep();
      vi.restoreAllMocks();
      return c.burning(40 + d, 21);
    };
    expect([15, 16, 17].map((d) => spreads(d))).toEqual([false, false, true]);
    expect(spreads(10, false), 'without power').toBe(true);
  });
  it('can be built from the fourth lander on, up to HELIPORTS_MAX; before it the server knows of none', () => {
    const c = city(3, []);
    const build = (x: number) => applyBuild({ world: c.world, players: c.players } as never, c.p, 'helibase', x, 10, {});
    expect(build(20)).toMatchObject({ ok: false, msg: 'Unknown tool' });
    expect(unlockedOf(c.p)).not.toContain('helibase');
    c.p.fireLevel = 4;
    const funds = c.p.funds;
    expect([20, 30, 40].map((x) => build(x).ok)).toEqual([true, true, true]);
    expect(funds - c.p.funds).toBeGreaterThanOrEqual(3 * TOOLS.helibase.cost);
    expect(HELIPORTS_MAX).toBe(3);
    expect(build(50), 'a fourth').toMatchObject({ ok: false, msg: copy.buildRules.applyBuildRules.heliportsMax(HELIPORTS_MAX) });
    c.sim.tick();
    delete c.p.fireLevel; // (a fresh start)
    c.sim.tick();
    expect(build(50), 'and not after, whatever stands').toMatchObject({ ok: false, msg: 'Unknown tool' });
  });
});
