// What a Query click finds over the tiles (hits.ts), and the card of a mission's craft it opens (flightcard.ts).
import { describe, expect, it } from 'vitest';
import { copy, LIFTOFF_MS, type FlightInfo, type MarsRoverInfo, tripOf } from '@globalcity/shared';
import { HIT_MIN_PX, HIT_PAD_PX, Hits } from '../src/hits.ts';
import { flightCard, roverCard } from '../src/flightcard.ts';

describe('the hits of a frame', () => {
  it('finds the topmost box a point is in, and the tile a tile hit stands for', () => {
    const h = new Hits();
    h.add('tile', null, 0, 0, 100, 100, 7, 8);
    h.add('flight', 'f1', 40, 40, 60, 60);
    expect(h.at(50, 50)).toMatchObject({ kind: 'flight', ref: 'f1' });
    expect(h.at(10, 10)).toEqual({ kind: 'tile', ref: null, tx: 7, ty: 8 });
    expect(h.at(200, 200)).toBeNull();
  });
  it('takes a small box as bigger, the nearest middle first, at the screen’s scale', () => {
    const h = new Hits();
    h.around('flight', 'a', 100, 100, 2);
    h.around('flight', 'b', 120, 100, 2);
    const edge = HIT_MIN_PX / 2 + HIT_PAD_PX;
    expect(h.at(100 + edge - 1, 100)?.ref).toBe('b');
    expect(h.at(108, 100)?.ref).toBe('a');
    expect(h.at(100, 100 + edge + 1)).toBeNull();
    expect(h.at(100, 100 + edge + 1, 2)?.ref, 'twice the device pixels to a CSS pixel').toBe('a');
  });
  it('starts each frame empty, and takes back what was added after a point', () => {
    const h = new Hits();
    h.add('flight', 'a', 0, 0, 10, 10);
    const n = h.size;
    h.add('flight', 'b', 0, 0, 10, 10);
    expect(h.at(5, 5)?.ref).toBe('b');
    h.cut(n);
    expect(h.at(5, 5)?.ref).toBe('a');
    h.clear();
    expect(h.at(5, 5)).toBeNull();
  });
});

const T = Date.UTC(2026, 11, 18, 12);
const flight = (o: Partial<FlightInfo>): FlightInfo =>
  ({
    id: 'f',
    kind: 'crewed',
    ...tripOf('crewed'),
    ownerId: 'p',
    cityName: 'Springfield',
    mayor: 'Ann',
    color: '#f00',
    launchAt: T,
    arriveAt: T + 3_600_000,
    leaveAt: null,
    endAt: null,
    crew: 3,
    ...o,
  }) as FlightInfo;

describe('a craft’s card', () => {
  it('says whose rocket is climbing off its pad, with its crew and mayor', () => {
    const c = flightCard(flight(tripOf('crewed', { x: 100, y: 100 })), T + LIFTOFF_MS / 2)!;
    expect(c.title).toContain('Springfield');
    expect(c.color).toBe('#f00');
    const rows = c.rows.map((r) => r.text);
    expect(rows).toContain(copy.space.card.crewAboard(3));
    expect(rows).toContain(copy.space.card.mayor('Ann'));
    expect(c.rows.at(-1)).toEqual({ text: copy.space.card.doubleClickFollowIt, muted: true });
  });
  it('has none for a craft out in space', () => {
    expect(flightCard(flight(tripOf('crewed', { x: 100, y: 100 })), T + LIFTOFF_MS + 60_000)).toBeNull();
  });
});

describe('a rover’s card', () => {
  const rover: MarsRoverInfo = { ownerId: 'p', cityName: 'Springfield', color: '#0f0', x: 10, y: 20, dir: 1, tracks: [], landed: T };
  it('says whose it is, and whether it is down yet', () => {
    const c = roverCard(rover, T - 1000);
    expect(c.title).toContain('Springfield');
    expect(c.color).toBe('#0f0');
    expect(c.rows.map((r) => r.text)).toEqual([copy.marsRover.card.landing]);
    expect(roverCard(rover, T + 1000).rows.map((r) => r.text)).toEqual([copy.marsRover.card.landed]);
    expect(roverCard({ ...rover, landed: undefined }, T).rows.map((r) => r.text)).toEqual([copy.marsRover.card.landed]);
  });
});
