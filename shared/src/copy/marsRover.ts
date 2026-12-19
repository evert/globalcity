// The city's rover on Mars (docs/mars-rover.md, Phase 2): its panel (client marspanel.ts), its news and the server's
// answers (server marsrovers.ts).

export const marsRover = {
  // each goal's name (the panel's list, and its news)
  goals: {
    ice: 'Shallow ice',
    site: 'Base site',
    far: 'Long drive',
    photo: 'Photo of the hill',
    air: 'Air by day and night',
  },
  // why the server refused
  cant: {
    notInOrbit: 'No rover waiting in orbit',
    notThere: "It can't land there",
    noRover: 'No rover on Mars',
    onItsWay: 'A program is already on its way',
    line: (n: number) => `Line ${n} won't run`,
    empty: 'The program is empty',
    memory: (n: number) => `The rover holds ${n} instructions`,
  },
  // news, as it reaches the Earth
  news: {
    orbitTitle: 'Rover at Mars',
    orbit: (emoji: string) => `${emoji} Your rover is in orbit round Mars. Pick where it lands on the Mars map.`,
    sOrbit: (emoji: string, city: string) => `${emoji} ${city}'s rover has reached Mars.`,
    landed: 'Your rover has landed on Mars.',
    sLanded: (city: string) => `${city}'s rover has landed on Mars.`,
    goal: (goal: string) => `Your Mars rover: ${goal} done.`,
    lost: 'Your Mars rover is lost.',
  },
  // the rover's panel, beside Mars' map
  panel: {
    title: 'Mars rover',
    open: 'Your Mars rover',
    // the dock's button (H)
    dock: 'Rover',
    dockHelp: 'Your Mars rover (H)',
    reachesMars: (t: string) => `Reaches Mars in ${t}`,
    pickSpot: 'Tap where it lands',
    // the sun where it would land now, and how long till sunset or sunrise there
    landDay: (t: string) => `Day · ${t} of light left`,
    landNight: (t: string) => `Night · sunrise in ${t}`,
    land: 'Land here',
    tile: (x: number, y: number) => `X ${x} · Y ${y}`,
    landing: 'Landing',
    lost: 'Lost',
    battery: 'Battery',
    // the battery's charge, of how much it holds
    batteryWh: (wh: number, of: number) => `${wh} / ${of} Wh`,
    wear: 'Wear',
    place: 'Place',
    sun: 'Sun',
    day: 'Day',
    night: 'Night',
    light: 'Light time',
    minutes: (m: number) => `${m} min`,
    // how long ago the last news from it left Mars
    heard: 'Last heard',
    ago: (t: string) => `${t} ago`,
    running: (line: number) => `Running line ${line}`,
    idle: 'Waiting',
    // a program or Stop sent, by the Send and Stop buttons, over a big countdown: on its way to Mars, then arrived and
    // what it does on its way back
    upTo: 'Program reaches Mars in',
    upBack: 'Program arrived · seen in',
    stopTo: 'Stop reaches Mars in',
    stopBack: 'Stop arrived · seen in',
    goals: 'Goals',
    // what does each goal, under its name, by the icon of its instruction
    goalHow: {
      ice: 'Drill · shallowest of 3x3',
      site: (n: number, of: number) => `Drill · ${n} of ${of}`,
      far: 'Drive onto the flag',
      photo: 'Photo · facing the hill',
      air: (day: string, night: string) => `Air · Day ${day} Night ${night}`,
    },
    program: 'Program',
    text: 'Text',
    memory: (n: number, of: number) => `${n}/${of}`,
    // the instruction keys the test yard has yet to unlock: a toggle, and on each the level that does
    locked: (n: number) => `${n} more from the test yard`,
    yardLevel: (n: number) => `Yard ${n}`,
    send: 'Send',
    stop: 'Stop',
    log: 'Log',
    ice: (cm: number) => `Ice ${cm} cm`,
    hurt: (n: number) => `Wear +${n}%`,
    done: (goal: string) => `${goal} done`,
    devOrbit: 'Dev: new rover in orbit',
    devSkip: (m: number) => `Dev: +${m} min`,
  },
  // another city's rover clicked on Mars' map (the Query tool's card)
  card: {
    title: (city: string) => `${city}'s rover`,
    landing: 'Landing',
    landed: 'Landed',
  },
  // what the log says of what it did, beside the instructions' own names
  log: {
    LAND: 'Landed',
    UP: 'Program arrived',
    STOP: 'Stop arrived',
    END: 'Ended',
    NIGHT: 'Battery empty at night',
    LOST: 'Lost',
  },
  // why it stopped, beside the yard's reasons
  why: {
    stop: 'Stopped from Earth',
    steep: 'Stopped: too steep',
    lost: 'Lost',
  },
};
