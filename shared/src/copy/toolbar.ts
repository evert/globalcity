import { n } from './format.ts';

export const toolbar = {
  toolGroups: {
    unit: 'buildings',
    roads: {
      name: 'Roads',
      unit: 'roads',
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
    ) =>
      `needs ${name}${year === null ? '' : ` (${year})`}, which the world's universities are researching together: ${pct}% done, ${isResearched ? 'ready' : est}${unlocked ? ' (see 🔬 Research)' : ''}`,
  },
  layoutToolGroups: {
    tool: (name: string, key: string, unlocked: boolean) => `${name} (${key})${unlocked ? '' : ', locked'}`,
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
      facilityEnough: string,
    ) =>
      `Homes with a powered school (elementary within ${schoolRange} tiles, university within ${universitySchoolRange}): ${school} (${schoolStrength}). ` +
      `With a park, woods or water within ${parkReach}: ${park} (${parkStrength}). ` +
      `Homes without a school stop at medium height, without a park they get cheaper buildings, and both put people off moving in, until ${facilityEnough} of homes have one. Click for the Facilities map view.`,
  },
  tools: {
    built: 'Built',
    observatoryYourCityAlreadyHas: 'Observatory: your city already has one (one per city). It can be rebuilt if it is destroyed.',
    observatory: (id: string, hotkey: string, benefits: string) => `Observatory — ${id} (${hotkey}). ${benefits}.`,
    moonRockMuseumBuilt: 'Moon rock museum: your city already has one (one per city). It can be rebuilt if it is destroyed.',
    moonRockMuseumHelp: (id: string, benefits: string) => `Moon rock museum — ${id}. ${benefits}.`,
    findMoon: '🔒 Find the Moon',
    pop: (pop: string) => `🔒 ${pop} pop`,
    unlocksWhenYourCityDiscovers: (idName: string) =>
      `${idName}: unlocks when your city discovers the Moon. With an observatory, open the 🌐 Globe and double-click the Moon.`,
    unlocksAtPeople: (idName: string, pop: number, tradeoff: undefined | string) => `${idName}: unlocks at ${n(pop)} people. ${tradeoff}`,
    spaceportYourCityAlreadyHas: 'Spaceport: your city already has one (one per city). It can be rebuilt if it is destroyed.',
    grandCentralBuilt: 'Grand Central: your city already has one (one per city). It can be rebuilt if it is destroyed.',
    grandCentralHelp: (id: string, hotkey: string, benefits: string) =>
      `Grand Central — ${id} (${hotkey}). Click your east-west rail line: the track runs through the station. ${benefits}.`,
    unlocksAtPeopleAnd: (name: string, pop: number, waiting: string | undefined, benefits: string) =>
      `${name}: unlocks at ${n(pop)} people${waiting ? `, and ${waiting}` : ''}. ${benefits}.`,
    yourCityAlreadyHasOne: (name: string) => `${name}: your city already has one (one per city). It can be rebuilt if it is destroyed.`,
  },
  overlayBar: {
    normal: 'Normal',
    mapViewNamed: (infoName: string) => `Map view: ${infoName}`,
    mapViewLabel: 'Map view',
    mapViews: 'Map views: power, fire hazard, crime, facilities, traffic, pollution, land value, density (V)',
    mapViewsVenus: 'Map views: height, heat, rough ground (V)',
    mapViewTitle: '🗺 Map view',
    cloudsOnWorldMap:
      "Clouds on the world map: this hour's real weather (NOAA forecast). Zoomed in, rain and snow always show. On the globe, clouds need a weather satellite of your own.",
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
    realWeatherHereAt: (when: string) => `Real weather here at ${when}: NOAA GFS forecast`,
  },
};
