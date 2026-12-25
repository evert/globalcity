// Cities around the world for the New Year's fireworks, on a test server (DEV_HOOKS=1, NEW_MAYOR_LIMIT=0, a short TICK_MS so
// that they grow), and then New Year after New Year for as long as this runs: the clock goes from one city's midnight to
// the next one's, `every` seconds apart. Prints a link to play each as. A server whose clock jumps needs nothing else.
//
// Run: npx tsx tools/src/newyear-cities.ts [server, http://localhost:8970] [the page's address for the links] [every, 60]
import { configureWorld, type ServerMsg } from '@globalcity/shared';
import { newYearAt } from '../../server/src/newyear.ts';
import { Mayor, town } from './testcity.ts';

const [server = 'http://localhost:8970', page = server, every = '60'] = process.argv.slice(2);
/** name: lat, lon; those in one time zone are in the news together */
const CITIES: Record<string, readonly [number, number]> = {
  Sydney: [-33.8, 150.8],
  Tokyo: [35.9, 139.5],
  Kathmandu: [27.7, 85.3],
  Warsaw: [52.2, 21],
  Berlin: [52.5, 13.4],
  Paris: [48.8, 2.3],
  London: [51.5, -0.4],
  Toronto: [43.8, -79.6],
  Montreal: [45.5, -73.7],
  Atlanta: [33.7, -84.4],
  Denver: [39.7, -104.9],
};
type Msg<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;

const mayors: Mayor[] = [];
for (const [name, near] of Object.entries(CITIES)) {
  const m = await Mayor.join(server, `Mayor of ${name}`);
  const w = await m.heard<Msg<'welcome'>>((x) => x.t === 'welcome');
  if (!mayors.length) configureWorld(w.world.w, w.world.h);
  await town(m, name, near);
  mayors.push(m);
  console.log(`${name}: ${page}/#mayor=${w.player.id}.${w.player.token}`);
}

/** Midnights around the world, in order, year after year. */
const strikes = (year: number): number[] => [...new Set(Object.values(CITIES).map(([lat, lon]) => newYearAt(year, lat, lon)))].sort((a, b) => a - b);
for (let year = new Date().getUTCFullYear() + 1; ; year++)
  for (const at of strikes(year)) {
    mayors[0].send({ t: 'devConfig', newYearSkewMs: at - Date.now() - 5000 });
    await new Promise((ok) => setTimeout(ok, Number(every) * 1000));
  }
