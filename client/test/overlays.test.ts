// The overlays' coverage (overlays.ts): a fire station's reach is worked out again when its city's Venus landers have
// given it more (lander 4), whether the fire view is open then or opened later.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK, FIRESTATION, PWRBIT, ZONEBIT, fireStationRange } from '@globalcity/shared';
import { OverlayLayer } from '../src/overlays.ts';
import { TileMap } from '../src/map.ts';

let drawn: Uint8ClampedArray | null = null;
const fakeCanvas = () => ({
  width: CHUNK,
  height: CHUNK,
  getContext: () => ({
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (i: { data: Uint8ClampedArray }) => void (drawn = i.data),
    clearRect: () => {},
  }),
});
beforeAll(() => void vi.stubGlobal('document', { createElement: fakeCanvas }));
afterAll(() => void vi.unstubAllGlobals());

describe('the fire view', () => {
  let map: TileMap, overlay: OverlayLayer, landers: number;
  beforeEach(() => {
    landers = 3;
    map = new TileMap();
    overlay = new OverlayLayer(map);
    overlay.ownerAt = () => 'me';
    overlay.fireRangeOf = () => fireStationRange(landers);
    overlay.farStations = () => (landers >= 4 ? 'me' : '');
  });

  const SX = 20,
    SY = 20;
  /** The station's reach to the east, as the view draws it. */
  const reach = (): number => {
    const e = overlay.canvasFor(0, 0);
    expect(e).toBeTruthy();
    let r = 0;
    while (drawn![(SY * CHUNK + SX + r + 1) * 4 + 3]) r++;
    return r;
  };
  const plots = (): void => {
    const t = new Uint32Array(CHUNK * CHUNK);
    t[SY * CHUNK + SX] = FIRESTATION | ZONEBIT | PWRBIT;
    map.setChunk(0, 0, t);
    map.setChunk(1, 0, new Uint32Array(CHUNK * CHUNK));
  };
  /** Something built in the plot beside the station's. */
  const elsewhere = (): void => map.applyTiles([CHUNK + 5, 5, 64]);

  it('reaches two tiles further once lander 4 has taught it, at the next change to the map', () => {
    plots();
    overlay.setMode('fire');
    expect(reach()).toBe(12);
    landers = 4;
    elsewhere();
    expect(reach()).toBe(14);
  });
  it('and when the view is opened again after it', () => {
    plots();
    overlay.setMode('fire');
    expect(reach()).toBe(12);
    overlay.setMode('none');
    landers = 4;
    elsewhere();
    overlay.setMode('fire');
    expect(reach()).toBe(14);
    elsewhere();
    expect(reach()).toBe(14);
  });
});
