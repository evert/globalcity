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
    renameCity: '✎ Rename city',
    missions: '🚀 Missions',
  },
  plantRow: {
    helium3: (stock: string) => `Helium 3: ${stock}`,
    coalPlantBurns: 'A coal plant burns (and pays for fuel for) only what the grid draws of it',
    making: (now: string, max: number, now2: number) => `🏭 Making ${now}${max > 0 ? ` (${now2}%)` : ''}`,
    eachFusionPlantBurnsHelium: (fusionBurnKgDay: string) => `Each fusion plant burns ${fusionBurnKgDay} of helium 3 a day, and makes nothing without it`,
  },
  turbineRow: {
    windKmH: (kmh: number) => `🌀 Wind ${kmh} km/h`,
    windKmH2: (kmh: number, peak: string) => `🌀 Wind ${kmh} km/h: making ${peak}`,
    stormKmHShutDown: (kmh: number) => `🌀 Storm (${kmh} km/h): shut down to be safe`,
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
