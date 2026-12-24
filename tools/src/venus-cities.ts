// Three cities to play the Venus landers with, on a test server with an empty save (DEV_HOOKS=1): together they have
// all eleven requests, each has its probe at Venus and a ship there with five landers and a full hold, so Venus' map is
// open to it. Prints the link to play each as. Start the server with MISSION_SPEED=40000, and a next ship is there
// within half a minute of its launch.
//
// Run: npx tsx tools/src/venus-cities.ts [server, http://localhost:5280] [its DATA_DIR] [the page's address for the links]
import fs from 'node:fs';
import path from 'node:path';
import { TECHS, configureWorld, type ServerMsg, type VenusAsk } from '@globalcity/shared';
import { Mayor, town } from './testcity.ts';

const [server = 'http://localhost:5280', dataDir = 'data/save-venus', page = server] = process.argv.slice(2);
const CITIES: { name: string; mayor: string; asks: VenusAsk[] }[] = [
  { name: 'Frostford', mayor: 'Tester A', asks: ['frost', 'gas', 'floor', 'late'] },
  { name: 'Echo Falls', mayor: 'Tester B', asks: ['twice', 'smoke', 'channel', 'hour'] },
  { name: 'Longwatch', mayor: 'Tester C', asks: ['peak', 'smoke', 'rocks', 'airs'] },
];

async function city(c: (typeof CITIES)[number]): Promise<string> {
  const m = await Mayor.join(server, c.mayor),
    { player } = await m.heard<Extract<ServerMsg, { t: 'welcome' }>>((x) => x.t === 'welcome');
  await town(m, c.name);
  const n = m.log.length;
  m.send({ t: 'bodiesSeen', ids: ['venus'] });
  m.send({ t: 'devSpace', done: ['probe'] });
  m.send({ t: 'devVenus', fresh: true, asks: c.asks, ship: true });
  await m.heard((z) => z.t === 'myVenus' && !!z.mine?.ship, n);
  m.ws.close();
  return `${c.name.padEnd(11)} ${page}/?world=venus#mayor=${player.id}.${player.token}\n${' '.repeat(12)}${c.asks.join(', ')}`;
}

configureWorld(16384, 8192);
const token = fs.readFileSync(path.join(dataDir, 'admin-token'), 'utf8').trim();
const set = await fetch(`${server}/admin/settings`, { method: 'POST', headers: { 'x-admin-token': token }, body: JSON.stringify({ venusLanders: true }) });
if (!set.ok) throw new Error(`settings: ${set.status}`);
// (all the world's research done, so that a next ship can go: by someone who was there before them, or it's news to them)
const scientist = await Mayor.join(server, 'Scientist');
scientist.send({ t: 'devScience', amount: TECHS.at(-1)!.cost });
await new Promise((ok) => setTimeout(ok, 3000)); // (the server's next tick counts it; the news of it isn't for someone without a spaceport)
scientist.ws.close();
for (const c of CITIES) console.log(await city(c));
process.exit(0);
