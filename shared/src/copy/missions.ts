import { n } from './format.ts';

export const missions = {
  missions: {
    probe: {
      name: 'Probe',
      where: 'Low Earth orbit',
      does: 'Your first satellite. Beeps for a few days, then burns up. Unlocks crewed flight and the other satellites',
    },
    weather: {
      name: 'Weather satellite',
      where: 'Polar orbit, 800 km up',
      does: 'Clouds on your globe, and storm warnings: floods, tornadoes, tropical storms and blizzards do half the damage',
    },
    comms: {
      name: 'Communications satellite',
      where: 'Geostationary orbit, 35,786 km up',
      does: (commsIncomeBonus: number) => `${commsIncomeBonus}% more tax income`,
    },
    mars: {
      name: 'Mars probe',
      where: 'Mars orbit',
      does: 'Orbits Mars and sends back pictures',
    },
    marsrover: {
      name: 'Mars rover',
      where: 'Mars',
      does: 'Land and remotely control a Mars rover',
    },
    // the Mars base's first two cargo rockets, their loads fixed
    marsbuild1: {
      name: 'Base Building 1/2',
      does: 'An ice mine, a fuel plant, solar arrays, storage tanks, a landing pad and a rover for your Mars base',
    },
    marsbuild2: {
      name: 'Base Building 2/2',
      does: 'A habitat, a battery, solar arrays, power lines, a rover and supplies for your Mars base',
    },
    marscargo: {
      name: 'Mars cargo rocket',
      where: 'Your Mars base site',
      does: 'Rovers and base modules for your Mars base',
    },
    marscrew: {
      name: 'Mars crew rocket',
      where: 'Your Mars base',
      does: 'Up to eight astronauts and 10 t of cargo to your Mars base',
    },
    venusprobe: {
      name: 'Venus probe',
      where: 'Venus orbit',
      does: 'Orbits Venus and sends back pictures',
    },
    sunprobe: {
      name: 'Solar watch probe',
      where: 'Between the Sun and Earth, 1.5 million km out',
      does: 'Watches the Sun',
    },
    venus: {
      name: 'Venus landers',
      where: 'Venus orbit',
      does: 'Takes five landers to Venus. You land them one at a time',
    },
    crewed: {
      name: 'Crewed orbit',
      where: 'Low Earth orbit, a day of orbits',
      does: 'Astronauts circle the Earth for a day and splash down at sea. The first flight unlocks your Moon base',
    },
    lander: {
      name: 'Moon base lander',
      where: 'Your Moon base',
      does: 'Carries modules, supplies and crew to your Moon base',
    },
  },
  // the probes to every other world a mayor has found: 'Jupiter probe', 'the Sun'
  researchProbe: {
    name: (body: string) => `${body} probe`,
    where: (body: string) => `${body} orbit`,
    does: (body: string) => `Orbits ${body} and sends back pictures`,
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
