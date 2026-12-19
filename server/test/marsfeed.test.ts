// What the pages are sent of Mars while rovers drive (marsfeed.ts, marsdelta.ts): the whole map first, then only
// what changed; a page applying the changes has what the whole map would show.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  applyMarsMapDelta,
  applyMyMarsDelta,
  groundAt,
  landable,
  landingGoals,
  lightMs,
  ROVER_CAP,
  type Heights,
  type MarsMapState,
  type MyMarsRover,
  type ServerMsg,
} from '@globalcity/shared';
import { MarsRovers, TRACKS_MAX } from '../src/marsrovers.ts';
import { MarsFeed, type MarsPage } from '../src/marsfeed.ts';
import type { PlayerRecord } from '../src/players.ts';

const flat: Heights = { at: () => 0 };
const T0 = Date.UTC(2027, 0, 10, 12);
const MIN = 60_000;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const mayor = (id: string): PlayerRecord =>
  ({
    id,
    name: id,
    cityName: `${id}ville`,
    color: '#ff0000',
    roverYard: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i + 1, {}])),
  }) as unknown as PlayerRecord;

function rovers(ids: string[]): MarsRovers {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marsfeed-'));
  dirs.push(dir);
  const r = new MarsRovers(path.join(dir, 'marsrovers.json'), flat);
  const inOrbit = new Set(ids);
  r.hooks.flight = (id) => (inOrbit.has(id) ? { arriveAt: 0, arrived: true } : null);
  r.hooks.landed = (id) => inOrbit.delete(id);
  return r;
}
/** Landable tiles with `n` clear tiles east, on rows apart. */
function spots(k: number, n: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = 2000; out.length < k; y += 40)
    for (let x = 100; x < 8000; x++) {
      let ok = landable(flat, x, y);
      for (let j = 1; ok && j <= n; j++) ok = groundAt(flat, x + j, y) === AHEAD.clear;
      if (ok && landingGoals(flat, x, y)) {
        out.push({ x, y });
        break;
      }
    }
  return out;
}

/** A page as the client has it: the map and its mayor's rover, from the whole messages and the changes. */
class Page implements MarsPage {
  marsMap?: MarsMapState;
  marsMine?: { v: number; mine: MyMarsRover };
  map: MarsMapState | null = null;
  mine: MyMarsRover | null = null;
  mineV = -1;
  /** bytes of each kind of message */
  bytes: Record<string, number> = {};
  got: string[] = [];
  take(s: string): void {
    const m = JSON.parse(s) as ServerMsg;
    this.bytes[m.t] = (this.bytes[m.t] ?? 0) + s.length;
    this.got.push(m.t);
    if (m.t === 'marsRovers') this.map = { v: m.v!, rovers: m.rovers, wrecks: m.wrecks, shields: m.shields ?? [] };
    else if (m.t === 'marsRoversDelta') {
      const next = this.map && applyMarsMapDelta(this.map, m);
      expect(next, 'a change from the version the page has').toBeTruthy();
      this.map = next;
    } else if (m.t === 'marsRover') {
      this.mine = m.mine;
      this.mineV = m.v!;
    } else if (m.t === 'marsRoverDelta') {
      const next = this.mine && applyMyMarsDelta(this.mine, this.mineV, m);
      expect(next, 'a change from the version the page has').toBeTruthy();
      this.mine = next;
      this.mineV = m.v;
    }
  }
}
const plain = (x: unknown): unknown => JSON.parse(JSON.stringify(x));

describe('the Mars feed', () => {
  it('sends the whole map first, then changes that make the same map, and a page with nothing gets it all', () => {
    const ids = ['m1', 'm2', 'm3'];
    const r = rovers(ids);
    const feed = new MarsFeed(
      (now) => r.map(now),
      (p, s) => (p as Page).take(s),
    );
    const at = spots(3, 30);
    ids.forEach((id, i) => r.land(mayor(id), at[i].x, at[i].y, T0 - 60 * MIN));
    // (driving east, one of them back and forth over the same tiles)
    // (each arriving a few seconds in)
    const sent = T0 - lightMs(T0);
    r.uplink(mayor('m1'), Array(20).fill('FWD').join('\n'), sent + 2000);
    r.uplink(mayor('m2'), '@A; FWD; FWD; BCK; BCK; FWD; JMP @A', sent + 3000);
    r.uplink(mayor('m3'), 'FWD; FWD; LFT; FWD; RGT; FWD', sent + 5000);
    const a = new Page(),
      b = new Page(),
      c = new Page();
    feed.whole(a, T0);
    feed.mine(a, r.mine(mayor('m1'), T0), true, T0);
    expect(a.got).toEqual(['marsRovers', 'marsRover']);
    let changes = 0;
    for (let t = T0; t < T0 + 40_000; t += 1000) {
      r.tick(t);
      if (t === T0 + 10_000) feed.whole(b, t); // (b starts watching)
      if (t === T0 + 15_000) feed.leave(c); // (c looks elsewhere, and is back below)
      const pages = t >= T0 + 10_000 ? [a, b] : [a];
      if (t < T0 + 15_000 || t >= T0 + 25_000) pages.push(c);
      feed.changed(pages, t);
      feed.mine(a, r.mine(mayor('m1'), t), false, t);
      const want = plain({ ...r.map(t) });
      for (const p of pages) expect(plain({ rovers: p.map!.rovers, wrecks: p.map!.wrecks, shields: p.map!.shields })).toEqual(want);
      expect(plain(a.mine)).toEqual(plain(r.mine(mayor('m1'), t)));
      changes++;
    }
    expect(changes).toBeGreaterThan(30);
    // c had nothing at first, and nothing once back: the whole map both times; a and b only changes after the first
    expect(c.got.filter((t) => t === 'marsRovers').length).toBe(2);
    expect(a.got.filter((t) => t === 'marsRovers').length).toBe(1);
    expect(b.got.filter((t) => t === 'marsRovers').length).toBe(1);
    expect(a.got.filter((t) => t === 'marsRoversDelta').length).toBeGreaterThan(20);
    // (the changes are a small part of what the whole map each time was)
    const n = a.got.length;
    expect(a.bytes.marsRoversDelta / n).toBeLessThan(r.map(T0 + 40_000).rovers.reduce((s, x) => s + JSON.stringify(x).length, 0) / 2);
    expect(a.got.filter((t) => t === 'marsRoverDelta').length).toBeGreaterThan(10);
  });

  it('starts a page over with the whole map when a change is not from the version it has', () => {
    const r = rovers(['m1']);
    const sent: string[] = [];
    const feed = new MarsFeed(
      (now) => r.map(now),
      (_p, s) => sent.push(s),
    );
    const at = spots(1, 10)[0];
    r.land(mayor('m1'), at.x, at.y, T0 - 60 * MIN);
    r.uplink(mayor('m1'), 'FWD; FWD; FWD; FWD', T0 - lightMs(T0) + 1000);
    const page: MarsPage = {};
    feed.whole(page, T0);
    const first = JSON.parse(sent[0]) as Extract<ServerMsg, { t: 'marsRovers' }>;
    r.tick(T0 + 2000);
    feed.changed([page], T0 + 2000);
    r.tick(T0 + 4000);
    feed.changed([page], T0 + 4000);
    const d = JSON.parse(sent[2]) as Extract<ServerMsg, { t: 'marsRoversDelta' }>;
    expect(d.t).toBe('marsRoversDelta');
    // (the page missed the change before: it can't apply this one)
    const had: MarsMapState = { v: first.v!, rovers: first.rovers, wrecks: first.wrecks, shields: first.shields ?? [] };
    expect(applyMarsMapDelta(had, d)).toBeNull();
    // a new socket (a reconnect) has nothing: the whole map
    const again: MarsPage = {};
    r.tick(T0 + 6000);
    feed.changed([page, again], T0 + 6000);
    expect((JSON.parse(sent.at(-1)!) as ServerMsg).t).toBe('marsRovers');
    expect((JSON.parse(sent.at(-2)!) as ServerMsg).t).toBe('marsRoversDelta');
  });

  it('keeps the tracks it sends bounded, a page that applies the changes too', () => {
    const r = rovers(['m1']);
    const page = new Page();
    const feed = new MarsFeed(
      (now) => r.map(now),
      (p, s) => (p as Page).take(s),
    );
    const at = spots(1, 2)[0];
    r.land(mayor('m1'), at.x, at.y, T0 - 60 * MIN);
    // back and forth, a program after another: far more tiles than are kept (a full battery each time: the sun's
    // pace is not what this is about)
    const rover = (r as unknown as { rovers: Map<string, { m: { regs: { P: number } } }> }).rovers.get('m1')!;
    feed.whole(page, T0);
    let most = 0,
      t = T0;
    for (let k = 0; k < 30; k++) {
      rover.m.regs.P = ROVER_CAP;
      expect(r.uplink(mayor('m1'), Array(12).fill('FWD; BCK').join('; '), t)).toBeNull();
      for (const end = t + lightMs(t) + 40_000; t < end; t += 5000) {
        r.tick(t);
        feed.changed([page], t);
        most = Math.max(most, page.map!.rovers[0].tracks.length);
      }
    }
    expect(plain(page.map!.rovers)).toEqual(plain(r.map(t - 5000).rovers));
    expect(most).toBe(TRACKS_MAX * 2);
    expect(page.got.filter((m) => m === 'marsRovers').length).toBe(1);
  });
});
