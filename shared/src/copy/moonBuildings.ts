import { n } from './format.ts';

export const moonBuildings = {
  modules: {
    lander: {
      name: 'Lander',
      blurb: 'Seats 4 crew for the trip home',
      extra: 'Extra lander',
    },
    habitat: {
      name: 'Habitat',
      blurb: 'Houses 10 crew',
    },
    control: {
      name: 'Control centre',
      blurb: 'Not in use yet',
    },
    lab: {
      name: 'Research lab',
      blurb: (labSciencePerResearcher: number) => `Research for the whole world: ${labSciencePerResearcher} science an hour for each researcher`,
    },
    hydroponics: {
      name: 'Hydroponics bay',
      blurb: 'Grows food. Each worker feeds 4 crew and uses 5 kg of water a day',
    },
    icemine: {
      name: 'Ice mine',
      blurb: 'Digs icy ground and bakes the water out of it',
    },
    // (Mars' own, in the ice mine's place)
    iceTent: {
      name: 'Ice tent',
      blurb: 'Makes water from icy ground',
    },
    he3mine: {
      name: 'Helium 3 mine',
      blurb: 'Heats moon dust to free helium 3, the fuel for fusion plants',
    },
    fuelcell: {
      name: 'Hydrogen plant',
      blurb: 'Stores spare daytime power as hydrogen, for the night',
    },
    tank: {
      name: 'Storage tank',
      blurb: (water: number, oxygen: number, hydrogen: number) =>
        `Holds ${n(water)} kg of water, ${n(oxygen)} kg of oxygen or ${hydrogen} kg of hydrogen: you pick which`,
    },
    tankMethane: (water: number, oxygen: number, methane: number) => `Holds ${n(water)} kg of water, ${n(oxygen)} kg of oxygen or ${n(methane)} kg of methane.`,
    canister: {
      name: 'Supply canister',
      blurb: 'Supplies that didn’t fit the stores. Used up first, then removed',
    },
    dish: {
      name: 'Radio dish',
      blurb: 'Flights to and from the base take 10% less time',
    },
    garage: {
      name: 'Rover garage',
      blurb: 'Its rover looks for ice, then surveys the plot. Needs a driver',
    },
    pad: {
      name: 'Landing pad',
      blurb: 'Holds one lander',
    },
    solar: {
      name: 'Solar array',
      blurb: 'Makes power in daylight',
    },
    battery: {
      name: 'Battery',
      blurb: (kwh: number) => `Stores ${n(kwh)} kWh of spare power`,
    },
    fuelplant: {
      name: 'Fuel plant',
      blurb: 'Makes methane and oxygen from water',
    },
    store: {
      name: 'Dry store',
      blurb: (kg: number, tonnes: number) => `Holds ${n(kg)} kg of food, or ${tonnes} t of steel or glass`,
    },
    workshop: {
      name: 'Workshop',
      blurb: 'Makes modules from steel and glass',
    },
    dome7: {
      name: 'Dome',
      blurb: 'A space for people to live and thrive',
    },
    dome11: {
      name: 'Large dome',
      blurb: (rooms: number) => `Room for ${rooms} buildings`,
    },
    airplant: {
      name: 'Air plant',
      blurb: 'Makes air for domes from oxygen',
    },
    freight: {
      name: 'Freight station',
      blurb: 'Its train takes food to domes',
    },
    // steel from Mars' ground: the mine's soil goes to the smelter by train
    soilmine: {
      name: 'Soil mine',
      blurb: 'Digs soil with iron in it for a smelter',
    },
    smelter: {
      name: 'Smelter',
      blurb: 'Makes steel and oxygen from soil',
    },
  },
  // inside a dome on Mars
  rooms: {
    quarters: {
      name: 'Quarters',
      blurb: (beds: number) => `${n(beds)} beds`,
    },
    greenhouse: {
      name: 'Greenhouse',
      blurb: (feeds: number) => `Food for ${n(feeds)} people`,
    },
  },
  supplies: {
    water: {
      name: 'Water',
    },
    oxygen: {
      name: 'Oxygen',
    },
    food: {
      name: 'Food',
    },
    hydrogen: {
      name: 'Hydrogen',
    },
  },
  cable: {
    name: 'Power line',
  },
  track: {
    name: 'Track',
  },
  pipe: {
    name: 'Pipe',
  },
  moonbaseMilestone: {
    name: 'Moon base',
    unlock: 'Place a habitat, research lab, hydroponics bay and a solar array on the Moon',
    benefits: {
      unlocksMoonRockMuseum: 'Unlocks the Moon rock museum: lots within 12 tiles gain land value',
      commercialDemandBoost: 'More commercial demand',
      onePerCity: 'One per city',
      needsPower: 'Needs power',
    },
  },
  helium3Milestone: {
    name: 'Helium 3',
    unlock: 'Mine or buy helium 3',
  },
  fusionMilestone: {
    name: 'Fusion power',
    unlock: 'Power your city with fusion',
  },
  checkManifest: {
    packSomethingFirst: 'Pack something first',
    cantBePacked: (k: string) => `${k} can't be packed`,
    badCount: 'Bad count',
    landerCarriesAtMostKg: (sup: number, supName: string) => `A lander carries at most ${sup} kg of ${supName}`,
    landerCarriesAtMost: (amount: string, good: string) => `A lander carries at most ${amount} of ${good}`,
    landerSeats: (landerSeats: number) => `A lander seats ${landerSeats}`,
    tooHeavy: (payloadPerLaunch: number, tonnes: number) => `Too heavy. A lander carries ${payloadPerLaunch} t, this is ${tonnes} t`,
    baseOnlyGetsOne: (idName: string) => `The base only gets one ${idName}`,
  },
  checkFirstLander: {
    firstLanderNeedsCrew: 'The first lander needs a crew',
  },
  phaseNames: {
    climb: 'Climbing to orbit',
    earthOrbit: 'In Earth orbit',
    coast: 'Coasting to the Moon',
    lunarOrbit: 'In lunar orbit',
    descent: 'Descending',
    landed: 'Landed',
    ascent: 'Lifting off the Moon',
    coastHome: 'Coasting home',
    entry: 'Re-entering the atmosphere',
    hop: 'Flying to another base',
  },
};
