// The Query tool has a name for every tile the world can hold (tools.ts queryTile): none is only its number. What is
// drawn over the tiles: client/test/things.test.ts.
import { expect, it } from 'vitest';
import * as S from '@globalcity/shared';
import { queryTile, type QueryCtx } from '../src/tools.ts';

/** No tile of the world by itself: a building's moving parts and its fill (named by the building they are found in), pictures
 *  only the renderer uses, and numbers with no tile. */
const NOT_ALONE: [number, number][] = [
  [1, 1],
  [S.LASTRUBBLE + 6, S.FIRE - 1],
  [S.LASTROAD + 1, S.LASTROAD + 1],
  [S.LASTPOWER + 1, S.LASTPOWER + 1],
  [S.LASTRAIL + 1, S.LASTRAIL + 1],
  [S.LIGHTNINGBOLT, S.LIGHTNINGBOLT],
  [S.RADAR0, S.RADAR7],
  [S.FOUNTAIN + 1, S.VBRDG0 - 1],
  [S.NUKESWIRL1, S.CITYHALLBASE - 1],
  [S.CUSTOMFILL, S.CUSTOMCENTRE],
  [S.TILE_COUNT, S.TILE_COUNT],
  [S.LASTBURNT + 1, S.BIKE_GREEN_BASE - 1],
  [S.BIKE_ORANGE_BASE - 1, S.BIKE_ORANGE_BASE - 1],
  [S.BIKE_BLUE_BASE - 1, S.BIKE_BLUE_BASE - 1],
  [S.BIKE_BLUE_BASE + S.ROAD_KINDS, S.BURIEDBASE - 1],
  [S.LASTBURIED + 1, S.SINKHOLEBASE - 1],
  [S.LASTSINKHOLE + 1, S.PIPEBASE - 1],
  [S.PIPEVRAILH + 1, S.TRACKBASE - 1],
];

it('has a name for every kind of tile', () => {
  const nameless: number[] = [];
  for (let id = 0; id <= S.LASTFIELD; id++) {
    if (NOT_ALONE.some(([a, b]) => id >= a && id <= b)) continue;
    const world = { W: 1, H: 1, base: new Uint8Array(1), get: (x: number, y: number) => (x || y ? 0 : id), buildings: { at: () => undefined } };
    const { name } = queryTile({ world, players: null } as unknown as QueryCtx, 0, 0);
    if (!name?.trim() || name === S.copy.queryServer.buildingName.tile(id)) nameless.push(id);
  }
  expect(nameless).toEqual([]);
});
