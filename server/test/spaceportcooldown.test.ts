// After each launch from a city's spaceport its next rocket takes SPACEPORT_COOLDOWN_MS to arrive (spaceflights.ts
// launch, moonbases.ts cantFly): no other launch till then, the Moon base landers and the other missions (launches.ts)
// alike, whatever became of the one that flew, over a restart and with the spaceport built anew. Other cities and the
// landers flying home don't wait; everyone hears which pads stand empty (PadWait). Through the server: the last test.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, FAIL_AFTER_MS, MISSION_SPEED, MOON_TECH, PWRBIT, SPACEPORT_COOLDOWN_MS, TECHS, copy, type LaunchKind } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { Launches } from '../src/launches.ts';
import { SpaceFlights } from '../src/spaceflights.ts';
import { config } from '../src/config.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { World } from '../src/world.ts';
import { TestClient, resetServer, settle, textRe, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

const MIN = 60_000,
  DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 10);
const COOLDOWN = SPACEPORT_COOLDOWN_MS;
const WAIT = /^Next rocket arrives in /;

const was = { ...config };
afterEach(() => void Object.assign(config, was));

const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'cooldown-'));
/** The server's three on one store, as game.ts makes them: two cities, each with a spaceport, that have flown the
 *  probe and crewed orbit. */
function boot(dir: string) {
  const city = (id: string, chunk: string): PlayerRecord =>
    ({ id, name: id, cityName: id, color: '#f00', funds: 90_000_000, stats: { funds: 90_000_000 }, chunks: [chunk] }) as unknown as PlayerRecord;
  const [p, q] = [city('p', '0,0'), city('q', '3,0')];
  const players = { players: new Map([p, q].map((x) => [x.id, x])), science: TECHS.at(-1)!.cost, dirty: false } as unknown as Players;
  const ports = [
    { kind: 'spaceport', x: 2, y: 2 },
    { kind: 'spaceport', x: 3 * CHUNK + 2, y: 2 },
  ];
  const world = { buildings: { list: () => ports }, get: () => PWRBIT, W: 1024 } as unknown as World;
  const flights = new SpaceFlights(path.join(dir, 'flights.json'));
  const mb = new MoonBases(path.join(dir, 'moonbases.json'), { world, players }, { world: new World(512, 256) }, Math.random, flights);
  const l = new Launches(path.join(dir, 'launches.json'), players, () => 0, flights);
  mb.launches = l;
  l.site = mb;
  for (const x of [p, q]) l.devDone(x, ['probe', 'crewed']);
  const lander = (who = p, t = T0): string | null => mb.launch(who, { habitat: 1 }, 1, t);
  const mission = (kind: LaunchKind, who = p, t = T0): string | null => l.launch(who, kind, t);
  return { p, q, ports, flights, mb, l, lander, mission };
}

describe('a spaceport’s next rocket', () => {
  it('is ten minutes away after a launch, at the server’s usual pace', () => {
    expect(COOLDOWN).toBe(10 * MIN);
    expect(was.missionSpeed, 'as the tests run').toBe(MISSION_SPEED);
    config.launchFails = false;
    const { p, mission } = boot(tmp());
    expect(mission('crewed')).toBeNull();
    const funds = p.funds;
    expect(mission('weather', p, T0 + 1)).toBe('Next rocket arrives in 10 min');
    expect(mission('weather', p, T0 + 2.5 * MIN)).toBe('Next rocket arrives in 8 min');
    expect(mission('weather', p, T0 + COOLDOWN - 1)).toBe('Next rocket arrives in 1 s');
    expect(p.funds, 'refused: nothing paid').toBe(funds);
    expect(mission('weather', p, T0 + COOLDOWN)).toBeNull();
    expect(mission('comms', p, T0 + COOLDOWN + 1), 'and counts from that launch again').toMatch(WAIT);
  });

  it('is waited for by the landers after a mission, and by the missions after a lander', () => {
    config.launchFails = false;
    let s = boot(tmp());
    expect(s.mission('weather')).toBeNull();
    expect(s.lander(s.p, T0 + COOLDOWN - 1)).toMatch(WAIT);
    expect(s.mb.baseOf(s.p.id), 'no base begun').toBeUndefined();
    expect(s.lander(s.p, T0 + COOLDOWN)).toBeNull();
    s = boot(tmp());
    expect(s.lander()).toBeNull();
    expect(s.mission('weather', s.p, T0 + COOLDOWN - 1)).toMatch(WAIT);
    expect(s.mission('weather', s.p, T0 + COOLDOWN)).toBeNull();
  });

  it('keeps no other city waiting', () => {
    const { q, flights, lander, mission } = boot(tmp());
    expect(lander()).toBeNull();
    expect(mission('weather', q, T0 + 1)).toBeNull();
    expect(flights.pads(T0 + 1).map((w) => w.ownerId)).toEqual(['p', 'q']);
  });

  it('takes as long after one that blew up', () => {
    config.launchFails = true; // (the dice: always)
    const { p, flights, mission } = boot(tmp());
    expect(mission('weather')).toBeNull();
    flights.tick(T0 + FAIL_AFTER_MS);
    expect(flights.all(), 'gone').toHaveLength(0);
    expect(mission('weather', p, T0 + COOLDOWN - 1)).toMatch(WAIT);
    expect(mission('weather', p, T0 + COOLDOWN)).toBeNull();
  });

  it('is waited for over a restart, and with the spaceport built anew elsewhere', () => {
    const dir = tmp();
    expect(boot(dir).lander()).toBeNull();
    const s = boot(dir);
    expect(s.mission('weather', s.p, T0 + 5 * MIN)).toBe('Next rocket arrives in 5 min');
    const [old] = s.ports.splice(0, 1);
    expect(s.mission('weather', s.p, T0 + 5 * MIN)).toBe(copy.moonEvents.cantFly.yourCityNeedsSpaceportLaunch);
    s.ports.push({ ...old, x: 4, y: 4 });
    expect(s.mission('weather', s.p, T0 + 5 * MIN)).toBe('Next rocket arrives in 5 min');
    expect(s.mission('weather', s.p, T0 + COOLDOWN)).toBeNull();
  });

  it('is there in a save from before, and what is kept doesn’t grow', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'flights.json'), JSON.stringify({ flights: [] }));
    const { p, q, flights, l, mission } = boot(dir);
    config.launchFails = false;
    l.devDone(p, ['probe']); // (marks flights done: no launch)
    expect(flights.pads(T0)).toEqual([]);
    expect(mission('weather', q)).toBeNull();
    for (let i = 0; i < 5; i++) {
      const t = T0 + (i + 1) * DAY;
      expect(mission('crewed', p, t)).toBeNull();
      for (const f of flights.all().filter((x) => x.kind === 'crewed')) flights.drop(f);
    }
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'flights.json'), 'utf8')) as { pads: unknown[] };
    expect(saved.pads).toEqual([{ ownerId: 'p', launchAt: T0 + 5 * DAY, readyAt: T0 + 5 * DAY + COOLDOWN, kind: 'crewed' }]);
  });

  it('comes sooner on a sped-up server, but not before the last one has left', () => {
    config.launchFails = false;
    config.missionSpeed = MISSION_SPEED * 10;
    const { p, mission } = boot(tmp());
    expect(mission('crewed')).toBeNull();
    expect(mission('weather', p, T0 + MIN - 1)).toMatch(WAIT);
    expect(mission('weather', p, T0 + MIN)).toBeNull();
    config.missionSpeed = 100_000;
    config.liftoffMs = 23_000;
    expect(mission('comms', p, T0 + MIN + MIN)).toBeNull();
    expect(mission('crewed', p, T0 + 2 * MIN + 22_000)).toMatch(WAIT);
  });

  it('isn’t waited for by what the mayor is told else stops a launch', () => {
    const { p, mb, l, lander } = boot(tmp());
    expect(lander()).toBeNull();
    expect(mb.cantLaunch(p)).toBe('Your first lander has to land before the next can fly');
    expect(l.cantLaunch(p, 'weather')).toBeNull();
  });

  it('through the server: everyone hears of the empty pad, and who comes later too', async () => {
    await resetServer({ missionSpeed: 100_000, launchFails: false });
    const a = await TestClient.connect('Padkeeper');
    const b = await TestClient.connect('Neighbour');
    const site = await settle(a, [at('inland')], 15, 14);
    a.sendRaw({ t: 'devFunds', amount: 30_000_000 });
    a.sendRaw({ t: 'devPlace', tool: 'spaceport', x: site.x + 1, y: site.y + 1 });
    a.sendRaw({ t: 'devScience', amount: TECHS.find((t) => t.id === MOON_TECH)!.cost });
    a.sendRaw({ t: 'devSpace', done: ['probe'] });
    await a.sync();
    expect((await a.build('coal', site.x + 10, site.y + 1)).ok).toBe(true);
    const cant = () => [...a.log].reverse().find((m) => m.t === 'myMoonBase')?.space?.cant.crewed;
    for (let i = 0; i < 100 && cant() !== null; i++) {
      a.send({ t: 'moonBase' });
      await a.sync();
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(cant(), 'ready to launch').toBeNull();
    // (it counts down on the pad first: its news then, and Liftoff at its ignition, both following it)
    a.sendRaw({ t: 'devConfig', missionSpeed: MISSION_SPEED, countdownMs: 1500 });
    await a.sync();
    const pads = (c: TestClient) => [...c.log].reverse().find((m) => m.t === 'moonBases')?.pads ?? [];
    const before = Date.now(),
      k = a.toasts.length;
    a.send({ t: 'launch', kind: 'crewed' });
    const lift = textRe(copy.replies.moonMessage.liftoff(copy.replies.launchNews.crewed));
    const count = await a.toastAfter(
      k,
      new RegExp(`${textRe(copy.replies.moonMessage.countdown(1)).source}|${textRe(copy.replies.moonMessage.countdown(2)).source}`),
    );
    expect(
      a.toasts.slice(k).some((t) => lift.test(t.msg)),
      'not lifted off yet',
    ).toBe(false);
    const liftoff = await a.toastAfter(k, lift, 4000);
    expect(Date.now() - before).toBeGreaterThanOrEqual(1400);
    expect(count.open).toEqual({ flight: expect.any(String) });
    expect(liftoff.open).toEqual(count.open);
    const wait = await waitFor(() => pads(b)[0], 'the pad’s wait');
    expect(wait).toMatchObject({ ownerId: a.id, kind: 'crewed' });
    expect(wait.orderAt).toBeGreaterThanOrEqual(before);
    expect(wait.launchAt - wait.orderAt!).toBe(1500);
    expect(wait.readyAt - wait.launchAt).toBe(COOLDOWN);
    const late = await TestClient.connect('Latecomer');
    expect(await waitFor(() => pads(late)[0], 'on welcome')).toEqual(wait);
    const n = a.toasts.length;
    a.send({ t: 'launch', kind: 'crewed' });
    await a.toastAfter(n, /Next rocket arrives in 10 min/);
    await Promise.all([a, b, late].map((c) => c.close()));
  });
});
