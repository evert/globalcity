# Mars rovers

Status: Phase 1 (the shared machine, the home test yard and its levels) on branch `mars-rover-game`, Dec 18 2026.
Phase 2 (the real rover on Mars) on branch `mars-rover-mars`, built with defaults to confirm; Phase 3 (its rewards) on
branch `mars-phase3`, built with defaults to confirm (Dec 19).

The world's research "Mars rovers" (`marsrovers`, science.ts) comes after Heat-proof electronics. A city programs its
rover in a small assembly language and practises at home first. The prototype the user played is on branch
`mars-rover` (`tools/prototype/mars-rover`).

## Decided (Dec 18)

- **A small assembly language**, the prototype's: `FWD BCK LFT RGT LOOK DRL SET ADD SUB INC DEC JMP JMPIF`, labels
  `@A`..`@H`. Registers `a b c` are the program's; `X Y L D P` can only be read. Each sensor's last reading has a
  register of its own: `L` what LOOK saw ahead, `D` how deep the ice is under the tile DRL drilled (cm). The listing
  is vertical, one instruction a line, with the jumps drawn as arcs in its margin.
- **If and While blocks** (Dec 19, the user: "i wonder if an If Block and a While block are easier primitives than JMP
  / JMPIF"): `IF` and `WHILE` take Jump if's condition (`WHILE a > 0`) and open a block that `END` closes; blocks nest.
  They are the keys now; Jump (and labels) stay, Jump if has no key but still reads and runs from the Text tab, so old
  programs and text users still work.
- **Drill, no scan** (Dec 18, the user: "I like drill instead of scan"): the prototype had SCAN (ice depth) and DRL
  (a rock type no level used). Now DRL is the one measurement and reads the ice depth; the rock type is gone. Air
  samples are for the real rover on Mars (Phase 2), not the yard; photos are in both (Dec 19).
- **A home test yard**: a building in the city, for practice while the real rover flies (about 3 real days to Mars). It
  opens 10 minutes after the city's first rover lifts off (Dec 19; see The building).
  Practice levels as in the prototype: several test maps a level, Send (5 s delay), Step, Stop, Reset, scores. **Solving a level
  unlocks its instructions for the city's real rover** (its firmware). The yard has a twin of the rover in its art.
- **The real rover on the real Mars map** (Phase 2): one map, so no tests to pass. FWD takes 2 real minutes a tile
  (a Mars tile is about 2.6 km), and some goals are far, so a long row of FWDs doesn't fit in its memory: it needs
  loops. Power by the real Mars day and night where it is. Bad failures (an empty battery at night, deep sand, driving
  blind into a rock) do damage that adds up; worn out, the rover is lost and the city can send another. Safe faults
  (a slope too steep, a rock ahead seen by LOOK) only stop the program. Every command (Land, a program, Stop) takes
  the real light time between the planets (4 to 24 minutes) to reach the rover; what it does then is seen on the
  Earth at once (one-way delay, Dec 18). The goals on Mars can be done in any order. Everyone sees the rovers and
  their tracks on the shared Mars map.
- **Three rewards** (Phase 3): a repair depot in the city whose robot crews rebuild the roads, rail and power lines a
  disaster knocked down; then zoned buildings too; and a claimed Mars base site, where the city's future Mars base
  goes. Clearing rubble alone was turned down: it solves no real problem.

## Phase 1: the machine, the yard, its levels

### The machine (`shared/src/rovervm.ts`)

One machine for the yard and, later, the real rover. It knows nothing of levels or of Mars: the ground comes through
an interface (`Ground`: what is at a tile, its ice, what the sun gives), and what a run is for (a flag, tiles
to drill) is checked by whoever runs it, after each step.

- `parse(text, kit)` and `programText`: one instruction a line (or split by `;`). A line that doesn't read, or uses an
  instruction or register outside the kit, is an error at that line. Programs are at most `MAX_LINES` (64) lines, and
  `MAX_TEXT` (8192) characters: room for any listing as `programText` writes it back.
- **Blocks**: an If whose condition fails goes on to its End; a While's goes on after its End. A While's End is the jump
  back: it checks the condition again and goes back to the line after the While while it holds (so a While loop costs
  what a Jump if loop does: the While once, then its lines and the End each time round). An If's End is a step of its
  own (Dec 19: so that the run is seen passing it, lit and logged as a While's End is), but for nothing. Costs: If and
  While 1 Wh and 0.1 s, as Jump if; a While's End 1 Wh and 0.1 s, as Jump; an If's End 0.1 s only: no power, and not a
  cycle. On Mars each If, While and End run is logged and lit, as every instruction is.
  **Ends don't count** towards a program's size, as labels don't, so a block is no bigger than the jump it replaces.
  An End with no block, or a block with no End, is an error on that line (`blocks()`); jumps into and out of blocks
  are fine (blocks keep no stack).
- **Functions** (Dec 19): `CALL @A` jumps to label A and remembers the line after it; `RET` goes back to the line after
  the latest Call. The return stack (`Machine.stack`) holds at most `MAX_STACK` (8): a ninth Call halts the run
  (`stack`). A Return with nothing to go back to ends the program as running past its last line does (`end`, for
  nothing). Each costs what a Jump does (1 Wh, 0.1 s) and counts towards a program's size as a Jump does. They come
  with labels (`kitHas`), and like Jump if they are in the text only: no key, but the listing shows them (a Call's arc
  to its label dashed, with a head at both ends). The stack is part of the machine, which the server saves whole, so a
  rover's run on Mars goes on after a restart.
- **Comments** (Dec 19): `#` to the end of its line (a `;` in it is the comment's). A comment is a line of its own in
  the program (`NOTE`, its text cleaned of control characters and cut to `MAX_NOTE`, 60); one written after an
  instruction (`FWD # go`) becomes a comment line after it. Comments cost nothing, take no time, are skipped when run,
  never logged, and don't count towards size or the rover's memory; they do count towards `MAX_LINES`. `programText`
  writes them back as `# text`, indented with their block. In the text only; the listing shows them as muted rows
  (their text as plain text, never read as words). Programs are never shown to other mayors (leaderboards send none),
  so a comment is only ever seen by its writer.
- `boot(start, regs, cap)` and `step(program, machine, ground)`: runs one instruction (labels and comments are skipped) and says
  what it did (`Event`: the line, the instruction, where from and to, the tile it read). Why a run stopped is an id
  (`end`, `power`, `edge`, `rock`, `sand`, `label`, `time`, `stack`, and the level's own), never a sentence: the words are copy.
- **Costs** (`SPEC`): power for each instruction as in the prototype (FWD and BCK 5 (10 before Dec 19), turns 3, LOOK 2, the rest 1; the battery 600 Wh since Dec 20, 300 before),
  DRL 15, and how long it takes on Mars (FWD 1.2 s, a turn 0.2 s (100x faster from Dec 19; Mars ticks each second while a rover is busy), LOOK 10 s, DRL 3 min, WAIT 10 min, the sums and jumps
  0.1 s, LABEL nothing). The yard goes by power alone.
- **A battery** (`P`, chosen now so Mars can use the same machine). Every run starts with the battery full; an
  instruction that costs more than is left stops the run (`power`). In the first nine levels the battery is the level's
  power and nothing charges it, which is the prototype's power limit. **`WAIT`** stands still for a while and the sun
  charges the battery (`Ground.sun`): in the yard a test's fixed amount, on Mars by the time of day there (nothing at
  night). A run has at most `MAX_CYCLES` steps (`time`), so a loop of WAITs ends.

That made 15 instructions and 8 registers; WAIT and P are the only ones the prototype didn't have. PIC, AIR and LAND came
with Phase 2, IF, WHILE and END on Dec 19.

### The levels (`shared/src/roveryard.ts`)

The prototype's nine, and two that get ready for Mars. Each has its tests (maps, starts and registers set), all of
which must pass; a level opens once the one before is solved. What a level adds is what its solution unlocks for the
city's rover.

| #   | Level       | Goal                                     | Adds        | Tests | Max |
| --- | ----------- | ---------------------------------------- | ----------- | ----: | --: |
| 1   | Forward     | drill the marked tile straight ahead     | FWD DRL     |     1 |   – |
| 2   | Turning     | a photo of the target from a marked tile | LFT RGT PIC |     1 |   – |
| 3   | Long drive  | the flag                                 | JMP, labels |     1 |   2 |
| 4   | Count       | drill the tile a ahead                   | DEC WHILE   |     3 |   5 |
| 5   | Survey line | drill every a-th tile                    | SET INC     |     3 |   8 |
| 6   | Boulders    | the flag past rocks and sand             | LOOK IF (L) |     3 |  14 |
| 7   | Coordinates | the flag at (a, b)                       | BCK (X Y)   |     3 |  40 |
| 8   | Base site   | drill a 4x4 square at (a, b)             | ADD SUB     |     3 |  40 |
| 9   | Shallow ice | drill the marks, end on the least ice    | (D)         |     3 |   – |
| 11  | Long haul   | drill a tile a east, b south, past rocks | –           |     3 |  26 |

- The levels are being redone one by one, from the first (Dec 19). **Forward** (1) and **Turning** (2) replaced Drive and
  Drill. A level's `id` is what its solves are kept by, and its number (`n`) is where it is in the list: a redone level
  gets a new id, never one used before, so solves of the old one don't carry over (Forward is 12, Turning 13; 1 and 2
  are gone, and solves kept of them count for nothing). Levels 3 to 11 keep their ids.
- **Forward** (1): Forward a few times on a clear row, then Drill. Drill brings DRL, but reading its depth (`D`) comes
  with **Shallow ice** (9): before that a drill only has to be in the right place. Drilling an unmarked tile stops the
  run.
- **Turning** (2): the marked tile is off the rover's row and the target (a black and white board on a post, standing
  in the way like a rock) is to its west, so it takes a turn to get there and another to face it. A photo (PIC, its
  Mars cost, 5 Wh) passes from the marked tile facing the target (goal `photo`, as the Mars photo goal's `facing`);
  one from anywhere else is just a photo.
- **Count** (4) teaches While (a counting loop), **Boulders** (6) If (round a rock), Dec 19; Count added Jump if
  before. A While or If unlocks End and Jump if (in the text) with it (`kitHas`), so a level solved with Jump if stays
  solved and its rover keeps running Jump if programs; the ids are the same. The reference solutions use blocks.
- **Shallow ice** (9): drill every marked tile, then end the program on the one with the shallowest ice: keep the
  least `D` and its `X`, and drive back.
- **Battery** (id 10, WAIT and `P`) was dropped Dec 21 (the user: "it has no bearing on the real mars site anymore"):
  since Dec 20 the rover waits and charges by itself on a line it has too little battery for. No level adds WAIT or `P`
  now, so no rover has them. Its solves keep their memory (`MEMORY_BY_LEVEL`).
- **Long haul** (11): everything at once, as on Mars: a target given as a distance, rocks and sand on the way to see
  with LOOK and go round. A full battery, no sun (the battery left it with Battery, Dec 21). It adds no instruction;
  solving it is the yard's last step.

**Two groups** (`levelGroups`, Dec 19), worked out from the levels, not listed: **Basic Movement**, the levels played
with only what every rover has (`ROVER_BASE`, no sensors), now Forward and Turning; and **Advanced Controls (optional)**, the rest,
each of which unlocks more for the real rover. A level that comes after an advanced one is advanced too (its kit holds
what came before).

Scores are as in the prototype: instructions, cycles (the slowest test) and power (the most a test used); the best of
each is kept. **Solving gives no science** (the prototype gave some; see the questions).

### What the server keeps

Per mayor, `PlayerRecord.roverYard` (`server/src/roveryard.ts`): for each level solved, its best scores and the program
that last solved it (at most `MAX_LINES` lines, so at most 11 short programs a mayor). With it, since Dec 19,
`roverYardSolves`: for each level the first solve and the best of each score, each with its program and time, and a
count (`keepSolve`). These are kept on the server only, for the leaderboards. It is the mayor's, as what they
have learnt: kept through a fresh start and an abandoned city, not handed to a monument. The firmware, the
instructions and registers the real rover may use, is worked out from it (`firmware`), never stored.

**Unlocks can't be faked**: the page sends a program it ran, and the server parses it with that level's kit, checks the
level is open and the program within the level's limit, and runs it on every test. Only then is it kept. A page can
send a few a minute at most (a token bucket per socket); each run is at most `MAX_CYCLES` steps a test.

### Protocol

- `{ t: 'roverYard' }`: the page asks for the mayor's yard (on opening the panel); answered `{ t: 'roverYard', yard }`
  with `yard.solved[level] = { size, cycles, power, program }`.
- `{ t: 'roverSolve', level, program }`: a solution. Answered with `roverYard` (to every page of the mayor) when it
  counts; a toast when it doesn't (`roverYard.notSolved`, which shouldn't happen from an honest page).
- `{ t: 'roverBoard', level }`: a level's leaderboard. Answered `{ t: 'roverBoard', level, board }` once the mayor has
  solved it, `{ t: 'roverBoard', level }` (no board) before.
- `{ t: 'roverRanks' }`: the mayor's best rank on each level solved; answered `{ t: 'roverRanks', ranks }`.

### Leaderboards (Dec 19)

The user: "lets add a leaderboard to each mars lander test run. You can see it once you complete each test". Each
level has one, which a mayor sees only once they have solved the level: the server answers nothing else
(`boardOf` in `server/src/roveryard.ts`). It has three lists, one for each score: fewest instructions, fewest cycles
and least power. Each list holds the top 10 (`BOARD_TOP`), with the mayor's name, city name, city colour, the score
and when it was reached, and the asker's own row, whether or not it is in the top 10. Of equal scores, the earlier is
ahead (a time not known counts as the earliest). Monuments are left out. Names and scores only: other mayors'
programs never leave the server.

The scores come from the solves kept since Dec 19 (`roverYardSolves`: the best solve of each score and when, kept
for this). A best from before then is in `roverYard` alone, so that one counts with the level's first solve as its time.
It is worked out on asking, over every mayor (a few hundred records; a page may ask a few times a second at most, a
token bucket per socket). Nothing is cached.

In the panel: a solved level's result shows its leaderboard under the scores, a tab a score, the mayor's own row
lit, and their own row under a gap if they are not in the top 10. It is asked for again after each solve, so a new
rank shows. In the overview each solved level has a chip with the mayor's best rank of its three scores. A click
on it shows that leaderboard in place of the list, on the score of that rank. Levels not solved have none.

### The sandbox and stored programs (Dec 20)

The user: "i want to add a sandbox mode to the rover yard. Fixed larger size and the user can place rocks and mud.
Users can store programs and give them names. Programs should be typical programming identifiers and not have spaces
in case we want to do something more with these later". Then: "rover sandbox might be a full-screen experience".

**The sandbox** (`shared/src/roversandbox.ts`, `client/src/roveryard.ts`): an entry after the levels in the yard's list,
open to every city with a yard. It fills the window: the map as large as whole pixels allow, the program beside it
(under it on a phone), the stored programs under the map. Escape or ← goes back to the list.

- The map is 24 × 16, on a fixed piece of the yard's ground (the crop at 16, 12). "Mud" is the yard's sand. Ice under
  it comes from a hash, the same under every map, so Drill and `D` work.
- Tools: Rock, Sand, Erase, Rover; a click or a drag paints. Rover puts the start down; a click on it again turns it.
  The map can't change while a program runs or is on its way; a change puts the rover back at its start.
- The kit and memory are the city's Mars rover's (`roverKit`, `roverMemory`): a program that runs here fits on Mars.
- The battery is `ROVER_CAP` (600 Wh), no sun: Wait does nothing. Send, Step, Stop and the speed are the levels'. No
  goal, no score, no leaderboard.
- One map a mayor, `PlayerRecord.roverSandbox`: `{ tiles, x, y, dir }`, the tiles a character each (`.` clear, `r`
  rock, `s` sand). Sent to the server 1.5 s after the last change and on leaving (`{ t: 'roverSandbox', map }`, no
  answer), checked in full (`sandboxMap`: every tile known, the rover on the map on clear ground); it comes back with
  `roverYard` as `yard.sandbox`.

**Stored programs** (`client/src/roverprograms.ts`): in the sandbox, in each level (Programs, by Text) and in the Mars
rover's panel (Programs, on the ground). Save under a name (again with a name taken: Replace, a second click), Load,
Rename, Delete (a second click). Loading one the kit there can't run shows it as text with its error.

- `PlayerRecord.roverPrograms`: at most `MAX_PROGRAMS` (50), each `{ name, text, at }`. The text is kept as it reads
  back (`programText`), at most `MAX_TEXT`; one that doesn't read (with any instruction) is refused.
- A name is an identifier, `^[A-Za-z_][A-Za-z0-9_]{0,31}$` (`PROGRAM_NAME`), checked by the page and by the server.
  Names are told apart case aside: saving `findIce` over `FindIce` replaces it.
- `{ t: 'roverPrograms' }` asks for them; `roverProgramSave { name, program }`, `roverProgramRename { name, to }` and
  `roverProgramDelete { name }` change them. Each is answered `{ t: 'roverPrograms', programs }` to every page of the
  mayor, or a toast why not (`roverYard.programs.why`). A token bucket per socket for these and the sandbox map.
- Both are the mayor's: kept through a fresh start, not handed to a monument.

### The building

`roveryard`, 5x3, $25,000, one per city, no power needed. It can be built once the world has the Mars rovers research
and **10 minutes after the city's first Mars rover lifted off** (Dec 19, the user: "the test site should be unlocked 10
minutes after the mars launcher takes off"), so the city practises while its rover flies (about 2 days 21 hours). Before
that there is no such tool. In the toolbar's Education group, by the observatory.

- **The rover milestone** (`ROVER_LAUNCH_MILESTONE`, `marsrover_launched`, discover.ts; the tool's `milestone`): the
  server keeps when the city's first rover lifted off (`PlayerRecord.roverLiftoffAt`, at launch: a launch that fails on
  its climb counts, as it lifted off) and, `YARD_AFTER_LAUNCH_MS` (10 min) later, gives the milestone on its tick
  (`launches.ts roverYards`, by the Moon's clock, so `devMoon` skips it too): `PlayerRecord.roverLaunched`, for good
  till a fresh start, and the mayor's news "You can build a Rover Test Yard now." Nobody else is told: they heard of
  the launch. It counts among the special milestones; its row in the Milestones panel ("Rover to Mars") shows once the
  rover mission is in the Launch panel, and says what it unlocks once reached.
- **Cities from before** (`grantOldRovers`, on load): a city with a yard, a rover that reached Mars (landed, parked or
  lost), or one on its way that lifted off before lift-offs were kept gets the milestone at once, with no news. A failed
  launch from before left no record, so such a city gets it 10 minutes after its next one. A built yard works whatever
  the milestone (its panel only asks that the city has one).
- `devSpace` with `marsrover` (a rover in orbit at once) counts as a lift-off long ago: the milestone comes on the next
  tick.
- The Research panel still names the Mars rover as what the research unlocks: the research's own name says as much, so
  it is no secret (missions.ts `techUnlocksFor`). The art (`art/prototype/mars/roveryard.py`): a field of red sand
  with a few rocks, a dune, a marked tile, a flag, cones at its corners and tracks, a small control shed with a dish in the
  oblique view, and the twin rover (the Mars rover's sprite, `art/prototype/mars/rover.py`: solar deck wings, six wheels, upright) on the field,
  driving a course (`client/src/yardrover.ts`) and stopping to drill on the marked tile and by the flag. No fence: it read as a footprint box.

Clicking the city's own yard with the query tool opens the **Rover Test Yard** panel (`client/src/roveryard.ts`), always
on the **overview** of the levels (Dec 19): the two groups, a row a level with its number, name, state (solved with its
best scores, open, or locked) and the icons of what it unlocks for the rover (Advanced) or practises (Basic); the next
level to solve is outlined, and under the list is what the city's rover can use by now ("Rover Forward, Turn left ...").
A click on a level opens it; a back arrow in the header goes back to the overview. A solved level shows its result
with a button back to the overview, never the next level by itself; there the level just solved and the one it opened
light up for a moment. A level is a dialog (`.panel.card`) with the prototype's page rebuilt inside it
(`client/src/roverpaint.ts`): the goal and limits, the tests as tabs, the map, the registers, the listing with its
arcs, the instruction keys, Send, Step, Stop (which resets) and the speed. Send is the Mars panel's (Dec 19, the user:
"add a 5 second delay to the test site too to get users familiar"): the program takes 5 s to reach the yard's rover,
shown in the Mars panel's status block (`client/src/linkstatus.ts`, both panels': "Program sent", "Reaches the rover
in" counting down, then "Program running" with the rows lighting up). The listing can be changed meanwhile, which
changes nothing sent (its rows light only while it is what runs); Send again waits till nothing is on its way, and
one sent while another runs takes over when it arrives. Step and Stop are at once: Step is the debugger (not while
something sent runs), Stop also cancels a program on its way. The speed button speeds up the run, never the 5 s. The
solve is checked and sent to the server as before, with the program that ran.
It looks like the Venus lander's panel: the keys are its job buttons (an icon,
`art/prototype/mars/roverops.py`, a plain name, the cost in Wh), the listing reads in words ("While `a` > 0", "Jump
to A if `a` > 0") with a coloured dot per kind of line, and power is in Wh throughout. The Text view keeps the assembly
(`WHILE a > 0` ... `END`, `JMPIF a > 0 @A`). Blocks in the listing (`client/src/roverlisting.ts`, the yard's and the
Mars panel's): each its own colour, its If or While row a header, the lines in it indented behind a bar in that colour,
its End a rule. The If and While keys add the block with its End (what is added next goes in it); taking out an If,
a While or an End takes out both and keeps what was in it; dragging or nudging an If or While moves its whole block,
an End moves alone, and a move that would leave a block open is refused (`client/src/roveredit.ts`). On a phone it fills the screen and the program goes under the map, its listing short enough that the map stays in
sight while it runs. Programs being written are kept in the
browser (`localStorage`), solved ones on the server. Other mayors' yards show their card only.

The maps are pieces of the game's own Mars (Deuteronilus Mensae, `client/src/rovercrop.ts`, baked from `data/world-mars`
by the prototype's build).

The highest level its mayor has solved is painted on the shed's roof (`client/src/yardnumber.ts`, the art's 3x5 digits),
for everyone looking at the city: it goes with the city's claims (`ClaimInfo.yardLevel`), sent again when it changes.
Each level solved keeps the time it was first solved (`YardBest.at`).

## Phase 2: the real rover (branch `mars-rover-mars`)

### Defaults, to confirm

The user hasn't answered the Phase 2 questions yet. It is built with these:

- **Memory**: 10 instructions with no yard level solved, more with each (MEMORY_BY_LEVEL): 12, 14, 16, 20, 24, 28, 30
  (Heading), then 40, 60, 70, 80 and 100 after the last (Dec 20, the user: room for a go-to routine and a whole
  survey; 32 to 50 before). Labels, Ends and comments are free; a listing has at most 200 lines with them (64 before). (Dec 19, the user: "lets make instruction count
  fully dependent on the level. starting with 10 instructions".)
- **One rover a city** at a time: on its way, waiting in orbit, or on the ground. A lost one can be followed by another.
- **No repair**. Worn out, a rover stops for good and its wreck stays on the map for everyone. Kept: the last 3 wrecks
  of each city, 100 in all (the oldest go first).
- **Rocks and sand** come from the Mars map's roughness and slopes and a hash of each tile, the same for everyone and
  for every restart: there to be found, never drawn. A slope too steep (over 500 m to the next tile) is a safe stop.
- **Damage adds up** (wear, 0 to 100; at 100 the rover is lost): driving into a rock it didn't LOOK at first 30, into
  sand 20, the battery empty at night 25 (once a night). Safe stops cost nothing: a rock LOOK saw, a slope, the poles,
  out of power, the end of the program.
- **Out of power, it goes on after a charge** (Dec 20, the user: "i feel this might be more fun"): too little battery
  for its line, the rover waits on that line (logged `CHARGE`, the panel says Charging), charges in the sun and runs
  it once it has enough. At night it can only wait, and an empty battery in the dark still costs 25 wear. The yard
  stays strict: there, out of power ends the run.
- **Time**: FWD and BCK 2 real minutes a tile; the other instructions as `SPEC`. Real time, not the server's mission pace.
- **Light time, commands only** (Dec 18, the user: "i only want there to be a command delay, not a result-viewing
  delay"): Land, a program and Stop reach the rover `planetKm('mars', now) / c` later (4 to 24 minutes). What it does
  is seen on the Earth as it happens (`seen` is its time): its moves, readings, goals, news, wear, loss and tracks.
  Rovers saved before keep working: their times are made seen-as-done on load.
- **Battery** (`P`): 200 full. WAIT charges up to 30 at noon, less as the sun is lower, nothing at night; a rover with
  no program charges the same way. At night its heaters take 10 an hour.
- **Photo and air sample**, `PIC` and `AIR`: every rover has them. PIC is in the yard too since Dec 19 (Turning). PIC 5
  power, 1 minute; AIR 10 power, 5 minutes. Neither reads a register.
- **A base kit** (Dec 18, the user: "Basic ones like forward, left, right and photo/air sample are the only ones truly
  required to finish the real job"): every rover runs `FWD LFT RGT DRL PIC AIR` without the yard (`ROVER_BASE`). DRL is
  in it because Shallow ice and Base site need it; the drill's depth shows in the log ("Ice 120 cm"), so `D` isn't
  needed to find the shallowest tile. Everything else (BCK, LOOK, WAIT, labels and jumps, If and While, SET ADD SUB INC DEC, and the
  registers X Y L D P) comes only from yard levels solved: more levels, shorter work. The panel shows the keys still
  locked, dimmed, with the level that unlocks each.
- **The mission**: `marsrover` at the spaceport, $3,000,000, once the mayor has found Mars and the world has the
  Mars rovers research; no Mars probe needed (Dec 22). About 3 days on the way (`flightMsAt`, as the Mars probe). It waits in orbit round Mars till its
  mayor picks where it lands on the Mars map: a clear tile, not by the poles, and not a dead end (below). Mars' flat
  map opens for its city then.
- **No hibernation** (Dec 18, the user): a flat battery at night keeps costing wear; polar night stays fatal. A bad
  site is a harder survey, not a broken one.
- **Dead ends refused** (Dec 18): Land checks that the rover can drive to every goal. A flood fill from the landing
  tile over drivable tiles (a step over 500 m, `steep`, and the pole rows are walls; rocks and sand are hazards, not
  walls) within `REACH_R` (96 tiles: the farthest goal and its margin) gives the tiles in reach
  (`marsground.ts reachable`); every goal, and the photo's hill, is placed only on those (other bearings, up to a
  quarter turn, are tried first). If one doesn't fit, the site is refused (`cant.notThere`). The heights are read once
  into a 193x193 grid: about 0.4 ms a fill, 0.5 ms a whole check on average and 12 ms at most (real Mars map), so
  the panel checks every pick at once and the server checks again. Rovers already landed keep their goals.
- **The landing is the first delayed command** (Dec 18): Land is a one-line program. It takes the light time to
  reach Mars, then the 30 s descent plays, seen live; the rover is on the map, and its battery counts, from touchdown.
  Day or night at the site is judged for when it lands.
- **Its way down from orbit, in space** (Dec 19): the rover's flight stays in orbit, with its landing
  (`FlightInfo.marsLand`), till touchdown. Its last 15 s before the map's landing (`MARS_ENTRY_MS`,
  shared/src/marsentry.ts) the space view shows it come down, as a Venus lander's drop: it turns round and fires the
  cruise stage's thrusters, lets go of the cruise stage (which drifts off, tumbling, and fades), the aeroshell turns
  heat shield first and goes into the air glowing, slows, opens its parachute, and the camera that follows it hands
  over to the Mars map's landing as that starts. Nothing is caught up for anyone not watching. The 20 s heads-up's
  Watch follows it there when space is open to the player (else the map, as before).
- **Survey reports, and another survey** (Dec 18): each landing has a report, kept by its city (the last 10,
  `SurveyReport`, saved): the site and its latitude, the shallowest ice drilled, the base site's ice on average once
  all drilled, the hours of daylight over the last sol and the longest night seen, the rocks and sand of the area
  surveyed (the box round the landing and its goals), the photo (when, and the hill's height above where it was
  taken), and the air samples that counted for the air goal, one row each (pressure from the height with Mars' 11.1 km scale height, 610 Pa at the
  datum; temperature from the sun and the latitude; dust; each varies a little by place and sol, `marsground.ts
  airAt`). Facts only, no verdicts. Once a rover has done all its goals its survey is complete: it parks where it is
  for good (drawn as a rover, not a wreck, with its tracks; the last 3 a city, 100 in all), the news opens the
  report. One survey a city (Dec 20): once complete, no more survey rovers; a rover lost before its survey was
  complete can still be replaced. The site it claimed is the city's first Mars plot, and its cargo rockets open
  (docs/mars-colony.md, stage 3). With the base's first cargo down, the parked survey rover joins the base as Rover 1.

### Goals (proposed)

Each landing has its goals, picked from the landing tile (the same spot gives the same goals), in any order. Only the
rover's own city sees them, on the Mars map and in its panel. Each is done once a city, and stays done for its next
rover; the city keeps when (`done`), for Phase 3 to hook in. Distances are tiles from the landing (a tile is 2.6 km),
each a different way; except the base site none is in reach of 24 FWDs, and every one past a battery's worth (20 FWDs),
so each takes a loop that waits for power.

| Goal         | What                                                 | Where       | Reward (Phase 3, to confirm)                             |
| ------------ | ---------------------------------------------------- | ----------- | -------------------------------------------------------- |
| Base site    | drill all 25 tiles of a marked 5x5 site, all clear   | the landing | the base site claimed; depot crews rebuild zones (built) |
| Crater rim   | PIC on a marked rim tile, facing the crater's middle | 20–63 tiles | the repair depot (built)                                 |
| Old riverbed | DRL on a marked tile where a dry channel ends        | 20–63 tiles | the repair depot (built)                                 |
| Heat shield  | PIC from a tile beside it, facing it                 | 40–80 tiles | the repair depot (built)                                 |
| Photo        | PIC on a marked tile, facing the marked hill         | 20–30 tiles | a picture in the city (to decide)                        |
| Air          | air samples from 3 places, each 15 tiles apart       | anywhere    | (to decide)                                              |

- **The base site is chosen at landing** (Dec 19, the user: "the base site should probably be in the plot that the user
  clicked on for landing because it's kind of like picking the first plot"): the 5x5 site (4x4 before Dec 22) is the clear 5x5 within reach
  nearest the landing tile, one with the landing tile in it if there is one, else one at most 3 tiles off
  (`SITE_NEAR`, `baseSiteAt`); with none, no landing there ("It can't land there"), as for a dead end. Picking a spot
  in orbit shows that plot (white dashes) round the landing target. The Mars base and colony (docs/mars-colony.md) stand
  on it, so picking where to land is picking where the base goes. About 12% of the landable tiles of the real map have
  no room for a base. Rovers landed before keep their site where it was.
- **A drive with a reason** (Dec 19, the user: "i don't like 'long drive' can we think of another more specific goal";
  then "i like 2 and 3 if they are within a reasonable range. if neither are do 1"): the long drive (`far`, a flag
  60–80 tiles off) is gone for new landings. In its place a site gets the **crater rim** if a crater's rim is in range,
  the **old riverbed** if a channel's end is, either or both; with neither, the **heat shield**. Range: 20 to 90 tiles
  straight from the landing (`GOAL_FAR`): from 20, as near as the photo's place and never in the base site's ground,
  to 90, inside the reach followed (`REACH_R`, 96, so nothing is placed that the dead-end check hasn't seen); at 5 Wh a
  FWD and a 300 Wh battery (Dec 19) 90 tiles is 450 Wh, a battery and a half and the WAITs between, a little more than
  the long drive's 60–80 tiles, and under two minutes of driving (1.2 s a tile). Picked when FWD was 10 Wh and the
  battery 200: 900 Wh, four to five batteries.
  - **Crater rim**: the IAU's named craters (`data/world-mars/places.json`, `marsPlaces`: its 4th field is the size
    weighted by kind, a crater's diameter² x 20) at least 2.5 tiles round, else bowls found in the heights (round dips,
    below), named after the named crater they are in. The rim is the highest tile 0.6 to 1.4 radii out along a few dozen
    ways from the middle (wider east-west away from the equator, as tiles are narrower there), 150 m over the floor (the
    lowest tile within 0.4 radii); the nearest such tile in range, in reach and clear. The goal: PIC there facing the
    middle (`facing`, the larger way). Its row: "Rim of Gusev" or "Crater rim"; its marker the photo's blue flag with
    dots a few tiles in towards the middle. The report: the crater's name, the rim's height over the floor.
  - **Old riverbed**: channels found in the heights: a dip is a tile 150 m lower than the highest ground 2 to 6 tiles
    from it on both sides, one way across at least; dips joined up that are long (30 tiles end to end, at least 8 times
    as long as wide, at most 10 wide), deep (250 m on average) and run downhill (the lowest tile 300 m under the highest,
    the two half its length apart) are a channel; not the ring of a named crater, and not past 65° (the caps' layered
    troughs). "Downhill to where it ends" at 2.6 km a tile: its lowest tile is its end, and where the channel runs on out
    of range the goal is the lowest of its tiles in range, in reach and clear. Named after a named valley whose middle it
    passes within 4 tiles of (few are: most valleys' middles are far off); named ones first, then the longest. The goal:
    DRL there. Its row: the valley's name or "Old riverbed"; its marker a taped tile with a drill mark (a hole once
    done). The report: its name, the ice drilled there.
  - **Heat shield**: every landing drops its heat shield, needed or not: under the packed lander, it lets go 4 s into
    the landing (`SHIELD_DROP_MS`) and streaks off to its spot over 5 s (`SHIELD_FALL_MS`), throwing up dust there; then
    it lies there on everyone's map (art `art/prototype/mars/heatshield.py`, upright), kept as wrecks are (the last 3 a
    city, 100 in all). Its spot: 40–80 tiles off the way the long drive's flag was, a clear tile in reach with a clear
    one in reach beside it (`heatShieldAt`); a landing with no such spot is refused, so whether a site can land doesn't
    depend on the names. Only with no rim and no riverbed is it a goal: PIC from a tile beside it, facing it. Its marker:
    blue corners round it. The report: how far it fell (km).
  - On the real map (5,000 random landable tiles, the 88% with room for a base): a rim only 67%, a rim and a riverbed 14%, a riverbed only under 1%,
    the heat shield 19%; the rim named 43%, the riverbed named 1.6%. A landing's goals take about 2 ms (the server, at
    Land; up to ~10 ms); the panel's check on every pick skips the rim and the riverbed (0.5 ms, as before).
  - **Rovers landed before** keep their long drive: the flag, its row "Long drive" ("Reach the flag"), driven onto.

- **Air samples from places apart** (Dec 19, the user): the goal was one sample by day and one at night, but that could
  mean a long wait for night. Now it is 3 samples (`AIR_SAMPLES`), each counted only if taken at least 15 tiles
  (`AIR_APART`, straight, x wrapping) from every one counted before; day or night doesn't matter. No map marker and no
  hint where: the panel shows the count ("Air · 1 of 3"), and a sample too close still logs its readings, with "too
  close to an earlier sample" next to them, no distance given. The rover keeps where its counted samples were
  (`GoalProgress.air`, at most 3). Rovers saved before were counted again on load from their log, the oldest first;
  `air` stayed done only if 3 counted (parked and lost rovers' goals kept as they were).

### How it is built

- **The ground** (`shared/src/marsground.ts`): from a height lookup (the Mars elevation, metres) the rocks, sand, steep
  slopes and ice of any tile, the sun a WAIT gets there at a time, and the goals of a landing. Ice by latitude: a few
  tens of cm near the poles, a metre or two in the mid-latitudes, many metres at the equator.
- **Server runner** (`server/src/marsrovers.ts`, `marsrovers.json`): per city its rover (place, heading, battery,
  wear, the machine and its program, when the next instruction is due, what is on its way up), its goals and log, and
  the wrecks. The tick runs each rover's instructions as their times come; a restart catches up from the saved times.
- **The landing** (`ROVER_LANDING_MS`, 30 s; `client/src/marslanding.ts`, art `art/prototype/mars/landing.py`): as
  Spirit and Opportunity, a parachute, the lander let down on its bridle, the airbags, the backshell's rockets, the
  ball dropped, bouncing three times with dust, the bags let down, the petals open and the rover on them. The rover is
  on the ground, and its battery and programs count, only after; everyone watching sees it as it happens
  (`MarsRoverInfo.landed`, pages told 10 s early so they show it from its start).
- **Log and tracks**: the last 200 things it did (moves, turns, looks, drills, photos, samples with their readings,
  stops); its last 300 tiles of tracks.
- **The panel** (`client/src/marspanel.ts`, its model `client/src/marsprogram.ts`): one panel for every stage. In
  orbit it is the program panel with a kit of one instruction, Land (`ORBIT_KIT`, its icon a parachute): picking a
  tile on the map puts one Land line (X · Y) in the listing, picking again replaces it; under it day or night there
  when it would land, or that it can't land there (Send stays off). The same Send sends it. On the ground the same
  panel gains the rover's state, its goals, its instructions, Stop and the log. One status block for whatever command
  is in flight (Land, a program, Stop): what was sent ("Landing command sent", "Program sent", "Stop sent"), the leg
  ("Reaches Mars in", then "Touchdown in" or "Running for") with a big clock, and a bar notched where it reaches Mars;
  the running line lights up (Land during the descent). 20 s before a command reaches Mars, if the player isn't
  watching the spot (another world, the globe, scrolled away, the panel folded), a toast whose button (or a click on
  it) flies the map there; a hidden tab gets the notification the player already allowed. The reports under it all,
  a column a site; a dev build has +1, +10 and +120 min and "goals done" buttons.
  On the map, the drill goals are taped areas with a mark on each tile (a hole once drilled), the photo's place a
  blue flag with dots to its hill, the rim's a blue flag with dots in towards the crater's middle, the riverbed's end
  a taped tile, the heat shield blue corners round it.
- **Messages**: `marsRover` (my rover: as seen from the Earth, its program, log and goals), `marsRovers` (everyone's
  rovers, tracks and wrecks, for the map), `roverUplink` (a program), `roverStop`, `roverLand` (the landing tile).

## Phase 3: the rewards (branch `mars-phase3`)

1. **A Mars base site** (built first): a claimed plot on Mars, shown on the map, where the city's Mars base goes later.
2. **Repair depot**: a building whose robot crews drive out after a disaster and lay again the roads, rail and power
   lines it knocked down, one tile at a time, for their price.
3. Its crews then also rebuild **zoned buildings** that burned or fell.

Each shows in the city (the depot, its crews at work) as every reward from space must.

### The claimed base site (Dec 19)

Built with these defaults, to confirm:

- **The first base site drilled is claimed by itself**: when a city's rover drills the last of its base site (5x5; 4x4 before Dec 22) (goal
  `site`), and the city has no claim yet, that site is its claim (`MarsRovers.autoClaim`). The mayor hears "Your Mars
  base site is claimed."; everyone else "<city> has claimed a base site on Mars." One claim a city (one colony a city,
  docs/mars-colony.md).
- **Moving it**: a later rover's site isn't claimed by itself. The report has a **Base** row: "Claimed" under the
  claimed site, a **Claim** button under every other site whose base site was drilled (`{ t: 'marsClaim', id }`, the
  report's id), "Too close" where it can't be. The claim can be moved as often as the mayor likes, till a Mars base
  stands on it (stage 3 will lock it; there is no base yet).
- **Room round each**: claimed sites of different cities are at least `CLAIM_APART` (30 tiles, 78 km, between their
  middles) apart, room for a colony's domes (up to 19x19) and what goes between them. A site too near another city's
  claim isn't claimed by itself and can't be claimed; landing there is still allowed (the survey is still worth doing).
- **Its qualities** are the survey's numbers for that site, kept in its report: where, its latitude, the ice under the
  base site (average of its 16 drills, cm), the daylight over a sol and the longest night the rover saw
  (`MarsRovers.siteOf`, for the base to come). Not shown as a verdict anywhere: the report's columns side by side.
  The claimed report is never dropped from the city's last 10.
- **On everyone's Mars map** (`{ t: 'marsSites', sites }`, `MarsSite`, sent to those watching Mars when it changes):
  close up a rope in the city's colour round the 4x4 plot, a white stake with a head in that colour at each corner, and
  the city's flag by the north-east stake; far out, the plot's outline in the colour. A click on it shows a card
  ("<city>'s base site", where); the mayor's own opens the report. Names and colours are the city's as they are now.
- **Cities from before** (their site drilled before claims): on load, their first site drilled is claimed, if it can be.
- A city that ends (abandoned, a fresh start) loses its claim with its Mars records (`cityEnded`).

### The repair depot and its crews (Dec 19)

Built with these defaults, to confirm:

- **Unlocked by the rover's survey**: the survey complete (Dec 22; till then any one of the far goals: crater rim,
  old riverbed, heat shield, or the old rovers' long drive `far`, and the cities that had it so keep it) gives the city
  the milestone "Rover drive" (`DEPOT_MILESTONE`, `marsdepot`), which unlocks the **Repair Depot**; news "You can build
  a Repair Depot now.". Before that there is no word of it (no toolbar button, no milestone row), as for the
  helicopter base. It stays the city's (`PlayerRecord.marsDepot`; its goals in `marsDone`, from `MarsRovers.doneOf`),
  till a fresh start. It counts in the milestones' share like the
  other space milestones (one more, so a city at 100% drops a little till it has it).
- **Zones with the base site**: once the city's rover has drilled all of its base site too, the crews rebuild zones as
  well; news "Repair crews rebuild zones now.". (Dec 20: the shallow ice goal, drill the shallowest tile of a 3x3
  patch, was scrapped, as drilling all 9 always found it: no landing has it now, a working rover's is dropped as it
  loads, and a city that did it keeps its zones.)
- **The building**: 4x4, $250,000, $6,250 a year upkeep (its own budget line), needs power, at most 4 a city (`DEPOTS_MAX`), next to
  the fire helicopter base in the toolbar. Art: `art/prototype/mars/depot.py` (`depot.png`, two night frames, oblique
  skew 1): a hall with two open bay doors, a yellow and black roof band, a yard with two marked bays, rails, a cable
  drum and slabs.
- **Its crews**: two a depot (`CREWS_A_DEPOT`), small upright yellow robots on tracks (`crew.png`, 11x9, east and
  west, driving and working). Parked in their bays while home. What is to be
  rebuilt, anywhere in the city (Dec 22; before, within 64 tiles of the depot), goes to the free crew that can drive
  there soonest, whichever depot it is of: fewer depots, longer drives. Power lines first, then
  roads and rail, then zones (`repairOrder`, the user's order Dec 19), and nothing within 3 tiles of a fire
  (`CREW_FIRE_CLEAR`) till it is out; drives there tile by tile (a road tile 0.4 s,
  open ground 0.9 s: they keep to the roads), works there (4 s for a line, 10 s for a zone; done at the next
  simulation step after), lays it again, then the next, or home. Everyone sees the same drive: the server sends each
  leg as it starts (`{ t: 'crews', legs }`), the client plays it from the clock (`crewNow`).
- **What they rebuild**: what a disaster (earthquake, tornado, storm, flood, blizzard, fallout) or a fire destroyed in
  a city with a depot, written down as it goes: road, rail and power line tiles (a level crossing is both; a road with bike lanes is laid again with them), and zones
  (residential, commercial, industrial; placed again as an empty zone of that kind, which grows back as any does).
  Not bridges or lines over water, not custom buildings, not what the mayor bulldozed.
- **Each tile for its price**, as the mayor would pay (the tool's cost and clearing the rubble), from the city's funds.
  A city that can't pay keeps its list; its crews stay home while its funds are at 0.
- **Waiting and forgetting**: a tile still burning, flooded or under fallout waits; one the mayor built something else
  on is forgotten. An unpowered depot's crews stay home.
- **Bounds** (the server runs for months): at most 500 records a city (the oldest go first), 2 crews a depot and 4
  depots a city, one search a crew a step over the box round the city's plots only; what no
  free crew can drive to (across water without a bridge) is tried again a minute later. A city without a depot has
  nothing written down; one that loses its last depot loses its list. The list is saved (`depots.json`), the crews
  aren't (they are home after a restart).
- **Drawing**: zoomed in only (12 device px a tile or more), only those in view, one sprite a crew plus a few spark
  pixels while it works; nothing is made per frame. It redraws every frame only while a crew is driving in view.

1. Should solving yard levels give science, as the prototype did (20,000 to 120,000 a level)? Left out for now.
2. The yard's progress is the mayor's and survives a fresh start. Or should it go with the city, as the fire level does?
3. The yard's price ($25,000), and should it need power (and its panel not open without)?
4. Hidden until the city has found Mars. Or open to every city once the research is in, as a way into space?
5. Phase 2: memory. Decided Dec 19: 10, growing with each yard level to 50.
6. Phase 2: how much wear each failure costs, and can a worn rover be repaired? Decided Dec 19: as above; no repair.
7. Phase 2: where rocks and sand come from on the Mars map: its roughness alone, or a hash on top so they're there to
   find? Decided Dec 19: both.
8. Phase 2: which goals on Mars, how far apart, and which reward each brings. (Proposed above.) The rim and riverbed:
   decided Dec 19: 20–90 tiles is right; a site with both gets one, the riverbed (the rarer); the heat shield always
   lies on the map, a goal or not. Still open: the riverbed's channels are found in the heights and some are troughs
   that aren't riverbeds; most aren't named.
9. Phase 2: does a lost rover stay on the map for everyone, and for how long? Decided Dec 19: every wreck stays
   (`WRECKS_MAX` 300 in all, the oldest going); parked rovers, which carry their tracks, stay 3 a city, 100 in all.
10. Phase 2: can a city have more than one rover at once? Decided Dec 19: one until the city has a Mars base, then a
    few at once (about 3), with the base (stage 3, docs/mars-colony.md). The base stage opens only once a city's rover
    has done every goal of its site.
11. Phase 2: photos and air samples: their instructions, what they cost, and what each one is for. Decided Dec 19: the
    first photo and the first air samples bring science, 100,000 each (`MARS_GOAL_SCIENCE`). (Default: PIC and AIR,
    above; the air goal is 3 samples 15 tiles apart since Dec 19, not day and night: is 15 tiles and 3 places right?)
12. Phase 3: make the landing site matter. Partly settled Dec 18: a wrong pick is an inconvenience, not the end
    (dead ends are refused, no hibernation, and a finished survey can be followed by another rover at another site),
    and each site's report gives its numbers side by side (ice, sun, nights, ground, air). Dec 19: the claimed base
    site keeps its numbers (`siteOf`) for the Mars base. Still open, with the Mars base work (docs/mars-colony.md): how
    they count. Proposal: the ice mine's yield follows the site's ice depth, solar its daylight, the batteries or fuel
    cells its longest night: shallow ice far north is worth more but harder to reach, with less sun and longer nights.
13. Phase 3: the claim: claimed by itself the first time, then moved by the mayor (default), or always the mayor's pick?
    `CLAIM_APART` 30 tiles: enough room, too much? Should Land refuse a spot whose base site is too near another city's
    claim (default: no, the survey still counts)?
14. Phase 3: the depot: which goal unlocks it (default: any of rim, riverbed, heat shield), and the ice for zones?
    Its price ($15,000), upkeep ($300 a year), 4 a city, 2 crews, 64 tiles of reach (128x128, set by the user Dec 19)? Should it count towards the
    milestones' share? Crews don't rebuild service or custom buildings (decided Dec 19). The photo and the air
    samples still bring nothing.
