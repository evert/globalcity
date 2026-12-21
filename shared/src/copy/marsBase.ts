// The city's Mars base (docs/mars-colony.md, stage 3): its cargo, machines, modules and fuel (client marspanel.ts,
// marsbaseart.ts, moonui.ts; server marsbase.ts).
import { n } from './format.ts';

export const marsBase = {
  // what each thing a cargo rocket carries is called (the manifest, the cards on the map)
  items: {
    robot: 'Robot',
    rover: 'Rover',
    solar: 'Solar array',
    battery: 'Battery',
    icemine: 'Ice mine',
    fuelplant: 'Fuel plant',
    tankch4: 'Methane tank',
    tanko2: 'Oxygen tank',
    tankh2o: 'Water tank',
    cable: 'Cable',
    habitat: 'Habitat',
    lab: 'Lab',
    greenhouse: 'Greenhouse',
    water: 'Water',
    oxygen: 'Oxygen',
    food: 'Food',
  },
  // a machine's name: its kind and its number
  machine: {
    robot: (k: number) => `Robot ${k}`,
    rover: (k: number) => `Rover ${k}`,
  },
  // why the server refused
  cant: {
    noSite: 'No base site claimed',
    empty: 'Nothing packed',
    tooHeavy: 'Too heavy',
    tooMany: 'Too many rockets on their way',
    machines: (max: number) => `At most ${max} machines`,
    modules: (max: number) => `At most ${max} modules`,
    notInOrbit: 'No cargo waiting in orbit',
    // why a lander can't land there (marsbase.ts landWhy)
    land: {
      far: 'Outside your plot',
      blocked: 'Not clear there',
    },
    // the crew rocket: not enough fuel in the tanks to fly everyone home
    crewFuel: 'Not enough fuel',
    // the crew rocket: seats, habitats
    seats: '1 to 4 seats',
    habitat: 'No powered habitat',
    room: (n: number) => `Room for ${n}`,
    // building by click: only with crew there
    noCrew: 'No crew on Mars',
    noCrate: 'Not there any more',
    noCable: 'No cable left',
    // the base site can't be moved once a base is on it
    baseThere: 'Your base is there',
  },
  news: {
    down: (machines: number, crates: number) =>
      `Cargo down on Mars: ${n(machines)} machine${machines === 1 ? '' : 's'}, ${n(crates)} crate${crates === 1 ? '' : 's'}.`,
    sDown: (city: string) => `${city}'s cargo has landed on Mars.`,
    aborted: 'No clear ground there: your cargo is back in orbit.',
    clean: 'New instructions: Break rock, Fill sand.',
    lost: (name: string) => `${name} is lost.`,
    // the crew
    crewDown: (k: number) => `Your crew of ${n(k)} has landed on Mars.`,
    sCrewDown: (city: string) => `${city}'s crew has landed on Mars.`,
    leave: (k: number) => `${n(k)} of your Mars crew lifted off for home.`,
    evac: (k: number) => `Supplies low: ${n(k)} of your Mars crew lifted off for home.`,
    home: (k: number) => `${n(k)} of your Mars crew are home.`,
    crewLost: (k: number) => `Your Mars crew of ${n(k)} is lost.`,
    sCrewLost: (city: string, k: number) => `${city}'s Mars crew of ${n(k)} is lost.`,
    crewOrbitTitle: 'Crew at Mars',
    crewOrbit: (emoji: string) => `${emoji} Your crew is in orbit round Mars. Choose where they land.`,
    sCrewOrbit: (emoji: string, city: string) => `${emoji} ${city}'s crew has reached Mars.`,
    orbitTitle: 'Cargo at Mars',
    orbit: (emoji: string) => `${emoji} Your cargo is in orbit round Mars. Choose where it lands.`,
    sOrbit: (emoji: string, city: string) => `${emoji} ${city}'s cargo has reached Mars.`,
  },
  // the base in the Mars panel
  panel: {
    // the Mars panel's title once the city has a base
    title: 'Mars base',
    base: 'Base',
    machines: 'Machines',
    cargo: 'Cargo',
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
    // a sol's change at the last step's rate
    perSol: (v: number) => `${v >= 0 ? '+' : ''}${n(v)} kg a sol`,
    tiles: (v: number) => `${n(v)} tiles`,
    // the crew rocket's fuel: held / needed
    crewFuel: 'Crew rocket fuel',
    // a cargo rocket: on its way, in orbit, landing
    flying: (t: string) => `Reaches Mars in ${t}`,
    orbit: 'In orbit',
    landing: 'Landing',
    // its Land: the 2x2 picked (Land at X · Y)
    pickLanding: 'Choose where it lands',
    cancel: 'Cancel',
    // what its arm holds
    holds: (what: string) => `Holds: ${what}`,
    // a crate or module card
    packed: 'Packed',
    working: 'Working',
    idle: 'Idle',
    // a cargo lander on the ground
    lander: 'Cargo lander',
    landed: 'Landed',
    // a log line of GRAB or DROP, with what
    grabbed: (what: string) => `Picked up ${what}`,
    dropped: (what: string) => `Set down ${what}`,
    // a base's card on the map, another city's
    sBase: (city: string) => `${city}'s Mars base`,
    // crew on Mars / room in powered habitats
    of: (k: number, room: number) => `${n(k)} / ${n(room)}`,
    // a supply's use a day (less what grows)
    perDay: (v: number) => `${v >= 0 ? '+' : ''}${n(v)} kg a day`,
    crewLander: 'Crew lander',
  },
  // the crew on Mars (the base block)
  crew: {
    title: 'Crew',
    here: 'Crew',
    coming: 'On the way',
    homeIn: 'On the way home',
    workers: 'At work',
    days: 'Days left',
    room: 'Room',
    pack: 'Pack up',
    cable: 'Lay cable',
    place: 'Placing',
    sendHome: 'Send 4 home',
    // a crate's card, my own, crew there
    placeIt: 'Place',
  },
  // the cargo rocket's manifest (the Launch panel)
  manifest: {
    machines: 'Machines',
    modules: 'Modules',
    // a module's footprint, its power
    size: (w: number, h: number) => `${w}×${h}`,
    kw: (kw: number) => `${n(kw)} kW`,
    drum: (tiles: number) => `${n(tiles)} tiles`,
    payload: 'Payload',
    // the crew rocket's fuel: needed and held
    fuel: 'Fuel in your tanks',
    // the crew rocket's row while locked for fuel (after a lock)
    lockFuel: 'Fuel',
    seats: 'Seats',
    // what a crew needs: room in powered habitats
    room: 'Room',
    supplies: 'Supplies',
  },
};
