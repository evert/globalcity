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
    noOneCanWork: 'The crew lives in the lander and can’t work: house them in a habitat with power',
    habitatsWithPowerHouse: (room: number) => `The habitats with power house ${room}, and all of them have a job: take someone off another module first`,
  },
};
