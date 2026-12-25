import { n, plural } from './format.ts';

export const moonModules = {
  labScience: {
    scienceHour: (w: number) => `${n(w)} science an hour`,
    butOnlyResearchersCountAt: (text: string, labResearchersMax: number) => `${text} (at most ${labResearchersMax} researchers count)`,
  },
  moduleStatus: {
    running: 'Running',
    needsWorkersRun: (min: number, workers: number) => `Needs ${min} workers to run: ${workers} assigned`,
    noWorkers: (min: number) => `No workers: it needs ${min} to run`,
    noWorkersAssign: 'No workers: assign crew',
    shutDown: 'Shut down: not enough power',
    noPower: 'No power: lay a power line to a solar array',
    offForLunarNight: 'Off for the lunar night',
    offForNight: 'Off for the night',
    // a fuel plant standing still: nowhere to put its methane
    tanksFull: 'Tanks full',
    noSpareOxygen: 'No spare oxygen',
    idle: 'Idle',
    switchedOff: 'Switched off',
    // a hydroponics bay standing still
    notEnoughWater: 'Not enough water',
    // its crew in a habitat while a solar storm is on
    sheltering: 'Crew sheltering',
  },
  workOutput: {
    workers: (count: number) => plural(count, 'worker', 'workers'),
    crewMembers: (count: number) => plural(count, 'crew member', 'crew members'),
    kgWaterDay: (iceKgDay: number) => `${n(iceKgDay)} kg of water a day`,
    kgDayEach: (iceKgDay: number) => `${n(iceKgDay)} kg a day each`,
    helium3Day: (he3KgDay: string) => `${he3KgDay} of helium 3 a day`,
    dayEach: (he3KgDay: string) => `${he3KgDay} a day each`,
    foodFor: (hydroFeeds: string) => `food for ${hydroFeeds}`,
    eachFeeds: (hydroFeeds: number) => `each feeds ${hydroFeeds}`,
    hourEach: (labSciencePerResearcher: number) => `${n(labSciencePerResearcher)} an hour each`,
    runsPlant: 'runs the plant',
    drivesRover: 'drives the rover',
    tonnesHour: (t: number) => `${t} t an hour`,
    soilDay: (t: string) => `${t} t of soil a day`,
    steelDay: (t: string) => `${t} t of steel a day`,
    tonnesEach: (t: string) => `${t} t a day each`,
  },
  workLine: {
    nobodyWorksHere: 'Nobody works here',
    needsWorkersRun: (min: number, w: number) => `Needs ${min} workers to run, has ${w}`,
  },
  cantAddWorker: {
    everyoneHasJob: 'Everyone has a job: take someone off another module first',
  },
  landerLine: {
    habitatsShortPower: 'The habitats are short of power: switch modules off, or add solar arrays',
    habitatsShortPowerForNight: 'The habitats are short of power for the night: switch modules off, or send hydrogen and oxygen',
    linkHabitatSolarArrayOr: 'Link a habitat to a solar array or hydrogen plant with a power line',
    habitatsFull: 'The habitats are full: place another, with power',
    placeHabitatWithPower: 'Place a habitat with power',
    crewLivingInLanderS: (crew: number, landers: number) => `${crew} crew living in the lander${landers > 1 ? 's' : ''}: they can’t work`,
  },
  fcModeNames: {
    auto: 'Auto',
    hydrogen: 'Make hydrogen',
    power: 'Make power',
  },
  moduleNow: {
    itGoesUnused: (waste: string) => `${waste} of it goes unused`,
    allItUsed: (power: number, powerText: string) => `all of it is used${power > 0.05 ? `, ${powerText} stored as hydrogen` : ''}`,
    making: (solarKw: string, arrays: number, total: string, use: string) =>
      `Making ${solarKw}${arrays > 1 ? `. The base’s ${arrays} arrays make ${total}` : ''}: ${use}`,
    idleItDoesNothingFor: 'Not in use yet',
    diggingKgIce: (working: number, made: string) => `Digging ${n(working)} kg of ice (water) a day (${made} an hour)`,
    butBasesWaterStoresFull: (text: string) => `${text}. The water stores are full: the rest is lost`,
    fuelCellPlantsSplitFuel: (plants: number, split: string) => `${plants > 1 ? 'the hydrogen plants split' : 'the hydrogen plant splits'} ${split} an hour`,
    crewDrinksHour: (drink: string) => `the crew drinks ${drink} an hour`,
    hydroponicsUse: (bays: number, water: string) => `${bays > 1 ? 'the hydroponics bays use' : 'the hydroponics bay uses'} ${water} an hour`,
    butBasesWaterFallsHour: (text: string, r: string, who: string) => `${text}. The base’s water still falls ${r} an hour: ${who}`,
    diggingHelium3Day: (working: string) => `Digging ${working} of helium 3 a day`,
    butItsTanksFull: (text: string, he3: string) => `${text}. Its tanks are full (${he3}) until a lander takes it home`,
    storedNextLanderHomeTakes: (text: string, he3: string, he3Text: string) => `${text}. Stored: ${he3} of ${he3Text}`,
    growingFoodFor: (feeds: string, feedsText: string) => `Growing food for ${feeds} (${feedsText} an hour)`,
    butFoodStoresFull: (text: string) => `${text}. The food stores are full: the rest is lost`,
    butBasesFoodFallsHour: (text: string, r: string, crew: string, crewText: string) =>
      `${text}. The base’s food still falls ${r} an hour: its ${crew} eat ${crewText}`,
    forWorldsResearch: (working: string) => `${working} for the world’s research`,
    home: (crew: string, habitatRoom: number) => `Home to ${crew}, room for ${habitatRoom}`,
    noOneLivesHere: (habitatRoom: number) => `No one lives here: room for ${habitatRoom}`,
    trackingLandersLaunchedOrFrom: (trackedTrip: number) => `Tracking: flights to and from the base take ${trackedTrip}% less time`,
  },
  bayWater: {
    uses: (water: string, isRunning: boolean) => `Uses ${water} of water a day${isRunning ? '' : ' when running'}`,
    // on a bay's card, while it still runs
    notEnoughIn: (time: string) => `Not enough water in ${time}`,
    // in the Moon's corner box and the Base panel
    hydroponics: (time: string | null) => `Hydroponics: not enough water${time ? ` in ${time}` : ''}`,
  },
  fuelCellNow: {
    idle: (name: string, why: string) => `${name}: idle${why ? `. ${why}` : ''}`,
    nobodyAtBase: 'Nobody is at the base',
    tanksEmpty: 'The tanks are empty',
    noOxygenLeftBurn: 'No oxygen left to burn',
    noSpareSunlightAtNight: 'No spare sunlight at night',
    itHasNoWorkers: 'It has no workers',
    night: 'night',
    notEnoughSun: 'not enough sun',
    makingOnOneGrid: (name: string, fuelCell: string, split: string) =>
      `${name}: making ${fuelCell} on one grid, splitting water with ${split} of spare sun on another`,
    hydrogenHInWaterH: (burnKg: string, backKg: string, splitKg: string) => `${burnKg} hydrogen/h in · ${backKg} water/h back · ${splitKg} water/h split`,
    making: (name: string, fuelCell: string, plants: number, why: string) => `${name}: making ${fuelCell}${plants > 1 ? ` (${plants} plants)` : ''}, ${why}`,
    hydrogenHInWaterH2: (burnKg: string, backKg: string) => `${burnKg} hydrogen/h in · ${backKg} water/h back`,
    spareSun: (split: string, plants: number) => `${split} of spare sun${plants > 1 ? ` (${plants} plants)` : ''}`,
    splittingWaterWith: (name: string, spare: string) => `${name}: splitting water with ${spare}`,
    waterHInHydrogenAnd: (splitKg: string, o2Full: boolean) =>
      `${splitKg} water/h in · hydrogen and oxygen out${o2Full ? ' · oxygen tanks full, the extra is vented' : ''}`,
    tanksFull: (name: string, spare: string) => `${name}: tanks full, topping up oxygen with ${spare}`,
    waterHInOxygenOut: (splitKg: string) => `${splitKg} water/h in · oxygen out`,
    splittingWaterForOxygenWith: (name: string, spare: string) => `${name}: splitting water for oxygen with ${spare}`,
    waterInOxygenOutHydrogenFull: (splitKg: string) => `${splitKg} water/h in · oxygen out · hydrogen tanks full`,
    nothingShortAtNight: 'Enough power, and no sunlight to store at night',
    noWaterSplit: 'No water to split',
    tanksFullAndNothingShort: 'The tanks are full',
    tanksAreFull: 'The tanks are full',
    noSpareSunlight: 'No spare sunlight: the solar arrays fall short',
    noSpareSunlightAllUsed: 'No spare sunlight: the base uses it all',
    nothingShortSunWasted: 'Enough power: the spare sunlight is wasted',
    nothingIsShort: 'Enough power',
  },
  rateMark: {
    hour: (kgPerHour: number, amount: string) => `${kgPerHour > 0 ? '+' : '−'}${amount} an hour`,
  },
  iceStatus: {
    iceFoundAfterDriving: (d: string, d2: number) => `Ice found after ${d} (${n(d2)} tiles): the ice mine is unlocked`,
    iceFound: 'Ice found: the ice mine is unlocked',
  },
  roverStatus: {
    iceFound: 'Ice found',
    noIceFoundYet: 'No ice found yet: place a rover garage, with power and a driver',
    findIce: 'Find ice: place a rover garage',
    roverOutLookingForIce: (tiles: string, driven: string) => `The rover is out looking for ice: ${tiles} tiles in ${driven}`,
    roverLookingForIceTiles: (tiles: string) => `Rover looking for ice · ${tiles} tiles`,
    roverOutSurveyingPlot: 'The rover is out surveying the plot',
    roverSurveying: 'Rover surveying',
    garageNeedsDriver: 'the garage needs a driver',
    garageHasNoPower: 'the garage has no power',
    notEnoughPower: 'not enough power',
    itWaitsForLunarDay: 'it waits for the lunar day',
    garageSwitchedOff: 'the garage is switched off',
    settingOut: 'setting out',
    roverParked: (why: string, tiles: string | null) => `The rover is parked: ${why}${tiles ? ` (${tiles} tiles so far)` : ''}`,
    roverParkedShort: (why: string) => `Rover parked: ${why}`,
  },
  surveyLine: {
    sampleS: (samples: number, science: number) => `${n(samples)} sample${samples === 1 ? '' : 's'} (+${n(science)} science)`,
    richPatchEs: (depositsCount: number) => `${depositsCount} rich patch${depositsCount === 1 ? '' : 'es'}`,
  },
  tankNames: {
    water: {
      name: 'Water',
    },
    oxygen: {
      name: 'Oxygen',
    },
    hydrogen: {
      name: 'Hydrogen',
    },
    methane: {
      name: 'Methane',
    },
  },
  tankSwitchLine: {
    switchingVents: (vents: string, holds: string) => `Switching vents ${vents} of ${holds}: the base’s other stores can’t hold it`,
    baseHasNo: (holds: string) => `The base has no ${holds}: switching vents nothing`,
    switchingVentsNothing: (stocks: string, holds: string) => `Switching vents nothing: the base’s other stores have room for its ${stocks} of ${holds}`,
  },
  tankStatus: {
    holdsBaseHas: (holds: string, holdsText: string) => `Holds ${holds}: the base has ${holdsText}`,
    // a new tank, nothing picked yet
    empty: 'Empty',
  },
  canisterNames: {
    water: {
      name: 'water',
    },
    oxygen: {
      name: 'oxygen',
    },
    hydrogen: {
      name: 'hydrogen',
    },
    food: {
      name: 'food',
    },
  },
  canisterStatus: {
    leftInCanisters: (inCans: string, contents: string, count: number) => `${inCans} of ${contents} left` + (count > 1 ? ` in ${count} canisters` : ''),
  },
  canisterLine: {
    usedUpFirst: 'Used up first, then removed',
  },
  canisterVentLine: {
    removingItLoses: (vents: string, contents: string) => `Removing it loses ${vents} of ${contents}`,
    removingItLosesNothing: 'Removing it loses nothing: the stores have room',
  },
  storeStatus: {
    holdsBaseHas: (holds: string, holdsText: string) => `Holds ${holds}: the base has ${holdsText}`,
    empty: 'Empty: pick what it holds',
  },
  troubleWords: {
    dark: 'unpowered',
    shed: 'shut down',
    off: 'switched off',
  },
  // under "Landing pad × 4" in the Base panel: "2 free · 1 lander parked · 1 coming in"
  padsLine: {
    free: (pads: number) => `${pads} free`,
    parked: (landers: number) => `${landers} lander${landers === 1 ? '' : 's'} parked`,
    comingIn: (landers: number, parked: number) => `${landers} ${parked ? '' : landers === 1 ? 'lander ' : 'landers '}coming in`,
  },
};
