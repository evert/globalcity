// The helium 3 and fusion power milestones (helium3.ts). A city's own Moon base mines its first helium 3: for good, and
// only then is the fusion plant in its toolbar, which the server refuses it until then (its research is news for all). Its
// own fusion plant powers it for the first time: an achievement, for good too.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, FUSION_POWER, MODULES, PWRBIT, moduleKind, nextSunChange, techById, tileToLonLat, type ModuleId, type ServerMsg } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { Places } from '../src/places.ts';
import { Players, unlockedOf, type PlayerRecord } from '../src/players.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import { TestClient, configure, moonSkip, resetServer, settle, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';
import { tickFlights } from './support/flights.ts';

const FUSION = techById('fusion')!.cost;
const H = 3_600_000;

describe('mining the first helium 3, on a server', () => {
  let a: TestClient, b: TestClient, m: TestClient, site: { x: number; y: number };
  const has = (c: TestClient, id: string): boolean => c.stats!.unlocked.includes(id);
  const T = (dx: number, dy: number): [number, number] => [2 * CHUNK + dx, CHUNK + dy];
  type Mine = Extract<ServerMsg, { t: 'myMoonBase' }>;
  const base = async (): Promise<NonNullable<Mine['base']>> => {
    const n = m.log.length;
    m.send({ t: 'moonBase' });
    return (await waitFor(() => m.log.slice(n).find((x): x is Mine => x.t === 'myMoonBase'), 'my base')).base!;
  };
  const plant = (c: TestClient) => c.build('fusion', site.x + 3, site.y + 4);

  beforeAll(async () => {
    await resetServer({ missionSpeed: 100_000, bareCrashOdds: 0 });
    a = await TestClient.connect('Mayor-Digger');
    b = await TestClient.connect('Mayor-Other');
    site = await settle(a, [at('inland')], 24, 12);
    const siteB = await settle(b, [at('east')], 12, 10);
    for (const c of [a, b]) {
      c.sendRaw({ t: 'bodiesSeen', ids: ['moon'] }); // (in on space: they'd hear of its research)
      c.sendRaw({ t: 'devFunds', amount: 50_000_000 });
    }
    a.sendRaw({ t: 'devPlace', tool: 'spaceport', x: site.x + 15, y: site.y + 1 });
    b.sendRaw({ t: 'devPlace', tool: 'spaceport', x: siteB.x + 2, y: siteB.y + 1 }); // (in space too: it hears the Moon's news)
    expect((await a.build('coal', site.x + 11, site.y + 5)).ok).toBe(true);
    expect((await a.build('residential', site.x + 9, site.y + 1)).ok).toBe(true);
    for (let i = 0; i < 50 && !(await a.query(site.x + 15, site.y + 1)).powered; i++) await a.waitTicks(1);
  });

  it('before it: refused whatever the world knows, as if there were no such thing', async () => {
    const r0 = await plant(a);
    expect(r0.ok).toBe(false);
    expect(r0.toasts.map((t) => t.msg).join()).toBe('Unknown tool');
    await a.waitTicks(1);
    const n = a.toasts.length;
    a.sendRaw({ t: 'devScience', amount: FUSION });
    await a.toastAfter(n, /New research: Helium 3 mining!/, 20_000);
    await a.waitTicks(1);
    // (its research is news for them all the same, and says who can build one)
    for (const c of [a, b]) await c.toastAfter(0, /New research: Fusion power! Cities that have mined helium 3 on the Moon can now build/);
    const r = await plant(a);
    expect(r.ok).toBe(false);
    expect(r.toasts.map((t) => t.msg).join()).toBe('Unknown tool');
  });

  it('the first helium 3 unlocks it at once, for that city only', async () => {
    a.sendRaw({ t: 'devSpace', done: ['probe', 'crewed'] });
    m = await TestClient.connect('Digger on the Moon', { world: 'moon', earth: { id: a.id, token: a.token } });
    const n = m.toasts.length;
    m.send({ t: 'launch', manifest: { habitat: 1, solar: 5, water: 100, oxygen: 100, food: 100 }, crew: 4 });
    await m.toastAfter(n, /orbiting the Moon/, 15_000);
    await m.subscribe([[2, 1]]);
    m.send({ t: 'moonSite', cx: 2, cy: 1 });
    await m.toastAfter(n, /Touchdown/, 15_000);
    a.sendRaw({ t: 'devMoonCargo', cargo: { he3mine: 1, fuelcell: 1 } });
    await a.sync();
    // (all touching: the habitat 2..4 x 2..4, the fuel cells 5..7, solar below, the mine right of the cells)
    expect((await m.build('moon_habitat', ...T(3, 3))).ok).toBe(true);
    expect((await m.build('moon_fuelcell', ...T(6, 3))).ok).toBe(true);
    for (const x of [3, 5, 7]) expect((await m.build('moon_solar', ...T(x, 6))).ok).toBe(true);
    for (const x of [3, 5]) expect((await m.build('moon_solar', ...T(x, 8))).ok).toBe(true);
    // (a few hours at a time, till the sun is up there)
    for (let i = 0; i < 150 && !(await base()).life!.sunUp; i++) await moonSkip(6, true);
    expect((await m.build('moon_he3mine', ...T(9, 3))).ok).toBe(true);
    await a.waitTicks(1);
    expect(has(a, 'helium3'), 'a mine alone is not it').toBe(false);
    const mine = (await base()).life!.modules.find((x) => x.id === 'he3mine')!;
    m.send({ t: 'moonSwitch', x: mine.x, y: mine.y, workers: 3 });
    const before = { a: a.toasts.length, b: b.toasts.length };
    await m.sync();
    expect((await base()).life!.modules.find((x) => x.id === 'he3mine')).toMatchObject({ state: 'running', workers: 3 });
    await moonSkip(2);
    await a.toastAfter(before.a, /Your Moon base mined its first helium 3! You can build a fusion power plant now\./);
    await b.toastAfter(before.b, /mined helium 3 on the Moon/);
    await waitFor(() => has(a, 'helium3') || null, 'in the toolbar, on the same connection');
    expect(has(b, 'helium3'), 'the other city stays locked').toBe(false);
    expect(b.hasToast(/fusion power plant now/i)).toBe(false);
    expect((await plant(a)).ok).toBe(true);
    await moonSkip(2);
    await a.waitTicks(1);
    expect(
      a.toasts.filter((t) => /first helium 3/.test(t.msg)),
      'told once',
    ).toHaveLength(1);
  });

  it('a plant without fuel, or joined to nothing, is not fusion power', async () => {
    await a.waitTicks(3);
    expect(a.stats!.powerSources!.find((x) => x.kind === 'fusion')).toMatchObject({ count: 1, mw: 0 });
    expect(has(a, 'fusionpower')).toBe(false);
    a.sendRaw({ t: 'devHe3', kg: 5 });
    await waitFor(() => a.stats!.powerSources!.find((x) => x.kind === 'fusion')?.mw === FUSION_POWER || null, 'fuelled');
    await a.waitTicks(2);
    expect(has(a, 'fusionpower'), 'it powers no one').toBe(false);
    a.sendRaw({ t: 'devHe3', kg: 0 });
    await a.waitTicks(2);
    expect((await a.build('wire', site.x + 8, site.y + 3)).ok, 'joined to the homes').toBe(true);
    await a.waitTicks(2);
    expect(has(a, 'fusionpower'), 'joined, but no fuel').toBe(false);
  });

  it('powering the city is, also while its mayor is away; only mayors who have the plant too hear', async () => {
    const n = a.toasts.length;
    await configure({ cityFreezeMs: 1 }); // (a sends nothing more: its city freezes)
    try {
      a.sendRaw({ t: 'devHe3', kg: 5 });
      await waitFor(() => has(a, 'fusionpower') || null, 'the milestone');
      await a.toastAfter(n, /Your city runs on fusion power!/);
    } finally {
      await configure({ cityFreezeMs: 15 * 60_000 });
    }
    await b.sync();
    expect(b.hasToast(/powered its city with fusion/), 'not the other city').toBe(false);
  });

  it('both stay when the helium 3 runs out and the plant goes, and are won once', async () => {
    const n = a.toasts.length;
    a.sendRaw({ t: 'devHe3', kg: 0 });
    await a.waitTicks(2);
    a.sendRaw({ t: 'devHe3', kg: 5 });
    await a.waitTicks(2);
    a.sendRaw({ t: 'devHe3', kg: 0 });
    expect((await a.build('bulldozer', site.x + 4, site.y + 5)).ok).toBe(true);
    await a.waitTicks(3);
    expect(a.stats!.powerSources!.some((x) => x.kind === 'fusion')).toBe(false);
    expect(has(a, 'helium3') && has(a, 'fusionpower')).toBe(true);
    expect(a.hasToast(/runs on fusion|first helium 3/, n)).toBe(false);
    expect((await plant(a)).ok, 'and the plant can be built again').toBe(true);
  });
});

/** One city's base at work in a world of stubs, its helium 3 mine staffed; `science`: the world's research. */
function setup(science: number, over: Record<string, unknown> = {}) {
  const [W, HT, CX, CY] = [1024, 512, 3, 3];
  const { lat, lon } = tileToLonLat((CX + 0.5) * CHUNK, (CY + 0.5) * CHUNK, W, HT);
  const next = nextSunChange(lat, lon, Date.UTC(2027, 0, 10));
  const t0 = next.sunUp ? next.at : Date.UTC(2027, 0, 10);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'he3ms-')), 'moonbases.json');
  const players = new Players(new World(), new Places());
  players.science = science;
  const p = players.create('Digger');
  p.cityName = 'Testville';
  const other = players.create('Other');
  const mods: { kind: string; x: number; y: number }[] = [];
  let x = CX * CHUNK + 1;
  const y = CY * CHUNK + 1;
  for (const id of ['he3mine', 'solar', 'solar', 'solar', 'solar', 'habitat'] as ModuleId[]) {
    mods.push({ kind: moduleKind(id), x, y });
    x += MODULES[id].w;
  }
  const rec = {
    ...{ id: 'b1', ownerId: p.id, cityName: 'Testville', mayor: 'Digger', color: '#f00', cx: CX, cy: CY, missions: [], stock: {}, crew: 4 },
    stocks: { water: 500, oxygen: 100, hydrogen: 0, food: 500, he3: 0 },
    landers: [{ pad: '1,1', n: 2 }],
    switches: { [`${mods[0].x},${mods[0].y}`]: { on: true, night: true, workers: 3 } },
    lifeAt: t0,
    ...over,
  };
  fs.writeFileSync(file, JSON.stringify([rec]));
  const world = { buildings: { list: () => [] }, get: () => PWRBIT } as unknown as World;
  const moonWorld = { buildings: { list: () => mods, resized: () => [] }, get: () => 0, W, H: HT, CX: 16, CY: 8 } as unknown as World;
  const toasts: { to: string; msg: string }[] = [];
  const load = (): MoonBases => {
    const mb = new MoonBases(file, { world, players }, { world: moonWorld });
    mb.launches = { hasDone: () => true } as unknown as Launches;
    tickFlights(mb);
    mb.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => void toasts.push({ to: t.playerId, msg: t.msg }), science: () => {} };
    return mb;
  };
  return { load, players, p, other, toasts, t0 };
}
/** The mayors as the next server has them. */
function restarted(players: Players): Players {
  const again = new Players(new World(), new Places());
  again.load(JSON.parse(JSON.stringify(players.serialize())));
  return again;
}

describe('the helium 3 milestone', () => {
  it('comes with the first mined, told once; before Fusion power research its news doesn’t name the plant', () => {
    const { load, p, other, toasts, t0 } = setup(FUSION - 1);
    const mb = load();
    mb.tick(t0);
    expect(unlockedOf(p)).not.toContain('helium3');
    mb.tick(t0 + 6 * H);
    mb.tick(t0 + 12 * H);
    expect(mb.list().bases[0].he3Mined).toBeGreaterThan(0);
    expect(p.goods?.he3 ?? 0, 'none flown home yet').toBe(0);
    expect(p.stats.unlocked).toContain('helium3');
    expect(unlockedOf(other)).not.toContain('helium3');
    expect(toasts.filter((t) => /helium 3/.test(t.msg))).toEqual([
      { to: p.id, msg: '⚛ Your Moon base mined its first helium 3!' },
      { to: '*', msg: '⚛ Testville (Digger) mined helium 3 on the Moon' },
    ]);
  });

  it('stays after the base is lost, and after a restart', () => {
    const { load, players, p, t0 } = setup(FUSION);
    const mb = load();
    mb.tick(t0);
    mb.tick(t0 + 6 * H);
    mb.reset();
    const q = restarted(players).players.get(p.id)!;
    expect(q.goods?.he3 ?? 0).toBe(0);
    expect(unlockedOf(q)).toContain('helium3');
  });

  it('old saves: a city whose base has mined some has it, with no news', () => {
    for (const over of [{ he3Mined: 2 }, { he3Home: 1 }, { stocks: { water: 500, oxygen: 100, hydrogen: 0, food: 500, he3: 3 } }]) {
      const { load, p, toasts, t0 } = setup(FUSION, over);
      const mb = load();
      expect(p.stats.unlocked, JSON.stringify(over)).toContain('helium3');
      mb.tick(t0);
      mb.tick(t0 + 6 * H);
      expect(toasts.filter((t) => /helium 3/.test(t.msg))).toEqual([]);
    }
  });

  it('old saves: so has a city with helium 3 in stock or a fusion plant; one with neither stays locked', () => {
    const players = new Players(new World(), new Places());
    const make = (name: string, rec: Partial<PlayerRecord>): string => Object.assign(players.create(name), rec).id;
    const ids = { stock: make('Stock', { goods: { he3: 4 } }), plant: make('Plant', { grandfathered: ['fusion'] }), none: make('None', { goods: {} }) };
    const again = restarted(players);
    const has = (id: string): boolean => unlockedOf(again.players.get(id)!).includes('helium3');
    expect([has(ids.stock), has(ids.plant), has(ids.none)]).toEqual([true, true, false]);
  });

  it('a city that starts afresh has neither milestone, nor its old helium 3 to have them from', () => {
    const players = new Players(new World(), new Places());
    const p = Object.assign(players.create('Again'), { helium3: true, fusionPower: true, goods: { he3: 9 } });
    players.abandon(p);
    expect(unlockedOf(p)).toEqual([]);
    expect(unlockedOf(restarted(players).players.get(p.id)!)).toEqual([]);
  });

  it('fusion power is kept over a restart, and by a monument', () => {
    const players = new Players(new World(), new Places());
    const p = Object.assign(players.create('Keeper'), { helium3: true, fusionPower: true });
    expect(unlockedOf(restarted(players).players.get(p.id)!)).toEqual(expect.arrayContaining(['helium3', 'fusionpower']));
    expect(unlockedOf(players.makeMonument(p))).toEqual(expect.arrayContaining(['helium3', 'fusionpower']));
    expect(unlockedOf(p), 'the mayor starts over').toEqual([]);
  });
});
