// GlobalCity server entry point: boots a game for every world (game.ts, worlds.ts), loads their saves, starts
// networking and the sim clock.
//
// Environment:
//   PORT       listen port (default 8787)          HOST      bind address (default 0.0.0.0)
//   DATA_DIR   save directory, relative to the repo root (default data/save); another world's save is in DATA_DIR/<id>
//   WORLD_DIR  the Earth to play on (docs/world-format.md), relative to the repo root (default the generated
//              Earth, data/world-16384x8192); its base.json gives the size
//   <ID>_DIR   another world (worlds.ts), e.g. MOON_DIR (tools/src/gen-moon.ts; default data/world-moon): a game of its
//              own beside the Earth's, played while PLAY_WORLDS names it (config.ts), else only looked at from the
//              globe; without its landscape the server goes without that world
//   TICK_MS    simulation step length in ms (default TICK_MS from shared; shorten for tests)
//   STEPS_PER_MONTH  simulation steps per game month (default STEPS_PER_MONTH from shared; tests use 1)
//   DEV_HOOKS  "1" enables dev-only hooks: the {t:'devIgnite',x,y} socket message starts a fire,
//              {t:'devFunds',amount} grants money, {t:'devReset'} wipes the server back to a fresh boot on an empty
//              save (only when it booted on one), {t:'devConfig',...} changes the settings below (see net.ts), and
//              random fire outbreaks are disabled so tests are deterministic. Never set in production.
//   SEASON_MONTH, ABANDON_DAY_MS, CITY_FREEZE_MS, RADIATION_MEAN_MS, SMALL_CITY_RELEASE_MS, REGROW_MS, REGROW_P, MONUMENT_MIN_POP,
//   DISASTER_EVERY_MS, RESEARCH_SPEED  settings for testing, see config.ts (the tests change them at runtime with devConfig)
//   ALL_ONLINE  "1": every mayor counts as online all the time (no frozen cities, disasters anywhere), to see how
//              a full world simulates. Test saves only: it keeps every city from going idle or being released.
//   DISASTER_TRIGGER  "1": players get a test dialog to start any disaster in any city right away (test servers).
//              Disasters never strike with DEV_HOOKS.
//   NOTIFY_DB  world reset notification sign-ups (SQLite; default notify.db beside the save directory, so it
//              survives the world reset)
//   WEATHER    "off": no real weather (clouds, rain and snow from NOAA GFS, fetched hourly; see weather.ts)
//   ENV_FILE   settings file (default .env at the repo root; see .env.example); empty: none. The shell's own
//              variables win over the file's.

import './env.ts'; // first: the .env file, before any module reads the settings
import { loadSettings } from './settings.ts';
import os from 'node:os';
import path from 'node:path';
import { TICK_MS, DEFAULT_PORT, STEPS_PER_MONTH, EARTH_W, EARTH_H, configureWorld, WORLD_IDS, COMMS_INCOME_BONUS, type WorldId } from '@globalcity/shared';
import { OLD_EARTH_SAVE } from './persist.ts';
import { Game, hasWorld, readWorldInfo } from './game.ts';
import { MoonBases } from './moonbases.ts';
import { Launches } from './launches.ts';
import { SpaceFlights } from './spaceflights.ts';
import { moonReset } from './moonreset.ts';
import type { Net } from './net.ts';
import { Notify, missionNotice } from './notify.ts';
import { Weather } from './weather.ts';
import { log, warn } from './util.ts';
import { config, resetConfig, canPlay } from './config.ts';
import { checkLandscape, generateLater, generateNow, generateWorlds } from './generate.ts';

const TILE_FLUSH_MS = 100;
/** How often the zoomed-out map catches up with what was built. */
const MAP_REFRESH_MS = 10_000;

const root = path.resolve(import.meta.dirname, '../..');
/** Where a world's generated landscape is: WORLD_DIR for the Earth, <ID>_DIR (MOON_DIR, ...) for another. */
const worldDirOf = (id: WorldId): string =>
  path.resolve(
    root,
    id === 'earth' ? process.env.WORLD_DIR || `data/world-${EARTH_W}x${EARTH_H}` : process.env[`${id.toUpperCase()}_DIR`] || `data/world-${id}`,
  );
const earthDir = worldDirOf('earth');
// no Earth yet: make it before anything else (the game can't start without it; minutes, on the first start only)
if (!hasWorld(earthDir) && generateWorlds() && !generateNow('earth', earthDir, root))
  warn('No Earth: playing on a small noise world instead (see docs/world-format.md to generate it)');
// before anything that depends on the Earth's size is built (the shared helpers' default size)
const earthInfo = readWorldInfo(earthDir);
configureWorld(typeof earthInfo.w === 'number' ? earthInfo.w : EARTH_W, typeof earthInfo.h === 'number' ? earthInfo.h : EARTH_H);
const saveDir = path.resolve(root, process.env.DATA_DIR || 'data/save');
loadSettings(saveDir);
const clientDist = path.join(root, 'client/dist');
const port = Number(process.env.PORT) || DEFAULT_PORT;
const host = process.env.HOST || '0.0.0.0';
const tickMs = Number(process.env.TICK_MS) || TICK_MS;
const devHooks = process.env.DEV_HOOKS === '1';

const t0 = performance.now();
// the real weather (the Earth's): fetched unless WEATHER=off (tests); test servers can still set one with devWeather
const weather = new Weather();
if (process.env.WEATHER !== 'off') weather.start();
const notify = new Notify(path.resolve(root, process.env.NOTIFY_DB || path.join(path.dirname(saveDir), 'notify.db')), devHooks);

/** A game for every world there is a landscape for: the Earth (always; the front, a fallback world without one) first. */
const games: Game[] = [];
/** World `id`'s game, from its generated landscape (and its save, which must be of that landscape). */
function bootGame(id: WorldId): Game {
  const dir = worldDirOf(id);
  const front = id === 'earth';
  const t = performance.now();
  const info = readWorldInfo(dir);
  const gameSave = front ? saveDir : path.join(saveDir, id);
  checkLandscape(id, dir, gameSave);
  const game = new Game({
    id,
    worldDir: dir,
    saveDir: gameSave,
    // the Earth's saves from before the world.txt stamp are of the old Earth; another world's of itself
    unstamped: front ? OLD_EARTH_SAVE : `${String(info.w)}x${String(info.h)}`,
    clientDist,
    root,
    devHooks,
    ...(front ? { front, ice: true, weather, notify, devReset: devHooks ? devReset : undefined } : {}),
  });
  log(`${id}: booted in ${(performance.now() - t).toFixed(0)} ms`);
  return game;
}
/** Worlds still being generated (in the background): each joins the running server when it's made. */
const generating: WorldId[] = [];
for (const id of WORLD_IDS) {
  const dir = worldDirOf(id);
  if (id !== 'earth' && !hasWorld(dir)) {
    if (generateWorlds()) generating.push(id);
    else log(`No ${id} (${path.relative(root, dir)}: generate it, see docs/world-format.md)`);
    continue;
  }
  games.push(bootGame(id));
}
const earth = games[0];
notify.identify = (id, token) => earth.players.verify(id, token)?.id ?? null; // (the players as they are then: devReset replaces them)
for (const g of games.slice(1)) {
  earth.net.addGame(g.id, g.net);
  g.net.start();
}
/** The Moon bases (moonbases.ts): kept with the Earth's save, built in the Moon's world. */
let moonBases: MoonBases | null = null;
/** The other missions (launches.ts): probe, satellites, the Mars probe, crewed orbit. */
let launches: Launches | null = null;
/** Every flight, the landers' and the other missions' (spaceflights.ts). */
let flights: SpaceFlights | null = null;
function startMoonBases(): void {
  const moon = games.find((g) => g.id === 'moon');
  // (first: bases from before Moon survival go, once, before the flights store, MoonBases and their migrations see them)
  moonReset({ saveDir, earth, moon: moon ?? null, notify });
  flights = new SpaceFlights(path.join(saveDir, 'flights.json'));
  moonBases = new MoonBases(path.join(saveDir, 'moonbases.json'), earth, moon ?? null, Math.random, flights);
  moon?.persist.flush(); // (modules it grew or took up, moonbases.ts growOldModules: saved with the bases' stock)
  const nets = (): Net[] => games.filter((g) => g.id === 'earth' || g.id === 'moon').map((g) => g.net);
  moonBases.hooks = {
    changed: () => nets().forEach((n) => n.moonBasesChanged()),
    changedFor: (id) => nets().forEach((n) => n.moonBaseChangedFor(id)),
    toast: ({ push, ...t }) => {
      nets().forEach((n) => n.moonToast(t));
      // (once, however many worlds' pages hear the toast; each flight's steps come once, restarts and all: spaceflights.ts)
      if (push && t.playerId !== '*') void notify.sendMission(t.playerId, missionNotice(t.msg, push)).catch((e: unknown) => warn('mission push:', e));
    },
    science: (id, amount) => {
      const p = earth.players.players.get(id);
      if (p) earth.sim.creditScience(p, amount);
    },
  };
  flights.changed = moonBases.hooks.changed;
  launches = new Launches(path.join(saveDir, 'launches.json'), earth.players, Math.random, flights);
  launches.hooks = { ...moonBases.hooks, discover: (id, world) => earth.net.discoverByMission(id, world) };
  launches.site = moonBases;
  launches.placeOldInRing(); // (satellites from before their places were picked)
  moonBases.launches = launches;
  const l = launches;
  earth.sim.space = { taxBonus: (id) => (l.working(id, 'comms') ? COMMS_INCOME_BONUS : 0), warned: (id) => l.working(id, 'weather') };
  for (const n of nets()) n.moonBases = moonBases;
  earth.players.cityEnded = (p, m) => {
    moonBases?.cityEnded(p, m);
    launches?.cityEnded(p);
  };
}
startMoonBases();

/**
 * devReset (DEV_HOOKS only, for the tests): every game back to how this server booted on an empty save (Game.reset),
 * the settings back to the environment's, no weather override and no notification sign-ups. Refused on a server
 * where any world booted from a save, so a dev server's cities can't be wiped by a stray message.
 */
function devReset(): string | null {
  const saved = games.filter((g) => g.hadSave).map((g) => g.id);
  if (saved.length) return `this server booted from a save (${saved.join(', ')}); devReset only resets servers that started on an empty one`;
  for (const g of games) log(`devReset: ${g.id}: ${g.reset()} chunk(s) restored`);
  moonBases?.reset();
  launches?.reset();
  flights?.reset();
  startMoonBases(); // (the Earth's new players)
  resetConfig();
  weather.override = null;
  notify.resetForTests();
  return null;
}
try {
  await earth.net.listen(port, host);
} catch (e) {
  const err = e as NodeJS.ErrnoException;
  warn(err.code === 'EADDRINUSE' ? `Port ${port} is already in use (another server running? set PORT=...)` : `Could not listen on ${port}: ${err.message}`);
  process.exit(1);
}
for (const g of games) g.start();

/** Tick times, logged every TICK_LOG_EVERY ticks (average and slowest), so a long-running server shows its load. */
const TICK_LOG_EVERY = 60;
let tickSum = 0,
  tickMax = 0,
  tickN = 0;
const tickTimer = setInterval(() => {
  const t = performance.now();
  // each world's tick on its own: a failing one is logged, the others go on, and the next tick tries again
  for (const g of games) g.tick();
  // (the flights' steps first, a lander's touchdown before its base's life goes on; the time the Moon's: devMoon)
  if (moonBases && flights) flights.tick(moonBases.now());
  moonBases?.tick();
  launches?.tick();
  const dt = performance.now() - t;
  if (dt > tickMs / 2) warn(`Slow tick #${earth.sim.tickCount}: ${dt.toFixed(0)} ms`);
  tickSum += dt;
  tickMax = Math.max(tickMax, dt);
  if (++tickN >= TICK_LOG_EVERY) {
    log(`Ticks: ${(tickSum / tickN).toFixed(1)} ms average, ${tickMax.toFixed(0)} ms slowest over the last ${tickN} (budget ${tickMs} ms)`);
    tickSum = tickMax = tickN = 0;
  }
}, tickMs);
const flushTimer = setInterval(() => {
  for (const g of games) g.net.flushTiles();
}, TILE_FLUSH_MS);
const mapTimer = setInterval(() => {
  for (const g of games) g.mapTiles.refresh();
}, MAP_REFRESH_MS);

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`${signal} received, saving...`);
  clearInterval(tickTimer);
  clearInterval(flushTimer);
  clearInterval(mapTimer);
  for (const g of games)
    try {
      g.flush();
    } catch (e) {
      warn(`Final save of the ${g.id} failed:`, e);
    }
  for (const g of games) g.close();
  setTimeout(() => process.exit(0), 200).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// the worlds being generated, one after another, each added to the running server when it's made
void (async () => {
  for (const id of generating) {
    if (!(await generateLater(id, worldDirOf(id), root)) || shuttingDown) continue;
    try {
      const g = bootGame(id);
      games.push(g);
      earth.net.addGame(g.id, g.net);
      g.net.start();
      g.start();
      if (id === 'moon') startMoonBases();
      log(`${id}: generated and added (${g.describe(root)})`);
    } catch (e) {
      warn(`Could not add the generated ${id}:`, e);
    }
  }
})();

log(`Boot complete in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
console.log(`
  GlobalCity server
  -----------------
${games.map((g) => `  ${g.id.padEnd(10)} ${g.describe(root)}${g.id === 'earth' ? '' : canPlay(g.id) ? ', played (PLAY_WORLDS)' : ', to look at'}`).join('\n')}
  Listening  ${host}:${port}
  WebSocket  ws://localhost:${port}/ws
  HTTP       http://localhost:${port}/  (health: /health, /ATTRIBUTION.md)
${lanUrls()
  .map((u) => `  LAN        ${u}`)
  .join('\n')}
  Save dir   ${saveDir}
  Tick       every ${tickMs} ms = one simulation step (${Number(process.env.STEPS_PER_MONTH) || STEPS_PER_MONTH} to a game month)${devHooks ? '\n  DEV_HOOKS  enabled (devIgnite/devFunds accepted, random fires off)' : ''}${config.abandonDayMs !== 86_400_000 ? `\n  Day        ${config.abandonDayMs} ms (ABANDON_DAY_MS)` : ''}
`);

/** http:// URLs for every non-internal IPv4 interface, for reaching the server from the LAN. */
function lanUrls(): string[] {
  if (host !== '0.0.0.0' && host !== '::') return [`http://${host}:${port}/`];
  const out: string[] = [];
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const i of ifaces ?? []) if (i.family === 'IPv4' && !i.internal) out.push(`http://${i.address}:${port}/`);
  }
  return out.length ? out : ['(no LAN interfaces found)'];
}
