// Splashdowns (shared/src/splash.ts): where crews come down at sea, and the capsules floating there for everyone to
// see till they're picked up. Kept in memory only: a capsule floats ten minutes at most.
import { FLOAT_MS, ICE_BLOCK, baseIsFrozen, baseIsWater, floating, seaMap, splashSpot, type SeaMap, type SplashInfo } from '@globalcity/shared';
import { seasonMonth } from './players.ts';
import type { World } from './world.ts';

/** Asks of a tile of `world`: is it water with no ice on it in month `m` (0 = January)? Without seasonal ice, the
 *  ice is there all year. */
function openWater(world: World, m: number): (x: number, y: number) => boolean {
  const { base, W, iceMonths: ice } = world;
  if (!ice) return (x, y) => baseIsWater(base[y * W + x]) && !baseIsFrozen(base[y * W + x]);
  const BW = W / ICE_BLOCK,
    bit = 1 << m;
  return (x, y) => baseIsWater(base[y * W + x]) && (ice[((y / ICE_BLOCK) | 0) * BW + ((x / ICE_BLOCK) | 0)] & bit) === 0;
}

/** The capsules floating now (and those just picked up, dropped on the next look). */
export class Splashdowns {
  private list: SplashInfo[] = [];
  /** the open sea, and the month its ice is for */
  private sea: { month: number; map: SeaMap } | null = null;

  /** The open sea nearest to tile `pad` of `world` (the Earth's), picked by `seed` (the flight's id), clear of the ice of
   *  the month it comes down in (`at`, ms epoch). The world's sea map is worked out on a month's first ask (about a
   *  second). */
  spot(world: World, pad: { x: number; y: number }, seed: string, at: number): { x: number; y: number } | null {
    const month = seasonMonth(at);
    if (this.sea?.month !== month) this.sea = { month, map: seaMap(world.W, world.H, openWater(world, month)) };
    return splashSpot(this.sea.map, pad, seed);
  }

  /** A capsule came down. */
  add(s: SplashInfo): void {
    this.list = this.list.filter((x) => x.id !== s.id && x.at + FLOAT_MS > s.at);
    this.list.push(s);
  }

  /** Those floating at `now`, or still to come down. */
  current(now: number): SplashInfo[] {
    this.list = this.list.filter((s) => floating(s, now) || s.at > now);
    return this.list;
  }
}
