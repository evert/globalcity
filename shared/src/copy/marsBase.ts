// The city's Mars base (docs/mars-colony.md, stage 3): its cargo, machines, modules and fuel (client marspanel.ts,
// marsbaseart.ts, moonui.ts; server marsbase.ts).
import { n } from './format.ts';

export const marsBase = {
  // the machines a cargo rocket carries (the modules, cable and supplies: the Moon's names, moonBuildings)
  items: {
    rover: 'Rover',
  },
  // a base rover's name: its number
  machine: {
    rover: (k: number) => `Rover ${k}`,
  },
  // a rocket's lander in orbit or coming down, the Mars panel's title (numbered when there are more: 0 none)
  lander: {
    cargo: (k: number) => (k ? `Cargo lander ${k}` : 'Cargo lander'),
    crew: (k: number) => (k ? `Crew lander ${k}` : 'Crew lander'),
  },
  // why the server refused
  cant: {
    noSite: 'No base site claimed',
    empty: 'Nothing packed',
    // the first rockets carry the starter loads, in order
    starterFirst: (i: number) => `Starter load ${i} goes first`,
    tooMany: 'Too many rockets on the way',
    machines: (max: number) => `At most ${max} rovers`,
    notInOrbit: 'No cargo waiting in orbit',
    // a lander or module can't go there: uncleared rock or sand (build.ts blocked)
    land: {
      blocked: 'Not clear there',
    },
    // the crew rocket: not enough fuel in the tanks to fly everyone home
    crewFuel: 'Not enough fuel',
    // the crew rocket: seats, habitats
    seats: (most: number) => `1 to ${most} seats`,
    habitat: 'No powered habitat',
    room: (n: number) => `Room for ${n}`,
    // building by click: only with crew there
    noCrew: 'No crew on Mars',
    // blueprints: at most this many waiting
    plans: (max: number) => `At most ${max} blueprints`,
    cablePlans: (max: number) => `At most ${max} tiles of power cable to build`,
    trackPlans: (max: number) => `At most ${max} tiles of track to build`,
    track: (max: number) => `At most ${max} tiles of track`,
    pipePlans: (max: number) => `At most ${max} tiles of pipe to build`,
    pipe: (max: number) => `At most ${max} tiles of pipe`,
    // freight stations not at a dome's gate
    stations: (max: number) => `At most ${max} freight stations at the base`,
    // a freight station at a gate that has a pipe
    gatePiped: 'This gate has a pipe',
    // domes, all sizes together
    domes: (max: number) => `At most ${max} domes`,
    // what only a workshop makes, with none at the base
    noShop: 'No workshop',
    // a room in a dome: off its floor (or no dome there), or on another room
    roomSpot: { edge: 'Goes on a dome’s floor', taken: 'Something stands there' },
    // taking a dome down with rooms in it
    domeInUse: 'Not empty',
    // ... with freight stations at its gates
    domeStations: 'Pick up its freight stations first',
    // the base site can't be moved once a base is on it
    baseThere: 'Your base is there',
  },
  news: {
    down: (machines: number, crates: number) =>
      `Cargo down on Mars: ${n(machines)} rover${machines === 1 ? '' : 's'}, ${n(crates)} crate${crates === 1 ? '' : 's'}.`,
    sDown: (city: string) => `${city}'s cargo has landed on Mars.`,
    clean: 'New instructions: Break rock, Fill sand.',
    lost: (name: string) => `${name} is lost.`,
    // a lander came down on it
    crushed: (name: string) => `A lander crushed ${name}.`,
    // the crew
    crewDown: (k: number) => `Your crew of ${n(k)} has landed on Mars.`,
    sCrewDown: (city: string) => `${city}'s crew has landed on Mars.`,
    leave: (k: number) => `${n(k)} of your Mars crew lifted off for home.`,
    evac: (k: number) => `Supplies low: ${n(k)} of your Mars crew lifted off for home.`,
    home: (k: number) => `${n(k)} of your Mars crew are home.`,
    crewLost: (k: number) => `Your Mars crew of ${n(k)} is lost.`,
    sCrewLost: (city: string, k: number) => `${city}'s Mars crew of ${n(k)} is lost.`,
    crewOrbitTitle: 'Crew at Mars',
    crewOrbit: (emoji: string) => `${emoji} Your crew is in orbit around Mars. Choose where they land.`,
    sCrewOrbit: (emoji: string, city: string) => `${emoji} ${city}'s crew has reached Mars.`,
    orbitTitle: 'Cargo at Mars',
    orbit: (emoji: string) => `${emoji} Your cargo is in orbit around Mars. Choose where it lands.`,
    sOrbit: (emoji: string, city: string) => `${emoji} ${city}'s cargo has reached Mars.`,
    padLanding: (emoji: string) => `${emoji} Your cargo has reached Mars and is landing on its pad.`,
    crewPadLanding: (emoji: string) => `${emoji} Your crew has reached Mars and is landing on their pad.`,
    sCrash: (city: string) => `💥 ${city}'s cargo lander crashed on Mars.`,
  },
  // the base engine's news that names the world (server basecore.ts BaseSays; the Moon's: moonEvents)
  events: {
    crewMoved: (freed: number) =>
      `🚀 Some of your Mars crew moved into the lander: no habitat with power has room. Crew in a lander can’t work: ${freed === 1 ? 'one job is' : `${freed} jobs are`} open`,
    title: 'Mars base',
    stormIn: (h: number, min: number) => `☀ Solar storm at your Mars base in ${h ? `${h} h` : `${min} min`}`,
    stormFor: (h: number) => `☀ Solar storm at your Mars base for ${h} h`,
    overLimit: (count: number, mSv: number) => `☀ ${count} crew at your Mars base ${count === 1 ? 'is' : 'are'} over ${mSv} mSv`,
    groundedHome: (count: number, mSv: number) => `🚀 ${count} crew over ${mSv} mSv are flying home from your Mars base`,
    ranOutCrewLeft: (what: string) => `🚨 Your Mars base ran out of ${what}. The crew flew home.`,
    ranOutCrewStranded: (what: string, crew: number) => `🚨 Your Mars base ran out of ${what}, and ${crew} crew can’t fly home. They have 48 hours.`,
    crewStrandedAt: (crew: number, cityName: string, what: string) => `🚨 ${crew} crew are stranded at ${cityName}'s Mars base, out of ${what}.`,
    runningAgain: '✅ Your Mars base is running again. The crew is safe.',
    rescuedLast: '✅ The last of your Mars crew is on the way home.',
    noBase: 'Your city has no Mars base yet',
    onlyModules: 'Only the base’s modules can be built on Mars',
  },
  // the base in the Mars panel
  landerSeats: (seats: number) => `Seats ${seats} crew for the trip home`,
  panel: {
    // the Mars panel's title once the city has a base
    title: 'Mars base',
    base: 'Base',
    water: 'Water',
    methane: 'Methane',
    oxygen: 'Oxygen',
    cable: 'Cable',
    // power made now, used now
    power: 'Power made',
    used: 'Power used',
    kw: (kw: number) => `${n(kw)} kW`,
    stored: (kwh: number, cap: number) => `${n(kwh)} / ${n(cap)} kWh`,
    kg: (v: number, cap: number) => `${n(v)} / ${n(cap)} kg`,
    // the same in tonnes (kg given), one decimal
    t: (kg: number, cap: number) => `${(kg / 1000).toFixed(1)} / ${(cap / 1000).toFixed(1)} t`,
    tiles: (v: number) => `${n(v)} tiles`,
    // the crew rocket's fuel: held / needed
    crewFuel: 'Crew rocket fuel',
    // a rocket in orbit (the Missions panel's card): its landing still to pick, on the map
    pickLanding: 'Choose where it lands',
    // what its arm holds
    holds: (what: string) => `Holds: ${what}`,
    // crew on Mars / room in powered habitats
    of: (k: number, room: number) => `${n(k)} / ${n(room)}`,
  },
  // the crew on Mars (the base block)
  crew: {
    title: 'Crew',
    here: 'Crew',
    coming: 'On the way',
    homeIn: 'On the way home',
  },
  // the Mars base milestone (Milestones panel): the base can take a crew; it unlocks the crew rocket and Mars mission
  // control on Earth
  milestone: {
    name: 'Mars base',
    unlock: (methane: number, oxygen: number) =>
      `${n(methane)} kg of methane and ${n(oxygen)} kg of oxygen in your tanks for each crew member, and a powered habitat with room for them`,
    crewRocket: 'Unlocks the Mars crew rocket',
    missionControl: (pct: number) => `Unlocks Mars mission control: ${pct}% more industrial taxes`,
    onePerCity: 'One per city',
    needsPower: 'Needs power',
    unlocked: 'Unlocked: build Mars mission control from the toolbar',
    built: 'Built (one per city)',
    // its news, to the mayor and to everyone else
    news: '🔴 Your Mars base is ready for a crew! You can build Mars mission control back on Earth.',
    sNews: (cityName: string, name: string) => `🔴 ${cityName} (${name}) has a Mars base ready for a crew`,
  },
  // the milestones before the Mars base, in order: a name, and what earns it
  steps: {
    // what each needs, exactly (Dec 22, the user: "explains exactly what's expected")
    // (the Rover Test Yard's base levels; a click on the city's rover before then says it too)
    training: { name: 'Base training', unlock: (first: string, last: string) => `Solve levels ${first} to ${last} in the Rover Test Yard` },
    power: { name: 'Power on', unlock: 'A habitat, ice tent or fuel plant at your Mars base cabled to a solar array, running in daylight' },
    fuel: { name: 'First fuel', unlock: 'Your fuel plant makes methane using power and water from an ice tent' },
    returnFuel: {
      name: 'Return fuel',
      unlock: (methane: number, oxygen: number) => `${n(methane)} kg of methane and ${n(oxygen)} kg of oxygen in your Mars base’s storage tanks`,
    },
    // its news, to the mayor
    news: (name: string) => `🔴 Mars milestone: ${name}`,
  },
  // the milestones after it, by the people living at the base at once : the lock on what each
  // unlocks ("🔒 8 people on Mars"), and what earns it
  people: {
    lock: (k: number) => `${n(k)} people on Mars`,
    unlock: (k: number) => `${n(k)} people at your Mars base at once, each with a bed in a powered habitat`,
    // everyone else's news of it
    sNews: (cityName: string, name: string, k: number) => `🔴 ${cityName} (${name}) has ${n(k)} people living on Mars`,
    // the first: the workshop. Its name, what it does, its row once unlocked, and its news to the mayor
    workshop: {
      name: 'Mars workshop',
      builds: 'Builds modules and power lines on Mars',
      materials: 'Uses steel and glass',
      crew: (k: number) => `Needs power and ${n(k)} crew`,
      unlocked: 'Unlocked: pack it on a Mars rocket',
      news: (k: number) => `🔴 ${n(k)} people live on Mars! You unlocked the workshop.`,
    },
    // the second: domes
    dome: {
      name: 'Mars dome',
      builds: 'Unlocks domes',
      needs: 'Unlocks the air plant, pipes, the freight station and track',
      unlocked: 'Unlocked: built by the workshop',
      news: (k: number) => `🔴 ${n(k)} people live on Mars! You unlocked domes.`,
    },
    // the third: the 11x11 dome, and more land
    dome11: {
      name: 'Large Mars dome',
      builds: 'Unlocks the large dome',
      rooms: (k: number) => `Room for ${n(k)} buildings`,
      unlocked: 'Unlocked: built by the workshop',
      news: (k: number) => `🔴 ${n(k)} people live on Mars! You unlocked the large dome and a second plot.`,
    },
    plot: {
      adds: 'Unlocks a second plot for your Mars base',
    },
  },
  // the first steel made on Mars: the workshop melts an iron meteorite a rover brought it. Its name, what earns it (what
  // it is made of isn't said), what it unlocks, its news to the mayor and to everyone else
  steel: {
    name: 'Mars steel',
    unlock: 'Find a source of iron near your Mars base and melt it in the workshop',
    builds: 'Unlocks the soil mine and the smelter',
    track: 'Unlocks the freight station and track',
    unlocked: 'Unlocked: built by the workshop',
    news: (t: string) => `🔴 Your workshop melted the meteorite into ${t} of steel, the first made on Mars! You unlocked the soil mine and the smelter.`,
    sNews: (cityName: string, name: string) => `🔴 ${cityName} (${name}) made the first steel of its own on Mars, from a meteorite`,
  },
  // the iron meteorite, as Query, a rover's arm and the workshop have it
  meteorite: 'Iron meteorite',
  // the milestone of a dome that lives on what Mars makes
  sustained: {
    name: 'Self-sustaining dome',
    unlock: (sols: number) => `People live in a dome for ${n(sols)} sols on air, water and food made on Mars`,
  },
  // more land for the base: the button over the map, then the plot clicked
  plots: {
    claim: 'Claim a plot',
    pick: 'Pick a plot',
    news: 'Your Mars base has a new plot',
    cant: {
      none: 'Your base has no plot to claim',
      beside: 'It has to touch your base',
      taken: (city: string) => `${city} has this plot`,
      pole: 'Nothing can be built here',
    },
  },
  manifest: {
    // the supplies a crew brings along, in days
    crewSupplies: (days: number) => `Supplies for ${n(days)} days`,
  },
};
