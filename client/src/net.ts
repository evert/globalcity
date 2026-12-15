// WebSocket client: identity, hello/welcome, auto-reconnect, typed send, ping, binary chunks.
import type { ClientMsg, ServerMsg } from '@globalcity/shared';
import { PAGE_WORLD } from './pageworld.ts';
import type { WorldId } from '@globalcity/shared';
import { decodeChunk, type ChunkFrame } from '@globalcity/shared';
import { Emitter } from './emitter.ts';
import { perfEnd, perfNow } from './perf.ts';

export interface Identity {
  id?: string;
  token?: string;
  name?: string;
}

// one mayor per world (worlds.ts): the Earth's under the old key, another world's under its own
const idKey = (w: WorldId): string => (w === 'earth' ? 'globalcity.identity' : `globalcity.identity.${w}`);
const PING_MS = 20_000;

/** The Earth mayor of this browser, as the server knows them (id and key), from any world's page: `net` is the page's. */
export const earthIdentity = (net: Net): Identity => (net.world === 'earth' ? net.identity : (earthMayor().earth ?? {}));

/** The Earth mayor of this browser (their identity under the Earth's key), for another world's hello. */
function earthMayor(): { earth?: { id: string; token: string } } {
  try {
    const e = JSON.parse(localStorage.getItem('globalcity.identity') ?? 'null') as Partial<Identity> | null;
    return e && typeof e.id === 'string' && typeof e.token === 'string' ? { earth: { id: e.id, token: e.token } } : {};
  } catch {
    return {};
  }
}

export type NetEvents = {
  open: void;
  close: void;
  msg: ServerMsg;
  chunk: ChunkFrame;
  status: string;
};

export function loadIdentity(world: WorldId = PAGE_WORLD): Identity {
  // a link that opens the game as a given mayor (#mayor=<id>.<token>): kept like any other identity, and the token
  // taken out of the address bar at once
  const m = location.hash.match(/^#mayor=([\w-]+)\.([\w-]+)$/);
  if (m) {
    const id: Identity = { id: m[1], token: m[2] };
    saveIdentity(id, world);
    history.replaceState(null, '', location.pathname + location.search);
    return id;
  }
  try {
    const raw = localStorage.getItem(idKey(world));
    if (raw) {
      const v = JSON.parse(raw);
      if (v && typeof v === 'object') return v as Identity;
    }
  } catch {
    /* ignore */
  }
  return {};
}

export function saveIdentity(id: Identity, world: WorldId = PAGE_WORLD): void {
  try {
    localStorage.setItem(idKey(world), JSON.stringify(id));
  } catch {
    /* ignore */
  }
}

export class Net extends Emitter<NetEvents> {
  identity: Identity;
  subscription: [number, number][] = [];
  connected = false;
  private ws: WebSocket | null = null;
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private closedByUser = false;
  readonly url: string;

  /** `world`: the world this connection plays or looks at (the page's) */
  constructor(
    url?: string,
    readonly world: WorldId = PAGE_WORLD,
  ) {
    super();
    this.identity = loadIdentity(world);
    this.url = url ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  }

  connect(): void {
    this.closedByUser = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.emit('status', this.attempt ? `Reconnecting… (attempt ${this.attempt + 1})` : 'Connecting…');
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
      this.sendRaw({
        t: 'hello',
        id: this.identity.id,
        token: this.identity.token,
        name: this.identity.name,
        v: __BUILD_VERSION__,
        // another world: looked at as a visitor, by the Earth mayor who went there (a discovery: discover.ts)
        ...(this.world !== 'earth' ? { world: this.world, ...earthMayor() } : {}),
      });
      if (this.subscription.length) this.sendRaw({ t: 'sub', chunks: this.subscription });
      this.startPing();
      this.emit('status', 'Connected');
      this.emit('open', undefined);
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      if (ev.data instanceof ArrayBuffer) {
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
      if (msg.t === 'welcome') {
        this.identity = { id: msg.player.id, token: msg.player.token, name: msg.player.name };
        saveIdentity(this.identity, this.world);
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

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.closedByUser) return;
    const base = Math.min(10_000, 500 * 2 ** Math.min(this.attempt, 5));
    const delay = base + Math.random() * base * 0.3;
    this.attempt++;
    this.emit('status', `Disconnected — retrying in ${Math.round(delay / 1000)}s`);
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

  /** Send if connected; returns false when offline (message is dropped, except subscriptions which are remembered). */
  send(msg: ClientMsg): boolean {
    if (msg.t === 'sub') this.subscription = msg.chunks;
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

  /** Replace the subscription set (sent immediately when connected, otherwise on reconnect). */
  setSubscription(chunks: [number, number][]): void {
    this.send({ t: 'sub', chunks });
  }

  setName(name: string): void {
    this.identity.name = name;
    saveIdentity(this.identity, this.world);
  }
}
