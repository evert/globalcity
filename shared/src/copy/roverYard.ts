// The rover test yard (docs/mars-rover.md): its levels and its panel.
export const roverYard = {
  // each level's name, its goal over the map, and its tip (under the goal, closed until opened)
  // a register in `backticks` shows as a register, as in the boxes over the listing
  levels: {
    forward: {
      name: 'Forward',
      goal: 'Drill the marked tile.',
      tip: 'Forward moves the rover one tile the way it faces. Drill works on the tile the rover is on.',
    },
    turning: {
      name: 'Turning',
      goal: 'Take a photo of the target from the marked tile.',
      tip: 'Use turns to move the rover to the marked spot, and face the right way to take a photo.',
    },
    longDrive: {
      name: 'Long drive',
      goal: 'Reach the flag.',
      tip: 'Jump goes back to a Label. Use it to repeat Forward.',
    },
    count: {
      name: 'Count',
      goal: 'Drill only the marked tile. It is `a` tiles ahead.',
      tip: 'While `a` is above 0: Forward, then Count down `a`.',
    },
    surveyLine: {
      name: 'Survey line',
      goal: 'Drill only the marked tiles. There is one every `a` tiles.',
      tip: 'Count tiles in `b`. Set it to 0 after each drill.',
    },
    boulders: {
      name: 'Boulders',
      goal: 'Reach the flag. Avoid rocks and sand.',
      tip: 'Look before each Forward. `L` is 0 when the way is clear. Rocks are never next to each other, and the row above the rover is always clear.',
    },
    heading: {
      name: 'Heading',
      goal: 'Reach the flag to the south. `H` is the way you face: 0 north, 1 east, 2 south, 3 west.',
      tip: 'Turn while `H` is not 2.',
    },
    coordinates: {
      name: 'Coordinates',
      goal: 'Reach the flag at `X` = `a`, `Y` = `b`.',
      tip: 'Drive forward or back until `X` = `a`. Then turn and do the same for `Y` and `b`.',
    },
    baseSite: {
      name: 'Base site',
      goal: 'Drill only the 16 tiles of the site. Its top-left corner is at `X` = `a`, `Y` = `b`.',
      tip: 'Put the right edge, `a` + 3, in `c`. Drill a row up to it, move down, and drive back to `X` = `a`.',
    },
    shallowIce: {
      name: 'Shallow ice',
      goal: 'Drill every marked tile, then stop on the one with the shallowest ice. Drill puts the depth in `D` (cm).',
      tip: 'Keep the smallest `D` in `b` and its `X` in `c`. Then drive back to that `X`.',
    },
    battery: {
      name: 'Battery',
      goal: 'Reach the flag. `P` is the battery. Wait charges it.',
      tip: 'Forward costs 5 Wh, While and Jump 1 Wh each. Wait until `P` covers a whole loop.',
    },
    longHaul: {
      name: 'Long haul',
      goal: 'Drill only the marked tile. It is `a` tiles east and `b` tiles south.',
      tip: "Add the rover's `X` to `a` and its `Y` to `b`. Then wait for power, avoid rocks and sand, and turn south at `X` = `a`.",
    },
    // the base levels (a robot's arm, and the clean-up): only for mayors in the game
    setDown: {
      name: 'Set down',
      goal: 'Set the crate down on the marked tiles.',
      tip: 'Pick up takes the crate ahead. Set down puts it ahead: the tile ahead is its corner, the rest away from the robot and to its right.',
    },
    layCable: {
      name: 'Cable',
      goal: 'Lay cable on every marked tile.',
      tip: 'Lay cable works on the tile the robot is on.',
    },
    clearWay: {
      name: 'Clean up',
      goal: 'Clear every marked tile.',
      tip: 'Break rock and Fill sand work on the tile ahead.',
    },
  },
  // what each register holds: a register's tooltip (the program's registers, the Mars panel's, the value chips)
  regs: {
    a: 'Yours to set',
    b: 'Yours to set',
    c: 'Yours to set',
    X: 'Where it is: east-west',
    Y: 'Where it is: north-south, counting from north to south',
    H: 'Facing: 0 north, 1 east, 2 south, 3 west',
    L: 'What Look saw ahead: 0 clear, 1 rock, 2 sand, 3 edge',
    D: 'Ice depth at the last Drill (cm)',
    P: 'Battery (Wh)',
  },
  // each instruction's name, on its key
  ops: {
    FWD: 'Forward',
    BCK: 'Back',
    LFT: 'Turn left',
    RGT: 'Turn right',
    LOOK: 'Look',
    DRL: 'Drill',
    WAIT: 'Wait',
    SET: 'Set',
    ADD: 'Add',
    SUB: 'Subtract',
    INC: 'Count up',
    DEC: 'Count down',
    IF: 'If',
    WHILE: 'While',
    // (closes an If or a While)
    END: 'End',
    LABEL: 'Label',
    JMP: 'Jump',
    // (in the text only: If and While have its keys' place)
    JMPIF: 'Jump if',
    // (the real rover's own, on Mars)
    PIC: 'Photo',
    AIR: 'Air sample',
    // (the Mars rover's one instruction in orbit)
    LAND: 'Land',
    // (in the text only: a jump to a label that Return comes back from, to the line after it)
    CALL: 'Call',
    RET: 'Return',
    // (in the text only: the program ends there)
    STOP: 'Stop',
    // (a comment line, "# text": in the text only, run as nothing; its name over its text when picked in the listing)
    NOTE: 'Comment',
    // (the Mars base's: a robot's arm, then a machine's clean-up once its city's first cargo is down)
    GRAB: 'Pick up',
    DROP: 'Set down',
    CABLE: 'Lay cable',
    SMASH: 'Break rock',
    FILL: 'Fill sand',
  },
  // a line of the program in words (the other instructions are their names): r a register, v a number or register,
  // l a label, c a comparison (< > = ≠)
  line: {
    SET: (r: string, v: string) => `Set ${r} to ${v}`,
    ADD: (r: string, v: string) => `Add ${v} to ${r}`,
    SUB: (r: string, v: string) => `Subtract ${v} from ${r}`,
    INC: (r: string) => `Count up ${r}`,
    DEC: (r: string) => `Count down ${r}`,
    IF: (v: string, c: string, w: string) => `If ${v} ${c} ${w}`,
    WHILE: (v: string, c: string, w: string) => `While ${v} ${c} ${w}`,
    LABEL: (l: string) => `Label ${l}`,
    JMP: (l: string) => `Jump to ${l}`,
    JMPIF: (v: string, c: string, w: string, l: string) => `Jump to ${l} if ${v} ${c} ${w}`,
    LAND: (x: string, y: string) => `Land at X ${x} · Y ${y}`,
    CALL: (l: string) => `Call ${l}`,
  },
  // why a run stopped
  why: {
    end: 'End of program',
    label: 'No label',
    // an If or While without its End (only a program that never reads can have one)
    block: 'No End',
    power: (wh: number) => `Battery too low: ${wh} Wh left`,
    edge: 'Hit the edge',
    rock: 'Hit a rock',
    sand: 'Stuck in sand',
    time: 'Too many steps',
    // a Call with too many Calls not yet returned from
    stack: 'Too many calls',
    unmarked: 'Drilled an unmarked tile',
    park: 'Not on the shallowest ice',
    // the arm's and clean-up's: nothing ahead to pick up, already holding something, holding nothing, no room to set
    // it down, no cable left, a cable already there, no rock ahead, no sand ahead, can't do that (a machine without it)
    nothing: 'Nothing to pick up',
    full: 'Already holding something',
    empty: 'Holding nothing',
    blocked: 'No room there',
    noCable: 'No cable left',
    laid: 'Cable already there',
    noRock: 'No rock ahead',
    noSand: 'No sand ahead',
    clearedMax: "Can't clear more",
    act: "Can't do that",
    far: 'Too far from the base',
  },
  panel: {
    title: 'Rover Test Yard',
    // the overview's two groups of levels: those with what every rover has, and those that unlock more
    basic: 'Basic Movement',
    advanced: 'Advanced Controls (optional)',
    // the base levels: robots building (a city's yard only)
    build: 'Base Building',
    // over the instructions beside each advanced level: what solving it unlocks for the rover
    unlocks: 'Unlocks',
    // the arrow back to the overview
    back: 'Back',
    // opens the level's tip
    tip: 'Tip',
    close: 'Close',
    levels: 'Levels',
    program: 'Program',
    text: 'Text',
    // under the text of a program that doesn't read: the first line that doesn't
    textError: (line: number) => `Error on line ${line}`,
    // ...and why it doesn't read (rovervm.ts parse): w the word it is about, n how many values the instruction takes
    textErrors: {
      long: (line: number) => `Too long at line ${line}`,
      word: (line: number, w: string) => `Line ${line}: no instruction ${w}`,
      kit: (line: number, w: string) => `Line ${line}: ${w} can't be used here`,
      count: (line: number, w: string, n: number) =>
        n === 0 ? `Line ${line}: nothing goes after ${w}` : `Line ${line}: ${w} takes ${n} value${n === 1 ? '' : 's'}`,
      value: (line: number, w: string) => `Line ${line}: can't read ${w}`,
      end: (line: number) => `Line ${line}: END without IF or WHILE`,
      open: (line: number, w: string) => `Line ${line}: ${w} has no END`,
      label: (line: number, w: string) => `Line ${line}: no label ${w}`,
    },
    // Send is the Mars rover panel's (marsRover.panel.send), as is its status block's other words: a program sent
    // takes 5 s to reach the yard's rover, as one sent to Mars takes the light time. The leg out, over its countdown:
    toRover: 'Reaches the rover in',
    step: 'Step',
    stop: 'Stop',
    test: 'Test',
    testN: (n: number) => `Test ${n}`,
    solved: 'Solved',
    locked: 'Locked',
    maxInstructions: (n: number) => `Max ${n} instructions`,
    battery: (wh: number) => `Battery ${wh} Wh`,
    wh: (wh: number) => `${wh} Wh`,
    newOps: (ops: string) => `New: ${ops}`,
    // what each level gives the city's rover besides instructions: room for this many of them
    memoryN: (n: number) => `${n} instructions`,
    instructions: 'Instructions',
    cycles: 'Cycles',
    power: 'Power',
    best: (v: string) => `best ${v}`,
    // the columns of a solved level's scores in the level list
    scoreKey: 'instructions · cycles · power',
    // the battery used (and its size, where nothing charges it)
    powerIs: (used: number, cap: number | null) => (cap === null ? `${used} Wh` : `${used} of ${cap} Wh`),
    tile: (x: number, y: number) => `X ${x} · Y ${y}`,
    // the instructions and registers the city's Mars rover can use
    firmware: 'Rover',
    moveUp: 'Move up',
    moveDown: 'Move down',
    remove: 'Remove',
    speed: 'Speed',
    speedN: (n: number) => `${n}×`,
    // each level's leaderboard: shown under a level's result once solved, and from the rank by it in the level list.
    // Its tabs are the scores' own words (instructions, cycles, power)
    board: 'Leaderboard',
    // my own row's mayor
    you: 'You',
    // a place on a leaderboard; by a solved level in the list, my best place on its board
    rankN: (n: number) => `#${n}`,
    // the sandbox: a map of the mayor's own, in the level list after the levels, full screen once opened
    sandbox: 'Sandbox',
    // its button: at the top right of the yard's levels, and in the Mars rover's panel (with the program written there)
    openSandbox: 'Open Sandbox Mode',
    // its map's tools: lay rocks, lay sand, clear a tile, put the rover down (again on it: it turns)
    tools: { rock: 'Rock', sand: 'Sand', erase: 'Erase', rover: 'Rover' },
  },
  // the mayor's stored programs, by name: in the sandbox, the levels and the Mars rover's panel
  programs: {
    // its button (by the program's head) and its own heading
    title: 'Load/Save',
    // its × button, to close it
    close: 'Close',
    // the name box's placeholder
    name: 'name',
    save: 'Save',
    // Save again, over a stored program of that name
    replace: 'Replace',
    load: 'Load',
    rename: 'Rename',
    delete: 'Delete',
    cancel: 'Cancel',
    // how many are kept, of the most
    countOf: (n: number, max: number) => `${n}/${max}`,
    // why the server didn't take a change
    why: {
      name: 'Not a valid name',
      program: 'Program has errors',
      full: 'No room for more programs',
      taken: 'Name taken',
      missing: 'No such program',
    },
  },
  // the server didn't take a solution
  notSolved: 'Not solved',
  // the rover levels' own page (/rover), played without the game: its link to the game, at the top
  page: {
    // the page's name (its heading, tab and link previews: client/rover.html says it too)
    title: 'Mars Rover Test Yard',
    game: 'GlobalCity',
    // a button, once a level is solved: the player becomes a mayor, on the leaderboards
    join: 'Join the leaderboard',
    // shown once, when every level is solved: on to the game, the yard's progress kept
    done: {
      title: 'All levels solved',
      text: 'Congratulations! Play GlobalCity and your solution and score carries over once you reach the Mars stage',
      play: 'Play GlobalCity',
      close: 'Close',
      // the server couldn't be reached
      offline: 'No connection',
    },
  },
};
