import { n } from './format.ts';

export const welcome = {
  welcome: {
    useMyLocation: '📍 Use my location',
    pickSpotOnMap: '🗺 Pick a spot on the map',
    findRandomFreePlot: '🎲 Find a random free plot',
    haveCode: 'I have a code',
    close: 'Close',
    welcomeGlobalcity: 'Welcome to GlobalCity',
    wholeEarthOneGiantSimcity:
      'One SimCity map of the whole Earth, shared by everyone. Build a city or start a farm on a free 64×64 plot, next to your neighbours.',
    // the words in [brackets] are a link
    meetYourNeighbours: 'Meet your neighbours and suggest features on [our Discord].',
    youFounded: (city: string) => `You founded ${city}!`,
    plotClaimedHappyBuilding: 'Plot claimed',
  },
  about: {
    close: 'Close',
    aboutGlobalcity: 'About GlobalCity',
    massivelyMultiplayerSimcityClassicStyle: 'A massively multiplayer game in the style of SimCity Classic, on a map of the whole Earth.',
    // the words in [brackets] are a link
    tileArtwork:
      'Tile artwork is the original SimCity Classic art by Will Wright and Maxis (1989), used via [Micropolis], the GPLv3 release of SimCity that Electronic Arts open-sourced in 2008 through the work of Don Hopkins.',
    // the words in [brackets] are a link
    mapData: 'Map data is derived from [Natural Earth] (public domain).',
    simcityTrademarkElectronicArts: 'SimCity is a trademark of Electronic Arts. This project is not affiliated with or endorsed by EA or Maxis.',
    // the words in [brackets] are a link
    community: 'Community, bug reports and feature ideas: [join the GlobalCity Discord].',
    // the words in [brackets] are a link
    androidApp: 'Android app: [Google Play].',
    // the words in [brackets] are a link
    freeSoftware: 'GlobalCity is free software, licensed GPL-3.0-or-later. See [ATTRIBUTION.md] for details.',
    controlsDragPanQueryTool:
      'Controls: drag or WASD / arrow keys to move, wheel or +/- to zoom, H for the whole world, G for your city. Drag roads, rail, power lines, parks and zones to lay several at once (Shift for a freeform line). Esc goes back to the Query tool.',
  },
  rangePicker: {
    timeRange: 'Time range',
  },
  claimButtons: {
    yourCityHasReachedMaximum: (maxChunksPerPlayer: number) => `Your city has the maximum of ${maxChunksPerPlayer} plots`,
    plotsClaimed: (maxChunksPerPlayer: number) => `Your plots (at most ${maxChunksPerPlayer})`,
    findRandomFreePlotSomewhere: 'Find a random free plot',
    tooLittleLandHereFor: (minLand: number, land: number) =>
      `Too little land for a first plot: it needs ${n(minLand)} land tiles, this one has ${n(land)}. Find a random free plot instead.`,
    claimThisPlot: 'Claim this plot (free)',
    claimPlot: (owned: number, cost: string) => `Claim plot #${owned} (${cost})`,
    notEnoughFunds: (owned: number, cost: string) => `Not enough funds: plot #${owned} costs ${cost}`,
    claimChunk: (cx: number, cy: number) => `Claim plot ${cx},${cy}. Each extra plot costs more.`,
  },
  claimCenter: {
    notConnectedCannotClaimRight: 'Not connected. Try again in a moment.',
  },
  findRandom: {
    lookingForFreePlotSomewhere: 'Looking for a free plot…',
    notConnectedTryAgainIn: 'Not connected. Try again in a moment.',
  },
  useMyLocation: {
    geolocationNotAvailableInThis: "This browser can't share your location. Pick a spot on the map instead.",
    locatingYou: 'Locating you…',
    plotAtYourLocationBelongs: (ownerName: string) => `The plot at your location belongs to ${ownerName}. Try one next to it.`,
    foundYou: 'Found you! Press "Claim this plot" in the top bar.',
    permissionDenied: 'permission denied',
    positionUnavailable: 'position unavailable',
    timedOut: 'timed out',
    couldNotGetYourLocation: (why: string) => `Could not get your location (${why}). Pick a spot on the map instead.`,
  },
  pickOnMap: {
    doubleClickAnywhereOnWorld: 'Double-click the map to zoom in, then press "Claim this plot" in the top bar.',
  },
  freeSpot: {
    noFreePlotLeftAnywhere: 'No free plots left.',
    foundFreePlotPressClaim: 'Found a free plot. Press "Claim this plot" in the top bar.',
  },
  unclaim: {
    yourPlot: (cx: number, cy: number) => `Your plot ${cx},${cy} was released after inactivity. Anyone can claim it.`,
  },
};
