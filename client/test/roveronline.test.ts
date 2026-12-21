// The rover levels' own page as a mayor's (client/src/roveronline.ts, roversync.ts): joining makes a mayor and sends
// the server what was solved here (the programs behind the bests it hasn't), the stored programs and the sandbox;
// the server's bests are taken in, the best of each score winning; sends kept to the server's rates.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LEVELS, YARD_RATES, emptySandbox, paintSandbox, type ClientMsg, type ServerMsg, type YardBest } from '@globalcity/shared';
import type { Identity } from '../src/identity.ts';
import { LOCAL_KEY, LocalYard } from '../src/roverlocal.ts';
import { OnlineYard, Paced, type Link } from '../src/roveronline.ts';
import { mergeSolved, programsToSend, solvesToSend } from '../src/roversync.ts';

const [L1, L2] = [LEVELS[0].id, LEVELS[1].id];
/** level 1 in 5 instructions, in 6 (a Drill after it ends), and level 2 */
const GOOD = 'FWD; FWD; FWD; FWD; DRL';
const LONGER = 'FWD; FWD; FWD; FWD; DRL; DRL';
const TURN = 'FWD; FWD; FWD; FWD; LFT; FWD; FWD; LFT; PIC';
const text = (t: string): string => t.replaceAll('; ', '\n');
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const best = (size: number, cycles: number, power: number, program = 'FWD'): YardBest => ({ size, cycles, power, program });

function memory(init: Record<string, string> = {}): Pick<Storage, 'getItem' | 'setItem'> & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: (k) => (Object.hasOwn(data, k) ? data[k] : null), setItem: (k, v) => void (data[k] = String(v)) };
}
/** a server's side of the page's connection, as the test says */
class FakeLink implements Link {
  sent: ClientMsg[] = [];
  connects: (Identity | null)[] = [];
  stayed: Identity | null = null;
  open = false;
  private fns: { msg: ((m: ServerMsg) => void)[]; close: (() => void)[] } = { msg: [], close: [] };
  connect(me: Identity | null): void {
    this.connects.push(me);
    this.open = true;
  }
  stay(me: Identity): void {
    this.stayed = me;
  }
  send(m: ClientMsg): boolean {
    if (this.open) this.sent.push(m);
    return this.open;
  }
  on(what: 'msg' | 'close', fn: never): void {
    this.fns[what].push(fn);
  }
  hear(m: ServerMsg): void {
    for (const f of this.fns.msg) f(m);
  }
  drop(): void {
    this.open = false;
    for (const f of this.fns.close) f();
  }
  of<K extends ClientMsg['t']>(t: K): Extract<ClientMsg, { t: K }>[] {
    return this.sent.filter((m): m is Extract<ClientMsg, { t: K }> => m.t === t);
  }
}
const ME = { id: 'm1', token: 't1', name: 'Mayor-1' };
function ids(start: Identity = {}): { load(): Identity; save(i: Identity): void; saved: Identity[] } {
  let cur = start;
  const saved: Identity[] = [];
  return {
    saved,
    load: () => cur,
    save: (i) => {
      cur = i;
      saved.push(i);
    },
  };
}
const hello = (solved: Record<number, YardBest> = {}, extra: Partial<Extract<ServerMsg, { t: 'yardHello' }>> = {}): ServerMsg => ({
  t: 'yardHello',
  player: { ...ME, cityName: '' },
  yard: { solved },
  solve: true,
  ...extra,
});

describe('what goes to the server', () => {
  it("sends the programs behind the bests the server hasn't, in the order of the levels", () => {
    const kept = {
      solved: { [L2]: best(9, 9, 41, 'T'), [L1]: best(5, 5, 35, 'latest') },
      runs: { [L1]: { size: 'short', cycles: 'short', power: 'frugal' } },
    };
    expect(solvesToSend(kept, {})).toEqual([
      { level: L1, program: 'short' },
      { level: L1, program: 'frugal' },
      { level: L2, program: 'T' },
    ]);
    // (the server's as good or better: nothing; better at one score only: that one's program)
    expect(solvesToSend(kept, { [L1]: best(5, 5, 35), [L2]: best(9, 9, 41) })).toEqual([]);
    expect(solvesToSend(kept, { [L1]: best(5, 5, 40), [L2]: best(8, 8, 30) })).toEqual([{ level: L1, program: 'frugal' }]);
  });

  it("takes in the server's bests, the best of each score winning", () => {
    const kept = { solved: { [L1]: { ...best(6, 5, 35, 'mine'), at: 2000 } }, runs: { [L1]: { size: 'a', cycles: 'b', power: 'c' } } };
    const m = mergeSolved(kept, { [L1]: { ...best(5, 7, 35, 'theirs'), at: 1000 }, [L2]: best(9, 9, 41), 999: best(1, 1, 1) });
    expect(m.solved[L1]).toEqual({ size: 5, cycles: 5, power: 35, program: 'mine', at: 1000 });
    // (the program behind the server's better size isn't known here)
    expect(m.runs[L1]).toEqual({ cycles: 'b', power: 'c' });
    expect(m.solved[L2]).toMatchObject({ size: 9 });
    expect(m.solved).not.toHaveProperty('999');
    expect(kept.solved[L1].size, 'what it was given stays').toBe(6);
  });

  it("sends the stored programs the server hasn't, or has older", () => {
    const mine = [
      { name: 'a', text: 'FWD', at: 5 },
      { name: 'B', text: 'LFT', at: 5 },
      { name: 'c', text: 'RGT', at: 1 },
      { name: 'd', text: 'DRL', at: 1 },
    ];
    const server = [
      { name: 'b', text: 'FWD', at: 1 },
      { name: 'c', text: 'FWD', at: 9 },
      { name: 'd', text: 'DRL', at: 0 },
    ];
    expect(programsToSend(mine, server).map((p) => p.name)).toEqual(['a', 'B']);
  });
});

describe('paced sends', () => {
  afterEach(() => vi.useRealTimers());
  it('stays under the server rate, in order, and replaces what waits under the same key', () => {
    vi.useFakeTimers();
    let now = 0;
    const out: ClientMsg[] = [];
    const p = new Paced(
      YARD_RATES.solve,
      (m) => out.push(m),
      () => now,
    );
    for (let i = 0; i < 20; i++) p.send({ t: 'roverSolve', level: i, program: '' });
    expect(out.length).toBeLessThan(YARD_RATES.solve.burst);
    p.send({ t: 'roverRanks' }, 'r');
    p.send({ t: 'roverRanks' }, 'r');
    // (the server's bucket, beside it: nothing it would drop)
    let tokens = YARD_RATES.solve.burst - out.length,
      last = 0;
    for (let t = 0; t < 120_000 && p.waiting; t += 100) {
      now = t;
      const n = out.length;
      vi.advanceTimersByTime(100);
      tokens = Math.min(YARD_RATES.solve.burst, tokens + ((t - last) / 1000) * YARD_RATES.solve.perSec) - (out.length - n);
      last = t;
      expect(tokens).toBeGreaterThanOrEqual(0);
    }
    expect(out.map((m) => (m.t === 'roverSolve' ? m.level : m.t))).toEqual([...Array.from({ length: 20 }, (_, i) => i), 'roverRanks']);
  });
});

describe('the page as a mayor', () => {
  it('plays here alone till the player joins, then is a mayor with everything sent', async () => {
    const store = memory(),
      link = new FakeLink(),
      id = ids();
    const y = new OnlineYard(store, link, id);
    y.start();
    expect(link.connects).toEqual([]);
    expect(y.joined).toBe(false);
    expect(y.boards).toBeNull();
    expect(y.solve(L1, LONGER)).toBe(true);
    y.solve(L1, GOOD);
    y.solve(L2, TURN);
    y.saveProgram('findIce', 'FWD; DRL');
    const map = paintSandbox(emptySandbox(), 5, 5, 'r');
    y.keepSandbox(map);
    expect(link.sent).toEqual([]);
    const joined = y.join();
    expect(link.connects).toEqual([null]);
    link.hear(hello());
    expect(await joined).toBe(true);
    expect(id.saved).toEqual([ME]);
    expect(link.stayed).toEqual(ME);
    expect(y.joined).toBe(true);
    expect(y.boards).not.toBeNull();
    // (the programs behind the best of each score: GOOD the shortest, LONGER as quick and frugal and first; then level 2)
    expect(link.of('roverSolve')).toEqual([
      { t: 'roverSolve', level: L1, program: text(GOOD) },
      { t: 'roverSolve', level: L1, program: text(LONGER) },
      { t: 'roverSolve', level: L2, program: text(TURN) },
    ]);
    expect(link.of('roverSandbox')).toEqual([{ t: 'roverSandbox', map }]);
    // the stored programs: asked for, then the page's sent
    expect(link.of('roverPrograms')).toHaveLength(1);
    link.hear({ t: 'roverPrograms', programs: [] });
    expect(link.of('roverProgramSave')).toEqual([{ t: 'roverProgramSave', name: 'findIce', program: 'FWD\nDRL' }]);
    expect(
      y.programs().map((p) => p.name),
      'kept till the server answers',
    ).toEqual(['findIce']);
    link.hear({ t: 'roverPrograms', programs: [{ name: 'findIce', text: 'FWD\nDRL', at: 7 }] });
    expect(y.programs()).toEqual([{ name: 'findIce', text: 'FWD\nDRL', at: 7 }]);
    // from now on: solves and boards go to the server
    link.sent = [];
    y.solve(L1, GOOD);
    expect(link.of('roverSolve')).toHaveLength(1);
    y.boards!.askBoard(L1);
    expect(link.of('roverBoard')).toEqual([{ t: 'roverBoard', level: L1 }]);
    link.hear({ t: 'roverRanks', ranks: { [L1]: 3 } });
    expect(y.boards!.ranks()).toEqual({ [L1]: 3 });
  });

  it("takes the server's yard in, and keeps it in the browser", async () => {
    const store = memory(),
      link = new FakeLink();
    const y = new OnlineYard(store, link, ids(ME));
    y.solve(L1, LONGER);
    y.start();
    expect(link.connects).toEqual([ME]);
    const theirs = { [L1]: best(5, 5, 35, text(GOOD)), [L2]: best(9, 9, 41, text(TURN)) };
    link.hear(hello(theirs, { yard: { solved: theirs, sandbox: emptySandbox() } }));
    expect(link.of('roverSolve'), 'nothing better here').toEqual([]);
    await tick();
    expect(y.yard().solved[L1]).toMatchObject({ size: 5 });
    expect(y.yard().sandbox).toEqual(emptySandbox());
    const again = new LocalYard(store);
    expect(Object.keys(again.yard().solved).map(Number).sort()).toEqual([L1, L2].sort());
    // (another page's solve, heard)
    link.hear({ t: 'roverYard', yard: { solved: { ...theirs, [L1]: best(4, 4, 30) } } });
    expect(y.yard().solved[L1]).toMatchObject({ size: 4, power: 30 });
  });

  it('plays on when the server is gone, and sends it what it missed when it is back', () => {
    const link = new FakeLink();
    const y = new OnlineYard(memory(), link, ids(ME));
    y.start();
    link.hear(hello());
    link.drop();
    y.solve(L1, GOOD);
    const map = paintSandbox(emptySandbox(), 2, 2, 's');
    y.keepSandbox(map);
    expect(y.yard().solved).toHaveProperty(String(L1));
    expect(link.of('roverSolve')).toEqual([]);
    link.open = true;
    link.hear(hello({}, { yard: { solved: {}, sandbox: emptySandbox() } }));
    expect(link.of('roverSolve')).toEqual([{ t: 'roverSolve', level: L1, program: text(GOOD) }]);
    expect(link.of('roverSandbox'), 'changed here while away: the page wins').toEqual([{ t: 'roverSandbox', map }]);
  });

  it("is a mayor whose city has no yard: solves stay here, the rest is the server's", () => {
    const link = new FakeLink();
    const y = new OnlineYard(memory(), link, ids(ME));
    y.solve(L1, GOOD);
    y.start();
    link.hear(hello({ [L2]: best(9, 9, 41) }, { solve: false }));
    y.solve(L1, GOOD);
    expect(link.of('roverSolve')).toEqual([]);
    expect(link.of('roverPrograms')).toHaveLength(1);
    expect(y.yard().solved).toHaveProperty(String(L2));
    expect(y.boards).not.toBeNull();
    expect(y.carries).toBe(false);
  });

  it("a join that can't be made says so", async () => {
    const link = new FakeLink();
    const y = new OnlineYard(memory(), link, ids());
    const joined = y.join();
    link.drop();
    expect(await joined).toBe(false);
    expect(y.joined).toBe(false);
  });

  it('keeps the programs behind each best score in the browser', () => {
    const store = memory();
    const y = new LocalYard(store);
    y.solve(L1, LONGER);
    y.solve(L1, GOOD);
    expect(JSON.parse(store.data[LOCAL_KEY]).runs[L1]).toEqual({ size: text(GOOD), cycles: text(LONGER), power: text(LONGER) });
  });
});
