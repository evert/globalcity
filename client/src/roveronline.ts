// The rover levels' own page (/rover, rover.ts) as a GlobalCity mayor's: once the player joins the leaderboards (or the
// browser already has a mayor: the game's identity, identity.ts), the yard is the mayor's on the server, as in the game
// (server/src/roveryard.ts), with its leaderboards. The page keeps its yard in the browser all the same (roverlocal.ts):
// it plays on when the server can't be reached, and what it solved meanwhile goes to the server when it can
// (roversync.ts). A light connection of its own (YardLink): a yard hello, then the yard's messages only, no map, no
// world, none of the game's news. A mayor with a city but no yard can't send solutions (the server says so): what they
// solve here stays here, the rest (the leaderboards, stored programs, sandbox) is the server's as for everyone.
import { YARD_RATES, type ClientMsg, type SandboxMap, type ServerMsg, type YardBest, type YardBoard, type YardInfo } from '@globalcity/shared';
import { Emitter } from './emitter.ts';
import { SIGNED_OUT_MS, loadIdentity, saveIdentity, type Identity } from './identity.ts';
import type { YardBoards } from './roverhost.ts';
import { LocalYard } from './roverlocal.ts';
import { mergeSolved, programsToSend, solvesToSend } from './roversync.ts';

const PING_MS = 20_000;
/** the ranks are asked for this long after the last ask (ms) */
const RANKS_WAIT_MS = 300;

type Rate = { readonly burst: number; readonly perSec: number };

/** Messages sent no faster than the server takes them (`rate`, a little under it: what goes over is dropped there),
 *  the rest waiting in order. */
export class Paced {
  private tokens: number;
  private at: number;
  private queue: { msg: ClientMsg; key?: string }[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly burst: number;
  private readonly perMs: number;

  constructor(
    rate: Rate,
    private readonly out: (m: ClientMsg) => void,
    private readonly now: () => number = Date.now,
  ) {
    this.burst = Math.max(1, rate.burst - 1);
    this.perMs = (rate.perSec * 0.8) / 1000;
    this.tokens = this.burst;
    this.at = now();
  }
  /** Send `msg`, now or once there's room. `key`: one waiting with the same key is replaced by it (sent in its place). */
  send(msg: ClientMsg, key?: string): void {
    const i = key === undefined ? -1 : this.queue.findIndex((q) => q.key === key);
    if (i >= 0) this.queue[i] = { msg, key };
    else this.queue.push({ msg, key });
    this.pump();
  }
  /** How many wait. */
  get waiting(): number {
    return this.queue.length;
  }
  /** A new connection: nothing waits, its room full. */
  reset(): void {
    this.queue = [];
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.tokens = this.burst;
    this.at = this.now();
  }
  private pump(): void {
    const t = this.now();
    this.tokens = Math.min(this.burst, this.tokens + (t - this.at) * this.perMs);
    this.at = t;
    while (this.queue.length && this.tokens >= 1) {
      this.tokens--;
      this.out(this.queue.shift()!.msg);
    }
    if (this.queue.length && !this.timer)
      this.timer = setTimeout(
        () => {
          this.timer = null;
          this.pump();
        },
        Math.ceil((1 - this.tokens) / this.perMs),
      );
  }
}

/** What the page needs of its connection (YardLink; the tests' own). */
export interface Link {
  /** connect as `me` (null: a new mayor); once connected, says the yard hello; `keep`: connect again when it drops */
  connect(me: Identity | null, keep: boolean): void;
  /** from now on as `me` (the server made them), connecting again when it drops */
  stay(me: Identity): void;
  send(msg: ClientMsg): boolean;
  on(what: 'msg', fn: (m: ServerMsg) => void): void;
  on(what: 'close', fn: () => void): void;
}

/** The page's connection to the server: a WebSocket that says the yard hello, pings, and connects again after a drop
 *  (waiting longer each time) for a mayor. */
export class YardLink extends Emitter<{ msg: ServerMsg; close: void }> implements Link {
  private ws: WebSocket | null = null;
  private me: Identity | null = null;
  private keep = false;
  private attempt = 0;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private ping: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`) {
    super();
  }

  connect(me: Identity | null, keep: boolean): void {
    this.me = me;
    this.keep = keep;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.close();
    }
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      return this.dropped();
    }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempt = 0;
      const { id, token } = this.me ?? {};
      this.send({ t: 'hello', yard: true, ...(id && token ? { id, token } : {}) });
      this.ping = setInterval(() => this.send({ t: 'ping' }), PING_MS);
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws || typeof ev.data !== 'string') return;
      let m: unknown;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      if ((m as { t?: unknown } | null)?.t === 'signedOut') {
        // (a new resume code on another device: over again, as net.ts does)
        this.keep = false;
        this.ws = null;
        ws.close();
        this.dropped();
        setTimeout(() => location.reload(), SIGNED_OUT_MS);
        return;
      }
      if (m && typeof m === 'object' && typeof (m as { t?: unknown }).t === 'string') this.emit('msg', m as ServerMsg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.dropped();
    };
  }
  stay(me: Identity): void {
    this.me = me;
    this.keep = true;
  }
  private dropped(): void {
    if (this.ping) clearInterval(this.ping);
    this.ping = null;
    this.emit('close', undefined);
    if (!this.keep || this.retry) return;
    const wait = Math.min(30_000, 1000 * 2 ** Math.min(this.attempt++, 5)) * (1 + Math.random() * 0.3);
    this.retry = setTimeout(() => {
      this.retry = null;
      if (this.keep) this.connect(this.me, true);
    }, wait);
  }
  send(msg: ClientMsg): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The rover levels' own page's yard: the browser's (LocalYard) and, once there is a mayor, the server's too. */
export class OnlineYard extends LocalYard {
  /** this browser's mayor (null: none: the page plays here alone till they join) */
  private me: Identity | null;
  /** connected, and the yard hello heard */
  private live = false;
  /** the server takes my solutions, as it last said (a mayor's city without a yard: no) */
  private solveOk = true;
  /** a join under way: what it comes to is heard here */
  private joining: ((ok: boolean) => void) | null = null;
  /** a ping's answer waited for (whenSynced) */
  private pongs: (() => void)[] = [];
  /** the first stored programs heard after the yard hello: the page's go to the server then */
  private syncPrograms = false;
  private ranksHeard: Record<number, number> = {};
  private boardsHeard = new Map<number, YardBoard | null>();
  private readonly solves: Paced;
  private readonly asks: Paced;
  private readonly keeps: Paced;
  private readonly boardsOf: YardBoards;
  private ranksTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    store: Store | null,
    private readonly link: Link,
    private readonly ids: { load(): Identity; save(id: Identity): void } = { load: loadIdentity, save: saveIdentity },
    now: () => number = Date.now,
  ) {
    super(store, now);
    const me = ids.load();
    this.me = me.id && me.token ? me : null;
    const out = (m: ClientMsg): void => void this.link.send(m);
    this.solves = new Paced(YARD_RATES.solve, out);
    this.asks = new Paced(YARD_RATES.board, out);
    this.keeps = new Paced(YARD_RATES.keep, out);
    this.boardsOf = {
      ranks: () => this.ranksHeard,
      board: (id) => this.boardsHeard.get(id),
      // (asked again with each level the server takes: once they have all come)
      askRanks: () => {
        if (this.ranksTimer) clearTimeout(this.ranksTimer);
        this.ranksTimer = setTimeout(() => {
          this.ranksTimer = null;
          if (this.live) this.asks.send({ t: 'roverRanks' }, 'ranks');
        }, RANKS_WAIT_MS);
      },
      askBoard: (id) => void (this.live && this.asks.send({ t: 'roverBoard', level: id }, `board${id}`)),
    };
    link.on('msg', (m) => this.heard(m));
    link.on('close', () => {
      this.live = false;
      for (const p of [this.solves, this.asks, this.keeps]) p.reset();
      this.pongs = [];
      this.joined_(false);
    });
  }

  /** Is the page a mayor's? */
  get joined(): boolean {
    return this.me !== null;
  }
  get boards(): YardBoards | null {
    return this.me ? this.boardsOf : null;
  }
  /** Does what is solved here go to the server, now or once the player joins? (Not for a mayor whose city has no
   *  yard.) */
  get carries(): boolean {
    return !this.me || this.solveOk;
  }
  /** Connect, if the page is a mayor's. */
  start(): void {
    if (this.me) this.link.connect(this.me, true);
  }
  /** Join the leaderboards: a new mayor, this page's yard theirs. True once joined; false if the server couldn't be
   *  reached, or said no. */
  join(): Promise<boolean> {
    if (this.me) return Promise.resolve(true);
    return new Promise((done) => {
      const was = this.joining;
      this.joining = (ok) => {
        was?.(ok);
        done(ok);
      };
      if (!was) this.link.connect(null, false);
    });
  }
  private joined_(ok: boolean): void {
    const j = this.joining;
    this.joining = null;
    j?.(ok);
  }
  /** Once all the page had to send has reached the server and been handled there (it handles a socket's messages in
   *  order: a ping's answer after them says so): true; false if that didn't come in `ms`. */
  async whenSynced(ms = 60_000): Promise<boolean> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (this.live && !this.syncPrograms && !this.solves.waiting && !this.keeps.waiting) {
        const pong = new Promise<boolean>((res) => {
          this.pongs.push(() => res(true));
          setTimeout(() => res(false), 5000);
        });
        if (this.link.send({ t: 'ping' }) && (await pong)) return true;
      } else await new Promise((r) => setTimeout(r, 200));
    }
    return false;
  }
  /** The browser's mayor may have changed (another tab joined, or the game made one): a mayor's page connects. */
  identityChanged(): void {
    const me = this.ids.load();
    if (this.me || !me.id || !me.token) return;
    this.me = me;
    this.start();
  }

  private heard(m: ServerMsg): void {
    switch (m.t) {
      case 'yardHello': {
        const { id, token, name } = m.player;
        if (this.me?.id !== id || this.me.token !== token) {
          this.me = { id, token, name };
          this.ids.save(this.me);
        }
        this.link.stay(this.me);
        for (const p of [this.solves, this.asks, this.keeps]) p.reset();
        this.live = true;
        this.solveOk = m.solve;
        this.sync(m.yard);
        this.joined_(true);
        this.changed('yard', 'programs');
        return;
      }
      case 'pong':
        this.pongs.shift()?.();
        return;
      case 'roverYard':
        if (!this.live) return;
        this.takeIn(m.yard.solved);
        this.write();
        this.changed('yard');
        return;
      case 'roverRanks':
        this.ranksHeard = m.ranks;
        this.emit('board', undefined);
        return;
      case 'roverBoard':
        this.boardsHeard.set(m.level, m.board ?? null);
        this.emit('board', undefined);
        return;
      case 'roverPrograms':
        if (!this.live) return;
        if (this.syncPrograms) {
          this.syncPrograms = false;
          const send = programsToSend(this.kept.programs, m.programs);
          for (const p of send) this.keeps.send({ t: 'roverProgramSave', name: p.name, program: p.text });
          // (the page's stay as they are till the server's answers to those come)
          if (send.length) return;
        }
        this.kept.programs = m.programs;
        this.write();
        this.changed('programs');
        return;
    }
  }
  /** Connected: what the page has that the server hasn't goes to it (solutions only if it takes them), what the
   *  server has that the page hasn't is kept here (roversync.ts). */
  private sync(server: YardInfo): void {
    if (this.solveOk) for (const s of solvesToSend(this.kept, server.solved)) this.solves.send({ t: 'roverSolve', level: s.level, program: s.program });
    this.takeIn(server.solved);
    // the sandbox: the page's if the server has none, or it changed here while the server couldn't hear; else the server's
    const mine = this.kept.sandbox;
    if (mine && (this.kept.sandboxUnsent || !server.sandbox)) this.keeps.send({ t: 'roverSandbox', map: mine }, 'sandbox');
    else if (server.sandbox) this.kept.sandbox = server.sandbox;
    delete this.kept.sandboxUnsent;
    this.write();
    this.syncPrograms = true;
    this.keeps.send({ t: 'roverPrograms' });
  }
  private takeIn(server: Record<number, YardBest>): void {
    const { solved, runs } = mergeSolved(this.kept, server);
    this.kept.solved = solved;
    this.kept.runs = runs;
  }

  solve(level: number, program: string): boolean {
    const ok = super.solve(level, program);
    if (ok && this.live && this.solveOk) this.solves.send({ t: 'roverSolve', level, program });
    return ok;
  }
  keepSandbox(map: SandboxMap): void {
    const was = this.kept.sandbox;
    super.keepSandbox(map);
    const m = this.kept.sandbox;
    if (!this.me || !m || m === was) return;
    if (this.live) this.keeps.send({ t: 'roverSandbox', map: m }, 'sandbox');
    else {
      this.kept.sandboxUnsent = true;
      this.write();
    }
  }
  saveProgram(name: string, text: string): void {
    super.saveProgram(name, text);
    if (this.live) this.keeps.send({ t: 'roverProgramSave', name, program: text });
  }
  renameProgram(name: string, to: string): void {
    super.renameProgram(name, to);
    if (this.live) this.keeps.send({ t: 'roverProgramRename', name, to });
  }
  deleteProgram(name: string): void {
    super.deleteProgram(name);
    if (this.live) this.keeps.send({ t: 'roverProgramDelete', name });
  }
}
