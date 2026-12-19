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
    memory: (n: number) => `Max ${n} instructions`,
  },
  // news, as it reaches the Earth
  news: {
    orbitTitle: 'Rover at Mars',
    orbit: (emoji: string) => `${emoji} Your rover is in orbit round Mars. Choose its landing site on the Mars map.`,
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
    pickSpot: 'Choose landing site',
    // the sun where it would land, when it lands, and how long from now till sunset or sunrise there
    landDay: (t: string) => `Day · sunset in ${t}`,
    landNight: (t: string) => `Night · sunrise in ${t}`,
    tile: (x: number, y: number) => `X ${x} · Y ${y}`,
    lost: 'Lost',
    battery: 'Battery',
    // the battery's charge, of how much it holds
    batteryWh: (wh: number, of: number) => `${wh} / ${of} Wh`,
    wear: 'Wear',
    place: 'Place',
    sun: 'Sun',
    day: 'Day',
    night: 'Night',
    // the light time between Mars and the Earth: how long a command takes to get there
    light: 'One-way light',
    minutes: (m: number) => `${m} min`,
    // how long ago the last news from it left Mars
    heard: 'Last heard',
    ago: (t: string) => `${t} ago`,
    running: (line: number) => `Running line ${line}`,
    idle: 'Waiting',
    // a command on its way (Land, a program, Stop), over the buttons: what was sent, then a big countdown till it
    // reaches Mars; then what it does there, seen as it happens: the landing till touchdown, a program as it runs
    cmd: {
      sent: { land: 'Landing command sent', up: 'Program sent', stop: 'Stop sent' },
      running: { land: 'Landing', up: 'Program running' },
      toMars: 'Reaches Mars in',
      touchdown: 'Touchdown in',
      runFor: 'Running for',
    },
    // 20 s before a command reaches Mars, when the player isn't watching: a toast (or a notification) and its button
    headsUp: {
      land: 'Landing starts in 20 s',
      up: 'Program starts in 20 s',
      watch: 'Watch',
    },
    // the tile picked to land on, its heights still loading (refused: cant.notThere)
    checking: 'Checking…',
    goals: 'Goals',
    // what does each goal, under its name, by the icon of its instruction
    goalHow: {
      ice: 'Drill · shallowest of 3×3',
      site: (n: number, of: number) => `Drill · ${n} of ${of}`,
      far: 'Reach the flag',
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
