// Box window (boxwindow.ts): a box drawn on the map grows outwards to whole tiles; the popup's address carries it.
import { describe, it, expect } from 'vitest';
import { WORLD_W } from '@globalcity/shared';
import { tileBox, bareAddress, readBare } from '../src/boxwindow.ts';

/** 16 CSS px a tile (zoom 1), the page's corner at tile (100.25, 50.5). */
const toTile = (x: number, y: number): { x: number; y: number } => ({ x: 100.25 + x / 16, y: 50.5 + y / 16 });

describe('box window', () => {
  it('rounds the box outwards to whole tiles, whichever way it is drawn', () => {
    expect(tileBox(toTile, { x: 20, y: 20 }, { x: 60, y: 40 })).toEqual({ x0: 101, y0: 51, x1: 104, y1: 53 });
    expect(tileBox(toTile, { x: 60, y: 40 }, { x: 20, y: 20 })).toEqual({ x0: 101, y0: 51, x1: 104, y1: 53 });
  });
  it('takes no tile beyond an edge drawn on a tile edge', () => {
    // x from 100.25 + 12/16 = 101 to 100.25 + 44/16 = 103
    expect(tileBox(toTile, { x: 12, y: 8 }, { x: 44, y: 40 })).toEqual({ x0: 101, y0: 51, x1: 103, y1: 53 });
  });
  it('stays in the world, a tile at least', () => {
    const edge = (x: number, y: number): { x: number; y: number } => ({ x: WORLD_W - 2 + x / 16, y: -1 + y / 16 });
    expect(tileBox(edge, { x: 0, y: 0 }, { x: 100, y: 8 })).toEqual({ x0: WORLD_W - 2, y0: 0, x1: WORLD_W, y1: 1 });
  });
  it('puts the screen box in the address and the camera in its hash', () => {
    const url = bareAddress({ left: 10.4, top: 200, width: 48, height: 32, x: 102.5, y: 52, zoom: 1 }, { pathname: '/', search: '?world=moon' });
    expect(url).toBe('/?world=moon&bare=10,200,48,32#x=102.5&y=52&z=1');
    expect(readBare('?world=moon&bare=10,200,48,32')).toEqual({ left: 10, top: 200, width: 48, height: 32 });
    expect(readBare('?world=moon')).toBeNull();
  });
});
