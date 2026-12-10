// Launches of every kind (missions.ts, rockets.ts, moonbases.ts, launches.ts): a satellite on its ready-made rocket gets
// there and works from then on, one per city; one launch in flight at a time; a rocket that falls short flies, is paid
// for and fails, its slot free again; a design that is no rocket is refused unpaid; and a mayor keeps designs.
// (Flights here are a hundred thousand times faster than real.)
import { describe, it, expect, beforeAll } from 'vitest';
import { PRESETS, TECHS, MOON_TECH, designPrice, type RocketDesign, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, waitFor, settle } from './support/client.ts';
import { at } from './support/fixture.ts';

type Mine = Extract<ServerMsg, { t: 'myMoonBase' }>;
type Bases = Extract<ServerMsg, { t: 'moonBases' }>;
const design = (id: string): RocketDesign => structuredClone(PRESETS.find((p) => p.id === id)!.design);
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

describe('launches', () => {
  let a: TestClient;
  const funds = (): number => a.stats!.funds;
  /** launch, and wait for the answer's toast */
  async function launch(msg: object, re: RegExp): Promise<void> {
    const n = a.toasts.length;
    a.sendRaw({ t: 'launch', ...msg });
    await a.toastAfter(n, re);
  }

  beforeAll(async () => {
    await resetServer({ missionSpeed: 100_000 });
    a = await TestClient.connect('Rocketeer');
    const site = await settle(a, [at('inland')], 13, 9);
    a.sendRaw({ t: 'devFunds', amount: 30_000_000 });
    a.sendRaw({ t: 'devPlace', tool: 'spaceport', x: site.x + 1, y: site.y + 1 });
    await a.sync();
    expect((await a.build('coal', site.x + 10, site.y + 1)).ok, 'a coal plant beside it').toBe(true);
    await until(async () => (await a.query(site.x + 1, site.y + 1)).powered, 'the spaceport has power');
    a.sendRaw({ t: 'devScience', amount: TECHS.find((t) => t.id === MOON_TECH)!.cost });
    await until(async () => (await mine(a)).cantLaunchKind.weather === null, 'ready to launch');
  });

  it('every mission is open, and no designs kept yet', async () => {
    const m = await mine(a);
    expect(m.cantLaunchKind).toEqual({ weather: null, comms: null, orbiter: null, lander: null });
    expect(m.rockets).toEqual([null, null, null, null, null]);
  });

  it('puts a weather satellite in place on its ready-made rocket, one per city', async () => {
    const before = funds();
    await launch({ kind: 'weather' }, /Liftoff! Your weather satellite/);
    await waitFor(() => funds() <= before - designPrice(design('weather')), 'paid for');
    await a.toastAfter(0, /weather satellite is in place/, 15_000);
    await waitFor(() => lastBases(a)?.satellites.some((s) => s.kind === 'weather' && s.working), 'in the list, working');
    expect((await mine(a)).cantLaunchKind.weather).toMatch(/already has a weather satellite/);
    await launch({ kind: 'weather' }, /already has a weather satellite/);
  });

  it('flies one launch at a time', async () => {
    await launch({ kind: 'orbiter' }, /Liftoff! Your lunar orbiter/);
    await launch({ kind: 'comms' }, /already on its way/);
    await launch({ manifest: { solar: 1 } }, /already on its way/);
    await a.toastAfter(0, /lunar orbiter is in place/, 15_000);
  });

  it('flies a rocket that falls short, and fails: paid for, its slot free again', async () => {
    // the weather satellite's rocket can't reach geostationary orbit
    const before = funds();
    await launch({ kind: 'comms', rocket: design('weather') }, /Liftoff! Your communications satellite/);
    await waitFor(() => funds() <= before - designPrice(design('weather')), 'paid for');
    await a.toastAfter(0, /communications satellite's rocket ran out of fuel/, 15_000);
    await until(async () => (await mine(a)).cantLaunchKind.comms === null, 'free to try again');
    expect(lastBases(a)?.satellites.some((s) => s.kind === 'comms')).toBe(false);
  });

  it('loses a lander that falls short, with its cargo, and the base it would have started', async () => {
    await launch({ manifest: { solar: 2 }, rocket: design('weather') }, /Liftoff! Your lander/);
    await a.toastAfter(0, /lander's rocket ran out of fuel/, 15_000);
    await until(async () => (await mine(a)).base === null, 'no base');
    expect((await mine(a)).cantLaunch).toBeNull();
  });

  it('refuses what is no rocket, unpaid', async () => {
    const before = funds();
    await launch({ kind: 'comms', rocket: { stages: [{ engines: { booster: 1 }, tanks: { hydroloxS: 1 } }] } }, /same fuel/);
    await launch({ kind: 'comms', rocket: { stages: [] } }, /needs a stage/);
    expect(funds()).toBeGreaterThanOrEqual(before - 1); // (no launch paid; the city's own income may come in)
  });

  it('keeps a mayor’s designs', async () => {
    const d = { ...design('heavyLander'), name: 'Big one' };
    a.sendRaw({ t: 'saveRocket', slot: 1, design: d });
    await until(async () => (await mine(a)).rockets[1]?.name === 'Big one', 'saved');
    expect((await mine(a)).rockets[1]).toEqual(d);
    const n = a.toasts.length;
    a.sendRaw({ t: 'saveRocket', slot: 7, design: d });
    await a.toastAfter(n, /No such slot/);
    a.sendRaw({ t: 'saveRocket', slot: 1, design: null });
    await until(async () => (await mine(a)).rockets[1] === null, 'cleared');
  });
});
