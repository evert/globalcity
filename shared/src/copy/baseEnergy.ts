// The Energy panel on the Moon and Mars (client baseenergy.ts): a base's power, as the Earth's Energy panel shows a
// city's. Opened from the ⚡ line in the base's box, or Shift+E.
export const baseEnergy = {
  close: 'Close',
  // “12 kW of 40 kW in use”
  inUse: (all: string) => ` of ${all} in use`,
  percentInUse: (use: number) => `${use}% in use`,
  spare: (kw: string) => `${kw} spare`,
  short: (kw: string) => `⚠ ${kw} short`,
  nothingMakesPower: 'Nothing makes power',
  standby: 'On standby, no crew',
  // the table of what makes power
  source: 'Source',
  count: 'Count',
  output: 'Output',
  max: 'Max',
  share: 'Share',
  solar: 'Solar arrays',
  fuelCells: 'Fuel cells',
  batteries: 'Batteries',
  sunNow: (percent: number) => `Sunlight now: ${percent}% of max`,
  dust: (percent: number) => `dust ${percent}%`,
  // what power is stored as
  stored: 'Stored',
  batteryCharge: (kwh: string, cap: string) => `${kwh} of ${cap} kWh`,
  hydrogen: (kg: string, kwh: string) => `${kg} kg · ${kwh} kWh`,
  giving: (kw: string) => `giving ${kw}`,
  charging: (kw: string) => `charging ${kw}`,
  lasts: (time: string) => `lasts ${time}`,
  fullIn: (time: string) => `full in ${time}`,
  // the table of what uses it
  use: 'Use',
  module: 'Module',
  draw: 'Draw',
  splitting: 'Splitting water',
  chargingBatteries: 'Charging batteries',
  unused: 'Unused',
  total: 'Total',
  // the separate power grids, when there are more than one
  grids: 'Grids',
  grid: 'Grid',
  modules: 'Modules',
  made: 'Made',
  used: 'Used',
  noPower: 'no power',
  // the facts below
  sun: 'Sun',
  // (the Moon's sun is up or down: no height)
  sunUp: (percent: number | null, sets: string) => `${percent === null ? 'up' : `${percent}%`} · sets in ${sets}`,
  sunDown: (rises: string) => `down · rises in ${rises}`,
};
