// Following goods on their way (followship.ts): the camera on their train or ship till they're there; from another
// world, once the page is on the Earth.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Shipment } from '@globalcity/shared';
import { ShipFollow } from '../src/followship.ts';
import type { CameraTrack, Renderer } from '../src/renderer.ts';
import type { AppState } from '../src/state.ts';

const T0 = 1_000_000;
const ship = (id: string): Shipment => ({
  id,
  good: 'he3',
  kg: 1,
  fromId: 'a',
  toId: 'b',
  fromCity: 'A',
  toCity: 'B',
  legs: [{ mode: 'rail', pts: [10, 20, 110, 20], depart: T0, arrive: T0 + 10_000 }],
});

function setup(world = 'earth') {
  const state = { here: { world } } as unknown as AppState;
  let track: CameraTrack | null = null;
  const layer = {
    list: [ship('s1')] as Shipment[],
    now: () => Date.now(),
    onSet: () => {},
    set(list: Shipment[]) {
      this.list = list;
      this.onSet();
    },
  };
  const renderer = {
    tradeLayer: layer,
    cam: { x: 0, y: 0, zoom: 0.1 },
    minZoom: () => 0.05,
    trackCraft: (t: CameraTrack) => void (track = t),
    untrack: () => void (track = null),
    get trackedId() {
      return track?.id ?? null;
    },
  } as unknown as Renderer;
  const f = new ShipFollow({ state, renderer, flat: () => true });
  return { f, state, layer, renderer, track: () => track };
}

describe('following goods', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0 + 5000);
  });
  afterEach(() => vi.useRealTimers());

  it('keeps the camera on the train, and lets go a while after it is there', () => {
    const { f, track } = setup();
    expect(f.follow('nope')).toBe(false);
    expect(f.follow('s1')).toBe(true);
    expect(track()!.look).toBe('ground');
    expect(track()!.at(Date.now())).toEqual({ x: 60, y: 20 });
    vi.advanceTimersByTime(5000 + 2000);
    expect(f.active).toBe(true);
    expect(track()!.at(Date.now())).toEqual({ x: 110, y: 20 });
    vi.advanceTimersByTime(2000);
    expect(f.active).toBe(false);
    expect(track()).toBeNull();
  });

  it('stops when something else is followed, or the player lets go', () => {
    const { f, renderer, track } = setup();
    f.follow('s1');
    track()!.letGo();
    expect(f.active).toBe(false);
    f.follow('s1');
    renderer.untrack();
    vi.advanceTimersByTime(300);
    expect(f.active).toBe(false);
    f.follow('s1');
    expect(f.escape()).toBe(true);
    expect(track()).toBeNull();
  });

  it('from another world: followed once the Earth’s shipments are heard of', () => {
    const { f, state, layer, track } = setup('moon');
    expect(f.follow('s1')).toBe(false);
    (state.here as { world: string }).world = 'earth';
    layer.set([ship('s1')]);
    expect(track()?.id).toBe('s1');
  });
});
