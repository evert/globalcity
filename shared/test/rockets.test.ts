// Rockets and missions (rockets.ts, missions.ts; docs/rockets.md): the rocket equation stage by stage, Δv carried
// from leg to leg, the rules on thrust, where a rocket falls short, the design check, and the presets reaching their
// missions' goals.
import { describe, it, expect } from 'vitest';
import { G0, LEGS, MISSIONS, MISSION_KINDS, PRESETS, checkDesign, designPrice, flyDesign, lossChance, presetFor, type RocketDesign } from '../src/index.ts';

const preset = (id: string): RocketDesign => structuredClone(PRESETS.find((p) => p.id === id)!.design);

describe('the rocket equation', () => {
  it('works out one stage by hand', () => {
    // a booster engine and two small kerosene tanks: 1 + 8.5 + 2 x 5 empty, 200 t of fuel
    const r = flyDesign({ stages: [{ engines: { booster: 1 }, tanks: { keroloxS: 2 } }] }, 0, ['climb']);
    const dv = 295 * G0 * Math.log(219.5 / 19.5);
    expect(r.massT).toBeCloseTo(219.5);
    expect(r.stages[0].dv).toBeCloseTo(dv);
    expect(r.stages[0].dv).toBeCloseTo(7004, 0);
    expect(r.stages[0].twr).toBeCloseTo(7000 / (219.5 * G0));
    // not enough for the climb: it runs dry with the rest of it to go
    expect(r.failsIn).toBe('climb');
    expect(r.why).toBe('fuel');
    expect(r.failStage).toBe(0);
    expect(r.done).toBe(0);
    expect(r.short).toBeCloseTo(9400 - dv);
  });

  it('carries what a stage has left into the next leg', () => {
    const r = flyDesign(preset('comms'), 4, MISSIONS.comms.legs);
    expect(r.failsIn).toBeNull();
    expect(r.done).toBe(3);
    // every leg paid in full, between the stages
    for (const leg of MISSIONS.comms.legs) {
      const paid = r.stages.flatMap((s) => s.spent).filter((s) => s.leg === leg);
      expect(paid.reduce((t, s) => t + s.dv, 0)).toBeCloseTo(LEGS[leg].dv);
    }
    expect(r.stages.some((s) => s.spent.length > 1)).toBe(true);
    expect(r.margin).toBeGreaterThanOrEqual(0);
  });

  it('weighs each stage with everything above it', () => {
    const r = flyDesign(preset('heavyLander'), 30, MISSIONS.lander.legs);
    for (let i = 1; i < r.stages.length; i++) {
      const below = r.stages[i - 1];
      expect(r.stages[i].massT).toBeCloseTo(below.massT - below.dryT - below.fuelT);
    }
    const top = r.stages[r.stages.length - 1];
    expect(top.massT - top.dryT - top.fuelT).toBeCloseTo(30);
  });
});

describe('the rules on thrust', () => {
  it('needs 1.2 times its weight off the pad', () => {
    // one booster engine under 841.5 t: TWR 0.85
    const r = flyDesign({ stages: [{ engines: { booster: 1 }, tanks: { keroloxL: 2 } }] }, 0, ['climb']);
    expect(r.stages[0].twr).toBeLessThan(1.2);
    expect(r.failsIn).toBe('climb');
    expect(r.why).toBe('twr');
    expect(r.failStage).toBe(0);
  });

  it('needs 0.7 for a later stage still on the climb', () => {
    const r = flyDesign(
      {
        stages: [
          { engines: { booster: 2 }, tanks: { keroloxL: 1 } },
          { engines: { upper: 1 }, tanks: { hydroloxL: 2 } },
        ],
      },
      2,
      ['climb'],
    );
    expect(r.stages[0].twr).toBeGreaterThan(1.2);
    expect(r.stages[1].twr).toBeLessThan(0.7);
    expect(r.why).toBe('twr');
    expect(r.failStage).toBe(1);
    expect(r.failsIn).toBe('climb');
  });

  it('lets a weak stage burn once in orbit', () => {
    // the lander stage's TWR in the Earth's gravity is far under 0.7, but it only burns at the Moon
    const r = flyDesign(preset('heavyLander'), 30, MISSIONS.lander.legs);
    expect(r.stages[3].twr).toBeLessThan(0.7);
    expect(r.failsIn).toBeNull();
  });

  it('lands only with legs', () => {
    const d = preset('heavyLander');
    delete d.stages[3].legs;
    const r = flyDesign(d, 30, MISSIONS.lander.legs);
    expect(r.failsIn).toBe('descent');
    expect(r.why).toBe('legs');
    expect(r.failStage).toBe(3);
    expect(r.done).toBe(3);
    expect(r.short).toBeCloseTo(LEGS.descent.dv);
  });

  it('drops a stage at the Moon with what it has left, and lands on the top one', () => {
    // the heavy lander with 20 t: its injection stage has Δv to spare in lunar orbit, and is dropped there
    const r = flyDesign(preset('heavyLander'), 20, MISSIONS.lander.legs);
    const used = r.stages[2].spent.reduce((t, s) => t + s.dv, 0);
    expect(r.stages[2].dv - used).toBeGreaterThan(100);
    expect(r.failsIn).toBeNull();
    expect(r.stages[2].spent.map((s) => s.leg)).toEqual(['tli', 'loi']);
    expect(r.stages[3].spent.map((s) => s.leg)).toEqual(['descent']);
  });

  it('lands only on the top stage', () => {
    // the heavy lander without its lander stage: the injection stage would have to land
    const d = preset('heavyLander');
    d.stages.pop();
    const r = flyDesign(d, 2, MISSIONS.lander.legs);
    expect(r.failsIn).toBe('descent');
    expect(r.why).toBe('legs');
    expect(r.failStage).toBe(2);
  });

  it('needs twice its weight in the Moon’s pull to land', () => {
    const d = preset('heavyLander');
    d.stages[3].engines = { lander: 1 };
    const r = flyDesign(d, 30, MISSIONS.lander.legs);
    expect(r.failsIn).toBe('descent');
    expect(r.why).toBe('twr');
    expect(r.failStage).toBe(3);
  });
});

describe('falling short', () => {
  it('says where, and by how much', () => {
    // the light lander with 12 t instead of 8: its lander stage runs dry on the way down
    const r = flyDesign(preset('lightLander'), 12, MISSIONS.lander.legs);
    expect(r.failsIn).toBe('descent');
    expect(r.failsIn).not.toBeNull();
    expect(r.why).toBe('fuel');
    expect(r.failStage).toBe(3);
    const after = MISSIONS.lander.legs.slice(r.done + 1).reduce((t, l) => t + LEGS[l].dv, 0);
    expect(r.short).toBeGreaterThan(after);
    expect(r.short).toBeLessThanOrEqual(after + LEGS[r.failsIn!].dv);
  });
});

describe('the design check', () => {
  const ok = (d: RocketDesign): string | null => checkDesign(d);
  it('takes the presets', () => {
    for (const p of PRESETS) expect(ok(p.design)).toBeNull();
  });
  it('turns away what is no rocket', () => {
    expect(checkDesign(null)).not.toBeNull();
    expect(checkDesign({ stages: [] })).not.toBeNull();
    expect(checkDesign({ stages: 'x' })).not.toBeNull();
    expect(ok({ stages: [{ engines: {}, tanks: { keroloxS: 1 } }] })).toMatch(/engine/);
    expect(ok({ stages: [{ engines: { booster: 1 }, tanks: {} }] })).toMatch(/tank/);
    expect(checkDesign({ stages: [{ engines: { rocket: 1 }, tanks: { keroloxS: 1 } }] })).toMatch(/No such engine/);
    expect(checkDesign({ stages: [{ engines: { booster: 1 }, tanks: { keroloxS: 1.5 } }] })).not.toBeNull();
    expect(checkDesign({ stages: [{ engines: { booster: 21 }, tanks: { keroloxS: 1 } }] })).not.toBeNull();
    expect(checkDesign({ name: 'x'.repeat(31), stages: [{ engines: { booster: 1 }, tanks: { keroloxS: 1 } }] })).toBe('Bad name');
  });
  it('wants one fuel to a stage', () => {
    expect(ok({ stages: [{ engines: { booster: 1 }, tanks: { hydroloxS: 1 } }] })).toMatch(/same fuel/);
    expect(ok({ stages: [{ engines: { booster: 1, upper: 1 }, tanks: { keroloxS: 1 } }] })).toMatch(/same fuel/);
  });
  it('puts legs on the top stage only', () => {
    expect(
      ok({
        stages: [
          { engines: { booster: 1 }, tanks: { keroloxS: 1 }, legs: true },
          { engines: { upper: 1 }, tanks: { hydroloxS: 1 } },
        ],
      }),
    ).toMatch(/top stage/);
  });
  it('caps the stages', () => {
    const s = { engines: { upper: 1 }, tanks: { hydroloxS: 1 } };
    expect(ok({ stages: Array.from({ length: 7 }, () => ({ ...s })) })).toMatch(/At most 6/);
    expect(ok({ stages: Array.from({ length: 6 }, () => ({ ...s })) })).toBeNull();
  });
});

describe('the missions and their presets', () => {
  it('get there with their payloads', () => {
    for (const p of PRESETS) {
      const r = flyDesign(p.design, p.payloadT, MISSIONS[p.kind].legs);
      expect(r.failsIn, p.id).toBeNull();
    }
  });
  it('cost what the doc says', () => {
    const price = (id: string): number => designPrice(preset(id));
    expect(price('weather')).toBe(430_000);
    expect(price('comms')).toBe(600_000);
    expect(price('orbiter')).toBe(570_000);
    expect(price('lightLander')).toBe(1_647_000);
    expect(price('heavyLander')).toBe(3_914_000);
  });
  it('weigh about what the doc says at liftoff', () => {
    const mass = (id: string, t: number): number => flyDesign(preset(id), t, MISSIONS[PRESETS.find((p) => p.id === id)!.kind].legs).massT;
    expect(mass('weather', 2)).toBeCloseTo(258, -1);
    expect(mass('lightLander', 8)).toBeCloseTo(1948, -1);
    expect(mass('heavyLander', 30)).toBeCloseTo(5628, -1);
  });
  it('pick the lightest preset that carries the payload', () => {
    expect(presetFor('lander', 5)?.id).toBe('lightLander');
    expect(presetFor('lander', 10)?.id).toBe('heavyLander');
    expect(presetFor('lander', 31)).toBeNull();
    expect(presetFor('weather', 2)?.id).toBe('weather');
    for (const k of MISSION_KINDS) expect(presetFor(k, MISSIONS[k].payloadT ?? 1), k).not.toBeNull();
  });
});

describe('space hazards', () => {
  it('lose a satellite now and then, and never a lander', () => {
    expect(lossChance('lander', 365)).toBe(0);
    // about half a weather satellite's chance to be gone in a year, a geostationary one's more, an orbiter's less
    expect(lossChance('weather', 365)).toBeGreaterThan(0.4);
    expect(lossChance('weather', 365)).toBeLessThan(0.65);
    expect(lossChance('comms', 365)).toBeGreaterThan(lossChance('weather', 365));
    expect(lossChance('orbiter', 365)).toBeLessThan(lossChance('weather', 365));
    expect(lossChance('weather', 30)).toBeLessThan(lossChance('weather', 60));
  });
});
