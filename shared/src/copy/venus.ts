export const venus = {
  landers: {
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
    pumps: {
      name: 'Heat-proof pumps',
      news: 'Science from the mission led to heat-proof pumps that give your fire stations a longer reach.',
      does: (range: number) => `Reaches ${range} tiles`,
    },
    helicopters: {
      name: 'Firefighter helicopters',
      news: 'Science from the mission led to firefighter helicopters that put out fires anywhere in your city. You can now build a base for them.',
    },
  },
  // over what its city's landers brought, on the card of a fire station without power
  station: {
    whenPowered: 'When powered:',
  },
  // the card of a firefighter helicopter base
  base: {
    home: 'Helicopter is ready',
    out: 'Helicopter is out',
    noPower: "No power: its helicopter can't take off",
  },
  // a lander on Venus' map, and its card in space
  field: {
    working: (time: string) => `Active for · ${time}`,
    lasted: (time: string) => `Lasted ${time}`,
    lander: (city: string, n: number) => `${city} · Lander ${n}`,
  },
};
