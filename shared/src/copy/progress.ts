import { n } from './format.ts';

export const progress = {
  milestoneCell: {
    milestonesUnlocked: (pct: number) => `${pct}% of milestones unlocked`,
  },
  research: {
    close: 'Close',
    researchNotifications: 'Research notifications',
    research: '🔬 Research',
    everyCityWithUniversityContributes: 'Every city with a university contributes to global research.',
    waitingForServer: 'Waiting for the server…',
    // “1.2M science so far · 4,000 science an hour from 3 funded universities”
    soFar: ' so far · ',
    // “1.2M science so far · 4,000 science an hour from 3 funded universities”
    hourFromFundedUniversitY: (universities: number) => ` an hour from ${universities} funded universit${universities === 1 ? 'y' : 'ies'}`,
    researchedEveryCityCanBuild: 'Researched: every city can build it once it reaches its milestone',
    researchedOpenEveryCity: 'Researched: open to every city',
    // “30,000 science to go: about 2 days”
    go: (cost: string) => ` to go: ${cost}`,
    afterAtTodaysRate: (techName: string, cost: string) => `after ${techName}: ${cost} at today's rate`,
    unlocks: (t: string) => `Unlocks: ${t}`,
    nobodyYet: 'Nobody yet: a university comes at 200,000 people.',
    everyTechnologyHasBeenResearched: 'Every technology has been researched.',
    topContributors: 'Top contributors',
  },
  milestones: {
    close: 'Close',
    milestones: '🏛 Milestones',
    asYourCityGrowsIt: 'As your city grows it unlocks special buildings. Here is what you have unlocked, and the next one to work towards.',
    builtOnePerCity: 'Built (one per city)',
    reachedIt: (waitingText: string) => `Reached: it ${waitingText}`,
    unlockedBuildItFromToolbar: 'Unlocked: build it from the toolbar',
    morePeople: (pop: number) => `${n(pop)} more people`,
    people: (pop: number) => `${n(pop)} people`,
    tiles: (cost: string, w: number, h: number) => `${cost} · ${w}×${h} tiles`,
  },
  scienceMilestoneRow: {
    builtOnePerCity: 'Built (one per city)',
    unlockedBuildObservatoryFromToolbar: 'Unlocked: build the Observatory from the toolbar',
    // “1,200 science of 5,000 science”
    of: ' of ',
  },
  discoveryRow: {
    builtOnePerCity: 'Built (one per city)',
    unlocksAtPeople: (name: string, pop: number) => `The ${name} unlocks at ${n(pop)} people`,
    unlockedBuildFromToolbar: (name: string) => `Unlocked: build the ${name} from the toolbar`,
    tiles: (cost: string, t: number, t2: number) => `${cost} · ${t}×${t2} tiles`,
    discovered: 'Discovered',
    discovery: (icon: string) => `${icon} discovery`,
  },
  moonBaseRow: {
    builtOnePerCity: 'Built (one per city)',
    unlockedBuildMoonRockMuseum: 'Unlocked: build the Moon rock museum from the toolbar',
    launchFromYourSpaceport: (unlock: string) => `${unlock}: launch from your spaceport`,
    moon: '🌙 Moon',
    tiles: (cost: string, t: number, t2: number) => `${cost} · ${t}×${t2} tiles`,
  },
  goalRow: {
    // “Mine helium 3 on the Moon. It needs helium 3 mining, which the world's universities are researching together: 40% done, about 3 days”
    waits: (unlock: string, waitingText: string) => `${unlock}. It ${waitingText}`,
    reached: 'Reached',
    unlocksFusionPlant: 'Unlocks the fusion power plant: clean power from helium 3',
    power: '⚡ power',
  },
  grandCentralRow: {
    builtOnePerCity: 'Built (one per city)',
    unlockedClickYourEastWest: 'Unlocked: click your east-west rail line with it',
    grandCentral: 'Grand Central',
    railLink: '🚆 rail link',
    tiles: (cost: string, w: undefined | number, h: undefined | number) => `${cost} · ${w}×${h} tiles`,
  },
  researchUniRow: {
    university: (whose: string) => `🎓 University${whose ? ` of ${whose}` : ''}`,
  },
  researchRows: {
    // “1,440 science an hour for the world”
    hourForWorld: ' an hour for the world',
    noScienceWithoutPower: 'No science without power',
    researchFunding: 'Research funding:',
    year: (costPerYear: string) => `${costPerYear} a year`,
    noResearch: 'No research: the university still teaches',
  },
};
