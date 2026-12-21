// The rover levels' own page (/rover) as a mayor's: a yard hello makes (or resumes) a mayor without a city, for the
// rover yard alone, with none of the game's map or news; such a mayor's solutions count without a yard (a mayor with
// a city still needs one), they are on the leaderboards by their own name, and they are kept by the idle sweeps.
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { YARD_RATES, configureWorld, copy, type ClientMsg, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, settle, sleep, textRe, ticks, waitFor, wsUrl } from './support/client.ts';
import { at } from './support/fixture.ts';
import { World } from '../src/world.ts';
import { Places } from '../src/places.ts';
import { Players, PRUNE_MAYOR_DAYS, PRUNE_VISITOR_DAYS } from '../src/players.ts';
import { solveLevel } from '../src/roveryard.ts';
import { resetConfig, updateConfig } from '../src/config.ts';

// (by level id: Forward and Turning, the first two)
const GOOD = { 12: 'FWD; FWD; FWD; FWD; DRL', 13: 'FWD; FWD; FWD; FWD; LFT; FWD; FWD; LFT; PIC' };
const LONGER = 'FWD; FWD; FWD; FWD; DRL; DRL';
type Hello = Extract<ServerMsg, { t: 'yardHello' }>;
type Yard = Extract<ServerMsg, { t: 'roverYard' }>;

/** A rover levels' page: a socket that says the yard hello (as `me`, or as a new mayor). */
class YardPage {
  log: ServerMsg[] = [];
  hello!: Hello;
  private constructor(private readonly ws: WebSocket) {
    ws.on('message', (d) => this.log.push(JSON.parse(d.toString()) as ServerMsg));
  }
  static async open(me?: { id: string; token: string }): Promise<YardPage> {
    const ws = new WebSocket(wsUrl());
    await new Promise<void>((res, rej) => {
      ws.once('open', res);
      ws.once('error', rej);
    });
    const page = new YardPage(ws);
    page.send({ t: 'hello', yard: true, ...me });
    page.hello = await waitFor(() => page.log.find((m): m is Hello => m.t === 'yardHello'), 'the yard hello');
    return page;
  }
  get id(): string {
    return this.hello.player.id;
  }
  send(m: ClientMsg): void {
    this.ws.send(JSON.stringify(m));
  }
  /** the next message of kind t after what was heard so far */
  async next<K extends ServerMsg['t']>(t: K, send?: ClientMsg): Promise<Extract<ServerMsg, { t: K }>> {
    const n = this.log.length;
    if (send) this.send(send);
    return waitFor(() => this.log.slice(n).find((m): m is Extract<ServerMsg, { t: K }> => m.t === t), t);
  }
  /** a solution sent: the yard after it, or null with the toast that said no */
  async solve(level: number, program: string): Promise<Yard | null> {
    const n = this.log.length;
    this.send({ t: 'roverSolve', level, program });
    const r = await waitFor(() => {
      const after = this.log.slice(n);
      return (
        after.find((m): m is Yard => m.t === 'roverYard') ?? (after.some((m) => m.t === 'toast' && textRe(copy.roverYard.notSolved).test(m.msg)) ? 'no' : null)
      );
    }, `an answer to ${level}`);
    return r === 'no' ? null : r;
  }
  close(): void {
    this.ws.close();
  }
}

describe('the rover levels page as a mayor', () => {
  const pages: YardPage[] = [];
  const page = async (me?: { id: string; token: string }): Promise<YardPage> => {
    const p = await YardPage.open(me);
    pages.push(p);
    return p;
  };
  beforeAll(() => resetServer());
  afterAll(() => pages.forEach((p) => p.close()));

  it('makes a new mayor without a city, and sends none of the game', async () => {
    const p = await page();
    expect(p.hello.player).toMatchObject({ cityName: '' });
    expect(p.hello.player.token).toMatch(/^[0-9a-f]{32}$/);
    expect(p.hello).toMatchObject({ solve: true, yard: { solved: {} } });
    // (a tick or two later: still nothing of the map, the world or the game's news)
    await sleep(ticks(2));
    await p.next('pong', { t: 'ping' });
    expect(new Set(p.log.map((m) => m.t))).toEqual(new Set(['yardHello', 'pong']));
    // (and nothing about a place is answered)
    p.send({ t: 'findRandom' });
    p.send({ t: 'sub', chunks: [[1, 1]] });
    await p.next('pong', { t: 'ping' });
    expect(p.log.some((m) => m.t === 'freeSpot')).toBe(false);
  });

  it("takes a city-less mayor's solutions, in order, and ranks them by name", async () => {
    const p = await page();
    expect(await p.solve(13, GOOD[13]), 'not open yet').toBeNull();
    expect(await p.solve(12, 'FWD; DRL'), 'not a solution').toBeNull();
    expect((await p.solve(12, LONGER))?.yard.solved[12]).toMatchObject({ size: 6 });
    expect((await p.solve(12, GOOD[12]))?.yard.solved[12]).toMatchObject({ size: 5 });
    expect((await p.solve(13, GOOD[13]))?.yard.solved).toHaveProperty('13');
    const ranks = await p.next('roverRanks', { t: 'roverRanks' });
    expect(Object.keys(ranks.ranks).sort()).toEqual(['12', '13']);
    const board = await p.next('roverBoard', { t: 'roverBoard', level: 12 });
    expect(board.board!.scores.size.me).toMatchObject({ me: true, city: '', name: p.hello.player.name });
    // (the sandbox and stored programs: the mayor's too)
    const programs = await p.next('roverPrograms', { t: 'roverProgramSave', name: 'drillAhead', program: GOOD[12] });
    expect(programs.programs.map((x) => x.name)).toEqual(['drillAhead']);
  });

  it('is the same mayor on the game page and on another rover page, who hear its solves', async () => {
    const p = await page();
    const me = { id: p.id, token: p.hello.player.token };
    const game = await TestClient.connect('Mayor-Rover', { resume: me });
    expect(game.id).toBe(p.id);
    expect(game.stats?.chunks ?? 0).toBe(0);
    const again = await page(me);
    expect(again.id).toBe(p.id);
    const n = game.log.length;
    expect(await p.solve(12, GOOD[12])).not.toBeNull();
    await waitFor(() => game.log.slice(n).find((m) => m.t === 'roverYard'), 'the game page hears it');
    await waitFor(() => again.log.find((m) => m.t === 'roverYard'), 'the other rover page hears it');
    // (and the other way: a game page's change of the stored programs)
    game.send({ t: 'roverProgramSave', name: 'fromGame', program: GOOD[12] });
    await waitFor(() => p.log.find((m) => m.t === 'roverPrograms' && m.programs.some((x) => x.name === 'fromGame')), 'the rover page hears it');
    await game.close();
  });

  it("refuses a mayor's with a city but no yard", async () => {
    const c = await TestClient.connect('Mayor-CityNoYard');
    await settle(c, [at('east')], 4, 4);
    const p = await page({ id: c.id, token: c.token });
    expect(p.hello.solve).toBe(false);
    expect(await p.solve(12, GOOD[12])).toBeNull();
    expect((await p.next('roverYard', { t: 'roverYard' })).yard.solved).toEqual({});
    await c.close();
  });

  it('keeps to the rate of solutions a page may send', async () => {
    const p = await page();
    for (let i = 0; i < YARD_RATES.solve.burst + 3; i++) p.send({ t: 'roverSolve', level: 12, program: GOOD[12] });
    await p.next('pong', { t: 'ping' });
    expect(p.log.filter((m) => m.t === 'roverYard')).toHaveLength(YARD_RATES.solve.burst);
  });
});

describe('city-less mayors on the yard leaderboards', () => {
  const DAY = 86_400_000;
  beforeAll(() => {
    configureWorld(512, 256);
    updateConfig({ abandonDayMs: DAY });
  });
  afterAll(resetConfig);

  it('are kept by the idle sweeps, the others without a city are not', () => {
    const players = new Players(new World(), new Places());
    const now = Date.now();
    const yard = players.create(),
      visitor = players.create(),
      gone = players.create();
    expect(solveLevel(yard, 12, GOOD[12], now)).toBe(true);
    yard.lastSeen = now - PRUNE_MAYOR_DAYS * 10 * DAY;
    visitor.lastSeen = now - PRUNE_VISITOR_DAYS * DAY - 1000;
    gone.lastSeen = now - PRUNE_MAYOR_DAYS * DAY - 1000;
    gone.cityName = 'Gone';
    expect(players.prune(now)).toBe(2);
    expect([...players.players.keys()]).toEqual([yard.id]);
  });
});
