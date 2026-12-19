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
    land: 'Land here',
    tile: (x: number, y: number) => `X ${x} · Y ${y}`,
    landing: 'Landing',
    lost: 'Lost',
    battery: 'Battery',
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
    // a program or Stop sent: when it reaches the rover, and when what it does is seen here
    sent: 'Sent',
    stopSent: 'Stop sent',
    arrives: (to: string, back: string) => `Arrives in ${to} · seen in ${back}`,
    goals: 'Goals',
    siteDrilled: (n: number, of: number) => `${n} of ${of} drilled`,
    airDay: 'Day',
    airNight: 'Night',
    program: 'Program',
    text: 'Text',
    memory: (n: number, of: number) => `${n}/${of}`,
    send: 'Send',
    stop: 'Stop',
    log: 'Log',
    ice: (cm: number) => `Ice ${cm} cm`,
    hurt: (n: number) => `Wear +${n}%`,
    done: (goal: string) => `${goal} done`,
    devOrbit: 'Dev: new rover in orbit',
    devSkip: (m: number) => `Dev: +${m} min`,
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
