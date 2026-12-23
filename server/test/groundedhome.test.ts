// Crew over the dose limit (basecore.ts groundedHome): four of them fly home by themselves on a parked lander.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, DOSE_LIMIT, LIFE_STEP_MS, PWRBIT, copy, moduleTool, nextSunChange, tileToLonLat } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Players, PlayerRecord } from '../src/players.ts';

const CX = 3,
  CY = 1;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
const DAY_T = (() => {
  const { lat, lon } = tileToLonLat(CX * CHUNK + CHUNK / 2, CY * CHUNK + CHUNK / 2, 512, 256);
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return Math.floor((c.at + 3 * 86_400_000) / LIFE_STEP_MS) * LIFE_STEP_MS;
})();

/** A base whose crew have `dose`, with `landers` parked, after a step of its life. */
function after(dose: number[], landers: number) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'grounded-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 0, stats: {}, chunks: ['0,0'] } as unknown as PlayerRecord;
  const pads = [20, 30].slice(0, landers);
  const base = {
    id: 'b1',
    ownerId: p.id,
    cityName: 'Testville',
    mayor: 'Mayor',
    color: '#f00',
    cx: CX,
    cy: CY,
    v: 1,
    launches: landers,
    crew: dose.length,
    dose,
  };
  const stocks = { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 };
  fs.writeFileSync(
    file,
    JSON.stringify([
      { ...base, stock: { pad: 2, habitat: 1, solar: 4 }, stocks, lifeAt: DAY_T, landers: pads.map((x, i) => ({ pad: T(x, 20).join(','), n: i + 1 })) },
    ]),
  );
  const world = { buildings: { list: () => [] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 0, dirty: false } as unknown as Players;
  const mb = new MoonBases(file, { world, players }, { world: new World(512, 256) });
  const toasts: string[] = [];
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => void toasts.push(t.msg), science: () => {} };
  for (const [id, at] of [
    ['pad', T(21, 21)],
    ['pad', T(31, 21)],
    ['habitat', T(3, 3)],
    ['solar', T(3, 6)],
    ['solar', T(5, 6)],
    ['solar', T(7, 6)],
  ] as const)
    expect(mb.build(p, moduleTool(id), ...at, DAY_T).ok, id).toBe(true);
  const now = DAY_T + LIFE_STEP_MS;
  mb.tick(now);
  return { mb, p, toasts, now, mine: mb.mine(p, now)! };
}
const OVER = DOSE_LIMIT + 10;

describe('grounded crew', () => {
  it('four fly home on a parked lander, the base’s last one too; the others stay', () => {
    const { mine, toasts } = after([OVER, 0, OVER, 100, OVER, OVER], 1);
    expect(mine).toMatchObject({ crew: 2, landers: 0, stranded: null, lost: 0 });
    expect(mine.homeward).toMatchObject([{ crew: 4 }]);
    expect(mine.life!.grounded).toBe(0);
    expect(toasts).toContain(copy.moonEvents.storm.groundedHome(4, DOSE_LIMIT));
  });

  it('three wait, and so do four with no lander', () => {
    expect(after([OVER, OVER, OVER, 0], 1).mine).toMatchObject({ crew: 4, landers: 1, homeward: [], life: { grounded: 3 } });
    expect(after([OVER, OVER, OVER, OVER], 0).mine).toMatchObject({ crew: 4, homeward: [], life: { grounded: 4 } });
  });

  it('nine: two landers of four, and one waits', () => {
    const { mine } = after(Array(9).fill(OVER), 2);
    expect(mine).toMatchObject({ crew: 1, landers: 0, life: { grounded: 1 } });
    expect(mine.homeward.map((f) => f.crew)).toEqual([4, 4]);
  });

  it('a lander they left on can’t be sent home again', () => {
    const { mb, p, now } = after([OVER, OVER, OVER, 0, 0], 1);
    const b = (mb as unknown as { bases: Map<string, { dose: number[] }> }).bases.get('b1')!;
    b.dose[3] = OVER;
    expect(mb.sendHome(p, 1, { x: T(20, 20)[0], y: T(20, 20)[1] }, now + LIFE_STEP_MS)).toBe(copy.moonEvents.sendHome.yourBaseHasNoLander);
    expect(mb.mine(p, now + LIFE_STEP_MS)).toMatchObject({ crew: 1 });
  });
});
