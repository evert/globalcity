// Moon base landers need crewed orbit and the Moon base research, base or not: a city with a base from before
// the research gets no landers (no grandfathering; those bases go with the Moon reset).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PWRBIT, techById } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import type { World } from '../src/world.ts';

function setup(science: number, withBase: boolean) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'landergate-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, chunks: ['0,0'] } as unknown as PlayerRecord;
  if (withBase)
    fs.writeFileSync(
      file,
      JSON.stringify([{ id: 'b1', ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: 3, cy: 3, missions: [], stock: {}, crew: 2 }]),
    );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science } as unknown as Players;
  const moonWorld = { buildings: { list: () => [], resized: () => [] } } as unknown as World;
  const mb = new MoonBases(file, { world, players }, { world: moonWorld, players: {} as Players });
  const done = new Set<string>();
  mb.launches = { hasDone: (_id: string, k: string) => done.has(k) } as unknown as Launches;
  return { mb, p, done };
}

describe('Moon base landers', () => {
  const before = techById('moonbase')!.cost - 1;
  it('need crewed orbit, base or not', () => {
    for (const base of [false, true]) {
      const { mb, p } = setup(techById('moonbase')!.cost, base);
      expect(mb.cantLaunch(p)).toBe('First fly the crewed orbit');
    }
  });
  it('need the Moon base research, base or not', () => {
    for (const base of [false, true]) {
      const { mb, p, done } = setup(before, base);
      done.add('crewed');
      expect(mb.cantLaunch(p), base ? 'a base from before the research' : 'no base').toBe('Needs Moon base research');
    }
    const { mb, p, done } = setup(techById('moonbase')!.cost, true);
    done.add('crewed');
    expect(mb.cantLaunch(p)).toBeNull();
  });
});
