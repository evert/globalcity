// The cities' work on Venus (venusmissions.ts), on a made-up ground: the ship's landers and hold, what a page may send,
// what is told while a lander works and after, a restart in the middle, and what is kept. Then through the server.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  LANDER_DROP,
  LANDER_FALL,
  landerSpot,
  VENUS_LANDERS,
  VENUS_MILESTONE,
  LANDER_MINUTE_MS,
  RECORDS_KEPT,
  SHIP_HOLD,
  SHIP_LANDERS,
  VENUS_H,
  VENUS_SQUARE,
  VENUS_W,
  venusGroundMap,
  wreckStage,
  type ServerMsg,
  type VenusRecord,
} from '@globalcity/shared';
import { VenusMissions, VOLCANO_MS } from '../src/venusmissions.ts';
import { ALL, KEEP, VenusLandings } from '../src/venuslandings.ts';
import { VenusSites, squareAt, squareOf, squaresOf } from '../src/venussites.ts';
import type { PlayerRecord, Players } from '../src/players.ts';
import { TestClient, adminSet, resetServer, waitFor } from './support/client.ts';
import { VENUS_TOP } from './support/fixture.ts';

const peak = squareAt(0.5, 194.6),
  top = { x: peak.x * VENUS_SQUARE, y: peak.y * VENUS_SQUARE };
const elev = new Int16Array(VENUS_W * VENUS_H);
elev[top.y * VENUS_W + top.x] = 9500;
const sites = new VenusSites(squaresOf(venusGroundMap(elev, new Uint8Array(VENUS_W * VENUS_H).fill(2), VENUS_W, VENUS_H)));
const T0 = VOLCANO_MS * 1000 + 5;
const FALL = LANDER_FALL * LANDER_MINUTE_MS;
const PACK = { camera: 1, insulation: 2, coolant: 3, battery: 1, antenna: 1 };
const JOBS = [{ id: 'photo' }, { id: 'send' }];

function setup(file?: string, tileHeight?: (x: number, y: number) => number) {
  file ??= path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'venus-')), 'venus.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00' } as PlayerRecord,
    q = { id: 'p2', name: 'Other', cityName: 'Elsewhere', color: '#0f0' } as PlayerRecord;
  const players = {
    players: new Map([
      ['p1', p],
      ['p2', q],
    ]),
  } as unknown as Players;
  const v = new VenusMissions(file, players, sites, false, Math.random, tileHeight);
  const minutes: VenusRecord[] = [],
    toasts: { playerId: string; msg: string }[] = [],
    levels: number[] = [],
    gone: string[] = [];
  Object.assign(v.hooks, {
    minute: (_: string, r: VenusRecord) => void minutes.push(structuredClone(r)),
    toast: (t: { playerId: string; msg: string }) => void toasts.push(t),
    answered: (_: string, n: number) => void levels.push(n),
    shipDone: (id: string) => void gone.push(id),
  });
  return { v, p, q, file, minutes, toasts, levels, gone };
}
/** Its minutes go by till it is done. */
function run(v: VenusMissions, from: number): number {
  let t = from;
  for (let i = 0; i < 400 && v.tick(t); i++) t += LANDER_MINUTE_MS;
  return t;
}

describe('a city’s work on Venus', () => {
  it('has four requests from the start, and the same ones after a restart', () => {
    const { v, file } = setup();
    const mine = v.mine('p1');
    expect(mine.asks).toHaveLength(4);
    expect(mine.asks.every((a) => !a.done && !a.have.length)).toBe(true);
    expect(setup(file).v.mine('p1').asks).toEqual(mine.asks);
  });

  it('turns down what a page shouldn’t send', () => {
    const { v, p } = setup();
    expect(v.drop(p, 500, 300, PACK, JOBS, T0), 'no ship').not.toBeNull();
    v.shipThere('p1');
    const bad: [number, number, unknown, unknown][] = [
      [-1, 3, PACK, JOBS],
      [VENUS_W, 3, PACK, JOBS],
      [5, VENUS_H, PACK, JOBS],
      [5, 5, { ...PACK, coolant: 99 }, JOBS],
      [5, 5, { insulation: 5, coolant: 6 }, JOBS],
      [5, 5, null, JOBS],
      [5, 5, PACK, []],
      [5, 5, PACK, [{ id: 'drill' }]],
      [5, 5, PACK, Array(17).fill({ id: 'photo' })],
      [5, 5, PACK, 'photo'],
    ];
    for (const [x, y, pack, jobs] of bad) expect(v.drop(p, x, y, pack, jobs, T0), JSON.stringify([x, y, pack, jobs]).slice(0, 80)).not.toBeNull();
    expect(v.mine('p1').ship).toEqual({ landers: SHIP_LANDERS, hold: SHIP_HOLD });
    expect(v.list()).toEqual({ landers: [], older: [] });
  });

  it('gives it time to be seen coming down from space: everyone hears when, and that it is there only then', () => {
    const { v, p, toasts } = setup();
    v.shipThere('p1');
    expect(v.ship('p1')).toEqual({ left: SHIP_LANDERS });
    expect(v.ship('p2')).toBeUndefined();
    const at = T0 + LANDER_DROP * LANDER_MINUTE_MS;
    expect(v.drop(p, top.x, top.y, PACK, JOBS, T0)).toBeNull();
    expect(v.ship('p1')).toEqual({ left: SHIP_LANDERS - 1, drop: { n: 1, ...landerSpot(v.list().landers[0]), at } });
    expect(v.list().landers[0].at).toBe(at);
    v.tick(at - 1);
    expect(toasts).toEqual([]);
    v.tick(at);
    v.tick(at + 1);
    expect(toasts).toMatchObject([{ playerId: '*', except: 'p1', at: { world: 'venus', ...landerSpot(v.list().landers[0]) } }]);
  });
  it('brings it down at once for a page that can’t follow it from space', () => {
    const { v, p } = setup();
    v.shipThere('p1');
    v.drop(p, top.x, top.y, PACK, JOBS, T0, true);
    expect(v.ship('p1')!.drop!.at).toBe(T0 + FALL);
  });
  it('lands one, tells its mayor no more than has happened, and keeps the record', () => {
    const { v, p, minutes, levels, toasts } = setup();
    v.devSet('p1', { asks: ['peak', 'smoke', 'rocks', 'airs'] });
    v.shipThere('p1');
    expect(v.drop(p, top.x, top.y, PACK, JOBS, T0)).toBeNull();
    expect(v.mine('p1').ship).toEqual({ landers: SHIP_LANDERS - 1, hold: { ...SHIP_HOLD, camera: 2, insulation: 7, coolant: 10, battery: 8, antenna: 4 } });
    expect(v.drop(p, 5, 5, PACK, JOBS, T0), 'one at a time').not.toBeNull();
    const { landers } = v.list();
    expect(landers).toMatchObject([{ ownerId: 'p1', cityName: 'Testville', n: 1 }]);
    expect(squareOf(landers[0]), 'somewhere in its square').toEqual(peak);
    expect(landers[0], 'not when it will end').not.toHaveProperty('end');
    expect(v.mine('p1').records, 'nor that it has').toEqual([]);
    const tally = { ownerId: 'p1', cityName: 'Testville', mayor: 'Mayor', color: '#f00', landed: 1 };
    expect(v.tally(), 'nothing of what it will answer').toEqual([{ ...tally, answered: 0 }]);
    run(v, T0);
    expect(v.tally()).toEqual([{ ...tally, answered: levels.at(-1) ?? 0 }]);
    const done = minutes.at(-1)!,
      live = minutes.slice(0, -1);
    expect(done.why).toMatch(/heat|power/);
    live.forEach((r, i) => {
      if (i) expect(r.end).toBeGreaterThan(live[i - 1].end);
      expect(r).not.toHaveProperty('why');
      expect(r).not.toHaveProperty('gain');
      expect([r.did, r.answered]).toEqual([[], []]);
      expect(r.temps.length).toBeLessThanOrEqual(r.end / 2);
      for (const b of r.broke) expect(b.at).toBeLessThanOrEqual(r.end);
      for (const s of [...r.spans, ...r.packets]) if (s) expect(s.to).toBeLessThanOrEqual(r.end);
      for (const q of r.packets) if (q.finding) expect(q.home).toBeLessThanOrEqual(r.end);
      for (const e of r.eruptions) expect(e).toBeLessThan(r.end);
    });
    expect(
      live.some((r) => r.packets[0]?.finding),
      'its photo is seen as it gets home',
    ).toBe(true);
    expect(done.answered).toContain('peak');
    expect(levels).toEqual([done.answered.length]);
    expect(toasts.filter((t) => t.playerId === 'p1')).toHaveLength(done.answered.length);
    for (const t of toasts.filter((x) => x.playerId === 'p1'))
      expect(t, 'its news goes to it').toMatchObject({ at: { world: 'venus', ...landerSpot(landers[0]) } });
    expect(v.record('p1', 1, T0 + 1e9)).toEqual(done);
    expect(v.record('p2', 1, T0 + 1e9), 'not another mayor’s').toBeNull();
    expect(v.mine('p1').records).toMatchObject([{ n: 1, answered: done.answered, sent: 1, made: 1 }]);
    expect(v.list().landers[0].end).toBe(done.end);
    expect(v.mine('p1').records[0]).toMatchObject({ x: v.list().landers[0].x, y: v.list().landers[0].y });
  });

  it('says what a drill missed of what was asked for, unless it brought any of it', () => {
    const { v, p } = setup();
    v.devSet('p1', { asks: ['frost', 'gas', 'floor', 'hour'] });
    v.shipThere('p1');
    const drill = { drill: 1, insulation: 2, coolant: 3, battery: 1, antenna: 1 },
      jobs = [{ id: 'drill' }, { id: 'send' }, { id: 'send' }];
    v.drop(p, 500, 330, drill, jobs, T0);
    const t = run(v, T0);
    expect(v.record('p1', 1, t)!.packets[0].finding).toEqual({ job: 'drill', through: false, ground: 'plain', not: ['frost'] });
    v.devSet('p1', { fresh: true, asks: ['peak', 'gas', 'rocks', 'hour'] });
    v.shipThere('p1');
    v.drop(p, 500, 330, drill, jobs, t);
    const u = run(v, t);
    expect(v.record('p1', 1, u)!.packets[0].finding).toMatchObject({ ground: 'plain', not: ['mountain', 'folds'] });
    v.drop(p, top.x, top.y, drill, jobs, u);
    expect(v.record('p1', 2, run(v, u))!.packets[0].finding, 'the half of it').not.toHaveProperty('not');
  });

  it('goes on after a restart as if there had been none', () => {
    const one = setup();
    one.v.shipThere('p1');
    expect(one.v.drop(one.p, top.x, top.y, PACK, JOBS, T0)).toBeNull();
    const [two, three] = [2, 3].map((n) => {
      fs.copyFileSync(one.file, `${one.file}.${n}`);
      return setup(`${one.file}.${n}`);
    });
    const t = T0 + FALL + 30 * LANDER_MINUTE_MS;
    expect(two.v.record('p1', 1, t)).toEqual(one.v.record('p1', 1, t));
    run(one.v, t);
    run(two.v, t);
    expect(two.minutes).toEqual(one.minutes);
    // down for longer than it lasted: it is done at the first tick
    expect(three.v.tick(T0 + 86_400_000)).toBe(false);
    expect(three.minutes).toEqual([one.minutes.at(-1)]);
    expect(three.levels).toEqual(one.levels);
  });

  it('tells everyone else once, of the last answer alone, and nothing of what it was or brought', () => {
    const news = (s: ReturnType<typeof setup>): string[] => s.toasts.filter((t) => t.playerId === '*' && t.msg.includes('🏛')).map((t) => t.msg);
    const first = setup();
    first.v.devSet('p1', { asks: ['peak', 'smoke', 'rocks', 'airs'] });
    first.v.shipThere('p1');
    first.v.drop(first.p, top.x, top.y, PACK, JOBS, T0);
    run(first.v, T0);
    expect(first.levels).toEqual([1]);
    expect(news(first), 'the first three are its own').toEqual([]);

    const last = setup();
    last.v.devSet('p1', { asks: ['smoke', 'rocks', 'airs', 'peak'], answer: 3 });
    last.v.shipThere('p1');
    last.v.drop(last.p, top.x, top.y, PACK, JOBS, T0);
    const t = run(last.v, T0);
    expect(last.levels.at(-1)).toBe(4);
    expect(news(last)).toEqual(['🏛 Testville (Mayor) has completed its Venus science']);
    expect(last.toasts.filter((x) => x.playerId === 'p1').map((x) => x.msg)).toEqual([expect.stringMatching(/helicopter/)]);
    // the same again answers nothing new; nor does a restart
    last.v.drop(last.p, top.x, top.y, PACK, JOBS, t);
    run(last.v, t);
    expect(news(last)).toHaveLength(1);
    const again = setup(last.file);
    run(again.v, t + 1e9);
    expect(news(again)).toEqual([]);
  });

  it('takes the quakes out of a save from when they were asked for', () => {
    const one = setup();
    one.v.devSet('p1', { asks: ['frost', 'gas', 'floor', 'airs'], answer: 4 });
    one.v.shipThere('p1');
    one.v.drop(one.p, 500, 330, { mic: 1, insulation: 2, coolant: 2, antenna: 1 }, [{ id: 'listen' }, { id: 'send' }], T0);
    run(one.v, T0);
    const old = JSON.parse(fs.readFileSync(one.file, 'utf8'));
    const { p1 } = old.cities;
    delete p1.past;
    p1.quakes = { 3: [10, 35] };
    p1.marks = [];
    p1.asks[3] = 'quakes';
    p1.records[0].packets[0].finding = { job: 'listen', quakes: [10], side: 'N', here: true, eruptions: [] };
    p1.records[0].packets.push({
      ...p1.records[0].packets[0],
      job: 'photo',
      finding: { job: 'photo', tipped: false, erupts: false, sights: [{ what: 'rift', angle: 0, far: 1 }] },
    });
    const load = (have: string[]): ReturnType<typeof setup> => {
      const file = `${one.file}.${have.length}`;
      fs.writeFileSync(file, JSON.stringify({ ...old, cities: { p1: { ...p1, have } } }));
      return setup(file);
    };
    // asked for: another that it hasn't done
    const open = load(['frost', 'gas', 'floor', 'high', 'low']),
      mine = open.v.mine('p1');
    expect(mine.asks.map((a) => a.ask)).toEqual(['frost', 'gas', 'floor', expect.stringMatching(/^(late|hour)$/)]);
    expect([...open.v.answers()]).toEqual([['p1', 3]]);
    expect(mine.ship!.landers).toBe(SHIP_LANDERS - 1);
    expect(setup(open.file).v.mine('p1').asks, 'the same one after the next start').toEqual(mine.asks);
    // answered: it counts, and isn't named
    const done = load(['frost', 'gas', 'floor', 'quakes', 'high', 'low']);
    expect(done.v.mine('p1')).toMatchObject({ past: 1, asks: [{ ask: 'frost' }, { ask: 'gas' }, { ask: 'floor' }] });
    expect(done.v.allAnswered('p1')).toBe(true);
    expect([...setup(done.file).v.answers()]).toEqual([['p1', 4]]);
    for (const s of [open, done]) expect(fs.readFileSync(s.file, 'utf8')).not.toMatch(/quake|marks|side|rift/);
  });

  it('lets the ship go with its last lander, and keeps so many records and no more', () => {
    const { v, p, gone } = setup();
    let t = T0;
    for (let i = 0; i < RECORDS_KEPT + 7; i++) {
      if (i % SHIP_LANDERS === 0) v.shipThere('p1');
      expect(v.drop(p, 400 + i, 300, {}, [{ id: 'wait', min: 5 }], t)).toBeNull();
      t = run(v, t) + 1000;
      expect(gone.length).toBe(Math.floor((i + 1) / SHIP_LANDERS));
    }
    const { records, ship } = v.mine('p1');
    expect(records).toHaveLength(RECORDS_KEPT);
    expect(records.at(-1)!.n).toBe(RECORDS_KEPT + 7);
    expect(ship!.landers).toBe(3);
    const all = v.list().landers.length;
    expect(all, 'the landings are not a city’s records').toBeGreaterThan(RECORDS_KEPT - 1);
    v.cityEnded('p1');
    expect(
      v.list().landers.map((l) => [l.ownerId, l.cityName]),
      'its wrecks stay',
    ).toEqual(Array(all).fill(['', 'Testville']));
  });

  it('has one volcano smoking for two weeks, then another', () => {
    const { v, file } = setup();
    v.mine('p1');
    const at = v.smoke(T0)!;
    expect(v.smoke(T0 + VOLCANO_MS - 10)).toEqual(at);
    expect(v.smoke(T0 + VOLCANO_MS)).not.toEqual(at);
    expect(setup(file).v.smoke(T0)).toEqual(at);
  });
});

describe('a landing square', () => {
  const at = { x: 41, y: 22 },
    sq = squareOf(at),
    DAY = 86_400_000;
  const lander = (n: number, t: number, end?: number) => ({
    ownerId: `o${n}`,
    cityName: `City ${n}`,
    n,
    at: t,
    tipped: false,
    ...(end === undefined ? {} : { end }),
  });
  /** One after the other, all done. */
  const fill = (v: VenusLandings, many: number, to = at): void => {
    for (let i = 1; i <= many; i++) v.add(lander(i, T0 + i * 1000, 0), to, () => 0.5);
  };

  it('has four places, whose landers never stand on one another', () => {
    const v = new VenusLandings();
    for (let i = 1; i <= 4; i++) expect(v.add(lander(i, T0), at, () => 0.99)!.landers).toHaveLength(1);
    const l = v.list();
    expect(l.map(squareOf)).toEqual(Array(4).fill(sq));
    expect(new Set(l.map((p) => `${p.x >> 1},${p.y >> 1}`)).size).toBe(4);
    expect(
      v.add(lander(5, T0), at, () => 0),
      'all four at work',
    ).toBeNull();
    expect(v.add(lander(5, T0), { x: at.x + 4, y: at.y }, () => 0)).not.toBeNull();
  });

  it('breaks up its oldest wreck as the next comes down, when there is no room', () => {
    const v = new VenusLandings();
    v.add(lander(1, T0), at, () => 0); // (still at work)
    for (let i = 2; i <= 4; i++) v.add(lander(i, T0 + i, 0), at, () => 0);
    const c = v.add(lander(5, T0 + 50), at, () => 0)!,
      [old, one] = c.landers;
    expect(old).toMatchObject({ n: 2, broken: T0 + 50 });
    expect([one.x, one.y]).toEqual([old.x, old.y]);
    expect([T0 + 49, T0 + 50].map((t) => wreckStage(old, t))).toEqual(['whole', 'pieces']);
    expect(wreckStage(v.of('o1', 1)!, T0 + 50)).toBe('works');
  });

  it('has room again once a wreck has fallen apart by itself', () => {
    const v = new VenusLandings();
    fill(v, 4);
    const l = v.list()[0];
    expect([1, 6, 20, 60].map((d) => wreckStage(l, T0 + d * DAY))).toEqual(['whole', 'pieces', 'scrap', 'stain']);
    expect(v.add(lander(5, T0 + 6 * DAY), at, () => 0)!.landers, 'none broken for it').toHaveLength(1);
  });

  it('keeps the last of them, and a count of the rest', () => {
    const v = new VenusLandings();
    fill(v, KEEP + 5);
    expect(v.list().map((l) => l.n)).toEqual(Array.from({ length: KEEP }, (_, i) => i + 6));
    expect(v.saved().older).toEqual([[sq.y * 256 + sq.x, 5]]);
    const w = new VenusLandings();
    w.load(structuredClone(v.saved()));
    expect(w.saved()).toEqual(v.saved());
    for (let i = 0; i < ALL; i++) w.add(lander(i, T0 + DAY + i, 0), { x: (i * 4) % VENUS_W, y: 100 + 4 * Math.floor(i / 256) }, () => 0);
    expect(w.list()).toHaveLength(ALL);
    expect(w.saved().older.reduce((s, [, n]) => s + n, 0) + ALL).toBe(KEEP + 5 + ALL);
  });

  it('takes in a save from before there were any: every lander in the square its tile is in', () => {
    const one = setup();
    one.v.shipThere('p1');
    let t = T0;
    for (let i = 0; i < 3; i++) {
      one.v.drop(one.p, top.x, top.y, {}, [{ id: 'wait', min: 5 }], t);
      t = run(one.v, t) + 1000;
    }
    const old = JSON.parse(fs.readFileSync(one.file, 'utf8'));
    delete old.landings;
    delete old.older;
    // (two on one tile, and one beside them)
    old.cities.p1.records.forEach((r: VenusRecord, i: number) => {
      Object.assign(r, { x: top.x + (i === 2 ? 3 : 1), y: top.y });
      delete r.metres;
    });
    fs.writeFileSync(one.file, JSON.stringify(old));
    const { v } = setup(one.file, (x) => 6000 + 100 * (x - top.x) + 4),
      { landers } = v.list();
    expect(landers.map((l) => [l.n, l.cityName, l.end !== undefined])).toEqual([1, 2, 3].map((n) => [n, 'Testville', true]));
    expect(landers.map(squareOf)).toEqual(Array(3).fill(peak));
    expect(new Set(landers.map((l) => `${l.x},${l.y}`)).size).toBe(3);
    expect(v.mine('p1').records.map((r) => [r.x, r.y])).toEqual(landers.map((l) => [l.x, l.y]));
    expect(
      v.mine('p1').records.map((r) => r.metres),
      'as high as the tile it was sent to',
    ).toEqual([6100, 6100, 6300]);
    expect(v.record('p1', 3)!.metres).toBe(6300);
    expect(setup(one.file).v.list(), 'and once').toEqual({ landers, older: [] });
  });

  it('says it is full, and the ship keeps its lander', () => {
    const { v, p } = setup();
    const players = (v as unknown as { players: Players }).players.players;
    for (let i = 1; i <= 4; i++) {
      const o = { id: `o${i}`, name: `O${i}`, cityName: `O${i}` } as PlayerRecord;
      players.set(o.id, o);
      v.shipThere(o.id);
      expect(v.drop(o, at.x, at.y, PACK, JOBS, T0)).toBeNull();
    }
    v.shipThere('p1');
    expect(v.drop(p, at.x, at.y, PACK, JOBS, T0)).toMatch(/full/);
    expect(v.mine('p1').ship!.landers).toBe(SHIP_LANDERS);
  });
});

describe('through the server', () => {
  type Of<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;
  const last = <T extends ServerMsg['t']>(c: TestClient, t: T): Of<T> | undefined => [...c.log].reverse().find((m): m is Of<T> => m.t === t);
  let a: TestClient, b: TestClient;
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Lander');
    b = await TestClient.connect('Onlooker');
  });
  afterAll(() => adminSet({ venusLanders: false }));

  it('says nothing of the landers while they are switched off', async () => {
    a.sendRaw({ t: 'devVenus', ship: true });
    a.send({ t: 'myVenus' });
    expect((await waitFor(() => last(a, 'myVenus'), 'an answer')).mine).toBeNull();
    a.send({ t: 'venusDrop', x: 5, y: 5, pack: PACK, jobs: JOBS });
    a.send({ t: 'venusSpot', x: 5, y: 5 });
    await a.sync();
    expect(last(a, 'venusSpot')).toBeUndefined();
    b.send({ t: 'watch', world: 'venus' });
    expect(await waitFor(() => last(b, 'venus'), 'its map')).toMatchObject({ landers: [], smoke: null });
  });

  it('shows everyone a lander at work and its wreck, and its mayor alone what it finds', async () => {
    await adminSet({ venusLanders: true });
    a.send({ t: 'watch', world: 'venus' });
    a.sendRaw({ t: 'devVenus', fresh: true, asks: ['peak', 'smoke', 'rocks', 'airs'], ship: true });
    await waitFor(() => last(a, 'myVenus')?.mine?.ship?.landers === SHIP_LANDERS, 'the ship');
    await waitFor(() => last(b, 'venus')?.smoke, 'the smoke, for all');
    a.send({ t: 'venusSpot', ...VENUS_TOP });
    const spot = await waitFor(() => last(a, 'venusSpot'), 'the spot');
    expect(spot.passes.length).toBeGreaterThan(2);
    expect(spot.eruptions, 'nothing it hasn’t recorded').toEqual([]);
    b.sendRaw({ t: 'venusRecord', n: 1 });
    a.send({ t: 'venusDrop', ...VENUS_TOP, pack: PACK, jobs: JOBS });
    await waitFor(() => last(b, 'venusLanders')?.landers.length === 1, 'it came down, for all');
    const rec = (await waitFor(() => a.log.find((m): m is Of<'venusRecord'> => m.t === 'venusRecord' && !!m.record.why), 'its record', 15_000)).record;
    expect(rec.answered).toContain('peak');
    await waitFor(() => last(b, 'venusLanders')?.landers[0].end === rec.end, 'its wreck');
    expect(b.hasToast(/Venus science/)).toBe(false);
    await waitFor(() => last(a, 'myVenus')?.mine?.records.length === 1, 'in its list'); // (comes a moment after the record)
    a.sendRaw({ t: 'devVenus', answer: 3 });
    await waitFor(() => last(a, 'myVenus')?.mine?.asks.filter((x) => x.done).length === 3, 'three of them');
    await a.sync();
    expect(a.stats?.unlocked, 'no milestone yet').not.toContain(VENUS_MILESTONE.id);
    a.sendRaw({ t: 'devVenus', answer: 4 });
    await waitFor(() => a.stats?.unlocked?.includes(VENUS_MILESTONE.id), 'its milestone');
    await b.sync();
    const heard = JSON.stringify(b.log);
    for (const r of VENUS_LANDERS) for (const text of [r.name, r.does, r.news]) expect(heard, 'what it brought is its own').not.toContain(text);
    expect(heard).not.toMatch(/venusscience|helibase/);
    a.sendRaw({ t: 'devVenus', fresh: true });
    await waitFor(() => !a.stats?.unlocked?.includes(VENUS_MILESTONE.id), 'to be earned again');
    expect(b.log.some((m) => m.t === 'venusRecord' || (m.t === 'myVenus' && m.mine))).toBe(false);
    const told = b.log.filter((m) => m.t === 'venus' || m.t === 'venusLanders');
    expect(JSON.stringify(told.map((m) => ({ ...m, cities: 0 })))).not.toMatch(/finding|eruptions|sights|answered|pack|job/);
    // (of a city: how many, and no more)
    const cities = told.flatMap((m) => (m.t === 'venus' || m.t === 'venusLanders' ? m.cities : []));
    expect(cities.at(-1), 'as each lands and is done').toMatchObject({ landed: 1 });
    expect([...new Set(cities.flatMap((c) => Object.keys(c)))].sort()).toEqual(['answered', 'cityName', 'color', 'landed', 'mayor', 'ownerId']);
  });
});
