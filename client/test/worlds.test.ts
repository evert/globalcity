// One connection and one game, whichever world is on the screen: the connection's answers (net.ts), what stays and what
// goes as another world comes (state.ts, dispatch.ts), and its address (address.ts).
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CHUNK,
  WORLD_H,
  WORLD_W,
  chunkKey,
  configureWorld,
  type ClaimInfo,
  type FlightInfo,
  type PlayerStats,
  type ServerMsg,
  type WorldId,
} from '@globalcity/shared';

// (the bits of a browser these modules look at)
const store = new Map<string, string>();
class FakeSocket {
  static readonly OPEN = 1;
  static readonly CONNECTING = 0;
  static last: FakeSocket;
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (e: { data: unknown }) => void;
  constructor(readonly url: string) {
    FakeSocket.last = this;
  }
  send(s: string): void {
    this.sent.push(JSON.parse(s));
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  take(): Record<string, unknown>[] {
    return this.sent.splice(0);
  }
  say(m: ServerMsg): void {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}
Object.assign(globalThis, {
  location: { protocol: 'http:', host: 'test', pathname: '/', search: '', hash: '' },
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) },
  WebSocket: FakeSocket,
  __BUILD_VERSION__: 'dev',
});
const { Net } = await import('../src/net.ts');
const { AppState } = await import('../src/state.ts');
const { TileMap } = await import('../src/map.ts');
const { handleServerMsg } = await import('../src/dispatch.ts');
const { addressOf, hashFor, readHash } = await import('../src/address.ts');
const { WorldView } = await import('../src/worldview.ts');

const SIZE: Record<WorldId, { w: number; h: number }> = {
  earth: { w: 16384, h: 8192 },
  moon: { w: 4096, h: 2048 },
  mars: { w: 8192, h: 4096 },
  venus: { w: 1024, h: 512 },
};
const size = (id: WorldId) => ({ ...SIZE[id], chunk: CHUNK, ...(id === 'earth' ? {} : { id }) });
const claim = (cx: number, cy: number, ownerId = 'me', cityName = 'Homeport'): ClaimInfo => ({
  cx,
  cy,
  ownerId,
  ownerName: 'Ada',
  cityName,
  color: '#fff',
  pop: 10,
  idleDays: 0,
});
const watching = (id: WorldId, claims: ClaimInfo[] = []): ServerMsg => ({ t: 'watching', world: size(id), claims });
const welcome = (id: WorldId, over: object = {}): ServerMsg =>
  ({
    t: 'welcome',
    player: { id: 'me', token: id === 'earth' ? 'secret' : '', name: 'Ada', color: '#fff', cityName: 'Homeport' },
    world: size(id),
    claims: [],
    stats: { funds: 5, chunks: 1 } as PlayerStats,
    time: { year: 1900, month: 0 },
    online: 1,
    worlds: ['earth', 'moon', 'mars'],
    ...(id === 'earth' ? {} : { visitor: true }),
    ...over,
  }) as unknown as ServerMsg;

describe('the connection', () => {
  let net: InstanceType<typeof Net>, ws: FakeSocket, heard: string[], stayed: number;
  const start = (world: WorldId = 'earth', msg = welcome(world)): void => {
    net = new Net('ws://test', world);
    heard = [];
    stayed = 0;
    net.on('msg', (m) => heard.push(m.t === 'watching' || m.t === 'welcome' ? `${m.t} ${m.world.id ?? 'earth'}` : m.t));
    net.on('stayed', () => stayed++);
    net.connect();
    ws = FakeSocket.last;
    ws.open();
    ws.say(msg);
  };
  beforeEach(() => store.clear());

  it('goes to another world without a new one, and keeps the mayor', () => {
    start();
    expect(ws.take()).toMatchObject([{ t: 'hello' }]);
    net.watch('moon');
    expect(ws.take()).toEqual([{ t: 'watch', world: 'moon' }]);
    expect([net.world, net.asked]).toEqual(['earth', 'moon']);
    ws.say(watching('moon'));
    expect([net.world, net.asked]).toEqual(['moon', null]);
    expect(heard).toEqual(['welcome earth', 'watching moon']);
    expect(JSON.parse(store.get('globalcity.identity')!)).toMatchObject({ id: 'me', token: 'secret' });
    expect(FakeSocket.last).toBe(ws);
  });

  it('says nothing about a place on the way', () => {
    start();
    ws.take();
    net.watch('moon');
    expect(net.send({ t: 'build', tool: 'road', x: 1, y: 1 })).toBe(false);
    expect(net.send({ t: 'sub', chunks: [[0, 0]] })).toBe(false);
    expect(net.send({ t: 'ping' })).toBe(true);
    ws.say(watching('moon'));
    expect(net.send({ t: 'sub', chunks: [[0, 0]] })).toBe(true);
    expect(ws.take().map((m) => m.t)).toEqual(['watch', 'ping', 'sub']);
  });

  it('asked for yet another one on the way: only the last map is heard', () => {
    start();
    net.watch('moon');
    net.watch('mars');
    ws.say(watching('moon'));
    ws.say({ t: 'buildings', list: [] } as unknown as ServerMsg);
    ws.say({ t: 'time', time: { year: 1900, month: 1 }, online: 2 });
    expect(net.asked).toBe('mars');
    ws.say(watching('mars'));
    ws.say({ t: 'buildings', list: [] } as unknown as ServerMsg);
    expect(heard).toEqual(['welcome earth', 'time', 'watching mars', 'buildings']);
  });

  it('there and back before the answer: the map starts afresh', () => {
    start();
    net.watch('moon');
    net.watch('earth');
    ws.say(watching('moon'));
    ws.say(watching('earth'));
    expect(heard).toEqual(['welcome earth', 'watching earth']);
    expect([net.world, net.asked, stayed]).toEqual(['earth', null, 0]);
  });

  it('a world that can’t be watched: we stay', () => {
    start();
    net.watch('mars');
    ws.say(watching('earth'));
    expect(heard).toEqual(['welcome earth']);
    expect([net.world, net.asked, stayed]).toEqual(['earth', null, 1]);
  });

  it('comes back to the world it watched, or was going to', () => {
    start('moon');
    expect(ws.take()).toMatchObject([{ t: 'hello', world: 'moon' }]);
    net.connected = true;
    ws.close();
    net.connect();
    ws = FakeSocket.last;
    ws.open();
    expect(ws.take()).toMatchObject([{ t: 'hello', world: 'moon' }]);
    ws.say(welcome('moon'));
    net.watch('mars');
    ws.close();
    net.connect();
    ws = FakeSocket.last;
    ws.open();
    expect(ws.take()).toMatchObject([{ t: 'hello', world: 'mars' }]);
    ws.say(welcome('mars'));
    expect([net.world, net.asked]).toEqual(['mars', null]);
    net.close();
  });

  it('a welcome off the Earth brings no token: the one we have stays', () => {
    store.set('globalcity.identity', JSON.stringify({ id: 'me', token: 'secret' }));
    start('moon');
    expect(net.identity.token).toBe('secret');
    expect(JSON.parse(store.get('globalcity.identity')!).token).toBe('secret');
  });

  it('an onlooker says hello on the Earth, once', () => {
    start('moon', welcome('moon', { player: { id: 'visitor', token: '', name: '', color: '#fff', cityName: '' } }));
    ws.take();
    net.watch('mars');
    ws.say(watching('mars'));
    net.watch('earth');
    expect(ws.take()).toMatchObject([{ t: 'watch', world: 'mars' }, { t: 'hello' }]);
    ws.say(welcome('earth'));
    net.watch('moon');
    ws.say(watching('moon'));
    net.watch('earth');
    expect(ws.take()).toEqual([
      { t: 'watch', world: 'moon' },
      { t: 'watch', world: 'earth' },
    ]);
  });
});

describe('the world on the screen', () => {
  const earth = { w: WORLD_W, h: WORLD_H };
  afterAll(() => configureWorld(earth.w, earth.h));
  const setup = () => {
    const state = new AppState(),
      map = new TileMap();
    const calls: string[] = [];
    const any = (name: string): never => new Proxy({}, { get: (_t, k) => () => void calls.push(`${name}.${String(k)}`) }) as never;
    const t = { state, map, renderer: any('renderer'), ui: any('ui') };
    return { state, map, calls, say: (m: ServerMsg) => handleServerMsg(m, t) };
  };

  it('replaces the map and keeps the game', () => {
    const { state, map, say } = setup();
    say(welcome('earth', { claims: [claim(58, 36), claim(59, 36, 'bob', 'Elsewhere')] }));
    map.setChunk(58, 36, new Uint32Array(CHUNK * CHUNK));
    say({ t: 'presence', players: [{ id: 'bob' }] } as unknown as ServerMsg);
    const seen: string[] = [];
    state.on('world', (v) => seen.push(`${v.world} ${WORLD_W} ${v.claims.size} ${map.chunks.size}`));
    say(watching('moon', [claim(60, 30, 'me', 'Homeport Moon Base')]));
    expect(seen, 'all of it is there when the others hear').toEqual(['moon 4096 1 0']);
    expect([...state.here.claims.keys()]).toEqual([chunkKey(60, 30)]);
    expect(state.here.presence).toEqual([]);
    expect([state.me?.name, state.cityName, state.stats?.funds, state.cityPlots]).toEqual(['Ada', 'Homeport', 5, 1]);
    expect(state.here.myCentroid()).toEqual({ cx: 60.5, cy: 30.5 });
  });

  it('my Mars base’s plot is mine to build on there, though it is no claim', () => {
    const game = { me: { id: 'me' } as never, myBase: { cx: 20, cy: 31 } };
    const mars = new WorldView('mars', game);
    expect([mars.canBuildOn(20, 31), mars.canBuildOn(21, 31), new WorldView('moon', game).canBuildOn(20, 31)]).toEqual([true, false, false]);
    expect(mars.myChunks()).toEqual([]);
  });

  it('the same world again (a connection back) keeps its map up', () => {
    const { state, map, say } = setup();
    say(welcome('moon', { claims: [claim(60, 30)] }));
    map.setChunk(60, 30, new Uint32Array(CHUNK * CHUNK));
    let moved = 0;
    state.on('world', () => moved++);
    say(welcome('moon', { claims: [] }));
    expect([moved, map.chunks.size, state.here.claims.size]).toEqual([0, 1, 0]);
  });

  it('a toast says which world its place is on', () => {
    const { calls, say } = setup();
    say({ t: 'toast', msg: 'Fire!', kind: 'error', place: { world: 'earth', x: 1, y: 2 } });
    expect(calls).toEqual(['ui.toast']);
  });
});

describe('what the world on the screen has', () => {
  const at = (id: WorldId) => {
    const s = new AppState(id);
    s.setMe({ id: 'me', name: 'Ada', color: '#fff', cityName: 'Homeport' });
    return s;
  };
  const base = (cx: number | null) => ({ cx, cy: cx, inFlight: [] }) as never;

  it('my base, once it is known, and its map once my lander is there', () => {
    const s = at('moon');
    expect([s.homeUnheard, s.canLookAt(), s.baseHere]).toEqual([true, false, null]);
    s.setMyMoonBase(base(null), null, null, null, Date.now());
    expect([s.homeUnheard, s.canLookAt()]).toEqual([false, false]);
    s.setMyMoonBase(base(3), null, null, null, Date.now());
    expect([s.canLookAt(), s.baseHere?.cx]).toEqual([true, 3]);
    s.lookAt('earth', []);
    expect([s.canLookAt(), s.canLookAt('moon'), s.baseHere]).toEqual([true, true, null]);
  });

  it('its population, mine and everyone’s: the cities’ on the Earth, the bases’ crews on the Moon and Mars', () => {
    const now = Date.now();
    const s = at('earth');
    const crew = (ownerId: string | null, n: number, cx: number | null = 1) => ({ ownerId, crew: n, cx, cy: cx }) as never;
    s.setStats({ population: 5000 } as PlayerStats);
    s.here.claims.set(chunkKey(1, 1), { cx: 1, cy: 1, ownerId: 'me', pop: 5000 } as ClaimInfo);
    s.here.claims.set(chunkKey(2, 1), { cx: 2, cy: 1, ownerId: 'bo', pop: 300 } as ClaimInfo);
    s.setMoonBases([crew('me', 4), crew('bo', 2), crew(null, 1), crew('cy', 0), crew('di', 4, null)], [], now);
    s.setMarsBases([crew('bo', 8)], now);
    expect(s.populationHere()).toEqual({ mine: 5000, total: 5300, places: 2 });
    s.lookAt('moon', []);
    expect(s.populationHere(), 'one still on its way there isn’t living there').toEqual({ mine: 4, total: 7, places: 3 });
    s.lookAt('mars', []);
    expect(s.populationHere()).toEqual({ mine: 0, total: 8, places: 1 });
    s.lookAt('venus', []);
    expect(s.populationHere()).toEqual({ mine: 0, total: 0, places: 0 });
  });

  it('Venus’ map, once my city’s first ship is in orbit of it; a probe doesn’t open one', () => {
    const now = Date.now();
    const probes = ['mars', 'venusprobe'].map(
      (kind) => ({ id: kind, kind, ownerId: 'me', launchAt: now - 1e9, arriveAt: now - 1e6, leaveAt: null, endAt: null }) as unknown as FlightInfo,
    );
    const s = at('venus');
    s.setMoonBases([], probes, now);
    expect([s.homeUnheard, s.canLookAt(), s.canLookAt('mars')], 'before my work there is heard').toEqual([true, false, false]);
    s.setMyVenus(null);
    expect([s.homeUnheard, s.canLookAt()]).toEqual([false, false]);
    const mine = { asks: [], past: 0, ship: null, records: [], working: false, open: false };
    s.setMyVenus(mine);
    expect(s.canLookAt()).toBe(false);
    s.setMyVenus({ ...mine, open: true });
    expect([s.canLookAt(), s.canLookAt('mars')]).toEqual([true, false]);
  });

  it('the worlds open to my city: the Earth, the Moon once my base stands, any other once its map is', () => {
    const now = Date.now();
    const s = at('earth');
    s.setWorlds(['earth', 'moon', 'mars', 'venus']);
    expect(s.openWorlds()).toEqual(['earth']);
    s.setMyMoonBase(base(null), null, null, null, now);
    expect(s.openWorlds(), 'a lander waiting in orbit is no base yet').toEqual(['earth']);
    s.setMyMoonBase(base(3), null, null, null, now);
    expect(s.openWorlds()).toEqual(['earth', 'moon']);
    s.setMyVenus({ asks: [], past: 0, ship: null, records: [], working: false, open: true });
    expect(s.openWorlds()).toEqual(['earth', 'moon', 'venus']);
    const probe = { id: 'p', kind: 'mars', ownerId: 'me', launchAt: now - 1e9, arriveAt: now - 1e6, leaveAt: null, endAt: null } as unknown as FlightInfo;
    s.setMoonBases([], [probe], now);
    expect(s.openWorlds(), 'a probe in orbit of Mars opens no map').toEqual(['earth', 'moon', 'venus']);
    s.setWorlds(['earth', 'moon']);
    expect(s.openWorlds(), 'only the worlds the server has').toEqual(['earth', 'moon']);
  });

  it('space beyond it: from the Earth, with an observatory', () => {
    const s = at('earth');
    expect(s.spaceOpen).toBe(false);
    s.setStats({ chunks: 1, built: { observatory: 1 } } as unknown as PlayerStats);
    expect(s.spaceOpen).toBe(true);
    expect(at('mars').spaceOpen).toBe(true);
  });

  it('its land, in its own words', () => {
    const { def } = at('earth').here;
    expect([def.owned('Homeport — Ada'), def.elevation(-12), def.elevation(1234)]).toEqual([
      'Owner: Homeport — Ada',
      '🌊 12 m below sea level',
      '⛰ Elevation: 1,234 m',
    ]);
    expect(at('moon').here.def.elevation(-12)).toBe("⛰ 12 m below the Moon's mean radius");
    expect(at('mars').here.def.surface(10, 10)[0].text).toMatch(/^.+ Martian (day|night), -?\d+ °C$/);
  });
});

describe('the address', () => {
  it('names the world, and keeps the rest of the query', () => {
    expect(addressOf('moon', '', { pathname: '/', search: '' })).toBe('/?world=moon');
    expect(addressOf('mars', '#x=1', { pathname: '/', search: '?world=moon&perf' })).toBe('/?world=mars&perf#x=1');
    expect(addressOf('earth', '', { pathname: '/', search: '?world=moon' })).toBe('/');
  });

  it('reads back the views it writes', () => {
    const cam = { x: 4207.4, y: 855, zoom: 1 };
    expect(readHash(hashFor('earth', cam, null)!)).toEqual({ kind: 'flat', x: 4207, y: 855, z: 1 });
    expect(hashFor('earth', { ...cam, zoom: 0.01 }, null)).toBe('');
    const globe = (id: 'moon' | 'jupiter' | null) => ({ focusBody: () => id, viewReport: () => ({ x: 10, y: 20, zoom: 0.02 }) });
    expect(readHash(hashFor('moon', cam, globe('moon'))!)).toEqual({ kind: 'globe', x: 10, y: 20, z: 0.02 });
    expect(readHash(hashFor('moon', cam, globe('jupiter'))!)).toEqual({ kind: 'body', id: 'jupiter' });
    expect(hashFor('earth', cam, globe('moon')), 'on the way to another world').toBeNull();
    expect(hashFor('earth', cam, globe(null)), 'following a flight').toBeNull();
    expect(readHash('#mayor=a.b')).toBeNull();
  });
});
