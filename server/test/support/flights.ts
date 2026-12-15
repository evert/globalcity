// The Moon bases on their own in a test, ticked as the server ticks them (index.ts): the flights' steps first (a
// lander's touchdown or splashdown: spaceflights.ts), then the bases' life.
import type { MoonBases } from '../../src/moonbases.ts';

export function tickFlights(mb: MoonBases): MoonBases {
  const life = mb.tick.bind(mb);
  mb.tick = (now = mb.now()) => {
    mb.flights.tick(now);
    life(now);
  };
  return mb;
}
