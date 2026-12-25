import { n } from './format.ts';

export const overlays = {
  overlayInfo: {
    none: {
      name: 'Normal',
    },
    power: {
      name: 'Power',
      legend: {
        powered: {
          label: 'Powered',
        },
        noPower: {
          label: 'No power',
        },
      },
    },
    fire: {
      name: 'Fire hazard',
      legend: {
        fireStationCoverage: {
          label: 'Fire Department coverage',
        },
        unprotectedBuildings: {
          label: 'Unprotected buildings',
        },
        helicopterBase: {
          label: 'Fire Heliport',
        },
      },
      note: (fireStationRange: number) => `Fire departments with power cover ${fireStationRange} tiles: fewer fires, and they spread slower.`,
    },
    crime: {
      name: 'Crime',
      legend: {
        policeCoverage: {
          label: 'Police coverage',
        },
        unpatrolledZones: {
          label: 'Unpatrolled zones',
        },
      },
      note: (policeRange: number, policeRange2: number) =>
        `Police departments with power cover ${policeRange} tiles, or ${policeRange2} with a university. High crime keeps people away and costs taxes, and unpoliced lots lose land value. A city hall lowers crime too.`,
    },
    facilities: {
      name: 'Facilities',
      legend: {
        schoolAndParkNearby: {
          label: 'School and park nearby',
        },
        noParkNearby: {
          label: 'No park nearby',
        },
        noSchoolNearby: {
          label: 'No school nearby',
        },
        neither: {
          label: 'Neither',
        },
      },
      note: (parksFrom: number, parkReach: number, schoolsFrom: number, schoolRange: number, universitySchoolRange: number, facilityEnough: number) =>
        `From ${n(parksFrom)} people, residents expect a park, woods or water within ${parkReach} tiles. From ${n(schoolsFrom)}, a school within ${schoolRange} or a university within ${universitySchoolRange}. Without them, homes stay small and cheap and fewer people move in, until ${facilityEnough}% of homes have one.`,
    },
    traffic: {
      name: 'Traffic',
      legend: {
        freeFlowing: {
          label: 'Free flowing',
        },
        busy: {
          label: 'Busy',
        },
        jammed: {
          label: 'Jammed',
        },
      },
      note: 'Rail near zones takes cars off the roads.',
    },
    routes: {
      name: 'Routes',
      legend: {
        route: {
          label: 'Route',
        },
        nothingInReach: {
          label: 'Nothing in reach',
        },
        noRoad: {
          label: 'No road',
        },
      },
      note: (routeBudget: number, railRouteCost: number) =>
        `Homes need a road or rail line to jobs, and jobs to homes, within ${routeBudget} tiles of road; rail goes ${railRouteCost} times as far. It must touch the zone. Zones without a route empty out.`,
    },
    pollution: {
      name: 'Pollution',
      legend: {
        some: {
          label: 'Some',
        },
        heavy: {
          label: 'Heavy',
        },
        smog: {
          label: 'Smog',
        },
        heavySmog: {
          label: 'Heavy smog',
        },
      },
      note: 'Smog lowers land value and keeps homes low. Coal plants are the worst; factories, heavy traffic, airports and seaports pollute too.',
    },
    value: {
      name: 'Land value',
      legend: {
        low: {
          label: 'Low',
        },
        high: {
          label: 'High',
        },
      },
      note: (bikeLandValueRange: number, schoolRange: number) =>
        `Raised by parks, forest and water, shops within 8 tiles, bike lanes within ${bikeLandValueRange} and a school within ${schoolRange}. Lowered by smog and industry within 12 tiles.`,
    },
    density: {
      name: 'Density',
      legend: {
        sparse: {
          label: 'Sparse',
        },
        dense: {
          label: 'Dense',
        },
      },
      note: 'People living or working on each lot: up to 160 in houses, 800 in apartments and offices, 640 in factories.',
    },
    wind: {
      name: 'Wind',
      legend: {
        tooCalmForTurbines: {
          label: (windCutIn: number) => `Too calm for turbines (under ${windCutIn} km/h)`,
        },
        n2745KmH: {
          label: '27–45 km/h: turbines at full power',
        },
        stormTurbinesShutDown: {
          label: 'Storm: turbines shut down',
        },
      },
      note: 'The real wind this hour (NOAA GFS), 10 m above the ground. Offshore turbines start a little later.',
    },
    // Venus' three
    height: {
      name: 'Height',
      legend: (from: number | null, to: number | null) =>
        (from === null ? `Below ${to} km` : to === null ? `Over ${from} km` : from < 0 ? `${from} to ${to} km` : `${from}–${to} km`).replace('-', '−'),
    },
    // Mars' only one: the iron in its ground, percent
    iron: {
      name: 'Iron',
      legend: (from: number | null, to: number | null) => (from === null ? `Under ${to}%` : to === null ? `Over ${from}%` : `${from}–${to}%`),
    },
    heat: {
      name: 'Heat',
      legend: (from: number | null, to: number | null) => (from === null ? `Under ${to} °C` : to === null ? `Over ${from} °C` : `${from}–${to} °C`),
    },
    rough: {
      name: 'Rough ground',
      legend: (rough: number) => (rough === 1 ? '1 Smooth' : rough === 5 ? '5 Rough' : `${rough}`),
    },
  },
};
