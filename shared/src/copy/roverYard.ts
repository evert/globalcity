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
      tip: 'Turn left and Turn right turn the rover on the spot. A photo is of what the rover faces.',
    },
    longDrive: {
      name: 'Long drive',
      goal: 'Reach the flag.',
      tip: 'A label marks a line, and Jump goes back to it. A loop of two lines can drive any distance.',
    },
    count: {
      name: 'Count',
      goal: 'Drill the marked tile and no other. It is `a` tiles ahead.',
      tip: 'Use `a` as a counter. While it is above 0, go Forward and count it down. The lines up to End repeat.',
    },
    surveyLine: {
      name: 'Survey line',
      goal: 'Drill the marked tiles and no others. There is one every `a` tiles ahead.',
      tip: 'Count the tiles since the last drill in `b`: count it up after each Forward, and set it back to 0 after each drill.',
    },
    boulders: {
      name: 'Boulders',
      goal: 'Reach the flag, around rocks and sand.',
      tip: "Look before each Forward: `L` is 0 when the way is clear. If it isn't, go round. Rocks never sit side by side, and the row above the rover's is always clear.",
    },
    coordinates: {
      name: 'Coordinates',
      goal: 'Reach the flag at `X` = `a`, `Y` = `b`.',
      tip: 'Compare `X` with `a`, and drive forward or back until they match. Then turn and do the same with `Y` and `b`.',
    },
    baseSite: {
      name: 'Base site',
      goal: 'Drill all 16 tiles of the site and no others. Its top left tile is at `X` = `a`, `Y` = `b`.',
      tip: 'Keep the `X` of the right edge in `c`: `a` plus 3. Drill a row up to it, move down a row, and drive back to `X` = `a`.',
    },
    shallowIce: {
      name: 'Shallow ice',
      goal: 'Drill the marked tiles, then end on the one with the shallowest ice. A drill puts the ice depth in `D`, in cm.',
      tip: 'Keep the smallest `D` and its `X` in `b` and `c`. After the last mark, drive back to that `X` and end there.',
    },
    battery: {
      name: 'Battery',
      goal: 'Reach the flag. `P` is the battery, and Wait charges it.',
      tip: 'Forward takes 5 Wh, a While and a Jump 1 Wh each. Before each Forward, wait until `P` covers the whole loop.',
    },
    longHaul: {
      name: 'Long haul',
      goal: 'Drill the marked tile and no other. It is `a` tiles east and `b` tiles south.',
      tip: "First turn `a` and `b` into the tile's `X` and `Y` with Add. Then wait for power, look for rocks and sand, and turn south at that `X`.",
    },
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
  },
  // why a run stopped
  why: {
    end: 'End of program',
    label: 'No label',
    // an If or While without its End (only a program that never reads can have one)
    block: 'No End',
    power: (wh: number) => `Battery too low: ${wh} Wh left`,
    edge: 'Stopped: edge',
    rock: 'Stopped: rock',
    sand: 'Stopped: sand',
    time: 'Stopped: time',
    unmarked: 'Stopped: unmarked tile',
    park: 'Ended off the shallowest ice',
  },
  panel: {
    title: 'Rover Test Yard',
    // the overview's two groups of levels: those with what every rover has, and those that unlock more
    basic: 'Basic Movement',
    advanced: 'Advanced Controls (optional)',
    // over the instructions beside each level: what solving it unlocks for the rover, or (basic) what it practises
    unlocks: 'Unlocks',
    practises: 'Practises',
    // the arrow back to the overview
    back: 'Back',
    // opens the level's tip
    tip: 'Tip',
    close: 'Close',
    levels: 'Levels',
    program: 'Program',
    text: 'Text',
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
  },
  // the server didn't take a solution
  notSolved: 'Not solved',
};
