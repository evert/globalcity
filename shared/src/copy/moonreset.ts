import { n } from './format.ts';

export const moonreset = {
  museumPark: 'Your Moon rock museum is now a park.',
  resetNews: {
    itsLaunch: 'its launch',
    itsLaunches: (launches: number) => `its ${launches} launches`,
    yourMoonBaseWasReset: (refund: number, spent: string, museum: string) =>
      `🌙 Your Moon base was reset for the Moon’s new gameplay, and the $${n(refund)} your city spent on ${spent} is refunded. ` +
      museum +
      'Bases now have a crew to keep alive, power to keep through the lunar night and ice to mine. ' +
      'To go back, fly a probe and a crewed orbit from your spaceport first.',
  },
  resetPush: {
    yourMoonBaseWasReset: 'Your Moon base was reset',
    moonHasNewGameplay: (refund: number, launches: number, museum: string) =>
      `The Moon has new gameplay. The $${n(refund)} spent on your ${launches === 1 ? 'launch' : `${launches} launches`} is refunded.` + museum,
  },
  museumOnlyNews: '🌙 Your Moon rock museum is now a park: the Moon was reset for new gameplay.',
  milestoneOnlyNews: '🌙 The Moon was reset for new gameplay, and your Moon base milestone with it: build a new base to reach it again.',
  pushOf: {
    title: {
      moonWasReset: 'The Moon was reset',
    },
  },
};
