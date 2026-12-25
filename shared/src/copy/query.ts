import { n } from './format.ts';

export const query = {
  zone: {
    jobs: (count: number) => `Jobs: ${n(count)}`,
    residents: (count: number) => `Residents: ${n(count)}`,
  },
  query: {
    tile: (x: number, y: number, tile: number) => `Tile ${x}, ${y}  #${tile}`,
    powered: '⚡ Powered',
    unpowered: '⚡ Unpowered',
    routeJobsHomes: (isWalk: boolean, isBike: boolean, routeByTrain: undefined | boolean, isRes: boolean) =>
      `${isWalk ? '🚶' : isBike ? '🚲' : '🚗'}${routeByTrain ? '🚆' : ''} Route to ${isRes ? 'jobs' : 'homes'}`,
    noRoad: '🚗 No road',
    noRouteJobs: '🚗 No route to jobs',
    noRouteHomes: '🚗 No route to homes',
    notGrowing: 'Not growing',
    shrinking: (why: string) => `Shrinking: ${why.toLowerCase()}`,
    renameCity: '✎ Rename city',
    missions: '🚀 Missions',
    /** Mars mission control (the Mars base milestone's reward): its city's industry pays more tax while it has power */
    missionControl: (pct: number) => `Industry pays ${pct}% more tax`,
    missionControlNoPower: 'No power: no extra tax',
    /** a tile a rover marked as a rich patch (rover.ts Deposit) */
    richPatch: (isIce: boolean, pct: number) =>
      `${isIce ? '🧊 Ice' : '⚛ Helium 3'}-rich patch: ${isIce ? 'an ice mine' : 'a helium 3 mine'} on it or beside it digs ${pct}% faster`,
  },
  /** why a zone isn't growing or is shrinking (QueryInfo.growth) */
  zoneWhy: {
    noPower: 'No power',
    noRoad: 'No road',
    noRoute: 'No route',
    radiation: 'Radiation',
    launchPad: 'Launch pad nearby',
    gridDown: 'Grid down',
    lowDemand: 'Low demand',
    full: 'Full',
    smog: 'Smog',
    noSchool: 'No school nearby',
    noPark: 'No park nearby',
  },
  /** what is drawn on the map but is no tile of it (client things.ts, hits.ts) */
  things: {
    heatShield: 'Heat shield',
    roverWreck: 'Rover wreck',
    landerWreck: 'Lander wreck',
    cargoLander: 'Cargo lander',
    crewLander: 'Crew lander',
    drillHole: 'Drill hole',
    rock: 'Rock',
    sand: 'Sand',
    ice: 'Ice',
    richIce: 'Ice-rich patch',
    richHe3: 'Helium 3-rich patch',
    train: 'Train',
    freightTrain: 'Freight train',
    helicopter: 'Helicopter',
    capsule: 'Capsule',
    sleigh: 'Santa’s sleigh',
    cow: 'Cow',
    tractor: 'Tractor',
  },
  /** one of them, whose it is */
  cityThing: (city: string, thing: string) => `${city}'s ${thing.toLowerCase()}`,
  plantRow: {
    helium3: (stock: string) => `Helium 3: ${stock}`,
    coalPlantBurns: 'Burns only the coal it needs',
    making: (now: string, max: number, now2: number) => `🏭 Making ${now}${max > 0 ? ` (${now2}%)` : ''}`,
    eachFusionPlantBurnsHelium: (fusionBurnKgDay: string) => `A fusion plant burns ${fusionBurnKgDay} of helium 3 a day, and stops without it`,
  },
  turbineRow: {
    windKmH: (kmh: number) => `🌀 Wind ${kmh} km/h`,
    windKmH2: (kmh: number, peak: string) => `🌀 Wind ${kmh} km/h: making ${peak}`,
    stormKmHShutDown: (kmh: number) => `🌀 Storm (${kmh} km/h): shut down`,
    tooCalm: (kmh: number, needs: number) => `🌀 Too calm (${kmh} km/h): turbines start at ${needs} km/h`,
  },
  vehicle: {
    unknownPort: 'Unknown port',
    flight: (flight: string) => `✈ Flight ${flight}`,
    from: 'From',
    to: 'To',
    carryingPassengersAndT: (passengers: number, freightT: number, freight: string) => `Carrying ${passengers} passengers and ${freightT} t of ${freight}`,
    landsIn: (progress: string) => `Lands in ${progress}`,
    carrying: (amount: number, unit: string, goods: string) => `Carrying ${n(amount)} ${unit} of ${goods}`,
    docksIn: (progress: string) => `Docks in ${progress}`,
  },
};
