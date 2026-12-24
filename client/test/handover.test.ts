// A flight followed from the space view down to a world's flat map, and up from it (journey.ts): on every world a craft
// comes down on or lifts off from, whatever its size and the screen's, the camera keeps following and the craft stays in
// view. The real Journey and the Renderer's own following; the space view and the drawing are stood in for.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LIFTOFF_MS,
  MISSIONS,
  MISSION_KINDS,
  VENUS_H,
  VENUS_W,
  WORLD_IDS,
  configureWorld,
  groundLegs,
  onPad,
  withDrops,
  DROP_MS,
  EARTH_H,
  EARTH_W,
  MOON_H,
  MOON_W,
  type FlightInfo,
  type GroundLeg,
  type MissionKind,
  type WorldId,
  tripOf,
  type FlightPlace,
} from '@globalcity/shared';

vi.mock('../src/globe.ts', () => ({ DESCEND_MS: 2000 }));
vi.stubGlobal(
  'Image',
  class {
    src = '';
  },
);
vi.stubGlobal('location', { search: '', hash: '', pathname: '/' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
vi.stubGlobal('__BUILD_VERSION__', 'dev');
const { Renderer } = await import('../src/renderer.ts');
const { Journey } = await import('../src/journey.ts');
const { TILE_MODE_ZOOM } = await import('../src/zoom.ts');

const T = Date.UTC(2026, 11, 15);
const SIZE: Record<WorldId, [number, number]> = { earth: [EARTH_W, EARTH_H], moon: [MOON_W, MOON_H], mars: [8192, 4096], venus: [VENUS_W, VENUS_H] };
const SCREENS = [
  [390, 780],
  [1280, 720],
  [2560, 1440],
  [3840, 2400],
] as const;

/** Every way to fly: each mission, and a lander's way home. */
const flights = (): FlightInfo[] => {
  const make = (kind: MissionKind, o: Partial<FlightInfo> = {}): FlightInfo => {
    const m = MISSIONS[kind],
      arriveAt = T + Math.max(LIFTOFF_MS * 4, m.flightMs / 500),
      leaveAt = m.stayMs === null ? null : arriveAt + m.stayMs / 500;
    return {
      ...{ id: kind, kind, ownerId: 'a', cityName: 'A', mayor: 'A', color: '#fff', crew: m.crew, ...tripOf(kind, { x: 4000, y: 1500 }, { x: 4100, y: 1520 }) },
      ...{ launchAt: T, arriveAt, leaveAt, endAt: leaveAt === null ? null : leaveAt + m.homeMs / 500 },
      ...o,
    };
  };
  const base = { cx: 20, cy: 10 },
    spot: FlightPlace = { on: 'moon', at: onPad({ x: 1300, y: 660 }) };
  // (a Venus lander, let go by its ship)
  const drop = { n: 1, x: 700, y: 240, at: T + DROP_MS };
  return [
    ...withDrops([make('venus', { venus: { left: 4, drop } })], T).filter((f) => f.drop),
    ...MISSION_KINDS.map((k) => make(k, k === 'lander' ? { ...base, to: spot } : {})),
    make('lander', { ...base, id: 'home', from: spot, to: { on: 'earth', at: { x: 4100, y: 1520 } } }),
  ];
};
const legs = flights().flatMap((f) => groundLegs(f).map((leg) => ({ f, leg })));

/** The page: its map (the Renderer's camera and following, nothing drawn) and the space view over it. */
function page(world: WorldId, w: number, h: number, f: FlightInfo, leg: GroundLeg, open = true, me = 'a') {
  configureWorld(...SIZE[world]);
  const heard: (() => void)[] = [];
  // oxlint-disable-next-line typescript/no-explicit-any
  const r: any = Object.assign(Object.create(Renderer.prototype), {
    ...{ cssW: w, cssH: h, dpr: 1, cam: { x: leg.x, y: leg.y, zoom: 1 }, track: null, trackFrom: null, trackGlide: null, trackSettled: 0, settleTimer: null },
    ...{ invalidate() {}, invalidateMoving() {}, emit: (e: string) => e === 'camera' && heard.forEach((x) => x()) },
    render() {
      r.wall = Date.now();
      r.stepTrack(performance.now());
    },
  });
  // (the ground under it in space: well off its spot still)
  const under = { x: (leg.x + 110) % SIZE[world][0], y: leg.y - 40 };
  const globe = {
    isShown: false,
    supported: true,
    cockpitOn: false,
    going: null as { at: number; done: () => void } | null,
    handoverZoom: () => (Math.min(w, h) * 2.2 * 2 * Math.PI) / SIZE[world][0] / 16,
    warm: () => true,
    craftTile: () => under,
    orbiting: () => null,
    riseTo(id: string) {
      this.isShown = true;
      journey.followed(id);
    },
    show() {
      this.isShown = true;
    },
    follow: (id: string) => journey.followed(id),
    middle: null as { x: number; y: number } | null,
    toGround(tile: () => { x: number; y: number }, done: () => void) {
      this.middle = tile();
      this.going = { at: performance.now() + 2000, done };
    },
    hide() {
      this.isShown = false;
      journey.followed(null);
    },
    letGo() {},
  };
  const host = {
    state: { here: { world }, worlds: WORLD_IDS, moonBases: [], canLookAt: () => open, me: { id: me } },
    renderer: r,
    globeShown() {},
    flights: () => ({ list: [f], offset: 0 }),
    spaceLocked: () => false,
    watch() {},
    stay() {},
  };
  const journey = new Journey(globe as never, host as never);
  // (main.ts: the map flown into a city closes the space view, and nothing is followed any more)
  heard.push(() => {
    if (globe.isShown && r.isTileMode() && !journey.quiet) {
      journey.letGo();
      globe.isShown = false;
    }
  });
  /** A frame of it; how far the craft is drawn from the middle of the map (CSS px), or null in space. */
  const frame = (): number | null => {
    vi.advanceTimersByTime(16);
    if (globe.going && performance.now() >= globe.going.at) {
      const { done } = globe.going;
      globe.going = null;
      done();
    }
    if (globe.isShown) return null;
    r.render();
    if (globe.isShown) return null; // (up into space just now)
    const p = r.trackedAt(Date.now());
    if (!p) return Infinity;
    const at = r.tileToScreen(p.x, p.y);
    return Math.hypot(at.x - w / 2, at.y - h / 2);
  };
  return { journey, globe, r, frame };
}

describe('a flight followed over a hand-over', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] }));
  afterEach(() => void vi.useRealTimers());

  it('is tried on every world a craft lands on or leaves', () => {
    expect([...new Set(legs.map(({ leg }) => `${leg.world} ${leg.way}`))].sort()).toEqual(['earth down', 'earth up', 'moon down', 'moon up', 'venus down']);
  });

  for (const { f, leg } of legs)
    for (const [w, h] of SCREENS)
      it(`${f.id}, ${leg.world} ${leg.way}, on a ${w} x ${h} screen`, () => {
        const down = leg.way === 'down';
        vi.setSystemTime(down ? leg.from - 9000 : leg.from + 100);
        const { journey, globe, r, frame } = page(leg.world, w, h, f, leg);
        globe.isShown = down;
        if (down) journey.followed(f.id);
        else journey.follow(f.id);
        let space = 0,
          map = 0;
        const began = Date.now();
        while (Date.now() < leg.to + (down ? 1500 : 4000)) {
          const off = frame();
          expect(journey.active, `followed still, ${((Date.now() - leg.from) / 1000).toFixed(1)} s in`).toBe(true);
          if (off === null) space++;
          else {
            map++;
            // (asked for on the map, the camera first glides to it)
            if (down || Date.now() - began > 1500) expect(off, `in the middle, zoom ${r.cam.zoom}`).toBeLessThan(30);
          }
        }
        expect(globe.isShown, 'on the right view in the end').toBe(!down);
        expect(space).toBeGreaterThan(20);
        expect(map).toBeGreaterThan(20);
        if (down) expect(r.isTileMode() && r.cam.zoom >= TILE_MODE_ZOOM).toBe(true);
      });

  it('hands over a craft near the edge of the map where the map has it: off its middle', () => {
    const { f } = legs.find((l) => l.leg.world === 'venus')!;
    const polar = { ...f, drop: { ...f.drop!, y: 50 } },
      leg = groundLegs(polar)[0];
    vi.setSystemTime(leg.from - 9000);
    const { journey, globe, r, frame } = page('venus', 390, 780, polar, leg);
    globe.isShown = true;
    journey.followed(f.id);
    while (globe.isShown) frame();
    const half = 780 / 2 / 16 / globe.handoverZoom();
    expect(globe.middle!.y).toBeCloseTo(half, 6);
    expect(r.cam.y).toBeCloseTo(half, 6);
    journey.letGo();
  });

  it('goes up to a Venus lander on its ship from the zoomed-out map, unless the player moves that', () => {
    const { f, leg } = legs.find((l) => l.leg.world === 'venus')!;
    for (const moved of [false, true]) {
      vi.setSystemTime(leg.from - 9000);
      const { journey, globe, r, frame } = page('venus', 390, 780, f, leg);
      r.flyTo = (x: number, y: number, zoom: number) => r.setCamera(x, y, zoom);
      journey.follow(f.id);
      expect(globe.isShown).toBe(false);
      if (moved) r.setCamera(leg.x, leg.y, 1);
      vi.advanceTimersByTime(1000);
      expect([globe.isShown, journey.active]).toEqual([!moved, !moved]);
      if (!moved) frame();
      journey.letGo();
    }
  });

  it('goes down with my own first lander, which opens the map; another city’s stays in space while it is closed to me', () => {
    const { f, leg } = legs.find((l) => l.leg.world === 'moon' && l.leg.way === 'down')!;
    for (const [me, shown] of [
      ['a', false],
      ['b', true],
    ] as const) {
      vi.setSystemTime(leg.from - 9000);
      const { journey, globe, frame } = page('moon', 390, 780, f, leg, false, me);
      globe.isShown = true;
      journey.followed(f.id);
      while (Date.now() < leg.to + 1500) frame();
      expect(globe.isShown, me === 'a' ? 'mine' : 'another’s').toBe(shown);
      journey.letGo();
    }
  });
});
