// An asteroid (docs/asteroid.md): the cities' rockets push it off its way, or it comes down; across a restart too. Then
// on a real server: found by hand, it wrecks the city it hits and that one alone, and leaves a crater that nothing clears.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  ASTEROID_LAST_MS,
  ASTEROID_NEED,
  ASTEROIDS_LEAVING,
  ASTEROID_OUT_MS,
  ASTEROID_SHOWN_MS,
  ASTEROID_WARN_MS,
  BULLBIT,
  CHUNK,
  CUSTOMCENTRE,
  DISASTER_COUNT,
  Disaster,
  FLIGHT_LEAST_MS,
  IMPACT,
  LOMASK,
  MISSION_SPEED,
  RIVER,
  ROADS,
  TECHS,
  asteroidAt,
  asteroidHits,
  asteroidLimit,
  asteroidNeed,
  asteroidTrip,
  chunkKey,
  climbEnd,
  copy,
  orbitAt,
  orbitPlan,
} from '@globalcity/shared';
import { Disasters } from '../src/disasters.ts';
import { Asteroids } from '../src/asteroids.ts';
import { Launches } from '../src/launches.ts';
import { config } from '../src/config.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { TestClient, httpUrl, resetServer, server, settle, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

const DAY = 86_400_000,
  T0 = Date.UTC(2026, 11, 24);

/** Two cities with a probe flown, their launches and the asteroid, saved in `dir`. */
function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asteroid-')), done = true) {
  const mayor = (id: string, cityName: string) =>
    ({
      id,
      name: id,
      cityName,
      color: '#ff0000',
      funds: 50_000_000,
      stats: { funds: 50_000_000 },
      chunks: ['1,1'],
      goods: { steel: 1000 },
    }) as unknown as PlayerRecord;
  const a = mayor('a', 'Alfa'),
    b = mayor('b', 'Bravo');
  const players = { players: new Map([a, b].map((p) => [p.id, p])), dirty: false, science: 0 } as unknown as Players;
  const clock = { now: T0 };
  const l = new Launches(path.join(dir, 'launches.json'), players, () => 0.999);
  const ast = new Asteroids(path.join(dir, 'asteroid.json'));
  const toasts: string[] = [],
    impacts: [number, number][] = [],
    /** what was done in which order: the world saved, the monuments given */
    order: string[] = [];
  l.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => void toasts.push(t.msg), science: () => {}, discover: () => false };
  l.site = { cantFly: () => null, now: () => clock.now };
  l.asteroids = ast;
  ast.hooks = {
    changed: () => {},
    toast: (t) => void toasts.push(t.msg),
    spot: () => ({ x: 100, y: 200 }),
    impact: (x, y) => (order.push('impact'), !!impacts.push([x, y])),
    ready: () => 2,
    reward: (id) => {
      const p = players.players.get(id)!;
      order.push(`reward ${id}`);
      return !p.asteroidHit && (p.asteroidHit = true);
    },
    // (and what asteroid.json says as the world is saved)
    saveWorld: () => {
      const { asteroid } = JSON.parse(fs.readFileSync(path.join(dir, 'asteroid.json'), 'utf8')) as { asteroid: { end?: string } };
      order.push(`save, asteroid ${asteroid.end ?? 'coming'}`);
    },
  };
  if (done) for (const p of [a, b]) l.devDone(p, ['probe']);
  /** the server's ticks up to `t`, one each `step` */
  const run = (t: number, step = 3_600_000): void => {
    for (clock.now += step; clock.now < t; clock.now += step) tick();
    clock.now = t;
    tick();
  };
  const tick = (): void => {
    l.store.tick(clock.now);
    l.tick(clock.now);
    ast.tick(clock.now);
  };
  return { dir, a, b, l, ast, toasts, impacts, order, clock, run, stop: () => ast.stop() };
}

describe('an asteroid on its way', () => {
  it('takes a rocket for each city that can send one, within limits', () => {
    expect(asteroidNeed(0)).toBe(ASTEROID_NEED[0]);
    expect(asteroidNeed(4)).toBe(4);
    expect(asteroidNeed(40)).toBe(ASTEROID_NEED[1]);
  });

  it('is the only time its rocket is offered', () => {
    const s = setup();
    expect(s.l.knows(s.a, 'asteroid')).toBe(false);
    expect(s.l.launch(s.a, 'asteroid', T0)).not.toBeNull();
    expect(s.ast.find(s.a, T0)).toBe(true);
    expect(s.ast.find(s.b, T0), 'one at a time').toBe(false);
    expect(s.l.knows(s.b, 'asteroid'), 'any city can help').toBe(true);
  });

  it('is pushed off its way by the cities together', () => {
    const s = setup();
    s.ast.find(s.a, T0);
    expect(s.ast.now!.hitsAt).toBe(T0 + ASTEROID_WARN_MS);
    expect(s.l.launch(s.a, 'asteroid', T0)).toBeNull();
    s.run(T0 + DAY / 2);
    expect(s.l.launch(s.b, 'asteroid', s.clock.now)).toBeNull();
    s.run(T0 + 1.2 * DAY);
    expect(asteroidHits(s.ast.now!), 'the first one there').toBe(1);
    expect(s.ast.now!.end).toBeUndefined();
    expect(
      s.l.list().some((f) => f.kind === 'asteroid' && f.ownerId === 'a'),
      'nothing left of it',
    ).toBe(false);
    s.run(T0 + 1.8 * DAY);
    expect(s.ast.now).toMatchObject({
      end: 'missed',
      hits: [
        { city: 'Alfa', n: 1 },
        { city: 'Bravo', n: 1 },
      ],
    });
    expect(s.toasts).toContain(copy.asteroid.news.missed(['Alfa', 'Bravo']));
    expect(s.l.knows(s.a, 'asteroid')).toBe(false);
    // each city that hit it may build the monument, saved before the asteroid is
    expect(s.order).toEqual(['reward a', 'reward b', 'save, asteroid coming']);
    expect(s.toasts.filter((t) => t === copy.asteroid.news.monument)).toHaveLength(2);
    s.run(T0 + ASTEROID_WARN_MS + ASTEROID_SHOWN_MS + 1);
    expect(s.impacts).toEqual([]);
    expect(s.ast.now).toBeNull();
    expect(s.ast.leaving).toHaveLength(1);
  });

  /** One is found at `now` and pushed off its way a day later. */
  const pushed = (s: ReturnType<typeof setup>): void => {
    s.ast.find(s.a, s.clock.now, ASTEROID_WARN_MS, 1);
    s.ast.struck(s.a, s.clock.now + DAY);
  };

  it('that missed goes on its way out, and is gone for good past the last planet', () => {
    const s = setup();
    pushed(s);
    const { hitsAt, id } = s.ast.now!;
    expect(s.ast.now!.goneAt).toBe(hitsAt + ASTEROID_OUT_MS);
    s.run(hitsAt + ASTEROID_SHOWN_MS + 1);
    expect(s.ast.now).toBeNull();
    expect(s.ast.leaving.map((a) => a.id)).toEqual([id]);
    // (not one to be stopped any more)
    expect(s.ast.coming(s.clock.now)).toBeNull();
    expect(s.l.knows(s.a, 'asteroid')).toBe(false);
    // the server restarts on its way: as it was
    s.stop();
    const again = setup(s.dir, false);
    expect(again.ast.leaving).toEqual(s.ast.leaving);
    again.clock.now = s.clock.now;
    again.run(hitsAt + ASTEROID_OUT_MS - 1, DAY);
    expect(again.ast.leaving).toHaveLength(1);
    again.run(hitsAt + ASTEROID_OUT_MS);
    expect(again.ast.leaving).toEqual([]);
    expect(again.impacts).toEqual([]);
  });

  it('is told of to everyone as it passes the Earth, once: also with a new one on its way, or the server down', () => {
    const s = setup(),
      told = (x: typeof s): number => x.toasts.filter((t) => t === copy.asteroid.news.passing).length;
    pushed(s);
    const { hitsAt } = s.ast.now!;
    s.ast.find(s.b, T0 + DAY + 1);
    s.ast.tick(hitsAt - 1);
    expect(told(s)).toBe(0);
    s.ast.tick(hitsAt);
    s.ast.tick(hitsAt + 5000);
    expect(told(s)).toBe(1);
    s.stop();
    const again = setup(s.dir, false);
    again.ast.tick(hitsAt + 10_000);
    expect(told(again), 'after a restart').toBe(0);
    again.stop();
    // down as it went by: told if just now, not long after
    for (const [late, n] of [
      [60_000, 1],
      [ASTEROID_SHOWN_MS, 0],
    ]) {
      const one = setup();
      pushed(one);
      one.stop();
      const back = setup(one.dir, false);
      back.ast.tick(hitsAt + late);
      expect(told(back)).toBe(n);
      back.stop();
    }
  });

  it('leaves room for the next: a new one while old ones leave, a few of them kept', () => {
    const s = setup();
    pushed(s);
    // (still telling of its miss)
    expect(s.ast.find(s.b, T0 + DAY + 1), 'the next one, at once').toBe(true);
    expect(s.ast.leaving.map((a) => a.id)).toEqual([1]);
    expect(s.ast.coming(T0 + DAY + 1)!.id).toBe(2);
    expect(s.l.knows(s.a, 'asteroid')).toBe(true);
    // a rocket sent to the first flies past: it is no hit on the second
    expect(s.ast.struck(s.a, T0 + DAY + 2, 1)).toBeNull();
    expect(asteroidHits(s.ast.now!)).toBe(0);
    expect(s.ast.struck(s.a, T0 + DAY + 3, 2)).toMatchObject({ hits: 1 });
    s.ast.struck(s.a, T0 + DAY + 4, 2);
    for (let n = 0; n < 7; n++) {
      s.clock.now += ASTEROID_WARN_MS;
      pushed(s);
    }
    expect(s.ast.leaving).toHaveLength(ASTEROIDS_LEAVING);
    expect(s.ast.leaving.map((a) => a.id)).toEqual([4, 5, 6, 7, 8]);
  });

  it('hits, once, with too few rockets', () => {
    const s = setup();
    s.ast.find(s.a, T0);
    expect(s.l.launch(s.a, 'asteroid', T0)).toBeNull();
    s.run(T0 + ASTEROID_WARN_MS);
    expect(s.impacts).toEqual([[100, 200]]);
    expect(s.ast.now!.end).toBe('hit');
    expect(s.order, 'the crater saved first, no monument').toEqual(['impact', 'save, asteroid coming']);
    expect(s.a.asteroidHit).toBeUndefined();
    s.run(T0 + ASTEROID_WARN_MS + ASTEROID_SHOWN_MS + 1);
    expect(s.impacts).toHaveLength(1);
    expect(s.ast.now).toBeNull();
    expect(s.ast.leaving, 'nothing goes on').toEqual([]);
  });

  /** `c`'s rocket launched at `now`: when its engines light and it gets there; or why not. */
  const send = (s: ReturnType<typeof setup>, c: PlayerRecord, now: number): { launchAt: number; arriveAt: number } | string => {
    s.clock.now = now;
    const why = s.l.launch(c, 'asteroid', now);
    return why ?? s.l.list().find((f) => f.kind === 'asteroid' && f.ownerId === c.id)!;
  };

  it('is met half way in the time left: a day, half a day, six hours', () => {
    for (const [left, flight] of [
      [2 * DAY, DAY],
      [DAY, DAY / 2],
      [DAY / 2, DAY / 4],
    ]) {
      const s = setup();
      s.ast.find(s.a, T0);
      const f = send(s, s.a, T0 + ASTEROID_WARN_MS - left);
      if (typeof f === 'string') throw new Error(f);
      expect(f.launchAt - s.clock.now).toBe(config.countdownMs);
      expect(Math.abs(f.arriveAt - f.launchAt - flight), `${left / 3_600_000} h left`).toBeLessThanOrEqual(config.countdownMs);
      // (the server, the dialog and the space view: the one sum)
      expect(f.arriveAt).toBe(f.launchAt + asteroidTrip(s.ast.now!, f.launchAt)!);
      s.stop();
    }
  });

  it('takes a last rocket an hour ahead, and none after', () => {
    const s = setup();
    s.ast.find(s.a, T0);
    const { hitsAt, lastAt } = s.ast.now!;
    expect(hitsAt - lastAt).toBe(ASTEROID_LAST_MS);
    const last = lastAt - config.countdownMs;
    s.run(last - 1);
    expect(send(s, s.b, last + 1), 'just after').toBe(copy.asteroid.cant.late);
    const f = send(s, s.a, last);
    if (typeof f === 'string') throw new Error(f);
    expect(f.arriveAt - f.launchAt).toBe(ASTEROID_LAST_MS / 2);
    s.run(f.arriveAt, 60_000);
    expect(asteroidHits(s.ast.now!)).toBe(1);
  });

  it('is hit by one city’s rockets in a row, each quicker: six in the usual warning', () => {
    const s = setup();
    s.ast.find(s.a, T0, ASTEROID_WARN_MS, 7);
    const trips: number[] = [];
    for (let now = T0; ; now = s.clock.now) {
      const f = send(s, s.a, now);
      if (typeof f === 'string') {
        expect(f).toBe(copy.asteroid.cant.late);
        break;
      }
      expect(s.l.launch(s.a, 'asteroid', now), 'one of a city’s at a time').not.toBeNull();
      trips.push((f.arriveAt - f.launchAt) / 3_600_000);
      s.run(f.arriveAt);
      expect(asteroidHits(s.ast.now!)).toBe(trips.length);
    }
    expect(trips.map((h) => +h.toFixed(1))).toEqual([24, 12, 6, 3, 1.5, 0.8]);
  });

  it('gives a fast test server a limit no flight is shorter than its liftoff by', () => {
    expect(asteroidLimit(MISSION_SPEED, FLIGHT_LEAST_MS)).toBe(ASTEROID_LAST_MS);
    expect(asteroidLimit(MISSION_SPEED * 6, FLIGHT_LEAST_MS)).toBe(ASTEROID_LAST_MS / 6);
    expect(asteroidLimit(5000, FLIGHT_LEAST_MS)).toBe(2 * FLIGHT_LEAST_MS);
  });

  it('goes on after a restart, its rockets too', () => {
    const s = setup();
    s.ast.find(s.a, T0);
    s.l.launch(s.a, 'asteroid', T0);
    s.run(T0 + 0.9 * DAY);
    s.l.launch(s.b, 'asteroid', s.clock.now);
    s.run(T0 + 1.1 * DAY);
    s.stop();
    const due = s.l.list().find((f) => f.kind === 'asteroid')!.arriveAt;
    expect(due).toBeLessThan(T0 + 1.5 * DAY);
    const again = setup(s.dir, false);
    expect(again.ast.now).toEqual(s.ast.now);
    expect(again.l.list().find((f) => f.kind === 'asteroid')!.arriveAt, 'there when it was to be').toBe(due);
    expect(asteroidHits(again.ast.now!)).toBe(1);
    again.clock.now = T0 + 1.1 * DAY;
    again.run(due - 1);
    expect(again.ast.now!.end).toBeUndefined();
    again.run(due);
    expect(again.ast.now!.end).toBe('missed');
    expect(again.impacts).toEqual([]);
  });

  it('that was due while the server was down hits as it is back', () => {
    const s = setup();
    s.ast.find(s.a, T0);
    s.stop();
    const again = setup(s.dir, false);
    again.clock.now = T0 + 5 * DAY;
    again.run(T0 + 5 * DAY + 1);
    expect(again.impacts).toHaveLength(1);
  });

  it('never comes by itself: not with time, nor from the random disasters', () => {
    const s = setup();
    s.a.stats.population = 5_000_000;
    s.run(T0 + 60 * DAY);
    expect(s.ast.now).toBeNull();
    // every hazard there is on its land, and a disaster each step: only the natural ones are picked
    const world = { W: 1, H: 1, CX: 1 };
    const d = new Disasters(world as never, { players: new Map() } as never, new Uint8Array([0xff]), {} as never, {
      ignite: () => false,
      isFrozen: () => false,
    });
    const picked = new Set<Disaster>();
    d.start = (_p, kind) => !!picked.add(kind);
    const was = config.disasterEveryMs;
    config.disasterEveryMs = 1;
    try {
      const p = { ...s.a, chunks: ['0,0'] } as PlayerRecord;
      for (let i = 1; i <= 5000; i++) d.step([p], T0 + i * 1000, true);
    } finally {
      config.disasterEveryMs = was;
    }
    expect([...picked].sort((a, b) => a - b)).toEqual(Array.from({ length: DISASTER_COUNT }, (_, k) => k));
    expect(Disaster.Asteroid).toBeGreaterThanOrEqual(DISASTER_COUNT);
    delete (d as Partial<Disasters>).start;
    expect(d.start(s.a, Disaster.Asteroid, T0), 'nor started as one of them').toBe(false);
  });

  it('is met by its rocket in space, and comes down on its spot', () => {
    const s = setup();
    s.ast.find(s.a, T0, ASTEROID_WARN_MS, 9);
    const a = s.ast.now!,
      pole = [0, 0, 1],
      spot = [0.6, 0, 0.8];
    const far: number[] = [];
    // (sent as it is found, half way, and as late as one can go)
    for (const [c, now] of [
      [s.a, T0],
      [s.b, T0 + ASTEROID_WARN_MS / 2],
      [s.a, a.lastAt - config.countdownMs],
    ] as const) {
      if (now > T0) s.run(now);
      const f = send(s, c, now);
      if (typeof f === 'string') throw new Error(f);
      const info = s.l.list().find((x) => x.kind === 'asteroid' && x.arriveAt === f.arriveAt)!;
      const plan = { ...orbitPlan(info, pole, [1, 0, 0], null, null), meet: asteroidAt(a, spot, pole, f.arriveAt) };
      const end = orbitAt(info, plan, f.arriveAt - 1).pos;
      expect(Math.hypot(...end.map((v, i) => v - plan.meet[i]))).toBeLessThan(100);
      expect(climbEnd(info) - f.launchAt, 'its climb a minute, however short its flight').toBe(60_000);
      far.push(Math.hypot(...plan.meet));
    }
    expect(far[0] / far[1], 'nearer the later it goes').toBeCloseTo(2, 1);
    expect(far[2]).toBeLessThan(far[1] / 10);
    const down = asteroidAt(a, spot, pole, a.hitsAt);
    expect(Math.hypot(...down)).toBeCloseTo(6371, -2);
    const by = asteroidAt({ ...a, end: 'missed', pushedAt: T0 + DAY }, spot, pole, a.hitsAt);
    expect(Math.hypot(...by), 'well clear of the Earth').toBeGreaterThan(20_000);
  });
});

describe('an asteroid on a city', () => {
  it('wrecks that city alone and leaves a crater for good', async () => {
    await resetServer();
    const A = await TestClient.connect('Hit', { v: 'test' });
    const B = await TestClient.connect('Next door', { v: 'test' });
    const s = (await A.findFree(...at('inland')))!;
    const chunks: [number, number][] = [
      [s.cx, s.cy],
      [s.cx + 1, s.cy],
    ];
    await A.subscribe(chunks);
    await B.subscribe(chunks);
    await A.claim(s.cx, s.cy);
    await B.claim(s.cx + 1, s.cy);
    const x0 = s.cx * CHUNK,
      y0 = s.cy * CHUNK;
    // (a road across both plots)
    const mid = y0 + Math.floor(CHUNK / 2);
    for (let x = x0; x < x0 + CHUNK; x++) await A.build('road', x, mid);
    for (let x = x0 + CHUNK; x < x0 + CHUNK * 2; x++) await B.build('road', x, mid);
    await A.waitTicks(1);
    await B.waitTicks(1);
    const before = [...B.chunk(s.cx + 1, s.cy)].map((v) => v & LOMASK);
    const got = (c: TestClient) => c.log.filter((m) => m.t === 'asteroid').at(-1)?.asteroid;

    A.sendRaw({ t: 'devAsteroid', minutes: 0.05, need: 2 });
    await waitFor(() => !!got(A) && !!got(B), 'both hear of it');
    expect(got(B)).toMatchObject({ ownerId: A.id, need: 2, hits: [] });
    const t0 = B.toasts.length;
    await waitFor(() => got(A)?.end === 'hit', 'it hits', 8000);
    await A.waitTicks(1);
    const { x, y } = got(A)!;
    const i = (tx: number, ty: number): number => (ty - y0) * CHUNK + (tx - x0);
    const cx = x - Math.floor(IMPACT.crater / 2),
      cy = y - Math.floor(IMPACT.crater / 2);
    expect(A.chunk(s.cx, s.cy)[i(cx + 1, cy + 1)] & LOMASK, 'its crater').toBe(CUSTOMCENTRE);
    expect(A.log.some((m) => m.t === 'disasters' && m.list.some((d) => d.kind === Disaster.Asteroid))).toBe(true);
    expect(B.toasts.slice(t0).some((t) => t.msg.includes(copy.disasters.disasters.Asteroid.verb))).toBe(true);
    expect(
      [...B.chunk(s.cx + 1, s.cy)].map((v) => v & LOMASK),
      'next door as it was',
    ).toEqual(before);

    // no tool clears it or builds on it, no fire takes it
    const crater = (c: TestClient): number[] =>
      Array.from({ length: IMPACT.crater ** 2 }, (_, k) => c.chunk(s.cx, s.cy)[i(cx + (k % IMPACT.crater), cy + Math.floor(k / IMPACT.crater))] & LOMASK);
    const was = crater(A);
    for (const tool of ['bulldozer', 'road', 'rail', 'wire', 'park', 'residential'] as const)
      for (let k = 0; k < IMPACT.crater ** 2; k++)
        expect((await A.build(tool, cx + (k % IMPACT.crater), cy + Math.floor(k / IMPACT.crater))).ok, `${tool} on tile ${k}`).toBe(false);
    A.sendRaw({ t: 'devIgnite', x, y });
    for (const kind of [Disaster.Earthquake, Disaster.Tornado]) A.sendRaw({ t: 'devDisaster', kind });
    await A.waitTicks(3);
    expect(crater(A)).toEqual(was);
    // (the rest is rebuilt: the road beside it, once its rubble is cleared)
    const rubble = [...A.chunk(s.cx, s.cy)].findIndex((v) => (v & LOMASK) >= 44 && (v & LOMASK) < 48);
    expect(rubble).toBeGreaterThanOrEqual(0);
    const [rx, ry] = [x0 + (rubble % CHUNK), y0 + Math.floor(rubble / CHUNK)];
    await A.build('bulldozer', rx, ry);
    expect((await A.build('road', rx, ry)).ok).toBe(true);

    // abandoned: the crater stays, whoever comes next
    A.send({ t: 'abandon' });
    await A.waitTicks(2);
    expect(crater(B)).toEqual(was);
    A.close();
    B.close();
  }, 60_000);

  it('that misses: a city whose rocket hit it may build one monument, its mayor away or not', async () => {
    await resetServer();
    const A = await TestClient.connect('Shooter', { v: 'test' });
    const B = await TestClient.connect('Watcher', { v: 'test' });
    const s = await settle(A, [at('inland')], 15, 18),
      { x, y } = s;
    const cant = async (): Promise<string | null | undefined> => {
      const n = A.log.length;
      A.send({ t: 'moonBase' });
      const m = await waitFor(() => A.log.slice(n).find((q) => q.t === 'myMoonBase'), 'its program');
      return m.t === 'myMoonBase' ? m.space?.cant.asteroid : undefined;
    };
    A.sendRaw({ t: 'devFunds', amount: 30_000_000 });
    A.sendRaw({ t: 'devPlace', tool: 'spaceport', x: x + 1, y: y + 1 });
    await A.sync();
    expect((await A.build('coal', x + 10, y + 1)).ok).toBe(true);
    A.sendRaw({ t: 'devScience', amount: Math.max(...TECHS.map((t) => t.cost)) });
    A.sendRaw({ t: 'devSpace', done: ['probe'] });
    A.sendRaw({ t: 'devConfig', missionSpeed: 200_000, launchFails: false });
    const stone = copy.buildRules.applyBuildRules;
    expect(
      (await A.build('asteroidstone', x, y + 12)).toasts.map((t) => t.msg),
      'no word of it before',
    ).toContain(stone.unknownTool);
    for (let k = 0; k < 40 && !(await A.query(x + 1, y + 1)).powered; k++) await A.waitTicks(1);
    A.sendRaw({ t: 'devAsteroid', minutes: 0.4, need: 1 });
    expect(await cant()).toBeNull();
    A.send({ t: 'launch', kind: 'asteroid' });
    await A.sync();
    const id = { id: A.id, token: A.token };
    A.close(); // (away as it gets there)
    await waitFor(() => B.log.filter((m) => m.t === 'asteroid').at(-1)?.asteroid?.end === 'missed', 'it misses', 20_000);
    const C = await TestClient.connect('Shooter', { v: 'test', resume: id });
    await C.subscribe([[s.cx, s.cy]]);
    await waitFor(() => C.stats?.unlocked.includes('asteroidstone') === true, 'the monument in the toolbar');
    await waitFor(() => C.log.some((m) => m.t === 'inbox' && m.items.some((i) => i.msg === copy.asteroid.news.monument)), 'its news kept');
    expect(B.stats?.unlocked.includes('asteroidstone') ?? false, 'not for who sent none').toBe(false);
    expect((await C.build('asteroidstone', x, y + 12)).ok).toBe(true);
    expect(
      (await C.build('asteroidstone', x + 4, y + 12)).toasts.map((t) => t.msg),
      'one a city',
    ).toContain(stone.yourCityAlreadyHasAsteroidMonument);
    expect((await C.build('bulldozer', x, y + 12)).ok).toBe(true);
    await C.waitTicks(1);
    expect((await C.build('asteroidstone', x + 4, y + 12)).ok, 'bulldozed, it can be built again').toBe(true);
    C.close();
    B.close();
  }, 60_000);

  it('is sent by the admin: a city, how long ahead, how many rockets', async () => {
    await resetServer();
    const token = fs.readFileSync(path.join(server().dataDir, 'admin-token'), 'utf8').trim();
    const admin = (body: unknown, withToken = true) =>
      fetch(`${httpUrl()}/admin/asteroid`, {
        method: 'POST',
        headers: { ...(withToken ? { 'x-admin-token': token } : {}), 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }).then(async (r) => ({ status: r.status, body: withToken ? ((await r.json()) as Record<string, unknown>) : {} }));
    const A = await TestClient.connect('Target', { v: 'test' });
    const s = (await A.findFree(...at('inland')))!;
    await A.subscribe([[s.cx, s.cy]]);
    await A.claim(s.cx, s.cy);
    A.send({ t: 'renameCity', name: 'Bullseye' });
    await A.sync();
    expect((await admin({ city: 'Bullseye' }, false)).status, 'only with the token').toBe(404);
    expect((await admin({})).status).toBe(400);
    expect((await admin({ city: 'Nowhere' })).status).toBe(400);
    expect((await admin({ city: 'Bullseye', minutes: 0 })).status).toBe(400);
    expect((await admin({ city: 'Bullseye', need: 1.5 })).status).toBe(400);
    expect((await admin({ city: 'Bullseye' })).status, 'nothing built there').toBe(400);
    for (let k = 0; k < 6; k++) await A.build('road', s.cx * CHUNK + 20 + k, s.cy * CHUNK + 20);
    const t = Date.now();
    const r = await admin({ city: 'bullseye', minutes: 720, need: 4 });
    expect(r.body).toMatchObject({ ok: true, city: 'Bullseye', need: 4 });
    expect(Math.abs(Date.parse(r.body.hitsAt as string) - t - 720 * 60_000)).toBeLessThan(5000);
    await waitFor(() => A.log.some((m) => m.t === 'asteroid' && m.asteroid?.need === 4), 'everyone hears');
    expect((await admin({ city: 'Bullseye' })).status, 'one at a time').toBe(400);
    A.close();
  });
});

describe('its crater', () => {
  /** A city of one plot, roads all over but for the sea left of x = `sea`; hit at (x, y). */
  const hit = (sea: number, x: number, y: number) => {
    const W = CHUNK,
      tiles = Array.from({ length: W * W }, (_, i) => (i % W < sea ? RIVER : ROADS | BULLBIT));
    const p = { id: 'a', name: 'A', cityName: 'Hitville', chunks: [chunkKey(0, 0)], stats: {} };
    const added: { kind: string; x: number; y: number }[] = [];
    const world = {
      W,
      H: W,
      CX: 1,
      tiles,
      get: (tx: number, ty: number) => tiles[ty * W + tx],
      set: (tx: number, ty: number, v: number) => void (tiles[ty * W + tx] = v),
      unbury: () => {},
      buildings: { at: () => undefined, add: (kind: string, cx: number, cy: number) => void added.push({ kind, x: cx, y: cy }) },
    };
    const players = { players: new Map([[p.id, p]]), claims: new Map([[p.chunks[0], p.id]]), dirty: false };
    const d = new Disasters(world as never, players as never, new Uint8Array(1), { at: () => 5 } as never, { ignite: () => false, isFrozen: () => false });
    expect(d.impact(x, y, 1)).toBe(true);
    return added;
  };
  const h = Math.floor(IMPACT.crater / 2);

  it('is round where it hit', () => expect(hit(0, 30, 30)).toEqual([{ kind: 'crater', x: 30 - h, y: 30 - h }]));
  it('moves over where the sea or the border is in the way', () => {
    expect(hit(20, 20, 30)).toEqual([{ kind: 'crater', x: 20, y: 30 - h }]);
    expect(hit(0, 30, CHUNK - 1)).toEqual([{ kind: 'crater', x: 30 - h, y: CHUNK - IMPACT.crater }]);
  });
});
