// Helium 3 (lunarlife.ts, moonbases.ts): the mine waits for its research before a lander can carry it; a lander
// leaving a base takes all the base's helium 3 home, and its splashdown puts it in its city's stock on the Earth, up
// to what the city keeps (HE3_CITY_MAX_KG).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, HE3_CITY_MAX_KG, HOME_MS, PWRBIT, techById } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { config } from '../src/config.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import type { World } from '../src/world.ts';
import { tickFlights } from './support/flights.ts';

const T0 = Date.UTC(2027, 0, 10);

function setup(science: number, he3AtBase: number) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'he3-')), 'moonbases.json');
  const p = {
    id: 'p1',
    name: 'Mayor',
    cityName: 'Testville',
    color: '#f00',
    funds: 50_000_000,
    stats: { funds: 50_000_000 },
    chunks: ['0,0'],
  } as unknown as PlayerRecord;
  // a base in standby (no crew: its stocks stay as they are) with a lander on its pad, and a free pad
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: 3, cy: 3, missions: [], stock: {}, crew: 0 },
        stocks: { water: 0, oxygen: 0, hydrogen: 0, food: 0, he3: he3AtBase },
        landers: [{ pad: '1,1', n: 2 }],
        lifeAt: T0,
      },
    ]),
  );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science, dirty: false } as unknown as Players;
  const pads = [{ kind: 'moon_pad', x: 3 * CHUNK + 10, y: 3 * CHUNK + 10 }];
  const moonWorld = { buildings: { list: () => pads, resized: () => [] }, get: () => 0, W: 1024, H: 512, CX: 16, CY: 8 } as unknown as World;
  const mb = new MoonBases(file, { world, players }, { world: moonWorld });
  mb.launches = { hasDone: () => true } as unknown as Launches;
  tickFlights(mb);
  const toasts: string[] = [];
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => void (t.playerId === p.id && toasts.push(t.msg)), science: () => {} };
  return { mb, p, toasts };
}
const home = (now: number): number => now + Math.round(HOME_MS / config.missionSpeed);

describe('helium 3', () => {
  it('the mine needs the Helium 3 mining research to be packed', () => {
    const { mb, p } = setup(techById('he3')!.cost - 1, 0);
    expect(mb.cantLaunch(p)).toBeNull();
    expect(mb.launch(p, { he3mine: 1 }, 0, T0)).toBe('Needs Helium 3 mining research');
    const ok = setup(techById('he3')!.cost, 0);
    expect(ok.mb.launch(ok.p, { he3mine: 1 }, 0, T0)).toBeNull();
  });

  it('a lander going home takes all the base’s helium 3, into the city’s stock at splashdown', () => {
    const { mb, p, toasts } = setup(techById('he3')!.cost, 12.5);
    expect(mb.sendHome(p, 0, undefined, T0)).toBeNull();
    expect(mb.mine(p)!.homeward).toMatchObject([{ goods: { he3: 12.5 }, crew: 0 }]);
    expect(mb.mine(p)!.life?.stocks.he3 ?? 0, 'none left at the base').toBe(0);
    mb.tick(home(T0) - 1);
    expect(p.goods?.he3 ?? 0).toBe(0);
    mb.tick(home(T0));
    expect(p.goods?.he3).toBe(12.5);
    expect(toasts.join('\n')).toMatch(/Splashdown! Your lander is back from the Moon\. It brought 12\.5 kg of helium 3 home\./);
  });

  it('the city keeps HE3_CITY_MAX_KG at most: the rest is lost', () => {
    const { mb, p, toasts } = setup(techById('he3')!.cost, 30);
    p.goods = { he3: HE3_CITY_MAX_KG - 10 };
    mb.sendHome(p, 0, undefined, T0);
    mb.tick(home(T0));
    expect(p.goods?.he3).toBe(HE3_CITY_MAX_KG);
    expect(toasts.join('\n')).toMatch(/your city's tanks hold 200 kg: 20 kg was lost/);
  });
});
