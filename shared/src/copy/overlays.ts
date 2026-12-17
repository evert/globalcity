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
          label: 'Fire station coverage',
        },
        unprotectedBuildings: {
          label: 'Unprotected buildings',
        },
        helicopterBase: {
          label: 'Helicopter base',
        },
      },
      note: (fireStationRange: number) =>
        `Powered fire stations protect ${fireStationRange} tiles around them: most fires there never start, and the rest spread slower and burn out sooner.`,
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
        `Powered police stations cover ${policeRange} tiles, or ${policeRange2} in a city with a powered university. Homes in range bring the city's crime down (a city hall does too). High crime puts people off moving in, costs taxes, and lots outside police range lose land value.`,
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
        `From ${n(parksFrom)} people residents expect a park, woods or water within ${parkReach} tiles of home, and from ${n(schoolsFrom)} a powered school: an elementary school within ${schoolRange}, or a university within ${universitySchoolRange}. Homes without a park get cheaper buildings, homes without a school stop at medium height, and both put people off moving in, until ${facilityEnough}% of homes have one.`,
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
      note: 'Rail next to zones takes trips off the roads.',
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
        `Homes need a road or rail line to jobs (shops or industry), and shops and industry need one to homes, within ${routeBudget} tiles of road; rail goes ${railRouteCost} times as far. A zone needs the road or track right beside it. Zones with no way there stop growing and empty out.`,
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
      note: "Smog lowers land value and stops homes growing taller. Coal plants pollute far more than anything else. Factories, heavy traffic, airports and seaports pollute too. Wind farms, nuclear plants and parks don't.",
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
        `Parks, forest and water nearby raise value, and so do shops within 8 tiles, bike lanes within ${bikeLandValueRange} and a school within ${schoolRange}. Industry within 12 tiles and smog lower it.`,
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
      note: 'People living or working on each lot, counted as in your population: a lot of houses holds up to 160, apartment blocks and offices up to 800, factories up to 640.',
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
      note: 'The real wind 10 m above the ground (NOAA GFS, this hour), in the squares the game reads it in; arrows point the way it blows, longer the stronger it is. Turbines higher up catch more: offshore ones start a little later.',
    },
    // Venus' three
    height: {
      name: 'Height',
      legend: (from: number | null, to: number | null) =>
        (from === null ? `Below ${to} km` : to === null ? `Over ${from} km` : from < 0 ? `${from} to ${to} km` : `${from}–${to} km`).replace('-', '−'),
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
