import { and, n } from './format.ts';

export const cityEvents = {
  milestoneNews: {
    msg: {
      sCity: (cityName: string, name: string, what: string) => `🏛 ${cityName || `${name}'s city`} (${name}) ${what}`,
    },
  },
  creditScience: {
    yourUniversitiesHavePutScience: (need: number) =>
      `🔬 Your universities have added ${n(need)} science to the world's research. You can build the observatory!`,
    putScienceIntoWorldsResearch: (need: number) => `added ${n(need)} science to the world's research`,
  },
  tick: {
    yourPlotWasReleasedBecause: (smallCityMaxItems: number) =>
      `Your plot was released: you were away for over an hour with fewer than ${smallCityMaxItems} things built. Claim a plot to start again (your old one too, if it's still free).`,
    yourCityWasReleasedAfter: (idle: number) =>
      `Your city was released after ${idle} days without a visit. Claim a plot to start again (your old ones too, if they're still free).`,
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
    lifelineRepaidInFull: 'Lifeline repaid in full',
    its: (seasonName: undefined | string, news: string) => `🎄 It's ${seasonName}! ${news}`,
    people: (pop: number, news: string) => `🏛 ${n(pop)} people! ${news}`,
    reachedPeople: (pop: number) => `reached ${n(pop)} people`,
  },
  outbreak: {
    fireBlazeBrokeOutIn: 'Fire in your city!',
  },
  fireStep: {
    fireOut: 'The fire is out.',
  },
  facilityNews: {
    park: (parkReach: number) => `a park, woods or water within ${parkReach} tiles`,
    poweredSchoolNearHome: (schoolRange: number, universitySchoolRange: number) =>
      `a powered school near home (an elementary school within ${schoolRange} tiles, or a university within ${universitySchoolRange})`,
    parkSoon: (parksFrom: number, parkText: string) =>
      `🌳 From ${n(parksFrom)} people, residents expect ${parkText} of home. Without one, homes have a lower value and fewer people move in. See 🏫 Facilities in the map views.`,
    yourResidentsNowExpectHome: (parkText: string, park: string) =>
      `🌳 Residents now expect ${parkText} of home: ${park} of homes have one. See 🏫 Facilities in the map views.`,
    schoolSoon: (schoolsFrom: number, schoolText: string) =>
      `🏫 From ${n(schoolsFrom)} people, residents expect ${schoolText}. Without one, homes stop at medium height and fewer people move in.`,
    yourResidentsNowExpect: (schoolText: string, school: string) =>
      `🏫 Residents now expect ${schoolText}: ${school} of homes have one. See 🏫 Facilities in the map views.`,
    parkWoodsOrWater: 'park, woods or water',
    residentsComplain: (share: string, what: string) => `${share} homes have no ${what} nearby.`,
  },
  newYear: {
    happyNewYearIn: (cities: string[], more: number) =>
      `🎆 Happy New Year in ${and(more ? [...cities, `${n(more)} more ${more === 1 ? 'city' : 'cities'}`] : cities)}!`,
  },
  crimeNews: {
    crimeHurtingYourCity:
      '👮 Crime is hurting your city: fewer people move in, less tax comes in, and unpoliced lots lose land value. Build police departments near homes. See 👮 Crime in the map views.',
  },
  he3Step: {
    yourFusionPlantPlantsOut: (count: number) =>
      `⚛ Your fusion ${count === 1 ? 'plant has' : 'plants have'} no helium 3 and ${count === 1 ? 'makes' : 'make'} no power. Buy some or fly some home from your Moon base.`,
  },
  firstFusion: {
    yourCityRunsOnFusion: '⚛ Your city runs on fusion power!',
    poweredItsCity: 'powered its city with fusion',
  },
};
