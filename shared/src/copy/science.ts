export const science = {
  techs: {
    bikelanes: {
      name: {
        bikeLanes: 'Bike lanes',
      },
      first: {
        oceanParkway: 'Ocean Parkway, Brooklyn: the first designated bike path in the United States',
      },
    },
    fission: {
      name: {
        nuclearFission: 'Nuclear fission',
      },
      first: {
        obninskUssrFirstNuclearPower: 'Obninsk, USSR: the first nuclear power station on a grid',
      },
    },
    wind: {
      name: {
        windTurbines: 'Wind turbines',
      },
      first: {
        crotchedMountain: 'Crotched Mountain, New Hampshire: the first wind farm',
      },
    },
    photovoltaics: {
      name: {
        photovoltaics: 'Photovoltaics',
      },
      first: {
        hesperiaCaliforniaFirstMegawattSolar: 'Hesperia, California: the first megawatt solar plant',
      },
    },
    offshore: {
      name: {
        offshoreWind: 'Offshore wind',
      },
      first: {
        vindebyDenmarkFirstOffshoreWind: 'Vindeby, Denmark: the first offshore wind farm',
      },
    },
    spaceflight: {
      name: {
        spaceMissions: 'Space missions',
      },
      first: {
        baikonurUssrSputnik1Goes: 'Baikonur, USSR: Sputnik 1 goes up, the first satellite in orbit',
      },
      unlocks: {
        spaceportAndLaunchesMoonFrom: 'Spaceport, and launches to the Moon from it',
      },
      news: {
        citiesThatHaveFoundMoon: 'Cities that have found the Moon in the sky and have 600,000 people can now build a spaceport.',
      },
    },
    weathersat: {
      name: {
        weatherSatellites: 'Weather satellites',
      },
      first: {
        capeCanaveral: 'Cape Canaveral, Florida: TIROS-1 sends back the first pictures of clouds from orbit',
      },
      unlocks: {
        weatherSatellites: 'Weather satellites, launched from a spaceport',
      },
      news: {
        spaceportsCanNowLaunchWeather: 'Spaceports can now launch weather satellites.',
      },
    },
    commsat: {
      name: {
        communicationsSatellites: 'Communications satellites',
      },
      first: {
        capeCanaveral: 'Cape Canaveral, Florida: Syncom 3, the first satellite in geostationary orbit, relays the Tokyo Olympics',
      },
      unlocks: {
        communicationsSatellites: 'Communications satellites, launched from a spaceport',
      },
      news: {
        spaceportsCanNowLaunchCommunications: 'Spaceports can now launch communications satellites.',
      },
    },
    he3: {
      name: {
        helium3Mining: 'Helium 3 mining',
      },
      first: {
        notDoneYet: 'Not done yet. Apollo 11’s samples (1969) showed that the Moon’s dust holds helium 3 from the solar wind',
      },
      unlocks: {
        helium3Mine: 'The helium 3 mine, a Moon base module',
      },
      news: {
        moonBasesCanNowMine: 'Moon bases can now mine helium 3',
      },
    },
    fusion: {
      name: {
        fusionPower: 'Fusion power',
      },
      first: {
        notOnGridYet: 'Not on a grid yet. In 2022 the National Ignition Facility in California got more energy out of a fusion shot than its lasers put in',
      },
      news: {
        citiesCanNowBuildFusion: 'Cities that have mined helium 3 on the Moon can now build fusion power plants.',
      },
    },
    heatproof: {
      name: {
        heatProofElectronics: 'Heat-proof electronics',
      },
      first: {
        cleveland: 'Cleveland, Ohio: NASA’s silicon carbide chips run for 521 hours at 460 °C',
      },
      unlocks: {
        // only for a mayor who has the Venus landers in Missions; the others see no “Unlocks” line
        venusLanders: 'Venus landers',
      },
      news: {
        // everyone's news: nothing of Venus
        electronicsCanNowWork: 'Electronics can now work at 460 °C.',
      },
    },
    marsRovers: {
      name: {
        marsRovers: 'Mars rovers',
      },
      first: {
        aresVallis: 'Ares Vallis, Mars: Sojourner rolls off its lander, the first rover on another planet',
      },
      unlocks: {
        marsRover: 'Mars rover',
      },
      news: {
        spaceportsCanNowSendRovers: 'Spaceports can now send rovers to Mars.',
      },
    },
    buried: {
      name: {
        buriedPowerLines: 'Buried power lines',
      },
      first: {
        pearlStreet: "Pearl Street, New York: Edison's power station sends its power through cables under the streets",
      },
    },
    deepspace: {
      name: {
        deepSpaceProbes: 'Deep space probes',
      },
      first: {
        pioneer10: 'Cape Canaveral: Pioneer 10 lifts off, the first probe to cross the asteroid belt',
      },
      unlocks: {
        deepSpaceProbe: 'Deep Space Probe',
      },
      news: {
        spaceportsCanNowSendProbes: 'Spaceports can now send probes into deep space.',
      },
    },
  },
  scienceMilestone: {
    name: 'Contribute to science',
    unlock: "Have your universities add 1,000 science to the world's research",
    benefits: {
      unlocksObservatory: 'Unlocks the Observatory: lots within 12 tiles gain land value',
      withObservatory: 'With an observatory: unlocks the 🌐 Globe view',
      onePerCity: 'One per city',
      needsPower: 'Needs power',
    },
  },
  estimateText: {
    researched: 'researched',
    stalledNoFundedUniversitiesRight: 'stalled: no funded universities',
    aboutMinutes: (h: number) => `about ${h} minutes`,
    aboutHourS: (h: number) => `about ${h} hour${h === 1 ? '' : 's'}`,
    aboutDays: (d: number) => `about ${d} days`,
  },
};
