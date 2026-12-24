// The Launch panel's locked rows (moonui.ts LaunchPanel, shared missionLock): a mission waits for the one before it,
// then for its research, named as the server's SpaceProgram gives it.
import { describe, expect, it } from 'vitest';
import {
  MARSBASE_MILESTONE,
  MOONBASE_MILESTONE,
  MISSIONS,
  MISSION_KINDS,
  TECHS,
  deepSpaceOpen,
  isDeepSpaceTarget,
  isPlanetKind,
  missionLock,
  missionsShown,
  techById,
  techUnlocksFor,
  type FlightInfo,
  type MissionKind,
  type SpaceProgram,
  tripOf,
} from '@globalcity/shared';
import { launchedFlight } from '../src/moonui.ts';

const program = (done: MissionKind[], research: SpaceProgram['research'] = {}): SpaceProgram => ({
  done,
  cant: Object.fromEntries(MISSION_KINDS.map((k) => [k, null])) as SpaceProgram['cant'],
  research,
  failChance: 0.2,
  nextScience: { crewed: 150_000, mars: 200_000, venusprobe: 200_000 },
  fireLevel: 0,
});

describe('a locked mission in the Launch panel', () => {
  it('waits for the mission before it first', () => {
    const p = program([], { weather: 'Weather satellites' });
    expect(missionLock('probe', p)).toBeNull();
    expect(missionLock('weather', p)).toEqual({ text: '🔒 Probe', why: 'First fly the probe' });
    expect(missionLock('lander', p)).toEqual({ text: '🔒 Crewed orbit', why: 'First fly the crewed orbit' });
  });

  it('then for its research, by name', () => {
    const p = program(['probe', 'crewed'], { weather: 'Weather satellites', comms: 'Communications satellites' });
    expect(missionLock('weather', p)).toEqual({ text: '🔒 Research', why: 'Needs Weather satellites research' });
    expect(missionLock('comms', p)).toEqual({ text: '🔒 Research', why: 'Needs Communications satellites research' });
    expect(missionLock('lander', p), 'landers need no research (Dec 15)').toBeNull();
    expect(missionLock('crewed', p), 'crewed flight needs no research of its own').toBeNull();
    expect(missionLock('weather', program(['probe'])), 'researched').toBeNull();
    expect(missionLock('mars', program([]))).toEqual({ text: '🔒 Probe', why: 'First fly the probe' });
  });

  it('what flies to a planet, the solar watch probe and the asteroid, has no row until the server tells of it', () => {
    const p = program(['probe']);
    const others = MISSION_KINDS.filter((k) => !isPlanetKind(k) && k !== 'sunprobe' && k !== 'asteroid');
    const cant = Object.fromEntries(others.map((k) => [k, null])) as SpaceProgram['cant'];
    expect(missionsShown(null), 'not told yet').toEqual(others);
    expect(missionsShown({ ...p, cant })).toEqual(others);
    expect(missionsShown({ ...p, cant: { ...cant, venusprobe: null } }), 'only those told of').toEqual(
      MISSION_KINDS.filter((k) => (!isPlanetKind(k) && k !== 'sunprobe' && k !== 'asteroid') || k === 'venusprobe'),
    );
    expect(missionsShown({ ...p, cant: { ...cant, sunprobe: null } }), 'the Sun found').toContain('sunprobe');
    expect(missionsShown({ ...p, cant: { ...cant, ioprobe: null } }), 'Io found').toEqual([...others, 'ioprobe']);
    for (const k of ['mars', 'venusprobe', 'ioprobe'] as const) expect(missionLock(k, p), k).toBeNull();
  });

  it('the Venus landers and the Mars rover wait for no probe at their planet (Dec 22)', () => {
    expect([MISSIONS.venus.needs, MISSIONS.marsrover.needs]).toEqual(['probe', 'probe']);
    expect(missionLock('marsrover', program(['probe']))).toBeNull();
    expect(MISSION_KINDS.indexOf('venus')).toBe(MISSION_KINDS.indexOf('venusprobe') + 1);
    expect(missionLock('venus', program(['probe']))).toBeNull();
    expect(missionLock('venus', program(['probe'], { venus: 'Heat-proof electronics' }))).toEqual({
      text: '🔒 Research',
      why: 'Needs Heat-proof electronics research',
    });
    expect(missionLock('venus', program(['probe', 'venus'])), 'flown before there was a probe').toBeNull();
  });

  it('the Mars crew rocket waits for the Mars base milestone, named and explained by it', () => {
    expect(MISSIONS.marscrew.lockedBy).toBe(MARSBASE_MILESTONE);
    const moon = [MOONBASE_MILESTONE.id];
    const lock = missionLock('marscrew', program(['probe', 'mars', 'marsrover', 'marscargo']), moon);
    expect(lock?.text).toBe(`🔒 ${MARSBASE_MILESTONE.name}`);
    expect(lock?.why).toBe(MARSBASE_MILESTONE.unlock);
    expect(lock?.milestone).toBe(MARSBASE_MILESTONE.id);
    // (before a cargo rocket too: the milestone is what it waits for)
    expect(missionLock('marscrew', program(['probe', 'mars', 'marsrover']), moon)?.text).toBe(`🔒 ${MARSBASE_MILESTONE.name}`);
    expect(missionLock('marscrew', program(['probe', 'mars', 'marsrover', 'marscargo']), [MOONBASE_MILESTONE.id, MARSBASE_MILESTONE.id]), 'earned').toBeNull();
    // (the milestone stands for the cargo rocket before it: no "🔒 Mars cargo rocket" once it is earned)
    expect(missionLock('marscrew', program(['probe', 'mars', 'marsrover']), [MOONBASE_MILESTONE.id, MARSBASE_MILESTONE.id])).toBeNull();
    expect(missionLock('marscrew', program(['probe', 'mars', 'marsrover', 'marscargo', 'marscrew']), moon), 'flown before').toBeNull();
    // (missions without a milestone don't look at the city's)
    expect(missionLock('weather', program(['probe']), [MARSBASE_MILESTONE.id])).toBeNull();
  });

  it('the rockets to the Mars base wait for the Moon base, but for a city that has started one', () => {
    const p = program(['probe', 'marsrover']);
    for (const k of ['marscargo', 'marscrew'] as const) {
      expect(missionLock(k, p), k).toEqual({ text: `🔒 ${MOONBASE_MILESTONE.name}`, why: MOONBASE_MILESTONE.unlock, milestone: MOONBASE_MILESTONE.id });
      expect(missionLock(k, { ...p, marsStarted: true }, [MARSBASE_MILESTONE.id]), k).toBeNull();
    }
    expect(missionLock('marscargo', p, [MOONBASE_MILESTONE.id])).toBeNull();
    for (const k of ['mars', 'marsrover'] as const) expect(missionLock(k, p), k).toBeNull();
  });
});

describe('the Custom missions tab', () => {
  const deep = techById('deepspace')!;
  it('shows once the world has Deep space probes and the city’s Mars and Venus probes got there', () => {
    expect(deepSpaceOpen(['probe', 'mars', 'venusprobe'], deep.cost)).toBe(true);
    expect(deepSpaceOpen(['probe', 'mars', 'venusprobe'], deep.cost - 1), 'not researched').toBe(false);
    expect(deepSpaceOpen(['probe', 'mars'], TECHS.at(-1)!.cost), 'no Venus probe').toBe(false);
    expect(deepSpaceOpen(['probe', 'venusprobe'], TECHS.at(-1)!.cost), 'no Mars probe').toBe(false);
  });

  it('its one probe goes to any body but the Earth, the Sun, the Moon, Mars and Venus', () => {
    const targets = MISSION_KINDS.filter(isDeepSpaceTarget);
    expect(targets).toContain('ioprobe');
    expect(targets).toContain('neptuneprobe');
    for (const k of ['moonprobe', 'mars', 'venusprobe', 'sunprobe', 'marsrover', 'probe'] as const) expect(targets, k).not.toContain(k);
    for (const k of targets) expect([MISSIONS[k].researchOnly, MISSIONS[k].tech], k).toEqual([true, 'deepspace']);
  });

  it('its research says what it unlocks to everyone', () => {
    expect(techUnlocksFor(deep, null)).toBe(deep.unlocks);
  });
});

describe('the rocket just launched', () => {
  it('is my new flight on its way out, and no one else’s', () => {
    const f = (id: string, ownerId: string, home?: true): FlightInfo =>
      ({ id, ownerId, kind: 'lander', ...(home ? { from: { on: 'moon' }, to: { on: 'earth' } } : tripOf('lander')) }) as FlightInfo;
    const before = new Set(['old']);
    expect(launchedFlight([f('old', 'me'), f('theirs', 'you'), f('crew', 'me', true)], 'me', before)).toBeUndefined();
    expect(launchedFlight([f('old', 'me'), f('theirs', 'you'), f('new', 'me')], 'me', before)?.id).toBe('new');
    expect(launchedFlight([f('new', 'me')], undefined, before)).toBeUndefined();
  });
});
