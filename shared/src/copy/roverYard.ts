// The rover test yard (docs/mars-rover.md): its levels and its panel.
export const roverYard = {
  // each level's name, its goal over the map, and its tip (under the goal, closed until opened)
  // a register in `backticks` shows as a register, as in the boxes over the listing
  levels: {
    drive: {
      name: 'Drive',
      goal: 'Drive to the flag.',
      tip: 'FWD moves one tile the way the rover faces. LFT and RGT turn it on the spot.',
    },
    readings: {
      name: 'Readings',
      goal: 'Scan the marked tiles and no others.',
      tip: 'SCAN reads the tile the rover is on, not the one ahead. Find a path over all three marks.',
    },
    longDrive: {
      name: 'Long drive',
      goal: 'Drive to the flag.',
      tip: 'A label marks a line, and JMP goes back to it. A loop of two lines can drive any distance.',
    },
    count: {
      name: 'Count',
      goal: 'Scan the marked tile and no other. It is `a` tiles ahead.',
      tip: "Use `a` as a counter: DEC it after each FWD, and JMPIF back while it's above 0.",
    },
    surveyLine: {
      name: 'Survey line',
      goal: 'Scan the marked tiles and no others. There is one every `a` tiles ahead.',
      tip: 'Count the tiles since the last scan in `b`. INC it after each FWD, and SET it back to 0 after each SCAN.',
    },
    boulders: {
      name: 'Boulders',
      goal: 'Drive to the flag, around rocks and sand.',
      tip: "LOOK before each FWD: `L` is 0 when the way is clear. Rocks never sit side by side, and the row above the rover's is always clear.",
    },
    coordinates: {
      name: 'Coordinates',
      goal: 'Drive to the flag at `X` = `a`, `Y` = `b`.',
      tip: 'Compare `X` with `a`, and drive FWD or BCK until they match. Then turn and do the same with `Y` and `b`.',
    },
    baseSite: {
      name: 'Base site',
      goal: 'Scan all 16 tiles of the site and no others. Its top left tile is at `X` = `a`, `Y` = `b`.',
      tip: 'Keep the `X` of the right edge in `c`: `a` plus 3. Scan a row up to it, move down a row, and BCK to `X` = `a`.',
    },
    shallowIce: {
      name: 'Shallow ice',
      goal: 'Drill the marked tile with the shallowest ice. A SCAN puts the ice depth in `S`.',
      tip: 'Scan every marked tile, and keep the smallest `S` and its `X` in `b` and `c`. Then drive back to that `X` and drill.',
    },
    battery: {
      name: 'Battery',
      goal: 'Drive to the flag. `P` is the battery, and WAIT charges it.',
      tip: 'FWD takes 10 power and a jump takes 1. Before each FWD, WAIT until `P` covers the whole loop.',
    },
    longHaul: {
      name: 'Long haul',
      goal: 'Scan the marked tile and no other. It is `a` tiles east and `b` tiles south.',
      tip: "First turn `a` and `b` into the tile's `X` and `Y` with ADD. Then WAIT for power, LOOK for rocks and sand, and turn south at that `X`.",
    },
  },
  // why a run stopped
  why: {
    end: 'End of program',
    label: 'No label',
    power: 'Stopped: power',
    edge: 'Stopped: edge',
    rock: 'Stopped: rock',
    sand: 'Stopped: sand',
    time: 'Stopped: time',
    unmarked: 'Stopped: unmarked tile',
    drill: (cm: number) => `Stopped: drilled at ${cm} cm`,
  },
  panel: {
    title: 'Test yard',
    // opens the level's tip
    tip: 'Tip',
    close: 'Close',
    levels: 'Levels',
    program: 'Program',
    text: 'Text',
    run: 'Run',
    step: 'Step',
    stop: 'Stop',
    test: 'Test',
    testN: (n: number) => `Test ${n}`,
    solved: 'Solved',
    next: (name: string) => `Next: ${name}`,
    lastLevel: 'Last level',
    locked: 'Locked',
    maxInstructions: (n: number) => `Max ${n} instructions`,
    battery: (n: number) => `Battery ${n}`,
    newOps: (ops: string) => `New: ${ops}`,
    instructions: 'Instructions',
    cycles: 'Cycles',
    power: 'Power',
    best: (n: number) => `best ${n}`,
    // the columns of a solved level's scores in the level list
    scoreKey: 'instructions · cycles · power',
    cyclesN: (n: number) => `Cycles ${n}`,
    // (the battery's size too, where nothing charges it)
    powerN: (used: number, cap: number | null) => (cap === null ? `Power ${used}` : `Power ${used} / ${cap}`),
    tile: (x: number, y: number) => `X ${x} · Y ${y}`,
    // the instructions and registers the city's Mars rover can use
    firmware: 'Rover',
    moveUp: 'Move up',
    moveDown: 'Move down',
    remove: 'Remove',
    speed: 'Speed',
    speedN: (n: number) => `${n}×`,
  },
  // the server didn't take a solution
  notSolved: 'Not solved',
};
