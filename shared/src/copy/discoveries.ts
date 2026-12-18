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
      /** the news when the city can build it, after "600,000 people!" when it waited on that */
      news: {
        tidal: 'You can build a tidal power plant now.',
        spaceport: 'You can build a spaceport now.',
      },
    },
  },
};
