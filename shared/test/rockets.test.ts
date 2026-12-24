import { describe, expect, it } from 'vitest';
import { launchSteelT, manifestTonnes, MARS_BASE, mayFail, MISSION_KINDS, MISSIONS, rocketSize, type MissionKind } from '../src/index.ts';

const of = (size: string): MissionKind[] => MISSION_KINDS.filter((k) => rocketSize(k) === size);

describe('rockets', () => {
  it('take steel by size: Earth orbit (and the asteroid), other worlds, the bases’ landers', () => {
    expect(of('small').sort()).toEqual(['asteroid', 'comms', 'crewed', 'probe', 'weather']);
    expect(of('heavy').sort()).toEqual(['lander', 'marscargo', 'marscrew']);
    expect(of('medium')).toEqual(expect.arrayContaining(['mars', 'marsrover', 'venusprobe', 'venus', 'sunprobe', 'ioprobe']));
    expect((['probe', 'asteroid', 'marsrover', 'marscrew'] as const).map(launchSteelT)).toEqual([10, 12, 25, 50]);
  });

  it('may all fail on their climb but the Moon landers', () => {
    expect(MISSION_KINDS.filter((k) => !mayFail(k))).toEqual(['lander']);
  });

  it('to Mars cost the same with crew aboard or none', () => {
    expect([MISSIONS.marscargo.price, MISSIONS.marscrew.price]).toEqual([6_000_000, 6_000_000]);
  });

  it('have loads to start a Mars base with that fit', () => {
    expect(MARS_BASE.kits!.length).toBe(2);
    for (const k of MARS_BASE.kits!) expect(manifestTonnes(k, 0, MARS_BASE)).toBeLessThanOrEqual(MARS_BASE.payloadT);
  });
});
