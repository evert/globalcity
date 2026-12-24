import { n } from './format.ts';

export const mayorPanel = {
  discordInvite: {
    close: 'Close',
    joinDiscord: 'Join the Discord',
    maybeLater: 'No thanks',
    welcomeBack: 'Welcome back, mayor!',
    joinGlobalcityDiscordGetNotified: 'Join the Discord for game updates and to hear when the next world reset is coming.',
    itsAlsoWhereNeighboursMeet: 'Meet neighbours, find trading partners, suggest features.',
  },
  lifeline: {
    close: 'Close',
    takeLifeline: (lifelineAmount: string) => `Take the ${lifelineAmount} lifeline`,
    notNow: 'Not now',
    lifeline: '🛟 Lifeline',
    yourCityHasLessThan: (lifelineMaxFunds: string, lifelineAmount: string) =>
      `Your city has less than ${lifelineMaxFunds}. Take an emergency loan of ${lifelineAmount} to get it running again.`,
    noInterest: 'No interest',
    repaidAutomaticallyFromEachMonths: (lifelineRepayShare: number) => `Repaid from ${lifelineRepayShare}% of each month's surplus`,
    nothingTakenInMonthsThat: 'Nothing to repay in months that run at a loss',
    newCities: (lifelineEarlyPeakPop: number, lifelineMaxDebt: string) =>
      `Cities under ${n(lifelineEarlyPeakPop)} people can take more, up to ${lifelineMaxDebt} owed`,
    biggerCities: 'Bigger cities: one lifeline at a time',
  },
  monument: {
    close: 'Close',
    makeItMonumentAndStart: 'Make it a monument and start over',
    keepPlaying: 'Keep playing',
    makeYourCityMonument: '🏛 Make your city a monument',
    cityStaysOnMapForever: 'The city and your name stays on the map forever',
    itFrozen: 'No growth, decline, fires or costs, and it is never released',
    itLeavesLeaderboard: 'It leaves the leaderboard; its airports and seaports stay on the world routes',
    youStartOverWithAnd: (startingFunds: string) => `You start over with ${startingFunds} and a free first plot; milestones start from zero`,
    thisCannotBeUndone: 'This cannot be undone',
    yourCity: 'Your city',
    hasPeople: (city: string, population: number) =>
      `${city} has ${n(population)} people. You can keep it on the map as a monument and start a new city somewhere else.`,
  },
  mayor: {
    close: 'Close',
    cityName: 'City name',
    save: 'Save',
    mayorName: 'Mayor name',
    abandonMyCity: '🏳 Abandon my city…',
    makeItMonument: '🏛 Make it a monument…',
    yesAbandonIt: 'Yes, abandon it',
    notConnectedTryAgainIn: 'Not connected. Try again in a moment.',
    keepMyCity: 'Keep my city',
    retireItAsMonumentInstead: '🏛 Retire it as a monument instead',
    startOver: 'Start over',
    mayor: '🎩 Mayor',
    // (a checkbox at the bottom, for this device: no clouds, auroras or soft dusk)
    lowGraphics: 'Low graphics',
    sound: 'Sound',
  },
  saveMayor: {
    yourMayorNeedsName: 'Your mayor needs a name',
    notConnectedTryAgainIn: 'Not connected. Try again in a moment.',
  },
  mayorStart: {
    yourCity: 'your city',
    hasRunOutMoneyAnd: (city: string, debt: string) => `${city} is out of money and owes ${debt} on its lifeline. You can abandon it and start a new city.`,
    stuckOrWantBuildSomewhere: (city: string, monumentPop: number | null) =>
      `You can abandon ${city} and start a new city anywhere.${monumentPop ? ` Or keep it on the map as a monument, now that it has passed ${n(monumentPop)} people.` : ''}`,
    yesAbandonMyCity: (cityName: string) => `Yes, abandon ${cityName || 'my city'}`,
    yourPlotReleased: 'Your plot is released: anyone can claim it',
    allYourPlotsReleased: (owned: number) => `All ${owned} of your plots are released: anyone can claim them`,
    withEverythingYouBuiltStill: (plots: string) => `${plots}, with everything you built`,
    youStartOverWith: (startingFunds: string, funds: number, startingFunds2: number, fundsText: string, debt: number) =>
      `You start over with ${startingFunds}${funds > startingFunds2 ? ` (you have ${fundsText} now)` : ''} and a free first plot${debt > 0 ? '; your lifeline debt is written off' : ''}`,
    youCantClaimYourOld: (abandonReclaimDays: number) => `You can't claim your old plots back for ${abandonReclaimDays} days`,
    milestonesStartAgainFromZero: 'Milestones start from zero',
    thisCannotBeUndone: 'This cannot be undone',
  },
  monumentRow: {
    sCity: (name: string) => `${name}'s city`,
    fly: (city: string, cx: number, cy: number) => `Fly to ${city} (plot ${cx},${cy})`,
    by: (name: string) => `by ${name}`,
  },
};
