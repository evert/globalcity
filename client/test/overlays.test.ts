// The overlays (overlays.ts): a fire station's reach is worked out again when its city's Venus landers have
// given it more (lander 3), whether the fire view is open then or opened later; a small city's own plots feel no smog
// in the land value view.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK, COALSMOKE1, FIRESTATION, PWRBIT, SMOG_FROM_PEAK, ZONEBIT, fireStationRange } from '@globalcity/shared';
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
    landers = 2;
    map = new TileMap();
    overlay = new OverlayLayer(map);
    overlay.ownerAt = () => 'me';
    overlay.fireRangeOf = () => fireStationRange(landers);
    overlay.farStations = () => (landers >= 3 ? 'me' : '');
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

  it('reaches two tiles further once lander 3 has taught it, at the next change to the map', () => {
    plots();
    overlay.setMode('fire');
    expect(reach()).toBe(12);
    landers = 3;
    elsewhere();
    expect(reach()).toBe(14);
  });
  it('and when the view is opened again after it', () => {
    plots();
    overlay.setMode('fire');
    expect(reach()).toBe(12);
    overlay.setMode('none');
    landers = 3;
    elsewhere();
    overlay.setMode('fire');
    expect(reach()).toBe(14);
    elsewhere();
    expect(reach()).toBe(14);
  });
});

describe('a fire heliport in the fire view', () => {
  it('covers as far as it reaches, from when it has power until it is gone', () => {
    const map = new TileMap(),
      overlay = new OverlayLayer(map);
    let on = false,
      tile = 64;
    overlay.heliports = () => (on ? [{ x: 20, y: 20, range: 16 }] : []);
    map.setChunk(0, 0, new Uint32Array(CHUNK * CHUNK));
    const covered = (x: number): boolean => {
      map.applyTiles([60, 60, tile++]); // (any change to the map)
      overlay.canvasFor(0, 0);
      return drawn![(20 * CHUNK + x) * 4 + 3] > 0;
    };
    overlay.setMode('fire');
    expect(covered(36)).toBe(false);
    on = true;
    expect([covered(36), covered(37)]).toEqual([true, false]);
    on = false;
    expect(covered(36)).toBe(false);
  });
});

describe('the land value view', () => {
  let map: TileMap, overlay: OverlayLayer, own: boolean;
  beforeEach(() => {
    own = true;
    map = new TileMap();
    overlay = new OverlayLayer(map);
    overlay.isOwn = () => own;
    // a coal plant's chimney: heavy smog four tiles away
    const t = new Uint32Array(CHUNK * CHUNK);
    t[20 * CHUNK + 20] = COALSMOKE1;
    map.setChunk(0, 0, t);
  });
  /** The red of the value drawn four tiles from the chimney. */
  const red = (): number => {
    expect(overlay.canvasFor(0, 0)).toBeTruthy();
    return drawn![(20 * CHUNK + 24) * 4];
  };
  const LOW = 192,
    LOWER_MID = 230;

  it("leaves a small city's own plots unhurt by smog, and the step comes with its peak", () => {
    overlay.ownPeak = SMOG_FROM_PEAK - 1;
    overlay.setMode('value');
    expect(red()).toBe(LOWER_MID);
    overlay.ownPeak = SMOG_FROM_PEAK;
    expect(red()).toBe(LOW);
  });
  it("and doesn't know other cities' peaks", () => {
    own = false;
    overlay.ownPeak = 0;
    overlay.setMode('value');
    expect(red()).toBe(LOW);
  });
});
