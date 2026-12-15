// The Moon stats (the Moon page's dock): every base's public numbers (moonbases.ts info): its modules and parked
// landers, and all told the helium 3 its mines dug and its landers brought home, and its labs' science.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, HOME_MS, PWRBIT, MODULES, moduleKind, nextSunChange, techById, tileToLonLat, type ModuleId } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { config } from '../src/config.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import type { World } from '../src/world.ts';
import { tickFlights } from './support/flights.ts';

const T0 = Date.UTC(2027, 0, 10);
const CX = 3,
  CY = 3;
const W = 1024,
  H = 512;

/** A base on plot (CX, CY) with four crew, a helium 3 mine (its shift of three) and a lab side by side with solar
 *  arrays (one grid), a habitat for them, the first lander standing beside them and another parked, and supplies for days. */
function setup() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'moonstats-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', stats: {}, chunks: ['0,0'] } as unknown as PlayerRecord;
  const x0 = CX * CHUNK + 1,
    y0 = CY * CHUNK + 1;
  const row: ModuleId[] = ['he3mine', 'lab', 'solar', 'solar', 'solar', 'solar', 'habitat']; // (the habitat houses the crew: from the lander no one works)
  const mods: { kind: string; x: number; y: number }[] = [];
  let x = x0;
  for (const id of row) {
    mods.push({ kind: moduleKind(id), x, y: y0 });
    x += MODULES[id].w;
  }
  mods.push({ kind: moduleKind('lander'), x: x0, y: y0 + 6 });
  const key = (m: { x: number; y: number }) => `${m.x},${m.y}`;
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, missions: [], stock: {}, crew: 4 },
        // (all in the habitat's stores: more would go into supply canisters, which this world can't place)
        stocks: { water: 500, oxygen: 100, hydrogen: 0, food: 500, he3: 0 },
        // (on a pad: one leaving the bare ground would take its module off the map, which this one doesn't have)
        landers: [{ pad: '1,1', n: 2 }],
        switches: { [key(mods[0])]: { on: true, night: true, workers: 3 }, [key(mods[1])]: { on: true, night: true, workers: 1 } },
        // (by day: by night the habitat on the sun alone houses no one, and their work would be freed on load)
        lifeAt: daylight(),
      },
    ]),
  );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: techById('he3')!.cost, dirty: false } as unknown as Players;
  const moonWorld = { buildings: { list: () => mods, resized: () => [] }, get: () => 0, W, H, CX: 16, CY: 8 } as unknown as World;
  const mb = new MoonBases(file, { world, players }, { world: moonWorld, players: {} as Players });
  mb.launches = { hasDone: () => true } as unknown as Launches;
  tickFlights(mb);
  let science = 0;
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: (_id, n) => void (science += n) };
  return { mb, p, science: () => science };
}

/** The first moment from T0 on that the sun is up at the base. */
function daylight(): number {
  const { lat, lon } = tileToLonLat((CX + 0.5) * CHUNK, (CY + 0.5) * CHUNK, W, H);
  const next = nextSunChange(lat, lon, T0);
  return next.sunUp ? next.at : T0;
}

describe('the Moon stats', () => {
  it('count a base’s modules and parked landers (not the parked lander as a module)', () => {
    const { mb } = setup();
    expect(mb.list().bases[0]).toMatchObject({ modules: 7, landers: 1, parked: [{ x: 2, y: 2 }], he3Mined: 0, he3Home: 0, science: 0 });
  });

  it('add up the helium 3 dug and the labs’ science as the base lives', () => {
    const { mb, p, science } = setup();
    const t = daylight();
    mb.tick(t);
    mb.tick(t + 6 * 3_600_000);
    const life = mb.mine(p)!.life!;
    expect(life.modules.find((m) => m.id === 'he3mine')?.state, 'the mine at work').toBe('running');
    const pub = mb.list().bases[0];
    expect(pub.he3Mined).toBeGreaterThan(0);
    expect(pub.he3Mined, 'all of it still at the base').toBeCloseTo(life.stocks.he3, 6);
    expect(pub.science).toBeGreaterThan(0);
    expect(pub.science, 'what went into the world’s pool').toBe(Math.round(science()));
  });

  it('count the helium 3 that splashed down, and keep the total as the stock leaves', () => {
    const { mb, p } = setup();
    const t = daylight();
    mb.tick(t);
    mb.tick(t + 6 * 3_600_000);
    const dug = mb.list().bases[0].he3Mined!;
    // (the crew stays: the lander flies home empty but for the helium 3)
    expect(mb.sendHome(p, 0, undefined, t + 6 * 3_600_000)).toBeNull();
    expect(mb.list().bases[0]).toMatchObject({ he3Mined: dug, he3Home: 0, landers: 0 });
    mb.tick(t + 6 * 3_600_000 + Math.round(HOME_MS / config.missionSpeed));
    expect(mb.list().bases[0].he3Home).toBeCloseTo(dug, 6);
  });
});
