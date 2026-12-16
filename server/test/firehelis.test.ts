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
  heliNow,
  helipadAt,
  type HeliLeg,
  type ToolId,
} from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Sim } from '../src/sim.ts';
import { applyBuild } from '../src/tools.ts';

const W = 256;

/** A city of four plots along the top with fire stations on one power line, its mayor's landers done. */
function city(landers: number, stations: [number, number][], powered = true) {
  const world = new World(W, 128);
  const players = new Players(world, new Places());
  const sim = new Sim(world, players, { randomFires: false });
  const p = players.create('Firewatch');
  p.funds = 10_000_000;
  p.peakPop = 1_000_000;
  p.fireLevel = landers;
  for (let cx = 0; cx < 4; cx++) expect(players.claim(p, cx, 0).ok).toBe(true);
  const build = (tool: ToolId, x: number, y: number): void =>
    void expect(applyBuild({ world, players } as never, p, tool, x, y, { ignoreMilestones: true }), `${tool} at ${x},${y}`).toMatchObject({ ok: true });
  if (powered) {
    build('coal', 2, 2);
    for (let x = 5; x < 250; x++) build('wire', x, 2);
  }
  for (const [x, y] of stations) build('fire', x, y);
  /** Set a park on fire there. */
  const light = (x: number, y: number): void => {
    build('park', x, y);
    expect(sim.ignite(x, y)).toBe(true);
  };
  const id = (x: number, y: number): number => world.get(x, y) & LOMASK;
  const burning = (x: number, y: number): boolean => id(x, y) >= FIRE && id(x, y) <= LASTFIRE;
  const legs = (): HeliLeg[] => sim.helis.legs();
  return { world, players, sim, p, light, id, burning, legs };
}
/** No fire spreads or burns out by itself (chance(p) is r < p). */
const still = () => vi.spyOn(Math, 'random').mockReturnValue(0.999);
afterEach(() => void vi.restoreAllMocks());

describe('the fire helicopters', () => {
  it('go from the nearest station, put the fire out and fly home', () => {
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

  it('come with the fourth lander, and need a powered station', () => {
    for (const [landers, powered] of [
      [3, true],
      [4, false],
    ] as const) {
      const c = city(landers, [[10, 4]], powered);
      c.sim.tick();
      still();
      c.light(30, 10);
      for (let k = 0; k < 10; k++) c.sim.tick();
      expect(c.legs(), `${landers} landers, power ${powered}`).toHaveLength(0);
      expect(c.burning(30, 10)).toBe(true);
    }
  });

  const three: [number, number][] = [
    [10, 4],
    [100, 4],
    [200, 4],
  ];
  /** Which stations' helicopters are out (their leg started from its roof). */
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
    // (midway between the first two stations: some tiles nearer the one, some the other, all one blaze)
    for (const x of [51, 53, 55, 57, 59]) c.light(x, 20);
    let most = 0;
    for (let k = 0; (k < 60 && c.p.stats.fires !== 0) || k === 0; k++) {
      c.sim.tick();
      most = Math.max(most, c.legs().length);
    }
    expect(most).toBe(1);
    expect(c.p.stats.fires).toBe(0);
  });

  it('a fire waits for its own station’s, though another is free', () => {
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

  it('a station’s fires go to the next nearest once it has lost its power', () => {
    const c = city(4, three);
    c.sim.tick();
    still();
    c.light(50, 40);
    c.sim.tick();
    expect(from(c)).toEqual([0]);
    for (let y = 3; y <= 5; y++) for (let x = 9; x <= 11; x++) c.world.set(x, y, 0);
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

  it('turn home when the fire burns out on its own, or their station is gone', () => {
    const c = city(4, [[10, 4]]);
    c.sim.tick();
    still();
    c.light(120, 10);
    c.sim.tick();
    c.sim.tick();
    for (let y = 3; y <= 5; y++) for (let x = 9; x <= 11; x++) c.world.set(x, y, 0);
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
});
