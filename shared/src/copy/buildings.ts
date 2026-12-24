import { n } from './format.ts';

export const buildings = {
  tools: {
    query: {
      name: 'Query',
    },
    bulldozer: {
      name: 'Bulldozer',
    },
    road: {
      name: 'Road',
      tradeoff: (upkeepRoad: number) => `$10 a tile, $${upkeepRoad} a year upkeep`,
    },
    bikelane: {
      name: 'Road with bike lanes',
      tradeoff: (upkeepBikeLane: number, upkeepRoad: number, bikeTripMax: number, bikeLandValueRange: number) =>
        `$25 a tile on a road you have, $35 new, $${upkeepBikeLane} a year upkeep (a road: $${upkeepRoad}). ` +
        `Most trips of ${bikeTripMax} tiles or less go by bike. Lots within ${bikeLandValueRange} tiles gain land value`,
    },
    rail: {
      name: 'Rail',
    },
    wire: {
      name: 'Power line',
    },
    buried: {
      name: 'Buried power line',
    },
    park: {
      name: 'Park',
    },
    residential: {
      name: 'Residential zone',
    },
    commercial: {
      name: 'Commercial zone',
    },
    industrial: {
      name: 'Industrial zone',
    },
    fire: {
      name: 'Fire Department',
    },
    police: {
      name: 'Police Department',
    },
    coal: {
      name: 'Coal power plant',
      tradeoff: (coalPower: string) => `${coalPower}, cheap. Its smog lowers land value for a dozen tiles around.`,
    },
    nuclear: {
      name: 'Nuclear plant',
      tradeoff: (nuclearPower: string, cost: number) => `${nuclearPower} of clean power for $${n(cost)}.`,
    },
    stadium: {
      name: 'Stadium',
    },
    seaport: {
      name: 'Seaport',
    },
    airport: {
      name: 'Airport',
    },
    cityhall: {
      name: 'City hall',
    },
    school: {
      name: 'Elementary school',
    },
    windfarm: {
      name: 'Wind turbine',
      tradeoff: (windPower: string, windTurbinePeak: string) =>
        `Clean and cheap, but depends on the real wind: about ${windPower} on a typical day, up to ${windTurbinePeak}.`,
    },
    offshore: {
      name: 'Offshore wind farm',
      tradeoff: (offshorePower: string) => `About ${offshorePower} of clean power, steadier than on land. Costs more, but uses no land.`,
    },
    solar: {
      name: 'Solar farm',
      tradeoff: (solarPeak: string) => `Up to ${solarPeak} of clean power at noon under a clear sky, less under clouds, none at night.`,
    },
    university: {
      name: 'University',
    },
    grandcentral: {
      name: 'Grand Central',
    },
    observatory: {
      name: 'Observatory',
    },
    bigpark: {
      name: 'Park',
    },
    christmastree: {
      name: 'Christmas tree',
    },
    tidal: {
      name: 'Tidal power plant',
      tradeoff: (tidalPower: string, tidalPeak: string) =>
        `Clean power from the real tides: about ${tidalPower}, up to ${tidalPeak}, none at slack water. Must stand on the sea coast.`,
    },
    spaceport: {
      name: 'Spaceport',
      tradeoff: 'Nobody lives or works within 10 tiles of it, and land loses value for 24. More demand for shops and industry. One per city. Needs power.',
    },
    fusion: {
      name: 'Fusion power plant',
      tradeoff: (fusionPower: string, fusionBurnKgDay: number) =>
        `${fusionPower} of clean, steady power. Burns ${fusionBurnKgDay} kg of helium 3 a day, flown home from your Moon base.`,
    },
    moonrockmuseum: {
      name: 'Moon rock museum',
    },
    missioncontrol: {
      name: 'Mars mission control',
    },
    helibase: {
      name: 'Fire Heliport',
      tradeoff: 'Its helicopter puts out fires anywhere in your city and doubles as a Fire Department with a bigger range.',
    },
    groundstation: {
      name: 'Ground station',
    },
    asteroidstone: {
      name: 'Asteroid monument',
    },
    roveryard: {
      name: 'Rover Test Yard',
      tradeoff: 'Practice for your Mars rover. One per city.',
    },
    depot: {
      name: 'Repair Depot',
      tradeoff: 'Its robot crews automatically rebuild infrastructure after disasters',
    },
    terminal: {
      name: 'Container Terminal',
      tradeoff: 'Freight trains can load here. If placed near water it will also serve as a dock for container ships. One per city.',
    },
  },
  milestoneBuildings: {
    fire: {
      name: 'Fire Department',
      news: 'You can build a fire department now.',
      benefits: {
        firesCanBreakOutFrom: 'Fires can break out from now on',
        protects12TilesAroundIt: 'Covers 12 tiles: fewer fires, and they spread slower',
        needsPower: 'Needs power',
      },
    },
    christmastree: {
      name: 'Christmas tree',
      lower: 'Christmas tree',
      news: 'You can put up a Christmas tree.',
      seasonName: 'December',
      benefits: {
        lotsWithinTilesGainLand: (christmasTreeRange: number) => `Lots within ${christmasTreeRange} tiles gain land value`,
        canOnlyBeBuiltIn: 'Only in December',
        itsLightsGlowAtNight: 'Lights up at night',
        needsPower: 'Needs power',
      },
    },
    police: {
      name: 'Police Department',
      news: 'You can build a police department now. It keeps crime down.',
      benefits: {
        covers14Tiles: 'Covers 14 tiles: less crime, and lots keep their land value',
        needsPower: 'Needs power',
      },
    },
    cityhall: {
      name: 'City hall',
      news: 'Your town is now a city. You can build a city hall: 10% more taxes.',
      benefits: {
        n10TaxIncome: '+10% tax income',
        crime40LowerAcrossCity: '40% less crime in the whole city',
        onePerCity: 'One per city',
        needsPower: 'Needs power',
      },
    },
    school: {
      name: 'Elementary school',
      news: 'You can build an elementary school now. It raises land value around it.',
      benefits: {
        lotsWithinTilesGainLand: (schoolRange: number) => `Lots within ${schoolRange} tiles gain land value`,
        needsPower: 'Needs power',
      },
    },
    bikelane: {
      name: 'Road with bike lanes',
      lower: 'road with bike lanes',
      news: 'You can build bike lanes now. They take cars off the road and raise land value.',
      benefits: {
        peopleWhoseTripWorkOr: (bikeTripMax: number) => `Most trips of ${bikeTripMax} tiles or less go by bike (fewer in bad weather)`,
        lotsWithinTilesGainLand: (bikeLandValueRange: number) => `Lots within ${bikeLandValueRange} tiles gain land value`,
        yearTileKeepUp: (upkeepBikeLane: number, upkeepRoad: number) => `$${n(upkeepBikeLane)} a year a tile (a road: $${n(upkeepRoad)})`,
      },
    },
    buried: {
      name: 'Buried power line',
      lower: 'buried power line',
      news: 'You can build buried power lines now.',
      benefits: {
        bareGroundOnly: 'This can only be built on bare ground',
        buildOnIt: 'Anything can be built on it',
      },
    },
    seaport: {
      name: 'Seaport',
      news: 'You can build a seaport now. Industry pays more tax.',
      benefits: {
        industryPaysMoreTax: (seaportIndTaxBoost: number) => `Industry pays ${seaportIndTaxBoost}% more tax (only one seaport counts)`,
        mustTouchWater: 'Must touch open water',
        somePollution: 'Some pollution',
        needsPower: 'Needs power',
      },
    },
    nuclear: {
      name: 'Nuclear plant',
      news: 'You can build a nuclear plant now: clean, steady power.',
      benefits: {
        clean: (nuclearPower: string) => `${nuclearPower} of clean, steady power`,
        needsWorldHaveResearchedNuclear: 'Needs nuclear fission (🔬 Research)',
        meltsDownIfItCatches: 'Melts down if a fire, earthquake or tornado destroys it, and very rarely by itself. Keep a fire department near',
        build: (cost: number) => `$${n(cost)} to build`,
      },
    },
    university: {
      name: 'University',
      news: "You can build a university now and join the world's research.",
      benefits: {
        lotsWithin12TilesGain: 'Lots within 12 tiles gain land value',
        industrialDemandBoost: 'More industrial demand',
        reducesNeedForPolice: 'Police departments cover more tiles',
        nuclearPlantsMeltDownHalf: 'Nuclear meltdowns half as likely',
        onePerCity: 'One per city',
        needsPower: 'Needs power',
      },
    },
    stadium: {
      name: 'Stadium',
      news: 'You can build a stadium now. It raises residential demand.',
      benefits: {
        residentialDemandBoost: 'More residential demand',
        hostsFootballGames: 'Hosts sportsball games',
        needsPower: 'Needs power',
      },
    },
    airport: {
      name: 'Airport',
      news: 'You can build an airport now. It raises commercial demand once another city has one.',
      benefits: {
        commercialDemandBoostOnceAnother: 'More commercial demand once another mayor has one',
        planesFlyBetweenYourCity: 'Planes fly between your cities',
        somePollution: 'Some pollution',
        needsPower: 'Needs power',
      },
    },
    offshore: {
      name: 'Offshore wind farm',
      news: 'You can build offshore wind farms now: clean, steady power.',
      benefits: {
        aboutCleanPowerFromSteadier: (offshorePower: string) => `About ${offshorePower} of clean power, steadier than on land`,
        mustBePlacedEntirelyOn: 'Must be placed entirely on water',
        connectItShoreWithUnderwater: 'Connect it to shore with an underwater power line',
        yearRun: (upkeepOffshore: number) => `$${n(upkeepOffshore)} a year to run`,
      },
    },
  },
  toolPlural: {
    roadsWithBikeLanes: 'Roads with bike lanes',
  },
  customBuildings: {
    crater: {
      name: 'Crater',
    },
    asteroidstone: {
      name: 'Asteroid monument',
    },
    university: {
      name: 'University',
    },
    observatory: {
      name: 'Observatory',
    },
    park_formal: {
      name: 'Formal garden',
    },
    park_pond: {
      name: 'Pond park',
    },
    park_playground: {
      name: 'Playground',
    },
    park_japanese: {
      name: 'Japanese garden',
    },
    park_community: {
      name: 'Community garden',
    },
    park_bandstand: {
      name: 'Bandstand',
    },
    grandcentral: {
      name: 'Grand Central',
    },
    christmastree: {
      name: 'Christmas tree',
    },
    solar: {
      name: 'Solar farm',
    },
    windturbine: {
      name: 'Wind turbine',
    },
    tidal: {
      name: 'Tidal power plant',
    },
    fusion: {
      name: 'Fusion power plant',
    },
    spaceport: {
      name: 'Spaceport',
    },
    moonrockmuseum: {
      name: 'Moon rock museum',
    },
    missioncontrol: {
      name: 'Mars mission control',
    },
    helibase: {
      name: 'Fire Heliport',
    },
    groundstation: {
      name: 'Ground station',
    },
    roveryard: {
      name: 'Rover Test Yard',
    },
    depot: {
      name: 'Repair Depot',
    },
  },
  grandCentral: {
    unlock: "Connect your rail network to another mayor's city",
    benefits: {
      homesAndBusinessesWithin20: 'Fewer car trips within 20 tiles',
      railLinkedNeighboursBring50: 'Neighbours linked by rail bring 50% more demand',
      builtOverEastWestRail: 'Goes over an east-west rail line; trains run through it',
    },
  },
};
