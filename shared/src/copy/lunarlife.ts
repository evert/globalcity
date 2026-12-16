export const lunarlife = {
  resourceNames: {
    oxygen: 'Oxygen',
    water: 'Water',
    food: 'Food',
    power: 'Power',
  },
  cantHire: {
    theresNoCrewAtBase: 'There’s no crew at the base',
    everyoneHasJob: 'Everyone has a job: take someone off another module first',
    noOneCanWork: 'No one can work: the crew lives in the lander until a habitat with power houses them',
    habitatsWithPowerHouse: (room: number) =>
      `The habitats with power house ${room}, and all of them have a job: take someone off another module first. Crew in the lander can’t work`,
  },
};
