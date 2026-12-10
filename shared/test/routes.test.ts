import { describe, it, expect } from 'vitest';
import {
  findRoute,
  routeZoneKind,
  isRoad,
  isBikeRoad,
  isLevelCrossing,
  ROUTE_BUDGET,
  RAIL_ROUTE_COST,
  ZONEBIT,
  FREEZ,
  COMCLR,
  INDCLR,
  RESBASE,
  ROADS,
  HRAIL,
  HRAILROAD,
  BIKE_GREEN_BASE,
  ROADBASE,
  HOUSE,
  CUSTOMFILL,
  CITYHALLBASE,
  JOB_BUILDINGS,
  SCHOOLBASE,
  HOSPITALBASE,
  POLICESTBASE,
  FIRESTBASE,
  STADIUMBASE,
  PORTBASE,
  AIRPORTBASE,
  COALBASE,
  NUCLEARBASE,
  RADAR0,
  FOOTBALLGAME1,
  WINDBASE,
  OFFSHOREBASE,
  PARKBASE,
} from '../src/index.ts';

const BIKE_ROAD = BIKE_GREEN_BASE + (ROADS - ROADBASE);

/** A small map: tiles set by hand, empty elsewhere. Reading outside w x h fails the test. */
function grid(w: number, h: number) {
  const t = new Map<number, number>();
  return {
    set: (x: number, y: number, v: number) => t.set(y * w + x, v),
    get: (x: number, y: number): number => {
      if (x < 0 || y < 0 || x >= w || y >= h) throw new Error(`read outside the map: ${x},${y}`);
      return t.get(y * w + x) ?? 0;
    },
    opts: { w, h },
  };
}

/** Homes centred at (2, 2); a line of `kind` from their bottom side, (1, 4) to (last, 4); shops beyond it at
 *  (last + 1, 4). The tile at x costs x - 2 tiles of road from the zone. */
function line(last: number, kind: number, w = 300) {
  const g = grid(w, 8);
  g.set(2, 2, FREEZ | ZONEBIT);
  for (let x = 1; x <= last; x++) g.set(x, 4, kind);
  g.set(last + 1, 4, COMCLR | ZONEBIT);
  return g;
}

describe('routeZoneKind', () => {
  it('names the zone a centre tile belongs to', () => {
    expect(routeZoneKind(FREEZ | ZONEBIT)).toBe('res');
    expect(routeZoneKind(COMCLR | ZONEBIT)).toBe('com');
    expect(routeZoneKind(INDCLR | ZONEBIT)).toBe('ind');
  });
  it('is null off the centre or for anything else', () => {
    expect(routeZoneKind(FREEZ)).toBeNull();
    expect(routeZoneKind(RESBASE)).toBeNull();
    expect(routeZoneKind(ROADS | ZONEBIT)).toBeNull();
    expect(routeZoneKind(0)).toBeNull();
  });
});

describe('findRoute', () => {
  it('noRoad without a road or track touching the zone', () => {
    const g = grid(20, 8);
    g.set(2, 2, FREEZ | ZONEBIT);
    g.set(5, 2, ROADS); // two tiles off the side: not touching
    g.set(6, 2, COMCLR | ZONEBIT);
    expect(findRoute(g.get, 2, 2, 'res', g.opts)).toBe('noRoad');
  });

  it('none when the road leads to nothing the zone needs', () => {
    const g = line(10, ROADS);
    g.set(11, 4, FREEZ | ZONEBIT); // more homes: homes need jobs
    expect(findRoute(g.get, 2, 2, 'res', g.opts)).toBe('none');
    // shops and industry need homes
    g.set(2, 2, INDCLR | ZONEBIT);
    expect(findRoute(g.get, 2, 2, 'ind', g.opts)).toBe('ok');
  });

  it('homes reach industry too, and any tile of the zone counts', () => {
    const g = line(6, ROADS);
    g.set(7, 4, HOUSE); // a house is homes, not jobs
    expect(findRoute(g.get, 2, 2, 'res', g.opts)).toBe('none');
    g.set(7, 4, INDCLR + 1); // an industrial zone's edge tile
    expect(findRoute(g.get, 2, 2, 'res', g.opts)).toBe('ok');
  });

  it('goes as far as the budget in road tiles, and no further', () => {
    expect(findRoute(line(2 + ROUTE_BUDGET, ROADS).get, 2, 2, 'res', { w: 300, h: 8 })).toBe('ok');
    expect(findRoute(line(3 + ROUTE_BUDGET, ROADS).get, 2, 2, 'res', { w: 300, h: 8 })).toBe('none');
    expect(findRoute(line(12, ROADS).get, 2, 2, 'res', { w: 300, h: 8, budget: 10 })).toBe('ok');
    expect(findRoute(line(13, ROADS).get, 2, 2, 'res', { w: 300, h: 8, budget: 10 })).toBe('none');
  });

  it('rail costs RAIL_ROUTE_COST of a road tile, and says the route rides a train', () => {
    const far = 10 / RAIL_ROUTE_COST; // rail tiles in a budget of 10
    const out = { rail: false };
    expect(findRoute(line(2 + far, HRAIL).get, 2, 2, 'res', { w: 300, h: 8, budget: 10, out })).toBe('ok');
    expect(out.rail).toBe(true);
    expect(findRoute(line(3 + far, HRAIL).get, 2, 2, 'res', { w: 300, h: 8, budget: 10 })).toBe('none');
    // by road: no train
    const road = { rail: true };
    expect(findRoute(line(8, ROADS).get, 2, 2, 'res', { w: 300, h: 8, out: road })).toBe('ok');
    expect(road.rail).toBe(false);
  });

  it("a level crossing on a road route isn't a train ride", () => {
    const g = line(8, ROADS);
    g.set(5, 4, HRAILROAD);
    const out = { rail: true };
    expect(findRoute(g.get, 2, 2, 'res', { ...g.opts, out })).toBe('ok');
    expect(out.rail).toBe(false);
  });

  it('road and rail connect where they touch', () => {
    const g = line(20, ROADS);
    for (let x = 6; x <= 15; x++) g.set(x, 4, HRAIL);
    const out = { rail: false };
    expect(findRoute(g.get, 2, 2, 'res', { ...g.opts, out })).toBe('ok');
    expect(out.rail).toBe(true);
  });

  it('`way` limits the tiles a trip may use: on foot no trains, by bike only bike lanes', () => {
    const onFoot = (v: number): boolean => isRoad(v) || isLevelCrossing(v);
    const onBike = (v: number): boolean => isBikeRoad(v) || isLevelCrossing(v);
    const rail = line(6, HRAIL);
    expect(findRoute(rail.get, 2, 2, 'res', { ...rail.opts, way: onFoot })).toBe('noRoad');
    const mixed = line(10, ROADS);
    for (let x = 1; x <= 10; x++) if (x !== 6) mixed.set(x, 4, BIKE_ROAD);
    expect(findRoute(mixed.get, 2, 2, 'res', { ...mixed.opts, way: onFoot })).toBe('ok'); // bike lanes are roads
    expect(findRoute(mixed.get, 2, 2, 'res', { ...mixed.opts, way: onBike })).toBe('none'); // one plain road tile
    mixed.set(6, 4, HRAILROAD);
    expect(findRoute(mixed.get, 2, 2, 'res', { ...mixed.opts, way: onBike })).toBe('ok'); // crossing the tracks
    expect(findRoute(mixed.get, 2, 2, 'res', { ...mixed.opts, way: onBike, budget: 5 })).toBe('none');
  });

  it('stays inside the given world: never reads past an edge, never wraps to the next row', () => {
    // a zone in the top-left corner (its sides' tiles off the top and left edges), its road to the right edge;
    // shops two rows down, not beside it
    const g = grid(12, 6);
    g.set(1, 1, FREEZ | ZONEBIT);
    for (let x = 0; x < 12; x++) g.set(x, 3, ROADS);
    g.set(0, 5, COMCLR | ZONEBIT);
    expect(findRoute(g.get, 1, 1, 'res', g.opts)).toBe('none');
    g.set(11, 4, COMCLR | ZONEBIT);
    expect(findRoute(g.get, 1, 1, 'res', g.opts)).toBe('ok');
    // a zone in the bottom-right corner, its road down the left of it to the bottom edge
    const c = grid(6, 6);
    c.set(4, 4, FREEZ | ZONEBIT);
    for (let y = 0; y < 6; y++) c.set(2, y, ROADS);
    c.set(1, 0, COMCLR | ZONEBIT);
    expect(findRoute(c.get, 4, 4, 'res', c.opts)).toBe('ok');
  });
});

describe('almost every building has jobs', () => {
  /** homes at (2, 2) on a road to (10, 4), and at (11, 4) a tile of something else */
  const road = (v: number) => {
    const g = line(10, ROADS);
    g.set(11, 4, v);
    return g;
  };

  it('the city hall, the school and the Micropolis buildings, but not the wind farms', () => {
    for (const [name, t] of Object.entries({
      CITYHALLBASE,
      SCHOOLBASE,
      HOSPITALBASE,
      POLICESTBASE,
      FIRESTBASE,
      STADIUMBASE,
      PORTBASE,
      AIRPORTBASE,
      COALBASE,
      NUCLEARBASE,
      RADAR0,
      FOOTBALLGAME1,
    })) {
      const g = road(t);
      expect(findRoute(g.get, 2, 2, 'res', g.opts), name).toBe('ok');
    }
    for (const [name, t] of Object.entries({ WINDBASE, OFFSHOREBASE, PARKBASE })) {
      const g = road(t);
      expect(findRoute(g.get, 2, 2, 'res', g.opts), name).toBe('none');
    }
  });

  it(`the custom ones (${[...JOB_BUILDINGS].join(', ')}), and no other custom building`, () => {
    for (const kind of JOB_BUILDINGS) {
      const g = road(CUSTOMFILL);
      expect(findRoute(g.get, 2, 2, 'res', { ...g.opts, buildingAt: () => kind }), kind).toBe('ok');
    }
    const g = road(CUSTOMFILL);
    expect(findRoute(g.get, 2, 2, 'res', { ...g.opts, buildingAt: () => 'park_pond' })).toBe('none');
    expect(findRoute(g.get, 2, 2, 'res', g.opts), 'unknown without the custom layer').toBe('none');
  });
});
