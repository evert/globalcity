// The city's rover on Mars (docs/mars-rover.md, Phase 2): its panel (client marspanel.ts), its news and the server's
// answers (server marsrovers.ts).

export const marsRover = {
  // each goal's name (the panel's list, and its news)
  goals: {
    ice: 'Shallow ice',
    site: 'Base site',
    rim: 'Crater rim',
    river: 'Old riverbed',
    shield: 'Heat shield',
    // rovers landed before Dec 19 keep this goal
    far: 'Long drive',
    photo: 'Photo of the hill',
    air: 'Air samples',
  },
  // a goal's name when its crater or valley has an IAU name
  named: {
    rim: (crater: string) => `Rim of ${crater}`,
    river: (valley: string) => valley,
  },
  // why the server refused
  cant: {
    notInOrbit: 'No rover waiting in orbit',
    notThere: "It can't land there",
    // why it can't land there (marsground.ts landingWhy)
    landing: {
      pole: 'Too close to a pole',
      rock: 'Rock there',
      sand: 'Sand there',
      steep: 'Too steep',
      site: 'No room for a base site',
      boxed: 'Boxed in',
    },
    noRover: 'No rover on Mars',
    onItsWay: 'A program is already on its way',
    line: (n: number) => `Line ${n} won't run`,
    empty: 'The program is empty',
    memory: (n: number) => `Max ${n} instructions`,
    // claiming a surveyed base site
    noSite: 'No base site there',
    tooClose: (city: string) => `In ${city}'s plot`,
  },
  // news, as it happens on Mars
  news: {
    orbitTitle: 'Rover at Mars',
    orbit: (emoji: string) => `${emoji} Your rover is in orbit round Mars. Choose its landing site on the Mars map.`,
    sOrbit: (emoji: string, city: string) => `${emoji} ${city}'s rover has reached Mars.`,
    landed: 'Your rover has landed on Mars.',
    sLanded: (city: string) => `${city}'s rover has landed on Mars.`,
    goal: (goal: string) => `Your Mars rover: ${goal} done.`,
    lost: 'Your Mars rover is lost.',
    // a lander came down on it
    crushed: 'A lander crushed your Mars rover.',
    // all its goals done: it parks, and its report opens from the news
    surveyDone: 'Your Mars rover has finished its survey.',
    surveyTitle: 'Survey complete',
    // the city's first base site drilled is its claimed one
    claimed: 'Your Mars base site is claimed.',
    // (with the Moon base it opens base building: the Base Building rockets, and with a yard its base levels)
    claimedOpen:
      'Your Mars base site is claimed. You can now send rockets to build your base. The Rover Test yard has new levels covering remote base building.',
    claimedYard:
      'Your Mars base site is claimed. You can now send rockets to build your base. The Rover Test yard has new levels covering remote base building.',
    // (the Moon base done after the claim)
    open: 'Your Mars base site is claimed. You can now send rockets to build your base. The Rover Test yard has new levels covering remote base building.',
    openYard: 'Your Mars base site is claimed. You can now send rockets to build your base. The Rover Test yard has new levels covering remote base building.',
    sClaimed: (city: string) => `${city} has claimed a base site on Mars.`,
  },
  // the rover's panel, beside Mars' map
  panel: {
    title: 'Mars rover',
    open: 'Your Mars rover',
    // the ‹ › beside a machine's name: the base's other machines, one at a time
    prev: 'Previous machine',
    next: 'Next machine',
    // the dock's button (H)
    dock: 'Rover',
    dockHelp: 'Your Mars rover (H)',
    // the dock's Survey: the survey reports, in a window of their own
    survey: 'Survey',
    surveyHelp: 'Your survey report',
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
    light: 'Command delay',
    minutes: (m: number) => `${m} min`,
    hoursMinutes: (h: number, m: number) => `${h} h ${m} min`,
    // the battery, hovered: how long the sun takes to fill it if the rover is left alone
    full: 'Full',
    fullIn: (t: string) => `Full in ${t}`,
    notFullSoon: 'Not full within 4 sols',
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
    // a goal's card (its flag or drill area clicked on the map): done
    goalDone: 'Done',
    // what does each goal, under its name, by the icon of its instruction
    goalHow: {
      ice: 'Drill · shallowest of 3×3',
      site: (n: number, of: number) => `Drill · ${n} of ${of}`,
      // the way the rover must face (0 north, 1 east, 2 south, 3 west), towards the crater's middle
      rim: (dir: number) => `Photo · facing ${['north', 'east', 'south', 'west'][dir]}`,
      river: 'Drill · end of the channel',
      shield: 'Photo · the heat shield',
      far: 'Reach the flag',
      photo: 'Photo · facing the hill',
      air: (n: number, of: number) => `Air · ${n} of ${of}`,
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
    // an air sample's readings, in the log
    air: (pa: number, c: number, dust: number) => `${pa} Pa · ${c} °C · Dust ${dust}`,
    // an air sample that didn't count for the goal: too near one that did
    tooClose: 'Too close to an earlier sample',
    hurt: (n: number) => `Wear +${n}%`,
    done: (goal: string) => `${goal} done`,
    devOrbit: 'Dev: new rover in orbit',
    devSkip: (m: number) => `Dev: +${m} min`,
    devDone: 'Dev: goals done',
    devCargo: 'Dev: cargo down',
    devFuel: 'Dev: tanks full',
    devCrew: 'Dev: crew down',
    devOrbitCargo: 'Dev: cargo in orbit',
    devOrbitCrew: 'Dev: crew in orbit',
    devOrbitCargoAsk: 'Manifest (kind count, ...)',
    // the survey reports, a column a landing site, folded under their head as the log is
    report: {
      title: 'Report',
      count: (n: number) => `${n} ${n === 1 ? 'site' : 'sites'}`,
      site: 'Site',
      latitude: 'Latitude',
      lat: (deg: number) => `${Math.abs(deg)}° ${deg >= 0 ? 'N' : 'S'}`,
      state: 'Survey',
      working: 'Under way',
      done: 'Complete',
      lost: 'Rover lost',
      ice: 'Shallowest ice',
      siteIce: 'Base site ice',
      daylight: 'Daylight, last sol',
      night: 'Longest night',
      rock: 'Rock',
      sand: 'Sand',
      photo: 'Photo',
      hill: 'Hill above stand',
      // the drive's goals: the crater (its name), how high its rim is over its floor; the riverbed (its name), the ice
      // drilled at its end; how far the heat shield fell from the landing site
      crater: 'Crater',
      rimHeight: 'Rim above floor',
      riverbed: 'Riverbed',
      riverIce: 'Riverbed ice',
      shield: 'Heat shield',
      unnamed: 'Unnamed',
      km: (n: number) => `${n} km`,
      air: (n: number) => `Air ${n}`,
      cm: (n: number) => `${n} cm`,
      h: (n: number) => `${n} h`,
      pct: (n: number) => `${n}%`,
      m: (n: number) => `${n} m`,
      pa: (n: number) => `${n} Pa`,
      c: (n: number) => `${n} °C`,
      dust: (n: number) => `Dust ${n}`,
      none: '–',
      // the city's claimed base site: which column's it is, and a button to claim another's instead
      base: 'Base',
      claimed: 'Claimed',
      claim: 'Claim',
      tooClose: 'Too close',
    },
  },
  // the Mars stats (the dock's on Mars): every city's rover, the goals it has done, the base sites it drilled
  stats: {
    city: 'City',
    rover: 'Rover',
    goals: 'Goals',
    sites: 'Sites',
    base: 'Base',
    // a base's machines at work, its crew on Mars
    machines: (k: number) => `${k} 🤖`,
    crew: (k: number) => `${k} 🧑‍🚀`,
    none: 'No rovers yet',
    // its newest rover
    stage: { flying: 'On its way', orbit: 'In orbit', landing: 'Landing', working: 'Working', parked: 'Complete', lost: 'Lost' },
  },
  // another city's rover clicked on Mars' map (the Query tool's card)
  card: {
    title: (city: string) => `${city}'s rover`,
    landing: 'Landing',
    landed: 'Landed',
    parked: 'Survey complete',
  },
  // a city's claimed base site clicked on Mars' map
  siteCard: {
    title: (city: string) => `${city}'s base site`,
  },
  // what the log says of what it did, beside the instructions' own names
  log: {
    LAND: 'Landed',
    UP: 'Program arrived',
    STOP: 'Stop arrived',
    DONE: 'Ended',
    CHARGE: 'Charging',
    NIGHT: 'Battery empty at night',
    LOST: 'Lost',
    PARK: 'Survey complete',
    // the survey rover joins the base (its first cargo down)
    JOIN: 'Joined the base',
  },
  // why it stopped, beside the yard's reasons
  why: {
    stop: 'Stopped from Earth',
    steep: 'Stopped: too steep',
    lost: 'Lost',
    crushed: 'Crushed',
  },
  // the milestone 10 minutes after the city's first rover lifts off: it unlocks the Rover Test Yard (Milestones panel)
  milestone: {
    name: 'Rover to Mars',
    chip: '🔴 Mars',
    unlock: 'Launch a rover to Mars',
    unlocksYard: 'Unlocks the Rover Test Yard',
    // the mayor's news when it can be built
    news: 'You can build a Rover Test Yard now.',
  },
};
