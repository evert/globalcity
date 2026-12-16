import { n } from './format.ts';

export const welcome = {
  welcome: {
    useMyLocation: '📍 Use my location',
    pickSpotOnMap: '🗺 Pick a spot on the map',
    findRandomFreePlot: '🎲 Find a random free plot',
    close: 'Close',
    welcomeGlobalcity: 'Welcome to GlobalCity',
    wholeEarthOneGiantSimcity:
      'The whole Earth is one giant SimCity map shared by everyone online. Claim a 64×64 plot (your first one is free), then zone, wire and pave it to grow a city — neighbours can build right next to you. Zoom in to build, zoom out to see every city on the planet.',
    meetYourNeighbours: 'Meet your neighbours, find trading partners and suggest features on ',
    ourDiscord: 'our Discord',
    youFounded: (city: string) => `You founded ${city}!`,
    plotClaimedHappyBuilding: 'Plot claimed — happy building!',
  },
  about: {
    close: 'Close',
    aboutGlobalcity: 'About GlobalCity',
    massivelyMultiplayerSimcityClassicStyle: 'A massively multiplayer SimCity-classic style game on a tile map of the whole Earth.',
    // One sentence with the next two; “Micropolis” is a link
    tileArtworkOriginalSimcityClassic: 'Tile artwork is the original SimCity Classic art by Will Wright and Maxis (1989), used via ',
    micropolis: 'Micropolis',
    gplv3ReleaseSimcityThatElectronic: ', the GPLv3 release of SimCity that Electronic Arts open-sourced in 2008 through the work of Don Hopkins.',
    // One sentence with the next two; “Natural Earth” is a link
    mapDataDerivedFrom: 'Map data is derived from ',
    naturalEarth: 'Natural Earth',
    publicDomain: ' (public domain).',
    simcityTrademarkElectronicArts: 'SimCity is a trademark of Electronic Arts. This project is not affiliated with or endorsed by EA or Maxis.',
    // One sentence with the next; “join the GlobalCity Discord” is a link
    communityBugReportsAndFeature: 'Community, bug reports and feature ideas: ',
    joinGlobalcityDiscord: 'join the GlobalCity Discord',
    // One sentence with the next two; “ATTRIBUTION.md” is a link
    globalcityFreeSoftware: 'GlobalCity is free software, licensed GPL-3.0-or-later. See ',
    attributionMd: 'ATTRIBUTION.md',
    forDetails: ' for details.',
    controlsDragPanQueryTool:
      'Controls: drag to pan (query tool, middle/right button or hold Space) or use WASD / the arrow keys, wheel or +/- to zoom, H shows the whole world, G goes to your city, double-click a plot in the world view to zoom in, hotkeys select tools, drag roads, rail, power lines, parks and zones to lay several at once (Shift for a freeform line), Esc returns to query.',
  },
  rangePicker: {
    timeRange: 'Time range',
  },
  claimButtons: {
    yourCityHasReachedMaximum: (maxChunksPerPlayer: number) => `Your city has reached the maximum of ${maxChunksPerPlayer} plots`,
    plotsClaimed: (maxChunksPerPlayer: number) => `Plots claimed (a city is at most ${maxChunksPerPlayer} plots)`,
    findRandomFreePlotSomewhere: 'Find a random free plot somewhere in the world',
    tooLittleLandHereFor: (minLand: number, land: number) =>
      `Too little land here for a first plot: it needs at least ${n(minLand)} land tiles, this one has ${n(land)}. Find a random free plot with plenty of land somewhere in the world.`,
    claimThisPlot: 'Claim this plot (free)',
    claimPlot: (owned: number, cost: string) => `Claim plot #${owned} (${cost})`,
    notEnoughFunds: (owned: number, cost: string) => `Not enough funds: plot #${owned} costs ${cost}`,
    claimChunk: (cx: number, cy: number) => `Claim chunk ${cx},${cy}. Each extra plot costs more than the last.`,
  },
  claimCenter: {
    notConnectedCannotClaimRight: 'Not connected — cannot claim right now.',
  },
  findRandom: {
    lookingForFreePlotSomewhere: 'Looking for a free plot somewhere in the world…',
    notConnectedTryAgainIn: 'Not connected — try again in a moment.',
  },
  useMyLocation: {
    geolocationNotAvailableInThis: 'Geolocation is not available in this browser. Pick a spot on the map instead.',
    locatingYou: 'Locating you…',
    plotAtYourLocationBelongs: (ownerName: string) => `The plot at your location belongs to ${ownerName}. Try a plot next to it, or "Find a random free plot".`,
    foundYou:
      'Found you! Use "Claim this plot" in the top bar once the map has loaded. If there is too little land there (a first plot needs plenty), "Find free plot" in the top bar finds one somewhere else.',
    permissionDenied: 'permission denied',
    positionUnavailable: 'position unavailable',
    timedOut: 'timed out',
    couldNotGetYourLocation: (why: string) => `Could not get your location (${why}). No problem — pick a spot on the map or find a free plot instead.`,
  },
  pickOnMap: {
    doubleClickAnywhereOnWorld: 'Double-click anywhere on the world to zoom in, then press "Claim this plot" in the top bar.',
  },
  freeSpot: {
    noFreePlotLeftAnywhere: 'No free plot left anywhere in the world.',
    foundFreePlotPressClaim: 'Found a free plot — press "Claim this plot" in the top bar.',
  },
  unclaim: {
    yourPlot: (cx: number, cy: number) => `Your plot ${cx},${cy} was released after inactivity. Anyone can now claim it with what you built there.`,
  },
};
