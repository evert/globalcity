export const disasterEvents = {
  start: {
    yourCity: (emoji: string, verb: string, cityName: string, warned: boolean) =>
      `${emoji} ${verb} ${cityName || 'your city'}!${warned ? ' Your weather satellite gave warning, so it does half the damage.' : ''}`,
    sCity: (emoji: string, verb: string, cityName: string, name: string) => `${emoji} ${verb} ${cityName || `${name}'s city`}.`,
  },
  meltdown: {
    yourCity: (emoji: string, verb: string, cityName: string) =>
      `${emoji} ${verb} ${cityName || 'your city'}! Radiation covers the land around it for hours: nothing can be built there, and the people living and working beside it leave.`,
    sCity: (emoji: string, verb: string, cityName: string, name: string) => `${emoji} ${verb} ${cityName || `${name}'s city`}.`,
  },
};
