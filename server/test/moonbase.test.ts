// Moon bases (lunar.ts, moonbases.ts): once the world has researched Space missions, a city with a powered spaceport
// launches a lander; it reaches lunar orbit (here a hundred thousand times faster than Apollo 11) and waits there till
// its mayor picks a plot on the Moon's page, where it touches down, and what it carried is placed on the plot by hand. The core base wins the Moon base
// milestone, which unlocks the Moon rock museum on the Earth.
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, TECHS, MOON_TECH, designPrice, presetFor, type MyMoonBase, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, waitFor, settle } from './support/client.ts';
import { at } from './support/fixture.ts';

type Mine = Extract<ServerMsg, { t: 'myMoonBase' }>;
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
    await resetServer({ missionSpeed: 100_000 });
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
    await until(async () => (await mine(a)).cantLaunch === null, 'ready to launch');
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
    await refused({ manifest: { control: 2 } }, /only gets one control centre/);
    await refused({ manifest: { solar: 21 } }, /Too heavy for the ready-made rockets/);
    await refused({ manifest: { lander: 1 } }, /can't be packed/);

    // no plot before there is a lander at the Moon
    const k = m.toasts.length;
    m.send({ t: 'moonSite', cx: PX, cy: PY });
    await m.toastAfter(k, /no lander on its way/);

    // launched from the Earth's page, with no plot yet
    const funds = a.stats!.funds;
    const na = a.toasts.length;
    a.send({ t: 'launch', manifest: { habitat: 1, control: 1, lab: 1, solar: 2 } }); // 29 t: the core base less its hydroponics
    await a.toastAfter(na, /Liftoff/);
    await waitFor(() => a.stats!.funds <= funds - designPrice(presetFor('lander', 29)!.design), 'the launch is paid for');
    const b = (await mine(m)).base as MyMoonBase;
    expect(b).toMatchObject({ cx: null, cy: null, launches: 1, cityName: a.stats ? expect.any(String) : '' });
    expect(b.inFlight?.landAt).toBeGreaterThan(Date.now());
    expect((await mine(m)).cantLaunch, 'one at a time').toMatch(/already on its way/);
    expect(m.welcome!.claims).toEqual([]);
  });

  it('waits in lunar orbit for a plot, then touches down there: the lander on it, the load waiting to be placed', async () => {
    const k = m.toasts.length;
    m.send({ t: 'moonSite', cx: PX, cy: PY });
    await m.toastAfter(k, /isn’t at the Moon yet/);
    await m.toastAfter(0, /in orbit round the Moon/, 15_000);
    await new Promise((r) => setTimeout(r, 2000)); // (past its landing time: it waits)
    expect((await mine(m)).base?.inFlight, 'still in orbit').not.toBeNull();
    await m.subscribe([[PX, PY]]);
    m.send({ t: 'moonSite', cx: PX, cy: PY });
    await m.toastAfter(0, /Touchdown/, 15_000);
    await waitFor(() => m.log.some((x) => x.t === 'claims' && x.claims.some((c) => c.cx === PX && c.cy === PY)), 'its plot shows on the Moon');
    expect((await mine(m)).base).toMatchObject({ cx: PX, cy: PY });
    const b = (await mine(m)).base!;
    expect(b.inFlight).toBeNull();
    expect(b.stock).toEqual({ habitat: 1, control: 1, lab: 1, solar: 2 });
    expect(m.log.some((x) => x.t === 'building' && x.op === 'add' && x.b.kind === 'moon_lander')).toBe(true);
  });

  it('places the modules on its plot only, from what landed', async () => {
    expect((await m.build('moon_dish', ...T(20, 4))).toasts.map((t) => t.msg).join(), 'none landed').toMatch(/No radio dish/);
    expect((await m.build('moon_habitat', ...T(-3, 4))).ok, 'outside the plot').toBe(false);
    expect((await m.build('road', ...T(4, 4))).ok, 'a road').toBe(false);
    expect((await m.build('moon_habitat', ...T(3, 3))).ok).toBe(true);
    expect((await m.build('moon_control', ...T(8, 3))).ok).toBe(true);
    expect((await m.build('moon_lab', ...T(13, 3))).ok).toBe(true);
    expect((await m.build('moon_habitat', ...T(20, 20))).ok, 'just the one landed').toBe(false);
    expect((await m.build('moon_solar', ...T(9, 9))).ok).toBe(true);
    expect((await mine(m)).base).toMatchObject({ complete: false, stock: { solar: 1 } });
    expect(a.stats?.unlocked, 'no hydroponics yet: not the core base').not.toContain('moonbase');
  });

  it('takes a module back up, but not the lander', async () => {
    expect((await m.build('bulldozer', ...T(4, 4))).ok).toBe(true);
    expect((await mine(m)).base!.stock).toEqual({ habitat: 1, solar: 1 });
    expect((await m.build('bulldozer', ...T(32, 32))).toasts.map((t) => t.msg).join()).toMatch(/lander stays/);
  });

  it('a stranger on the Moon can’t build there', async () => {
    const v = await TestClient.connect('Tourist', { world: 'moon' });
    v.sendRaw({ t: 'build', tool: 'moon_solar', x: T(20, 20)[0], y: T(20, 20)[1], seq: 1 });
    await v.sync();
    expect(v.built).toEqual([]);
    expect((await v.query(...T(32, 32))).name, 'but can look').toMatch(/lander/i);
  });

  it('a resupply goes to the base; the core base is the milestone; three launches in all', async () => {
    const n = m.toasts.length;
    m.send({ t: 'launch', manifest: { hydroponics: 1, dish: 1, garage: 1 } });
    await m.toastAfter(n, /Liftoff/);
    await m.toastAfter(n, /Touchdown/, 15_000);
    expect((await mine(m)).base).toMatchObject({ launches: 2, stock: { habitat: 1, solar: 1, hydroponics: 1, dish: 1, garage: 1 } });
    expect((await m.build('moon_habitat', ...T(3, 3))).ok).toBe(true);
    const nm = m.toasts.length;
    expect((await m.build('moon_hydroponics', ...T(3, 9))).ok).toBe(true);
    await m.toastAfter(nm, /Milestone: Moon base!/);
    await waitFor(() => a.stats?.unlocked?.includes('moonbase'), 'the city has it');
    expect((await mine(m)).base).toMatchObject({ complete: true });
    const n2 = m.toasts.length;
    a.sendRaw({ t: 'devFunds', amount: 10_000_000 });
    await a.sync();
    m.send({ t: 'launch', manifest: { control: 1 } });
    await m.toastAfter(n2, /only gets one control centre/);
    m.send({ t: 'launch', manifest: { dish: 1, pad: 1, icemine: 1 } });
    await m.toastAfter(n2, /Liftoff/);
    await m.toastAfter(n2, /Touchdown/, 15_000);
    expect((await mine(m)).cantLaunch).toMatch(/all of its 3 launches/);
  });

  it('the Moon rock museum: on the Earth, one per city', async () => {
    const x = site.x + 1,
      y = site.y + 12;
    expect((await a.build('moonrockmuseum', x, y)).ok).toBe(true);
    expect((await a.build('moonrockmuseum', x + 5, y)).toasts.map((t) => t.msg).join()).toMatch(/already has a Moon rock museum/);
  });
});
