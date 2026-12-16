import { and, n } from './format.ts';

export const launchEvents = {
  lossNews: {
    debris: '☄️ Debris destroyed',
    storm: '☀️ The solar storm destroyed',
  },
  cantLaunch: {
    noSuchMission: 'No such mission',
    firstFly: (needs: string) => `First fly the ${needs}`,
    yourCityAlreadyHas: (kind: string) => `Your city already has a ${kind}`,
    yourCityHasDoneThis: 'Your city has done this one',
    yourCitysUnderWay: (kind: string) => `Your city's ${kind} is under way`,
    nextRocketArrivesIn: (time: string) => `Next rocket arrives in ${time}`,
    thisLaunchCosts: (price: number) => `This launch costs $${n(price)}`,
  },
  launch: {
    launches: (id: string, kind: string) => `🚀 ${id} launches ${kind}`,
  },
  failed: {
    launchFailed: 'Launch failed',
    yourSRocketFailedOn: (kind: string) => `💥 Your ${kind}'s rocket failed on the way up. Try again when you're ready.`,
    sRocketFailedOnIts: (ownerId: string) => `💥 ${ownerId}'s rocket failed on its way up`,
  },
  arrived: {
    yourProbeAtMars: 'Your probe is at Mars',
    yourProbeReachedMarsAnd: (emoji: string, sci: string) => `${emoji} Your probe reached Mars and is at work in orbit, sending back pictures.${sci}`,
    sProbeReachedMars: (emoji: string, id: string) => `${emoji} ${id}'s probe reached Mars`,
    yourProbeAtVenus: 'Your probe is at Venus',
    yourProbeReachedVenusAnd: (emoji: string, sci: string) => `${emoji} Your probe reached Venus and is at work in orbit, sending back pictures.${sci}`,
    sProbeReachedVenus: (emoji: string, id: string) => `${emoji} ${id}'s probe reached Venus`,
    landedOnVenus: 'Landed on Venus',
    yourLanderOnVenus: (emoji: string) => `${emoji} Your lander has landed on Venus.`,
    sLanderOnVenus: (emoji: string, id: string) => `${emoji} ${id}'s lander has landed on Venus`,
    probeInOrbit: 'Probe in orbit',
    yourProbeInOrbitAnd: (afterProbe: string, sci: string) => `📻 Your probe is in orbit and beeping! ${afterProbe}${sci}`,
    sProbeInOrbit: (id: string) => `📻 ${id}'s probe is in orbit`,
    inOrbit: (name: string) => `${name} in orbit`,
    yourInOrbit: (emoji: string, kind: string, does: string, sci: string) => `${emoji} Your ${kind} is in orbit. ${does}.${sci}`,
    sInOrbit: (emoji: string, id: string, kind: string) => `${emoji} ${id}'s ${kind} is in orbit`,
    crewInOrbit: 'Crew in orbit',
    yourAstronautsInOrbit: `👩‍🚀 Your astronauts are in orbit!`,
    sAstronautsInOrbit: (id: string) => `👩‍🚀 ${id}'s astronauts are in orbit`,
  },
  left: {
    yourProbeReEnteredAtmosphere: '📻 Your probe re-entered the atmosphere and burned up, as planned.',
    yourVenusLander: (emoji: string, news: string) => `${emoji} The heat got your Venus lander. ${news}`,
  },
  ended: {
    splashdown: 'Splashdown!',
    splashdownYourAstronautsHome: (first: string, sci: string) => `🌊 Splashdown! Your astronauts are home.${first}${sci}`,
    sAstronautsSplashedDown: (id: string) => `🌊 ${id}'s astronauts splashed down`,
  },
  afterProbe: {
    crewedFlightAndSatellitesUnlocked: 'Crewed flight and the satellites are unlocked at your spaceport.',
    crewedFlight: 'Crewed flight',
    the: (k: string) => `the ${k}`,
    theFirst: (k: string) => `The ${k}`,
    unlockedAtYourSpaceport: (open: string[], waiting: string[]) =>
      `${and(open)} ${open.length > 1 ? 'are' : 'is'} unlocked at your spaceport. ${and(waiting)} ${waiting.length > 1 ? 'wait' : 'waits'} for research.`,
  },
  afterCrewed: {
    landersBuildMoonBaseWait: (tech: string) => `Landers to build a Moon base wait for the ${tech} research.`,
    youCanNowLaunchLanders: 'You can now launch landers to build a Moon base from your spaceport.',
  },
  hazards: {
    solarStormSweepingPastEarth: '☀️ A solar storm is sweeping past the Earth. Satellites are at risk',
  },
  cityOf: {
    mayorSCity: (name: undefined | string) => `${name ?? 'a mayor'}'s city`,
  },
  lose: {
    lost: (kindName: string) => `${kindName} lost`,
    yourLaunchNewOneFrom: (lossNews: string, name: string) => `${lossNews} your ${name}. Launch a new one from your spaceport.`,
  },
};
