// The inbox (inbox.ts): a mayor's own news is kept with the player, bounded (the newest INBOX_MAX, none older than
// INBOX_MAX_AGE_MS), and saved with them; it comes on hello, news while they play comes at once, what everyone hears
// of other cities isn't kept, and opening the inbox marks it read up to a time, on the server.
import { describe, it, expect, beforeAll } from 'vitest';
import { techFor, Disaster, CHUNK, isWater, type ServerMsg, type InboxItem } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Places } from '../src/places.ts';
import { Players } from '../src/players.ts';
import { addToInbox, trimInbox, INBOX_MAX, INBOX_MAX_AGE_MS } from '../src/inbox.ts';
import { TestClient, resetServer, sleep, waitFor, ticks, TICK } from './support/client.ts';
import { at } from './support/fixture.ts';

const DAY = 86_400_000;

describe('inbox bounds and saving', () => {
  let world: World;
  beforeAll(() => {
    world = new World(); // (the fixture world's size, test/support/setup.ts)
  });

  it(`keeps the newest ${INBOX_MAX} and drops what is older than ${INBOX_MAX_AGE_MS / DAY} days`, () => {
    const players = new Players(world, new Places());
    const p = players.create('Reader');
    const now = Date.now();
    for (let i = 0; i < INBOX_MAX + 15; i++) addToInbox(p, { msg: `news ${i}`, kind: 'info' }, now - 1000 * (INBOX_MAX + 15 - i));
    expect(p.inbox!.length).toBe(INBOX_MAX);
    expect(p.inbox![0].msg).toBe('news 15');
    expect(p.inbox![INBOX_MAX - 1].msg).toBe(`news ${INBOX_MAX + 14}`);
    // the same news again soon after moves it up instead of adding another
    addToInbox(p, { msg: `news ${INBOX_MAX + 14}`, kind: 'info' }, now);
    expect(p.inbox!.length).toBe(INBOX_MAX);
    expect(p.inbox![INBOX_MAX - 1].time).toBe(now);
    // weeks later, all of it is too old
    expect(trimInbox(p, now + INBOX_MAX_AGE_MS)).toBe(true);
    expect(p.inbox).toBeUndefined();
  });

  it('moves the same news up to where it happened last (a second fire, not the first)', () => {
    const players = new Players(world, new Places());
    const p = players.create('Firefighter');
    const now = Date.now();
    addToInbox(p, { msg: 'Fire!', kind: 'error', at: { x: 10, y: 20 } }, now - 60_000);
    const item = addToInbox(p, { msg: 'Fire!', kind: 'error', at: { x: 30, y: 40 } }, now);
    expect(p.inbox!.length).toBe(1);
    expect(item.at).toEqual({ x: 30, y: 40 });
    addToInbox(p, { msg: 'Fire!', kind: 'error' }, now + 1000);
    expect(p.inbox![0].at, 'news without a place leaves none behind').toBeUndefined();
  });

  it("keeps where news happened on another world, and the craft it follows; the Earth's as before", () => {
    const players = new Players(world, new Places());
    const p = players.create('Traveller');
    const now = Date.now();
    const moon = addToInbox(p, { msg: 'Touchdown', kind: 'success', at: { world: 'moon', x: 96, y: 160 } }, now);
    expect(moon.at).toEqual({ world: 'moon', x: 96, y: 160 });
    const earth = addToInbox(p, { msg: 'Fire', kind: 'error', at: { world: 'earth', x: 1, y: 2 } }, now);
    expect(earth.at, "the Earth's place without its world, as before worlds").toEqual({ x: 1, y: 2 });
    const flight = addToInbox(p, { msg: 'In orbit', kind: 'success', open: { flight: 'f1' }, at: { x: 5, y: 6 } }, now);
    expect(flight).toMatchObject({ open: { flight: 'f1' }, at: { x: 5, y: 6 } });
    // (the same news again: the craft of this time)
    expect(addToInbox(p, { msg: 'In orbit', kind: 'success', open: { flight: 'f2' } }, now + 1000)).toMatchObject({ open: { flight: 'f2' } });
    const state = JSON.parse(JSON.stringify(players.serialize()));
    const again = new Players(world, new Places());
    again.load(state);
    expect(again.players.get(p.id)!.inbox!.map((i: InboxItem) => i.at)).toEqual([{ world: 'moon', x: 96, y: 160 }, { x: 1, y: 2 }, undefined]);
  });

  it('is saved with the player (read time too), bounded and cleaned on load, and pruned as it ages', () => {
    const players = new Players(world, new Places());
    const p = players.create('Saver');
    const now = Date.now();
    addToInbox(p, { msg: 'old', kind: 'info' }, now - INBOX_MAX_AGE_MS - DAY);
    addToInbox(p, { msg: 'Earthquake!', kind: 'error', at: { x: 5, y: 6 }, big: true }, now - 2 * DAY);
    addToInbox(p, { msg: 'Milestone', kind: 'success' }, now - DAY);
    p.inboxSeen = now - 2 * DAY;
    const state = JSON.parse(JSON.stringify(players.serialize()));
    state.players[0].inbox.push({ msg: 42 }, null); // (a bad item)
    const again = new Players(world, new Places());
    again.load(state);
    const q = again.players.get(p.id)!;
    expect(q.inbox!.map((i: InboxItem) => i.msg)).toEqual(['Earthquake!', 'Milestone']);
    expect(q.inbox![0]).toMatchObject({ kind: 'error', at: { x: 5, y: 6 }, big: true });
    expect(q.inboxSeen).toBe(now - 2 * DAY);
    // the daily prune drops what grew too old since
    again.prune(now + INBOX_MAX_AGE_MS - 1.5 * DAY);
    expect(q.inbox!.map((i: InboxItem) => i.msg)).toEqual(['Milestone']);
  });
});

describe('inbox on the server', () => {
  let A: TestClient, B: TestClient;
  const inboxes = (c: TestClient): Extract<ServerMsg, { t: 'inbox' }>[] => c.log.filter((m): m is Extract<ServerMsg, { t: 'inbox' }> => m.t === 'inbox');
  const items = (c: TestClient): InboxItem[] => c.log.flatMap((m) => (m.t === 'inboxItem' ? [m.item] : []));

  beforeAll(async () => {
    await resetServer();
    A = await TestClient.connect('Inbox-A', { v: 'test' });
    B = await TestClient.connect('Inbox-B', { v: 'test' });
  });

  it('sends an empty inbox on hello', () => {
    expect(inboxes(A)).toEqual([{ t: 'inbox', items: [], seen: 0, now: expect.any(Number) }]);
  });

  it("keeps a mayor's own news, as it happens, and not what everyone hears of another city", async () => {
    const s = (await A.findFree(...at('inland')))!;
    await A.subscribe([[s.cx, s.cy]]);
    await A.claim(s.cx, s.cy);
    const sb = (await B.findFree(s.cx + 2, s.cy))!;
    const n = A.toasts.length;
    await B.claim(sb.cx, sb.cy);
    await A.toastAfter(n, /A new city/); // (news for A, but of B's city)
    // a few zones for the earthquake to shake
    A.sendRaw({ t: 'devFunds', amount: 100000 });
    const tiles = A.chunk(s.cx, s.cy);
    for (let y = 4; y < 60; y += 8)
      for (let x = 4; x < 60; x += 8)
        if (!isWater(tiles[y * CHUNK + x])) {
          A.send({ t: 'build', tool: 'residential', x: s.cx * CHUNK + x, y: s.cy * CHUNK + y });
          await sleep(30);
        }
    await A.sync();
    const t0 = A.toasts.length;
    A.sendRaw({ t: 'devDisaster', kind: Disaster.Earthquake });
    await A.toastAfter(t0, /devDisaster/);
    const quake = A.toasts.slice(t0).find((t) => t.big && t.kind === 'error');
    expect(quake, 'the earthquake is announced').toBeDefined();
    const kept = await waitFor(() => items(A).find((i) => i.msg === quake!.msg), 'the inbox item');
    expect(kept).toMatchObject({ kind: 'error', big: true, at: expect.any(Object) });
    expect(
      items(A).some((i) => /A new city/.test(i.msg)),
      'not the news of another city',
    ).toBe(false);
    await B.sync();
    expect(
      items(B).some((i) => i.msg === quake!.msg),
      "not in the neighbour's inbox",
    ).toBe(false);
  });

  it('keeps news that comes while the mayor is away, and gives it on their return', async () => {
    const me = { id: A.id, token: A.token };
    await A.close();
    const n = B.toasts.length;
    B.sendRaw({ t: 'devScience', amount: techFor('nuclear')!.cost });
    await B.toastAfter(n, /New research: Nuclear fission!/, TICK * 10);
    A = await TestClient.connect('Inbox-A', { v: 'test', resume: me });
    const box = inboxes(A)[0];
    expect(box.seen).toBe(0);
    const msgs = box.items.map((i) => i.msg);
    expect(
      msgs.some((m) => /earthquake/i.test(m)),
      msgs.join(' | '),
    ).toBe(true);
    expect(msgs[msgs.length - 1]).toMatch(/New research: Nuclear fission!/); // oldest first
    expect(box.items.every((i, k) => k === 0 || i.time >= box.items[k - 1].time)).toBe(true);
  });

  it('opening the inbox marks it read up to a time, kept on the server (never past now)', async () => {
    const box = inboxes(A)[0];
    const newest = box.items[box.items.length - 1].time;
    A.send({ t: 'inboxSeen', time: newest });
    const echo = await waitFor(() => A.log.find((m): m is Extract<ServerMsg, { t: 'inboxSeen' }> => m.t === 'inboxSeen'), 'the read time', ticks(2));
    expect(echo.seen).toBe(newest);
    A.send({ t: 'inboxSeen', time: Date.now() + 365 * DAY }); // (a clock far ahead)
    await A.sync();
    const me = { id: A.id, token: A.token };
    await A.close();
    A = await TestClient.connect('Inbox-A', { v: 'test', resume: me });
    const seen = inboxes(A)[0].seen;
    expect(seen).toBeGreaterThanOrEqual(newest);
    expect(seen).toBeLessThanOrEqual(Date.now());
  });
});
