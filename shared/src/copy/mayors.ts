import { n } from './format.ts';

export const mayors = {
  namesLockedMsg: 'Your mayor and city names have been set by the admin and can no longer be changed',
  create: {
    mayor: (randomBytes: string) => `Mayor-${randomBytes}`,
  },
  uniqueCityName: {
    newText: (name: string) => `New ${name}`,
  },
  defaultCityName: {
    settlement: (cx: number, cy: number) => `Settlement ${cx},${cy}`,
  },
  renameCity: {
    thereAlreadyCityCalled: (name: string) => `There is already a city called ${name}`,
  },
  claim: {
    invalidChunk: 'Invalid chunk',
    youAlreadyOwnThisChunk: 'You already own this chunk',
    chunkAlreadyClaimed: 'Chunk already claimed',
    youLeftThisPlotWhen: (days: number) =>
      `You left this plot when you abandoned your city: you can claim it again in ${days} ${days === 1 ? 'day' : 'days'}. Start your new city somewhere else.`,
    notEnoughLandHereFound: (minLand: number, land: string) =>
      `Not enough land here to found a city: a first plot needs at least ${n(minLand)} land tiles, this one has ${land}. Try "Find free plot" in the top bar.`,
    notEnoughLandHere: (minLand: number, land: string) => `Not enough land here: a plot needs at least ${n(minLand)} land tiles, this one has ${land}`,
    yourCityAtMaximumPlots: (maxChunksPerPlayer: number) => `Your city is at the maximum of ${maxChunksPerPlayer} plots`,
    newChunksMustBeAdjacent: 'New chunks must be adjacent to your city',
    notEnoughFunds: (chunksCount: number, cost: number) => `Not enough funds (plot #${chunksCount} costs $${n(cost)})`,
  },
};
