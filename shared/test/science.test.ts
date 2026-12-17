// Research costs (science.ts): the first technology (bike lanes) takes 40,000 science, about five and a half hours for
// ten universities at standard funding, and each after it takes 1.75 times the science of the one before, or a need
// of its own.
import { describe, it, expect } from 'vitest';
import {
  TECHS,
  FIRST_TECH_NEED,
  HEATPROOF_NEED,
  withCosts,
  FIRST_LANDING_SCIENCE,
  scienceAt,
  SCIENCE_PER_STEP,
  TICK_MS,
  estimateText,
  techById,
  techIcon,
  techShown,
  techTitle,
  techUnlocksFor,
  MISSION_KINDS,
  isPlanetKind,
  type SpaceProgram,
  missionWaitsFor,
  needsResearch,
  MISSIONS,
  FUNDING_LEVELS,
  RESEARCH_COST,
  UPKEEP_UNIVERSITY,
} from '../src/index.ts';

describe('research costs', () => {
  it('bike lanes first, at 40,000: ten universities at 100% take about five and a half hours', () => {
    const perHour = 10 * scienceAt(1) * (3_600_000 / TICK_MS);
    expect(SCIENCE_PER_STEP).toBe(1);
    expect(TECHS[0]).toMatchObject({ id: 'bikelanes', need: 40_000, cost: 40_000 });
    expect(TECHS[0].need / perHour).toBeCloseTo(5.56, 2);
    expect(estimateText(TECHS[0].cost, { pool: 0, perHour, universities: 10, top: [] })).toBe('about 6 hours');
    expect(TECHS[1]).toMatchObject({ id: 'fission', need: 70_000, cost: 110_000 });
  });

  it('each next one needs 1.75 times as much, but for those with a need of their own, and the pool thresholds add up', () => {
    for (let i = 1; i < TECHS.length; i++) {
      if (TECHS[i].id !== 'heatproof') expect(TECHS[i].need / TECHS[i - 1].need).toBeCloseTo(1.75, 3);
      expect(TECHS[i].cost).toBe(TECHS[i - 1].cost + TECHS[i].need);
    }
    // in history's order, but for Space missions (Sputnik, 1957): it keeps its place after Offshore wind, as a world's
    // progress is a place in the list. The space techs after it keep their own order (a Moon base has no year yet)
    const years = TECHS.filter((t) => t.id !== 'spaceflight' && t.year !== null && !t.hiddenUntil).map((t) => t.year!);
    const space = TECHS.filter((t) => t.hiddenUntil === 'spaceflight' && t.year !== null).map((t) => t.year!);
    expect(years).toEqual([...years].sort((a, b) => a - b));
    expect(space).toEqual([...space].sort((a, b) => a - b));
  });

  it('a need of its own: Heat-proof electronics, and any after it', () => {
    expect(techById('fusion')!.cost, 'those before it cost what they did').toBe(14_314_100);
    expect(techById('heatproof')).toMatchObject({ need: HEATPROOF_NEED, cost: 14_314_100 + HEATPROOF_NEED });
    // about a week for the live world at its release
    for (const perHour of [13_000, 15_000]) {
      const days = (techById('heatproof')!.cost - 14_800_000) / perHour / 24;
      expect(days).toBeGreaterThan(6.5);
      expect(days).toBeLessThan(8.5);
    }
    const t = (id: string, need?: number) => ({ id, name: id, year: null, first: '', tools: [], ...(need ? { need } : {}) });
    expect(withCosts([t('a'), t('b', 1000), t('c', 500), t('d')]).map((x) => [x.need, x.cost])).toEqual([
      [FIRST_TECH_NEED, FIRST_TECH_NEED],
      [1000, FIRST_TECH_NEED + 1000],
      [500, FIRST_TECH_NEED + 1500],
      [875, FIRST_TECH_NEED + 2375],
    ]);
  });

  it('after spaceflight, the space techs: kept secret till it is in, appended in order', () => {
    const at = TECHS.findIndex((t) => t.id === 'spaceflight');
    expect(TECHS.slice(at + 1).map((t) => t.id)).toEqual(['weathersat', 'commsat', 'he3', 'fusion', 'heatproof']);
    const flight = techById('spaceflight')!;
    for (const t of TECHS.slice(at + 1)) {
      // (the fusion plant is the one building: its own icon)
      expect(t.tools, t.id).toEqual(t.id === 'fusion' ? ['fusion'] : []);
      if (t.id === 'heatproof') expect(t.picture).toBe('heatproof');
      else expect(techIcon(t), 'an icon all the same').toBe(t.id === 'fusion' ? 'fusion' : 'spaceport');
      expect(techShown(t, flight.cost - 1), 'secret before spaceflight').toBe(false);
      expect(techShown(t, flight.cost)).toBe(true);
    }
    expect(techTitle(techById('weathersat')!)).toBe('Weather satellites (1960)');
    expect(techTitle(techById('he3')!), 'none mined yet: no year').toBe(techById('he3')!.name);
  });

  it('gates the satellites and the landers, not the rest of the chain', () => {
    const cost = (id: string) => techById(id)!.cost;
    const open = cost('spaceflight');
    for (const k of ['probe', 'crewed'] as const) expect(missionWaitsFor(k, open), k).toBeNull();
    expect(missionWaitsFor('weather', open)).toBe('Weather satellites');
    expect(needsResearch(missionWaitsFor('weather', open)!)).toBe('Needs Weather satellites research');
    expect(missionWaitsFor('weather', cost('weathersat'))).toBeNull();
    expect(missionWaitsFor('comms', cost('weathersat'))).toBe('Communications satellites');
    expect(missionWaitsFor('lander', open), 'landers: no research of their own (Dec 15)').toBeNull();
    expect(missionWaitsFor('venusprobe', open)).toBeNull();
    expect(missionWaitsFor('venus', cost('heatproof') - 1)).toBe('Heat-proof electronics');
    expect(missionWaitsFor('venus', cost('heatproof'))).toBeNull();
  });

  it('says nothing of Venus: what Heat-proof electronics unlocks is only for a mayor told of the landers', () => {
    const t = techById('heatproof')!;
    const told = (planets: string[]): SpaceProgram =>
      ({ cant: Object.fromEntries(MISSION_KINDS.filter((k) => !isPlanetKind(k) || planets.includes(k)).map((k) => [k, null])) }) as SpaceProgram;
    expect(`${t.name} ${t.first} ${t.news}`).not.toMatch(/venus|lander|mission|planet/i);
    for (const space of [null, told([]), told(['mars']), told(['venusprobe'])]) expect(techUnlocksFor(t, space)).toBeNull();
    expect(techUnlocksFor(t, told(['venusprobe', 'venus']))).toBe('Venus landers, launched from a spaceport');
    for (const x of TECHS) if (x !== t) expect(techUnlocksFor(x, null), x.id).toBeTruthy();
  });

  it('missions add science, more up the chain; since Dec 14 (20×) far cheaper than a university, on purpose', () => {
    const chain = ['probe', 'weather', 'crewed'] as const;
    const sci = chain.map((k) => MISSIONS[k].science);
    expect(sci).toEqual([...sci].sort((a, b) => a - b));
    // a city's first Moon landing adds FIRST_LANDING_SCIENCE, and the landers themselves none; the communications
    // satellite none either: its tax bonus is its reward (Dec 15)
    expect(MISSIONS.lander.science).toBe(0);
    expect(MISSIONS.comms.science).toBe(0);
    expect(FIRST_LANDING_SCIENCE).toBe(150_000);
    expect(chain.reduce((n, k) => n + MISSIONS[k].science, FIRST_LANDING_SCIENCE)).toBe(450_000);
    // a university's science at its cheapest funding: research budget and upkeep per step, over its science per step
    const perSci = Math.min(...FUNDING_LEVELS.filter((f) => f > 0).map((f) => (RESEARCH_COST * f + UPKEEP_UNIVERSITY) / 12 / scienceAt(f)));
    // (a spaceport is the city's way to push the world's research: its crewed orbits, the mission that repeats for
    // science since Dec 14, buy it at a tenth of a university's price or less)
    expect(MISSIONS.crewed.price / MISSIONS.crewed.science, 'the crewed orbits repeat').toBeLessThan(perSci / 10);
  });
});
