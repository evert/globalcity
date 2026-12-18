// Push notifications of a mayor's own missions (notify.ts sendMission, the 🔔 in Missions' Active tab): which steps
// send one and what it says, each once even across a restart; who gets it; signing up for and off from the missions and
// the news apart; a sign-up database from before it taken over; and the whole way through the server to a (fake) push
// service.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { FAIL_AFTER_MS, SPACEPORT_COOLDOWN_MS, FLIGHT_H, MISSIONS, MOON_TECH, PWRBIT, TECHS, copy, missionTimeAt, type LaunchKind } from '@globalcity/shared';
import { Notify, TOPIC_RESEARCH, TOPIC_WORLD_RESET, TOPIC_MISSIONS, missionNotice, type PushNotice } from '../src/notify.ts';
import { Launches } from '../src/launches.ts';
import { MoonBases, type MoonBaseHooks } from '../src/moonbases.ts';
import { SpaceFlights, type FlightRec } from '../src/spaceflights.ts';
import { World } from '../src/world.ts';
import { config } from '../src/config.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { TestClient, resetServer, httpUrl, waitFor, settle } from './support/client.ts';
import { at } from './support/fixture.ts';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 15);
const tmp = (): string => fs.mkdtempSync(path.join(os.tmpdir(), 'missionpush-'));

/** A device: its keys, and what it reads in a push sent to it (RFC 8291, the other way round from encryptPush). */
function device(endpoint: string) {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16),
    pub = ecdh.getPublicKey();
  const read = (b: Buffer): PushNotice => {
    const salt = b.subarray(0, 16),
      as = b.subarray(21, 21 + b[20]),
      sealed = b.subarray(21 + b[20]);
    const ikm = crypto.hkdfSync('sha256', ecdh.computeSecret(as), auth, Buffer.concat([Buffer.from('WebPush: info\0'), pub, as]), 32);
    const key = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(ikm), salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
    const nonce = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(ikm), salt, Buffer.from('Content-Encoding: nonce\0'), 12));
    const d = crypto.createDecipheriv('aes-128-gcm', key, nonce);
    d.setAuthTag(sealed.subarray(-16));
    const text = Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]);
    return JSON.parse(text.subarray(0, text.lastIndexOf(2)).toString()) as PushNotice;
  };
  return { endpoint, read, sub: { endpoint, keys: { p256dh: pub.toString('base64url'), auth: auth.toString('base64url') }, app: 'desktop' } };
}

/** A push service of our own, keeping what it gets; /gone/... says the subscription is dead. */
async function pushService() {
  const got: { url: string; topic: string; body: Buffer }[] = [];
  const srv = http.createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (c: Buffer) => parts.push(c));
    req.on('end', () => {
      got.push({ url: req.url ?? '', topic: String(req.headers.topic), body: Buffer.concat(parts) });
      res.writeHead(req.url?.startsWith('/gone') ? 410 : 201).end();
    });
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  return { got, origin, close: () => srv.close() };
}

/** The flights, the landers' bases and the other missions, as index.ts makes them, with the pushes they ask for. */
function boot(dir: string, dice: { v: number } = { v: 0.999 }) {
  const player = (id: string, cityName: string): PlayerRecord =>
    ({
      id,
      name: 'Mayor',
      cityName,
      color: '#f00',
      funds: 90_000_000,
      stats: { funds: 90_000_000 },
      chunks: ['0,0'],
      discovered: ['discover_mars'],
    }) as unknown as PlayerRecord;
  const p1 = player('p1', 'Testville');
  const players = { players: new Map([['p1', p1]]), science: TECHS.at(-1)!.cost, dirty: false } as unknown as Players;
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT, W: 1024 } as unknown as World;
  const flights = new SpaceFlights(path.join(dir, 'flights.json'));
  const moon = { world: new World(512, 256), players: { ownerOf: () => null } as unknown as Players };
  const mb = new MoonBases(path.join(dir, 'moonbases.json'), { world, players }, moon, Math.random, flights);
  const l = new Launches(path.join(dir, 'launches.json'), players, () => dice.v, flights);
  const sent: ({ to: string } & PushNotice)[] = [];
  const toast: MoonBaseHooks['toast'] = (t) => void (t.push && sent.push({ to: t.playerId, ...missionNotice(t.msg, t.push) }));
  mb.hooks = l.hooks = { changed: () => {}, changedFor: () => {}, toast, science: () => {} };
  mb.launches = l;
  l.site = mb;
  const tick = (now: number): void => {
    flights.tick(now);
    mb.tick(now);
    l.tick(now);
  };
  return { flights, mb, l, sent, tick, p1 };
}
const said = (s: PushNotice[]): string[] => s.map((n) => `${n.title} | ${n.body}`);
/** How a mission's news (with no science) reads as a push. */
const asPush = (title: string, msg: string): string => said([missionNotice(msg, { title, flight: '' })])[0];

describe('the missions’ pushes', () => {
  it('say when a mission gets there, comes home or fails, each once, restarts and all', () => {
    const dir = tmp();
    let g = boot(dir);
    const all: string[] = [];
    /** fly `kind` to its end, the server restarting after each step */
    const fly = (kind: LaunchKind, t: number): FlightRec => {
      expect(g.l.launch(g.p1, kind, t)).toBeNull();
      const f = { ...g.flights.all().at(-1)! };
      for (const when of [f.arriveAt, f.leaveAt, f.endAt])
        if (when !== null) {
          g.tick(when);
          g.tick(when + 1);
          all.push(...said(g.sent));
          g = boot(dir);
          g.tick(when + 2);
          expect(g.sent, 'nothing again after a restart').toEqual([]);
        }
      return f;
    };
    fly('probe', T0);
    fly('weather', T0 + DAY);
    fly('comms', T0 + DAY + SPACEPORT_COOLDOWN_MS); // (each as soon as its rocket is there)
    fly('crewed', T0 + 2 * DAY);
    fly('mars', T0 + 2 * DAY + SPACEPORT_COOLDOWN_MS);
    expect(all.map((s) => s.replace(/ \+[\d,]+ science.*$/, ''))).toEqual([
      asPush(
        copy.launchEvents.arrived.probeInOrbit,
        copy.launchEvents.arrived.yourProbeInOrbitAnd(copy.launchEvents.afterProbe.crewedFlightAndSatellitesUnlocked, ''),
      ),
      expect.stringMatching(/^Weather satellite in orbit \| Your weather satellite is in orbit\. Clouds on your globe/),
      expect.stringMatching(/^Communications satellite in orbit \| Your communications satellite is in orbit\. /),
      asPush(copy.launchEvents.arrived.crewInOrbit, copy.launchEvents.arrived.yourAstronautsInOrbit),
      asPush(
        copy.launchEvents.ended.splashdown,
        copy.launchEvents.ended.splashdownYourAstronautsHome(` ${copy.launchEvents.afterCrewed.youCanNowLaunchLanders}`, ''),
      ),
      asPush(copy.launchEvents.arrived.yourProbeAtMars, copy.launchEvents.arrived.yourProbeReachedMarsAnd(MISSIONS.mars.emoji, '')),
    ]);
  });

  it('say when a launch fails, and when a hazard takes a satellite', () => {
    const dice = { v: 0.999 };
    const g = boot(tmp(), dice);
    g.l.devDone(g.p1, ['probe']);
    dice.v = 0;
    const was = config.launchFails;
    config.launchFails = true;
    try {
      expect(g.l.launch(g.p1, 'crewed', T0)).toBeNull();
    } finally {
      config.launchFails = was;
    }
    g.tick(T0 + FAIL_AFTER_MS);
    expect(said(g.sent.splice(0))).toEqual(["Launch failed | Your crewed orbit's rocket failed on the way up. Try again when you're ready."]);
    dice.v = 0.999;
    expect(g.l.launch(g.p1, 'weather', T0 + SPACEPORT_COOLDOWN_MS)).toBeNull();
    g.tick(g.flights.all()[0].arriveAt);
    g.sent.length = 0;
    dice.v = 0;
    g.tick(T0 + 3 * DAY);
    g.tick(T0 + 4 * DAY);
    expect(said(g.sent)).toEqual([
      expect.stringMatching(/^Weather satellite lost \| (Debris|The solar storm) destroyed your weather satellite\. Launch a new one from your spaceport\.$/),
    ]);
  });

  it('ask for a plot once the first lander waits in lunar orbit, once, whatever restarts come', () => {
    const dir = tmp();
    const g = boot(dir);
    g.l.devDone(g.p1, ['probe', 'crewed']);
    expect(g.mb.launch(g.p1, { habitat: 1, solar: 3 }, 2, T0)).toBeNull();
    const f = g.flights.all()[0];
    g.tick(missionTimeAt(f, FLIGHT_H.loi) - 1000);
    expect(g.sent).toEqual([]);
    g.tick(missionTimeAt(f, FLIGHT_H.loi) + 1000);
    expect(g.sent).toEqual([
      {
        to: 'p1',
        ...missionNotice(copy.moonEvents.nearMoon.yourLanderOrbitingMoon, {
          title: copy.moonEvents.nearMoon.pickLandingPlot,
          flight: f.id,
          url: '/?world=moon',
        }),
        url: '/?world=moon',
        tag: `mission-${f.id}`,
      },
    ]);
    const again = boot(dir);
    again.tick(f.arriveAt + DAY);
    expect(again.flights.all(), 'still waiting').toHaveLength(1);
    expect(again.sent).toEqual([]);
  });
});

describe('who is told', () => {
  let svc: Awaited<ReturnType<typeof pushService>>;
  beforeAll(async () => {
    svc = await pushService();
  });
  afterAll(() => svc.close());
  const notice = missionNotice('🌊 Splashdown! Home.', { title: 'Splashdown!', flight: 'f1' });
  const urls = (): string[] =>
    svc.got
      .splice(0)
      .map((g) => g.url)
      .sort();

  it('only the mission’s mayor’s devices signed up for it; the news for everyone never reaches those', async () => {
    const n = new Notify(path.join(tmp(), 'notify.db'), true);
    const d = (p: string) => device(svc.origin + p);
    const ada = d('/ada'),
      ada2 = d('/ada2');
    expect(n.subscribe(ada.sub, TOPIC_MISSIONS, 'ada')).toBeNull();
    expect(n.subscribe(ada2.sub, TOPIC_RESEARCH, 'ada')).toBeNull();
    expect(n.subscribe(d('/bo').sub, TOPIC_MISSIONS, 'bo')).toBeNull();
    expect(n.subscribe(d('/reset').sub, TOPIC_WORLD_RESET, 'ada')).toBeNull();
    expect(n.subscribe(d('/nobody').sub, TOPIC_MISSIONS, null), 'whose missions?').toBe('unknown mayor');

    expect(await n.sendMission('ada', notice)).toMatchObject({ sent: 1, failed: 0 });
    expect(svc.got[0].topic).toMatch(/^[\w-]{1,32}$/);
    expect(ada.read(svc.got[0].body)).toEqual({ title: 'Splashdown!', body: 'Home.', url: '/', tag: 'mission-f1' });
    expect(urls()).toEqual(['/ada']);
    await n.sendNotice({ title: 'News', body: '...' }, 'research');
    expect(urls()).toEqual(['/ada2', '/reset']);
    await n.sendAll();
    expect(urls()).toEqual(['/reset']);

    // both at once on one device, and off from one leaves the other
    expect(n.subscribe(ada2.sub, TOPIC_MISSIONS, 'ada')).toBeNull();
    expect(n.signedUp(ada2.endpoint, 'ada')).toEqual({ research: true, missions: true });
    expect(n.signedUp(ada2.endpoint, 'bo'), 'another mayor on the same browser').toEqual({ research: true, missions: false });
    expect(n.unsubscribeFrom(ada2.endpoint, TOPIC_RESEARCH)).toBe(true);
    expect(n.signedUp(ada2.endpoint, 'ada')).toEqual({ research: false, missions: true });
    expect(n.subscribe(ada2.sub, TOPIC_RESEARCH, 'ada')).toBeNull();
    expect(n.unsubscribeFrom(ada2.endpoint, TOPIC_MISSIONS)).toBe(true);
    expect(n.signedUp(ada2.endpoint, 'ada')).toEqual({ research: true, missions: false });
    expect(n.unsubscribeFrom(ada2.endpoint, TOPIC_RESEARCH), 'off from the last: gone').toBe(false);
    expect(n.list()).toHaveLength(3);

    // a dead device goes
    expect(n.subscribe(d('/gone/ada').sub, TOPIC_MISSIONS, 'ada')).toBeNull();
    expect(await n.sendMission('ada', notice)).toMatchObject({ sent: 1, removed: 1 });
    expect(n.list()).toHaveLength(3);
    svc.got.length = 0;
  });

  it('takes over a database from before, its sign-ups and keys as they were', async () => {
    for (const withPlayer of [false, true]) {
      const file = path.join(tmp(), 'notify.db');
      const keys = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const jwk = keys.publicKey.export({ format: 'jwk' });
      const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]).toString('base64url');
      const old = new DatabaseSync(file);
      old.exec(`
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE push_subscriptions (endpoint TEXT PRIMARY KEY, topic TEXT NOT NULL, p256dh TEXT, auth TEXT, app TEXT NOT NULL,
          created_at INTEGER NOT NULL, sent_at INTEGER, last_error TEXT);
        CREATE INDEX push_subscriptions_topic ON push_subscriptions (topic);
      `);
      if (withPlayer) old.exec('ALTER TABLE push_subscriptions ADD COLUMN player_id TEXT');
      const set = old.prepare('INSERT INTO settings VALUES (?, ?)');
      set.run('vapid_public', pub);
      set.run('vapid_private', keys.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString());
      const a = device(`${svc.origin}/old/reset`),
        b = device(`${svc.origin}/old/research`);
      const add = old.prepare('INSERT INTO push_subscriptions (endpoint, topic, p256dh, auth, app, created_at, sent_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
      add.run(a.endpoint, 'world-reset', a.sub.keys.p256dh, a.sub.keys.auth, 'android-app', 1000, 2000);
      add.run(b.endpoint, 'research', b.sub.keys.p256dh, b.sub.keys.auth, 'desktop', 3000, null);
      if (withPlayer) old.exec(`UPDATE push_subscriptions SET player_id = 'ada'`);
      const before = old.prepare('SELECT * FROM push_subscriptions ORDER BY created_at').all();
      old.close();

      for (let i = 0; i < 2; i++) {
        // (opened twice: the second finds it done)
        const n = new Notify(file, true);
        expect(n.vapidPublic, 'the key they signed up with').toBe(pub);
        const look = new DatabaseSync(file);
        const rows = look.prepare('SELECT * FROM push_subscriptions ORDER BY created_at').all();
        look.close();
        expect(rows).toEqual(before.map((r) => Object.assign({ player_id: null }, r, { missions_for: null })));
        expect(n.signedUp(b.endpoint, 'ada')).toEqual({ research: true, missions: false });
        expect(await n.sendMission('ada', notice), 'none asked for missions').toMatchObject({ sent: 0 });
        expect(await n.sendNotice({ title: 'News', body: '...' })).toMatchObject({ sent: 2 });
        expect(urls()).toEqual(['/old/research', '/old/reset']);
      }
      const n = new Notify(file, true);
      expect(n.subscribe(a.sub, TOPIC_MISSIONS, 'ada')).toBeNull();
      expect(n.list()[0], 'its reset sign-up stays, still marked sent').toMatchObject({ topic: 'world-reset', sent: 1, missions: 1, createdAt: 1000 });
    }
  });
});

describe('through the server', () => {
  let svc: Awaited<ReturnType<typeof pushService>>, a: TestClient, b: TestClient;
  let mine: ReturnType<typeof device>, other: ReturnType<typeof device>;
  const post = (p: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> =>
    fetch(httpUrl() + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({
      status: r.status,
      body: (await r.json()) as Record<string, unknown>,
    }));
  const who = (c: TestClient) => ({ id: c.welcome!.player.id, token: c.welcome!.player.token });
  const pushes = (): PushNotice[] => svc.got.filter((g) => g.url === '/mine').map((g) => mine.read(g.body));
  const pushed = (title: string): Promise<PushNotice> => waitFor(() => pushes().find((n) => n.title === title), `the push "${title}"`, 20_000);

  beforeAll(async () => {
    svc = await pushService();
    await resetServer({ missionSpeed: 100_000, launchFails: false });
    a = await TestClient.connect('Rocketeer');
    b = await TestClient.connect('Groundling');
    const site = await settle(a, [at('inland')], 13, 9);
    a.sendRaw({ t: 'devFunds', amount: 30_000_000 });
    a.sendRaw({ t: 'devPlace', tool: 'spaceport', x: site.x + 1, y: site.y + 1 });
    await a.sync();
    expect((await a.build('coal', site.x + 10, site.y + 1)).ok).toBe(true);
    const t0 = Date.now();
    while (!(await a.query(site.x + 1, site.y + 1)).powered) {
      if (Date.now() - t0 > 15_000) throw new Error('no power at the spaceport');
      await new Promise((r) => setTimeout(r, 100));
    }
    a.sendRaw({ t: 'devScience', amount: TECHS.find((t) => t.id === MOON_TECH)!.cost });
    await a.sync();
  });
  afterAll(() => svc.close());

  it('signs a device up for its mayor’s missions, the key needed', async () => {
    mine = device(`${svc.origin}/mine`);
    other = device(`${svc.origin}/other`);
    const ask = { ...mine.sub, topic: 'missions' };
    expect((await post('/api/notify', ask)).status, 'whose?').toBe(400);
    expect((await post('/api/notify', { ...ask, player: { ...who(a), token: 'wrong' } })).status).toBe(400);
    const state = (c: TestClient) => post('/api/notify/state', { endpoint: mine.endpoint, player: who(c) }).then((r) => r.body);
    expect(await state(a)).toEqual({ research: false, missions: false });
    expect((await post('/api/notify', { ...ask, player: who(a) })).status).toBe(200);
    expect((await post('/api/notify', { ...other.sub, topic: 'missions', player: who(b) })).status).toBe(200);
    expect(await state(a)).toEqual({ research: false, missions: true });
    expect(await state(b), 'not another mayor’s').toEqual({ research: false, missions: false });
  });

  it('pushes each step of the missions to it, playing or not, and to no one else', async () => {
    a.sendRaw({ t: 'launch', kind: 'probe' });
    expect((await pushed('Probe in orbit')).body).toMatch(/^Your probe is in orbit and beeping!/);
    a.sendRaw({ t: 'launch', kind: 'crewed' });
    await pushed('Crew in orbit');
    const home = await pushed('Splashdown!');
    expect(home.body).toMatch(/^Your astronauts are home\./);
    expect(home.url).toMatch(/^\/(#x=\d+&y=\d+&z=1)?$/);
    a.send({ t: 'launch', manifest: { habitat: 1, solar: 3, pad: 1 }, crew: 4 });
    expect((await pushed('Pick a landing plot')).url).toBe('/?world=moon');
    const m = await TestClient.connect('Rocketeer on the Moon', { world: 'moon', earth: who(a) });
    m.send({ t: 'moonSite', cx: 2, cy: 1 });
    const down = await pushed('Touchdown!');
    expect(down).toMatchObject({ url: '/?world=moon', body: expect.stringMatching(/^Your lander is on the Moon\./) });
    await a.sync();
    expect(pushes().map((n) => n.title)).toEqual(['Probe in orbit', 'Crew in orbit', 'Splashdown!', 'Pick a landing plot', 'Touchdown!']);
    expect(
      svc.got.every((g) => g.url === '/mine'),
      'the other mayor’s device hears nothing',
    ).toBe(true);
  });

  it('signs off from the missions only', async () => {
    expect((await post('/api/notify', { ...mine.sub, topic: 'research', player: who(a) })).status).toBe(200);
    expect((await post('/api/notify/remove', { endpoint: mine.endpoint, topic: 'missions' })).body).toEqual({ ok: true, left: true });
    expect((await post('/api/notify/state', { endpoint: mine.endpoint, player: who(a) })).body).toEqual({ research: true, missions: false });
    expect((await post('/api/notify/remove', { endpoint: mine.endpoint, topic: 'research' })).body).toEqual({ ok: true, left: false });
  });
});
