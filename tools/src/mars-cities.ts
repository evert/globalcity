// Cities with a finished Mars base, on a test server (DEV_HOOKS=1): power for the night, an ice mine, a fuel plant, full
// tanks, a lab and greenhouses, two crews of eight with a lander each, and the fuel to fly them and a crew more home, with
// a free pad for it. Prints the link to play each as. Start the server with MISSION_SPEED=8640: a rocket is at Mars in
// about five minutes, and the crews here get home in as long. A city each name given; more can be added any time.
//
// Run: npx tsx tools/src/mars-cities.ts [server, http://localhost:8960] [the page's address for the links] [name ...]
import { GOODS, MARS_BASE, TECHS, configureWorld, type Manifest, type ServerMsg, type TankHolds } from '@globalcity/shared';
import { Mayor, town } from './testcity.ts';

const [server = 'http://localhost:8960', page = server, ...names] = process.argv.slice(2);
/** Ground a survey rover can land on, a plot each. */
const SITES = [
  [2972, 1996],
  [3845, 1141],
  [4640, 1160],
  [3674, 1755],
  [4106, 1995],
];
/** What the first lander brings, with the pads; then the two starter loads come (free packing and crews from the Earth
 *  only after both: launches.ts marsLoad). */
const REST: Manifest = { pad: 3, habitat: 2, lab: 1, hydroponics: 2, battery: 5, store: 1, tank: 11, solar: 20, cable: 40 };
const LOADS = [REST, ...MARS_BASE.kits!];
const TANKS: TankHolds[] = ['water', 'water', ...Array<TankHolds>(6).fill('oxygen'), ...Array<TankHolds>(6).fill('methane')];
const CREWS = 2;
/** minutes home */
const HOME = 5;

type Msg<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;
const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

/** A dev message sent; whether the server took it. */
async function took(m: Mayor, msg: Record<string, unknown> & { t: string }): Promise<boolean> {
  const n = m.log.length;
  m.send(msg);
  const r = await m.heard((x) => (x.t as string) === msg.t, n);
  return (r as unknown as { ok: boolean }).ok;
}
async function dev(m: Mayor, msg: Record<string, unknown> & { t: string }): Promise<void> {
  if (!(await took(m, msg))) throw new Error(`refused: ${JSON.stringify(msg)}`);
}
async function base(m: Mayor): Promise<NonNullable<Msg<'marsBase'>['base']>> {
  const n = m.log.length;
  m.send({ t: 'marsBase' });
  const { base: b } = await m.heard<Msg<'marsBase'>>((x) => x.t === 'marsBase', n);
  if (!b) throw new Error('no Mars base');
  return b;
}

/** m's survey rover down on the first site still free, its survey done. */
async function survey(m: Mayor): Promise<void> {
  for (const [x, y] of SITES)
    for (const d of [0, 3, -3, 6, -6, 10, -10]) {
      await dev(m, { t: 'devRover', clear: true, orbit: true });
      const n = m.log.length;
      m.send({ t: 'roverLand', x: x + d, y });
      m.send({ t: 'marsRover' });
      const r = await m.heard<Msg<'toast'> | Msg<'marsRover'>>(
        (q) => (q.t === 'toast' && q.kind === 'error') || (q.t === 'marsRover' && q.mine?.stage === 'ground'),
        n,
      );
      if (r.t === 'toast') continue; // (no ground to land on)
      await dev(m, { t: 'devRover', skip: 60 });
      await dev(m, { t: 'devRover', done: true });
      if (await took(m, { t: 'devBase' })) return;
      break; // (another city's site: the next one)
    }
  throw new Error('no landing site free: start on an empty save');
}

async function city(name: string): Promise<string> {
  const m = await Mayor.join(server, `Mayor of ${name}`);
  const { player } = await m.heard<Msg<'welcome'>>((x) => x.t === 'welcome');
  await town(m, name);
  m.send({ t: 'bodiesSeen', ids: ['mars'] });
  await dev(m, { t: 'devSpace', done: ['probe', 'mars', 'marsrover', 'marscargo', 'marscrew'] });
  await survey(m);
  // (steel and hydrogen for launches from the Earth too)
  for (const good of ['steel', 'hydrogen'] as const) await dev(m, { t: 'devHe3', good, kg: GOODS[good].terminalMax });
  for (const cargo of LOADS) await dev(m, { t: 'devBase', cargo, setUp: true });
  // (the starter loads' landers scrapped by the first crew: their pads free, the second crew's and a next rocket's)
  const first = (await base(m)).parkedCargo![0];
  await dev(m, { t: 'devBase', crew: MARS_BASE.crewSeats });
  for (const l of (await base(m)).parkedCargo!) if (l.x !== first.x || l.y !== first.y) m.send({ t: 'moonScrap', world: 'mars', x: l.x - 1, y: l.y - 1 });
  for (let i = 1; i < CREWS; i++) await dev(m, { t: 'devBase', crew: MARS_BASE.crewSeats, setUp: true });
  const at = (await base(m)).life!.modules;
  for (const [i, t] of at.filter((q) => q.id === 'tank').entries()) m.send({ t: 'moonSwitch', world: 'mars', x: t.x, y: t.y, holds: TANKS[i] ?? 'water' });
  // (fuel home for these crews and one more from the Earth, enough to breathe, and the batteries full for the night)
  await dev(m, { t: 'devBase', stock: { water: 9_000, oxygen: 46_000, methane: 12_000, food: 4_000, kwh: 1_200 }, home: HOME });
  for (const q of at) if (q.id === 'lab' || q.id === 'hydroponics') m.send({ t: 'moonSwitch', world: 'mars', x: q.x, y: q.y, workers: 3 });
  const b = await base(m);
  for (const id of MARS_BASE.modules) {
    const n = LOADS.reduce((sum, l) => sum + (l[id] ?? 0), 0);
    if (b.life!.modules.filter((q) => q.id === id).length < n) console.warn(`  ${name}: not every ${id} set up`);
  }
  if (b.crew !== CREWS * MARS_BASE.crewSeats) console.warn(`  ${name}: ${b.crew} crew`);
  m.ws.close();
  return `${name.padEnd(12)} ${page}/?world=mars#mayor=${player.id}.${player.token}`;
}

configureWorld(16384, 8192);
// (all the research done, by someone there before them: venus-cities.ts)
const scientist = await Mayor.join(server, 'Scientist');
scientist.send({ t: 'devScience', amount: TECHS.at(-1)!.cost });
await wait(6000);
scientist.ws.close();
for (const name of names.length ? names : ['Red Harbour', 'Second Base']) console.log(await city(name));
process.exit(0);
