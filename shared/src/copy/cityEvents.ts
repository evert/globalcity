import { n } from './format.ts';

export const cityEvents = {
  milestoneNews: {
    msg: {
      sCity: (cityName: string, name: string, what: string) => `🏛 ${cityName || `${name}'s city`} (${name}) ${what}`,
    },
  },
  creditScience: {
    yourUniversitiesHavePutScience: (need: number) =>
      `🔬 Your universities have put ${n(need)} science into the world's research. You can build the observatory!`,
    putScienceIntoWorldsResearch: (need: number) => `put ${n(need)} science into the world's research`,
  },
  tick: {
    yourPlotWasReleasedBecause: (smallCityMaxItems: number) =>
      `Your plot was released because fewer than ${smallCityMaxItems} things were built there and you were away for over an hour. Claim a new plot anywhere to start again (your old one too, if nobody has taken it).`,
    yourCityWasReleasedAfter: (idle: number) =>
      `Your city was released after ${idle} days without a visit: whoever claims its plots gets everything built there. Claim a plot anywhere to start again (your old ones too, if nobody has taken them).`,
  },
  neighbourhoodStep: {
    yourRailReaches: (map: string) => `🚆 Your rail reaches ${map}! You can build Grand Central.`,
    linkedItsRailAnotherCity: 'linked its rail to another city',
  },
  powerScan: {
    buyingPowerFrom: (powerImported: string, buyFrom: string) => `Buying ${powerImported} of power from ${buyFrom}`,
    sellingPower: (powerExported: string, sellTo: string) => `Selling ${powerExported} of power to ${sellTo}`,
  },
  names: {
    neighbour: 'a neighbour',
  },
  cityStep: {
    lifelineRepaidInFull: 'Lifeline repaid in full. Well done, mayor!',
    its: (seasonName: undefined | string, news: string) => `🎄 It's ${seasonName}! ${news}`,
    people: (pop: number, news: string) => `🏛 ${n(pop)} people! ${news}`,
    reachedPeople: (pop: number) => `reached ${n(pop)} people`,
  },
  outbreak: {
    fireBlazeBrokeOutIn: 'Fire! A blaze broke out in your city',
  },
  fireStep: {
    fireOut: 'The fire is out.',
  },
  facilityNews: {
    park: (parkReach: number) => `a park, woods or water within ${parkReach} tiles`,
    poweredSchoolNearHome: (schoolRange: number, universitySchoolRange: number) =>
      `a powered school near home (an elementary school within ${schoolRange} tiles, or a university within ${universitySchoolRange})`,
    parkSoon: (parksFrom: number, parkText: string) =>
      `🌳 From ${n(parksFrom)} people your residents will expect ${parkText} of home. Homes without one get cheaper buildings, and fewer people want to move in. See 🏫 Facilities in the map views.`,
    yourResidentsNowExpectHome: (parkText: string, park: string) =>
      `🌳 Your residents now expect ${parkText} of home: ${park} of homes have one. See 🏫 Facilities in the map views.`,
    schoolSoon: (schoolsFrom: number, schoolText: string) =>
      `🏫 From ${n(schoolsFrom)} people your residents will expect ${schoolText}. Homes without one stop growing past medium height, and fewer people want to move in.`,
    yourResidentsNowExpect: (schoolText: string, school: string) =>
      `🏫 Your residents now expect ${schoolText}: ${school} of homes have one. See 🏫 Facilities in the map views.`,
    parkWoodsOrWater: 'park, woods or water',
    residentsComplain: (share: string, what: string) => `Residents complain: ${share} homes have no ${what} nearby.`,
  },
  crimeNews: {
    crimeHurtingYourCity:
      '👮 Crime is hurting your city: fewer people want to move in, some taxes go unpaid, and lots outside police cover lose land value. Police stations near homes and a city hall bring it down. See 👮 Crime in the map views.',
  },
  he3Step: {
    yourFusionPlantPlantsOut: (count: number) =>
      `⚛ Your fusion ${count === 1 ? 'plant is' : 'plants are'} out of helium 3, so ${count === 1 ? 'it makes' : 'they make'} no power. Fly some home from your Moon base.`,
  },
  firstFusion: {
    yourCityRunsOnFusion: '⚛ Your city runs on fusion power!',
    poweredItsCity: 'powered its city with fusion',
  },
};
