import { and, n } from './format.ts';

export const moonEvents = {
  cityOf: {
    sCity: (mayor: string) => `${mayor}'s city`,
  },
  ventText: {
    vented: (kg: string, holds: string) => `Vented ${kg} of ${holds}: the base’s other stores couldn’t hold it`,
  },
  ventedText: {
    of: (v: string, k: string) => `${v} of ${k}`,
    vented: (parts: string[]) => `Vented ${and(parts)}`,
  },
  noRoom: (canistersMax: number) => `no room for more canisters (${canistersMax} at most)`,
  linkIt: {
    linkItThemSolarArray: (count: number) => `Link ${count === 1 ? 'it' : 'them'} to a solar array or hydrogen plant with a power line`,
  },
  fitHoused: {
    someYourMoonCrewMoved: (freed: number) =>
      `🚀 Some of your Moon crew moved into the lander: no habitat with power has room. Crew in a lander can’t work: ${freed === 1 ? 'one job is' : `${freed} jobs are`} open`,
  },
  storm: {
    title: 'Moon base',
    stormIn: (h: number, min: number) => `☀ Solar storm at your Moon base in ${h ? `${h} h` : `${min} min`}`,
    stormFor: (h: number) => `☀ Solar storm at your Moon base for ${h} h`,
    overLimit: (count: number, mSv: number) => `☀ ${count} crew at your Moon base ${count === 1 ? 'is' : 'are'} over ${mSv} mSv`,
    groundedHome: (count: number, mSv: number) => `🚀 ${count} crew over ${mSv} mSv are flying home from your Moon base`,
    stormSwitchOnly: (name: string) => `The ${name} has no storm setting`,
  },
  noPad: {
    everyLandingPadTaken: 'Every landing pad is taken: place another pad, scrap a lander or fly one home',
    placeYourLandingPadFirst: 'Place your landing pad first: a lander needs a free one',
    yourBaseHasNoLanding: 'Your base has no landing pad: scrap a lander or fly one home first, and pack a pad on the next',
  },
  cantFly: {
    monumentDoesntLaunch: 'A monument doesn’t launch',
    worldHasntResearchedYet: (techName: string) => `The world hasn’t researched ${techName} yet (see 🔬 Research)`,
    yourCityNeedsSpaceportLaunch: 'Your city needs a spaceport to launch rockets',
    yourSpaceportNeedsPower: 'Your spaceport needs power',
  },
  cantLaunch: {
    thisServerHasNoMoon: 'This server has no Moon',
    firstFly: (needs: string) => `First fly the ${needs}`,
    yourFirstLanderHasLand: 'Your first lander has to land before the next can fly',
    launchCosts: (launchCost: number) => `A launch costs $${n(launchCost)}`,
  },
  launch: {
    crewNeedsHabitat: 'The crew needs a habitat. Pack one',
    goodsRoom: (room: string, good: string) => `Your base has room for ${room} of ${good}.`,
    yourHabitatsHaveRoomFor: (room: number) => `Your habitats have room for ${room}. Pack another for more crew`,
    launchesLanderBuildBaseOn: (cityName: string, count: number) =>
      `🚀 ${cityName} launches ${count === 1 ? 'a lander to build a base on the Moon' : 'a lander to its Moon base'}!`,
  },
  cantLand: {
    youHaveNoLanderOn: 'You have no lander on its way. Launch one from your spaceport',
    yourBaseAlreadyOnMoon: 'Your base is already on the Moon',
    yourLanderIsntAtMoon: 'Your lander isn’t at the Moon yet',
    thisPlotTaken: 'This plot is taken',
  },
  nearMoon: {
    yourLanderOrbitingMoon: '🌙 Your lander is orbiting the Moon. Pick a free plot to land on.',
    pickLandingPlot: 'Pick a landing plot',
  },
  touchDown: {
    touchdownYourLanderOnMoon: (news: string) => `🌙 Touchdown! Your lander is on the Moon. Place its cargo from the toolbar.${news}`,
    touchdownLanderDownBesideYour: (bare: undefined | boolean, crew: number, news: string) =>
      `🌙 Touchdown! A lander is ${bare ? 'down beside your base' : 'on your base’s pad'}${crew ? ` with ${crew} crew` : ''}.${news}`,
    touchdown: 'Touchdown!',
    supplyCanisterSupplyCanistersPut: (added: number) =>
      `📦 ${added === 1 ? 'A supply canister' : `${added} supply canisters`} put down by the lander: your stores are full.`,
    sLanderTouchedDownOn: (cityName: string) => `🌙 ${cityName}'s lander touched down on the Moon`,
  },
  splashDown: {
    splashdownYourLanderYourAstronaut: (crew: number, he3: string | null, lost: string | null, tanks: string) =>
      `🌊 Splashdown! ${crew === 0 ? 'Your lander is' : crew === 1 ? 'Your astronaut is' : `Your ${crew} crew are`} back from the Moon.${he3 ? ` It brought ${he3} of helium 3 home${lost ? `, but your city's tanks hold ${tanks}: ${lost} was lost` : ''}.` : ''}`,
    splashdown: 'Splashdown!',
    sMoonCrewSplashedDown: (cityName: string) => `🌊 ${cityName}'s Moon crew splashed down safely`,
  },
  crash: {
    crewAndCargoWereLost: (crew: number) => `${crew} crew and the cargo were lost`,
    noOneWasAboard: 'No one was aboard, but the cargo was lost',
    yourLanderCrashedLandingWithout: (lost: string) => `💥 Your lander crashed landing without a pad. ${lost}.`,
    yourLanderCrashedInto: (what: string, lost: string) => `💥 Your lander had no room to land and destroyed your ${what}. ${lost}.`,
    landerLost: 'Lander lost',
    sLanderCrashedOnMoon: (cityName: string) => `💥 ${cityName}'s lander crashed on the Moon`,
  },
  survey: {
    yourRoverFoundIce: '🧊 Your rover found ice! The ice mine is unlocked: pack one on your next launch.',
    sRoverFoundIceOn: (cityName: string) => `🧊 ${cityName}'s rover found ice on the Moon`,
  },
  find: {
    iceMine: 'an ice mine',
    helium3Mine: 'a helium 3 mine',
    yourRoverFound: (isIce: boolean, what: string, mine: string, pct: string) =>
      `${isIce ? '🧊' : '⚛'} Your rover found ${what}: ${mine} on it or beside it digs ${pct} faster`,
    yourRoverFoundSample: (name: string, sci: number, rare: undefined | boolean) =>
      `🪨 Your rover found ${name}: +${n(sci)} science${rare ? '. A rare find!' : ''}`,
  },
  runOut: {
    ranOutCrewLeft: (what: string) => `🚨 Your Moon base ran out of ${what}. The crew flew home, and the base is on standby until a new crew arrives.`,
    ranOutCrewStranded: (what: string, crew: number) =>
      `🚨 Your Moon base ran out of ${what}, and ${crew} crew have no seat home. Get a lander there within 48 hours.`,
    crewStrandedAtSMoon: (crew: number, cityName: string, what: string) => `🚨 ${crew} crew are stranded at ${cityName}'s Moon base, out of ${what}.`,
  },
  relieve: {
    yourMoonBaseRunningAgain: `✅ Your Moon base is running again. The crew is safe.`,
    rescuedLastYourMoonCrew: `✅ Rescued! The last of your Moon crew is on the way home. The base is on standby.`,
  },
  lose: {
    yourMoonCrewWasLost: (count: number) => `🕯 Your Moon crew of ${count} was lost. The base is on standby until a new crew arrives.`,
    lostCrewOnMoon: (cityName: string, count: number) => `🕯 ${cityName} lost ${count} crew on the Moon.`,
  },
  switch: {
    cantBeSwitchedOff: (name: string) => `The ${name} can’t be switched off`,
    // a habitat switched off
    crewDoesntFit: 'The crew doesn’t fit in the other habitats and landers',
    doesntUsePower: (name: string) => `The ${name} doesn’t use power`,
    hasNoModes: (name: string) => `The ${name} has no modes`,
    fuelCellPlantsModeAuto: 'A hydrogen plant’s mode is auto, make hydrogen or make power',
    noOneWorksIn: (name: string) => `No one works in the ${name}`,
    takesOneWorkerUpWorkers: (name: string, workers: number) => `The ${name} takes ${workers === 1 ? 'one worker' : `up to ${workers} workers`}`,
  },
  tank: {
    isntStorageTank: (modName: string) => `The ${modName} isn’t a storage tank`,
    storageTankHolds: (tankHolds: string) => `A storage tank holds ${tankHolds}`,
  },
  sendHome: {
    yourBaseHasNoLander: 'Your base has no lander parked',
    landerSeats: (landerSeats: number, crew: number) => `A lander seats ${landerSeats} (${crew} crew at the base)`,
    noLanderYourBaseThere: 'No lander of your base there',
    noLanderOnThisPad: 'No lander on this pad',
    thatIsntLander: 'That isn’t a lander',
    crewLiveInLanderS: (inLander: number, landersCount: number, must: number) =>
      `${inLander} crew live in the lander${landersCount === 1 ? '' : 's'}. Take ${must === 1 ? 'one' : must} of them home on it, or make room in a habitat with power first`,
  },
  scrapLander: {
    noCrew: 'Scrapping a lander takes crew at the base',
    loaded: 'The lander isn’t empty',
    noRoom: (amount: string) => `No room for ${amount} of steel`,
    crewLiveInIt: (inLander: number) => `${inLander} crew live in landers. Make room in a habitat with power first`,
  },
  moonBases: {
    yourCityHasNoMoon: 'Your city has no Moon base yet. Launch from your spaceport',
    theresLanderOnThisPad: 'There’s a lander on this pad',
    landerComingInThisPad: 'A lander is coming in to this pad',
    whatItsStoresHeldIn: (added: number) => `📦 What its stores held is in ${added === 1 ? 'a supply canister' : `${added} supply canisters`} where it stood`,
    moduleHasModulesHaveNo: (cut: number, cutText: string) => `${cut === 1 ? 'A module has' : `${cut} modules have`} no power now. ${cutText}`,
    // (Mars) a store, tank, habitat, ice mine or supply crate can't go or change: what it holds fits nowhere else
    noRoomFor: (goods: readonly string[]) => `No room for its ${and([...goods])}`,
    noPowerLineLeftAt: 'No power line left at the base. Send more on a launch',
    onlyBasesModulesCanBe: 'Only the base’s modules can be built on the Moon',
    supplyCanistersArentPlaced: 'Supply canisters can’t be placed: the base puts them down when its stores are full',
    noAtBase: (modName: string) => `No ${modName} at the base. Send one on a launch`,
    baseOnlyGetsOne: (modName: string) => `The base only gets one ${modName}`,
    notPoweredYet: (linkIt: string) => `Not powered yet. ${linkIt}`,
  },
  cantClear: {
    crewLiveHere: (here: number) => `${here} crew live here. Make room in another habitat, or land a lander for them first`,
  },
  checkMilestone: {
    yourMoonBaseComplete: '🏛 Your Moon base is complete! You can build a Moon rock museum back on Earth.',
    builtMoonBase: (cityName: string, name: string) => `🏛 ${cityName} (${name}) built a Moon base`,
  },
  firstHelium3: {
    yourMoonBaseMined: (canBuild: boolean) => `⚛ Your Moon base mined its first helium 3!${canBuild ? ' You can build a fusion power plant now.' : ''}`,
    minedHelium3: (cityName: string, name: string) => `⚛ ${cityName} (${name}) mined helium 3 on the Moon`,
  },
  claims: {
    moonBase: (cityName: string) => `${cityName} Moon Base`,
  },
};
