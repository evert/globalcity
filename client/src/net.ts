// WebSocket client: identity, hello/welcome, the world watched, auto-reconnect, typed send, ping, binary chunks.
import type { ClientMsg, ServerMsg, WorldId } from '@globalcity/shared';
import { copy, decodeChunk, type ChunkFrame } from '@globalcity/shared';
import { Emitter } from './emitter.ts';
import { SIGNED_OUT_MS, loadIdentity, onSwitched, saveIdentity, switchIdentity, takeResumeHash, type Identity } from './identity.ts';
import { perfEnd, perfNow } from './perf.ts';

export { loadIdentity, saveIdentity, type Identity };

const PING_MS = 20_000;

export type NetEvents = {
  open: void;
  close: void;
  msg: ServerMsg;
  chunk: ChunkFrame;
  status: string;
  /** the world asked for can't be watched: we stay where we were */
  stayed: void;
};

/** What the server sends of the map of the world it has us watch (chunks too, in binary): none of it says which. */
const MAP_MSGS: ReadonlySet<ServerMsg['t']> = new Set<ServerMsg['t']>([
  'tiles',
  'built',
  'claim',
  'claims',
  'unclaim',
  'buildings',
  'building',
  'presence',
  'query',
  'freeSpot',
  'disasters',
  'fireHelis',
  'airports',
  'santa',
  'newYear',
  'shipping',
]);
/** What we send about a place on it, which doesn't say either. */
const PLACE_MSGS: ReadonlySet<ClientMsg['t']> = new Set<ClientMsg['t']>([
  'sub',
  'view',
  'query',
  'build',
  'claim',
  'fund',
  'findFree',
  'findRandom',
  'testDisaster',
]);

/**
 * The page's one connection, for as long as it is open. It watches one world at a time (watch): what comes of a map is
 * always `world`'s. Between asking for another and the server's answer, nothing goes out about a place (it might land
 * on either); asked for yet another meanwhile, what comes of the one in between is dropped.
 */
export class Net extends Emitter<NetEvents> {
  identity: Identity;
  /** the resume code the page was opened with, till it is tried (resume.ts) */
  resumeWith: string | null;
  connected = false;
  /** the world asked for, till the server has answered (null: none) */
  asked: WorldId | null = null;
  /** the world the server sends us now: `world`, but on the way to another by way of a third */
  private sending: WorldId;
  /** what the server has still to answer, in order: only the last answer says where we are */
  private questions: ('hello' | 'watch')[] = [];
  /** it went to another world since `world` was last settled: that map (or this one again) has to start afresh */
  private strayed = false;
  /** nobody's mayor (a world other than the Earth, without a city): to play on the Earth is to say hello there */
  private onlooker = false;
  private ws: WebSocket | null = null;
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private closedByUser = false;
  readonly url: string;

  /** `world`: the world watched (to begin with, the one to ask for) */
  constructor(
    url?: string,
    public world: WorldId = 'earth',
  ) {
    super();
    this.sending = world;
    this.identity = loadIdentity();
    this.resumeWith = takeResumeHash();
    onSwitched(() => this.startOver());
    this.url = url ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  connect(): void {
    this.closedByUser = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.emit('status', this.attempt ? copy.app.bootNotice.reconnecting(this.attempt + 1) : copy.app.bootNotice.connecting);
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (e) {
      console.warn('[net] websocket construct failed', e);
      this.scheduleReconnect();
      return;
    }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.attempt = 0;
      this.connected = true;
      this.questions = [];
      this.hello(this.asked ?? this.world);
      this.startPing();
      this.emit('status', copy.app.bootNotice.connected);
      this.emit('open', undefined);
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      if (ev.data instanceof ArrayBuffer) {
        if (this.sending !== this.world) return;
        const t0 = perfNow();
        const chunk = decodeChunk(ev.data);
        perfEnd('chunk.decode', t0);
        if (chunk) this.emit('chunk', chunk);
        else console.warn('[net] unknown binary frame', ev.data.byteLength);
        return;
      }
      if (typeof ev.data !== 'string') return;
      let msg: ServerMsg;
      try {
        const t0 = perfNow();
        msg = JSON.parse(ev.data) as ServerMsg;
        perfEnd('msg.parse', t0);
      } catch {
        console.warn('[net] bad json');
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof (msg as { t?: unknown }).t !== 'string') return;
      if (msg.t === 'welcome' || msg.t === 'watching') {
        if (!this.arrived(msg)) return;
      } else if (this.sending !== this.world && MAP_MSGS.has(msg.t)) return;
      if (msg.t === 'resumeCode' && msg.token) {
        this.identity.token = msg.token;
        switchIdentity(this.identity);
      }
      if (msg.t === 'signedOut') {
        this.close();
        setTimeout(() => this.startOver(), SIGNED_OUT_MS);
      }
      this.emit('msg', msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      const was = this.connected;
      this.connected = false;
      this.stopPing();
      if (was) this.emit('close', undefined);
      if (!this.closedByUser) this.scheduleReconnect();
    };
    ws.onerror = () => {
      /* onclose follows */
    };
  }

  close(): void {
    this.closedByUser = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopPing();
    this.ws?.close();
    this.ws = null;
  }

  /** This browser is `id`'s from now on: the page starts over as them. */
  becomes(id: { id: string; token: string; name: string }): void {
    this.close(); // (nothing more is kept of who we were)
    switchIdentity({ id: id.id, token: id.token, name: id.name });
    history.replaceState(null, '', location.pathname); // (at their city, not where we were looking)
    location.reload();
  }
  /** Again from the start, as whoever this browser's mayor is now. */
  private startOver(): void {
    this.close();
    location.reload();
  }

  private hello(world: WorldId): void {
    const { id, token, name } = this.identity;
    if (this.sendRaw({ t: 'hello', id, token, name, v: __BUILD_VERSION__, ...(world !== 'earth' ? { world } : {}) })) this.questions.push('hello');
  }

  /** Look at another world from now on: the map that comes is its, once the server says so ('watching', or the welcome
   *  for an onlooker who comes to the Earth). Without a connection, the next one starts there. */
  watch(world: WorldId): void {
    if (world === (this.asked ?? this.world)) return;
    this.asked = world;
    if (!this.connected) return;
    if (this.onlooker && world === 'earth') {
      this.onlooker = false; // (a mayor from here on: to the server a second hello would be one too many)
      this.hello(world);
    } else if (this.sendRaw({ t: 'watch', world })) this.questions.push('watch');
  }

  /** The server says which world it sends from here on. False: nothing to pass on (on the way to yet another one, or
   *  still where we were). */
  private arrived(msg: Extract<ServerMsg, { t: 'welcome' | 'watching' }>): boolean {
    const world = msg.world.id ?? 'earth';
    if (msg.t === 'welcome') {
      this.onlooker = !!msg.visitor && msg.player.id === 'visitor';
      // (its token comes with the Earth's only)
      if (msg.player.token) {
        this.identity = { id: msg.player.id, token: msg.player.token, name: msg.player.name };
        saveIdentity(this.identity);
      }
      // (it may also come unasked: the mayor starts over)
      if (this.questions[0] === 'hello') this.questions.shift();
    } else this.questions.shift();
    if (world !== this.sending || msg.t === 'welcome') this.strayed = true;
    this.sending = world;
    if (this.questions.length) {
      if (msg.t === 'watching') return false;
    } else this.asked = null;
    this.world = world;
    const afresh = this.strayed;
    this.strayed = false;
    if (!afresh) this.emit('stayed', undefined);
    return afresh;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.closedByUser) return;
    const base = Math.min(10_000, 500 * 2 ** Math.min(this.attempt, 5));
    const delay = base + Math.random() * base * 0.3;
    this.attempt++;
    this.emit('status', copy.app.bootNotice.disconnected(Math.round(delay / 1000)));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => this.send({ t: 'ping' }), PING_MS);
  }
  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  /** Send if connected; false when it can't go: offline, or about a place while we are on our way to another world. */
  send(msg: ClientMsg): boolean {
    if (this.asked && PLACE_MSGS.has(msg.t)) return false;
    return this.sendRaw(msg);
  }

  private sendRaw(msg: ClientMsg): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  setName(name: string): void {
    this.identity.name = name;
    saveIdentity(this.identity);
  }
}
