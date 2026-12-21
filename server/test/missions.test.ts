// The missions through the server (launches.ts, net.ts): a city with a powered spaceport flies the probe, which
// unlocks the satellites and crewed flight; a Moon base lander waits for crewed orbit; a weather satellite at work
// warns of storms (half the damage), and one at work shows in everyone's list of flights. (Launches never fail here,
// and fly a hundred thousand times faster than real.)
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  Disaster,
  MISSIONS,
  MOON_TECH,
  TECHS,
  copy,
  missionLock,
  missionLower,
  missionsShown,
  scienceNews,
  techById,
  type ServerMsg,
} from '@globalcity/shared';
import { TestClient, resetServer, configure, waitFor, settle, adminSet, textRe } from './support/client.ts';
import { at } from './support/fixture.ts';

type Mine = Extract<ServerMsg, { t: 'myMoonBase' }>;
type Bases = Extract<ServerMsg, { t: 'moonBases' }>;
async function until(check: () => Promise<boolean>, label: string, ms = 15_000): Promise<void> {
  const t0 = Date.now();
  while (!(await check())) {
    if (Date.now() - t0 > ms) throw new Error(`timed out after ${ms} ms waiting for ${label}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}
async function mine(c: TestClient): Promise<Mine> {
  const n = c.log.length;
  c.send({ t: 'moonBase' });
  return waitFor(() => c.log.slice(n).find((m): m is Mine => m.t === 'myMoonBase'), 'myMoonBase');
}
const lastBases = (c: TestClient): Bases | undefined => [...c.log].reverse().find((m): m is Bases => m.t === 'moonBases');

describe('missions', () => {
  let a: TestClient;
  let site: { x: number; y: number };

  beforeAll(async () => {
    await resetServer({ missionSpeed: 100_000, launchFails: false });
    a = await TestClient.connect('Rocketeer');
    site = await settle(a, [at('inland')], 15, 14);
    a.sendRaw({ t: 'devFunds', amount: 30_000_000 });
    a.sendRaw({ t: 'devPlace', tool: 'spaceport', x: site.x + 1, y: site.y + 1 });
    await a.sync();
    expect((await a.build('coal', site.x + 10, site.y + 1)).ok, 'a coal plant beside it').toBe(true);
    await until(async () => (await a.query(site.x + 1, site.y + 1)).powered, 'the spaceport has power');
    a.sendRaw({ t: 'devScience', amount: TECHS.find((t) => t.id === MOON_TECH)!.cost });
    await until(async () => (await mine(a)).space?.cant.probe === null, 'ready to launch');
  });

  afterAll(() => adminSet({ venusLanders: false })); // (the default)

  it('opens with the probe only', async () => {
    const m = await mine(a);
    expect(m.space!.done).toEqual([]);
    expect(m.space!.cant.crewed).toMatch(/First fly the probe/);
    expect(m.space!.cant.lander).toMatch(/First fly the crewed orbit/);
    expect(m.cantLaunch).toMatch(/First fly the crewed orbit/);
  });

  it('flies the probe, which unlocks crewed flight, and the satellites with their research', async () => {
    const funds = a.stats!.funds;
    const sci = a.stats!.science ?? 0;
    const n = a.toasts.length;
    a.sendRaw({ t: 'launch', kind: 'probe' });
    await a.toastAfter(n, /Liftoff! Your probe/);
    await waitFor(() => a.stats!.funds <= funds - MISSIONS.probe.price, 'paid for');
    const after = copy.launchEvents.afterProbe;
    const opened = after.unlockedAtYourSpaceport([after.crewedFlight], [after.theFirst(missionLower('weather')), after.the(missionLower('comms'))]);
    await a.toastAfter(n, textRe(copy.launchEvents.arrived.yourProbeInOrbitAnd(opened, ` ${scienceNews(MISSIONS.probe.science)}.`)), 15_000);
    let m = await mine(a);
    expect(m.space!.done).toEqual(['probe']);
    expect(m.space!.cant.crewed).toBeNull();
    // the satellites wait for their research: the server refuses them, and the panel shows them locked
    expect(m.space!.cant.weather).toBe('Needs Weather satellites research');
    expect(m.space!.cant.comms).toBe('Needs Communications satellites research');
    expect(m.space!.research).toMatchObject({ weather: 'Weather satellites', comms: 'Communications satellites' });
    expect(missionLock('weather', m.space!)).toEqual({ text: '🔒 Research', why: 'Needs Weather satellites research' });
    const t = a.toasts.length;
    a.sendRaw({ t: 'launch', kind: 'weather' });
    await a.toastAfter(t, /Needs Weather satellites research/);

    // the probe's science: in the world's pool, credited to its mayor (the contributors list) and city
    await waitFor(() => (a.stats!.science ?? 0) >= sci + MISSIONS.probe.science, 'the city’s science');
    const k = a.log.length;
    await waitFor(
      () => a.log.slice(k).find((x) => x.t === 'science' && x.top.some((c) => c.id === a.id && c.science >= MISSIONS.probe.science)),
      'among the top contributors',
      20_000,
    );

    a.sendRaw({ t: 'devScience', amount: techById('commsat')!.cost - techById(MOON_TECH)!.cost });
    await until(async () => (await mine(a)).space!.cant.comms === null, 'researched');
    m = await mine(a);
    for (const k of ['weather', 'comms', 'crewed'] as const) expect(m.space!.cant[k], k).toBeNull();
    expect(m.space!.research ?? {}).toEqual({});
  });

  it('refuses a lander without crewed orbit', async () => {
    const n = a.toasts.length;
    a.sendRaw({ t: 'launch', manifest: { habitat: 1 }, crew: 1 });
    await a.toastAfter(n, /First fly the crewed orbit/);
  });

  it('puts a weather satellite to work, which everyone sees, and which warns of storms', async () => {
    const n = a.toasts.length;
    a.sendRaw({ t: 'launch', kind: 'weather' });
    await a.toastAfter(n, /weather satellite is in orbit/, 15_000);
    await waitFor(() => lastBases(a)?.flights.some((f) => f.kind === 'weather' && f.ownerId === a.id), 'in the flights');
    expect((await mine(a)).space!.cant.weather).toMatch(/already has a weather satellite/);
    const t = a.toasts.length;
    a.sendRaw({ t: 'devDisaster', kind: Disaster.Tornado });
    await a.toastAfter(t, /devDisaster/);
    // (what a warning adds to the news)
    const hit = copy.disasterEvents.start.yourCity;
    expect(a.toastText(t)).toContain(hit('', '', 'x', true).slice(hit('', '', 'x', false).length));
  });

  it('sends a probe to Mars once its city has found Mars (no research of its own since Dec 15), news only for those in space', async () => {
    const b = await TestClient.connect('Stargazer');
    expect(missionsShown((await mine(a)).space!), 'Mars still to find').not.toContain('mars');
    const r = a.toasts.length;
    a.sendRaw({ t: 'launch', kind: 'mars' });
    await a.toastAfter(r, /error: No such mission/);
    const l = a.log.length;
    const d = a.toasts.length,
      db = b.toasts.length;
    a.sendRaw({ t: 'bodiesSeen', ids: ['mars'] });
    await a.toastAfter(d, /success: 🔴 You discovered Mars!$/);
    await b.toastAfter(db, /discovered Mars/);
    const told = await waitFor(() => a.log.slice(l).find((x): x is Mine => x.t === 'myMoonBase' && 'mars' in x.space!.cant), 'the mission, unasked');
    expect(told.space!.cant.mars).toBeNull();
    await configure({ missionSpeed: 2_000_000 }); // (a month's voyage in a second and a bit)
    const n = a.toasts.length,
      nb = b.toasts.length;
    a.sendRaw({ t: 'launch', kind: 'mars' });
    await a.toastAfter(n, /Liftoff! Your probe is on its way to Mars/);
    await a.toastAfter(n, textRe(copy.launchEvents.arrived.yourProbeReachedMarsAnd(MISSIONS.mars.emoji, ` ${scienceNews(MISSIONS.mars.science)}.`)), 15_000);
    await b.sync();
    expect(b.hasToast(/probe reached Mars/, nb), 'not for a city that hasn’t got to space').toBe(false);
    await waitFor(() => a.stats?.unlocked?.includes('discover_mars'), 'the milestone in the stats');
    const m = await mine(a);
    expect(m.space!.done).toContain('mars');
    expect(m.space!.cant.mars, 'flies again (Dec 18)').not.toBe(copy.launchEvents.cantLaunch.yourCityAlreadyHas(missionLower('mars')));
    expect(m.space!.nextScience.mars, 'for 20% less').toBe(MISSIONS.mars.science * 0.8);
    expect(
      lastBases(a)?.flights.some((f) => f.kind === 'mars' && f.ownerId === a.id),
      'at work, in the flights',
    ).toBe(true);
    // finding it in the sky afterwards is no news
    const k = a.toasts.length;
    a.sendRaw({ t: 'bodiesSeen', ids: ['mars'] });
    await a.sync();
    expect(a.hasToast(/Milestone/, k)).toBe(false);
  });

  it('tells of the Venus probe once Venus is found, and of the landers once the probe is there, unasked', async () => {
    const b = await TestClient.connect('Homebody');
    const shown = async (): Promise<string[]> => missionsShown((await mine(a)).space!).filter((k) => k.startsWith('venus'));
    const refused = async (kind: 'venusprobe' | 'venus'): Promise<void> => {
      const n = a.toasts.length;
      a.sendRaw({ t: 'launch', kind });
      await a.toastAfter(n, /error: No such mission/);
    };
    const unasked = (from: number, k: 'venusprobe' | 'venus'): Promise<Mine> =>
      waitFor(() => a.log.slice(from).find((x): x is Mine => x.t === 'myMoonBase' && k in x.space!.cant), `${k}, unasked`, 15_000);
    expect(await shown()).toEqual([]);
    await refused('venusprobe');
    let l = a.log.length;
    a.sendRaw({ t: 'bodiesSeen', ids: ['venus'] });
    expect((await unasked(l, 'venusprobe')).space!.cant).toMatchObject({ venusprobe: null });
    expect(await shown()).toEqual(['venusprobe']);
    await refused('venus');
    l = a.log.length;
    const n = a.toasts.length,
      nb = b.toasts.length;
    a.sendRaw({ t: 'launch', kind: 'venusprobe' });
    await a.toastAfter(n, /Liftoff! Your probe is on its way to Venus/);
    await a.toastAfter(n, /Your probe reached Venus/, 15_000);
    // the landers are there at once, locked till their research is done, switched off or on; none flies
    const locked = (await unasked(l, 'venus')).space!;
    expect(locked.cant.venus).toBe('Needs Heat-proof electronics research');
    expect(locked.research.venus).toBe('Heat-proof electronics');
    const t = a.toasts.length;
    a.sendRaw({ t: 'launch', kind: 'venus' });
    await a.toastAfter(t, /error: Needs Heat-proof electronics research/);
    await adminSet({ venusLanders: true });
    expect((await mine(a)).space!.cant.venus).toBe('Needs Heat-proof electronics research');
    // researched: news for those who have found the Moon or have a spaceport, and none of it says Venus
    const r = a.toasts.length,
      rb = b.toasts.length;
    a.sendRaw({ t: 'devScience', amount: techById('heatproof')!.cost });
    await a.toastAfter(r, /New research: Heat-proof electronics! Electronics can now work at 460 °C\.$/, 20_000);
    await b.sync();
    expect(b.hasToast(/Heat-proof/, rb)).toBe(false);
    expect((await mine(a)).space!.cant.venus).toBeNull();
    expect(await shown(), 'the lander under the probe').toEqual(['venusprobe', 'venus']);
    expect((await mine(a)).space!.nextScience.venusprobe, 'flies again, for 20% less').toBe(MISSIONS.venusprobe.science * 0.8);
    expect(
      lastBases(a)?.flights.some((f) => f.kind === 'venusprobe' && f.ownerId === a.id),
      'the probe is still at work',
    ).toBe(true);
    // the news is for everyone in space, Venus found or not: not for a city that hasn't got there (Dec 18)
    a.sendRaw({ t: 'launch', kind: 'venus' });
    await a.toastAfter(n, /ship is in orbit of Venus/, 15_000);
    await b.sync();
    expect(b.hasToast(/launches a Venus probe|probe reached Venus|ship is in orbit of Venus/, nb)).toBe(false);
    // a request answered: the city's fire level goes up, for everyone to see (its fire stations change)
    const seen = (): (number | undefined)[] => [...b.claims.values()].filter((c) => c.ownerId === a.id).map((c) => c.fireLevel);
    a.sendRaw({ t: 'devVenus', answer: 1 });
    await waitFor(() => seen().length > 0 && seen().every((v) => v === 1), 'the level, at another mayor’s', 15_000);
    expect((await mine(a)).space!.fireLevel).toBe(1);

    // the fourth: its mayor can build a helicopter base from that moment on, and not before
    const { x, y } = site;
    const base = async (): Promise<boolean> => (await a.build('helibase', x + 11, y + 5)).ok;
    a.sendRaw({ t: 'devVenus', answer: 3 });
    await a.sync();
    expect(a.stats!.unlocked).not.toContain('helibase');
    expect(await base()).toBe(false);
    a.sendRaw({ t: 'devVenus', answer: 4 });
    await waitFor(() => a.stats!.unlocked.includes('helibase'), 'the base in the toolbar', 2000);
    expect(await base()).toBe(true);
    // its helicopter goes to a fire: another mayor sees which base's is out, also one who comes to look later
    type Helis = Extract<ServerMsg, { t: 'fireHelis' }>;
    const legs = (c: TestClient): Helis[] => c.log.filter((m): m is Helis => m.t === 'fireHelis' && m.legs.length > 0);
    await until(async () => (await a.query(x + 11, y + 5)).powered, 'the base has power');
    expect((await a.build('park', x + 2, y + 11)).ok).toBe(true);
    a.sendRaw({ t: 'devIgnite', x: x + 2, y: y + 11 });
    await waitFor(() => legs(b).length > 0, 'the helicopter, at another mayor’s', 15_000);
    expect(legs(b)[0].legs[0]).toMatchObject({ base: [x + 11, y + 5], up: true });
    const late = await TestClient.connect('Latecomer');
    const all = await waitFor(() => late.log.find((m): m is Helis => m.t === 'fireHelis' && !!m.all), 'all that are out');
    for (const l of all.legs) expect(l.base).toEqual([x + 11, y + 5]);
    await waitFor(() => legs(b).some((m) => m.legs.some((l) => l.home)), 'and it flies home', 15_000);
    // switched off again: the row is gone at once, what the city has stays
    const off = a.log.length;
    await adminSet({ venusLanders: false });
    expect((await waitFor(() => a.log.slice(off).find((m): m is Mine => m.t === 'myMoonBase'), 'the missions, unasked')).space!.cant).not.toHaveProperty(
      'venus',
    );
    await refused('venus');
    expect(a.stats!.unlocked).toContain('helibase');
  }, 120_000);

  it('keeps the solar watch probe secret till the Sun is found; in place, it unlocks the ground station', async () => {
    const { x, y } = site;
    const station = async (dx: number): Promise<string> => {
      const r = await a.build('groundstation', x + dx, y + 12);
      return r.ok ? 'ok' : (r.toasts.at(-1)?.msg ?? '');
    };
    expect(missionsShown((await mine(a)).space!)).not.toContain('sunprobe');
    let n = a.toasts.length;
    a.sendRaw({ t: 'launch', kind: 'sunprobe' });
    await a.toastAfter(n, /error: No such mission/);
    expect(await station(4)).toBe(copy.buildRules.applyBuildRules.unknownTool);
    const l = a.log.length;
    a.sendRaw({ t: 'bodiesSeen', ids: ['sun'] });
    const told = await waitFor(() => a.log.slice(l).find((m): m is Mine => m.t === 'myMoonBase' && 'sunprobe' in m.space!.cant), 'the mission, unasked');
    expect(told.space!.cant.sunprobe).toBeNull();
    n = a.toasts.length;
    a.sendRaw({ t: 'launch', kind: 'sunprobe' });
    await a.toastAfter(n, /Liftoff! Your solar watch probe is on its way/);
    await a.toastAfter(
      n,
      textRe(copy.launchEvents.arrived.yourSunProbeInPlace(MISSIONS.sunprobe.emoji, ` ${scienceNews(MISSIONS.sunprobe.science)}.`)),
      15_000,
    );
    await waitFor(() => a.stats!.unlocked.includes('groundstation'), 'the ground station in the toolbar', 2000);
    expect((await mine(a)).space!.done).toContain('sunprobe');
    expect(await station(4)).toBe('ok');
    expect(await station(8), 'one a city').toBe(copy.buildRules.applyBuildRules.yourCityAlreadyHasGroundStation);
    // (one city's probe: it stays, and no second one flies)
    expect((await mine(a)).space!.cant.sunprobe).toBe(copy.launchEvents.cantLaunch.yourCityAlreadyHas(`a ${missionLower('sunprobe')}`));
  }, 60_000);
});
