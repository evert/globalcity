// The control centre is disabled till it does something (lunar.ts MODULES): it can't be packed, and the core base
// (the Moon base milestone) no longer needs one. A save from before keeps a placed one on the map, idle: its worker is
// freed on load, and it draws no power. One still waiting at the base or on its way is dropped; taken up, one is gone.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BNCNBIT, BULLBIT, CHUNK, CUSTOMCENTRE, CUSTOMFILL, MODULES, PWRBIT, ZONEBIT, moduleKind, moduleTool, type ModuleId } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';

const CX = 3,
  CY = 1;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
const T0 = Date.UTC(2027, 0, 1);

/** A module of `id` laid on the world's tiles with its top-left corner at (x, y), as placing it did then. */
function lay(w: World, id: ModuleId, x: number, y: number): void {
  for (let dy = 0; dy < MODULES[id].h; dy++)
    for (let dx = 0; dx < MODULES[id].w; dx++) w.set(x + dx, y + dy, dx === 1 && dy === 1 ? CUSTOMCENTRE | BNCNBIT | ZONEBIT | BULLBIT : CUSTOMFILL | BNCNBIT);
}

/** A save from before: a control centre placed with its worker, a solar array beside it, another control centre
 *  waiting with the core base's modules, and a third on a lander on its way. */
function oldSave() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nocontrol-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', stats: {}, chunks: ['0,0'] } as unknown as PlayerRecord;
  const world = new World(512, 256);
  const ctl = T(10, 10),
    sun = T(13, 10);
  lay(world, 'control', ...ctl);
  lay(world, 'solar', ...sun);
  world.buildings.load([
    { kind: moduleKind('control'), x: ctl[0], y: ctl[1] },
    { kind: moduleKind('solar'), x: sun[0], y: sun[1] },
  ]);
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, crew: 4 },
        stock: { control: 1, habitat: 1, lab: 1, hydroponics: 1, solar: 1 },
        missions: [{ manifest: { control: 1, food: 1 }, crew: 0, launchAt: T0, landAt: T0 + 1e12, n: 3, pad: null }],
        stocks: { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 },
        landers: [{ pad: null, n: 1 }],
        switches: { [`${ctl[0]},${ctl[1]}`]: { on: true, night: true, workers: 1 } },
        lifeAt: T0,
        launches: 3,
      },
    ]),
  );
  const earth = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 0, dirty: false } as unknown as Players;
  const mb = new MoonBases(file, { world: earth, players }, { world });
  mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  const build = (id: ModuleId | 'bulldozer', at: [number, number]) => mb.build(p, id === 'bulldozer' ? 'bulldozer' : moduleTool(id), ...at, T0);
  const rec = () => (mb as unknown as { baseOf(id: string): { complete?: boolean; switches: Record<string, { workers?: number }> } }).baseOf(p.id);
  return { mb, p, ctl, build, rec };
}

describe('the control centre, disabled', () => {
  it('a placed one stays, idle: its worker freed, no power drawn; none waiting or on its way', () => {
    const { mb, p, ctl, build, rec } = oldSave();
    const b = mb.mine(p, T0)!;
    expect(b.stock, 'the waiting one dropped').toEqual({ habitat: 1, lab: 1, hydroponics: 1, solar: 1 });
    expect(mb.flights.all()[0].manifest, 'and the one on its way (its supplies from the 100 kg unit to kg)').toEqual({ food: 100 });
    const c = b.life!.modules.find((m) => m.id === 'control')!;
    expect(c, 'still on the map').toMatchObject({ x: ctl[0], y: ctl[1], workers: 0 });
    expect(rec().switches[`${ctl[0]},${ctl[1]}`].workers, 'its worker freed').toBeUndefined();
    expect(b.life!.power.load, 'it draws nothing').toBe(0);
    expect(mb.setSwitch(p, ctl[0], ctl[1], undefined, undefined, 1, undefined, T0)).toMatch(/No one works in the control centre/);
    expect(build('control', T(20, 20)).msg).toMatch(/No control centre at the base/);
  });

  it('the core base is the milestone without one; taken up, one is gone', () => {
    const { mb, p, ctl, build, rec } = oldSave();
    // (told once, the milestone theirs by then: a Mars base may open with it, game.ts)
    const told: boolean[] = [];
    mb.milestone = (id) => id === p.id && told.push(!!p.moonBase);
    for (const [id, at] of [
      ['habitat', T(2, 2)],
      ['lab', T(6, 2)],
      ['hydroponics', T(2, 6)],
    ] as const) {
      expect(rec().complete, `not before the ${id}`).toBeFalsy();
      expect(build(id, at).ok).toBe(true);
    }
    // (the solar array: the old save's)
    expect(rec().complete).toBe(true);
    expect(p.moonBase).toBe(true);
    expect(told).toEqual([true]);
    expect(build('bulldozer', [ctl[0] + 1, ctl[1] + 1]).ok).toBe(true);
    const b = mb.mine(p, T0)!;
    expect(b.life!.modules.some((m) => m.id === 'control')).toBe(false);
    expect(b.stock.control, 'not back in the stock').toBeUndefined();
  });
});
