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
      tradeoff: (upkeepRoad: number) => `$10 a tile to build, $${upkeepRoad} a year a tile to keep up`,
    },
    bikelane: {
      name: 'Road with bike lanes',
      tradeoff: (upkeepBikeLane: number, upkeepRoad: number, bikeTripMax: number, bikeLandValueRange: number) =>
        `$25 a tile to paint the lanes on a road ($35 laid new), $${upkeepBikeLane} a year a tile to keep up ` +
        `(a road: $${upkeepRoad}). Trips of ${bikeTripMax} tiles or less on bike lanes mostly go by bike, ` +
        `and lots within ${bikeLandValueRange} tiles gain land value`,
    },
    rail: {
      name: 'Rail',
    },
    wire: {
      name: 'Power line',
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
      name: 'Fire station',
    },
    police: {
      name: 'Police station',
    },
    coal: {
      name: 'Coal power plant',
      tradeoff: (coalPower: string) => `Cheap power, ${coalPower}, but its smog drags down land value for a dozen tiles around.`,
    },
    nuclear: {
      name: 'Nuclear plant',
      tradeoff: (nuclearPower: string, cost: number) => `${nuclearPower} of clean power, if you can find the $${n(cost)} up front.`,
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
        `Clean and cheap to run, but it follows the real wind: about ${windPower} on a typical day, up to ${windTurbinePeak} in a gale, little in a calm.`,
    },
    offshore: {
      name: 'Offshore wind farm',
      tradeoff: (offshorePower: string) =>
        `About ${offshorePower} of clean power in the steadier sea wind: dearer than turbines on land, but takes no usable land!`,
    },
    solar: {
      name: 'Solar farm',
      tradeoff: (solarPeak: string) => `Clean power from the real sun: up to ${solarPeak} at noon under a clear sky, less under clouds, nothing at night.`,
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
        `Clean power from the real Moon's tides, about ${tidalPower} and up to ${tidalPeak}: most between high and low water, none at slack water, more near new and full moon. On the coast of the open sea.`,
    },
    spaceport: {
      name: 'Spaceport',
      tradeoff: 'Nobody lives or works within 10 tiles of it, and land loses value for 24. More demand for shops and industry. One per city. Needs power.',
    },
    fusion: {
      name: 'Fusion power plant',
      tradeoff: (fusionPower: string, fusionBurnKgDay: number) =>
        `${fusionPower} of clean power, steady, but only while it has helium 3: ${fusionBurnKgDay} kg a day, flown home from your Moon base. Without it, it stops.`,
    },
    moonrockmuseum: {
      name: 'Moon rock museum',
    },
    helibase: {
      name: 'Firefighter helicopter base',
      tradeoff: 'Its helicopter puts out fires anywhere in your city. Needs power.',
    },
  },
  milestoneBuildings: {
    fire: {
      name: 'Fire station',
      news: 'You can build a fire station now.',
      benefits: {
        firesCanBreakOutFrom: 'Fires can break out from this size on',
        protects12TilesAroundIt: 'Protects 12 tiles around it: most fires there never start, the rest spread slower and burn out sooner',
        needsPower: 'Needs power',
      },
    },
    christmastree: {
      name: 'Christmas tree',
      lower: 'Christmas tree',
      news: 'You can put up a Christmas tree. People love living near one.',
      seasonName: 'December',
      benefits: {
        lotsWithinTilesGainLand: (christmasTreeRange: number) => `Lots within ${christmasTreeRange} tiles gain land value`,
        canOnlyBeBuiltIn: 'Can only be built in December',
        itsLightsGlowAtNight: 'Its lights glow at night',
        needsPower: 'Needs power',
      },
    },
    police: {
      name: 'Police station',
      news: 'You can build a police station now. It keeps crime down.',
      benefits: {
        covers14Tiles: 'Covers 14 tiles: less crime for the homes there, and no crime penalty on land value',
        needsPower: 'Needs power',
      },
    },
    cityhall: {
      name: 'City hall',
      news: 'You gained City status and can build a city hall. It brings in 10% more taxes.',
      benefits: {
        n10TaxIncome: '+10% tax income',
        crime40LowerAcrossCity: 'Crime 40% lower across the city',
        onePerCity: 'One per city',
        needsPower: 'Needs power',
      },
    },
    school: {
      name: 'Elementary school',
      news: 'You can build an elementary school now. People like to live close to one.',
      benefits: {
        lotsWithinTilesGainLand: (schoolRange: number) => `Lots within ${schoolRange} tiles gain land value`,
        needsPower: 'Needs power',
      },
    },
    bikelane: {
      name: 'Road with bike lanes',
      lower: 'road with bike lanes',
      news: 'You can build bike lanes now. Bike lanes take cars off the road for short commutes and increase land value.',
      benefits: {
        layItNew: 'Lay it new, or paint the lanes on a road you have',
        peopleWhoseTripWorkOr: (bikeTripMax: number) =>
          `People whose trip to work or home runs on bike lanes for ${bikeTripMax} tiles or less mostly cycle (fewer in rain, snow and cold), off the roads`,
        lotsWithinTilesGainLand: (bikeLandValueRange: number) => `Lots within ${bikeLandValueRange} tiles gain land value`,
        yearTileKeepUp: (upkeepBikeLane: number, upkeepRoad: number) =>
          `$${n(upkeepBikeLane)} a year a tile to keep up, three times a road's $${n(upkeepRoad)}`,
      },
    },
    seaport: {
      name: 'Seaport',
      news: 'You can build a seaport now. It boosts industrial productivity and tax income.',
      benefits: {
        industryPaysMoreTax: (seaportIndTaxBoost: number) => `Industry pays ${seaportIndTaxBoost}% more tax; only one seaport counts`,
        mustBeWithin6Tiles: 'Must be within 6 tiles of water',
        somePollution: 'Some pollution',
        needsPower: 'Needs power',
      },
    },
    nuclear: {
      name: 'Nuclear plant',
      news: 'You can build a nuclear plant now: clean power, day and night, whatever the weather.',
      benefits: {
        clean: (nuclearPower: string) => `${nuclearPower} of clean, steady power: enough for a big city, day and night, whatever the weather`,
        needsWorldHaveResearchedNuclear: 'Needs the world to have researched nuclear fission (🔬 Research)',
        meltsDownIfItCatches:
          'Melts down if it catches fire or an earthquake or tornado brings it down, and very rarely by itself: radiation for hours all round it (keep a fire station near)',
        build: (cost: number) => `$${n(cost)} to build`,
      },
    },
    university: {
      name: 'University',
      news: 'You can build a university now. It lets you take part in world research projects.',
      benefits: {
        lotsWithin12TilesGain: 'Lots within 12 tiles gain land value',
        industrialDemandBoost: 'Industrial demand boost (research jobs)',
        reducesNeedForPolice: 'Reduces need for police',
        nuclearPlantsMeltDownHalf: 'Nuclear plants melt down half as often',
        onePerCity: 'One per city',
        needsPower: 'Needs power',
      },
    },
    stadium: {
      name: 'Stadium',
      news: 'You can build a stadium now. It boosts residential demand.',
      benefits: {
        residentialDemandBoost: 'Residential demand boost',
        hostsFootballGames: 'Hosts football games',
        needsPower: 'Needs power',
      },
    },
    airport: {
      name: 'Airport',
      news: 'You can build an airport now. It boosts commercial demand once another city has one too.',
      benefits: {
        commercialDemandBoostOnceAnother: 'Commercial demand boost once another mayor has an airport',
        planesFlyBetweenYourCity: 'Planes fly between your city and theirs',
        somePollution: 'Some pollution',
        needsPower: 'Needs power',
      },
    },
    offshore: {
      name: 'Offshore wind farm',
      news: 'You can build offshore wind farms now: clean power from the steadier sea wind.',
      benefits: {
        aboutCleanPowerFromSteadier: (offshorePower: string) =>
          `About ${offshorePower} of clean power from the steadier sea wind, on water you can't build on anyway`,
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
    helibase: {
      name: 'Firefighter helicopter base',
    },
  },
  grandCentral: {
    unlock: "Connect your rail network to another mayor's city",
    benefits: {
      homesAndBusinessesWithin20: 'Homes and businesses within 20 tiles count as served by rail: fewer car trips',
      railLinkedNeighboursBring50: 'Rail-linked neighbours bring 50% more demand',
      builtOverEastWestRail: 'Built over an east-west rail line: the track stays, and trains run through',
    },
  },
};
