# Moon survival

Status: design, not built.

## Goal

Today a Moon base is a monument you build by hand: modules land, the mayor places them, and nothing happens after
that (the Moon's world runs in outpost mode, with no simulation). This turns the base into a resource management
survival game:

- **A crew lives there.** It breathes, drinks and eats, and staffs the modules that keep it alive.
- **The real lunar night is the threat.** Fourteen and three-quarter days of dark, on the real clock. Solar power stops
  and the base lives on what it stored during the day.
- **Earth is the lifeline.** The home city pays for landers that bring crew and cargo; landers parked on the base's
  pads are its lifeboats.
- **Failure is real but fair.** When something runs out, the crew evacuates if there are seats. If there aren't, it
  has 48 hours for a rescue, from anyone. After that the crew is lost.

## Decided

Decided Dec 11 2026.

1. **Real time.** The Moon's day and night follow the real sun (`sun.ts`: `lunarSurface`): about 354 h of light, then
   354 h of dark, at the base's own longitude. Flights keep their 10x speed (8 h launch to touchdown).
2. **Power is solar plus fuel cells only** (below). No batteries; the reactor comes later, without meltdowns.
3. **Resupply is limited by cost and landing pads.** No cap on launches or tonnes (`MAX_LAUNCHES`,
   `BASE_PAYLOAD_MAX` go). Each pad holds one lander; a launch reserves a free pad, so a base can have one lander on
   the way per free pad. With every pad taken no lander can fly (Dec 14): the mayor places another pad, scraps a
   lander (Dec 16) or flies one home. Only a base with no pad and no lander may get one bare beside it (decision 18).
4. **Landers stay on their pads** and are the base's lifeboats. A parked lander blocks its pad until it flies home or is scrapped. Flying home is a real flight, seen in space: off the Moon, two lunar orbits, the coast home, then straight into the atmosphere to splash down at sea (the path: rockets.md, Flight paths) (about 7.8 h at 10×). No risk on the way home; the lander is used up. The crew is safe from liftoff, and the mayor hears when they splash down (Dec 12).
5. **The first lander lands bare,** on the plot its mayor picks, with no pad under it, and safely. It must bring
   crew (Dec 12: a base with none never starts); a pad is up to its mayor.
6. **A lander seats 4 crew.** Each weighs 100 kg of its 30 t (Dec 15; they were free before).
7. **A habitat houses up to 10 crew.**
8. **Some modules need staff** to run (below); solar arrays, pads and the like run unattended.
9. **When a resource runs out, the crew evacuates** on the parked landers. If there are fewer seats than crew, the
   landers leave full and the rest wait.
10. **The ones left wait 48 hours** on emergency reserves. A rescue lander landing in time saves them; if none does,
    they're lost.
11. **Anyone can rescue:** any city with a spaceport can launch a lander to another city's stranded base, with supplies
    or empty (Dec 22).
12. **A lost crew leaves the base in standby.** A memorial plaque goes up and the city takes a hit (news, a short
    happiness drop), but the modules stay and a new crew can be flown in.
13. **An abandoned city's crew comes home** automatically, with no lander needed, and the base becomes a monument as
    today. No one is lost because a player quit.
14. **Ice everywhere, nights everywhere.** Every plot has ice to mine and the same day/night cycle (by longitude):
    the landing site doesn't change the rules. (Dec 14: but a base has to find its ice first, with its rover: "Ice
    and the rover", below.)
15. **The payoff is science:** a staffed research lab adds to the world's research pool, and to its city's science.
    Exports and tourism come later.
16. **The Moon is reset** when this goes live: all bases and landers are cleared. ~~Earned Moon base milestones and
    built Moon rock museums stay.~~ Landers in flight then are removed and their launch refunded. (Dec 14: every
    launch a base had is refunded, landed or not; and the milestone goes too, every Moon rock museum becoming a
    park: "The Moon reset", below.)

Decided later on Dec 11:

17. **The fuel cell plant is 3×2.**
18. **A lander may land bare** when the base has no pad and no lander, parked or on its way (Dec 14; before, any
    lander could when no pad was free), but 1 in 4 crash: lander, cargo, crew aboard and launch money lost. With
    pads all taken, or no pad but a lander there, the launch is refused: place a pad (pack one if there is none),
    scrap a lander or fly one home.
19. **Moon landers are limited by pads only.** The rockets doc's one launch in flight per city stays for satellites and
    orbiters.
20. **Crew is free:** no wage, not taken from the city. The launch and the Moon's resources are the only cost.
21. **Warnings:** in the game (news, a badge on the Moon button) and by web push (browser, and the Android app).
22. **The Moon base milestone** is won by keeping a base working for a whole day/night cycle (29.5 days): crewed all
    the way, with no evacuation and no emergency. The old core-module rule goes.
23. **Parked landers can hop to another city's base on the Moon** while its crew is stranded (Dec 22; before, to any base):
    to a free pad, or bare (with decision 18's risk). It doesn't come back.

## Resources

Four stocks per base, worked out from rates between events (below), so a base costs almost nothing to simulate.

| Resource | Made by                                     | Used by                                  |
| -------- | ------------------------------------------- | ---------------------------------------- |
| Power    | solar arrays (day), fuel cell plant (night) | every module that is on                  |
| Water    | ice mine; fuel cells give it back at night  | crew; hydroponics; split by day for fuel |
| Oxygen   | the fuel cell plant's splitting, by day     | crew; the fuel cells at night            |
| Food     | hydroponics bays; crates from Earth         | crew                                     |

**Power grids (Dec 13).** Power is explicit, as on the Earth: modules that touch share power, and power cable (the
Earth's power line, laid on the Moon with the same tool) links modules that don't. Each grid balances its own power:
its solar arrays and fuel cell plants feed only the modules on it; the stores (water, oxygen, hydrogen, food) stay the
whole base's. A module on a grid with nothing that makes power shows the Earth's no-power bolt. Cable is cargo: 50 kg
a tile, packed in tens (the starter base brings 10); taken up, it goes back to the cargo.

**Building before the power (Dec 14).** As on the Earth, any module can be placed anywhere on the plot, power or not,
and anything can be taken up, the cable a habitat's power runs through too. What has no power just doesn't work: a
toast says so when it's placed ("Not powered yet. Link it to a solar array or fuel cell plant with a power line") or
cut off ("2 modules have no power now..."), the map shows the bolt, and the Base panel and corner box count the
modules without power. A habitat with no power houses no one: it's as if it were still in the cargo, and the crew
stays in the lander, as when it lands before anything is placed (and can't work: Habitats, below). (Before, a habitat
placed where nothing powered it was refused, and so was taking up cable or a module it drew power through: one
habitat in the dark was the power running out for the whole base.)

**Workers (Dec 13).** The mayor puts each crew member to work; nothing that needs workers runs without them, and new
crew arrive with no work (crew still on their way get none till they land, Dec 17: the mayor comes back to give it). Never more jobs than workers: with everyone at work, the + in a module's dialog
stays clickable but says at once "Everyone has a job: take someone off another module first" (an error toast, as the
server's refusal), and the server refuses it the same way (`cantHire` in lunarlife.ts, for both); taking a
worker off always works. The dialog has no free-crew line (Dec 14: not needed). The hydroponics bay and lab take 1 to 3
workers, the ice mine 1 to 3 and the helium 3 mine 3 to 9 (below, The mines), and their output and power both scale with them; the
fuel cell plant takes one (the control centre took one too, till it was disabled Dec 14, below). No
ready-made loads in the launch panel: working out a base that lasts is the game. Checked by simulation: no single
30 t launch makes a base that lasts three lunar days (a lander seats 4, too few to run power, water and food); two
launches with 6 crew can (one fuel cell plant, two ice miners, three farmers, hydroponics off at night, five solar
arrays). With one miner, at 50 kg a day (Dec 16), the tanks run dry on day 24, the crew sits out the night in the
landers, and the oxygen runs out on day 58, unless the base starts with about a tonne of water; with three, only two are left to farm, and the food
runs out on day 55. The smallest base that keeps itself going for good with no more flights is also two launches
(about 47 t, all standing by sunrise, the ice found, 200 kg each of water, oxygen and food): 4 crew, one at the
plant, one at the ice mine, two farming by day, four solar arrays. Its crew spends part of the first night in the
landers. Three crew can too (one farmer, day and night), but live in the lander for the end of every night.

**The mines (Dec 14, later).** The ice mine "looked weird" at 3×3, and a mine is a big thing: both mines are now 5×5,
a dig and its plant, run by a shift.

- **Footprint 5×5** for the ice mine (a pit dug in benches, an excavator, a feed hopper and conveyor to the plant that
  bakes the water out of the regolith, a tailings heap, two water tanks) and the helium 3 mine (a field scraped in
  strips, a bucket-wheel digger, a conveyor, the kiln, a gas separator, radiators, gas spheres). The helium 3 mine
  has since grown to 8×8 (below).
- **Staff:** the ice mine takes 1 to 3 again (Dec 14, later still: one miner runs it), the helium 3 mine 3 to 9.
  The helium 3 mine runs with a shift of at least 3 (`ModuleDef.minWorkers`, `moduleMinWorkers`); with 1 or 2
  it stops, and says "Needs 3 workers to run: 2 assigned" (its state is `unstaffed`, so the map chip, the dialog and the
  Base panel agree). The mayor can still give it 1 or 2 (the stepper goes one at a time): they wait there, given work,
  not free. The dialog shows 9 seats, three to a row, the top row marked as the shift it needs.
- **Output and power stay per worker:** 50 kg of water (100 until Dec 16) and 5 kW, or 0.5 kg of helium 3 and 8 kW, a worker. An ice mine's
  3 dig 150 kg of water a day for 15 kW; a helium 3 mine's 9 dig 4.5 kg a day for 72 kW, and need 8 solar arrays of
  their own. Both run at night too unless switched off (Dec 22).
- **Weight:** the ice mine is 12 t (it was 7 t at 3×3): nearly three times the ground, but most of the extra is pit,
  not machinery, so not three times the plant; one excavator and a bigger oven. It still fits on a lander (30 t) with
  18 t to spare, and it can't come on the first one anyway (it waits for ice). The helium 3 mine stays 20 t (its kiln
  and gas plant were always the heavy part).
- **The helium 3 store** is 25 kg for the whole base, however many mines (`HE3_STORE_KG`, Dec 14; it was 150 kg a
  mine): a full shift fills it in under a week of sun, so the landers home have to keep coming.
- **Crew short:** who works goes down `STAFF_ORDER` as before, but a mine that would get fewer than 3 gets none, and
  those crew go on to the next module (`workersAt`): a mine stops rather than runs on 2, and food or research doesn't
  stand idle for it. When crew leave the base for good (`fitWorkers`, the least needed first), a mine they'd leave
  with fewer than 3 loses its whole shift: those freed are free crew, for the mayor to put elsewhere.
- **Old saves:** a save lists its buildings without sizes; a resized kind (`CustomDef.oldSizes`, oldest first) read
  from one is its first old size (server/src/buildings.ts), and saves since give the mines' sizes. At boot
  (`growOldModules`) each mine smaller than its kind is now is taken up and placed again at its new size by the build
  rules, over its old ground: at its old top-left corner if it fits (its switches and workers stay), else centred on
  it or any other footprint over it (they move with it). If none fits (a neighbour in the way), it goes back into its
  base's stock, to be placed again, and its workers are freed. The Moon's save is flushed straight after, with the
  bases'.

**The helium 3 mine, 8×8 (Dec 14, night).** At 5×5 its strip field was drawn as a slab tilted up-right at 45°, as if
it stood up off the ground, and it was a small part of the mine. Helium 3 is 10 to 20 parts per billion of the top
few metres of regolith, so a real mine is overwhelmingly a vast scraped field with a comparatively small plant.

- **Footprint 8×8** (`MODULES.he3mine`): the field is about twice as wide and twice as deep as before (about 120 by
  65 px, from about 55 by 32) and runs the plot's width to the north and down its west side; the plant (feed hopper,
  kiln, radiators, separator, gas spheres) stays the size it was, in the south-east corner. 8×8 is 64 of a plot's
  4,096 tiles, and the build rules and the rover (which drives round modules, `freeGrid`) take any size.
- **Flat field:** the strips are ground marks square to the map, like roads and parks in the originals: long strips
  along the rows with a low berm between each (a lit crest a pixel up-right, its face and its shadow), the strip being
  dug darkest, then the dug ones, then the oldest filled back in with the spent dust (lighter, small tipped loads).
  Only the berms, the spoil and the machines rise up-right.
- **The digger** works the north strip heading east: crawler tracks, an orange house, a counterweight boom and mast
  with stays, the bucket wheel upright in the boom's plane, so a ring leaning up-right like the radiator panels. Its
  bench belt runs west along the next strip to a collector belt that crosses the field south and climbs into the
  plant's hopper.
- **Weight stays 20 t:** the extra is ground, scraped, not machinery; the kiln and the gas plant are the heavy part.
- **Old saves:** 5×5 helium 3 mines (and any 3×3 left) grow to 8×8 as above (`oldSizes: [3×3, 5×5]`); the ice mine
  stays 5×5 and its 3×3s still grow to 5×5.
- **It moves while it runs:** the bucket wheel turns, the belts carry their loads to the plant, the kiln's glow
  pulses and dust flies where the buckets bite: 8 frames of 200 ms (`moon_he3mine-work.png`, made with the still by
  moonbase.py). The renderer draws a custom building's work frames (`CustomDef.workFrames`, `workFrameMs`) in place
  of its image only for a module of the page's own base whose state is `running`: one that's off, unstaffed, shut
  down or dark stands still (greyed), and other mayors' bases, whose modules' states the page doesn't get, show the
  still image. Any module can have work frames the same way (the fuel cell plant, the garage) by adding them to the
  art and to `moduleBuildings`' list.
- **Night:** the kiln's hot middle glows; a module of my base that's stopped (greyed by day) has its night lights off,
  so a mine off for the night doesn't show a lit kiln.

**What a module is doing (Dec 14, later).** A module's dialog said "Running" while, say, the base's water kept
falling (the fuel cell plant splitting 5.5 kg an hour against the ice mine's 4.2, as it then was). Now its status box says what it's
doing, in words and numbers (client/src/moonwork.ts `moduleNow`, from the life the server sends), as the fuel cell
plant's did: an ice mine "Digging 150 kg of ice (water) a day (6.3 kg an hour)", and when the base's water still falls, who
takes it ("…but the base's water falls 1.5 kg an hour: the fuel cell plant splits 5.5 kg an hour"; the biggest of the
plants, the hydroponics bays and the crew), or that the
stores are full; a helium 3 mine what it digs a day and its store; hydroponics the crew it feeds and why food falls; a
lab its science; a habitat who lives there; a solar array what the arrays make and what goes unused; the
garage what it does, and a control centre that it's idle. The fuel cell plant's box has two lines (Dec 14, the mayor's pick of four): what it does and
why, "Auto: making 12 kW, not enough sun", then what goes in and comes out, "0.67 kg hydrogen/h in · 5.7 kg water/h
back" (or "Auto: splitting water with 15 kW of spare sun" / "2.7 kg water/h in · hydrogen and oxygen out"). Problems (no workers, under a mine's 3, no power, shut down, off) still take over, as before.

**Habitats (Dec 14).** Before, crew with no habitat just lived in the lander, with no downside. Now:

- **The crew lives in the habitats with power:** those that run, neither shut down for power nor linked to nothing
  that makes power, 10 each (`HABITAT_ROOM`), filled in the order they stand. The rest live in the parked landers.
- **Crew in a lander aren't workers** (Dec 14, later). The workforce is the crew the habitats with power house, and
  the crew on their way as far as there's room for them (`MoonBases.workforce`: the habitats' room as the base
  stands, with those on their way there too). No work can be given beyond it: "No one can work: the crew lives in
  the lander until a habitat with power houses them", or "The habitats with power house 10, and all of them have a
  job: ...". When crew move into a lander (a habitat's power taken, the night, a habitat taken up) their work is
  freed at once (`fitWorkers`, after each stretch of life and each change to the base), the least needed first:
  the rover garage's driver, helium 3 mines (a whole shift of 3), labs, hydroponics, ice mines, the fuel cell
  plants last (`STAFF_ORDER` backwards), and the mayor is told ("Some of your Moon crew moved into the
  lander ... 3 jobs were freed"). Saves from before free such work on load. (Before, crew in a lander could hold
  work and just not do it: their modules said "they live in the lander, and can't work", gone with the per-module
  `inLander` count.) Between the server's checks, partway through a stretch of steps, `lifeFlows` still lets only
  the housed crew work.
- **It's live:** a habitat on the sun alone goes dark at sunset; its crew moves into the lander and stops work until
  sunrise. Nothing says so ahead (The base's forecast, below); once it has, the corner box, top bar and Base panel say how
  many live in the lander and what to do ("4 crew living in the lander: they can't work. Place a habitat with
  power").
- **A fuel cell plant by night can still get its worker** with no one free, when staffing it gives a habitat the
  power to house them (the server works the room out with the work as it would be; `MoonModuleInfo.hire` tells the
  dialog). Refusing it would leave a base whose plant feeds its habitat stuck in the lander, tanks full.
- **A habitat the crew lives in can't be taken up** unless they all fit elsewhere: in the other habitats with power,
  or in the parked landers' seats (they move in, and stop work). Refused: "6 crew live here. Make room in another
  habitat, or land a lander for them first". An empty one goes (they fill in order), and so does one with no power,
  which houses no one.
- **Never refused for power:** taking up the cable or array a lived-in habitat's power runs through still goes ahead,
  as on the Earth. The habitat just goes dark, and its crew moves into the landers, as at nightfall; a habitat cut off
  so never runs the power out, even with more crew than seats (they squeeze in: it's a mistake to fix, not a power
  failure).
- **A lander the crew lives in flies home only with them aboard:** as many as the other landers can't seat.
- **A habitat can be switched off** (Dec 16), to save its 5 kW: the same On/Off button as other modules, without a
  night setting. Off, it houses no one, as one without power: its crew moves to the other habitats with power, then to
  the landers' seats, and the jobs of those in a lander are freed. Switched on, they move back by themselves (freed
  jobs are given again by hand). It still stores its water, food and oxygen.
  - Refused when the crew doesn't fit in the other habitats with power and the landers' seats, as things are now.
  - The same rule holds for what comes after: no lander the crew lives in flies home or is scrapped, and the other
    habitat can't be taken up. Losing power stays as it is without one off: the base runs out of power when a habitat
    shuts down and the crew fits nowhere, even with another one standing off.
  - It counts as room for crew on a launch, as it can be switched on for them. Crew who land while it's off live in
    their lander, and nothing tells the mayor to switch it on.
  - For the milestone it counts as standing. Saves from before have no switch for a habitat: all on.
- **The landers are the crew's shelter** when the power runs short: a habitat shut down for want of power sends its
  crew to the habitats still running, then to the landers' seats. The power has run out (life support stops, and
  the crew evacuates) only when they fit in neither. Before, any crew a shut-down habitat left without room was the
  power running out, landers or not: a starter base that landed at night with empty fuel cells flew home. Now its
  crew waits for the sun in the lander, not working.

**World switch (Dec 13).** Once a city's base stands on the Moon, its mayor gets Earth | Moon in the top bar of both
pages: one click opens the other world at once (no flight through space), at the base or at the city.

**Hydrogen from the Earth (Dec 16).** A supply like the others: 100 kg a lander at most, 1,800 kWh in the fuel cells,
but hydrogen only: burning it takes 800 kg of oxygen, which the base has to have. It replaces fuel cell charge (Dec
13: hydrogen with the oxygen to burn it, by the tonne), which carried a base through a first night; landers launched
with charge before then still deliver it (`touchDown`). Since Dec 21 it is a good (`goods.ts`, docs/goods-market.md):
made by a city's industry and packed from its stock, while water, oxygen and food stay free on the Earth.

A first base (habitat, plant, garage, four arrays, a pad, 4 crew, 100 kg each of water, oxygen, food and hydrogen) with
nothing more flown in, simulated:

- **No landing time gets it through a whole lunar night:** 100 kg of food lasts 4 crew 13.9 days, the night 14.75. A
  second lander has to bring food.
- **Landed by day, the plant on auto:** it splits the water down to the crew's two days, and the water runs out after
  2.7 days (with charge too). On "Make power" it lasts.
- **At night the hydrogen does harm:** the fuel cells burn it with the oxygen the crew breathes, and the oxygen runs
  out 2.3 days after landing just before sunset (3.3 on auto), and 8.3 after landing at midday (both on "Make power"). With no one in the plant the crew
  sits in the lander, breathing for a month, till the food runs out.
- **No dead ends:** each time the 4 crew leave on their lander, and the base waits for a new crew.

**Hydroponics uses water (Dec 16).** A running bay uses 5 kg of water a day for each worker (`HYDRO_WATER_KG_DAY`):
15 kg for a full bay of 3, which feeds 12. That's what is lost or leaves in the food; most of what the plants take up
is caught again from the air. The figure is for the game's balance, not from a source.

- **Only while it grows:** none when it's off, dark at night, without workers or without power, and only for the food
  the stores have room for (a bay at full stores grows what the crew eats).
- **It stops at the crew's reserve,** two days of their drinking (`WATER_RESERVE_DAYS`), the same that splitting keeps.
  It then stands still like a module shut down for power: no power drawn, its workers wait there (they keep the job),
  greyed on the map with a drop on it, "Not enough water" (state `dry`). It starts again by itself with the first
  water over the reserve.
- **Several bays share the last of it alike:** each grows the same share of what it could, and they stop together. On
  a trickle smaller than they could use (one miner, many bays) they run on slowed down, none switching on and off. One
  case does take turns: with no fuel cell plant and too little sun for both, a bay's power shuts the ice mine down,
  the bay then stops for water, the mine runs, and so on, within the hour.
- **The fuel cell plant leaves the bays two days of their water too** (`splitKeeps`), so that by day spare sun can't
  take a bay's water the moment it's dug. It still turns the rest into hydrogen: a base with no ice mine sees its water
  go into the tanks by day, its bays stop about two days after the splitting does, and its crew run out of water two
  days after that. "Make power" mode keeps the water.
- **A reserve isn't a supply:** with no water coming in, the crew lives on those two days once the bays stop, and then
  the water runs out, sooner than it would have without the bay. The bay stopping is the last warning.
- **Said ahead:** the forecast gives when the bays first stop (`LifeForecast.toDry`): on the bay's card, in the corner
  box and in the Base panel ("Hydroponics: not enough water in 3 d 4 h").

Power isn't stored on its own: what the base makes and uses has to balance each moment, and the fuel cell plant's
tanks are the only store. A base short of power sheds load, the habitats last; when it has to shut a habitat down, the
crew moves into those still running (10 a habitat), then into the parked landers (4 seats each), where they can't
work. When they fit in neither, it has run out of power: that counts as running out (life support stops).

**Water, oxygen and food can also be flown in** as cargo, but only **100 kg of each a lander** (Dec 14): enough for
a crew of 10 for about 5 days of food, 20 of water or 12 of oxygen. Supplies from the Earth only bridge a gap; a base
has to make its own soon (hydroponics, the ice mine, the fuel cell plant splitting water).

### Night: the fuel cell plant

**Its name (Dec 18):** players see it as the "Hydrogen plant", and its stock as hydrogen in kg everywhere (no
more "fuel cells" or kWh for it). The ids (`fuelcell`, `FuelCellMode`, `FC_*`) stay.

- **By day,** spare solar power splits water into hydrogen and oxygen, which go into the plant's tanks.
- **At night,** the fuel cells combine them back into power and water.
- Each round trip loses some water; the ice mine makes it up.
- **The crew breathes from the same tanks.** Every kilogram of oxygen breathed is power the night won't get. Over a
  night a crew of 10 breathes about a tenth of the tanks' oxygen: noticeable, not crushing.

**Modes (Dec 14).** Each fuel cell plant has a mode, set by its mayor (`LifeModule.mode`, the `moonSwitch` message's
`mode`: `auto`, `hydrogen` or `power`; a save without one is auto):

- **Auto** (the default): as above, splitting with spare sun and making power whenever its grid is short, day or night.
- **Make hydrogen:** only splits water, never burns: to fill the tanks. At night (or short of sun) it gives no power.
- **Make power:** only burns hydrogen and oxygen into power, never splits: to keep the water. Spare sun goes to waste.

Per plant, at full rate: splitting takes 30 kW (`FC_IN_KW`), about 5.5 kg of water an hour, which gives about 0.6 kg
of hydrogen and 4.8 kg of oxygen; burning gives 15 kW (`FC_OUT_KW`) from about 0.83 kg of hydrogen and 6.7 kg of
oxygen an hour, and gives back about 7.1 kg of water (95% of the 7.5 kg made). Each grid counts its plants by what
their modes let them do.

**Its look (Dec 22, the user).** The plant shows what it makes now, not its mode: its stacks glow yellow and its
radiator orange while it makes power; its electrolyser's bath bubbles blue, with a blue band of light round the big
sphere, while it makes hydrogen (or only oxygen, the hydrogen tanks being full: it splits water all the same); idle, it
is the plain picture. 4 frames of 250 ms, with night lights (`moon_fuelcell-power.png`, `-hydrogen.png`, `PLANT_LOOKS`).
Every mayor's plants show it: the server sends it with the base (`MoonBaseInfo.making`, from `plantsMaking`).

Physics, for the numbers: a kilogram of water split and recombined gives back about 2 kWh, and takes about 5.5 kWh of
solar power to split. So the round trip keeps about 37%, and every kilowatt the base draws at night needs about
2.7 kW of extra solar by day. That is the game's main tension: **the night's load decides how big the base must be by
day.** Modules can be switched off for the night (below), and choosing what stays on is most of the play.

### Storage tanks (Dec 14)

A module for storage only (`MODULES.tank`): 2×2, 2.5 t, packable, as many as fit, no workers and no power. Each tank
holds one of the base's stocks, picked by its mayor in its dialog (💧 Water, 🫧 Oxygen, 🔋 Hydrogen, each button with
how full that stock is across the base): `TANK_KG`, 1,000 kg of water, 1,000 kg of oxygen or 120 kg of hydrogen
(about 2,160 kWh in the fuel cells). It's stored like the plant's mode (`switches[key].holds`, the `moonSwitch`
message's `holds`; absent: water, so a new tank holds water). `lifeCaps` adds each placed tank to its stock; tanks
still in the cargo add nothing.

**Switching** moves the tank's room to the new stock at once; nothing is moved with it. What the base's other stores
can't hold of what it held is vented (`tankVent`: the stock above the caps without this tank, no more than the tank's
size), and the dialog says so before the click: "Switching vents 400 kg of water: the base's other stores can't hold
it", or that nothing would go. A toast confirms what went. **Taking one up** vents the same way (the bulldozer's toast
says so), so a tank can't be lifted and set down again to keep both. Gas in a vessel can't be poured into another
stock, so this is the honest answer, and simple.

Why these numbers: the vessel is sized for hydrogen, the hard one. 120 kg of hydrogen at 350 bar is about 5 m³, and
a composite vessel carries about 5% of its weight in hydrogen, so 2.4 t; the same vessel holds a tonne of oxygen or
water, with room to spare. Against what else a mayor could pack:

- **Night power:** two tanks, hydrogen and oxygen, weigh 5 t, a fuel cell plant's weight, and hold about 2,160 kWh
  with a tonne of oxygen to burn it (it needs about 960 kg), against the plant's 2,500 kWh and 1,500 kg of water. But
  they need no worker (a worker is a habitat's room, food and air), and they don't split or burn: only plants do, at
  30 kW and 15 kW each. Tanks stretch the plants a base has; they don't replace them.
- **Air:** the habitats hold 100 kg of oxygen each and the plants only a tenth more than their hydrogen burns. One
  oxygen tank keeps a crew of 10 breathing for about 4 months (0.84 kg a day each), filled by the plants' splitting
  on sunny days.
- **Water:** a tank of water is about a week of an ice mine's shift of 3 (20 days of one miner), a buffer for the plants'
  splitting, for a quarter of a habitat's weight and twice its water.
- **Draws nothing:** pressurised gas at the base's temperature needs no cryocooler, and the water is kept from
  freezing by the base's waste heat (not modelled). So tanks never shed, never go dark, and run at night.

They don't change the art by contents (one sprite: a white pressure vessel on a footing, art/prototype/moon/moonbase.py
`tank`): a module's switches are its owner's, the map draws the kind.

### Supply canisters (Dec 14)

A lander's cargo used to go into the stocks whatever the stores could hold (the first lander lands
before anything stands), and the life steps keep a stock over its caps without ever lowering it, so a base could hold
1,946 kg of oxygen "of 1,322". Now what the stores can't hold goes into **supply canisters** (`MODULES.canister`): 1×1,
never packed or placed by hand (the toolbar doesn't offer them), no power, no workers. Each holds one stock, water,
oxygen, hydrogen or food, and its kind says which (`moon_canister_water` and so on: the map draws one picture a kind,
so each is drawn in its colours: a little white pressure vessel with a blue band for water, all white for oxygen, an
orange band for hydrogen, and a wooden crate for food).

**Sizes** (`CANISTER_KG`): 250 kg of water, oxygen or food, 30 kg of hydrogen: a storage tank's to the tile (a tank is
four tiles), so a tank is never the worse store. A lander's 100 kg of hydrogen with no room in
the stores is 4 canisters. At most `CANISTERS_MAX`, 40 a base (10 t of water).

**Placing** (`moonbases.ts stow`, the rule in `canisterChange`): after a lander touches down, each stock over the
caps (with the canisters) gets a canister for each 250 kg or part of it, on open ground (no module, no power line,
not the plot's edge row) nearest the pad it landed on, or the lander module for the first, ring by ring round it,
each ring from its south-west corner in rows. What doesn't fit (the 40, or no open ground left) is vented, and the
touchdown's second toast says so; the canisters put down are told too. Taking up a habitat or a fuel cell plant does
the same with what its stores held, where it stood (the bulldozer's toast says so). On load, a base over its caps from
before this gets its canisters the same way, by its pad with a lander on it, else the lander module, else any pad: a
base in line changes nothing, so it's safe to run every start.

**Running down:** the life steps fill only the stores (`lifeCaps(modules, false)`): what canisters hold is cargo the
stores had no room for, and a stock over the stores' caps only falls, as before. So the canisters empty first and are
never refilled: an ice mine adds nothing to the water while there are water canisters. Once the stock fits the caps
without a canister (stock ≤ caps − its size) it's empty, and it goes by itself, the furthest from the pad first, after
the base's life catches up (each step of the tick), or as soon as a store with room is placed or a tank switched; no
toast. `lifeCaps` (with the canisters) is what the base shows: the corner box, the fuel cell plant's tanks, a tank's
buttons and the Base panel all say "x of y" with them, so y is never below x. The fuel cell plant's "the tanks are
full" goes by the stores alone (`storeCaps` in moonwork.ts).

**Taking one up** with the bulldozer vents its share, what the base's other stores and canisters can't hold
(`canisterVent`, as `tankVent` for a tank), with the same toast; its dialog says so before. A canister isn't cargo: it
doesn't go back to the base's stock.

They don't count as modules in the Moon stats, don't conduct power (one going mustn't cut a grid in two: each is a
grid of its own), and the rover drives round them as round any module (they're in the plot's buildings both the
server and the pages route round). The Base panel lists them a row a stock ("18 supply canisters of oxygen, 4,343 kg
in them"); a click on one on the map opens its dialog: what's in the canisters of its stock, the stock with them, that
the base uses them first and when the last goes, and what taking it up vents.

### Crew

Real figures (NASA's life support baseline), per person per day: 0.84 kg of oxygen, about 3.5 kg of water of which a
recycler gets back most, about 1.8 kg of food. First proposals for the game:

| Per crew member, per day | Amount                      |
| ------------------------ | --------------------------- |
| Oxygen                   | 0.84 kg                     |
| Water (after recycling)  | 0.5 kg                      |
| Food                     | 1.8 kg (packed, from Earth) |

## Modules

The existing modules, with what they do now. Power and output are first proposals, to tune.

| Module          | Footprint | Tonnes | Staff |         Power | What it does                                                                              |
| --------------- | --------- | -----: | ----: | ------------: | ----------------------------------------------------------------------------------------- |
| Lander          | 2×2       |      — |     — |             0 | Lifeboat: 4 seats. On a pad, or bare (the first)                                          |
| Habitat         | 3×3       |     10 |     0 |          5 kW | Houses up to 10 crew. Heating at night is most of its load                                |
| Control centre  | 3×3       |      8 |     0 |             0 | **Disabled Dec 14** till it does something: can't be packed (below)                       |
| Research lab    | 3×3       |      8 |   1–3 |          3 kW | 720 science an hour per researcher, for the world's pool and its city                     |
| Hydroponics bay | 4×2       |      6 |     1 |          6 kW | Food for 4 crew a worker, for 5 kg of water a day each. On at night unless switched off   |
| Ice mine        | 5×5       |     12 |   3–9 | 5 kW a worker | 50 kg of water a day per worker. Locked until the rover finds ice                         |
| Fuel cell plant | 3×2       |      6 |     1 |             — | **New.** Splits water by day, makes power at night. Holds about 2,500 kWh                 |
| Storage tank    | 2×2       |    2.5 |     0 |             0 | **Dec 14.** 1,000 kg of water or oxygen, or 120 kg of hydrogen: its pick                  |
| Helium 3 mine   | 8×8       |     20 |   3–9 | 8 kW a worker | **Dec 13.** 0.5 kg of helium 3 a day per worker, by day. Base holds 25 kg                 |
| Radio dish      | 3×3       |      5 |     0 |          1 kW | **Dec 14.** Tracking station: flights to and from the base take 10% less time. One a base |
| Rover garage    | 3×2       |      4 |     1 |          1 kW | **Dec 14.** Its rover drives out over the plot looking for ice                            |
| Landing pad     | 4×4       |      3 |     0 |             0 | Holds one lander                                                                          |
| Solar array     | 2×2       |    1.5 |     0 |        +10 kW | By day only, less the dust on it (below)                                                  |

A fuel cell plant holding 2,500 kWh carries about 7 kW through a whole night: a habitat and a
little more, with the rest switched off. It needs about 1,250 kg of water to fill, about 8 days of an ice mine's shift of 3.

**The control centre is disabled (Dec 14)** until it does something: it can't be packed, and the core base (the
Moon base milestone) is a habitat, a research lab, a hydroponics bay and a solar array without it; a base that has
the milestone keeps it. One placed before stays on the map, idle ("Not in use yet"): no worker (its worker is freed
on load), no power. One still waiting at a base or on a lander on its way is dropped on load, and one taken up is
gone. Its code and art stay, to come back when it gets a job.

**The radio dish is a tracking station (Dec 14).** While a base's dish runs (on, with power: off at night unless
switched to run then), a lander launched to that base, or flying home from it, takes 10% less time
(`TRACKED_TRIP`): better tracking allows a tighter, more efficient transfer. The share is fixed when the lander
launches, kept on its flight (`trip`, spaceflights.ts), so a dish that stops mid-flight changes no arrival time, and
re-timing landers on a restart with another MISSION_SPEED keeps it. A base gets one dish (`unique`): packed once,
none packed while one is placed, landed or on its way, and placed once. Its blurb says what it does; its dialog says
whether it's tracking now, and that a flight's time is set at liftoff; the Launch panel's flight time says when the
shorter time applies. Tests: server/test/dish.test.ts.

Every module with power has an **on/off switch**, and a **night setting** (on, off), so a base can run its lab and ice
mine by day and shut them down at dusk. A new module runs at night, but the radio dish: stopping for the night is the
mayor's choice (Dec 22; till then the lab, the mines and the garage started off at night). A habitat has the switch only; a fuel cell plant has neither.

The lander module stops being unique: a base can have as many as it has pads, plus the first.

### Dusty solar arrays (Dec 16)

Arrays lose power to dust; crew without a job clean them. The mayor chooses: keep someone free, land more arrays, or
move the pad. The rules are in `shared/src/lunardust.ts`.

- **Dust** gathers day and night, about 1% of an array's power a day (`DUST_DAY`), slower as it nears 40% (`DUST_MAX`),
  which it never passes: uncleaned 6% after a week, 12% after two, 21% after a month, 36% after three. An array makes
  10 kW less that share (`solarKw`). Nothing gathers at a base in standby or a stranded one.
- **Landings and launches** each throw 10% on an array right beside the pad, evenly less down to nothing at 8 tiles
  between their edges; without a pad, at 16. They count in standby too. A crash counts as a landing, scrapping a
  lander doesn't. Less sticks to an array that's dusty already. Nothing in the game says so: players find out (user, Dec 16).
- **Helium 3 mines** (Dec 16) throw dust while they work: 3% a day on an array right beside one (`MINE_DUST_DAY`),
  evenly less down to nothing at 8 tiles between their edges, on top of the 1%. One that's off, short of workers or
  without power throws none. On the mayor's own map a cloud of specks goes up
  from its digger and its spoil heap (`client/src/minedust.ts`): a hint, the arrays are for them to connect.
- **Free crew clean:** those who live in a habitat that runs and have no job. Crew given work have a job even while their
  module waits (off for the night, no water, short of power or of its shift), so they don't clean; nor do those living
  in a lander. Each takes off 64 points of dust a day (`CLEAN_DAY`; 8 was too slow), so one keeps 64 arrays clean. They all work on one
  array, the dustiest (the first of equals), till it's clean, then take the next.
- **Kept:** a number an array (`switches[key].dust`), and for the base the dust of the arrays in its cargo
  (`stockDust`: taking one up doesn't clean it), the array being cleaned, and when its mayor was last warned. An array
  without a number is clean, so the bases from before all started clean.
- **The steps** count it (below), so the night does too.
- **Warning:** when the steps run ahead have crew moving into the lander or a stock running out, and wouldn't with clean arrays
  by a day later, nor in the rest of that night, dust is to blame (`dustTrouble`): the mayor gets
  one notification, again after two weeks if it still holds. It looks a lunar day ahead. A base with no one free can
  still be lost, after about two months away.
- **On the map,** for everyone: dusty from 5%, very dusty from 20%, and one astronaut on the array being cleaned: out of
  the nearest habitat (one that runs, at my base), round the modules, along its four rows with a long brush, and home; a
  trip begun is finished before the next. The server sends the look only, when it changes (`MoonBaseInfo.dust`,
  `cleaning`); each page works out the walk (`client/src/cleaner.ts`). Art: `art/prototype/moon/dust.py`.

## Landers and pads

- A launch takes the city's money ($3M) and reserves a **free pad** at the base (not counting pads reserved by
  landers on their way) until it lands. With **no free pad** it can't fly (Dec 14), so the mayor has to make room:
  - pads all taken: "Every landing pad is taken: place another pad, scrap a lander or fly one home";
  - no pad, a lander there or on its way, a pad in the cargo: "Place your landing pad first";
  - no pad, a lander there, none in the cargo: scrap a lander or fly one home, and pack a pad on the next.

  The exception is a base with **no pad and no lander** (all flown home): the lander lands bare beside it, and
  crashes 1 time in 4 (`BARE_CRASH_ODDS`, setting `bareCrashOdds`). A pad placed while it flies is its own (`claimPads`,
  Dec 23), and till then its Active card warns. The Launch panel hints, while packing the first
  lander, that the ones after it each need a free pad.

- The **first lander** lands bare on the chosen plot, safely, as today, and must carry crew. No other lander can fly
  until it has landed.
- A lander carries **30 t, up to 4 crew included** (100 kg each, `CREW_TONNES`): modules, and supplies (water, oxygen, food, hydrogen: 100 kg of each at most). Crew
  can only fly if the base's habitats (placed, waiting or on their way) have room for them.
- A parked lander can be **sent home** (empty, or taking crew home) to free its pad. It's gone once it leaves.
- A parked lander can be **scrapped** (Dec 16: flying one home empty just for its pad was a waste of a flight). Its pad
  is free and the base's cargo gets a storage tank (`LANDER_SCRAP`); helium 3 stays. It takes crew at the base, and
  isn't allowed while crew live in it that the other landers can't seat. The dialog asks again for the last lander:
  it's the crew's way home.
- An **extra lander** can be packed as cargo (Dec 17): 20 t, so one a launch. Once landed it waits in the cargo and is
  placed on a free landing pad, nowhere else (`parkLanderRules`). From then on it's a parked lander like any other: 4
  seats home, flown home or scrapped. A stranded crew boards it at once. It can't be packed up again.
- **Rescue** (built Dec 22): only while a base's crew is stranded, and only if the lander gets there in time. It lands on
  a free pad, or bare if there is none: a bare landing crashes 1 time in 4 (lander and money lost), so sending it
  takes a second press.
  - **From the Earth:** any city that can launch landers sends one for the usual price, empty or with supplies (nothing
    else). 8 h.
  - **A hop:** a lander parked at the helper's own base flies over, empty, for free. About an hour (`HOP_MS`).
  - The lander is the stranded base's from touchdown: it flies up to 4 crew home to the Earth, or stays as a lifeboat if
    its supplies got the base running. The helper never gets it back. Everyone reads who rescued whom; no other reward.
  - The Moon only for now, not between Mars bases.

**A stranded crew's base is frozen:** nothing runs and nothing is used while they wait. Every step it checks whether
the base could run again (a lander brought what ran out, the sun rose on a base out of power); if so, it's back to
normal. A lander that lands while it can't takes up to 4 crew home at once.

**Science (Dec 13):** a running research lab's science grows with the crew working in it: each researcher adds 720
science an hour (`LAB_SCIENCE_PER_RESEARCHER`, a university's at standard funding) to the world's research pool,
credited to its city. A lab takes up to 3, and a base's labs count 12 researchers at most (`LAB_RESEARCHERS_MAX`, four
full labs: 8,640 an hour, about twelve universities), so a big base can't outrun the world's universities. The Base
panel and a lab's query show each lab's science an hour. (Before, a lab with anyone in it made two universities'
worth for each worker, with no cap.)

## Ice and the rover (Dec 14)

The ice is there on every plot, but a base doesn't know where until its rover finds some, and until then it can't
pack or place an ice mine: water comes from the Earth, 100 kg a lander.

- **Locked per base.** Until its rover has found ice, the Launch panel shows the ice mine with a lock ("🔒 Find ice
  first: send out a rover") and the server refuses it on a launch and on the map (`ICE_LOCK`), as the research locks
  do. Found ice is saved with the base (`BaseRec.ice`) and sent in its public info (`MoonBaseInfo.ice`).
- **The rover garage carries the rover.** Placed, with power, and given its one worker (the driver), the garage sends
  its rover out on its own: there's no button. At night the rover drives on the fuel cells, unless its night switch is
  off. A base has one rover: with several garages, it drives from the first
  that runs with a driver; the rest stay parked. Its driver is the first crew taken off work (`STAFF_ORDER`), and the
  garage is shed early when power runs short.
- **How long.** Each 10-minute stretch it drives (the life steps: `ROVER_STRETCH_MS`) rolls for ice, the k-th with
  the chance k/72 (`iceOdds`): half the rovers find it within 1 h 40 min of driving, nine in ten within 2 h 50 min,
  and every one by 12 h (`ICE_SURE_MS`). Driving time is on the real clock, like the rest of the base's life (only
  flights go `MISSION_SPEED` times faster): a short quest of a morning's play, not a grind. The dice are the server's
  (`MoonBases`' injected `rand`, so tests can force a find or hold one off).
- **Its way** (`rover.ts` `RoverRoute`): trips of 2 hours of driving (`ROVER_TRIP_MS`), one after another. Each
  leaves by the hangar's west door, drives a wandering line of straight runs along the rows and columns of its plot,
  now near where it is, now across the plot, 2 tiles in from the plot's edge and never under a module, at 1,200 tiles
  an hour (a tile every 3 s), and is back at the door by the trip's end: it only sets off on a leg it can still drive
  home from in time (a distance map from the door, worked out once a trip), then comes home by the shortest way round
  the modules and waits out what's left of the trip (a few minutes) in the garage. Each trip is worked out from its
  own seed, a hash of the saved seed and the trip's number (`roverTrip`), the garage's place and the modules on the
  plot, so the server only says how long it has driven and whether it's out (`MoonBaseInfo.rover`): every page draws
  it in the same place, working out one trip's way at most (a few hundred corners) however long it has driven, and
  the server finds the spot it found ice at the same way.
- **The find.** It marks the tile with a scuffed patch of ice and an orange survey flag (drawn under the modules: an
  ice mine placed there covers it), the mayor hears "🧊 Your rover found ice! The ice mine is unlocked", and everyone
  else a line of news. The find is saved with how long the rover had driven (`IceFind.driven`), for the "Ice found
  after 1 h 20 min of driving" line.
- **It keeps surveying** (Dec 14, later): after the find the rover drives on, trip after trip, whenever its garage
  runs with its driver: by day, and at night unless its night switch is off. It never goes home for good; it stops where it
  is when the garage loses its driver or its power, or at nightfall if switched off for it, and goes on from there when it runs again
  (greyed while it stands, as a parked one is). Take the driver off to put them to other work.
- **What it finds after the ice** (`rover.ts`, `MoonBases.find`): each 10-minute stretch it drives after the ice it
  finds something with the chance 1 in 12 (`FIND_ODDS`): about one find every two hours of driving.
  - **Rock samples**, mostly: science for the world's research, credited to the mayor through the same hook as the
    labs (`hooks.science`, times `RESEARCH_SPEED`). Anorthosite (250, 45% of samples), a basalt sample (400, 35%),
    orange glass beads (900, 15%, rare) and a meteorite fragment (2,000, 5%, rare): about 490 a sample, so a driver
    on the rover adds roughly 200 to 240 science an hour, a third of a researcher in a lab (720). Each is a toast to
    the mayor ("🪨 Your rover found orange glass beads: +900 science"); a rare one is big news ("A rare find!").
  - **Rich patches**, a fifth of the finds while there's room (`DEPOSIT_SHARE`): an **ice-rich patch**, or a
    **helium 3-rich patch** once Helium 3 mining is researched (till then the rover can't tell it from rock, and it
    counts as a sample). The rover marks the tile it's on; an ice mine (or a helium 3 mine) on it or beside it,
    corners too (`touches`), digs half as much again (`RICH_BONUS`, in `lunarlife.ts` `step`: `LifeModule.rich`,
    set by `MoonBases.lifeBase`). The mine's dialog says "🧊 On an ice-rich patch: +50%" and its output counts it.
    Big news for the mayor ("🧊 Your rover found an ice-rich patch: an ice mine on it or beside it digs 50%
    faster"). At most 6 a base (`DEPOSITS_MAX`), 3 of a kind (`DEPOSITS_PER_KIND`, so the helium 3 ones still have
    room after the research), none within 4 tiles of another of its kind; after that it finds only samples.
  - **On the map**, under the modules like the ice: the ice-rich patch is a wider scuffed patch with ice glinting in
    three places and a blue flag; the helium 3-rich one dark dust with core holes, their pale spoil heaped beside
    them, and a yellow flag (`moon-icerich.png`, `moon-he3rich.png`, `art/prototype/moon/rover.py`). Everyone sees
    them (`MoonBaseInfo.survey.deposits`).
  - Not chosen: lava tube entrances (they'd want a building to use them) and Apollo-era hardware (only six sites, all
    on the near side): samples and rich patches feed what a base already does, research and its mines.
- **Where the finds show:** the garage's dialog lists the totals ("97 samples (+41,050 science) · 6 rich patches")
  and the last five finds; the Base panel has the totals in a line; the Moon stats dialog adds "rover science" to the
  totals once a rover has found a sample.
- **Bounded:** a base saves its rover's seed, its driving time and whether it's out, one ice find, and what it found
  after (`BaseRec.survey`): the samples as a running count and science total, at most 6 rich patches and the last
  5 finds. Nothing grows with time. The trips' seeds come round after 4,096 trips (`ROVER_CYCLE_TRIPS`, 341 days
  of driving), and once ice is found the server takes that cycle off the driving time (`ROVER_CYCLE_MS`), so the
  saved number stays below it and the rover drives on the same way.
- **Old saves:** a base that already has an ice mine, placed, landed or on its way, counts as having found its ice.
- **Seen by all:** the rover is a small pixel sprite in the modules' oblique view (`moon-rover.png`, facing east or
  west, never front-on; `art/prototype/moon/rover.py`), drawn over the map by every page, moving an art pixel at a
  time. In its garage (between trips, or before it first sets out), it stands at its door (the garage's art no longer
  has one drawn in).
- **Where it shows:** the garage's dialog has its state (out looking for ice, with the tiles driven; out surveying;
  parked, and why) and, once found, where it found ice, with a Go there button; the Base panel says how the search
  goes and, after the find, both the find and what the rover is doing; the corner box till ice is found.

So the first lander can't bring an ice mine: a starter base drinks what it brings (and what the fuel cells give
back) until its rover has found ice, and a garage is worth packing early.

## Helium 3 (Dec 13)

The Moon's dust holds helium 3 from the solar wind; fusion plants on the Earth burn it (docs/rockets.md, "Helium 3
and fusion power"). A city's plants run only on what its own base flies home: there is no trade in it. The first
helium 3 its base mines is a milestone of the city, and unlocks the fusion plant.

- **The helium 3 mine** (8×8, 20 t) comes with the Helium 3 mining research: until then a lander can't pack it
  ("Needs Helium 3 mining research") and the Launch panel doesn't list it. It scrapes the dust in strips and heats it
  in a kiln to free the gas.
- **Workers and power:** 3 to 9 workers, 8 kW each (heating the dust takes a lot), and the first module shed when power falls short.
- **Output:** 0.5 kg a day per worker (`HE3_KG_DAY`), 1.5 kg for a shift of 3 and 4.5 kg for a full mine of 9. A real
  mine would need to dig tens of thousands of tonnes of dust a day for that; the rate is set for the game, so that a
  shift of 3 keeps about one and a half fusion plants going.
- **The base's stock** (`LifeStocks.he3`) is bounded at 25 kg (`HE3_STORE_KG`, the whole base's): beyond that the
  mines make nothing. Nothing at the base uses it. (50 kg a mine at first, 150 kg a mine when the mines grew to 9
  workers, 25 kg a base since Dec 14.)
- **Landers fly it home.** Every lander that leaves the base (sent home, an evacuation) takes all of the base's helium
  3 with it; it's light, so it fits beside any crew. At splashdown it goes into the city's stock on the Earth
  (`PlayerRecord.he3`), up to 200 kg (`HE3_CITY_MAX_KG`); the rest is lost, and the splashdown's news says so.
- The base's corner box and the mine's query show the stock once the base has a mine; a lander on its way home shows
  what it carries.

## Failure

Checked every time a stock reaches zero:

1. **Evacuate.** Every parked lander takes off with up to 4 crew. The flight home takes 8 h; the crew is safe.
2. If crew remain, the base goes into **emergency.** Life support runs on reserves for 48 hours. The base's mayor is
   warned, and the base shows as stranded to every player (on the Moon page and in the news), so others can help.
3. A lander that lands in those 48 h takes up to 4 crew home at once. If it brings what ran out, the base goes back to
   normal instead.
4. When the 48 hours are up, the crew left is **lost.** Memorial plaque, news, a short happiness drop in the home city.
   The base goes into standby.

A base in **standby** has no crew: nothing runs, nothing is used, nothing can be lost. Flying in a crew starts it.

**Warnings** come before it gets that far: when a stock is set to run out within 48 h (the base's forecast, below),
and when it does, and when an evacuation or emergency starts. In the game as news and a badge on the Moon button, and
as a web push notification to mayors who allow them (browsers, and the Android app).

## The base's forecast

Most players look in rarely, so the base's panel should answer one question at a glance: **will it make it?**

- Each stock, whether it rises or falls, and how long the first to go lasts at that rate.
- When night falls (or day breaks).
- Crew and seats: crew / room in the habitats with power, crew living in the landers, parked landers × 4 seats,
  landers on their way.

**Simple on purpose (Dec 16).** Until then the forecast ran the base step by step a lunar day ahead, night, power and
all, and told the mayor what would go wrong. Getting through the day and the night is the challenge, so now it only
divides a supply (oxygen, water, food) by how fast it goes down now: food that grows by day and won't last the night
gives no warning till it's night. It says nothing of power: no fuel cells running out, no habitats going dark, no dust.
The news of dust getting a base in trouble (`dustTrouble`) still looks ahead, for a mayor who's away for weeks.

**Rates (Dec 14).** Each stock's net change now, kg an hour (`MoonLife.rates`), from the same step the base lives by
(`lifeRates`: the step after now, so a store filled right to the top by cargo first settles; a full store that can't
take more changes by 0; a base in standby or a stranded one, frozen, by 0). The corner box, a fuel cell plant's Tanks
and a helium 3 mine's store show a small green + beside a stock that is rising and a red − beside one that is
falling (nothing under a gram an hour), with the rate in the tooltip: "−1.2 kg an hour", the hydrogen as power ("−5
kWh an hour"), small amounts in grams.

## Simulation

`shared/src/lunarlife.ts` works a base out in fixed steps of 10 minutes, on a grid from the epoch, so a base
advanced in pieces (a timer, a visit) comes out exactly as one advanced in one go. The server keeps each base's
stocks and the step they're at; a base stays the same size however long the server runs, and a month of steps is a
few thousand sums. The forecast (`forecastLife`) doesn't run ahead: see above.

Each step:

- **Sunlight** from the real sun at the base (`lunarSurface`). Sunrise and sunset are found by scanning the sun
  (`nextSunChange`): `lunarSurface`'s own days-to-sunrise is off by up to a day.
- **Staff:** the crew goes to the modules the mayor gave it work in, the most needed first: fuel cell plant, ice
  mine, hydroponics, lab, helium 3 mine, rover garage (`STAFF_ORDER`). Modules left without anyone don't
  run.
- **The rover** drives in every step its garage runs with its driver (`LifeResult.roverHours`, one rover a base).
- **Power:** if the solar arrays and fuel cells can't carry the load, modules shut down in order (helium 3 mine,
  garage, dish, lab, ice mine, hydroponics), then habitats. If a habitat is shut down and the crew
  fits in neither the habitats still running nor the parked landers' seats, the base has run out of power. A habitat
  on a grid with nothing that makes power isn't shut down for power: it just doesn't work, and doesn't count (as one
  not yet placed).
- **Housing:** the crew the running habitats can't house lives in the landers, and doesn't work (the server frees
  their work, `fitWorkers`; within a stretch of steps the step is worked out again with only the housed crew at
  work, the least needed stopping first). Less work only frees power, so the
  habitats that ran still do. (The first pass has everyone at work, so a fuel cell plant's worker can bring back its
  habitat's power.)
- **Hydroponics** waits when the water is down to two days of the crew's drinking; else the bays at work use what they
  need of what's above it, before splitting.
- **Spare solar** splits water, keeping back two days of the crew's drinking and of the working bays' use. It goes on while either tank has
  room: what the other can't take is vented (full oxygen tanks don't stop the hydrogen, and the other way round).
- **Fuel cells** give back 95% of the water they burn (the rest is lost with the purge gas): the ice mine makes it up.
- **Dust** gathers on the solar arrays, and the crew without a job clean them (Dusty solar arrays, above).
- Then the crew breathes, drinks and eats. The first stock to go below zero has run out, and the step stops there.

**Crew supplies:** crew bring nothing of their own (Dec 15; it was 7 days of oxygen, water and food each): what they
breathe, drink and eat is what's packed.

**Storage:** a habitat holds 500 kg of water, 1,000 kg of food and 100 kg of oxygen; a fuel cell plant 1,500 kg of
water and the hydrogen for 2,500 kWh, with the oxygen to burn it plus a tenth; a storage tank 1,000 kg of water,
1,000 kg of oxygen or 120 kg of hydrogen, whichever it's set to (below).

**A first base fits on one lander:** habitat, fuel cell plant, ice mine, three solar arrays and a pad came to 29.5 t.
With a crew of 4 it got through its first night with about a fifth of its hydrogen left (the test in
`shared/test/lunarlife.test.ts`, with two at the mine since it digs 50 kg a worker; since the mines grew, the 12 t mine and its shift of 3 at 15 kW need a fourth array,
and it's a two-launch base). It needs oxygen, water and food packed. (Dec 14: the ice mine now waits for the
rover to find ice, so a real first lander packs a garage and water instead, and the mine comes on a later launch.)

## Open questions

None for now: all the questions of Dec 11 are answered above. The numbers in the tables are first proposals, to tune
in play.

## The Moon reset

The bases from before Moon survival (the `main` branch's: no crew or stocks, a mission kept per launch) can't be
carried over, so the first boot of this code on such a save clears them (`server/src/moonreset.ts`, called in
`index.ts` before `MoonBases` loads the bases, so none of its migrations sees the old ones):

- **Gone:** every base record, everything standing on its plot on the Moon (modules, the lander; the plot goes back to
  its untouched landscape, `World.restoreChunk`), landers on their way, and the base's stock.
- **Taken back, from every city (monuments too):** the Moon base milestone (`moonBase`, and a grandfathered museum),
  and with it every Moon rock museum on the Earth: taken out of the buildings and its 4×4 laid as a park, tile by
  tile as the Park tool lays a dragged box (mostly lawn). Both come back with a new base.
- **Kept:** the Moon's world and its terrain; on the Earth, research, the other milestones, spaceports and the other
  missions (`launches.ts`; `main` had none).
- **Refunded:** each base's launches at what they cost on `main` ($3,000,000 each, never changed; nothing else was
  paid), booked as a gift (the budget's Gifts line, as the admin's grants). A base whose city is gone (abandoned,
  retired, a monument) gets nothing; the log and the record say so.
- **Told:** one inbox item, the same text as a toast on the mayor's next visit, and a web push to their own sign-ups:
  the refund (and a line if their museum is now a park); with no base, the museum, or else the milestone. A
  monument has no mayor to tell.

It runs once. `DATA_DIR/moon-reset.json` records what it did (each base, its launches and refund, or why none; each
city, its museums, milestone, refund and what its mayor was told) and
marks it done; the old bases are kept as `DATA_DIR/moonbases-before-reset.json`. A boot that finds the marker, or
bases in today's format (every base saved since has `launches`), or none, changes nothing.

## Later

- A small reactor (NASA's Fission Surface Power is about 40 kW for about 6 t): steady power day and night, heavy, and
  behind research. No meltdowns.
- Regolith building: modules built on the Moon instead of flown.
- Exports (samples, helium-3) and tourism.
- Landing sites that matter (polar ice, sunlit rims), if ice everywhere turns out too easy.

## The code

- `shared/src/lunar.ts`: module table gets staff, power, night setting; the fuel cell plant; lander no longer unique;
  launch caps go; crew and seat constants.
- `shared/src/lunarlife.ts` (new): the rates and the pure step function (stocks at a time, next event), with tests.
- `shared/src/lunardust.ts`: the dust on the solar arrays.
- `server/src/moonbases.ts`: crew, stocks, switches and staffing on `BaseRec`; pads reserved by missions; the event
  timer; evacuation, emergency, rescue, loss; abandoned cities' crews come home; the reset.
- `server/src/spaceflights.ts` (Dec 14): the landers in flight, out to a base and home from it, are kept with every
  other mission's flight in one store (`flights.json`), which brings each touchdown and splashdown to moonbases.ts in
  its time. Saves from before it kept them on the base (`missions`, `homeward`): they are taken into the store as the
  bases load. In the space view a lander shows to everyone, with no name beside it; a click shows its card.
- `client/src/moonui.ts`: the base panel (stocks, forecast, switches, staff), packing crew and cargo, stranded bases,
  hops.
- Web push: a service worker subscription and a server sender (new), for the warnings.
- The milestone check moves from placing modules to a full cycle without trouble (`MOONBASE_MILESTONE`).

## Order of work

1. `lunarlife.ts`: rates and the step function, with tests. _(done)_
2. Server: crew, stocks, pads and the event timer; evacuation and loss. _(done; the city's happiness drop on a loss
   comes with the news in step 4)_
3. Client: the base panel and its forecast; switches and staff. _(done: "🌙 Base" on the Moon page (H); "Land here" says
   whether it's day or night on the plot)_
   Dec 12: the game moved out of the one panel. Always showing on the Moon's page: crew, landers, pads and the sun in
   the top bar, and the supplies, power and forecast in a box in the corner. A module's state, switches and (a
   lander's) flight home are in its query, a click on it on the map; the map dims a module that isn't running, with
   a badge for why, and draws parked landers on their pads. The Base panel is the overview: forecast and module list.
   Dec 14: its solar arrays share one row ("Solar array × 10", what they make together, any trouble; a click opens the
   first in trouble, else the first), as nothing is done to one; every other module keeps a row of its own.
   Dec 16: its landing pads share one too ("Landing pad × 4", "2 free · 1 lander parked · 1 coming in"). A click opens
   a pad with a lander parked, the next one each time, else one coming in, else the first.
4. Rescue by other cities, hops _(done Dec 22)_; news and the milestone. _(bare landings at your own base done early, Dec 12)_
5. Web push warnings.
6. The fuel cell plant's art (3×2). _(done Dec 14: `fuelcell()` in art/prototype/moon/moonbase.py)_
7. The Moon reset (refunds), then deploy. _(the reset done Dec 14: "The Moon reset", above)_
