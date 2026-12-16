import { n } from './format.ts';

export const mayorPanel = {
  discordInvite: {
    close: 'Close',
    joinDiscord: 'Join the Discord',
    maybeLater: 'Maybe later',
    welcomeBack: 'Welcome back, mayor!',
    joinGlobalcityDiscordGetNotified:
      'Join the GlobalCity Discord to get notified of game updates and to hear when the next world reset is coming, so you can plan your next city.',
    itsAlsoWhereNeighboursMeet: "It's also where neighbours meet, find trading partners, and suggest what to build next.",
  },
  lifeline: {
    close: 'Close',
    takeLifeline: (lifelineAmount: string) => `Take the ${lifelineAmount} lifeline`,
    notNow: 'Not now',
    lifeline: '🛟 Lifeline',
    yourCityHasLessThan: (lifelineMaxFunds: string, lifelineAmount: string) =>
      `Your city has less than ${lifelineMaxFunds}. Take an emergency loan of ${lifelineAmount} to get it running again: enough for a power plant and repairs.`,
    noInterest: 'No interest',
    repaidAutomaticallyFromEachMonths: (lifelineRepayShare: number) => `Repaid automatically from ${lifelineRepayShare}% of each month's surplus`,
    nothingTakenInMonthsThat: 'Nothing is taken in months that run at a loss',
    newCities: (lifelineEarlyPeakPop: number, lifelineMaxDebt: string) =>
      `New cities (under ${n(lifelineEarlyPeakPop)} people) may take another while still repaying, up to ${lifelineMaxDebt} owed`,
    biggerCities: 'Bigger cities: one lifeline at a time',
  },
  monument: {
    close: 'Close',
    makeItMonumentAndStart: 'Make it a monument and start over',
    keepPlaying: 'Keep playing',
    makeYourCityMonument: '🏛 Make your city a monument',
    cityStaysOnMapForever: 'The city stays on the map forever under your name, exactly as it is now',
    itFrozen: 'It is frozen: no growth, no decline, no fires, no costs, and it is never released',
    itLeavesLeaderboard: 'It leaves the leaderboard; its airports and seaports stay on the world routes',
    youStartOverWithAnd: (startingFunds: string) =>
      `You start over with ${startingFunds} and claim a new first plot anywhere; milestones start again from zero`,
    thisCannotBeUndone: 'This cannot be undone',
    yourCity: 'Your city',
    hasPeople: (city: string, population: number) =>
      `${city} has ${n(population)} people. You can retire it as a monument: a lasting record of what you built, while you start a new city somewhere else.`,
  },
  mayor: {
    close: 'Close',
    cityName: 'City name',
    save: 'Save',
    mayorName: 'Mayor name',
    abandonMyCity: '🏳 Abandon my city…',
    makeItMonument: '🏛 Make it a monument…',
    yesAbandonIt: 'Yes, abandon it',
    notConnectedTryAgainIn: 'Not connected — try again in a moment.',
    keepMyCity: 'Keep my city',
    retireItAsMonumentInstead: '🏛 Retire it as a monument instead',
    startOver: 'Start over',
    mayor: '🎩 Mayor',
  },
  saveMayor: {
    yourMayorNeedsName: 'Your mayor needs a name',
    notConnectedTryAgainIn: 'Not connected — try again in a moment.',
  },
  mayorStart: {
    yourCity: 'your city',
    hasRunOutMoneyAnd: (city: string, debt: string) =>
      `${city} has run out of money and still owes ${debt} on its lifeline. If it can't recover, you can leave it behind and found a new city.`,
    stuckOrWantBuildSomewhere: (city: string) =>
      `Stuck, or want to build somewhere else? You can leave ${city} behind and found a new city anywhere in the world.`,
    yesAbandonMyCity: (cityName: string) => `Yes, abandon ${cityName || 'my city'}`,
    orNowThatItHas: (monumentMinPop: number) => ` Or, now that it has passed ${n(monumentMinPop)} people, keep it on the map for good as a monument.`,
    yourPlotReleased: 'Your plot is released: anyone can claim it',
    allYourPlotsReleased: (owned: number) => `All ${owned} of your plots are released: anyone can claim them`,
    withEverythingYouBuiltStill: (plots: string) => `${plots}, with everything you built still standing`,
    youStartOverWith: (startingFunds: string, funds: number, startingFunds2: number, fundsText: string, debt: number) =>
      `You start over with ${startingFunds}${funds > startingFunds2 ? ` (you have ${fundsText} now)` : ''} and claim a new first plot for free${debt > 0 ? '; your lifeline debt is written off' : ''}`,
    youCantClaimYourOld: (abandonReclaimDays: number) => `You can't claim your old plots back for ${abandonReclaimDays} days`,
    milestonesStartAgainFromZero: 'Milestones start again from zero',
    thisCannotBeUndone: 'This cannot be undone',
  },
  monumentRow: {
    sCity: (name: string) => `${name}'s city`,
    fly: (city: string, cx: number, cy: number) => `Fly to ${city} (plot ${cx},${cy})`,
    by: (name: string) => `by ${name}`,
  },
};
