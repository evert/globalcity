// The one store of flights (spaceflights.ts): the Moon base landers (moonbases.ts) and the other missions
// (launches.ts) side by side in it, each step brought to its mission in its time, one shape for everyone; and saves
// from before it, with the landers in moonbases.json and the other flights in launches.json, taken over once (a
// restart, or a crash between the saves, brings no second copy).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FLIGHT_MS, HOME_MS, PWRBIT, SPACEPORT_COOLDOWN_MS, TECHS, missionFlight, homeward, HOP_MS } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { Launches } from '../src/launches.ts';
import { SpaceFlights } from '../src/spaceflights.ts';
import { config } from '../src/config.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { World } from '../src/world.ts';

const H = 3_600_000,
  DAY = 24 * H;
const T0 = Date.UTC(2027, 0, 10);
const pace = (ms: number): number => Math.round(ms / config.missionSpeed);

/** An older save: a base with a lander on its way and one flying home (moonbases.json), a second base waiting for its
 *  first lander, and a weather satellite at work and a crewed orbit (launches.json). */
function oldSave(dir: string): void {
  fs.writeFileSync(
    path.join(dir, 'moonbases.json'),
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: 'p1', cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: 3, cy: 3, stock: {}, crew: 0, launches: 3 },
        stocks: { water: 0, oxygen: 0, hydrogen: 0, food: 0, he3: 0 },
        landers: [{ pad: null, n: 1 }],
        lifeAt: T0,
        // (flown at a slower pace than today's: re-timed)
        missions: [{ manifest: { food: 1 }, crew: 0, launchAt: T0, landAt: T0 + FLIGHT_MS, n: 3, bare: true, spaceport: { x: 6, y: 6 } }],
        homeward: [{ crew: 2, he3: 4, launchAt: T0, landAt: T0 + pace(HOME_MS), n: 2, splash: { x: 9, y: 9 } }],
      },
      {
        id: 'b2',
        ...{ ownerId: 'p2', cityName: 'Otherton', mayor: 'Other', color: '#0f0', cx: null, cy: null, stock: {}, crew: 0, launches: 1 },
        missions: [{ manifest: { habitat: 1 }, crew: 2, launchAt: T0, landAt: T0 + pace(FLIGHT_MS), n: 1, arrived: true }],
      },
    ]),
  );
  const flight = { launchAt: T0 - DAY, arriveAt: T0 - DAY + H, leaveAt: null, endAt: null, arrived: true };
  fs.writeFileSync(
    path.join(dir, 'launches.json'),
    JSON.stringify({
      flights: [
        { id: 'w1', ownerId: 'p1', kind: 'weather', ...flight },
        { id: 'c1', ownerId: 'p2', kind: 'crewed', ...flight, leaveAt: T0 + DAY, endAt: T0 + DAY + H, splash: { x: 5, y: 5 } },
      ],
      done: { p1: ['probe', 'crewed', 'weather', 'lander'], p2: ['probe', 'crewed'] },
      madeIt: { p1: 3, p2: 1 },
      rolledAt: T0,
      stormAt: T0 + 1000 * DAY,
    }),
  );
}

/** The server's three, sharing one store, as index.ts makes them. */
function boot(dir: string) {
  const player = (id: string, cityName: string): PlayerRecord =>
    ({ id, name: 'Mayor', cityName, color: '#f00', funds: 50_000_000, stats: { funds: 50_000_000 }, chunks: ['0,0'] }) as unknown as PlayerRecord;
  const players = {
    players: new Map([
      ['p1', player('p1', 'Testville')],
      ['p2', player('p2', 'Otherton')],
    ]),
    science: TECHS.at(-1)!.cost,
    dirty: false,
  } as unknown as Players;
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT, W: 1024 } as unknown as World;
  const moonWorld = new World(512, 256);
  const flights = new SpaceFlights(path.join(dir, 'flights.json'));
  const mb = new MoonBases(path.join(dir, 'moonbases.json'), { world, players }, { world: moonWorld }, Math.random, flights);
  const l = new Launches(path.join(dir, 'launches.json'), players, () => 0.999, flights);
  const toasts: string[] = [];
  const hooks = { changed: () => {}, changedFor: () => {}, toast: (t: { msg: string }) => void toasts.push(t.msg), science: () => {} };
  mb.hooks = hooks;
  l.hooks = hooks;
  mb.launches = l;
  l.site = mb;
  const tick = (now: number): void => {
    flights.tick(now);
    mb.tick(now);
    l.tick(now);
  };
  return { flights, mb, l, toasts, tick, p1: players.players.get('p1')!, p2: players.players.get('p2')! };
}

describe('the one store of flights', () => {
  it('takes an older save’s landers and flights into one list, once, and saves the old files without them', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flights-'));
    oldSave(dir);
    const { flights, l, mb, p1, p2 } = boot(dir);
    const list = flights.list();
    expect(list.map((f) => `${f.kind}${homeward(f) ? ' home' : ''}:${f.cityName}`).sort()).toEqual([
      'crewed:Otherton',
      'lander home:Testville',
      'lander:Otherton',
      'lander:Testville',
      'weather:Testville',
    ]);
    const out = list.find((f) => f.kind === 'lander' && !homeward(f) && f.ownerId === 'p1')!;
    expect(out, 'the lander on its way').toMatchObject({
      n: 3,
      bare: true,
      cx: 3,
      cy: 3,
      crew: 0,
      from: { on: 'earth', at: { x: 6, y: 6 } },
      leaveAt: null,
      endAt: null,
    });
    expect(out.arriveAt - out.launchAt, 're-timed to today’s pace').toBe(pace(FLIGHT_MS));
    expect(list.find(homeward), 'the lander flying home').toMatchObject({ n: 2, crew: 2, goods: { he3: 4 }, to: { on: 'earth', at: { x: 9, y: 9 } } });
    expect(
      list.find((f) => f.kind === 'lander' && f.ownerId === 'p2'),
      'a first lander',
    ).toMatchObject({ cx: null, crew: 2 });
    expect(
      list.find((f) => f.kind === 'crewed'),
      'crew aboard, by its mission',
    ).toMatchObject({ crew: 2 });
    expect(mb.mine(p1)!.inFlight).toHaveLength(1);
    expect(mb.mine(p1)!.homeward).toHaveLength(1);
    expect(l.working('p1', 'weather')).toBe(true);
    expect(mb.cantLaunch(p2), 'its first lander still to land').toMatch(/first lander has to land/);
    // the older files hold them no more; the store does
    expect(fs.readFileSync(path.join(dir, 'moonbases.json'), 'utf8')).not.toMatch(/"missions"|"homeward"/);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'launches.json'), 'utf8')).flights).toBeUndefined();
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'flights.json'), 'utf8')).flights).toHaveLength(5);

    // a restart: the same five
    const again = boot(dir);
    expect(again.flights.list()).toEqual(list);
  });

  it('gives flights saved before Dec 24 their places, each flying on as it was', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flights-')),
      file = path.join(dir, 'flights.json');
    const at = { x: 6, y: 6 },
      sea = { x: 9, y: 9 },
      up = { x: 70, y: 80 };
    const t = { launchAt: T0, arriveAt: T0 + pace(FLIGHT_MS), leaveAt: null, endAt: null };
    const old = [
      { id: 'out', kind: 'lander', ownerId: 'p1', n: 2, pad: at, ...t },
      { id: 'home', kind: 'lander', ownerId: 'p1', n: 1, home: true, liftoff: up, splash: sea, ...t },
      {
        id: 'hop',
        kind: 'lander',
        ownerId: 'p1',
        hop: true,
        liftoff: up,
        ...t,
        arriveAt: T0 + Math.max(Math.round(HOP_MS / config.missionSpeed), config.liftoffMs),
      },
      { id: 'crew', kind: 'crewed', ownerId: 'p1', pad: at, splash: sea, ...t, leaveAt: T0 + DAY, endAt: T0 + 2 * DAY },
      { id: 'probe', kind: 'venusprobe', ownerId: 'p1', pad: at, ...t },
      {
        id: 'mars',
        kind: 'marscrew',
        ownerId: 'p1',
        crew: 8,
        marsUp: up,
        splash: sea,
        launchAt: T0,
        arriveAt: T0,
        leaveAt: T0,
        endAt: T0 + DAY,
        arrived: true,
        left: true,
      },
    ];
    fs.writeFileSync(file, JSON.stringify({ v: 2, flights: old, pads: [] }));
    const all = new SpaceFlights(file).all();
    const by = (id: string) => all.find((f) => f.id === id)!;
    expect(by('out')).toMatchObject({ from: { on: 'earth', at }, to: { on: 'moon' }, ...t });
    expect(by('home')).toMatchObject({ from: { on: 'moon', at: up }, to: { on: 'earth', at: sea }, ...t });
    expect(by('hop')).toMatchObject({ from: { on: 'moon', at: up }, to: { on: 'moon' }, arriveAt: old[2].arriveAt });
    expect(by('crew')).toMatchObject({ from: { on: 'earth', at }, to: { round: 'earth' }, back: { on: 'earth', at: sea }, endAt: T0 + 2 * DAY });
    expect(by('probe')).toMatchObject({ from: { on: 'earth', at }, to: { round: 'venus' } });
    expect(by('mars')).toMatchObject({
      from: { on: 'mars', at: up },
      to: { on: 'earth', at: sea },
      arriveAt: T0 + DAY,
      leaveAt: null,
      endAt: null,
      arrived: false,
    });
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/"(pad|splash|home|hop|liftoff|marsUp)":/);
    expect(new SpaceFlights(file).all(), 'a restart').toEqual(all);
  });

  it('a crash between the store’s save and the older file’s: no second copy', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flights-'));
    oldSave(dir);
    const bases = fs.readFileSync(path.join(dir, 'moonbases.json'));
    const launches = fs.readFileSync(path.join(dir, 'launches.json'));
    boot(dir);
    // (as if the server stopped after the store saved, before the older files did)
    fs.writeFileSync(path.join(dir, 'moonbases.json'), bases);
    fs.writeFileSync(path.join(dir, 'launches.json'), launches);
    expect(boot(dir).flights.list()).toHaveLength(5);
  });

  it('brings each step to its mission: a touchdown, a splashdown, a first lander held for its plot, crew home', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flights-'));
    oldSave(dir);
    const { flights, mb, toasts, tick, p1, p2 } = boot(dir);
    const out = flights.list().find((f) => f.kind === 'lander' && !homeward(f) && f.ownerId === 'p1')!;
    const home = flights.list().find(homeward)!;
    tick(home.arriveAt);
    expect(p1.goods?.he3, 'its helium 3 home').toBe(4);
    expect(toasts.join('\n')).toMatch(/Splashdown! Your 2 crew are back from the Moon\. It brought 4 kg of helium 3 home\./);
    tick(out.arriveAt);
    expect(
      flights.list().some((f) => f.id === out.id),
      'down on the Moon (or crashed: it landed bare)',
    ).toBe(false);
    expect(mb.mine(p1)!.inFlight).toEqual([]);
    // the first lander waits in lunar orbit for its plot, however long
    const first = flights.list().find((f) => f.kind === 'lander' && f.ownerId === 'p2')!;
    tick(first.arriveAt + 10 * DAY);
    expect(
      flights.list().find((f) => f.id === first.id),
      'held',
    ).toBeDefined();
    expect(missionFlight(first, first.arriveAt + 10 * DAY).phase).toBe('lunar-orbit');
    expect(mb.landHere(p2, 1, 1, first.arriveAt + 10 * DAY)).toBeNull();
    expect(
      flights.list().find((f) => f.id === first.id),
      'landed on its plot',
    ).toBeUndefined();
    // crewed orbit: splashdown
    tick(T0 + DAY + H);
    expect(toasts.join('\n')).toMatch(/Splashdown! Your astronauts are home/);
    expect(flights.list().map((f) => f.kind)).toEqual(['weather']);
  });

  it('lists every new flight in the one shape: a lander and a probe side by side', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flights-'));
    const { flights, mb, l, tick, p1 } = boot(dir);
    l.devDone(p1, ['probe', 'crewed']);
    expect(mb.launch(p1, { food: 1 }, 1, T0)).toMatch(/habitat/);
    expect(mb.launch(p1, { habitat: 1 }, 1, T0)).toBeNull();
    expect(l.launch(p1, 'weather', T0 + SPACEPORT_COOLDOWN_MS)).toBeNull(); // (as soon as its rocket is there)
    const [lander, sat] = flights.list();
    expect(lander).toMatchObject({
      kind: 'lander',
      ownerId: 'p1',
      cityName: 'Testville',
      crew: 1,
      n: 1,
      cx: null,
      from: { on: 'earth', at: { x: 6, y: 6 } },
      to: { on: 'moon' },
    });
    expect(lander.arriveAt - lander.launchAt).toBe(pace(FLIGHT_MS));
    expect(sat).toMatchObject({ kind: 'weather', ownerId: 'p1', cityName: 'Testville', crew: 0, leaveAt: null });
    expect(sat.cx, 'no lander’s fields').toBeUndefined();
    tick(sat.arriveAt);
    expect(l.working('p1', 'weather')).toBe(true);
    expect(flights.list()).toHaveLength(2);
  });

  it('a lander saved before supplies were goods (Dec 21) brings what it did: its supplies by the 100 kg become kg, once', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flights-'));
    const base = { ownerId: 'p2', cityName: 'Otherton', mayor: 'Other', color: '#0f0', cx: null, cy: null, stock: {}, crew: 0, launches: 1 };
    fs.writeFileSync(
      path.join(dir, 'moonbases.json'),
      JSON.stringify([{ id: 'b2', ...base, stocks: { water: 0, oxygen: 0, hydrogen: 0, food: 0, he3: 0 }, landers: [], lifeAt: T0 }]),
    );
    const packed = { habitat: 1, water: 1, oxygen: 1, food: 1, hydrogen: 1, cable: 20 };
    const lander = { id: 'f1', kind: 'lander', ownerId: 'p2', base: 'b2', launchAt: T0, arriveAt: T0 + pace(FLIGHT_MS), leaveAt: null, endAt: null };
    fs.writeFileSync(path.join(dir, 'flights.json'), JSON.stringify({ flights: [{ ...lander, n: 1, crew: 2, near: true, manifest: packed }], pads: [] }));
    const kg = { habitat: 1, water: 100, oxygen: 100, food: 100, hydrogen: 100, cable: 20 };
    const { flights } = boot(dir);
    expect(flights.all()[0].manifest).toEqual(kg);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'flights.json'), 'utf8'));
    expect(saved.v, 'saved as converted').toBe(3);
    expect(saved.flights[0].manifest).toEqual(kg);
    // a restart: not again
    expect(boot(dir).flights.all()[0].manifest).toEqual(kg);
    // and it lands what it would have: 100 kg of each
    const again = boot(dir);
    expect(again.mb.landHere(again.p2, 1, 1, T0 + pace(FLIGHT_MS))).toBeNull();
    const mine = again.mb.mine(again.p2, T0 + pace(FLIGHT_MS))!;
    for (const id of ['water', 'oxygen', 'food', 'hydrogen'] as const) expect(mine.life!.stocks[id], id).toBeCloseTo(100, 0);
    expect(mine.stock).toEqual({ habitat: 1, cable: 20 });
  });
});
