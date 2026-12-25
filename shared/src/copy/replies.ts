import { n } from './format.ts';

export const replies = {
  breakthroughTitle: {
    newResearch: (techName: string) => `🔬 New research: ${techName}`,
  },
  breakthroughNews: {
    nowOpenEveryCity: (tech: string) => `${tech}: now open to every city.`,
    citiesPeopleOrMoreCan: (pop: number, thing: string) => `Cities of ${n(pop)} people or more can now build ${thing}.`,
    everyCityCanNowBuild: (thing: string) => `Every city can now build ${thing}.`,
  },
  adminGrant: {
    yourCityReceivedFromGlobalcity: (amount: number) => `🎁 Your city received $${n(amount)} from the GlobalCity team`,
  },
  adminResetCity: {
    globalcityTeamClearedYourCity: (city: string) => `The GlobalCity team cleared ${city || 'your city'}. Claim a plot to start again.`,
  },
  testDisaster: {
    sCity: (targetName: string) => `${targetName}'s city`,
  },
  message: {
    invalidName: 'Invalid name',
    resumeTooFast: 'Too many tries. Wait a few seconds.',
    youNow: (name: string) => `You are now ${name}`,
    repayYourCurrentLifelineFirst: 'Repay your current lifeline first',
    youAlreadyOwe: (owed: number, lifelineMaxDebt: number) => `You already owe $${n(owed)}: the limit is $${n(lifelineMaxDebt)}`,
    claimPlotFirst: 'Claim a plot first',
    lifelineOnlyForCitiesWith: (lifelineMaxFunds: number) => `A lifeline is only for cities with less than $${n(lifelineMaxFunds)}`,
    lifelineAddedItRepaidFrom: (lifelineAmount: number) => `🛟 $${n(lifelineAmount)} added. Repaid from a quarter of each month's surplus.`,
    onlyCityMoreThanPeople: (min: number) => `Only a city of more than ${n(min)} people can become a monument`,
    sCity: (name: string) => `${name}'s city`,
    nowMonumentAndWillStand: (city: string) => `🏛 ${city} is now a monument. Claim a plot to start a new city.`,
    retiredPeopleAsMonument: (name: string, city: string, pop: number) => `🏛 ${name} retired ${city} (${n(pop)} people) as a monument`,
    youHaveNoCityAbandon: 'You have no city to abandon',
    youLeft: (city: string, startingFunds: number) => `You abandoned ${city}. Claim a plot to start again with $${n(startingFunds)}.`,
    invalidCityName: 'Invalid city name',
    yourCityNowCalled: (name: string) => `Your city is now called ${name}`,
  },
  discoveryNews: {
    and: ' and ',
    youYouCanBuildNow: (icon: string, announce: string, what: string) => `${icon} You ${announce}!${what ? ` You can build ${what} now.` : ''}`,
  },
  hello: {
    serverBusy: 'The server is busy. Trying again shortly.',
    tooManyNewMayors: 'too many new mayors',
  },
  welcomeMsg: {
    visitor: 'Visitor',
  },
  claim: {
    withBuildingZonesAndBuildings: (inherited: number) => `, with ${inherited === 1 ? 'the building' : `${inherited} zones and buildings`} on it`,
    claimedChunk: (cx: number, cy: number, cost: number, took: string) => `Claimed plot ${cx},${cy} for $${cost}${took}`,
    welcomeMayorYouFoundedYour: (cx: number, cy: number, took: string) => `Welcome, mayor! You founded your city at plot ${cx},${cy}${took}`,
    newCity: (cityName: string, name: string) => `🏙 A new city: ${cityName || `${name}'s city`}, founded by ${name}`,
  },
  moonMessage: {
    noLaunchesOnThisServer: 'No launches on this server',
    liftoffYourLanderOnIts: '🚀 Liftoff! Your lander is on its way to the Moon.',
    liftoff: (launchNews: string) => `🚀 Liftoff! ${launchNews}`,
    countdown: (seconds: number) => `🚀 Liftoff in ${seconds} s`,
    landerLiftedOffForEarth: (crew: number) => `🚀 A lander lifted off for the Earth${crew ? ` with ${crew} crew` : ''}.`,
    landerScrapped: '🔧 Lander scrapped. Its storage tank is in your cargo.',
    // on Mars: what it became, as its button has it
    landerScrappedInto: (what: string) => `🔧 Lander scrapped: ${what}`,
  },
  build: {
    buildingTooFast: 'Building too fast; some tiles were skipped',
  },
  santaTrees: {
    plot: (cx: number, cy: number) => `plot ${cx},${cy}`,
  },
  fund: {
    thatIsntYourUniversity: "That isn't your university",
  },
  launchNews: {
    probe: 'Your probe is on its way to orbit.',
    weather: 'Your weather satellite is on its way to polar orbit.',
    comms: 'Your communications satellite is on its way to its orbit.',
    crewed: 'Your astronauts are on their way to orbit.',
    mars: 'Your probe is on its way to Mars.',
    marsrover: 'Your rover is on its way to Mars.',
    marscargo: 'Your cargo is on its way to Mars.',
    marscrew: 'Your crew are on their way to Mars.',
    venusprobe: 'Your probe is on its way to Venus.',
    venus: 'Your ship is on its way to Venus.',
    sunprobe: 'Your solar watch probe is on its way.',
    asteroid: 'Your rocket is on its way to the asteroid.',
    researchProbe: (body: string) => `Your probe is on its way to ${body}.`,
  },
};
