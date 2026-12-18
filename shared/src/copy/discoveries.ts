export const discoveries = {
  discoveries: {
    /** a world's name as it reads in a sentence */
    planet: {
      moon: 'the Moon',
      mars: 'Mars',
    },
    name: (planet: string) => `Discovering ${planet}`,
    announce: (planet: string) => `discovered ${planet}`,
    youFoundInEarthsSky: (planet: string) => `You found ${planet} in the Earth’s sky`,
    discover_moon: {
      unlocks: {
        tidal: 'Unlocks the tidal power plant: clean power from the tides',
        spaceport: 'Unlocks the spaceport: launch rockets into space',
      },
    },
  },
};
