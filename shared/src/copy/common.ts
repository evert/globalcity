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
    mission: 'Mars mission control',
    hall: 'City hall',
    comms: 'Comms satellite',
    crime: 'Lost to crime',
  },
  powerTradeHelp: 'Surplus power flows to neighbours over wires, at $1 per MW a month.',
  neighbourHelp: 'Cities next to yours or linked by rail. Rail links raise commercial demand.',
  policeHelp: 'Police departments cover 14 tiles: less crime, and lots keep their land value. A city hall lowers crime too.',
  trafficHelp: 'Traffic on your roads.',
  sciAmount: {
    science: 'science',
  },
  ui: {
    backEarth: 'Back to the Earth',
    backToEarthButton: 'Back to Earth',
    energy: '⚡ Energy',
    timeInGlobalcity: '📅 Time in GlobalCity',
  },
  minimap: {
    clickJump: 'Click to jump',
  },
  banners: {
    dismiss: 'Dismiss',
    newVersionGlobalcityAvailable: '✨ New version available',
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
