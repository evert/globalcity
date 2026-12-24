// Moon base landers need crewed orbit, base or not (the Moon base research they also needed went Dec 15). With no free
// landing pad at the base they go all the same (Dec 24).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, PAD_COUNTDOWN_MS, PWRBIT, techById } from '@globalcity/shared';
import { config } from '../src/config.ts';
import { MoonBases } from '../src/moonbases.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import type { World } from '../src/world.ts';

const PAD = { x: 3 * CHUNK + 10, y: 3 * CHUNK + 10 };

/** `base`: more of the base's save (an old save's base has its first lander, bare); `pads`: placed on its plot. */
function setup(science: number, withBase: boolean, base: object = {}, pads = 1) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'landergate-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, chunks: ['0,0'] } as unknown as PlayerRecord;
  if (withBase)
    fs.writeFileSync(
      file,
      JSON.stringify([
        { id: 'b1', ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: 3, cy: 3, missions: [], stock: {}, crew: 2, ...base },
      ]),
    );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science } as unknown as Players;
  const placed = withBase && pads ? [{ kind: 'moon_pad', ...PAD }] : [];
  const moonWorld = { buildings: { list: () => placed, resized: () => [] }, get: () => 0 } as unknown as World;
  const mb = new MoonBases(file, { world, players }, { world: moonWorld });
  const done = new Set<string>();
  mb.launches = { hasDone: (_id: string, k: string) => done.has(k) } as unknown as Launches;
  return { mb, p, done };
}

describe('Moon base landers', () => {
  it('need crewed orbit, base or not', () => {
    for (const base of [false, true]) {
      const { mb, p } = setup(techById('spaceflight')!.cost, base);
      expect(mb.cantLaunch(p)).toBe('First fly the crewed orbit');
    }
  });
  it('need no research of their own once spaceflight is in (Dec 15), base or not', () => {
    for (const base of [false, true]) {
      const { mb, p, done } = setup(techById('spaceflight')!.cost, base);
      done.add('crewed');
      expect(mb.cantLaunch(p), base ? 'a base' : 'no base').toBeNull();
    }
  });
  it('go to a landed base with a free landing pad or none', () => {
    const why = (base: object, pads: number): string | null => {
      const { mb, p, done } = setup(techById('spaceflight')!.cost, true, base, pads);
      done.add('crewed');
      return mb.cantLaunch(p);
    };
    const at = `${PAD.x},${PAD.y}`;
    expect(why({}, 1), 'a free pad').toBeNull();
    expect(why({ landers: [{ pad: at }] }, 1), 'taken').toBeNull();
    expect(why({ landers: [], missions: [{ manifest: {}, crew: 0, launchAt: 0, landAt: 1, pad: at }] }, 1), 'one on its way to it').toBeNull();
    expect(why({}, 0), 'no pad, a lander parked').toBeNull();
    expect(why({ stock: { pad: 1 } }, 0), 'and a pad in its cargo').toBeNull();
    expect(why({ landers: [] }, 0), 'no pad and no lander').toBeNull();
  });
  it('count down on the pad before their ignition: the flight from then, the pad told when it was launched', () => {
    const { mb, p, done } = setup(techById('spaceflight')!.cost, true);
    done.add('crewed');
    const was = config.countdownMs;
    config.countdownMs = PAD_COUNTDOWN_MS;
    try {
      const T = 1_800_000_000_000;
      Object.assign(p, { stats: { funds: p.funds } });
      expect(mb.launch(p, { solar: 1 }, 0, T)).toBeNull();
      const f = mb.flights.list().find((x) => x.ownerId === p.id)!;
      expect(f.launchAt).toBe(T + PAD_COUNTDOWN_MS);
      expect(mb.flights.pads(T)).toEqual([expect.objectContaining({ ownerId: p.id, orderAt: T, launchAt: T + PAD_COUNTDOWN_MS, kind: 'lander' })]);
    } finally {
      config.countdownMs = was;
    }
  });
});
