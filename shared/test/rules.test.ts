// Pure rules from shared/: plot prices and land rules, Santa's route, and the build rules on a small world.
import { describe, it, expect } from 'vitest';
import {
  crateKind,
  crateOfKind,
  moduleOfKind,
  copy,
  CHUNK,
  WORLD_W,
  WORLD_H,
  LOMASK,
  DIRT,
  RIVER,
  CLAIM_BASE_COST,
  MAX_CHUNKS_PER_PLAYER,
  MIN_LAND_TILES_FIRST_CLAIM,
  MIN_LAND_TILES_TO_CLAIM,
  SANTA_MIN_TREES,
  CUSTOM_BUILDINGS,
  MILESTONE_BUILDINGS,
  TOOLS,
  claimCost,
  minLandToClaim,
  milestonePercent,
  TECHS,
  techFor,
  nextMilestone,
  MILESTONE_LADDER,
  MILESTONE_TOTAL,
  SPECIAL_MILESTONES,
  santaRoute,
  sleighAt,
  applyBuildRules,
  isWater,
  isZoneTile,
  isParkTile,
  withoutLook,
  PARKBASE,
  PARK_SPECIALBASE,
  LASTPARK,
  FOUNTAIN,
  BULLBIT,
  BIG_PARKS,
  DISCOVERIES,
  MOONBASE_MILESTONE,
  MARSBASE_MILESTONE,
  MARS_PEOPLE,
  STEEL_MILESTONE,
  SUSTAINED_MILESTONE,
  TRAINING_MILESTONE,
  MARS_STEPS,
  HELIUM3_MILESTONE,
  VENUS_MILESTONE,
  FUSION_MILESTONE,
  ROVER_LAUNCH_MILESTONE,
  DEPOT_MILESTONE,
  TRADE_MILESTONE,
  type BuildBuilding,
  type BuildPlayer,
  type BuildWorld,
  type SantaTree,
} from '../src/index.ts';

describe('plots', () => {
  it('the first plot is free, then prices climb in steps of $500', () => {
    expect(claimCost(0)).toBe(0);
    expect(claimCost(-1)).toBe(0);
    expect(claimCost(1)).toBe(CLAIM_BASE_COST);
    for (let n = 1; n < MAX_CHUNKS_PER_PLAYER; n++) {
      expect(claimCost(n) % 500).toBe(0);
      expect(claimCost(n + 1)).toBeGreaterThan(claimCost(n));
    }
  });

  it('a first plot needs much more land than an extra one', () => {
    expect(minLandToClaim(0)).toBe(MIN_LAND_TILES_FIRST_CLAIM);
    expect(minLandToClaim(1)).toBe(MIN_LAND_TILES_TO_CLAIM);
    expect(minLandToClaim(10)).toBe(MIN_LAND_TILES_TO_CLAIM);
    expect(MIN_LAND_TILES_FIRST_CLAIM).toBeGreaterThan(MIN_LAND_TILES_TO_CLAIM);
  });
});

describe('milestones', () => {
  it('the Christmas tree is not one: every milestone can be reached in any month', () => {
    expect(MILESTONE_LADDER).not.toContain('christmastree');
    expect(nextMilestone(MILESTONE_BUILDINGS.fire.pop)?.building, 'after the fire station').toBe('police');
    const all = [
      ...MILESTONE_LADDER,
      'grandcentral',
      'science',
      ...DISCOVERIES.map((d) => d.id),
      MOONBASE_MILESTONE.id,
      TRAINING_MILESTONE.id,
      ...MARS_STEPS.map((m) => m.id),
      MARSBASE_MILESTONE.id,
      ...MARS_PEOPLE.map((m) => m.id),
      STEEL_MILESTONE.id,
      SUSTAINED_MILESTONE.id,
      HELIUM3_MILESTONE.id,
      FUSION_MILESTONE.id,
      ROVER_LAUNCH_MILESTONE.id,
      DEPOT_MILESTONE.id,
      TRADE_MILESTONE.id,
    ];
    expect(MILESTONE_TOTAL).toBe(all.length);
    const everything = TECHS.at(-1)!.cost;
    expect(milestonePercent(all, everything)).toBe(100);
    expect(milestonePercent([...all, 'christmastree'], everything)).toBe(100);
    expect(milestonePercent(['christmastree'], everything)).toBe(0);
  });

  it('each request answered on Venus is one, where its landers can fly', () => {
    const all = [...MILESTONE_LADDER, ...SPECIAL_MILESTONES],
      everything = TECHS.at(-1)!.cost;
    expect(milestonePercent([...all, VENUS_MILESTONE.id], everything), 'no lander can fly').toBe(100);
    for (const n of [0, 1, 2, 3]) expect(milestonePercent(all, everything, n)).toBe(Math.round((100 * (all.length + n)) / (all.length + 4)));
    expect(milestonePercent([...all, VENUS_MILESTONE.id], everything, 4), 'the milestone itself isn’t a fifth').toBe(100);
    expect(milestonePercent([], everything, 1)).toBe(Math.round(100 / (all.length + 4)));
  });

  it('a step that needs research counts once the world has researched it', () => {
    const all = [
      ...MILESTONE_LADDER,
      'grandcentral',
      'science',
      ...DISCOVERIES.map((d) => d.id),
      MOONBASE_MILESTONE.id,
      TRAINING_MILESTONE.id,
      ...MARS_STEPS.map((m) => m.id),
      MARSBASE_MILESTONE.id,
      ...MARS_PEOPLE.map((m) => m.id),
      STEEL_MILESTONE.id,
      SUSTAINED_MILESTONE.id,
      HELIUM3_MILESTONE.id,
      FUSION_MILESTONE.id,
      ROVER_LAUNCH_MILESTONE.id,
      DEPOT_MILESTONE.id,
      TRADE_MILESTONE.id,
    ];
    const gated = MILESTONE_LADDER.filter((b) => techFor(b));
    expect(gated).toEqual(['bikelane', 'nuclear', 'offshore', 'buried']);
    // (buried power lines are a secret till researched: not counted at all before then)
    const n = all.length - 1;
    expect(milestonePercent(all, 0), 'no research: three short').toBe(Math.round((100 * (n - 3)) / n));
    expect(milestonePercent(all, techFor('bikelane')!.cost), 'bike lanes researched: two short').toBe(Math.round((100 * (n - 2)) / n));
    expect(milestonePercent(all, techFor('nuclear')!.cost), 'and fission: one short').toBe(Math.round((100 * (n - 1)) / n));
    expect(milestonePercent(all, techFor('offshore')!.cost)).toBe(100);
    expect(
      milestonePercent(
        all.filter((b) => b !== 'buried'),
        techFor('buried')!.cost,
      ),
      'buried lines researched: one short',
    ).toBe(Math.round((100 * n) / (n + 1)));
    expect(milestonePercent(all, techFor('buried')!.cost)).toBe(100);
  });
});

describe('Santa', () => {
  const trees: SantaTree[] = [
    { x: 1000, y: 2000 },
    { x: 9000, y: 2500 },
    { x: 5000, y: 1800 },
    { x: 5000, y: 3000 },
    { x: 300, y: 2200 },
  ];

  it(`only flies with at least ${SANTA_MIN_TREES} trees`, () => {
    for (let n = 0; n < SANTA_MIN_TREES; n++) expect(santaRoute(trees.slice(0, n))).toBeNull();
    expect(santaRoute(trees.slice(0, SANTA_MIN_TREES))).not.toBeNull();
  });

  it('visits every tree, east to west', () => {
    const r = santaRoute(trees)!;
    expect(r.stops).toHaveLength(trees.length);
    for (let i = 1; i < r.stops.length; i++) expect(r.stops[i].x).toBeLessThanOrEqual(r.stops[i - 1].x);
    expect(r.period).toBeGreaterThan(r.trip);
  });

  it('always heads west, and is gone between trips', () => {
    const r = santaRoute(trees)!;
    for (const l of r.legs) expect(l.dx).toBeLessThanOrEqual(0);
    let seen = 0;
    for (let t = 0; t < r.trip; t += 250) {
      const s = sleighAt(r, t)!;
      expect(s, `sleigh at ${t} ms`).not.toBeNull();
      expect(s.vx).toBeLessThanOrEqual(0);
      expect(s.x).toBeGreaterThanOrEqual(0);
      expect(s.x).toBeLessThan(WORLD_W);
      seen++;
    }
    expect(seen).toBeGreaterThan(10);
    expect(sleighAt(r, r.trip + 1000)).toBeNull();
    expect(sleighAt(r, r.period - 1)).toBeNull();
    expect(sleighAt(r, r.period + 1000)).not.toBeNull(); // the next trip
  });
});

describe('build rules', () => {
  // one owned chunk at (4,4) with a river across rows 40..43
  const CX = 4,
    CY = 4,
    X0 = CX * CHUNK,
    Y0 = CY * CHUNK;
  class World implements BuildWorld {
    readonly W = WORLD_W;
    readonly H = WORLD_H;
    readonly tiles = new Map<number, number>();
    readonly reg = new Map<string, BuildBuilding>();
    get(x: number, y: number): number {
      return this.tiles.get(y * WORLD_W + x) ?? (y - Y0 >= 40 && y - Y0 < 44 ? RIVER : DIRT);
    }
    set(x: number, y: number, v: number): void {
      this.tiles.set(y * WORLD_W + x, withoutLook(v));
    }
    frozen(): boolean {
      return false;
    }
    readonly buildings = {
      at: (x: number, y: number) => {
        for (const b of this.reg.values()) if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return b;
        return undefined;
      },
      add: (kind: string, x: number, y: number) => {
        const d = CUSTOM_BUILDINGS[kind];
        this.reg.set(`${x},${y}`, { kind, x, y, w: d.w, h: d.h });
      },
      remove: (b: BuildBuilding) => {
        this.reg.delete(`${b.x},${b.y}`);
      },
    };
  }
  const player = (funds: number, unlocked: string[] = []): BuildPlayer => ({
    funds,
    ownsChunk: (cx, cy) => cx === CX && cy === CY,
    unlocked: () => unlocked,
    inSeason: () => true,
    railLinked: false,
    countMilestone: () => 0,
    countCustom: () => 0,
    sciencePool: Infinity,
  });
  const rng = (): number => 0;

  it('only builds on claimed land', () => {
    const r = applyBuildRules(new World(), player(1e6), 'road', X0 + CHUNK, Y0 + 5, {}, rng);
    expect(r).toMatchObject({ ok: false, msg: copy.buildRules.applyBuildRules.youCanOnlyBuildOn });
    // a zone whose footprint pokes out of the plot
    expect(applyBuildRules(new World(), player(1e6), 'residential', X0, Y0 + 5, {}, rng).ok).toBe(false);
  });

  it('a base on Mars: its landers, pads and crates; nothing on ground that is blocked', () => {
    const w = new World();
    const blocked = (x: number, y: number) => x === X0 + 20 && y === Y0 + 20;
    const on = { moonBase: true, blocked };
    expect(applyBuildRules(w, player(0), 'mars_pad', X0 + 10, Y0 + 10, on, rng).ok).toBe(true);
    const pad = w.buildings.at(X0 + 10, Y0 + 10)!;
    expect([pad.w, pad.h, moduleOfKind(pad.kind)]).toEqual([5, 5, 'pad']);
    expect(moduleOfKind('mars_lander_crew')).toBe('lander');
    expect(applyBuildRules(w, player(0), crateKind('habitat'), X0 + 30, Y0 + 30, on, rng).ok).toBe(true);
    expect(crateOfKind(w.buildings.at(X0 + 30, Y0 + 30)!.kind)).toBe('habitat');
    expect(moduleOfKind(crateKind('habitat'))).toBe(null);
    // (a 3x3 over the blocked tile, and a power line on it)
    expect(applyBuildRules(w, player(0), 'moon_lab', X0 + 21, Y0 + 21, on, rng).ok).toBe(false);
    expect(applyBuildRules(w, player(0), 'wire', X0 + 20, Y0 + 20, on, rng).ok).toBe(false);
    expect(applyBuildRules(w, player(0), 'wire', X0 + 20, Y0 + 21, on, rng).ok).toBe(true);
  });

  it('charges the tool cost and refuses without the funds', () => {
    const w = new World();
    expect(applyBuildRules(w, player(1e6), 'residential', X0 + 5, Y0 + 5, {}, rng)).toEqual({ ok: true, cost: TOOLS.residential.cost });
    expect(isZoneTile(w.get(X0 + 5, Y0 + 5))).toBe(true);
    expect(applyBuildRules(w, player(TOOLS.road.cost - 1), 'road', X0 + 20, Y0 + 5, {}, rng)).toMatchObject({ ok: false, msg: 'Not enough funds' });
  });

  it('keeps milestone buildings locked until their population', () => {
    const r = applyBuildRules(new World(), player(1e6), 'university', X0 + 10, Y0 + 10, {}, rng);
    expect(r.ok).toBe(false);
    expect(r.ok ? '' : r.msg).toMatch(new RegExp(`unlocks at ${MILESTONE_BUILDINGS.university.pop.toLocaleString('en-US')} people`));
    const w = new World();
    expect(applyBuildRules(w, player(1e6, ['university']), 'university', X0 + 10, Y0 + 10, {}, rng).ok).toBe(true);
    expect(w.reg.size).toBe(1);
  });

  it('a seaport touches open water with at least one tile', () => {
    // 4x4 from one up and left of the click; the river's first row is 40
    const at = (w: World, x: number, y: number) => applyBuildRules(w, player(1e6, ['seaport']), 'seaport', X0 + x, Y0 + y, {}, rng);
    expect(at(new World(), 10, 37).ok, 'against the river').toBe(true);
    const w = new World();
    expect(at(w, 10, 36), 'a tile away').toMatchObject({ ok: false, msg: copy.buildRules.applyBuildRules.seaportMustTouchWater });
    expect(w.tiles.size, 'nothing built').toBe(0);
    const pond = (x: number, y: number): World => {
      const p = new World();
      p.set(X0 + x, Y0 + y, RIVER);
      return p;
    };
    expect(at(pond(13, 12), 10, 10).ok, 'one tile of it beside').toBe(true);
    expect(at(pond(13, 13), 10, 10).ok, 'only at its corner').toBe(false);
    const ice = new World();
    ice.frozen = () => true;
    expect(at(ice, 10, 37).ok, 'ice').toBe(false);
  });

  it('the discoveries’ buildings: locked until then; the tidal plant on the coast, one spaceport a city', () => {
    const tidalAt = (w: World, unlocked: string[]) => applyBuildRules(w, player(1e6, unlocked), 'tidal', X0 + 10, Y0 + 38, {}, rng); // 4x3 from (9, 37): next to the river at 40
    expect(tidalAt(new World(), [])).toMatchObject({ ok: false, msg: expect.stringMatching(/unlocks when you discover the Moon/) });
    expect(tidalAt(new World(), ['discover_moon']).ok, 'by the water').toBe(true);
    const inland = applyBuildRules(new World(), player(1e6, ['discover_moon']), 'tidal', X0 + 10, Y0 + 10, {}, rng);
    expect(inland).toMatchObject({ ok: false, msg: expect.stringMatching(/on the coast/) });
    // the spaceport comes with the Moon too (Mars brought it until Dec 13 2026, and now brings nothing)
    const port = (count: number, unlocked = ['discover_moon']) => ({ ...player(1e6, unlocked), countCustom: (k: string) => (k === 'spaceport' ? count : 0) });
    expect(applyBuildRules(new World(), player(1e6), 'spaceport', X0 + 11, Y0 + 11, {}, rng)).toMatchObject({
      ok: false,
      msg: expect.stringMatching(/discover the Moon/),
    });
    expect(applyBuildRules(new World(), port(0, ['discover_mars']), 'spaceport', X0 + 11, Y0 + 11, {}, rng)).toMatchObject({
      ok: false,
      msg: expect.stringMatching(/discover the Moon/),
    });
    expect(
      applyBuildRules(new World(), port(0, ['discover_mars', 'spaceport']), 'spaceport', X0 + 11, Y0 + 11, {}, rng).ok,
      'one built before: grandfathered',
    ).toBe(true);
    const w = new World();
    expect(applyBuildRules(w, port(0), 'spaceport', X0 + 11, Y0 + 11, {}, rng).ok).toBe(true);
    expect([...w.reg.values()][0]).toMatchObject({ kind: 'spaceport', w: 9, h: 9 });
    expect(applyBuildRules(new World(), port(1), 'spaceport', X0 + 11, Y0 + 11, {}, rng)).toMatchObject({
      ok: false,
      msg: expect.stringMatching(/one per city/),
    });
    // it also needs the space missions research and 600,000 people
    const before = { ...port(0), sciencePool: techFor('spaceport')!.cost - 1 };
    expect(applyBuildRules(new World(), before, 'spaceport', X0 + 11, Y0 + 11, {}, rng)).toMatchObject({
      ok: false,
      msg: expect.stringMatching(/space missions/),
    });
    expect(applyBuildRules(new World(), { ...port(0), peakPop: 599_999 }, 'spaceport', X0 + 11, Y0 + 11, {}, rng)).toMatchObject({
      ok: false,
      msg: expect.stringMatching(/600,000 people/),
    });
    expect(applyBuildRules(new World(), { ...port(0), peakPop: 600_000 }, 'spaceport', X0 + 11, Y0 + 11, {}, rng).ok).toBe(true);
  });

  it('lays a park on its own as any of them, all about as likely', () => {
    const w = new World();
    let s = 3;
    const seeded = (n: number): number => {
      s = (s * 16807) % 2147483647;
      return s % (n + 1);
    };
    const seen = new Map<number, number>();
    for (let y = Y0 + 2; y < Y0 + 32; y++)
      for (let x = X0 + 2; x < X0 + 32; x++) {
        expect(applyBuildRules(w, player(1e6), 'park', x, y, {}, seeded).ok).toBe(true);
        const id = w.get(x, y) & LOMASK;
        seen.set(id, (seen.get(id) ?? 0) + 1);
      }
    expect(seen.size, 'every park design and the fountain').toBe(LASTPARK - PARKBASE + 2);
    for (const n of seen.values()) expect(n, 'about 900 / 18 = 50 each').toBeGreaterThan(25);
  });

  it('lays parks in a dragged box: mostly plain lawn, now and then something special, all of them bulldozable', () => {
    const w = new World();
    let s = 1;
    const seeded = (n: number): number => {
      s = (s * 16807) % 2147483647;
      return s % (n + 1);
    };
    let plain = 0,
      special = 0;
    for (let y = Y0 + 2; y < Y0 + 22; y++)
      for (let x = X0 + 2; x < X0 + 22; x++) {
        expect(applyBuildRules(w, player(1e6), 'park', x, y, { fill: true }, seeded).ok).toBe(true);
        const v = w.get(x, y),
          id = v & LOMASK;
        expect(isParkTile(id), `tile ${id} is a park`).toBe(true);
        expect(v & BULLBIT).toBeTruthy();
        if (id >= PARKBASE && id < PARK_SPECIALBASE) plain++;
        else if ((id >= PARK_SPECIALBASE && id <= LASTPARK) || id === FOUNTAIN) special++;
      }
    expect(plain + special).toBe(400);
    expect(special, 'some special parks').toBeGreaterThan(10);
    expect(special, 'but far fewer than plain ones').toBeLessThan(80);
    expect(applyBuildRules(w, player(1e6), 'bulldozer', X0 + 5, Y0 + 5, {}, rng).ok).toBe(true);
    expect(w.get(X0 + 5, Y0 + 5) & LOMASK).toBe(DIRT);
  });

  it("keeps Micropolis' fountain out of dragged parks", () => {
    const w = new World();
    let s = 7;
    const seeded = (n: number): number => {
      s = (s * 16807) % 2147483647;
      return s % (n + 1);
    };
    let fountains = 0;
    for (let y = Y0 + 2; y < Y0 + 22; y++)
      for (let x = X0 + 2; x < X0 + 22; x++) {
        expect(applyBuildRules(w, player(1e6), 'park', x, y, { fill: true }, seeded).ok).toBe(true);
        if ((w.get(x, y) & LOMASK) === FOUNTAIN) fountains++;
      }
    expect(fountains).toBe(0);
  });

  it('lays a 2x2 park of the design asked for, as one building the bulldozer clears whole', () => {
    const w = new World();
    // anchored at its south-east tile: this one covers (X0+30, Y0+10) to (X0+31, Y0+11)
    expect(applyBuildRules(w, player(1e6), 'bigpark', X0 + 31, Y0 + 11, { variant: 3 }, rng)).toEqual({ ok: true, cost: TOOLS.bigpark.cost });
    expect([...w.reg.values()]).toEqual([{ kind: BIG_PARKS[3], x: X0 + 30, y: Y0 + 10, w: 2, h: 2 }]);
    expect(applyBuildRules(w, player(1e6), 'bigpark', X0 + 32, Y0 + 12, {}, rng).ok, 'not on top of another').toBe(false);
    expect(applyBuildRules(w, player(1e6), 'bulldozer', X0 + 30, Y0 + 10, {}, rng).ok).toBe(true);
    expect(w.reg.size).toBe(0);
  });

  it('bridges water, and bulldozing the bridge leaves water', () => {
    const w = new World();
    const y = Y0 + 41;
    expect(applyBuildRules(w, player(1e6), 'bulldozer', X0 + 30, y, {}, rng)).toMatchObject({ ok: false, msg: "Can't bulldoze open water" });
    expect(applyBuildRules(w, player(1e6), 'road', X0 + 30, y, {}, rng).ok).toBe(true);
    expect(w.get(X0 + 30, y) & LOMASK).not.toBe(RIVER);
    expect(applyBuildRules(w, player(1e6), 'bulldozer', X0 + 30, y, {}, rng).ok).toBe(true);
    expect(isWater(w.get(X0 + 30, y))).toBe(true);
  });
});

describe('power units', () => {
  it('shows power as watts: 1 unit is 1 MW', async () => {
    const { fmtPower } = await import('../src/constants.ts');
    expect(fmtPower(0)).toBe('0 MW');
    expect(fmtPower(40)).toBe('40 MW');
    expect(fmtPower(400)).toBe('400 MW');
    expect(fmtPower(1200)).toBe('1.2 GW');
    expect(fmtPower(19_200)).toBe('19.2 GW');
    expect(fmtPower(1_150_000)).toBe('1.15 TW');
  });

  it("shows two amounts with the unit once, the larger one's", async () => {
    const { fmtPowerPair } = await import('../src/constants.ts');
    expect(fmtPowerPair(0, 0)).toBe('0 / 0 MW');
    expect(fmtPowerPair(120, 400)).toBe('120 / 400 MW');
    expect(fmtPowerPair(800, 1200)).toBe('0.8 / 1.2 GW');
    expect(fmtPowerPair(1000, 5000)).toBe('1 / 5 GW');
    expect(fmtPowerPair(19_200, 400)).toBe('19.2 / 0.4 GW');
  });
});
