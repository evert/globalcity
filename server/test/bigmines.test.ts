// The mines grew from 3x3 to 5x5 (lunar.ts MODULES, oldSize): a save from before keeps its mines at 3x3 (buildings.ts
// reads a resized kind's size from the save, the old one when it gives none), and the server grows each one in place
// where a new one could be placed over it, or takes it up into its base's stock (moonbases.ts growOldModules). A mine
// runs with a shift of 3 or more; crew leaving the base take a mine's whole shift off it rather than leave it short.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BNCNBIT, BULLBIT, CHUNK, CUSTOMCENTRE, CUSTOMFILL, DIRT, LOMASK, MODULES, ZONEBIT, moduleKind, PWRBIT, type ModuleId } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import { Buildings } from '../src/buildings.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';

const CX = 3,
  CY = 1;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
const T0 = Date.UTC(2027, 0, 1);

/** A module of `id` laid on the world's tiles at (x, y), `size` tiles a side, as placing it did then. */
function lay(w: World, id: ModuleId, x: number, y: number, size = MODULES[id].w): void {
  for (let dy = 0; dy < size; dy++)
    for (let dx = 0; dx < size; dx++) w.set(x + dx, y + dy, dx === 1 && dy === 1 ? CUSTOMCENTRE | BNCNBIT | ZONEBIT | BULLBIT : CUSTOMFILL | BNCNBIT);
}

/** A save from before the mines grew: an ice mine with room round it (3 at work), a helium 3 mine hemmed in by solar
 *  arrays (2 at work), a habitat with an array of its own; the buildings as that save lists them (no sizes). */
function oldSave() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bigmines-'));
  const file = path.join(dir, 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', stats: {}, chunks: ['0,0'] } as unknown as PlayerRecord;
  const world = new World(512, 256);
  const ice = T(10, 10),
    he3 = T(30, 10),
    hab = T(10, 20);
  // (the helium 3 mine's 3x3 at 30..32 x 10..12, a solar array on either side of its top row: no 5x5 over it fits)
  const left = [he3[0] - 2, he3[1]] as const,
    right = [he3[0] + 3, he3[1]] as const;
  const list = [
    { kind: moduleKind('icemine'), x: ice[0], y: ice[1] },
    { kind: moduleKind('he3mine'), x: he3[0], y: he3[1] },
    { kind: moduleKind('habitat'), x: hab[0], y: hab[1] },
    { kind: moduleKind('solar'), x: left[0], y: left[1] },
    { kind: moduleKind('solar'), x: right[0], y: right[1] },
    // (the habitat's power: its crew can work)
    { kind: moduleKind('solar'), x: hab[0], y: hab[1] + 3 },
  ];
  lay(world, 'icemine', ...ice, 3);
  lay(world, 'he3mine', ...he3, 3);
  lay(world, 'habitat', ...hab);
  lay(world, 'solar', ...left);
  lay(world, 'solar', ...right);
  lay(world, 'solar', hab[0], hab[1] + 3);
  world.buildings.load(list);
  const key = (at: readonly [number, number]) => `${at[0]},${at[1]}`;
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, missions: [], stock: { solar: 1 }, crew: 6 },
        stocks: { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 },
        landers: [{ pad: null, n: 1 }],
        switches: { [key(ice)]: { on: true, night: false, workers: 3 }, [key(he3)]: { on: true, night: false, workers: 2 } },
        ice: { at: 0 },
        lifeAt: T0,
        launches: 2,
      },
    ]),
  );
  const boot = () => {
    const earth = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
    const players = { players: new Map([[p.id, p]]), science: 1e15, dirty: false } as unknown as Players;
    const mb = new MoonBases(file, { world: earth, players }, { world, players: { ownerOf: () => null } as unknown as Players });
    mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
    return mb;
  };
  return { world, p, file, ice, he3, boot };
}

describe('mines from before they grew', () => {
  it('a save without sizes loads a resized kind at its old size; one saved since keeps its own', () => {
    const b = new Buildings(512);
    b.load([{ kind: 'moon_icemine', x: 10, y: 10 }, { kind: 'moon_he3mine', x: 30, y: 10, w: 5, h: 5 } as never, { kind: 'moon_habitat', x: 50, y: 10 }]);
    expect(b.at(12, 12)?.w).toBe(3);
    expect(b.at(13, 13), 'not past its old footprint').toBeUndefined();
    expect(b.at(34, 14)?.kind).toBe('moon_he3mine');
    expect(b.resized().map((x) => x.kind)).toEqual(['moon_icemine']);
    expect(b.saveList(), 'the mines keep their sizes in the save; the rest as ever').toEqual([
      { kind: 'moon_icemine', x: 10, y: 10, w: 3, h: 3 },
      { kind: 'moon_he3mine', x: 30, y: 10, w: 5, h: 5 },
      { kind: 'moon_habitat', x: 50, y: 10 },
    ]);
  });

  it('grow in place where a new one fits, keeping their workers; else go back into the stock', () => {
    const { world, p, ice, he3, boot } = oldSave();
    const mb = boot();
    // the ice mine: 5x5 at its old corner, its tiles laid, its workers kept
    const grown = world.buildings.at(ice[0] + 4, ice[1] + 4)!;
    expect(grown).toMatchObject({ kind: 'moon_icemine', x: ice[0], y: ice[1], w: 5, h: 5 });
    expect(world.get(ice[0] + 4, ice[1] + 4) & LOMASK).toBe(CUSTOMFILL);
    expect(world.get(ice[0] + 1, ice[1] + 1) & LOMASK).toBe(CUSTOMCENTRE);
    // the helium 3 mine had no room: taken up, its tiles bare, back in the stock with its workers freed
    expect(world.buildings.at(he3[0] + 1, he3[1] + 1)).toBeUndefined();
    expect(world.get(he3[0] + 1, he3[1] + 1) & LOMASK).toBe(DIRT);
    const b = mb.mine(p, T0)!;
    expect(b.stock).toEqual({ solar: 1, he3mine: 1 });
    expect(b.life!.modules.find((m) => m.id === 'icemine')).toMatchObject({ x: ice[0], y: ice[1], workers: 3 });
    expect(b.life!.modules.some((m) => m.id === 'he3mine')).toBe(false);
    expect(b.life!.free, 'the helium 3 mine’s 2 are free').toBe(3);
    expect(world.buildings.resized()).toEqual([]);
    // saved as 5x5, and a second boot changes nothing
    expect(world.buildings.saveList().find((x) => x.kind === 'moon_icemine')).toMatchObject({ w: 5, h: 5 });
    const again = boot();
    expect(again.mine(p, T0)!.stock).toEqual({ solar: 1, he3mine: 1 });
    expect(world.buildings.at(ice[0] + 4, ice[1] + 4)?.kind).toBe('moon_icemine');
  });

  it('grows round its old footprint when its corner can’t keep, and moves its switches with it', () => {
    const { world, p, ice, boot } = oldSave();
    // a solar array right of the ice mine's old footprint: the 5x5 can't keep the corner, but centred on it, it can
    const sx = ice[0] + 4,
      sy = ice[1];
    lay(world, 'solar', sx, sy);
    world.buildings.load([{ kind: moduleKind('solar'), x: sx, y: sy }]);
    const b0 = boot().mine(p, T0)!;
    const m = b0.life!.modules.find((x) => x.id === 'icemine');
    expect(m, 'still placed').toBeDefined();
    expect([m!.x, m!.y]).not.toEqual([ice[0], ice[1]]);
    expect(m!.x + 4).toBeLessThan(sx);
    expect(m!.workers, 'its workers moved with it').toBe(3);
  });
});

describe('a mine’s shift', () => {
  it('crew leaving: an ice mine (one runs it) keeps those left', () => {
    const { p, ice, boot } = oldSave();
    const mb = boot();
    expect(mb.setSwitch(p, ice[0], ice[1], undefined, undefined, 3, undefined, T0)).toBeNull();
    // 6 crew, 3 of them in the ice mine; 4 fly home, and the 2 left go on digging
    const rec = (mb as unknown as { baseOf(id: string): { crew: number; switches: Record<string, { workers?: number }> } }).baseOf(p.id)!;
    rec.crew = 2;
    (mb as unknown as { fitWorkers(b: unknown): void }).fitWorkers(rec);
    expect(rec.switches[`${ice[0]},${ice[1]}`].workers).toBe(2);
  });
});
