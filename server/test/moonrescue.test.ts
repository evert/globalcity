// Rescues (moonbases.ts): a stranded crew's base gets a lander from another city, launched from the Earth with supplies
// or empty, or flown over from that city's own base.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CHUNK,
  FLIGHT_MS,
  HOP_MS,
  LAUNCH_COST,
  PWRBIT,
  copy,
  landersNow,
  moduleTool,
  nextSunChange,
  onPad,
  tileToLonLat,
  type Manifest,
  homeward,
  spotOn,
} from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { config } from '../src/config.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';

const H = 3_600_000;
/** the helper's plot, and the stranded base's */
const MINE = { cx: 2, cy: 1 },
  THEIRS = { cx: 3, cy: 1 };
const T = (b: { cx: number; cy: number }, dx: number, dy: number): [number, number] => [b.cx * CHUNK + dx, b.cy * CHUNK + dy];
const DAY_T = (() => {
  const { lat, lon } = tileToLonLat(THEIRS.cx * CHUNK, CHUNK * 1.5, 512, 256);
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at + 3 * 86_400_000;
})();
const LEFT = 40 * H;

const odds = config.bareCrashOdds;
afterEach(() => void (config.bareCrashOdds = odds));

/** A helper's base with `crew` and a lander on its pad, and another city's with `stranded` crew out of water and `pads`
 *  free pads. */
function setup({ stranded = 6, pads = 2, crew = 2, left = LEFT } = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rescue-')), 'moonbases.json');
  const city = (id: string, cityName: string) =>
    ({ id, name: `Mayor ${id}`, cityName, color: '#f00', funds: 50_000_000, stats: {}, chunks: ['0,0'], goods: { steel: 1000 } }) as unknown as PlayerRecord;
  const p = city('p1', 'Helpville'),
    q = city('p2', 'Farville');
  const full = { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 };
  const base = (o: PlayerRecord, at: object, more: object) => ({
    id: `b-${o.id}`,
    ownerId: o.id,
    cityName: o.cityName,
    mayor: o.name,
    color: '#f00',
    ...at,
    v: 1,
    launches: 1,
    lifeAt: DAY_T,
    ...more,
  });
  fs.writeFileSync(
    file,
    JSON.stringify([
      base(p, MINE, { stock: { pad: 1, habitat: 1, solar: 4 }, crew, stocks: full, landers: [{ pad: T(MINE, 20, 20).join(','), n: 1 }] }),
      base(q, THEIRS, {
        stock: { pad: 2, habitat: 1, solar: 4 },
        crew: stranded,
        stocks: { ...full, water: 0 },
        landers: [],
        emergency: { resource: 'water', since: DAY_T - (48 * H - left), until: DAY_T + left },
      }),
    ]),
  );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([p, q].map((o) => [o.id, o])), science: 1e12, dirty: false } as unknown as Players;
  const mb = new MoonBases(file, { world, players }, { world: new World(512, 256) });
  mb.launches = { hasDone: () => true, landed: () => true } as unknown as Launches;
  const toasts: { playerId: string; except?: string; msg: string }[] = [];
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => void toasts.push(t as never), science: () => {} };
  const build = (o: PlayerRecord, id: Parameters<typeof moduleTool>[0], at: [number, number]) =>
    expect(mb.build(o, moduleTool(id), ...at, DAY_T).ok, id).toBe(true);
  build(p, 'pad', T(MINE, 21, 21));
  build(p, 'habitat', T(MINE, 3, 3));
  for (const x of [3, 5, 7]) build(p, 'solar', T(MINE, x, 6));
  build(q, 'habitat', T(THEIRS, 3, 3));
  for (const x of [3, 5, 7]) build(q, 'solar', T(THEIRS, x, 6));
  for (let i = 0; i < pads; i++) build(q, 'pad', T(THEIRS, 21 + i * 10, 21));
  const at = { x: T(MINE, 20, 20)[0], y: T(MINE, 20, 20)[1] };
  const theirs = (now = DAY_T) => mb.mine(q, now)!;
  return { mb, p, q, at, toasts, theirs, id: 'b-p2', run: (t: number) => (mb.flights.tick(t), mb.tick(t)) };
}
const SPAN = (ms: number): number => Math.round(ms / config.missionSpeed);

describe('a rescue', () => {
  it('launched empty takes four of the stranded home, and the lander with them', () => {
    const { mb, p, id, theirs, run, toasts } = setup();
    const funds = p.funds;
    expect(mb.rescue(p, id, {}, DAY_T)).toBeNull();
    expect(p.funds).toBe(funds - LAUNCH_COST);
    const [f] = mb.flights.list();
    expect(f).toMatchObject({ ownerId: p.id, cityName: 'Helpville', rescue: true, bare: false, ...THEIRS });
    expect(theirs(), 'its pad is taken').toMatchObject({ launches: 1, padsFree: 1 });
    run(f.arriveAt + 1000);
    expect(theirs()).toMatchObject({ crew: 2, landers: 0, stranded: { resource: 'water' }, inFlight: [] });
    expect(theirs().homeward).toMatchObject([{ crew: 4, cityName: 'Farville' }]);
    expect(toasts.filter((t) => t.msg === copy.rescue.rescued('Helpville', 4, 'Farville'))).toMatchObject([{ playerId: '*', except: p.id }]);
    expect(toasts.some((t) => t.playerId === p.id && t.msg === copy.rescue.youRescued(4, 'Farville'))).toBe(true);
  });

  it('with what ran out gets the base running again, and its lander stays there', () => {
    const { mb, p, id, theirs, run, toasts } = setup();
    expect(mb.rescue(p, id, { water: 100 } as Manifest, DAY_T)).toBeNull();
    const at = mb.flights.list()[0].arriveAt + 1000;
    run(at);
    expect(theirs(at)).toMatchObject({ crew: 6, landers: 1, stranded: null });
    expect(toasts.some((t) => t.msg === copy.rescue.supplied('Helpville', 'Farville'))).toBe(true);
    expect(mb.mine(p, at)!.landers, 'the helper’s own base is as it was').toBe(1);
  });

  it('carries supplies only, to a stranded crew only, in time only', () => {
    const { mb, p, q, id } = setup();
    const funds = p.funds;
    expect(mb.rescue(p, id, { habitat: 1 }, DAY_T)).toBe(copy.rescue.suppliesOnly);
    expect(mb.rescue(p, id, { steel: 1 } as Manifest, DAY_T)).toBe(copy.rescue.suppliesOnly);
    expect(mb.rescue(p, 'b-p1', {}, DAY_T)).toBe(copy.rescue.noOneStranded);
    expect(mb.rescue(p, 'nope', {}, DAY_T)).toBe(copy.rescue.noOneStranded);
    expect(mb.rescue(q, id, {}, DAY_T)).toBe(copy.rescue.yourOwnBase);
    expect(p.funds).toBe(funds);
    const late = setup({ left: SPAN(FLIGHT_MS) - H });
    expect(late.mb.rescue(late.p, late.id, {}, DAY_T)).toBe(copy.rescue.tooLate);
    expect(late.mb.flights.list()).toEqual([]);
  });

  it('with no free pad comes down beside the base, and may crash', () => {
    for (const crash of [0, 1]) {
      config.bareCrashOdds = crash;
      const { mb, p, id, theirs, run, toasts } = setup({ pads: 0, stranded: 4 });
      expect(mb.rescue(p, id, {}, DAY_T)).toBeNull();
      const [f] = mb.flights.list();
      expect(f.bare).toBe(true);
      run(f.arriveAt + 1000);
      expect(theirs().crew).toBe(crash ? 4 : 0);
      expect(theirs().lost).toBe(0);
      expect(toasts.some((t) => t.playerId === p.id && t.msg === copy.rescue.youCrashed('Farville'))).toBe(!!crash);
    }
  });
});

describe('a hop', () => {
  it('flies a parked lander over: the helper’s pad is free, and it goes home with the crew', () => {
    const { mb, p, at, id, theirs, run } = setup({ stranded: 3 });
    const funds = p.funds;
    expect(mb.hop(p, id, at, DAY_T)).toBeNull();
    expect(p.funds, 'no launch to pay').toBe(funds);
    expect(mb.mine(p, DAY_T)).toMatchObject({ crew: 2, landers: 0, inFlight: [] });
    const [f] = mb.flights.list();
    expect(f).toMatchObject({ rescue: true, from: { on: 'moon', at: onPad(at) }, launchAt: DAY_T, arriveAt: DAY_T + SPAN(HOP_MS) });
    // (the Moon's map shows it lift off, then come down there)
    expect(landersNow([f], DAY_T + 1000)).toMatchObject([{ ...onPad(at), up: true }]);
    expect(landersNow([f], (f.launchAt + f.arriveAt) / 2)).toEqual([]);
    expect(landersNow([f], f.arriveAt - 1000)).toMatchObject([spotOn(f.to, 'moon')!]);
    run(f.arriveAt + 1000);
    expect(theirs()).toMatchObject({ crew: 0, stranded: null, lost: 0, landers: 0 });
    expect(theirs().homeward).toMatchObject([{ crew: 3 }]);
    expect(mb.mine(p, f.arriveAt + 1000)!.homeward).toEqual([]);
  });

  it('only from a lander parked there, no crew living in it, to a stranded crew', () => {
    const { mb, p, q, at, id } = setup();
    expect(mb.hop(p, id, { x: at.x + 9, y: at.y }, DAY_T)).toBe(copy.moonEvents.sendHome.noLanderYourBaseThere);
    expect(mb.hop(p, 'b-p1', at, DAY_T)).toBe(copy.rescue.noOneStranded);
    expect(mb.hop(q, id, at, DAY_T)).toBe(copy.moonEvents.sendHome.yourBaseHasNoLander);
    const full = setup({ crew: 12 });
    expect(full.mb.hop(full.p, id, full.at, DAY_T)).toBe(copy.moonEvents.scrapLander.crewLiveInIt(2));
    expect(full.mb.flights.list()).toEqual([]);
  });

  it('keeps its hour when the server starts again', () => {
    const { mb, p, at, id } = setup();
    expect(mb.hop(p, id, at, DAY_T)).toBeNull();
    const was = mb.flights.list()[0].arriveAt;
    (mb.flights as unknown as { retime(): void }).retime();
    expect(mb.flights.list()[0].arriveAt).toBe(was);
  });

  it('with no free pad when it left lands on one placed while it flies', () => {
    config.bareCrashOdds = 1;
    const { mb, p, q, id, theirs, run } = setup({ pads: 0, stranded: 4 });
    expect(mb.rescue(p, id, {}, DAY_T)).toBeNull();
    expect(mb.mine(q, DAY_T)!.inFlight[0].bare).toBe(true);
    // (its stock has pads: unpacked by the crew)
    expect(mb.build(q, moduleTool('pad'), ...T(THEIRS, 21, 21), DAY_T).ok).toBe(true);
    run(DAY_T + 1000);
    const [f] = mb.flights.list();
    expect(f.bare).toBe(false);
    expect(theirs().padsFree).toBe(0);
    run(f.arriveAt + 1000);
    expect(theirs(f.arriveAt + 1000)).toMatchObject({ crew: 0, lost: 0 });
  });

  it('counts as a launch once it reaches the Moon, landed or crashed; a hop and the flight home don’t', () => {
    for (const crash of [0, 1]) {
      config.bareCrashOdds = crash;
      const { mb, p, id, at, run } = setup({ pads: 0, stranded: 4 });
      const there: string[] = [];
      mb.landerThere = (o) => void there.push(o);
      // (its base's one launch, from before)
      expect(mb.landersThere().get(p.id)).toBe(1);
      expect(mb.rescue(p, id, {}, DAY_T)).toBeNull();
      const [f] = mb.flights.list();
      run(DAY_T + 1000);
      expect(there).toEqual([]);
      run(f.arriveAt + 1000);
      expect(there).toEqual([p.id]);
      // (its crew home on it, unless it crashed)
      const home = mb.flights.list()[0];
      expect(!!home && homeward(home)).toBe(!crash);
      if (home) run(home.arriveAt + 1000);
      expect(there).toEqual([p.id]);
      if (!crash) continue;
      expect(mb.hop(p, id, at, f.arriveAt + 2000)).toBeNull();
      run(mb.flights.list()[0].arriveAt + 1000);
      expect(there).toEqual([p.id]);
    }
  });
});

describe('a base with no room left', () => {
  /** Solar arrays all over plot `at`. */
  const fill = (mb: MoonBases, o: PlayerRecord, at: { cx: number; cy: number }) => {
    const b = [...(mb as unknown as { bases: Map<string, { ownerId: string; stock: Record<string, number> }> }).bases.values()].find(
      (q) => q.ownerId === o.id,
    )!;
    b.stock.solar = 1000;
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) mb.build(o, moduleTool('solar'), ...T(at, x, y), DAY_T);
    b.stock = {};
  };

  it('has any lander of its own crash, and what it comes down on destroyed', () => {
    config.bareCrashOdds = 0;
    const { mb, p, run, toasts } = setup();
    expect(mb.mine(p, DAY_T)!.noRoom).toBeUndefined();
    fill(mb, p, MINE);
    expect(mb.mine(p, DAY_T)!.noRoom).toBe(true);
    const before = mb.mine(p, DAY_T)!;
    expect(mb.launch(p, { water: 100 }, 0, DAY_T)).toBeNull();
    const [f] = mb.flights.list();
    expect(f.bare).toBe(true);
    // (where it comes down, for the map: on the building in the middle)
    const down = spotOn(f.to, 'moon')!;
    const under = before.life!.modules.find((m) => m.x === down.x && m.y === down.y)!;
    expect(under.id).toBe('solar');
    run(f.arriveAt + 1000);
    const after = mb.mine(p, f.arriveAt + 1000)!;
    expect(after).toMatchObject({ landers: 1, crew: before.crew, inFlight: [] });
    expect(after.life!.modules.filter((m) => m.id === 'solar').length).toBe(before.life!.modules.filter((m) => m.id === 'solar').length - 1);
    expect(after.life!.modules.some((m) => m.x === under.x && m.y === under.y)).toBe(false);
    expect(after.stock.solar ?? 0, 'gone, not taken up').toBe(0);
    expect(toasts.filter((t) => t.playerId === p.id && t.msg.includes('💥'))).toHaveLength(1);
  });

  it('loses a pad with the lander parked on it, when that is what it comes down on', () => {
    config.bareCrashOdds = 0;
    const { mb, p, run } = setup();
    const m = mb as unknown as { underLander: (b: unknown) => unknown; placed: (b: unknown) => { id: string; x: number; y: number }[]; full: () => boolean };
    // (as if the pad were in the middle of a full plot)
    m.full = () => true;
    m.underLander = (b) => {
      const hit = m.placed(b).find((q) => q.id === 'pad');
      return hit ? { hit, x: hit.x, y: hit.y } : null;
    };
    expect(mb.launch(p, { water: 100 }, 0, DAY_T)).toBeNull();
    const at = mb.flights.list()[0].arriveAt + 1000;
    run(at);
    expect(mb.mine(p, at)).toMatchObject({ landers: 0, life: { pads: 0 } });
  });

  it('gets no rescue; one already on its way crashes and leaves its buildings be', () => {
    config.bareCrashOdds = 0;
    const { mb, p, q, id, at, theirs, run } = setup({ pads: 0, stranded: 4 });
    expect(mb.rescue(p, id, {}, DAY_T)).toBeNull();
    const [f] = mb.flights.list();
    fill(mb, q, THEIRS);
    expect(mb.list().bases.find((b) => b.id === id)!.noRoom).toBe(true);
    const n = theirs().life!.modules.length;
    run(f.arriveAt + 1000);
    const t = f.arriveAt + 1000;
    expect(theirs(t)).toMatchObject({ crew: 4, landers: 0 });
    expect(theirs(t).life!.modules).toHaveLength(n);
    expect(mb.rescue(p, id, {}, t)).toBe(copy.rescue.noRoom);
    expect(mb.hop(p, id, at, t)).toBe(copy.rescue.noRoom);
  });
});
