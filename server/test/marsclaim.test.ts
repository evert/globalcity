// The claimed Mars base site (docs/mars-rover.md, Phase 3): the city's first base site drilled is its claim, on
// everyone's Mars map; it can move it to another site it surveyed, not too near another city's.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AHEAD, marsPlotKey, ROVER_LANDING_MS, copy, groundAt, landable, landingGoals, lightMs, type Heights } from '@globalcity/shared';
import { MarsRovers } from '../src/marsrovers.ts';
import type { PlayerRecord } from '../src/players.ts';

const flat: Heights = { at: () => 0 };
const T0 = Date.UTC(2027, 0, 10, 12);
const MIN = 60_000;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const mayor = (id: string, cityName = `${id}ville`, color = '#ff0000'): PlayerRecord =>
  ({ id, name: id, cityName, color, roverYard: {} }) as unknown as PlayerRecord;

function rovers(file?: string): {
  r: MarsRovers;
  file: string;
  inOrbit: Set<string>;
  sites: number[];
  news: { playerId: string; msg: string; open?: unknown }[];
} {
  if (!file) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marsclaim-'));
    dirs.push(dir);
    file = path.join(dir, 'marsrovers.json');
  }
  const r = new MarsRovers(file, flat);
  const inOrbit = new Set<string>(['a', 'b']);
  const sites: number[] = [],
    news: { playerId: string; msg: string; open?: unknown }[] = [];
  r.hooks.flight = (id) => (inOrbit.has(id) ? { arriveAt: 0, arrived: true } : null);
  r.hooks.landed = (id) => inOrbit.delete(id);
  r.hooks.sites = () => sites.push(1);
  r.hooks.toast = (t) => news.push({ playerId: t.playerId, msg: t.msg, ...(t.open ? { open: t.open } : {}) });
  return { r, file, inOrbit, sites, news };
}
function landAt(x0: number, y: number): { x: number; y: number } {
  for (let x = x0; x < 8000; x++) if (landable(flat, x, y) && groundAt(flat, x + 1, y) === AHEAD.clear && landingGoals(flat, x, y)) return { x, y };
  throw new Error('nowhere');
}
/** Mayor p lands at (x0.., y) at t and its rover does all its goals: the time after. */
function survey(r: MarsRovers, p: PlayerRecord, x0: number, y: number, t: number): number {
  const at = landAt(x0, y);
  expect(r.land(p, at.x, at.y, t)).toBeNull();
  t += lightMs(t) + ROVER_LANDING_MS + MIN;
  r.tick(t);
  expect(r.devDone(p.id, t)).toBe(true);
  return t;
}

describe('the claimed Mars base site', () => {
  it("is the city's first base site drilled, on everyone's map, with news", () => {
    const { r, sites, news } = rovers();
    const a = mayor('a', 'Annville', '#00ff00');
    expect(r.sites()).toEqual([]);
    const t = survey(r, a, 1000, 2000, T0);
    const mine = r.mine(a, t)!;
    const rep = mine.reports[0];
    expect(mine.claim).toBe(rep.id);
    expect(r.sites()).toEqual([{ ownerId: 'a', cityName: 'Annville', color: '#00ff00', x: rep.site!.x, y: rep.site!.y, w: 5, h: 5 }]);
    expect(sites.length).toBeGreaterThan(0);
    // its mayor and everyone else hear of it
    expect(news).toContainEqual({ playerId: 'a', msg: copy.marsRover.news.claimedOpen });
    expect(news.some((n) => n.playerId === '*' && n.msg === copy.marsRover.news.sClaimed('Annville'))).toBe(true);
    // what the base will be built on: the site, its latitude, ice and sun
    const q = r.siteOf('a', t)!;
    expect(q).toMatchObject({ x: rep.site!.x, y: rep.site!.y, w: 5, h: 5, iceCm: rep.site!.iceCm, lat: rep.lat });
    expect(q.dayH).toBeGreaterThanOrEqual(0);
  });

  it('opens base building, told once: with a yard its base levels too', () => {
    const { r, inOrbit, news, file } = rovers();
    const a = mayor('a');
    const opened: string[] = [];
    r.hooks.yard = () => true;
    r.hooks.building = (id) => opened.push(id);
    const told = (): unknown[] =>
      news.filter((n) => n.playerId === 'a' && (n.msg === copy.marsRover.news.claimedOpen || n.msg === copy.marsRover.news.claimedYard));
    expect(r.claimedSite('a')).toBeNull();
    let t = survey(r, a, 1000, 2000, T0);
    expect(r.claimedSite('a')).not.toBeNull();
    expect(told()).toEqual([{ playerId: 'a', msg: copy.marsRover.news.claimedYard, open: 'baseLevels' }]);
    // another survey, its site claimed instead: nothing more
    const first = r.mine(a, t)!.claim;
    inOrbit.add('a');
    t = survey(r, a, 1000, 2400, t);
    expect(r.claim(a, r.mine(a, t)!.reports.find((q) => q.id !== first)!.id, t)).toBeNull();
    expect(told().length).toBe(1);
    expect(opened).toEqual(['a']);
    // nor after a restart (a save from past it)
    r.flush();
    const again = rovers(file);
    again.r.tick(t + MIN);
    expect(again.r.claimedSite('a')).not.toBeNull();
    expect(again.news).toEqual([]);
  });

  it('is told too when the first one claimed is claimed by hand', () => {
    const { r, news } = rovers();
    const a = mayor('a'),
      b = mayor('b');
    let t = survey(r, a, 1000, 2000, T0);
    const plot = marsPlotKey(r.sites()[0]).split(',').map(Number);
    t = survey(r, b, plot[0] * 64 + 40, plot[1] * 64 + 30, t);
    expect(r.claimedSite('b')).toBeNull();
    const told = (): number => news.filter((n) => n.playerId === 'b' && n.msg === copy.marsRover.news.claimedOpen).length;
    expect(told()).toBe(0);
    r.cityEnded('a', t);
    expect(r.claim(b, r.mine(b, t)!.reports[0].id, t)).toBeNull();
    expect(told()).toBe(1);
  });

  it('moves to another site the city surveyed, never one too near another city', () => {
    const { r, inOrbit, file } = rovers();
    const a = mayor('a'),
      b = mayor('b', 'Bobton', '#0000ff');
    let t = survey(r, a, 1000, 2000, T0);
    const first = r.mine(a, t)!.claim!;
    // a second survey: its site isn't claimed by itself, the mayor claims it
    inOrbit.add('a');
    t = survey(r, a, 1000, 2400, t);
    const reports = r.mine(a, t)!.reports;
    expect(reports.length).toBe(2);
    expect(r.mine(a, t)!.claim).toBe(first);
    const second = reports.find((q) => q.id !== first)!;
    expect(r.claim(a, 'nope', t)).toBe(copy.marsRover.cant.noSite);
    expect(r.claim(a, second.id, t)).toBeNull();
    expect(r.mine(a, t)!.claim).toBe(second.id);
    expect(r.sites().map((s) => s.y)).toEqual([second.site!.y]);
    // b drills a site in a's plot (Dec 20: a city's first plot is its site's): not claimed, nor can it be
    const plot = marsPlotKey(second.site!).split(',').map(Number);
    t = survey(r, b, plot[0] * 64 + 40, plot[1] * 64 + 30, t);
    expect(r.mine(b, t)!.claim).toBeUndefined();
    const bRep = r.mine(b, t)!.reports[0];
    expect(marsPlotKey(bRep.site!)).toBe(marsPlotKey(second.site!));
    expect(r.claim(b, bRep.id, t)).toBe(copy.marsRover.cant.tooClose(a.cityName));
    // a moves back to its first site: b's is free to claim now
    expect(r.claim(a, first, t)).toBeNull();
    expect(r.claim(b, bRep.id, t)).toBeNull();
    expect(
      r
        .sites()
        .map((s) => s.ownerId)
        .sort(),
    ).toEqual(['a', 'b']);
    // kept over a restart
    r.flush();
    const again = rovers(file).r;
    expect(again.sites()).toEqual(r.sites());
    expect(again.mine(a, t)!.claim).toBe(first);
    // a city gone: its claim with it
    again.cityEnded('a', t);
    expect(again.sites().map((s) => s.ownerId)).toEqual(['b']);
  });

  it('keeps the claimed report, however many sites come after', () => {
    const { r, inOrbit } = rovers();
    const a = mayor('a');
    let t = T0;
    for (let k = 0; k < 13; k++) {
      inOrbit.add('a');
      t = survey(r, a, 1000, 1000 + 40 * k, t);
    }
    const m = r.mine(a, t)!;
    expect(m.reports.length).toBe(10);
    expect(m.reports.some((q) => q.id === m.claim)).toBe(true);
    expect(r.sites()[0].y).toBe(m.reports.find((q) => q.id === m.claim)!.site!.y);
  });

  it('is claimed on load for a city whose rover drilled its site before claims', () => {
    const { r, file } = rovers();
    const a = mayor('a');
    const t = survey(r, a, 1000, 2000, T0);
    r.flush();
    // (as saved before Dec 19: no claim)
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete f.cities.a.claim;
    fs.writeFileSync(file, JSON.stringify(f));
    const again = rovers(file).r;
    expect(again.mine(a, t)!.claim).toBe(again.mine(a, t)!.reports[0].id);
    expect(again.sites().length).toBe(1);
  });
  it('gives two claims from before plots that share one a plot each: the later the free one nearest its site', () => {
    const w = rovers();
    const a = mayor('a'),
      b = mayor('b');
    let t = survey(w.r, a, 1000, 2000, T0);
    t = survey(w.r, b, 1400, 2000, t);
    const aSite = w.r.sites().find((s) => s.ownerId === 'a')!;
    w.r.flush();
    // (b's claimed site moved into a's plot, as two claims before plots could be)
    const f = JSON.parse(fs.readFileSync(w.file, 'utf8'));
    const bc = f.cities.b;
    const rep = bc.reports.find((q: { id: string }) => q.id === bc.claim.id);
    rep.site = { ...rep.site, x: aSite.x + 6, y: aSite.y };
    bc.claim.at = f.cities.a.claim.at + 1;
    fs.writeFileSync(w.file, JSON.stringify(f));
    const w2 = rovers(w.file);
    const sa = w2.r.sites().find((s) => s.ownerId === 'a')!,
      sb = w2.r.sites().find((s) => s.ownerId === 'b')!;
    expect(sa.plot).toBeUndefined();
    expect(sb.plot).toBeDefined();
    const [ax, ay] = marsPlotKey(sa).split(',').map(Number);
    expect(marsPlotKey(sb)).not.toBe(marsPlotKey(sa));
    expect(Math.max(Math.abs(sb.plot![0] - ax), Math.abs(sb.plot![1] - ay))).toBe(1);
    // (its base goes there: the plot's tiles are its)
    expect(w2.r.baseSite('b')!.plot).toEqual(sb.plot);
  });
});
