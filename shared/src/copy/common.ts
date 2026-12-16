export const common = {
  mtLabel: {
    gt: (mt: string) => `${mt} Gt`,
    mt: (mt: number) => `${mt} Mt`,
  },
  months: {
    jan: 'Jan',
    feb: 'Feb',
    mar: 'Mar',
    apr: 'Apr',
    may: 'May',
    jun: 'Jun',
    jul: 'Jul',
    aug: 'Aug',
    sep: 'Sep',
    oct: 'Oct',
    nov: 'Nov',
    dec: 'Dec',
  },
  taxPartLabels: {
    res: 'Residential',
    com: 'Commercial',
    ind: 'Industrial',
    civic: 'Civic jobs',
    port: 'Seaport exports',
    hall: 'City hall',
    comms: 'Comms satellite',
    crime: 'Lost to crime',
  },
  powerTradeHelp: 'Power flows over wires across plot borders; surplus is sold at $1 per MW per month.',
  neighbourHelp: 'Cities next to yours, and cities your rail reaches. Rail connecting your zones to theirs boosts commerce.',
  policeHelp: 'Police stations cover 14 tiles: homes in range bring crime down, and lots in range keep their land value. A city hall lowers crime too.',
  trafficHelp: 'Traffic on your roads: zones send cars along nearby roads; busy roads are drawn with traffic.',
  sciAmount: {
    science: 'science',
  },
  ui: {
    backEarth: 'Back to the Earth',
    backToEarthButton: '🌍 Back to Earth',
    energy: '⚡ Energy',
    timeInGlobalcity: '📅 Time in GlobalCity',
  },
  minimap: {
    clickJump: 'Click to jump',
  },
  banners: {
    dismiss: 'Dismiss',
    newVersionGlobalcityAvailable: '✨ A new version of GlobalCity is available.',
  },
  updateBanner: {
    reload: 'Reload',
  },
  toast: {
    clickGoTile: (x: number, y: number) => `Click to go to tile ${x}, ${y}`,
  },
  fmtDays: {
    days: (d: number) => `${d} days`,
  },
};
