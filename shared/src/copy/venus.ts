export const venus = {
  landers: {
    cladding: {
      name: 'Heat-proof cladding',
      news: 'Science from the mission led to heat-proof cladding that slows fires in your city.',
      does: 'Fire spreads half as fast',
    },
    gear: {
      name: 'Heat-proof suits',
      news: 'Science from the mission led to heat-proof suits that let your firefighters hold back wildfires.',
      does: 'Holds back wildfires',
    },
    sensors: {
      name: 'Heat sensors',
      news: 'Science from the mission led to heat sensors that stop random fires near your fire stations.',
      does: 'No random fires within reach',
    },
    helicopters: {
      name: 'Firefighter helicopters',
      news: 'Science from the mission led to firefighter helicopters and a longer reach for your fire stations.',
      does: 'Has a helicopter',
      reach: (range: number) => `Reaches ${range} tiles`,
    },
  },
  // what its city's landers brought, on a fire station's card: the station's own, then the city's
  station: {
    whenPowered: 'When powered:',
    wholeCity: 'Everywhere in the city:',
  },
  // a lander on Venus' map, and its card in space
  field: {
    working: (time: string) => `Active for · ${time}`,
    lasted: (time: string) => `Lasted ${time}`,
    lander: (city: string, n: number) => `${city} · Lander ${n}`,
  },
};
