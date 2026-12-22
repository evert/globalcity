// Habitats on a Moon base (lunarlife.ts, moonbases.ts): the crew lives in the habitats with power, the rest in the
// parked landers, where they can't work. A habitat the crew lives in can't be taken up unless they have somewhere
// else to go (another habitat with power, or a lander's seats); a lander they live in can't fly home without them.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CHUNK,
  ICE_KG_DAY,
  LIFE_STEP_MS,
  PWRBIT,
  SOLAR_NIGHT,
  copy,
  lunarSurface,
  moduleTool,
  nextSunChange,
  tileToLonLat,
  type Manifest,
} from '@globalcity/shared';
import { config } from '../src/config.ts';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { tickFlights } from './support/flights.ts';

const CX = 3,
  CY = 1;
/** a tile of the plot */
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
// the moon world is 512 x 256: the plot's middle, as the server finds the base's place
const { lat, lon } = tileToLonLat(CX * CHUNK + CHUNK / 2, CY * CHUNK + CHUNK / 2, 512, 256);
/** a lunar noon and midnight there, on the step grid: well inside the day and the night */
const sunrise = (() => {
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at;
})();
const DAY_T = sunrise + 3 * 86_400_000;
const NIGHT_T = nextSunChange(lat, lon, sunrise).at + 3 * 86_400_000;

/** A base of `crew` with `landers` parked (and `coming` crew on their way), its modules waiting to be placed, its
 *  stocks for a while, at `t`. */
function setup(crew: number, landers: number, stock: Manifest, t: number, coming = 0) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'habitats-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, stats: {}, chunks: ['0,0'] } as unknown as PlayerRecord;
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, stock, crew },
        missions: coming ? [{ manifest: {}, crew: coming, launchAt: t, landAt: t, n: landers + 1, bare: true }] : [],
        stocks: { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 },
        landers: Array.from({ length: landers }, (_, i) => ({ pad: null, n: i + 1 })),
        lifeAt: t,
      },
    ]),
  );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 0, dirty: false } as unknown as Players;
  const moon = { world: new World(512, 256), players: {} as Players };
  const toasts: string[] = [];
  const open = (): MoonBases => {
    const mb = new MoonBases(file, { world, players }, moon);
    mb.launches = { hasDone: () => true } as unknown as Launches;
    tickFlights(mb);
    mb.hooks = { changed: () => {}, changedFor: () => {}, toast: (m) => void toasts.push(m.msg), science: () => {} };
    return mb;
  };
  const mb = open();
  const build = (id: Parameters<typeof moduleTool>[0] | 'bulldozer', at: [number, number], now = t) =>
    mb.build(p, id === 'bulldozer' ? 'bulldozer' : moduleTool(id), ...at, now);
  const life = (now = t) => mb.mine(p, now)!.life!;
  return { mb, p, build, life, toasts, file, open };
}

describe('habitats', () => {
  it('the times', () => {
    expect(lunarSurface(lat, lon, DAY_T).sunUp).toBe(true);
    expect(lunarSurface(lat, lon, NIGHT_T).sunUp).toBe(false);
    expect(DAY_T % LIFE_STEP_MS).toBe(0);
  });

  it('a solar array placed at night comes with a warning', () => {
    expect(setup(4, 1, { solar: 1 }, NIGHT_T).build('solar', T(3, 3))).toMatchObject({ ok: true, msg: SOLAR_NIGHT });
    expect(setup(4, 1, { solar: 1 }, DAY_T).build('solar', T(3, 3)).msg).toBeUndefined();
  });

  it('crew with no habitat live in the lander, and get no work', () => {
    const { mb, p, build, life } = setup(4, 1, { icemine: 1, solar: 2, habitat: 1 }, DAY_T);
    // the ice mine 2..6 x 2..6 with the arrays below it, touching
    expect(build('icemine', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 8)).ok).toBe(true);
    expect(build('solar', T(5, 8)).ok).toBe(true);
    const mine = life().modules.find((m) => m.id === 'icemine')!;
    expect(mb.setSwitch(p, mine.x, mine.y, undefined, undefined, 3, undefined, DAY_T)).toBe(copy.lunarlife.cantHire.noOneCanWork);
    expect(life()).toMatchObject({ crew: 4, room: 0, housed: 0, inLander: 4, idle: 0, free: 0 });
    expect(life().modules.find((m) => m.id === 'icemine')).toMatchObject({ state: 'unstaffed', workers: 0 });
    // a habitat where the arrays reach it, beside the mine: they move in, and can go to work
    expect(build('habitat', T(8, 3)).ok).toBe(true);
    expect(life()).toMatchObject({ room: 10, housed: 4, inLander: 0, idle: 4, free: 4 });
    expect(mb.setSwitch(p, mine.x, mine.y, undefined, undefined, 3, undefined, DAY_T)).toBeNull();
    expect(life()).toMatchObject({ idle: 1, free: 1 });
    expect(life().modules.find((m) => m.id === 'icemine')).toMatchObject({ state: 'running', workers: 3 });
    expect(life().modules.find((m) => m.id === 'habitat')!.crew).toBe(4);
    // (the stocks' rates, kg an hour: the crew eats and drinks, the ice mine's 3 workers dig, nothing splits water)
    expect(life().rates.food).toBeCloseTo((-4 * 1.8) / 24, 9);
    expect(life().rates.water).toBeCloseTo((3 * ICE_KG_DAY - 4 * 0.5) / 24, 9);
  });

  it('a new lab runs at night; one saved as off at night stays so', () => {
    const { mb, p, build, life, file, open } = setup(4, 1, { habitat: 1, solar: 2, lab: 1 }, DAY_T);
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 6)).ok).toBe(true);
    expect(build('solar', T(5, 6)).ok).toBe(true);
    expect(build('lab', T(6, 3)).ok).toBe(true);
    const lab = life().modules.find((m) => m.id === 'lab')!;
    expect(lab.night).toBe(true);
    // (put to work: its night setting is saved with it from then on)
    expect(mb.setSwitch(p, lab.x, lab.y, undefined, undefined, 1, undefined, DAY_T)).toBeNull();
    const saved = () => (JSON.parse(fs.readFileSync(file, 'utf8')) as { switches: Record<string, unknown> }[])[0].switches[`${lab.x},${lab.y}`];
    expect(saved()).toMatchObject({ night: true, workers: 1 });
    expect(mb.setSwitch(p, lab.x, lab.y, undefined, false, undefined, undefined, DAY_T)).toBeNull();
    expect(saved()).toMatchObject({ night: false, workers: 1 });
    const again = open()
      .mine(p, DAY_T)!
      .life!.modules.find((m) => m.id === 'lab')!;
    expect(again).toMatchObject({ night: false, workers: 1 });
  });

  it('a habitat the crew lives in goes only if they fit in the other habitats with power, or the landers', () => {
    const { build, life } = setup(8, 1, { habitat: 2, solar: 2 }, DAY_T);
    // habitat A 2..4 x 2..4, the arrays below; habitat B 5..7 x 2..4 beside A, later
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 6)).ok).toBe(true);
    expect(build('solar', T(5, 6)).ok).toBe(true);
    expect(life()).toMatchObject({ crew: 8, room: 10, housed: 8, inLander: 0 });
    // 8 crew, a lander seats 4
    const no = build('bulldozer', T(3, 3));
    expect(no).toMatchObject({ ok: false, msg: '8 crew live here. Make room in another habitat, or land a lander for them first' });
    expect(life().room, 'still there').toBe(10);
    // with room in another, it goes, and the crew moves there
    expect(build('habitat', T(6, 3)).ok).toBe(true);
    expect(
      life()
        .modules.filter((m) => m.id === 'habitat')
        .map((m) => m.crew),
    ).toEqual([8, 0]);
    expect(build('bulldozer', T(3, 3)).ok).toBe(true);
    expect(life()).toMatchObject({ room: 10, housed: 8, inLander: 0 });
    expect(
      life()
        .modules.filter((m) => m.id === 'habitat')
        .map((m) => m.crew),
    ).toEqual([8]);
    expect(build('bulldozer', T(6, 3)).ok, 'the last one: no').toBe(false);
  });

  it('crew can move into a lander to clear a habitat: they stop work', () => {
    const { build, life } = setup(4, 1, { habitat: 1, solar: 1 }, DAY_T);
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 6)).ok).toBe(true);
    expect(life()).toMatchObject({ housed: 4, inLander: 0 });
    expect(build('bulldozer', T(3, 3)).ok, '4 seats for 4').toBe(true);
    expect(life()).toMatchObject({ room: 0, housed: 0, inLander: 4 });
  });

  it('a habitat with no power houses no one, and is never kept for its crew', () => {
    const { build, life } = setup(8, 0, { habitat: 1, solar: 1 }, DAY_T);
    // (a solar array apart: the habitat is linked to nothing that makes power)
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(20, 20)).ok).toBe(true);
    expect(life()).toMatchObject({ room: 0, inLander: 8 });
    expect(life().modules.find((m) => m.id === 'habitat')).toMatchObject({ state: 'dark', crew: 0 });
    expect(build('bulldozer', T(3, 3)).ok).toBe(true);
  });

  it('at night a habitat on the sun alone sends its crew to the lander: no work, but no crisis while it seats them', () => {
    const { mb, p, build, life, toasts } = setup(4, 1, { habitat: 1, solar: 1, icemine: 1 }, DAY_T);
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 6)).ok).toBe(true);
    expect(build('icemine', T(6, 3)).ok).toBe(true);
    const mine = life().modules.find((m) => m.id === 'icemine')!;
    expect(mb.setSwitch(p, mine.x, mine.y, undefined, true, 3, undefined, DAY_T)).toBeNull();
    mb.tick(NIGHT_T);
    const night = mb.mine(p, NIGHT_T)!;
    expect(night).toMatchObject({ crew: 4, stranded: null });
    expect(night.life).toMatchObject({ room: 0, housed: 0, inLander: 4, free: 0 });
    expect(night.life!.modules.find((m) => m.id === 'habitat')!.state).toBe('shed');
    // (crew in a lander get no work: the ice mine's is freed, and the mayor told)
    expect(night.life!.modules.find((m) => m.id === 'icemine')).toMatchObject({ workers: 0 });
    expect(toasts).toContain(copy.moonEvents.fitHoused.someYourMoonCrewMoved(3));
    // the lander they live in flies home only with them aboard
    expect(mb.sendHome(p, 0, undefined, NIGHT_T)).toBe(copy.moonEvents.sendHome.crewLiveInLanderS(4, 1, 4));
    // (a Moon lander seats 4, as ever: Mars's 8 are Mars's)
    expect(night.life!.seats).toBe(4);
    expect(mb.sendHome(p, 5, undefined, NIGHT_T)).toBe(copy.moonEvents.sendHome.landerSeats(4, 4));
    expect(mb.sendHome(p, 4, undefined, NIGHT_T)).toBeNull();
    expect(mb.mine(p, NIGHT_T)!.crew).toBe(0);
  });

  it('with more crew than the landers seat, a habitat shut down for power is the power running out', () => {
    const { mb, p, build } = setup(6, 1, { habitat: 1, solar: 1 }, DAY_T);
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 6)).ok).toBe(true);
    mb.tick(NIGHT_T);
    // (4 flew home on the lander; 2 wait for rescue)
    expect(mb.mine(p, NIGHT_T)).toMatchObject({ crew: 2, stranded: { resource: 'power' } });
    expect(Object.values(mb.mine(p, NIGHT_T)!.life!.rates), 'frozen while they wait').toEqual([0, 0, 0, 0, 0]);
  });

  it('never more jobs than crew: with everyone at work, one comes off before another goes on', () => {
    const { mb, p, build, life } = setup(4, 1, { habitat: 1, solar: 2, icemine: 1, lab: 1 }, DAY_T);
    // habitat 2..4 x 2..4, the ice mine 5..9 x 2..6 beside it, the lab 10..12 x 2..4 beside that, the arrays below
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('icemine', T(6, 3)).ok).toBe(true);
    expect(build('lab', T(11, 3)).ok).toBe(true);
    expect(build('solar', T(3, 6)).ok).toBe(true);
    expect(build('solar', T(3, 8)).ok).toBe(true);
    const at = (id: string) => life().modules.find((m) => m.id === id)!;
    const work = (id: string, n: number) => mb.setSwitch(p, at(id).x, at(id).y, undefined, undefined, n, undefined, DAY_T);
    expect(work('icemine', 3)).toBeNull();
    expect(work('lab', 1)).toBeNull();
    expect(life()).toMatchObject({ crew: 4, housed: 4, idle: 0, free: 0 });
    expect(work('lab', 2)).toBe('Everyone has a job: take someone off another module first');
    expect(at('lab').workers).toBe(1);
    // taking one off always works; then there's one free
    expect(work('icemine', 2)).toBeNull();
    expect(life()).toMatchObject({ free: 1 });
    expect(work('lab', 2)).toBeNull();
    expect(work('lab', 3)).toBe('Everyone has a job: take someone off another module first');
    expect(work('lab', 0)).toBeNull();
  });

  it('crew on their way get no work till they land', () => {
    const odds = config.bareCrashOdds;
    config.bareCrashOdds = 0;
    try {
      const { mb, p, build, life, toasts, open } = setup(8, 1, { habitat: 1, solar: 2, he3mine: 1, lab: 1 }, DAY_T, 4);
      mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
      // habitat 2..4 x 2..4, the helium 3 mine 5..12 x 2..9 beside it, the lab beside that, the arrays below
      expect(build('habitat', T(3, 3)).ok).toBe(true);
      expect(build('he3mine', T(6, 3)).ok).toBe(true);
      expect(build('lab', T(14, 3)).ok).toBe(true);
      expect(build('solar', T(3, 6)).ok).toBe(true);
      expect(build('solar', T(3, 8)).ok).toBe(true);
      const mine = (now = DAY_T) => life(now).modules.find((m) => m.id === 'he3mine')!;
      const work = (n: number, now = DAY_T) => mb.setSwitch(p, mine(now).x, mine(now).y, undefined, undefined, n, undefined, now);
      // 8 there and 4 coming, room for 10: only the 8 there can work
      expect(life()).toMatchObject({ crew: 8, room: 10, housed: 8, free: 8 });
      expect(work(9)).toBe(copy.lunarlife.cantHire.everyoneHasJob);
      expect(work(8)).toBeNull();
      expect(life()).toMatchObject({ idle: 0, free: 0 });
      // a save from before, with work given ahead to those on their way: freed on load, and the mayor isn't told
      const b = (mb as unknown as { bases: Map<string, { switches: Record<string, { workers?: number }> }> }).bases.get('b1')!;
      b.switches[`${mine().x},${mine().y}`].workers = 10;
      (mb as unknown as { save(): void }).save();
      const told = toasts.length;
      expect(
        open()
          .mine(p, DAY_T)!
          .life!.modules.find((m) => m.id === 'he3mine'),
      ).toMatchObject({ workers: 8 });
      expect(toasts.length, 'not told').toBe(told);
      b.switches[`${mine().x},${mine().y}`].workers = 8;
      // landed (its flight takes 8 hours): 12 there, room for 10, so 2 more can work, given by the mayor
      const now = DAY_T + 9 * 3_600_000;
      mb.tick(now);
      expect(life(now)).toMatchObject({ crew: 12, room: 10, free: 2 });
      expect(mine(now).workers).toBe(8);
      expect(work(9, now)).toBeNull();
      const lab = life(now).modules.find((m) => m.id === 'lab')!;
      expect(mb.setSwitch(p, lab.x, lab.y, undefined, undefined, 1, undefined, now)).toBeNull();
      expect(mb.setSwitch(p, lab.x, lab.y, undefined, undefined, 2, undefined, now)).toBe(copy.lunarlife.cantHire.habitatsWithPowerHouse(10));
      expect(life(now).free).toBe(0);
    } finally {
      config.bareCrashOdds = odds;
    }
  });

  it('a habitat’s power taken: the work of the crew who move into the lander is freed', () => {
    const { mb, p, build, life, toasts, open } = setup(4, 1, { habitat: 1, solar: 1, icemine: 1 }, DAY_T);
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 6)).ok).toBe(true);
    expect(build('icemine', T(6, 3)).ok).toBe(true);
    const mine = () => life().modules.find((m) => m.id === 'icemine')!;
    expect(mb.setSwitch(p, mine().x, mine().y, undefined, undefined, 3, undefined, DAY_T)).toBeNull();
    expect(build('bulldozer', T(3, 6)).ok).toBe(true);
    expect(life()).toMatchObject({ room: 0, inLander: 4, free: 0 });
    expect(mine().workers).toBe(0);
    expect(toasts).toContain(copy.moonEvents.fitHoused.someYourMoonCrewMoved(3));
    // a save from before (work kept by crew in a lander): freed on load
    const b = (mb as unknown as { bases: Map<string, { switches: Record<string, { workers?: number }> }> }).bases.get('b1')!;
    b.switches[`${mine().x},${mine().y}`].workers = 3;
    (mb as unknown as { save(): void }).save();
    expect(
      open()
        .mine(p, DAY_T)!
        .life!.modules.find((m) => m.id === 'icemine'),
    ).toMatchObject({ workers: 0 });
  });

  it('by night a fuel cell plant can get its worker from the lander, when that gives their habitat power', () => {
    const { mb, p, build, life } = setup(4, 1, { habitat: 1, fuelcell: 1, lab: 1 }, NIGHT_T);
    const b = (mb as unknown as { bases: Map<string, { stocks: { hydrogen: number } }> }).bases.get('b1')!;
    b.stocks.hydrogen = 50;
    // habitat 2..4 x 2..4, the fuel cell plant 5..7 x 2..3 beside it, the lab below the habitat
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('fuelcell', T(6, 3)).ok).toBe(true);
    expect(build('lab', T(3, 6)).ok).toBe(true);
    expect(life(NIGHT_T)).toMatchObject({ room: 0, inLander: 4, free: 0 });
    const at = (id: string) => life(NIGHT_T).modules.find((m) => m.id === id)!;
    expect(at('fuelcell').hire).toBe(true);
    expect(at('lab').hire).toBeUndefined();
    expect(mb.setSwitch(p, at('lab').x, at('lab').y, undefined, undefined, 1, undefined, NIGHT_T)).toBe(copy.lunarlife.cantHire.noOneCanWork);
    expect(mb.setSwitch(p, at('fuelcell').x, at('fuelcell').y, undefined, undefined, 1, undefined, NIGHT_T)).toBeNull();
    expect(life(NIGHT_T)).toMatchObject({ room: 10, housed: 4, free: 3 });
    expect(at('fuelcell')).toMatchObject({ state: 'running', workers: 1 });
  });
});

describe('a habitat switched off', () => {
  /** Two habitats and the ice mine in the sun, `crew` there and `landers` parked. */
  function two(crew: number, landers: number, coming = 0) {
    const s = setup(crew, landers, { habitat: 2, solar: 4, icemine: 1 }, DAY_T, coming);
    // habitats 2..4 and 5..7 x 2..4, the ice mine 8..12 x 2..6 beside them, the arrays below
    expect(s.build('habitat', T(3, 3)).ok).toBe(true);
    expect(s.build('habitat', T(6, 3)).ok).toBe(true);
    expect(s.build('icemine', T(9, 3)).ok).toBe(true);
    for (const x of [3, 5, 7]) expect(s.build('solar', T(x, 6)).ok).toBe(true);
    expect(s.build('solar', T(3, 8)).ok).toBe(true);
    const habs = (now = DAY_T) => s.life(now).modules.filter((m) => m.id === 'habitat');
    const set = (i: number, on: boolean, now = DAY_T) => s.mb.setSwitch(s.p, habs(now)[i].x, habs(now)[i].y, on, undefined, undefined, undefined, now);
    const mine = (now = DAY_T) => s.life(now).modules.find((m) => m.id === 'icemine')!;
    const work = (n: number) => s.mb.setSwitch(s.p, mine().x, mine().y, undefined, undefined, n, undefined, DAY_T);
    return { ...s, habs, set, mine, work };
  }
  const REFUSED = 'The crew doesn’t fit in the other habitats and landers';

  it('saves its power, and its crew moves to the other one; on again, it’s as before', () => {
    const { set, habs, life, work, mine } = two(8, 1);
    expect(work(3)).toBeNull();
    const before = life();
    expect(before).toMatchObject({ room: 20, housed: 8, idle: 5 });
    expect(habs().map((m) => m.crew)).toEqual([8, 0]);
    expect(set(0, false)).toBeNull();
    expect(life()).toMatchObject({ room: 10, housed: 8, inLander: 0, idle: 5, free: 5 });
    expect(life().power.load).toBeCloseTo(before.power.load - 5, 9);
    expect(habs()).toMatchObject([
      { on: false, state: 'off', crew: 0 },
      { on: true, state: 'running', crew: 8 },
    ]);
    expect(mine(), 'no one stops work').toMatchObject({ state: 'running', workers: 3 });
    expect(life().caps, 'it still stores').toEqual(before.caps);
    expect(set(0, true)).toBeNull();
    expect(life()).toEqual(before);
  });

  it('with no other, its crew moves to the lander’s seats and their jobs are freed; on again they move back', () => {
    const { set, life, work, mine, toasts, mb, p } = two(4, 1);
    expect(work(3)).toBeNull();
    expect(set(1, false)).toBeNull();
    expect(toasts).toEqual([]);
    expect(set(0, false)).toBeNull();
    expect(life()).toMatchObject({ room: 0, housed: 0, inLander: 4, idle: 0, free: 0, runsOut: expect.not.objectContaining({ resource: 'power' }) });
    expect(mine().workers).toBe(0);
    expect(toasts).toContain(copy.moonEvents.fitHoused.someYourMoonCrewMoved(3));
    // the lander they live in stays
    expect(mb.sendHome(p, 0, undefined, DAY_T)).toMatch(/^4 crew live in the lander/);
    const at = life().modules.find((m) => m.id === 'lander');
    if (at) expect(mb.scrapLander(p, at.x, at.y, DAY_T)).toMatch(/^4 crew live in landers/);
    expect(mb.mine(p, DAY_T)!.life!.landers).toBe(1);
    expect(set(0, true)).toBeNull();
    expect(life()).toMatchObject({ room: 10, housed: 4, inLander: 0, free: 4 });
  });

  it('is refused when the crew wouldn’t fit in the other habitats and the landers’ seats', () => {
    const { set, habs, build, life } = two(14, 1);
    expect(set(0, false), '10 and 4 seats').toBeNull();
    expect(life()).toMatchObject({ housed: 10, inLander: 4 });
    expect(set(1, false)).toBe(REFUSED);
    expect(habs()[1].on).toBe(true);
    // nor can the other one be taken up
    expect(build('bulldozer', T(6, 3)).ok).toBe(false);
    // (the one that's off can: no one lives in it)
    expect(build('bulldozer', T(3, 3)).ok).toBe(true);
    const full = two(15, 1);
    expect(full.set(0, false)).toBe(REFUSED);
    expect(full.set(1, false)).toBe(REFUSED);
    expect(full.life()).toMatchObject({ room: 20, housed: 15 });
  });

  it('a lander goes home with those the rest couldn’t seat', () => {
    const { set, mb, p, life } = two(14, 2);
    expect(set(0, false)).toBeNull();
    expect(mb.sendHome(p, 0, undefined, DAY_T), 'the other lander seats the 4').toBeNull();
    expect(life()).toMatchObject({ landers: 1, housed: 10, inLander: 4 });
    expect(mb.sendHome(p, 3, undefined, DAY_T)).toMatch(/Take 4 of them home/);
    expect(mb.sendHome(p, 4, undefined, DAY_T)).toBeNull();
    expect(life()).toMatchObject({ crew: 10, landers: 0, housed: 10, inLander: 0 });
  });

  it('counts as room for crew on a launch: it can be switched on for them', () => {
    const { set, mb, p } = two(10, 0);
    (mb as unknown as { earth: { players: { science: number } } }).earth.players.science = 1e15;
    expect(set(1, false)).toBeNull();
    expect(mb.launch(p, { water: 100 }, 4, DAY_T)).toBeNull();
    expect(mb.mine(p, DAY_T)!.life).toMatchObject({ room: 10 });
    expect(mb.mine(p, DAY_T)!.inFlight[0]).toMatchObject({ crew: 4 });
  });

  it('crew who land while it’s off live in their lander till it’s on', () => {
    const odds = config.bareCrashOdds;
    config.bareCrashOdds = 0;
    try {
      const { set, mb, p, life } = two(10, 0, 4);
      mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
      expect(set(1, false)).toBeNull();
      expect(life()).toMatchObject({ crew: 10, room: 10, free: 10 });
      // (its flight takes 8 hours)
      const now = DAY_T + 9 * 3_600_000;
      mb.tick(now);
      expect(life(now)).toMatchObject({ crew: 14, landers: 1, room: 10, housed: 10, inLander: 4 });
      expect(mb.mine(p, now)!.stranded).toBeNull();
      expect(set(1, true, now)).toBeNull();
      expect(life(now)).toMatchObject({ room: 20, housed: 14, inLander: 0 });
    } finally {
      config.bareCrashOdds = odds;
    }
  });

  it('only free crew who live in a habitat clean the arrays', () => {
    const { set, mb, p, life } = two(4, 1);
    const b = (mb as unknown as { bases: Map<string, { switches: Record<string, object> }> }).bases.get('b1')!;
    const solar = life().modules.find((m) => m.id === 'solar')!;
    b.switches[`${solar.x},${solar.y}`] = { on: true, night: true, dust: 0.3 };
    expect(mb.mine(p, DAY_T)!.cleaning).toBeDefined();
    set(0, false);
    expect(mb.mine(p, DAY_T)!.cleaning).toBeDefined();
    set(1, false);
    expect(mb.mine(p, DAY_T)!.cleaning).toBeUndefined();
  });

  it('stays off over a restart; a save from before has them all on', () => {
    const { set, habs, mb, p, open } = two(8, 1);
    const states = (m: MoonBases) => m.mine(p, DAY_T)!.life!.modules.flatMap((q) => (q.id === 'habitat' ? [q.state] : []));
    (mb as unknown as { save(): void }).save();
    expect(states(open())).toEqual(['running', 'running']);
    expect(set(0, false)).toBeNull();
    expect(states(open())).toEqual(['off', 'running']);
    expect(habs()[0].on).toBe(false);
  });

  it('in standby it can be switched, and has no room', () => {
    const { set, life } = two(0, 1);
    expect(life().room).toBe(20);
    expect(set(0, false)).toBeNull();
    expect(life()).toMatchObject({ crew: 0, room: 10 });
  });

  it('the power lost in the only one on: switching the other on gets the stranded crew out of it', () => {
    // habitat A in the sun; habitat B apart on a charged fuel cell plant, off
    const { mb, p, build, life } = setup(6, 0, { habitat: 2, solar: 1, fuelcell: 1 }, DAY_T);
    const b = (mb as unknown as { bases: Map<string, { stocks: { hydrogen: number; oxygen: number } }> }).bases.get('b1')!;
    Object.assign(b.stocks, { hydrogen: 100, oxygen: 1000 });
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 6)).ok).toBe(true);
    expect(build('habitat', T(20, 20)).ok).toBe(true);
    expect(build('fuelcell', T(23, 20)).ok).toBe(true);
    const at = (id: string, k = 0) => life().modules.filter((m) => m.id === id)[k];
    const fc = at('fuelcell'),
      hab = at('habitat', 1);
    expect(mb.setSwitch(p, fc.x, fc.y, undefined, undefined, 1, undefined, DAY_T)).toBeNull();
    const dusk = nextSunChange(lat, lon, DAY_T).at;
    expect(mb.setSwitch(p, hab.x, hab.y, false, undefined, undefined, undefined, DAY_T)).toBeNull();
    expect(life().runsOut?.resource, 'not said ahead').not.toBe('power');
    const out = { at: dusk + LIFE_STEP_MS };
    mb.tick(out.at);
    expect(mb.mine(p, out.at)).toMatchObject({ crew: 6, stranded: { resource: 'power' } });
    expect(mb.setSwitch(p, hab.x, hab.y, true, undefined, undefined, undefined, out.at)).toBeNull();
    expect(mb.setSwitch(p, fc.x, fc.y, undefined, undefined, 1, undefined, out.at)).toBeNull();
    const next = out.at + LIFE_STEP_MS;
    mb.tick(next);
    expect(mb.mine(p, next)).toMatchObject({ crew: 6, stranded: null, life: { housed: 6 } });
  });
});
