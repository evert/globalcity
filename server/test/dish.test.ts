// The radio dish as a tracking station (moonbases.ts, lunar.ts TRACKED_TRIP): while a base's dish runs (powered, on),
// a lander launched to it, or flying home from it, takes 10% less time. The share is fixed at launch: the dish going
// dark mid-flight changes nothing, nor does a restart that re-times the landers for a new MISSION_SPEED. A base gets
// one dish: packed once, placed once.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CHUNK,
  FLIGHT_MS,
  HOME_MS,
  SPACEPORT_COOLDOWN_MS,
  TRACKED_TRIP,
  landerUp,
  moduleTool,
  nextSunChange,
  tileToLonLat,
  PWRBIT,
  type Manifest,
  homeward,
} from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { SpaceFlights } from '../src/spaceflights.ts';
import { World } from '../src/world.ts';
import { config } from '../src/config.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { tickFlights } from './support/flights.ts';

const CX = 3,
  CY = 1;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
const { lat, lon } = tileToLonLat(CX * CHUNK + CHUNK / 2, CY * CHUNK + CHUNK / 2, 512, 256);
const sunrise = (() => {
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at;
})();
/** a lunar morning: a day of sun ahead */
const DAY_T = sunrise + 86_400_000;
const speed = config.missionSpeed;
const time = (usual: number, trip = 1) => Math.round((usual * trip) / speed);

afterEach(() => {
  config.missionSpeed = speed;
});

/** A landed base of four crew with a lander parked, a habitat and two solar arrays placed (habitat 9..11 x 9..11,
 *  solar 12..15 x 9..10) and a free pad (40..43), and `stock` waiting. */
function setup(stock: Manifest) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dish-')), 'moonbases.json');
  const p = {
    id: 'p1',
    name: 'Mayor',
    cityName: 'Testville',
    color: '#f00',
    funds: 50_000_000,
    stats: { funds: 50_000_000 },
    chunks: ['0,0'],
  } as unknown as PlayerRecord;
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, stock: { habitat: 1, solar: 2, pad: 1, ...stock }, crew: 4 },
        stocks: { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 },
        landers: [{ pad: null, n: 1 }],
        lifeAt: DAY_T,
        launches: 1,
      },
    ]),
  );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 1e15, dirty: false } as unknown as Players;
  const moon = { world: new World(512, 256) };
  const mb = new MoonBases(file, { world, players }, moon, () => 0.5);
  mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
  tickFlights(mb);
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  const build = (id: Parameters<typeof moduleTool>[0], at: [number, number]) => mb.build(p, moduleTool(id), ...at, DAY_T);
  for (const [id, at] of [
    ['habitat', T(10, 10)],
    ['solar', T(13, 10)],
    ['solar', T(15, 10)],
    ['pad', T(41, 41)],
  ] as const)
    expect(build(id, at).ok, id).toBe(true);
  const mine = () => mb.mine(p, DAY_T)!;
  const landers = () => mb.flights.all().filter((f) => f.kind === 'lander');
  return { mb, p, file, world, players, moon, build, mine, landers };
}

describe('the radio dish tracks the landers', () => {
  it('a running dish shortens a lander’s flight to the base, fixed at launch', () => {
    const s = setup({ dish: 1 });
    // (beside the solar arrays: 16..18 x 9..11)
    expect(s.build('dish', T(17, 10)).ok).toBe(true);
    const dish = s.mine().life!.modules.find((m) => m.id === 'dish')!;
    expect(dish.state).toBe('running');
    expect(s.mine().tracking).toBe(true);
    expect(s.mb.launch(s.p, { solar: 1 }, 0, DAY_T)).toBeNull();
    const [f] = s.landers();
    expect(f.trip).toBe(TRACKED_TRIP);
    expect(f.arriveAt - f.launchAt).toBe(time(FLIGHT_MS, TRACKED_TRIP));
    expect(f.arriveAt - f.launchAt).toBeLessThan(time(FLIGHT_MS));

    // the dish switched off mid-flight: the lander keeps its time
    expect(s.mb.setSwitch(s.p, dish.x, dish.y, false, undefined, undefined, undefined, DAY_T + 1000)).toBeNull();
    expect(s.mb.mine(s.p, DAY_T + 1000)!.tracking).toBe(false);
    s.mb.tick(DAY_T + 2000);
    expect(s.landers()[0].arriveAt - f.launchAt).toBe(time(FLIGHT_MS, TRACKED_TRIP));

    // a restart at another mission speed re-times it, keeping its share
    config.missionSpeed = speed * 2;
    const again = new SpaceFlights(path.join(path.dirname(s.file), 'flights.json'));
    const g = again.all().find((x) => x.id === f.id)!;
    expect(g.arriveAt - g.launchAt).toBe(Math.round((FLIGHT_MS * TRACKED_TRIP) / (speed * 2)));
  });

  it('a dish with no power doesn’t', () => {
    const s = setup({ dish: 1 });
    // (far from the arrays: nothing links it)
    expect(s.build('dish', T(30, 30)).ok).toBe(true);
    expect(s.mine().life!.modules.find((m) => m.id === 'dish')!.state).toBe('dark');
    expect(s.mine().tracking).toBe(false);
    expect(s.mb.launch(s.p, { solar: 1 }, 0, DAY_T)).toBeNull();
    const [f] = s.landers();
    expect(f.trip).toBeUndefined();
    expect(f.arriveAt - f.launchAt).toBe(time(FLIGHT_MS));
  });

  it('flights home from a tracking base are shorter too', () => {
    const tracked = setup({ dish: 1 });
    expect(tracked.build('dish', T(17, 10)).ok).toBe(true);
    expect(tracked.mb.sendHome(tracked.p, 2, undefined, DAY_T)).toBeNull();
    const [h] = tracked.landers();
    expect(homeward(h)).toBe(true);
    expect(h.trip).toBe(TRACKED_TRIP);
    expect(h.arriveAt - h.launchAt).toBe(time(HOME_MS, TRACKED_TRIP));

    const plain = setup({});
    expect(plain.mb.sendHome(plain.p, 2, undefined, DAY_T)).toBeNull();
    const [k] = plain.landers();
    expect(k.arriveAt - k.launchAt).toBe(time(HOME_MS));
  });

  it('a lander flying home is seen lifting off from its pad', () => {
    const s = setup({});
    const [x, y] = T(40, 40);
    const rec = JSON.parse(fs.readFileSync(s.file, 'utf8')) as { landers: unknown[] }[];
    rec[0].landers = [{ pad: `${x},${y}`, n: 1 }];
    fs.writeFileSync(s.file, JSON.stringify(rec));
    const again = new MoonBases(s.file, { world: s.world, players: s.players }, s.moon, () => 0.5);
    again.hooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
    expect(again.sendHome(s.p, 1, undefined, DAY_T)).toBeNull();
    const f = again.flights.list().find(homeward)!;
    expect(f.from).toEqual({ on: 'moon', at: { x: x + 1, y: y + 1 } });
    expect(landerUp(f)).toMatchObject({ x: x + 1, y: y + 1, from: DAY_T });
  });

  it('a base gets one dish: packed once, placed once', () => {
    const s = setup({});
    // (a second pad, for a second lander: 46..49 x 40..43)
    expect(s.mb.devCargo(s.p, { pad: 1 })).toBe(true);
    expect(s.build('pad', T(47, 41)).ok).toBe(true);
    expect(s.mb.launch(s.p, { dish: 2 }, 0, DAY_T)).toMatch(/only gets one radio dish/);
    expect(s.mine().uniques).toEqual([]);
    expect(s.mb.launch(s.p, { dish: 1 }, 0, DAY_T), 'one').toBeNull();
    expect(s.mine().uniques, 'on its way').toEqual(['dish']);
    expect(s.mb.launch(s.p, { dish: 1 }, 0, DAY_T + SPACEPORT_COOLDOWN_MS), 'a second while one is on its way').toMatch(/only gets one radio dish/);

    // one landed and placed: no second, nor (one at the base somehow) a second placed
    const t = setup({ dish: 1 });
    expect(t.build('dish', T(17, 10)).ok).toBe(true);
    expect(t.mb.launch(t.p, { dish: 1 }, 0, DAY_T)).toMatch(/only gets one radio dish/);
    expect(t.mb.devCargo(t.p, { dish: 1 })).toBe(true);
    expect(t.build('dish', T(30, 30))).toMatchObject({ ok: false, msg: 'The base only gets one radio dish' });
  });
});
