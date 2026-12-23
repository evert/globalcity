// Moon bases (lunar.ts, moonbases.ts): once the world has researched Space missions, a city with a powered spaceport
// launches a lander; it reaches lunar orbit (here a hundred thousand times faster than Apollo 11) and waits there till
// its mayor picks a plot on the Moon's page, where it touches down, and what it carried is placed on the plot by hand. The core base wins the Moon base
// milestone, which unlocks the Moon rock museum on the Earth. Its crew lives on the real clock (here skipped ahead with
// devMoon): when something runs out they fly home on the parked landers, and any left over wait for rescue.
import { describe, it, expect, beforeAll } from 'vitest';
import {
  CHUNK,
  DOSE_IN,
  DOSE_OUT,
  FIRST_LANDING_SCIENCE,
  LAUNCH_COST,
  MISSIONS,
  MODULES,
  TECHS,
  MOON_TECH,
  copy,
  techById,
  type MyMoonBase,
  type ServerMsg,
} from '@globalcity/shared';
import { ANY, TestClient, resetServer, configure, waitFor, settle, moonSkip, moonFlare, textRe, textReWith } from './support/client.ts';
import { at } from './support/fixture.ts';

type Mine = Extract<ServerMsg, { t: 'myMoonBase' }>;
type Toast = Extract<ServerMsg, { t: 'toast' }>;
const lastMine = (c: TestClient): Mine | undefined => [...c.log].reverse().find((m): m is Mine => m.t === 'myMoonBase');
/** Wait until an async check holds (waitFor's checks are synchronous). */
async function until(check: () => Promise<boolean>, label: string, ms = 15_000): Promise<void> {
  const t0 = Date.now();
  while (!(await check())) {
    if (Date.now() - t0 > ms) throw new Error(`timed out after ${ms} ms waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}
/** ask for my base and wait for the answer */
async function mine(c: TestClient): Promise<Mine> {
  // (what the server sent before has arrived first: with compression a push from before a devMoon on another socket
  // could come after it)
  await c.sync();
  const n = c.log.length;
  c.send({ t: 'moonBase' });
  return waitFor(() => c.log.slice(n).find((m): m is Mine => m.t === 'myMoonBase'), 'myMoonBase');
}

describe('a Moon base', () => {
  let a: TestClient, m: TestClient, site: { cx: number; cy: number; x: number; y: number };
  const creds = () => ({ id: a.welcome!.player.id, token: a.welcome!.player.token });
  /** the base's plot on the Moon, and a tile in it */
  const PX = 2,
    PY = 1,
    T = (dx: number, dy: number): [number, number] => [PX * CHUNK + dx, PY * CHUNK + dy];

  beforeAll(async () => {
    await resetServer({ missionSpeed: 100_000, bareCrashOdds: 0 });
    a = await TestClient.connect('Astronaut');
    site = await settle(a, [at('inland')], 13, 9);
    a.sendRaw({ t: 'devFunds', amount: 10_000_000 });
    a.sendRaw({ t: 'devPlace', tool: 'spaceport', x: site.x + 1, y: site.y + 1 });
    await a.sync();
    expect((await a.build('coal', site.x + 10, site.y + 1)).ok, 'a coal plant beside it').toBe(true);
    await until(async () => (await a.query(site.x + 1, site.y + 1)).powered, 'the spaceport has power');
  });

  it('needs the research first', async () => {
    expect((await mine(a)).cantLaunch).toMatch(/researched space missions/);
    a.sendRaw({ t: 'devScience', amount: TECHS.find((t) => t.id === MOON_TECH)!.cost });
    await until(async () => /First fly the crewed orbit/.test((await mine(a)).cantLaunch ?? ''), 'crewed orbit first');
    a.sendRaw({ t: 'devSpace', done: ['probe', 'crewed'] });
    // no research of its own (the Moon base research went Dec 15): the crewed orbit is enough
    await until(async () => (await mine(a)).cantLaunch === null, 'ready to launch');
    expect((await mine(a)).space?.research).toEqual({ weather: 'Weather satellites', comms: 'Communications satellites' });
    a.sendRaw({ t: 'devScience', amount: techById('commsat')!.cost - techById(MOON_TECH)!.cost });
    await until(async () => !(await mine(a)).space?.research?.comms, 'the satellites researched');
    expect((await mine(a)).space?.research ?? {}).toEqual({});
  });

  it('the Moon’s page knows the Earth mayor, who launches from it', async () => {
    m = await TestClient.connect('Astronaut on the Moon', { world: 'moon', earth: creds() });
    expect(m.welcome!.visitor).toBe(true);
    expect(m.welcome!.player.id, 'the Earth mayor').toBe(a.welcome!.player.id);
    expect(m.welcome!.player.token).toBe('');
    await waitFor(() => lastMine(m), 'my base, with the welcome');
    expect(lastMine(m)).toMatchObject({ base: null, cantLaunch: null });

    const refused = async (msg: object, re: RegExp): Promise<void> => {
      const n = m.toasts.length;
      m.sendRaw({ t: 'launch', ...msg });
      await m.toastAfter(n, re);
    };
    await refused({ manifest: { control: 1 } }, /control can't be packed/); // (disabled till it does something)
    await refused({ manifest: { solar: 21 } }, /Too heavy/);
    await refused({ manifest: { canister: 1 } }, /can't be packed/);
    await refused({ manifest: { lander: 2 } }, /Too heavy/);
    await refused({ manifest: { solar: 1 }, crew: 2 }, /needs a habitat/);
    await refused({ manifest: { habitat: 1 }, crew: 5 }, /seats 4/);
    await refused({ manifest: { habitat: 1, solar: 3 } }, /first lander needs a crew/);
    // (no ice found yet: the rover finds it, rover.test.ts)
    await refused({ manifest: { habitat: 1, icemine: 1 }, crew: 1 }, /Find ice first: send out a rover/);

    // no plot before there is a lander at the Moon
    const k = m.toasts.length;
    m.send({ t: 'moonSite', cx: PX, cy: PY });
    await m.toastAfter(k, /no lander on its way/);

    // launched from the Earth's page, with no plot yet: a starter base and its crew (26.5 t)
    const funds = a.stats!.funds;
    const na = a.toasts.length;
    a.send({ t: 'launch', manifest: { habitat: 1, fuelcell: 1, garage: 1, solar: 3, pad: 1, water: 100, oxygen: 100, food: 100 }, crew: 4 });
    await a.toastAfter(na, /Liftoff/);
    // (a click on its news follows it, from its spaceport)
    const lift = [...a.log].reverse().find((x): x is Toast => x.t === 'toast' && /Liftoff/.test(x.msg));
    expect(lift).toMatchObject({ open: { flight: expect.any(String) }, place: { world: 'earth' } });
    await waitFor(() => a.stats!.funds <= funds - LAUNCH_COST, 'the launch is paid for');
    const b = (await mine(m)).base as MyMoonBase;
    expect(b).toMatchObject({ cx: null, cy: null, launches: 1, life: null });
    expect(b.inFlight[0]).toMatchObject({ crew: 4 });
    expect(b.inFlight[0].arriveAt).toBeGreaterThan(Date.now());
    expect((await mine(m)).cantLaunch, 'not till the first has landed').toMatch(/first lander has to land/);
    expect(m.welcome!.claims).toEqual([]);
  });

  it('waits in lunar orbit for a plot, then touches down there with its crew: the lander on it, the load waiting', async () => {
    const k = m.toasts.length;
    m.send({ t: 'moonSite', cx: PX, cy: PY });
    await m.toastAfter(k, /isn’t at the Moon yet/);
    await m.toastAfter(0, /orbiting the Moon/, 15_000);
    await new Promise((r) => setTimeout(r, 2000)); // (past its landing time: it waits)
    expect((await mine(m)).base?.inFlight, 'still in orbit').toHaveLength(1);
    await m.subscribe([[PX, PY]]);
    const sci = a.stats!.science ?? 0;
    m.send({ t: 'moonSite', cx: PX, cy: PY });
    await m.toastAfter(0, /Touchdown/, 15_000);
    // (a click on it goes to where it came down, on the Moon)
    const down = [...m.log].reverse().find((x): x is Toast => x.t === 'toast' && /Touchdown/.test(x.msg));
    expect(down?.place).toMatchObject({ world: 'moon' });
    expect(Math.floor(down!.place!.x / CHUNK), 'on its plot').toBe(PX);
    // (the city's first Moon landing: more science than the landers after it)
    expect(m.toastText(0)).toMatch(/\+150,000 science for the world's research/);
    await waitFor(() => (a.stats!.science ?? 0) >= sci + MISSIONS.lander.science + FIRST_LANDING_SCIENCE, 'the lander’s science, credited to its mayor');
    await waitFor(() => m.log.some((x) => x.t === 'claims' && x.claims.some((c) => c.cx === PX && c.cy === PY)), 'its plot shows on the Moon');
    const b = (await mine(m)).base!;
    expect(b).toMatchObject({ cx: PX, cy: PY, crew: 4, inFlight: [] });
    expect(b.stock).toEqual({ habitat: 1, fuelcell: 1, garage: 1, solar: 3, pad: 1 });
    expect(b.ice, 'no ice found yet').toBeUndefined();
    // (as if its rover had found ice and an ice mine had landed: rover.test.ts)
    a.sendRaw({ t: 'devMoonCargo', cargo: { icemine: 1 } });
    await until(async () => (await mine(m)).base!.stock.icemine === 1, 'the ice mine landed');
    expect((await mine(m)).base!.ice).toEqual({ at: 0 });
    expect(b.life).toMatchObject({ crew: 4, landers: 1, pads: 0, padsFree: 0 });
    expect(b.life!.stocks.oxygen, 'just the cargo').toBeCloseTo(100, 5);
    expect(m.log.some((x) => x.t === 'building' && x.op === 'add' && x.b.kind === 'moon_lander')).toBe(true);
    expect((await mine(m)).cantLaunch, 'a pad in stock: place it first').toMatch(/Place your landing pad first/);
  });

  it('places the modules on its plot only, from what landed; then they run', async () => {
    expect((await m.build('moon_dish', ...T(20, 4))).toasts.map((t) => t.msg).join(), 'none landed').toMatch(/No radio dish/);
    expect((await m.build('moon_habitat', ...T(-3, 4))).ok, 'outside the plot').toBe(false);
    expect((await m.build('road', ...T(4, 4))).ok, 'a road').toBe(false);
    // (all touching: they share power. Habitat 2..4 x 2..4, fuel cells 5..7 x 2..3, ice mine 8..12 x 2..6, solar below)
    // (as on the Earth, it goes down before its power: with the crew there, it just doesn't work yet)
    const hab = await m.build('moon_habitat', ...T(3, 3));
    expect(hab.ok, 'nothing to power it yet, but placed').toBe(true);
    expect(hab.toasts.map((t) => t.msg).join()).toMatch(/Not powered yet\. Link it to a solar array/);
    const unlit = (await mine(m)).base!;
    expect(unlit.life!.modules.find((x) => x.id === 'habitat')).toMatchObject({ state: 'dark' });
    expect(unlit.life, 'it houses no one: they live in the lander, and nothing runs out for it').toMatchObject({ crew: 4, room: 0, inLander: 4 });
    expect(unlit.life!.runsOut?.resource).not.toBe('power');
    expect(unlit.stranded).toBeNull();
    for (const x of [3, 5, 7]) expect((await m.build('moon_solar', ...T(x, 6))).ok).toBe(true);
    expect((await m.build('moon_fuelcell', ...T(6, 3))).ok).toBe(true);
    expect((await m.build('moon_icemine', ...T(9, 3))).ok).toBe(true);
    // (the garage out of the way, its rover parked: no power there)
    expect((await m.build('moon_garage', ...T(40, 40))).ok).toBe(true);
    expect((await m.build('moon_habitat', ...T(20, 20))).ok, 'just the one landed').toBe(false);
    expect((await m.build('moon_pad', ...T(20, 3))).ok).toBe(true);
    const b = (await mine(m)).base!;
    expect(b.stock).toEqual({});
    expect(b.life).toMatchObject({ pads: 1, padsFree: 1 });
    // (by night, with no one in the fuel cell plant yet, it's shut down for power: it houses no one then)
    const state = b.life!.modules.find((x) => x.id === 'habitat')!.state;
    expect(state).toMatch(/^(running|shed)$/);
    expect(b.life!.room).toBe(state === 'running' ? 10 : 0);
    // (and the crew lives in the lander till it has power: whatever the time of day, it has somewhere to live)
    expect(b.life).toMatchObject(state === 'running' ? { housed: 4, inLander: 0 } : { housed: 0, inLander: 4 });
    expect(b.stranded).toBeNull();
    expect((await mine(m)).cantLaunch).toBeNull();
  });

  it('takes a module back up, but not the lander', async () => {
    expect((await m.build('bulldozer', ...T(7, 6))).ok).toBe(true);
    expect((await mine(m)).base!.stock).toEqual({ solar: 1 });
    expect((await m.build('moon_solar', ...T(7, 6))).ok).toBe(true);
    expect((await m.build('bulldozer', ...T(32, 32))).toasts.map((t) => t.msg).join()).toMatch(/lander can’t be moved/);
    expect((await m.build('bulldozer', ...T(60, 60))).toasts.map((t) => t.msg).join()).toMatch(/Nothing to pick up here/);
  });

  it('a stranger on the Moon can’t build there', async () => {
    const v = await TestClient.connect('Tourist', { world: 'moon' });
    v.sendRaw({ t: 'build', tool: 'moon_solar', x: T(20, 20)[0], y: T(20, 20)[1], seq: 1 });
    await v.sync();
    expect(v.built).toEqual([]);
    expect((await v.query(...T(32, 32))).name, 'but can look').toMatch(/lander/i);
  });

  it('a resupply lands on the pad and stays there; supplies go into the stocks; the core base is the milestone', async () => {
    a.sendRaw({ t: 'devFunds', amount: 100_000_000 });
    await a.sync();
    const { food, hydrogen } = (await mine(m)).base!.life!.stocks;
    const n = m.toasts.length;
    // (hydrogen comes out of the city's stock, which has too little; food is free on the Earth)
    a.sendRaw({ t: 'devHe3', good: 'hydrogen', kg: 60 });
    await a.sync();
    m.send({ t: 'launch', manifest: { food: 100, hydrogen: 100, lab: 1, hydroponics: 1 } });
    await m.toastAfter(n, textRe(copy.market.notInStock));
    a.sendRaw({ t: 'devHe3', good: 'hydrogen', kg: 150 });
    await a.sync();
    const n2 = m.toasts.length;
    m.send({ t: 'launch', manifest: { food: 100, hydrogen: 100, lab: 1, hydroponics: 1 } });
    await m.toastAfter(n2, /Liftoff/);
    await waitFor(() => a.stats?.made?.hydrogen?.t === 50, 'the hydrogen out of the city’s stock');
    expect((await mine(m)).base!.life!.padsFree, 'the pad is taken').toBe(0);
    expect((await m.build('bulldozer', ...T(21, 4))).toasts.map((t) => t.msg).join(), 'a pad a lander is coming to').toMatch(
      /A lander is coming in to this pad/,
    );
    await m.toastAfter(n, /Touchdown/, 15_000);
    const b = (await mine(m)).base!;
    expect(b).toMatchObject({ launches: 2, stock: { lab: 1, hydroponics: 1 } });
    expect(b.life).toMatchObject({ landers: 2, padsFree: 0 });
    expect(b.life!.stocks.food).toBeGreaterThan(food + 90); // (100 kg, the most a lander carries)
    expect(b.life!.stocks.hydrogen, '100 kg of hydrogen').toBeGreaterThan(hydrogen + 90);
    expect((await mine(m)).cantLaunch, 'its one pad taken: no lander can fly').toMatch(/Every landing pad is taken/);
    expect((await m.build('moon_lab', ...T(3, 8))).ok).toBe(true);
    expect((await mine(m)).base!.complete, 'not yet').toBeFalsy();
    const nm = m.toasts.length;
    expect((await m.build('moon_hydroponics', ...T(9, 8))).ok).toBe(true);
    await m.toastAfter(nm, /Your Moon base is complete!/);
    await waitFor(() => a.stats?.unlocked?.includes('moonbase'), 'the city has it');
  });

  it('power reaches a module apart from the base only by cable, laid from what landed', async () => {
    a.sendRaw({ t: 'devMoonCargo', cargo: { dish: 1, cable: 6 } }); // (as if landed: a launch would add a lander)
    await until(async () => (await mine(m)).base!.stock.cable === 6, 'the cable landed');
    // the dish 15..17 x 12..14, apart; the ice mine ends at 12,4: cable from 13,4 along to 16 and down to 11
    expect((await m.build('moon_dish', ...T(16, 13))).ok).toBe(true);
    const dish = () => mine(m).then((r) => r.base!.life!.modules.find((x) => x.id === 'dish')!);
    expect((await dish()).state, 'nothing linked to it').toBe('dark');
    expect((await m.build('wire', ...T(16, 13))).ok, 'not on a module').toBe(false);
    const run: [number, number][] = [
      [13, 4],
      [14, 4],
      [15, 4],
      [16, 4],
      [16, 5],
    ];
    for (const t of run) expect((await m.build('wire', ...T(...t))).ok).toBe(true);
    expect((await dish()).state, 'not there yet').toBe('dark');
    expect((await m.build('wire', ...T(16, 6))).ok).toBe(true);
    expect((await m.build('wire', ...T(16, 7))).toasts.map((t) => t.msg).join(), 'all 6 laid').toMatch(/No power line left/);
    // 16,6 to 16,11 is still apart: lift the last piece and lay it where it closes the gap? no: bring the dish up
    expect((await m.build('bulldozer', ...T(16, 13))).ok).toBe(true);
    expect((await m.build('moon_dish', ...T(16, 8))).ok, 'right below the cable').toBe(true);
    expect((await dish()).state).not.toBe('dark');
    expect((await m.build('bulldozer', ...T(14, 4))).ok, 'taken up').toBe(true);
    expect((await mine(m)).base!.stock.cable).toBe(1);
    expect((await dish()).state, 'cut off').toBe('dark');
    expect((await m.build('wire', ...T(14, 4))).ok).toBe(true);
  });

  it('switches modules and the habitat, but not the fuel cell plant', async () => {
    const lab = (await mine(m)).base!.life!.modules.find((x) => x.id === 'lab')!;
    expect(lab, 'at night too, till switched').toMatchObject({ on: true, night: true });
    m.send({ t: 'moonSwitch', x: lab.x, y: lab.y, night: false });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'lab')?.night === false, 'the lab is off at night');
    m.send({ t: 'moonSwitch', x: lab.x, y: lab.y, night: true });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'lab')?.night, 'the lab runs at night');
    m.send({ t: 'moonSwitch', x: lab.x, y: lab.y, on: false });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'lab')?.state === 'off', 'the lab is off');
    const hab = (await mine(m)).base!.life!.modules.find((x) => x.id === 'habitat')!;
    const habNow = () => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'habitat');
    m.send({ t: 'moonSwitch', x: hab.x, y: hab.y, on: false }); // (the lander seats its 4)
    await waitFor(() => habNow()?.state === 'off' && lastMine(m)!.base!.life!.inLander === 4, 'the habitat is off, its crew in the lander');
    m.send({ t: 'moonSwitch', x: hab.x, y: hab.y, on: true });
    await waitFor(() => habNow()?.on, 'the habitat is on again');
    const fc = (await mine(m)).base!.life!.modules.find((x) => x.id === 'fuelcell')!;
    const n = m.toasts.length;
    m.send({ t: 'moonSwitch', x: fc.x, y: fc.y, on: false });
    await m.toastAfter(n, textReWith(copy.moonEvents.switch.cantBeSwitchedOff(MODULES.fuelcell.name.toLowerCase())));
    m.send({ t: 'moonSwitch', x: lab.x, y: lab.y, on: true });
  });

  it('sets a fuel cell plant’s mode: auto, make hydrogen or make power', async () => {
    const plant = () => mine(m).then((r) => r.base!.life!.modules.find((x) => x.id === 'fuelcell')!);
    const fc = await plant();
    expect(fc.mode, 'auto to begin with').toBe('auto');
    expect((await mine(m)).base!.life!.modules.find((x) => x.id === 'lab')!.mode, 'only a plant has one').toBeUndefined();
    m.send({ t: 'moonSwitch', x: fc.x, y: fc.y, mode: 'hydrogen' });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'fuelcell')?.mode === 'hydrogen' || null, 'make hydrogen');
    m.send({ t: 'moonSwitch', x: fc.x, y: fc.y, mode: 'power' });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'fuelcell')?.mode === 'power' || null, 'make power');
    const lab = (await mine(m)).base!.life!.modules.find((x) => x.id === 'lab')!;
    const n = m.toasts.length;
    m.send({ t: 'moonSwitch', x: lab.x, y: lab.y, mode: 'power' });
    await m.toastAfter(n, /research lab has no modes/);
    m.sendRaw({ t: 'moonSwitch', x: fc.x, y: fc.y, mode: 'turbo' });
    await m.sync();
    expect((await plant()).mode, 'not a mode: dropped').toBe('power');
    m.send({ t: 'moonSwitch', x: fc.x, y: fc.y, mode: 'auto' });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'fuelcell')?.mode === 'auto' || null, 'back to auto');
  });

  it('puts the crew to work where the mayor says, no more jobs than workers', async () => {
    // (whatever the time of day there: full tanks, so the fuel cell plant can carry the habitat through a night)
    await moonSkip(0, true);
    const mods = (await mine(m)).base!.life!.modules;
    const at = (id: string) => mods.find((x) => x.id === id)!;
    // (no one has work yet; by night, with no one in the fuel cell plant, the habitat is dark and they're in the
    // lander: none can work, but the plant can get its worker, which gives the habitat power)
    const life = (await mine(m)).base!.life!;
    expect(life).toMatchObject({ crew: 4, free: life.housed, idle: life.housed });
    expect(life.housed === 4 || life.modules.find((x) => x.id === 'fuelcell')!.hire).toBe(true);
    expect(at('lab').state, 'nobody works there yet').toBe('unstaffed');
    const n = m.toasts.length;
    m.send({ t: 'moonSwitch', x: at('fuelcell').x, y: at('fuelcell').y, workers: 2 });
    await m.toastAfter(n, /takes one worker/);
    m.send({ t: 'moonSwitch', x: at('fuelcell').x, y: at('fuelcell').y, workers: 1 });
    m.send({ t: 'moonSwitch', x: at('icemine').x, y: at('icemine').y, workers: 3 });
    m.send({ t: 'moonSwitch', x: at('lab').x, y: at('lab').y, workers: 1 });
    await m.toastAfter(n, /Everyone has a job: take someone off another module first/);
    // (taking one off always works; then there's room for another)
    m.send({ t: 'moonSwitch', x: at('icemine').x, y: at('icemine').y, workers: 1 });
    m.send({ t: 'moonSwitch', x: at('lab').x, y: at('lab').y, workers: 2 });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'lab')?.workers === 2 || null, 'the lab has its workers');
    expect((await mine(m)).base!.life).toMatchObject({ housed: 4, idle: 0, free: 0 });
    // (one in the ice mine: one runs it)
    const ice = (await mine(m)).base!.life!.modules.find((x) => x.id === 'icemine')!;
    expect(ice).toMatchObject({ workers: 1 });
    m.send({ t: 'moonSwitch', x: ice.x, y: ice.y, workers: 4 });
    await m.toastAfter(n, /takes up to 3 workers/);
  });

  it('everyone on the Moon sees which modules stand still, as its panel has them', async () => {
    const v = await TestClient.connect('Neighbour', { world: 'moon' });
    const seen = () =>
      [...v.log]
        .reverse()
        .find((x): x is Extract<ServerMsg, { t: 'moonBases' }> => x.t === 'moonBases')
        ?.bases.find((b) => b.ownerId === a.welcome!.player.id);
    const still = async () =>
      (await mine(m)).base!.life!.modules.filter((x) => x.state !== 'running' && (MODULES[x.id].kw || MODULES[x.id].workers)).map((x) => [x.x, x.y]);
    await waitFor(() => seen(), 'the bases, with the welcome');
    const ice = (await mine(m)).base!.life!.modules.find((x) => x.id === 'icemine')!;
    const iceStill = () => !!seen()?.stopped?.some(([x, y]) => x === ice.x && y === ice.y);
    expect(seen()!.stopped ?? []).toEqual(await still());
    expect(iceStill()).toBe(ice.state !== 'running');
    m.send({ t: 'moonSwitch', x: ice.x, y: ice.y, on: false });
    await waitFor(() => iceStill(), 'the ice mine stands still for the neighbour too');
    expect(seen()!.stopped).toEqual(await still());
    m.send({ t: 'moonSwitch', x: ice.x, y: ice.y, on: true });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'icemine')?.on, 'the ice mine is on again');
    await waitFor(() => iceStill() === (lastMine(m)!.base!.life!.modules.find((x) => x.id === 'icemine')!.state !== 'running') || null, 'as its panel has it');
  });

  it('everyone on the Moon sees what its hydrogen plant makes, as its own page does', async () => {
    const v = await TestClient.connect('Plant watcher', { world: 'moon' });
    const seen = () =>
      [...v.log]
        .reverse()
        .find((x): x is Extract<ServerMsg, { t: 'moonBases' }> => x.t === 'moonBases')
        ?.bases.find((b) => b.ownerId === a.welcome!.player.id);
    await waitFor(() => seen(), 'the bases, with the welcome');
    const base = (await mine(m)).base!,
      fc = base.life!.modules.find((x) => x.id === 'fuelcell')!,
      { fuelCell, split } = base.life!.power;
    const want = fc.state !== 'running' ? null : fuelCell > 1e-6 ? 'power' : split > 1e-6 ? 'hydrogen' : null;
    expect(base.making ?? []).toEqual(want ? [[fc.x, fc.y, want]] : []);
    expect(seen()!.making).toEqual(base.making);
  });

  it('sends a lander home to free its pad: it flies home, and splashes down', async () => {
    const n = m.toasts.length;
    m.send({ t: 'moonSendHome', crew: 0 });
    await m.toastAfter(n, /lifted off for the Earth/);
    const b = (await mine(m)).base!;
    expect(b.life).toMatchObject({ landers: 1, padsFree: 1, crew: 4 });
    expect(b.homeward).toMatchObject([{ home: true, crew: 0, n: 2 }]);
    const pub = await waitFor(() => [...m.log].reverse().find((x) => x.t === 'moonBases' && x.flights.some((y) => y.home)), 'in the public list');
    expect(pub.t === 'moonBases' && pub.flights.find((y) => y.home)?.arriveAt).toBeGreaterThan(Date.now());
    await until(async () => (await mine(m)).base!.homeward.length === 0, 'splashdown');
  });

  it('lives on the real clock, and its lab does science', async () => {
    // (whatever the time of day there: full tanks carry it through a night)
    await moonSkip(0, true);
    // four crew (put to work above): the fuel cell plant, the ice mine and the lab (two); the hydroponics off
    const hydro = (await mine(m)).base!.life!.modules.find((x) => x.id === 'hydroponics')!;
    m.send({ t: 'moonSwitch', x: hydro.x, y: hydro.y, on: false });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'lab')?.state === 'running' || null, 'the lab is staffed');
    const before = (await mine(m)).base!.life!.stocks;
    const sci = a.stats!.science ?? 0;
    await moonSkip(6);
    const b = (await mine(m)).base!;
    expect(b.life!.stocks.food).toBeLessThan(before.food);
    expect(b.life!.runsOut === null || b.life!.runsOut.at > Date.now()).toBe(true);
    await waitFor(() => (a.stats!.science ?? 0) > sci, 'the lab’s science');
  });

  it('in a solar storm, the crew at work take a dose; without a solar watch probe there is no storm switch', async () => {
    const mods = (await mine(m)).base!.life!.modules;
    const ice = mods.find((x) => x.id === 'icemine')!,
      lab = mods.find((x) => x.id === 'lab')!;
    expect(ice.storm, 'no probe: no switch').toBeUndefined();
    expect(lab.storm, 'an inside module: no switch').toBeUndefined();
    let n = m.toasts.length;
    m.send({ t: 'moonSwitch', x: lab.x, y: lab.y, storm: 'shelter' });
    await m.toastAfter(n, /has no storm setting/);
    n = m.toasts.length;
    m.send({ t: 'moonSwitch', x: ice.x, y: ice.y, storm: 'shelter' });
    await m.toastAfter(n, /has no storm setting/);
    expect((await mine(m)).base!.life!.dose).toEqual([0, 0, 0, 0]);
    // a flare at the Earth: the storm comes 3 hours on, here on the Moon's clock; two hours of it
    await moonFlare();
    await moonSkip(5);
    const life = (await mine(m)).base!.life!;
    expect(life.dose).toHaveLength(4);
    expect(life.dose!.reduce((t, d) => t + d, 0)).toBeGreaterThan(0);
    expect(life.grounded).toBe(0);
    expect(life.modules.find((x) => x.id === 'icemine')!.state, 'the ice mine works on through it').not.toBe('storm');
  });

  it('tells of a storm half an hour ahead, or at its flare with a solar watch probe, and how long it lasts as it comes; the Earth’s mayors as a disaster', async () => {
    const told = /Solar storm at your Moon base in/;
    // (a mayor with no Moon base: the storm is news only as it hits the Earth)
    const e = await TestClient.connect('Earthbound');
    // (by day: its ice mine runs, out in the storm)
    for (let h = 0; h < 40 && !(await mine(m)).base!.life!.sunUp; h++) await moonSkip(12, true);
    expect((await mine(m)).base!.life!.sunUp).toBe(true);
    let n = m.toasts.length;
    await moonFlare();
    await m.waitTicks(2);
    expect(m.hasToast(told, n), 'not yet: no probe').toBe(false);
    await moonSkip(2.6);
    await m.toastAfter(n, /Solar storm at your Moon base in 2\d min$/, 10_000);
    expect(e.hasToast(told, 0), 'not the Earth’s mayors').toBe(false);
    // it comes: how long it lasts, on the Moon; a disaster's news on the Earth, for those not on the Moon
    const ne = e.toasts.length,
      na = a.toasts.length;
    n = m.toasts.length;
    await moonSkip(0.6);
    await m.toastAfter(n, /Solar storm at your Moon base for [56] h$/, 10_000);
    await e.toastAfter(ne, textRe(copy.disasterEvents.solarStorm.earth), 10_000);
    expect(e.hasToast(/Solar storm at your Moon base/, ne)).toBe(false);
    expect(a.hasToast(textRe(copy.disasterEvents.solarStorm.earth), na), 'the Moon’s mayor: the base’s news only').toBe(false);
    await e.close();
    // its panel: who is out in it, what they take, and their own doses
    const mod = (id: string) => lastMine(m)!.base!.life!.modules.find((x) => x.id === id)!;
    const life = await waitFor(() => (lastMine(m)?.base?.life?.storm ? lastMine(m)!.base!.life! : null), 'the storm in its panel');
    expect(life.storm).toEqual({ outside: 1, modules: 3, landers: 0, rateOut: DOSE_OUT, rateIn: DOSE_IN });
    expect(mod('icemine').rate).toBe(DOSE_OUT);
    expect(mod('lab').rate).toBe(DOSE_IN);
    await moonSkip(1);
    const [miner] = (await mine(m)).base!.life!.modules.find((x) => x.id === 'icemine')!.dose!;
    expect(miner).toBeGreaterThan(mod('lab').dose![1]);
    // another in the miner's place: one off the lab, the miner off, and one on: the lowest dose of the two goes
    const { x, y } = mod('icemine');
    m.send({ t: 'moonSwitch', x: mod('lab').x, y: mod('lab').y, workers: 1 });
    m.send({ t: 'moonSwitch', x, y, workers: 0 });
    m.send({ t: 'moonSwitch', x, y, workers: 1 });
    await waitFor(() => (mod('icemine').workers === 1 && mod('lab').workers === 1) || null, 'swapped');
    expect(mod('icemine').dose![0]).toBeLessThan(miner);
    // called in (no probe needed): switched off, no one outside; it stays off
    m.send({ t: 'moonSwitch', x, y, on: false });
    await waitFor(() => lastMine(m)?.base?.life?.storm?.outside === 0 || null, 'its crew are in');
    expect(mod('icemine')).toMatchObject({ workers: 1, on: false });
    await moonSkip(6);
    expect((await mine(m)).base!.life!.storm).toBeUndefined();
    expect(mod('icemine')).toMatchObject({ workers: 1, on: false, state: 'off' });
    m.send({ t: 'moonSwitch', x, y, on: true });
    m.send({ t: 'moonSwitch', x: mod('lab').x, y: mod('lab').y, workers: 2 });
    await waitFor(() => (mod('icemine').on && mod('lab').workers === 2) || null, 'back to work');
    // with the probe in place: at the flare, three hours ahead
    a.sendRaw({ t: 'devSpace', done: ['sunprobe'] });
    await a.sync();
    n = m.toasts.length;
    await moonFlare();
    await m.toastAfter(n, /Solar storm at your Moon base in 3 h$/, 10_000);
  });

  it('with a solar watch probe, an outside module can shelter in a storm instead', async () => {
    // (the probe is in place since the test before)
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'icemine')?.storm === 'work' || null, 'the switch, working');
    const ice = (await mine(m)).base!.life!.modules.find((x) => x.id === 'icemine')!;
    m.send({ t: 'moonSwitch', x: ice.x, y: ice.y, storm: 'shelter' });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'icemine')?.storm === 'shelter' || null, 'the ice mine shelters');
    await moonFlare(30, 175);
    await moonSkip(0.2);
    const life = (await mine(m)).base!.life!;
    const mine2 = life.modules.find((x) => x.id === 'icemine')!;
    if (life.sunUp) expect(mine2.state, 'the ice mine stands still, its crew sheltering').toBe('storm');
    m.send({ t: 'moonSwitch', x: ice.x, y: ice.y, storm: 'work' });
    await waitFor(() => lastMine(m)?.base?.life?.modules.find((x) => x.id === 'icemine')?.storm === 'work' || null, 'back to work in storms');
  });

  it('takes up the cable a habitat’s power runs through: the habitat just has no power, and no one is hurt', async () => {
    a.sendRaw({ t: 'devMoonCargo', cargo: { habitat: 1 } });
    await until(async () => (await mine(m)).base!.stock.habitat === 1, 'the habitat landed');
    // (below the dish, 15..17 x 10..12: its power comes by the cable)
    expect((await m.build('moon_habitat', ...T(16, 11))).ok).toBe(true);
    const habs = () => mine(m).then((r) => r.base!.life!.modules.filter((x) => x.id === 'habitat').map((x) => x.state));
    // (the tanks filled above, and the fuel cell plant staffed: the habitats run by night too)
    expect(await habs()).toEqual(['running', 'running']);
    expect((await mine(m)).base!.life!.room).toBe(20);
    const cut = await m.build('bulldozer', ...T(14, 4));
    expect(cut.ok, 'allowed, as on the Earth').toBe(true);
    expect(cut.toasts.map((t) => t.msg).join()).toMatch(/2 modules have no power now/);
    expect((await habs()).sort()).toEqual(['dark', 'running']);
    const b = (await mine(m)).base!;
    expect(b.life).toMatchObject({ crew: 4, room: 10 });
    expect(b.stranded).toBeNull();
    expect(b.life!.runsOut?.resource).not.toBe('power');
    expect((await m.build('wire', ...T(14, 4))).ok).toBe(true);
    expect(await habs()).toEqual(['running', 'running']);
    // (back into the cargo: the base as it was, for the night ahead)
    expect((await m.build('bulldozer', ...T(16, 11))).ok).toBe(true);
  });

  it('when something runs out the crew flies home on the landers', async () => {
    const n = m.toasts.length;
    expect((await mine(m)).base!.life, 'one lander left: 4 seats for 4 crew').toMatchObject({ landers: 1, crew: 4 });
    // nothing makes food, and the lab eats power: something runs out within a lunar day
    for (let d = 0; d < 40 && (await mine(m)).base!.crew > 0; d++) await moonSkip(24 * 30);
    const b = (await mine(m)).base!;
    expect(b).toMatchObject({ crew: 0, stranded: null, lost: 0 });
    expect(b.life!.landers).toBe(0);
    await m.toastAfter(n, textReWith(copy.moonEvents.runOut.ranOutCrewLeft(ANY)));
    await m.toastAfter(n, /Splashdown! Your 4 crew are back/, 15_000);
    expect(m.log.some((x) => x.t === 'building' && x.op === 'remove' && x.b.kind === 'moon_lander')).toBe(true);
  });

  /** Two landers of 4 crew each to the base, then one sent home empty: 8 crew, 4 seats. */
  async function eightCrewFourSeats(): Promise<void> {
    for (const manifest of [
      { pad: 1, food: 1, water: 1, oxygen: 1 },
      { food: 1, water: 1, oxygen: 1 },
    ]) {
      const n = m.toasts.length;
      m.send({ t: 'launch', manifest, crew: 4 });
      await m.toastAfter(n, /Touchdown/, 15_000);
      if (manifest.pad && (await mine(m)).base!.life!.pads < 2) expect((await m.build('moon_pad', ...T(26, 3))).ok).toBe(true);
    }
    // (no one runs the fuel cell plant: by night the habitat has no power, and the crew lives in the landers, which
    // then can't fly home without them. By day the habitat houses them all)
    for (let h = 0; h < 40 && !(await mine(m)).base!.life!.sunUp; h++) await moonSkip(12, true);
    expect((await mine(m)).base!.life).toMatchObject({ sunUp: true, housed: 8, inLander: 0 });
    const n = m.toasts.length;
    m.send({ t: 'moonSendHome', crew: 0 });
    await m.toastAfter(n, /lifted off/);
    expect((await mine(m)).base!.life).toMatchObject({ crew: 8, landers: 1 });
  }
  async function strand(): Promise<void> {
    for (let d = 0; d < 40 && !(await mine(m)).base!.stranded; d++) await moonSkip(24);
    expect((await mine(m)).base).toMatchObject({ crew: 4, stranded: { until: expect.any(Number) } });
  }

  it('crew with no seat home wait for rescue, and are lost when none comes', async () => {
    await eightCrewFourSeats();
    // (the habitat they live in stays: the lander seats only 4 of them)
    const hab = (await mine(m)).base!.life!.modules.find((x) => x.id === 'habitat')!;
    expect(hab).toMatchObject({ state: 'running', crew: 8 });
    expect((await m.build('bulldozer', hab.x + 1, hab.y + 1)).toasts.map((t) => t.msg).join()).toMatch(
      /8 crew live here\. Make room in another habitat, or land a lander for them first/,
    );
    const n = m.toasts.length;
    await strand();
    await m.toastAfter(n, /4 crew have no seat home/);
    const pub = await waitFor(() => [...m.log].reverse().find((x) => x.t === 'moonBases'), 'the public list');
    expect(pub.t === 'moonBases' && pub.bases[0].stranded).toBeTruthy();
    await moonSkip(49);
    expect((await mine(m)).base).toMatchObject({ crew: 0, stranded: null, lost: 4 });
    await m.toastAfter(n, /crew of 4 was lost/);
  });

  it('a lander that lands in time saves them', async () => {
    await eightCrewFourSeats();
    await strand();
    const n = m.toasts.length;
    m.send({ t: 'launch', manifest: { food: 100, water: 100, oxygen: 100 } });
    await m.toastAfter(n, /Touchdown/, 15_000);
    await m.toastAfter(n, /running again|Rescued/);
    expect((await mine(m)).base).toMatchObject({ stranded: null, lost: 4 });
  });

  it('no lander flies while every pad is taken; with no pad and no lander one comes down beside the base, and some crash', async () => {
    const pads = async () => (await mine(m)).base!.life!.modules.filter((x) => x.id === 'pad');
    const refused = async (re: RegExp): Promise<void> => {
      expect((await mine(m)).cantLaunch).toMatch(re);
      const n = m.toasts.length;
      m.send({ t: 'launch', manifest: { water: 100 } });
      await m.toastAfter(n, re);
    };
    // the free pad taken up: the one left has a lander on it
    for (const p of await pads()) await m.build('bulldozer', p.x + 1, p.y + 1);
    expect((await mine(m)).base!.life).toMatchObject({ pads: 1, padsFree: 0, landers: 1 });
    await refused(/Every landing pad is taken: place another pad, scrap a lander or fly one home/);
    // another pad placed: it can fly
    expect((await m.build('moon_pad', ...T(26, 3))).ok).toBe(true);
    expect((await mine(m)).cantLaunch).toBeNull();
    expect((await m.build('bulldozer', ...T(27, 4))).ok).toBe(true);
    await refused(/Every landing pad is taken/);
    // a lander flown home: its pad is free
    let n = m.toasts.length;
    const { crew } = (await mine(m)).base!;
    m.send({ t: 'moonSendHome', crew });
    await m.toastAfter(n, /lifted off/);
    expect((await mine(m)).base!.life).toMatchObject({ pads: 1, padsFree: 1, landers: 0, crew: 0 });
    expect((await mine(m)).cantLaunch).toBeNull();

    // no pad and no lander: one comes down beside the base
    for (const p of await pads()) expect((await m.build('bulldozer', p.x + 1, p.y + 1)).ok).toBe(true);
    expect((await mine(m)).base!.life).toMatchObject({ pads: 0, landers: 0 });
    expect((await mine(m)).cantLaunch).toBeNull();
    n = m.toasts.length;
    m.send({ t: 'launch', manifest: { water: 100 } });
    await m.toastAfter(n, /Liftoff/);
    const coming = (await mine(m)).base!.inFlight[0];
    expect(coming).toMatchObject({ bare: true });
    expect(coming.land, 'where it will come down, for the map').toBeDefined();
    // (one at a time: the pads are in the stock)
    expect((await mine(m)).cantLaunch, 'one on its way').toMatch(/Place your landing pad first/);
    await m.toastAfter(n, /down beside your base/, 15_000);
    expect((await mine(m)).base!.life!.landers).toBe(1);
    expect(m.log.filter((x) => x.t === 'building' && x.op === 'add' && x.b.kind === 'moon_lander').length, 'it stands on the plot').toBeGreaterThan(1);
    const stood = m.log.flatMap((x) => (x.t === 'building' && x.op === 'add' && x.b.kind === 'moon_lander' ? [x.b] : [])).at(-1)!;
    expect({ x: stood.x, y: stood.y }, 'just where it said').toEqual(coming.land);
    expect((await mine(m)).cantLaunch, 'one parked').toMatch(/Place your landing pad first/);

    // flown home again, and the next crashes
    n = m.toasts.length;
    m.send({ t: 'moonSendHome', crew: 0 });
    await m.toastAfter(n, /lifted off/);
    await configure({ bareCrashOdds: 1 });
    const { lost } = (await mine(m)).base!;
    n = m.toasts.length;
    m.send({ t: 'launch', manifest: { food: 100 }, crew: 1 });
    await m.toastAfter(n, /crashed/, 15_000);
    expect((await mine(m)).base).toMatchObject({ crew: 0, lost: lost + 1, inFlight: [] });
    expect((await mine(m)).base!.life!.landers).toBe(0);
    expect((await mine(m)).cantLaunch, 'still none there').toBeNull();
    await configure({ bareCrashOdds: 0 });
  });

  it('the Moon rock museum: on the Earth, one per city', async () => {
    const x = site.x + 1,
      y = site.y + 12;
    expect((await a.build('moonrockmuseum', x, y)).ok).toBe(true);
    expect((await a.build('moonrockmuseum', x + 5, y)).toasts.map((t) => t.msg).join()).toMatch(/already has a Moon rock museum/);
  });
});
