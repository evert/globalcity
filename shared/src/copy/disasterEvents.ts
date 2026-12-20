export const disasterEvents = {
  solarStorm: {
    earth: '☀️ A solar storm hit the Earth.',
  },
  start: {
    yourCity: (emoji: string, verb: string, cityName: string, warned: boolean) =>
      `${emoji} ${verb} ${cityName || 'your city'}!${warned ? ' Your weather satellite halved the damage.' : ''}`,
    sCity: (emoji: string, verb: string, cityName: string, name: string) => `${emoji} ${verb} ${cityName || `${name}'s city`}.`,
  },
  meltdown: {
    yourCity: (emoji: string, verb: string, cityName: string) =>
      `${emoji} ${verb} ${cityName || 'your city'}! Nothing can be built on the radiation for hours, and people beside it leave.`,
    sCity: (emoji: string, verb: string, cityName: string, name: string) => `${emoji} ${verb} ${cityName || `${name}'s city`}.`,
  },
};
