import { n } from './format.ts';

export const worldPanel = {
  leaderboard: {
    close: 'Close',
    world: '🌍 World',
    stats: '📊 Stats',
    topCities: '🏆 Top cities',
    monuments: '🏛 Monuments',
    counting: 'Counting…',
    city: 'City',
    population: 'Population',
    milestones: 'Milestones',
    shareMilestoneBuildingsUnlocked: 'Share of milestone buildings unlocked (see 🏛 Milestones)',
    plots: 'Plots',
    citiesWhoseMayorsRetiredThem: (monumentMinPop: number) =>
      `Cities whose mayors retired them as monuments after passing ${n(monumentMinPop)} people. They stand forever, frozen as they were left.`,
    retired: 'Retired',
    monumentsTab: (count: number) => `🏛 Monuments${count ? ` (${count})` : ''}`,
    noMonumentsYet: (monumentMinPop: number) => `No monuments yet. Grow a city past ${n(monumentMinPop)} people and you can retire it as the first.`,
    noCitiesYetBeFirst: 'No cities yet — be the first!',
    loading: 'Loading…',
    yourRank: (rank: number, population: number) => `Your rank: #${rank} · ${n(population)} pop`,
    notRankedYetBuildSomething: 'Not ranked yet — build something!',
    worldPopulation: (total: number, cities: number) => `🌍 World population: ${n(total)} in ${cities} ${cities === 1 ? 'city' : 'cities'}`,
  },
  worldTitle: {
    worldIn: (wsYear: null | number) => `🌍 The world${wsYear ? ` in ${wsYear}` : ''}`,
    topCities: '🏆 Top cities',
    monuments: '🏛 Monuments',
  },
  climateSection: {
    cleanPower: 'clean power',
    shareWorldsPowerFromWind: "Share of the world's power from wind, offshore wind and nuclear: no CO2",
    coYear: 'CO₂ a year',
    coWorldEmitsYear: (power: string, industry: string, traffic: string, land: string) =>
      `CO₂ the world emits a year: coal power ${power}, industry ${industry}, cars ${traffic}, forests ${land}`,
    coWorldEmits: 'CO₂ the world emits a year',
    coInAir: 'CO₂ in the air',
    co2InAtmosphere: 'CO2 in the atmosphere, parts per million (296 in 1900)',
    warmingSince1900: 'warming since 1900',
    globalTemperatureComparedWith1900: 'Global temperature compared with 1900',
  },
  worldPop: {
    worldPopulation: (total: number, cities: number) => `World population: ${n(total)} people in ${cities} ${cities === 1 ? 'city' : 'cities'}`,
  },
  leaderboardRow: {
    flySCity: (city: string, name: string, cx: number, cy: number) => `Fly to ${city || `${name}'s city`} (plot ${cx},${cy})`,
    you: (name: string) => `${name} (you)`,
    onlineNow: 'Online now',
  },
};
