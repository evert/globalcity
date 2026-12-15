// Habitats on a Moon base (lunarlife.ts, moonbases.ts): the crew lives in the habitats with power, the rest in the
// parked landers, where they can't work. A habitat the crew lives in can't be taken up unless they have somewhere
// else to go (another habitat with power, or a lander's seats); a lander they live in can't fly home without them.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, LIFE_STEP_MS, PWRBIT, lunarSurface, moduleTool, nextSunChange, tileToLonLat, type Manifest } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';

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

/** A base of `crew` with `landers` parked, its modules waiting to be placed, its stocks for a while, at `t`. */
function setup(crew: number, landers: number, stock: Manifest, t: number) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'habitats-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, chunks: ['0,0'] } as unknown as PlayerRecord;
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, missions: [], stock, crew },
        stocks: { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 },
        landers: Array.from({ length: landers }, (_, i) => ({ pad: null, n: i + 1 })),
        lifeAt: t,
      },
    ]),
  );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 0, dirty: false } as unknown as Players;
  const mb = new MoonBases(file, { world, players }, { world: new World(512, 256), players: {} as Players });
  mb.launches = { hasDone: () => true } as unknown as Launches;
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  const build = (id: Parameters<typeof moduleTool>[0] | 'bulldozer', at: [number, number], now = t) =>
    mb.build(p, id === 'bulldozer' ? 'bulldozer' : moduleTool(id), ...at, now);
  const life = (now = t) => mb.mine(p, now)!.life!;
  return { mb, p, build, life };
}

describe('habitats', () => {
  it('the times', () => {
    expect(lunarSurface(lat, lon, DAY_T).sunUp).toBe(true);
    expect(lunarSurface(lat, lon, NIGHT_T).sunUp).toBe(false);
    expect(DAY_T % LIFE_STEP_MS).toBe(0);
  });

  it('crew with no habitat live in the lander, and can’t work', () => {
    const { mb, p, build, life } = setup(4, 1, { icemine: 1, solar: 2, habitat: 1 }, DAY_T);
    // the ice mine 2..6 x 2..6 with the arrays below it, touching
    expect(build('icemine', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 8)).ok).toBe(true);
    expect(build('solar', T(5, 8)).ok).toBe(true);
    const mine = life().modules.find((m) => m.id === 'icemine')!;
    expect(mb.setSwitch(p, mine.x, mine.y, undefined, undefined, 3, undefined, DAY_T), 'work can be given ahead').toBeNull();
    expect(life()).toMatchObject({ crew: 4, room: 0, housed: 0, inLander: 4, idle: 0, free: 1 });
    expect(life().modules.find((m) => m.id === 'icemine')).toMatchObject({ state: 'unstaffed', workers: 3, inLander: 3 });
    // a habitat where the arrays reach it, beside the mine: they move in, and go to work
    expect(build('habitat', T(8, 3)).ok).toBe(true);
    expect(life()).toMatchObject({ room: 10, housed: 4, inLander: 0, idle: 1 });
    expect(life().modules.find((m) => m.id === 'icemine')).toMatchObject({ state: 'running', workers: 3 });
    expect(life().modules.find((m) => m.id === 'icemine')!.inLander).toBeUndefined();
    expect(life().modules.find((m) => m.id === 'habitat')!.crew).toBe(4);
    // (the stocks' rates, kg an hour: the crew eats and drinks, the ice mine's 3 workers dig, nothing splits water)
    expect(life().rates.food).toBeCloseTo((-4 * 1.8) / 24, 9);
    expect(life().rates.water).toBeCloseTo((3 * 100 - 4 * 0.5) / 24, 9);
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
    const { mb, p, build, life } = setup(4, 1, { habitat: 1, solar: 1, icemine: 1 }, DAY_T);
    expect(build('habitat', T(3, 3)).ok).toBe(true);
    expect(build('solar', T(3, 6)).ok).toBe(true);
    expect(build('icemine', T(6, 3)).ok).toBe(true);
    const mine = life().modules.find((m) => m.id === 'icemine')!;
    expect(mb.setSwitch(p, mine.x, mine.y, undefined, true, 3, undefined, DAY_T)).toBeNull();
    expect(life().toLander, 'the forecast: they move into the lander at sunset').toBe(nextSunChange(lat, lon, DAY_T).at);
    mb.tick(NIGHT_T);
    const night = mb.mine(p, NIGHT_T)!;
    expect(night).toMatchObject({ crew: 4, stranded: null });
    expect(night.life).toMatchObject({ room: 0, housed: 0, inLander: 4, toLander: null });
    expect(night.life!.modules.find((m) => m.id === 'habitat')!.state).toBe('shed');
    // (the ice mine draws power too, and is shut down first)
    expect(night.life!.modules.find((m) => m.id === 'icemine')!.state).toMatch(/^(unstaffed|shed)$/);
    // the lander they live in flies home only with them aboard
    expect(mb.sendHome(p, 0, undefined, NIGHT_T)).toBe(
      '4 crew live in the lander, with no room in a habitat with power. Take 4 of them home on it, or make room in a habitat first',
    );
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
});
