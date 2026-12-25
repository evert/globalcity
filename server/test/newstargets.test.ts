// Where a click on news takes you (NewsAt, ToastOpen): a craft's news follows the craft, with where it left from or
// came down for once it is gone; a city's milestones go to the city. (The rest is set where each piece of news is made:
// launches, moonbase, marsrovers, venusmissions, inbox tests.)
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, tripOf } from '@globalcity/shared';
import { SpaceFlights, flightNews, type FlightRec } from '../src/spaceflights.ts';
import { atCity, cityPlace, type PlayerRecord } from '../src/players.ts';
import { milestoneNews } from '../src/sim.ts';

const flight = (id: string, ownerId: string, launchAt: number): FlightRec =>
  ({ id, ownerId, kind: 'probe', launchAt, arriveAt: launchAt + 1000, leaveAt: null, endAt: null }) as FlightRec;

describe('news targets', () => {
  it("a flight's news: follow it, else where it came down, else its spaceport", () => {
    expect(flightNews({ id: 'f', ...tripOf('crewed') })).toEqual({ open: { flight: 'f' } });
    expect(flightNews({ id: 'f', ...tripOf('crewed', { x: 1, y: 2 }) })).toEqual({ open: { flight: 'f' }, at: { x: 1, y: 2 } });
    expect(flightNews({ id: 'f', ...tripOf('crewed', { x: 1, y: 2 }, { x: 3, y: 4 }) })).toEqual({ open: { flight: 'f' }, at: { x: 3, y: 4 } });
  });

  it("a mayor's newest flight is the one their liftoff news follows", () => {
    const s = new SpaceFlights(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'news-')), 'flights.json'));
    expect(s.newestOf('p1')).toBeUndefined();
    s.add(flight('a', 'p1', 1000));
    s.add(flight('b', 'p2', 3000));
    s.add(flight('c', 'p1', 2000));
    expect(s.newestOf('p1')?.id).toBe('c');
    expect(s.newestOf('p2')?.id).toBe('b');
  });

  it("a city's milestones go to the city: the middle of its first plot", () => {
    const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', chunks: ['3,4', '4,4'] } as unknown as PlayerRecord;
    expect(cityPlace(p)).toEqual({ x: 3 * CHUNK + CHUNK / 2, y: 4 * CHUNK + CHUNK / 2 });
    expect(milestoneNews(p, 'did it')).toMatchObject({ playerId: '*', except: 'p1', at: cityPlace(p) });
    const none = { chunks: [] } as unknown as PlayerRecord;
    expect(cityPlace(none)).toBeUndefined();
    expect(atCity(none), 'no plot: nowhere').toEqual({});
  });
});
