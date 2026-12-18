// The Moon reset (moonreset.ts): a save from `main`, its Moon bases from before Moon survival, booted as index.ts
// boots it (the saves loaded, the reset, then MoonBases): the bases and their modules go, their mayors get back what
// their launches cost (a gift on the budget) and hear of it once; the Moon base milestone goes from every city, and
// every Moon rock museum becomes a park; a second boot changes nothing. Bases in today's format are left alone.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BNCNBIT,
  BULLBIT,
  CHUNK,
  CUSTOMCENTRE,
  CUSTOMFILL,
  CUSTOM_BUILDINGS,
  MOONBASE_MILESTONE,
  DIRT,
  LOMASK,
  ZONEBIT,
  applyBuildRules,
  configureWorld,
  copy,
  isParkTile,
  moduleKind,
  moduleOfKind,
  type ModuleId,
} from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players, unlockedOf, type PlayerRecord } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Persist } from '../src/persist.ts';
import { MoonBases } from '../src/moonbases.ts';
import { SpaceFlights } from '../src/spaceflights.ts';
import { MILESTONE_ONLY_NEWS, MOON_RESET_FILE, MUSEUM_ONLY_NEWS, OLD_BASES_FILE, OLD_LAUNCH_COST, moonReset, resetNews } from '../src/moonreset.ts';
import type { Notify } from '../src/notify.ts';

const SIZE = '512x256';
const HOUR = 3_600_000;

/** A game's world, mayors and save, as Game opens them. */
function open(dir: string): { world: World; players: Players; persist: Persist } {
  const world = new World(512, 256);
  const players = new Players(world, new Places());
  const persist = new Persist(world, players, dir, SIZE);
  persist.loadState();
  persist.loadMap();
  return { world, players, persist };
}

const modulesOn = (w: World) => w.buildings.list().filter((b) => moduleOfKind(b.kind));
const mockNotify = () => ({ sendNotice: vi.fn(async () => ({ sent: 1, failed: 0, removed: 0, skipped: 0 })) });

/** Custom building `kind` at (x, y): its tiles and its building, as placing it did. */
function layCustom(w: World, kind: string, x: number, y: number): void {
  const { w: mw, h: mh } = CUSTOM_BUILDINGS[kind];
  for (let dy = 0; dy < mh; dy++)
    for (let dx = 0; dx < mw; dx++) w.set(x + dx, y + dy, dx === 1 && dy === 1 ? CUSTOMCENTRE | BNCNBIT | ZONEBIT | BULLBIT : CUSTOMFILL | BNCNBIT);
  w.buildings.add(kind, x, y);
}
/** Module `id` on the Moon at (x, y). */
const lay = (w: World, id: ModuleId, x: number, y: number): void => layCustom(w, moduleKind(id), x, y);
/** Where each city's Moon rock museum stands (a 4x4 in its first plot). */
const MUSEUM = { ada: [1 * CHUNK + 4, 4], cleo: [7 * CHUNK + 4, 4], mo: [3 * CHUNK + 4, 2 * CHUNK + 4] } as const;
const museums = (w: World) => w.buildings.list().filter((b) => b.kind === 'moonrockmuseum');
/** The tiles of a museum's footprint. */
const footprint = (w: World, [x, y]: readonly [number, number]): number[] => Array.from({ length: 16 }, (_, i) => w.get(x + (i % 4), y + Math.floor(i / 4)));

/** A save as `main` left it: Ada's base (2 landers landed, modules placed), Bo's (2 landed, a third on its way, a
 *  control centre in its stock) and a base whose city is gone (its owner null: a monument base). Ada, Cleo and the
 *  monument of Mo's city have the Moon base milestone and a Moon rock museum, Dan the milestone alone; Cleo and Dan
 *  have no base (none in moonbases.json). */
function mainSave() {
  configureWorld(512, 256);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-moonreset-'));
  const save = path.join(dir, 'save');
  const earth = open(save);
  const ada = earth.players.create('Ada');
  const bo = earth.players.create('Bo');
  expect(earth.players.claim(ada, 1, 0).ok).toBe(true);
  expect(earth.players.claim(bo, 5, 0).ok).toBe(true);
  ada.funds = 1_000_000;
  bo.funds = 250_000;
  const cleo = earth.players.create('Cleo'),
    dan = earth.players.create('Dan'),
    mo = earth.players.create('Mo');
  expect(earth.players.claim(cleo, 7, 0).ok).toBe(true);
  expect(earth.players.claim(dan, 1, 2).ok).toBe(true);
  expect(earth.players.claim(mo, 3, 2).ok).toBe(true);
  for (const p of [ada, cleo, dan, mo]) p.moonBase = true;
  ada.grandfathered = ['moonrockmuseum']; // (main's sim grandfathered a built museum: its id isn't the milestone's)
  layCustom(earth.world, 'moonrockmuseum', ...MUSEUM.ada);
  layCustom(earth.world, 'moonrockmuseum', ...MUSEUM.cleo);
  layCustom(earth.world, 'moonrockmuseum', ...MUSEUM.mo);
  const monument = earth.players.makeMonument(mo);
  monument.moonBase = true; // (as moonbases.ts cityEnded gives it, for a complete base)
  earth.persist.flush();

  const moon = open(path.join(save, 'moon'));
  const plot = (cx: number, cy: number, dx: number, dy: number): [number, number] => [cx * CHUNK + dx, cy * CHUNK + dy];
  lay(moon.world, 'lander', ...plot(2, 1, 15, 15));
  lay(moon.world, 'habitat', ...plot(2, 1, 5, 5));
  lay(moon.world, 'solar', ...plot(2, 1, 10, 5));
  lay(moon.world, 'lander', ...plot(3, 1, 15, 15));
  lay(moon.world, 'lab', ...plot(3, 1, 4, 20));
  lay(moon.world, 'lander', ...plot(4, 1, 15, 15));
  lay(moon.world, 'dish', ...plot(4, 1, 20, 4));
  moon.persist.flush();
  expect(modulesOn(open(path.join(save, 'moon')).world), 'the modules are in the Moon’s save').toHaveLength(7);

  const t = Date.now() - 2 * HOUR;
  const landed = (manifest: object) => ({ manifest, launchAt: t, landAt: t + HOUR, landed: true });
  const bases = [
    {
      ...{ id: 'b-ada', ownerId: ada.id, cityName: ada.cityName, mayor: 'Ada', color: '#f00', cx: 2, cy: 1 },
      missions: [landed({ lander: 1, habitat: 1, solar: 2 }), landed({ solar: 1, lab: 1 })],
      stock: { solar: 1, lab: 1 },
      complete: false,
    },
    {
      ...{ id: 'b-bo', ownerId: bo.id, cityName: bo.cityName, mayor: 'Bo', color: '#0f0', cx: 3, cy: 1 },
      missions: [landed({ lab: 1 }), landed({ control: 1 }), { manifest: { icemine: 1, control: 1 }, launchAt: Date.now(), landAt: Date.now() + 3 * HOUR }],
      stock: { control: 1 },
    },
    { id: 'b-gone', ownerId: null, cityName: 'Gonetown', mayor: 'Gus', color: '#00f', cx: 4, cy: 1, missions: [landed({ dish: 1 })], stock: {} },
  ];
  fs.writeFileSync(path.join(save, 'moonbases.json'), JSON.stringify(bases));
  return { save, adaId: ada.id, boId: bo.id, cleoId: cleo.id, danId: dan.id, moId: mo.id, monumentId: monument.id };
}

/** A boot as index.ts does it: the saves, the reset, then the bases. */
function boot(save: string, notify: Pick<Notify, 'sendNotice'>) {
  const earth = open(save);
  const moon = open(path.join(save, 'moon'));
  const record = moonReset({ saveDir: save, earth, moon, notify });
  const flights = new SpaceFlights(path.join(save, 'flights.json'));
  const bases = new MoonBases(path.join(save, 'moonbases.json'), earth, moon, Math.random, flights);
  return { earth, moon, record, bases, flights };
}

describe('the Moon reset', () => {
  it('clears main’s bases, refunds their launches and tells their mayors, once', async () => {
    const { save, adaId, boId, cleoId, danId, moId, monumentId } = mainSave();
    const notify = mockNotify();
    const one = boot(save, notify);
    const get = (id: string): PlayerRecord => one.earth.players.players.get(id)!;
    const ada = get(adaId),
      bo = get(boId),
      cleo = get(cleoId),
      dan = get(danId),
      monument = get(monumentId);

    // the bases, their modules and the lander on its way are gone; the Moon's plots are bare ground again
    expect(one.bases.list()).toEqual({ bases: [] });
    expect(one.flights.list(), 'no lander left in flight').toEqual([]);
    expect(one.bases.baseOf(adaId)).toBeUndefined();
    expect(modulesOn(one.moon.world)).toEqual([]);
    expect(one.moon.world.get(2 * CHUNK + 16, CHUNK + 16) & LOMASK, 'where the lander stood').toBe(DIRT);
    expect(one.moon.world.get(3 * CHUNK + 5, CHUNK + 21) & LOMASK, 'where the lab stood').toBe(DIRT);

    // the refunds: each launch at $3,000,000, booked as a gift
    expect(ada.funds).toBe(1_000_000 + 2 * OLD_LAUNCH_COST);
    expect(bo.funds).toBe(250_000 + 3 * OLD_LAUNCH_COST);
    expect(ada.yearBook?.gifts).toBe(6_000_000);
    expect(one.record!.bases.map((b) => [b.id, b.launches, b.refund, b.refunded, b.why])).toEqual([
      ['b-ada', 2, 6_000_000, true, undefined],
      ['b-bo', 3, 9_000_000, true, undefined],
      ['b-gone', 1, 3_000_000, false, 'its city is gone (a monument base)'],
    ]);

    // the museums: parks now, as the Park tool lays them, and gone from the buildings, the monument's too
    expect(museums(one.earth.world)).toEqual([]);
    for (const at of Object.values(MUSEUM)) {
      expect(one.earth.world.buildings.at(at[0] + 1, at[1] + 1)).toBeUndefined();
      expect(footprint(one.earth.world, at).every((v) => isParkTile(v & LOMASK))).toBe(true);
    }
    // the milestone: gone from every city, and the museum can't be built again
    for (const p of [ada, bo, cleo, dan, monument]) {
      expect(p.moonBase, p.name).toBeUndefined();
      expect(p.stats.unlocked).not.toContain(MOONBASE_MILESTONE.id);
      expect(unlockedOf(p)).not.toContain('moonrockmuseum');
    }
    const builder = {
      funds: 1e12,
      ownsChunk: (cx: number, cy: number) => one.earth.players.ownsChunk(ada, cx, cy),
      unlocked: () => unlockedOf(ada),
      inSeason: () => true,
      railLinked: false,
      countMilestone: () => 0,
      countCustom: () => 0,
      sciencePool: 1e15,
      peakPop: 1e9,
    };
    const again = applyBuildRules(one.earth.world, builder, 'moonrockmuseum', CHUNK + 20, 20);
    expect(again.ok ? '' : again.msg).toBe(copy.buildRules.applyBuildRules.moonRockMuseumUnlocksWhen);

    // the news: one inbox item each, a toast on their next visit, a push to their own sign-ups
    expect(ada.inbox?.map((i) => i.msg)).toEqual([resetNews(2, 6_000_000, true)]);
    expect(ada.inbox![0].msg).toMatch(/\$6,000,000 your city spent on its 2 launches is refunded\. Your Moon rock museum is now a park\. Bases/);
    expect(bo.inbox?.map((i) => i.msg)).toEqual([resetNews(3, 9_000_000)]);
    expect(bo.inbox![0].msg).not.toMatch(/museum/);
    expect(cleo.inbox?.map((i) => i.msg)).toEqual([MUSEUM_ONLY_NEWS]);
    expect(dan.inbox?.map((i) => i.msg)).toEqual([MILESTONE_ONLY_NEWS]);
    expect(monument.inbox, 'a monument has no mayor to tell').toBeUndefined();
    expect(get(moId).inbox, 'nor the mayor who retired it').toBeUndefined();
    expect(ada.notice).toBe(resetNews(2, 6_000_000, true));
    expect(cleo.yearBook?.gifts ?? 0, 'no base: no refund').toBe(0);
    await vi.waitFor(() => expect(notify.sendNotice).toHaveBeenCalledTimes(4));
    const calls = notify.sendNotice.mock.calls as unknown as [{ title: string; body: string }, string, (id: string | null) => boolean][];
    expect(calls[0][0].body).toBe('The Moon has new gameplay. The $6,000,000 spent on your 2 launches is refunded. Your Moon rock museum is now a park.');
    expect(calls[0][1]).toBe('moon-reset');
    expect([calls[0][2](adaId), calls[0][2](boId), calls[0][2](null)]).toEqual([true, false, false]);
    expect(calls[1][0].body).toBe('The Moon has new gameplay. The $9,000,000 spent on your 3 launches is refunded.');
    expect(calls[1][2](boId)).toBe(true);
    expect(calls[2][0]).toMatchObject({ title: 'The Moon was reset', body: 'Your Moon rock museum is now a park: the Moon was reset for new gameplay.' });
    expect(calls[2][2](cleoId)).toBe(true);
    expect(calls[3][0].body).toBe(MILESTONE_ONLY_NEWS.replace('🌙 ', ''));
    expect(calls[3][2](danId)).toBe(true);

    // the record, city by city
    expect(one.record!.cities.map((c) => [c.name, c.museums, c.milestone, c.refund, !!c.told, !!c.monument])).toEqual([
      ['Ada', 1, true, 6_000_000, true, false],
      ['Bo', 0, false, 9_000_000, true, false],
      ['Cleo', 1, true, 0, true, false],
      ['Dan', 0, true, 0, true, false],
      ['Mo', 1, true, 0, false, true],
    ]);
    expect(one.record!.unownedMuseums).toBe(0);

    // the marker and the old bases kept aside
    expect(fs.existsSync(path.join(save, MOON_RESET_FILE))).toBe(true);
    expect(fs.existsSync(path.join(save, OLD_BASES_FILE))).toBe(true);
    one.moon.persist.flush();
    one.earth.persist.flush();

    // a second boot: nothing more
    const notify2 = mockNotify();
    const two = boot(save, notify2);
    expect(two.record).toBeNull();
    const ada2 = two.earth.players.players.get(adaId)! as PlayerRecord;
    expect(ada2.funds, 'the refund was saved, and not paid again').toBe(ada.funds);
    expect(two.earth.players.players.get(boId)!.funds).toBe(bo.funds);
    for (const id of [adaId, boId, cleoId, danId]) expect(two.earth.players.players.get(id)!.inbox).toHaveLength(1);
    expect(museums(two.earth.world)).toEqual([]);
    for (const at of Object.values(MUSEUM)) expect(footprint(two.earth.world, at), 'the parks as saved').toEqual(footprint(one.earth.world, at));
    expect(two.earth.players.players.get(adaId)!.moonBase).toBeUndefined();
    expect(two.bases.list()).toEqual({ bases: [] });
    expect(modulesOn(two.moon.world)).toEqual([]);
    await new Promise((r) => setTimeout(r, 20));
    expect(notify2.sendNotice).not.toHaveBeenCalled();
  });

  it('leaves bases in today’s format alone', () => {
    configureWorld(512, 256);
    const save = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gc-moonreset-')), 'save');
    fs.mkdirSync(save, { recursive: true });
    const file = path.join(save, 'moonbases.json');
    const today = JSON.stringify([
      { id: 'b', ownerId: null, cityName: 'X', mayor: 'Y', color: '#fff', cx: 1, cy: 1, missions: [], launches: 2, crew: 0, stock: {} },
    ]);
    fs.writeFileSync(file, today);
    const notify = mockNotify();
    const earth = open(save);
    expect(moonReset({ saveDir: save, earth, moon: null, notify })).toBeNull();
    expect(fs.readFileSync(file, 'utf8')).toBe(today);
    expect(fs.existsSync(path.join(save, MOON_RESET_FILE))).toBe(false);
  });
});
