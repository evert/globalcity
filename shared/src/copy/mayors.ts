import { n } from './format.ts';

export const mayors = {
  namesLockedMsg: "The admin has set your names: they can't be changed",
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
    invalidChunk: 'Invalid plot',
    youAlreadyOwnThisChunk: 'This plot is already yours',
    chunkAlreadyClaimed: 'This plot is taken',
    youLeftThisPlotWhen: (days: number) =>
      `You abandoned this plot: you can claim it again in ${days} ${days === 1 ? 'day' : 'days'}. Start your new city somewhere else.`,
    notEnoughLandHereFound: (minLand: number, land: string) =>
      `Not enough land for a first plot: it needs ${n(minLand)} land tiles, this one has ${land}. Try "Find free plot" in the top bar.`,
    notEnoughLandHere: (minLand: number, land: string) => `Not enough land: a plot needs ${n(minLand)} land tiles, this one has ${land}`,
    yourCityAtMaximumPlots: (maxChunksPerPlayer: number) => `Your city has the maximum of ${maxChunksPerPlayer} plots`,
    newChunksMustBeAdjacent: 'New plots must be next to your city',
    notEnoughFunds: (chunksCount: number, cost: number) => `Not enough funds (plot #${chunksCount} costs $${n(cost)})`,
  },
};
