import { n } from './format.ts';

export const missions = {
  missions: {
    probe: {
      name: 'Probe',
      where: 'Low Earth orbit',
      does: 'Your first satellite. It beeps for a few days, then burns up. Unlocks crewed flight and the other satellites',
    },
    weather: {
      name: 'Weather satellite',
      where: 'Polar orbit, 800 km up',
      does: 'Clouds on your globe, and storm warnings: floods, tornadoes, tropical storms and blizzards do half the damage in your city',
    },
    comms: {
      name: 'Communications satellite',
      where: 'Geostationary orbit, 35,786 km up',
      does: (commsIncomeBonus: number) => `Your city is better connected: ${commsIncomeBonus}% more tax income`,
    },
    mars: {
      name: 'Mars probe',
      where: 'Mars orbit',
      does: 'A probe flies to Mars, the planet your observatory found, and stays there in orbit, sending back pictures',
    },
    venusprobe: {
      name: 'Venus probe',
      where: 'Venus orbit',
      does: 'A probe flies to Venus and stays there in orbit, sending back pictures',
    },
    venus: {
      name: 'Venus landers',
      where: 'Venus orbit',
      does: 'A ship with five landers. It stays in orbit while you land them one at a time',
    },
    crewed: {
      name: 'Crewed orbit',
      where: 'Low Earth orbit, a day of orbits',
      does: 'Astronauts circle the Earth for a day and splash down at sea. The first crew unlocks your Moon base; fly more for more science',
    },
    lander: {
      name: 'Moon base lander',
      where: 'Your Moon base',
      does: 'Carries modules, supplies and crew to your Moon base',
    },
  },
  needsResearch: {
    needsResearch: (name: string) => `Needs ${name} research`,
  },
  missionLock: {
    firstFly: (needs: string) => `First fly the ${needs}`,
    research: '🔒 Research',
  },
  scienceNews: {
    scienceForWorldsResearch: (count: number) => `+${n(count)} science for the world's research`,
  },
};
