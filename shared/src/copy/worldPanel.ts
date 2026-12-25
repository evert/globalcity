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
    shareMilestoneBuildingsUnlocked: 'Share of milestones unlocked',
    plots: 'Plots',
    citiesWhoseMayorsRetiredThem: (monumentMinPop: number) => `Cities past ${n(monumentMinPop)} people that their mayors retired.`,
    retired: 'Retired',
    monumentsTab: (count: number) => `🏛 Monuments${count ? ` (${count})` : ''}`,
    noMonumentsYet: (monumentMinPop: number) => `No monuments yet. Cities past ${n(monumentMinPop)} people can become one.`,
    noCitiesYetBeFirst: 'No cities yet',
    loading: 'Loading…',
    yourRank: (rank: number, population: number) => `Your rank: #${rank} · ${n(population)} pop`,
    notRankedYetBuildSomething: 'Not ranked yet',
    worldPopulation: (total: number, cities: number) => `🌍 World population: ${n(total)} in ${cities} ${cities === 1 ? 'city' : 'cities'}`,
  },
  worldTitle: {
    worldIn: (wsYear: null | number) => `🌍 The world${wsYear ? ` in ${wsYear}` : ''}`,
    topCities: '🏆 Top cities',
    monuments: '🏛 Monuments',
  },
  climateSection: {
    cleanPower: 'clean power',
    shareWorldsPowerFromWind: "Share of the world's power made without CO₂",
    coYear: 'CO₂ a year',
    coWorldEmitsYear: (power: string, industry: string, traffic: string, land: string) =>
      `CO₂ the world emits a year: coal power ${power}, industry ${industry}, cars ${traffic}, forests ${land}`,
    coWorldEmits: 'CO₂ the world emits a year',
    coInAir: 'CO₂ in the air',
    co2InAtmosphere: 'CO₂ in the air, parts per million (296 in 1900)',
    warmingSince1900: 'warming since 1900',
    globalTemperatureComparedWith1900: 'Global temperature compared with 1900',
  },
  worldPop: {
    worldPopulation: (total: number, cities: number) => `World population: ${n(total)} people in ${cities} ${cities === 1 ? 'city' : 'cities'}`,
    moonPopulation: (total: number, bases: number) => `Moon population: ${n(total)} in ${bases} ${bases === 1 ? 'base' : 'bases'}`,
    marsPopulation: (total: number, bases: number) => `Mars population: ${n(total)} in ${bases} ${bases === 1 ? 'base' : 'bases'}`,
    venusPopulation: 'Venus population: 0',
  },
  onlineMayors: {
    title: 'Mayors online',
    mayor: 'Mayor',
    location: 'Location',
  },
  leaderboardRow: {
    flySCity: (city: string, name: string, cx: number, cy: number) => `Fly to ${city || `${name}'s city`} (plot ${cx},${cy})`,
    you: (name: string) => `${name} (you)`,
    onlineNow: 'Online now',
  },
};
