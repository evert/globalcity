import { n } from './format.ts';

export const toolbar = {
  toolGroups: {
    unit: 'buildings',
    roads: {
      name: 'Roads',
      unit: 'roads',
    },
    lines: {
      name: 'Power lines',
      unit: 'lines',
    },
    fire: {
      name: 'Firefighting',
    },
    power: {
      name: 'Power plants',
    },
    education: {
      name: 'Education',
    },
    ports: {
      name: 'Ports',
    },
  },
  // (Mars')
  marsGroups: {
    lines: 'Lines',
    crew: 'Crew',
    power: 'Power',
    domes: 'Domes',
    industry: 'Industry',
    storage: 'Storage',
    transport: 'Transport',
  },
  touchVerb: {
    bulldoze: 'Bulldoze',
    build: 'Build',
  },
  toolbar: {
    free: 'free',
  },
  researchLock: {
    unknown: 'unknown',
    needsWhichWorldsUniversitiesResearching: (
      name: string,
      year: null | number,
      pct: number,
      isResearched: boolean,
      est: string,
      unlocked: undefined | boolean,
    ) => `needs ${name}${year === null ? '' : ` (${year})`}: ${pct}% researched, ${isResearched ? 'ready' : est}${unlocked ? ' (see 🔬 Research)' : ''}`,
  },
  layoutToolGroups: {
    tool: (name: string, key: string, unlocked: boolean) => `${name}${key && ` (${key})`}${unlocked ? '' : ', locked'}`,
    text: (defName: string, visible: string) => `${defName}: ${visible}`,
  },
  facilities: {
    // “🏫 92% · 🌳 80% of homes”
    homes: ' of homes',
    residentsExpectOneFromPeople: (from: number) => `residents expect one from ${n(from)} people`,
    residentsExpectOne: 'residents expect one',
    residentsStartExpectOne: (strength: string) => `residents start to expect one (${strength})`,
    homesWithPoweredSchool: (
      schoolRange: number,
      universitySchoolRange: number,
      school: string,
      schoolStrength: string,
      parkReach: number,
      park: string,
      parkStrength: string,
    ) =>
      `Homes with a school (elementary within ${schoolRange} tiles, university within ${universitySchoolRange}): ${school} (${schoolStrength}). ` +
      `With a park, woods or water within ${parkReach}: ${park} (${parkStrength}). Click for the map view.`,
  },
  tools: {
    built: 'Built',
    observatoryYourCityAlreadyHas: 'Observatory: already built (one per city)',
    observatory: (id: string, hotkey: string, benefits: string) => `Observatory: ${id} (${hotkey}). ${benefits}.`,
    moonRockMuseumBuilt: 'Moon rock museum: already built (one per city)',
    moonRockMuseumHelp: (id: string, benefits: string) => `Moon rock museum: ${id}. ${benefits}.`,
    missionControlBuilt: 'Mars mission control: already built (one per city)',
    missionControlHelp: (price: string, pct: number) => `Mars mission control: ${price}. Industry pays ${pct}% more tax. One per city. Needs power.`,
    findMoon: '🔒 Find the Moon',
    pop: (pop: string) => `🔒 ${pop} pop`,
    unlocksWhenYourCityDiscovers: (idName: string) => `${idName}: unlocks when you discover the Moon. Open the 🌐 Globe and double-click it.`,
    unlocksAtPeople: (idName: string, pop: number, tradeoff: undefined | string) => `${idName}: unlocks at ${n(pop)} people. ${tradeoff}`,
    spaceportYourCityAlreadyHas: 'Spaceport: already built (one per city)',
    grandCentralBuilt: 'Grand Central: already built (one per city)',
    grandCentralHelp: (id: string, hotkey: string, benefits: string) => `Grand Central: ${id} (${hotkey}). Click your east-west rail line. ${benefits}.`,
    unlocksAtPeopleAnd: (name: string, pop: number, waiting: string | undefined, benefits: string) =>
      `${name}: unlocks at ${n(pop)} people${waiting ? `, and ${waiting}` : ''}. ${benefits}.`,
    yourCityAlreadyHasOne: (name: string) => `${name}: already built (one per city)`,
  },
  overlayBar: {
    normal: 'Normal',
    mapViewNamed: (infoName: string) => `Map view: ${infoName}`,
    mapViewLabel: 'Map view',
    mapViews: 'Map views (V)',
    mapViewsVenus: 'Map views: height, heat, rough ground (V)',
    mapViewTitle: '🗺 Map view',
    cloudsOnWorldMap: 'Real clouds on the world map (NOAA forecast). On the globe they need your own weather satellite.',
    weather: '🌦 Weather',
    seeWorldAsGlobe: 'See the world as a globe',
    globe: '🌐 Globe',
  },
  globeShown: {
    backFlatMap: 'Back to the flat map',
    seeWorldAsGlobe: 'See the world as a globe',
  },
  overlay: {
    zoomInSeeMapView: 'Zoom in to see the map view',
  },
  touchBar: {
    build: 'Build',
    cancel: 'Cancel',
  },
  touchPlan: {
    plan: (tool: string, what: string, cost: string) => `${tool} · ${what}${cost ? ` · about ${cost}` : ''}`,
    zoneS: (count: number) => `${count} zone${count === 1 ? '' : 's'}`,
    tileS: (count: number) => `${count} tile${count === 1 ? '' : 's'}`,
    onlyOnYourOwnPlots: 'Only on your own plots',
  },
  weatherRows: {
    light: 'Light',
    moderate: 'Moderate',
    heavy: 'Heavy',
    snow: (strength: string) => `❄ ${strength} snow`,
    rain: (strength: string) => `🌧 ${strength} rain`,
    clear: '☀ Clear',
    mostlyClear: '🌤 Mostly clear',
    partlyCloudy: '⛅ Partly cloudy',
    mostlyCloudy: '🌥 Mostly cloudy',
    overcast: '☁ Overcast',
    now: 'now',
    cmSnowOnGround: (cm: number) => `${cm} cm of snow on the ground`,
    windKmH: (kmh: number) => `wind ${kmh} km/h`,
    realWeatherHereAt: (when: string) => `Real weather at ${when} (NOAA GFS)`,
  },
};
