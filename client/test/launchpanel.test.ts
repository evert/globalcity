// The Launch panel's locked rows (moonui.ts LaunchPanel, shared missionLock): a mission waits for the one before it,
// then for its research, named as the server's SpaceProgram gives it.
import { describe, expect, it } from 'vitest';
import { MISSION_KINDS, missionLock, type MissionKind, type SpaceProgram } from '@globalcity/shared';

const program = (done: MissionKind[], research: SpaceProgram['research'] = {}): SpaceProgram => ({
  done,
  cant: Object.fromEntries(MISSION_KINDS.map((k) => [k, null])) as SpaceProgram['cant'],
  research,
  failChance: 0.2,
});

describe('a locked mission in the Launch panel', () => {
  it('waits for the mission before it first', () => {
    const p = program([], { weather: 'Weather satellites' });
    expect(missionLock('probe', p)).toBeNull();
    expect(missionLock('weather', p)).toEqual({ text: '🔒 Probe', why: 'First fly the probe' });
    expect(missionLock('lander', p)).toEqual({ text: '🔒 Moon landing', why: 'First fly the Moon landing' });
  });

  it('then for its research, by name', () => {
    const p = program(['probe', 'crewed', 'landing'], { weather: 'Weather satellites', comms: 'Communications satellites', lander: 'Moon base' });
    expect(missionLock('weather', p)).toEqual({ text: '🔒 Research', why: 'Needs Weather satellites research' });
    expect(missionLock('comms', p)).toEqual({ text: '🔒 Research', why: 'Needs Communications satellites research' });
    expect(missionLock('lander', p)).toEqual({ text: '🔒 Research', why: 'Needs Moon base research' });
    expect(missionLock('crewed', p), 'crewed flight needs no research of its own').toBeNull();
    expect(missionLock('weather', program(['probe'])), 'researched').toBeNull();
    expect(missionLock('mars', program([], { mars: 'Space probes' }))).toEqual({ text: '🔒 Probe', why: 'First fly the probe' });
    expect(missionLock('mars', program(['probe'], { mars: 'Space probes' }))).toEqual({ text: '🔒 Research', why: 'Needs Space probes research' });
  });
});
