// The Launch panel's locked rows (moonui.ts LaunchPanel, shared missionLock): a mission waits for the one before it,
// then for its research, named as the server's SpaceProgram gives it.
import { describe, expect, it } from 'vitest';
import { MARSBASE_MILESTONE, MISSIONS, MISSION_KINDS, missionLock, missionsShown, type MissionKind, type SpaceProgram } from '@globalcity/shared';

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

  it('what flies to a planet, and the solar watch probe, has no row until the server tells of it', () => {
    const p = program(['probe']);
    const { mars: _m, marsrover: _r, marscargo: _c, marscrew: _w, venusprobe: _p, venus: _v, sunprobe: _s, ...cant } = p.cant;
    const others = MISSION_KINDS.filter((k) => !['mars', 'marsrover', 'marscargo', 'marscrew', 'venusprobe', 'venus', 'sunprobe'].includes(k));
    expect(missionsShown(null), 'not told yet').toEqual(others);
    expect(missionsShown({ ...p, cant })).toEqual(others);
    expect(missionsShown({ ...p, cant: { ...cant, venusprobe: null } }), 'Venus found: its probe only').toEqual(
      MISSION_KINDS.filter((k) => !['mars', 'marsrover', 'marscargo', 'marscrew', 'venus', 'sunprobe'].includes(k)),
    );
    expect(missionsShown({ ...p, cant: { ...cant, sunprobe: null } }), 'the Sun found').toContain('sunprobe');
    for (const k of ['mars', 'venusprobe'] as const) expect(missionLock(k, p), k).toBeNull();
  });

  it('the Venus lander hangs from the Venus probe, right under it', () => {
    expect(MISSIONS.venus.needs).toBe('venusprobe');
    expect(MISSION_KINDS.indexOf('venus')).toBe(MISSION_KINDS.indexOf('venusprobe') + 1);
    expect(missionLock('venus', program(['probe', 'venusprobe']))).toBeNull();
    expect(missionLock('venus', program(['probe', 'venusprobe'], { venus: 'Heat-proof electronics' }))).toEqual({
      text: '🔒 Research',
      why: 'Needs Heat-proof electronics research',
    });
    expect(missionLock('venus', program(['probe', 'venus'])), 'flown before there was a probe').toBeNull();
  });

  it('the Mars crew rocket waits for the Mars base milestone, named and explained by it', () => {
    expect(MISSIONS.marscrew.lockedBy).toBe(MARSBASE_MILESTONE);
    const lock = missionLock('marscrew', program(['probe', 'mars', 'marsrover', 'marscargo']));
    expect(lock?.text).toBe(`🔒 ${MARSBASE_MILESTONE.name}`);
    expect(lock?.why).toBe(MARSBASE_MILESTONE.unlock);
    expect(lock?.milestone).toBe(MARSBASE_MILESTONE.id);
    // (before a cargo rocket too: the milestone is what it waits for)
    expect(missionLock('marscrew', program(['probe', 'mars', 'marsrover']))?.text).toBe(`🔒 ${MARSBASE_MILESTONE.name}`);
    expect(missionLock('marscrew', program(['probe', 'mars', 'marsrover', 'marscargo']), [MARSBASE_MILESTONE.id]), 'earned').toBeNull();
    // (the milestone stands for the cargo rocket before it: no "🔒 Mars cargo rocket" once it is earned)
    expect(missionLock('marscrew', program(['probe', 'mars', 'marsrover']), [MARSBASE_MILESTONE.id])).toBeNull();
    expect(missionLock('marscrew', program(['probe', 'mars', 'marsrover', 'marscargo', 'marscrew'])), 'flown before').toBeNull();
    // (missions without a milestone don't look at the city's)
    expect(missionLock('weather', program(['probe']), [MARSBASE_MILESTONE.id])).toBeNull();
  });
});
