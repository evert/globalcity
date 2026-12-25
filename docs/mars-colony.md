# Mars base and colony

Status: stage 3 (the base) is live since Dec 22 2026. The workshop is live since Dec 24, domes, trains
and local steel since Dec 25. The rest of stages 4 and 5 is the long-term plan the user set Dec 22; its numbers are proposals. We build them
one step at a time (Build order, below).

## The plan

Mars comes in six stages, each its own kind of challenge:

1. **Probe** (live): the `mars` mission, a satellite in orbit.
2. **Rover** (live, docs/mars-rover.md): a programmed rover on the real Mars map. One survey a city. Its last goal
   claims a 5x5 **base site** it drilled (4x4 before Dec 22), which becomes its first landing pad.
3. **Base** (built): robots, then crew, on the city's first Mars plot.
4. **Workshop**: the base builds its own things, first from imported materials, then from its own.
5. **Domes**: the base grows into a colony of domes, fed by trains.
6. **Terraforming**: later, not in this doc.

The Moon asks whether you can keep a base alive. Mars asks whether you can manage without Earth's help, because help
is days away.

## Decided

Decided by the user Dec 18 2026:

1. **Robots first.** The base starts with uncrewed landers bringing robots and a fuel plant. The robots are programmed
   as the rover is, and each program waits the real light time. Crew come later.
2. **No launch windows.** Flights go any time; the trip takes longer the further Mars is (`flightMsAt`).
3. **One colony per city.** No shared Mars city.
4. **The colony is zones in domes.** No cars. All new art. (Dec 22: a zone here is a building with a purpose, which the
   mayor places, not an area that fills in by itself.)
5. **One clock for the whole solar system** (`marsClock`, `marsSubsolarPoint` in sun.ts: a sol is 24 h 39 m).

Decided by the user Dec 20 2026:

6. **One rover survey, then the base.** No more survey rovers once the survey is complete. A rover lost before its
   survey was complete can still be replaced. The finished survey rover joins the base with its first cargo.
7. **The cargo rocket** (`marscargo`) is the next launch from Earth. The mayor packs a 30 t manifest (20 t till Dec
   22). In orbit, the mayor picks where it lands, with the light delay.
8. **The crew rocket** (`marscrew`) is shown from the start. It stays locked until the tanks hold the fuel to fly
   everyone home.
9. **Robot-assisted building** uses the rover's VM, light delay, battery and wear, plus new instructions: GRAB, DROP,
   CABLE. After the first cargo touches down, every machine also gets SMASH (break the rock ahead) and FILL (fill the
   sand ahead). The rover test yard has levels for them (hidden from players without a city on /rovers), locked till
   the city can build on Mars (27), told by the news of whichever comes last.
10. **Cleared rocks and sand are everyone's.** Every city's map and machines see a cleared tile as clear. Machines
    can clear anywhere they can drive, even outside their plot, within a cap per city and in all.
11. **Fuel pace.** A modest first base fills a crew's fuel home in about a day. Every site fills at the same speed:
    the ice's depth is shown, but it doesn't change the yield, because no city can survey for a better site.
12. **Prices kept**: the cargo rocket $4M plus what it carries; a first useful base costs about $13.5M. (Since Dec 23:
    $6M, and what it carries is free.)
13. **The crew stage is built now** (below).
14. **Plots.** Mars is tiled like the Earth and the Moon (64x64 plots). The plot holding the claimed site's middle is
    the city's first Mars plot. Landers land, robots DROP and lay CABLE, and the crew build by click only inside it.
    More plots come in later stages. A site in a plot another city holds can't be claimed. Claims from before plots
    that share one: both keep a plot (the user, Dec 20). A city with a base, else the earliest, keeps the plot its
    site is in; the later one's plot moves to the free plot nearest its site, so nobody loses their survey.
15. **Crew, the Moon's way**: a habitat holds 10; air, water and food are carried supplies, kept apart from the fuel
    tanks; at 3 days of a supply left, a lander of 4 flies home on the tanks' fuel, then the next if still short;
    anyone without fuel to leave is lost when a supply runs out. Once crew are on Mars there is no light delay: the
    mayor builds and packs up by click, as on the Moon, and machine programs arrive at once.

Decided by the user Dec 19 2026, on domes:

16. **Domes don't grow.** They are round, in fixed sizes: 7x7, 11x11, 15x15 and 19x19 tiles. An empty one can be taken
    down to get materials back.
17. **Inside, buildings stand anywhere** on a paved, car-free floor. Each has its own art. The glass hides while the
    mayor edits a dome.
18. **Ports** are one square type that takes any link.

Decided by the user Dec 22 2026, the long-term plan:

19. **The workshop comes first.** It needs raw materials to build things, and at first they are all imported, so the
    mayor feels what importing costs. Local sources come after, one by one.
20. **Other places can supply materials too**, such as asteroid mining.
21. **Some buildings can only be built on Mars**, never imported. The first dome is one.
22. **Population milestones** unlock the first dome, the bigger domes and new plots.
23. **A dome is a bigger habitat** the mayor organizes with buildings inside.
24. **Every dome needs resources to keep its people alive, brought by train**, as in the colony prototype. Later that day:
    air and water by pipe, to one of the dome's four gates; the train brings food, and steel once Mars makes it.
25. **Two materials, steel and glass**, both made by the city's industry (docs/goods-market.md).
26. **The workshop makes the modules there are today, and power cable.** Only rovers are import-only for now.

Decided by the user Dec 22 2026, on when it opens:

27. **The Moon base first.** A city builds on Mars once it has the Moon base milestone and a claimed base site, in
    either order (`Launches.canBuildMars`): the cargo rocket, the crew rocket (on top of its
    Mars base lock) and the test yard's base levels. Till then their rows read "🔒 Moon base". The probe, the rover and
    its survey need no Moon base, and a claim stays the city's. A city that sent a rocket for its base before then goes
    on without one (`marsStarted`).

Taken as recommended, not asked (Dec 20): the crew lander brings 30 days of air, water and food for those aboard, and
a greenhouse grows more food; a "Send 4 home" button flies a lander home on the tanks; the lab and the greenhouse take 1
worker each; the crew rocket costs $6M (Dec 23; was $8M).

## Stage 3: the base (built, on the Moon's base engine)

The Mars base runs on the Moon's base engine (docs/base-engine.md): the same modules, names, life model, panels and
toolbar; Mars' differences are parameters (`shared/src/baseworld.ts` `MARS_BASE`).

### The mayor's way, survey to crew

1. The rover's survey is complete; its claimed site sets the city's first Mars plot (outlined in the city's colour).
2. The Launch panel's Mars base opens as soon as the rover has claimed a base site (its survey complete or not;
   launching pins the site). The first two rockets carry the starter loads (`MARS_BASE.kits`), as they are: a rover, ice
   mine, fuel plant, solar arrays and tanks; then a rover, battery, habitat, solar arrays, cable, water, oxygen and
   food. After them the mayor packs up to 30 t of crew, supplies, modules, steel, glass and rovers (docs/rockets.md,
   What a launch costs). One down before the survey is complete starts the base; the survey rover joins it once its
   survey is complete.
3. The rocket flies to Mars and waits in orbit. The Mars panel's base block shows it in orbit; the mayor picks the
   spot on the map and sends Land. Land reaches it a light time later, then the lander comes down over 30 s, drawn on
   everyone's map. The first comes down on the bare ground there; the rest on the free landing pad nearest the spot
   (none free: refused, as on the Moon).
4. Touchdown: machines roll off; modules stay packed as crates round the lander (the base's cargo); cable goes to
   the stock, goods to the stores or they stay aboard (Landers as stores, below). The first touchdown opens SMASH and
   FILL, and the parked survey rover joins.
5. Before crew, the Moon's toolbar places **blueprints** (Dec 21): pick a module with a crate on the plot, click a
   spot (the click's rules; machines may stand there). Each crate backs one blueprint (a crate used or scrapped takes
   its blueprint with it); Pick up takes one away; at most 24 a base; only their own mayor sees them. The panel's
   chips pick which machine to program. (Dec 21: the only machine is the rover, with the arm; the robots were merged
   into it, and "robot" below is a base rover.) A robot carrying a crate that DROPs facing any tile of a blueprint for
   it builds the module there (its footprint clear, the robot not on it), using the blueprint up; the blueprint lights
   up while a robot faces it holding its crate. DROP with no blueprint ahead sets the crate down, packed, on the tile
   ahead; facing a blueprint for another module it stops. Robots GRAB a module back into a crate, lay CABLE, and GRAB
   an empty cargo lander (nothing left aboard): scrapped into a storage tank crate, freeing its pad (the Moon's scrap).
   Machines charge on or next to a live grid.
6. With no crew the base runs on (no standby): solar arrays and batteries power their grids, the ice mine digs water,
   the fuel plant makes methane and oxygen into the storage tanks (each set to hold water, oxygen or methane in its
   module panel). The Moon's base panel, module panels and HUD show it all.
   On the way there, three milestone steps (Dec 22), each once per city and kept: **Power on** (a module runs on solar
   power), **First fuel** (the fuel plant's first methane), **Return fuel** (the tanks hold one crew member's fuel home:
   500 kg methane, 1,750 kg oxygen).
7. The first time the tanks hold everyone's fuel home (on Mars, on the way, aboard) and a powered habitat has room,
   the city wins the **Mars base milestone** (shared/src/marsmilestone.ts), kept for good. It unlocks the crew rocket
   (its Launch-panel row reads "🔒 Mars base" till then, its tooltip the fuel and room held and needed) and **Mars
   mission control** in the Earth city: 6x4, $30,000, one per city; while powered its city's industry pays 5% more tax
   (a budget line of its own). After that the crew rocket goes when the fuel and room are there. The mayor picks 1 to
   4 seats, launches, and lands it on a pad the same way. The crew bring 30 days of supplies.
8. With crew on Mars: no light delay, and the Moon's toolbar: modules from the cargo set up by click (on a blueprint of
   it just there: used up), Pick up, power
   lines, Scrap and Fly home in the module panel. Down to 3 days of any supply, a lander of up to 4 flies home on the
   tanks' fuel, and the next when it is so again; out of a supply with no way home, stranded 48 hours as on the Moon.

### Landers as stores

(Dec 22, the user: "leaving it on the lander is a better system, so landers are expensive boxes".) `LanderRec.aboard`,
`LifeBase.aboard`, `BaseWorld.landerHolds`: on for Mars, off for the Moon, which keeps its supply canisters.

- Any lander, cargo or crew, comes down with its goods aboard: water, oxygen, food, steel, glass. What the stores have
  room for moves in at once; the rest stays aboard, and moves in as room appears.
- No room is kept for anything. In a step, what the base makes goes into the stores first, then the landers fill what
  is left. Production never goes into a lander.
- The base uses its stores; it uses goods straight off a lander only when the stores have none. All of it counts as the
  base's.
- A lander with goods aboard can't be scrapped, nor fly home with no one, so it keeps its pad. Crates round it don't
  count.
- **Supply crates** (Dec 22, the user: "in an emergency deploy crates"). A crew lander that leaves with goods aboard (an
  evacuation, grounded crew, the mayor's Fly home with crew; empty landers first) leaves them there: in the stores as
  far as they fit, the rest in crates on the open ground nearest its pad (`BaseCore.liftOff`, `stowCrates`). They are
  the Moon's supply canisters, bigger, with kinds for steel and glass: water 1.25 t, oxygen 2 t, food 750 kg, steel or
  glass 5 t (`BaseWorld.crateKg`), at most 8 of a good (`CRATES_EACH`), the last with all the rest. Used up before the
  stores, never refilled, gone when empty. With no open ground the goods still count as the base's.
- The oxygen in the stores and in crates counts as fuel home, as canisters always did; not what is on a lander, but for
  the one leaving. Fuel is taken before the crates are put down.
- **No good is ever lost** (Dec 22, the user: "block it"). A store, tank, habitat, ice mine or supply crate can't be
  taken up or switched while the base's other stores have no room for what it holds (`lunarlife.ts` `noRoomWithout`):
  it is refused with nothing changed, its panel's buttons are disabled, and a rover's GRAB stops (`blocked`). The way
  out is **Empty** below. A battery's charge isn't a good.
- **Empty** (Dec 23, the user's yes), in a tank's or dry store's panel: the other stores take what they can, the rest
  is thrown away, and it holds nothing till its mayor picks again, so no lander or mine refills it
  (`BaseCore.emptyTank`). A second press, with the amount, and how much of it was for the flight home. No crew needed,
  as for switching.
- The HUD shows oxygen in two parts: to breathe, and for the flight home (1,750 kg a crew member outside the domes, held back first:
  `oxygenParts`). The warning and the evacuation go by the first. Methane is all for the flight home: one line.
- Two landers: the one that came first empties first. Its panel lists what is aboard.
- A launch needs no storage check: pads and the 3 on their way are the limit.
- A **dry store** holds what its mayor picks, as a tank does: food 3 t, steel 20 t or glass 20 t; a new one holds
  nothing till picked.
- An empty lander is scrapped into a storage tank, a dry store, or 5 t of steel (with room for it in the stores). A
  rover's GRAB always gives the tank.
- Old saves (`marsbase.json` before v 5): their stores hold food; canisters stay till used up;
  rockets in flight land by this rule.

### Where it lives

- Rules: `shared/src/baseworld.ts` (`MARS_BASE`), `shared/src/lunar.ts` and `shared/src/lunarlife.ts` (the engine's
  modules and life), `shared/src/marsbase.ts` (bounds, plot, machines' kit), `shared/src/rovervm.ts` (the new ops).
- Server: `server/src/basecore.ts` (the engine), `server/src/marsbase.ts` (`MarsBases`: landings, machines, crew
  flights; saved in `marsbase.json` v5), `server/src/marsrovers.ts` (survey rover joining, plot claims),
  `server/src/launches.ts` (the two rockets).
- Client: the Moon's panels and toolbar (`client/src/moonui.ts`; the one toolbar of every place: `client/src/toolbar.ts`, Mars' groups:
  `client/src/moontools.ts` `MARS_GROUPS`), Mars' art by `client/src/custom.ts` `MARS_ART`,
  `client/src/marsbaseart.ts` (landers on pads and coming down, ghosts, plots), `client/src/marsbasepanel.ts` (the
  base block), `client/src/marspanel.ts` (machine picking, landing).

### Defaults

| What                | Default                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| Cargo rocket        | $6M (Dec 23; crew or not, contents free), 30 t payload, at most 3 rockets on their way at once               |
| Rover               | 1 t, $0.5M; the arm (GRAB, DROP, CABLE), no sensors; the survey rover's 600 Wh battery (Dec 21: one kind)    |
| Modules             | the Moon's sizes, weights and power; free (Dec 23); the ice tent 5x5, 8 t, 10 kW, no workers                 |
| Battery             | 200 kWh, 50 kW in or out                                                                                     |
| Ice tent            | 10 t of water a sol, holds 500 kg (the Moon's `icemine`; see Ice tent)                                       |
| Fuel plant          | a sol takes 9 t of water, makes 4 t methane and 16 t oxygen                                                  |
| Storage tank        | water 5 t, oxygen 8 t or methane 2 t                                                                         |
| Dry store           | food 3 t, steel 20 t or glass 20 t                                                                           |
| Supplies            | water, oxygen, food (goods.ts): by the kg, 1 t a step, free, at most 10 t of each a rocket (Dec 22)          |
| Crew rocket         | $6M, up to 8 seats at 2.5 t each of the 30 t (all 8 leave 10 t), 14 days of supplies for those aboard        |
| Fuel home           | 500 kg methane + 1,750 kg oxygen a person; the way home takes as long as the flight out                      |
| Evacuation          | at 3 days of any supply left, one lander of up to 4 at a time, as far as the fuel goes                       |
| Machine grid charge | 60 Wh every 10 minutes on or next to a live grid                                                             |
| Light delay         | the real one; none while crew are on Mars                                                                    |
| Caps                | 8 machines, 3 rockets on their way, 600 cleared tiles a city and 6,000 in all, 8 wrecks, 20 crews going home |
| Plot                | the 64x64 plot holding the site                                                                              |
| Old saves           | bases from before the engine dropped (their cleared ground kept, their survey rovers parked again)           |

**The battery's look (Dec 25, the user).** Only its small status lights change: they come on blue one by one while it
charges, and are amber and go out one by one while it gives power; empty (1% or less, `BATTERY_EMPTY`) with nothing
charging it, they blink red together; full or with nothing to do, it is the plain picture. It is drawn as the Moon's
fuel cell plants are (`MAKING_LOOKS`, `modulesMaking`), on every mayor's base, by its own grid.

### Not built yet

- Wear and spare parts, rescue between bases.

## To try a finished base

A test server with `DEV_HOOKS=1 MISSION_SPEED=8640 LAUNCH_FAILS=0 ROCKET_WAIT=0 DATA_DIR=<a new folder>`, then
`npx tsx tools/src/mars-cities.ts <server> <the page's address> [city names]`: a city each with its base built and powered,
its tanks full, two crews of eight on Mars with a lander each, and a link to play it. It takes seconds a city, five
cities at most a save. Flights to Mars and home take about five minutes. `devBase` (net.ts) sets a base's `stock` and how
many minutes its flights `home` take. `SHOP_SPEED=60` has workshops build that many times faster, and `AIR_SPEED=300` has air plants fill a dome in
about 20 minutes.

## Stage 4: the workshop

### The workshop (built)

A module only Mars has (`shared/src/workshop.ts`, on the shared base engine: `BaseWorld.recipes`). It comes from Earth
as a crate, like the others.

- It builds on the spot, no crates (Dec 22, the user). The mayor picks a module in the toolbar and clicks: with none of
  it in stock, an outline goes there (`MarsPlan.shop`), and the workshop fills it in. What is in stock is used first.
- The outlines are its queue, in the order placed. Its panel lists them: the one being made with its progress and time
  left, then the rest with what they take, short figures red. A row flies the map to its outline; its × removes it.
- Query on an outline opens its panel: being built, its place in the queue or what holds it up, when it's done, its
  materials, and buttons to the workshop and to remove it.
- An outline holds its ground, and does nothing till it's done: no power, storage or links.
- It takes materials from the dry stores, or straight off a lander, as it goes: a building's steel first, its glass last
  (Dec 24, the user). Out of one, the building waits as far as it got, and the workshop goes on to the next in the queue
  it has materials for; it comes back once there is more. Removed, an outline gives back what went into it.
- A dome goes up in stages of its own (Dec 24, the user: domes are set pieces): the ground, the footing, the slab, the
  ribs with a crane, then the glass pane by pane (`dome_build.py`). Other outlines fill in from the ground up.
- Power cable is drawn as a line: the stock's first, then an outline for each tile.
- Pick up on a module it built gives back the steel and glass. An imported one goes back into a crate, as before; so
  does any a rover grabs.
- A rover standing where a module is finished drives off. One running a program is waited for.
- A rover's crate set down on an outline builds it, and what the workshop had taken comes back.
- It works only with both its workers and power. Nothing is lost while it stands still. With nothing to work on it
  draws no power.
- Two workshops work on the one queue, twice as fast.
- A small loader drives from it to what it builds and back: only a look, drawn by the page (`marsloader.ts`).
- Steel and glass come out of the city's stock when a cargo or crew rocket is packed, by the whole tonne. Packed steel
  comes on top of the 50 t the rocket takes. The rocket needs no room for them at the base.
- Finished modules can still be imported, free as all a rocket carries, as crates.

Defaults to confirm (Dec 22):

| What        | Default                                                                       |
| ----------- | ----------------------------------------------------------------------------- |
| Workshop    | 4x4, 12 t, 30 kW, 2 workers, both needed; shut down first when power is short |
| Pace        | 2 t an hour                                                                   |
| Outlines    | 24 modules (with the rovers' blueprints), 100 tiles of cable                  |
| One a base  | the lab: one outlined counts                                                  |
| Solar storm | its crew are indoors                                                          |

What each takes, tonnes (defaults to confirm). The steel and glass weigh what the item weighs:

| Item                  | Steel | Glass | Time   |
| --------------------- | ----- | ----- | ------ |
| Habitat               | 9     | 1     | 5 h    |
| Lab                   | 7     | 1     | 4 h    |
| Hydroponics           | 2     | 4     | 3 h    |
| Ice mine              | 8     | 0     | 4 h    |
| Fuel plant            | 6     | 0     | 3 h    |
| Battery               | 3     | 0     | 1.5 h  |
| Storage tank          | 1.5   | 0     | 45 min |
| Dry store             | 2     | 0     | 1 h    |
| Landing pad           | 3     | 0     | 1.5 h  |
| Solar array           | 0.5   | 1     | 45 min |
| Workshop              | 11    | 1     | 6 h    |
| Power cable, 20 tiles | 1     | 0     | 30 min |

Everything below is a proposal, except what Decided lists. A dome is too big for a crate: the workshop makes its parts
and it is put up on its spot, filling in as they arrive.

### Why build one before there are local materials

Materials weigh about what the finished module weighs, so importing them saves no rockets. Nor money: since Dec 23 all
a rocket carries is free, a finished module too, while steel and glass come out of the city's stock. The workshop pays
off through:

1. Buildings that can't be imported: domes first of all.
2. Later, materials that need no rocket.

Until the first dome, that is nothing but building on the spot with no rover or crate.

### Materials

Two, steel and glass (the user, Dec 22):

| Material | Used for                  | At first       | Later, on Mars                                | Later, from elsewhere |
| -------- | ------------------------- | -------------- | --------------------------------------------- | --------------------- |
| Steel    | every module, dome frames | the city's own | Smelter: iron-rich soil, hydrogen, much power | Asteroids             |
| Glass    | domes, greenhouses, solar | the city's own | Glassworks: sand, power                       |                       |

**What importing feels like.** With the prototype's glass figures and 30 t a rocket, the glass alone is 2 rockets for
a 7x7 dome (40 t), 4 for an 11x11 (100 t), 8 for a 15x15 (220 t) and 13 for a 19x19 (380 t). Each rocket costs $6M, 50
t of steel and its hydrogen, flies for days, and at most 3 are on their way at once. The first dome can be done on
imports; the big ones push the mayor to local glass and steel.

### Local sources

A **soil mine** digs sand and iron-rich soil for the glassworks and the smelter. Each source replaces one import, so
each one is felt. Smelting takes far more power than living does: power sets the pace. When both materials are made on
Mars, the workshop can make another workshop, and the base is **self-sustaining**: the milestone at the end of this
stage.

### Other locations

Asteroids: metal-rich ones for steel, others for water. The robot swarm prototype (branch
asteroid-robots) is a possible way to mine them; it hasn't been played yet. Phobos and Callisto came up in the shipyard
prototype. What each place gives should be something Mars is short of, or it is only another steel source.

## Stage 5: domes

### Population milestones

People living at the city's Mars base at once, each with a bed in a powered habitat (seats in parked landers don't
count). Each step is a milestone, kept for good even if they leave. The first three are in the game; the rest are first
guesses. They are entries in one list, `MARS_PEOPLE` in shared/src/marsmilestone.ts, each with what it unlocks:

| People | Unlocks                           |
| ------ | --------------------------------- |
| 8      | the workshop (built)              |
| 16     | the 7x7 dome (built)              |
| 40     | the 11x11 dome and a plot (built) |
| 100    | the 15x15 dome and a plot         |
| 250    | the 19x19 dome and a plot         |

- Its milestone is called **Mars workshop** (the user, Dec 24: "make it a clear milestone"): its row says what the
  workshop does, and reaching it is big news to the mayor and space news to everyone else.
- Till a city has 8, the workshop is locked in its rockets' cargo (`🔒 8 people on Mars`) and the server refuses it.
  Nothing else is held back, and a workshop may build another.
- A base that had a workshop, or one on its way, before the lock keeps it, and its city has the milestone.

8 is one full crew rocket in one habitat, 16 two in two. Crew rockets (8 seats) can fill the first domes; the later
milestones need the colony ship (docs/shipyard.md, branch shipyard: 20 colonists a ring).

### A second plot (branch mars-plot)

Built Dec 25. The user, Dec 24: 40 people unlock it, with the 11x11 dome. The rest are defaults to confirm.

- A base's land is a list of plots (`shared/src/plots.ts`): the first is its site's, the others are in the base's record
  as `plots` (absent for one plot: older saves are as they were). Power, pipes, track, building, landing and the rovers'
  arms go over all of it as one piece. A step of `MARS_PEOPLE` with `plots: n` lets a base have n more.
- **Claim a plot** in the top bar while there is one to claim, then a click on a plot beside the base. Free, for good,
  gone with the base. Its ground is as rough as any other.
- Not another city's (its site's plot or one more of its base's), not wholly in a polar band, not over the map's east or
  west edge: the map isn't drawn across it.
- Limits (domes, stations, pipe, track, tiles cleared) are a base's, however many plots.
- My base (H) and news go to the first plot.

### The first dome (branch mars-dome)

Built Dec 24. Rules: `shared/src/dome.ts` (rooms), `domebase.ts` (a base's domes together). Every number is a default to
confirm. Costs are the workshop's recipes (`baseworld.ts` MARS_BASE).

**A dome is one building on the map; its rooms are a list it keeps.** The world's building layer holds the dome's 7x7
footprint and nothing inside it. Each room is a kind and its top-left tile from the dome's own, saved in the base's
record. Chosen over buildings inside a building's footprint:

- One owner a tile stays true: pick up, clicks, wrecks, outlines and the map's updates need no new case.
- Taking a dome down can't leave a room behind, and its rooms move with its record.
- Bigger domes are another entry in `DOMES`; more kinds of rooms, entries in `ROOMS`.
- Pipes and trains link to the dome's gates and fill its store, whatever is inside. `domeFlows` works out each dome's use by itself.

The life engine sees a dome as a module on the grid; its rooms add to its power, beds and workers. A room is outlined and built by the
workshop as a module is, its outline naming its dome.

| What       | Tiles | Steel | Glass | Power | Does                                                                 |
| ---------- | ----- | ----- | ----- | ----- | -------------------------------------------------------------------- |
| Dome       | 7x7   | 20 t  | 40 t  | 3 kW  | four 2x2 spots round a square; at most 4 a base                      |
| Quarters   | 2x2   | 3 t   | 1 t   | 3 kW  | 24 beds                                                              |
| Greenhouse | 2x2   | 1.5 t | 2.5 t | 4 kW  | 2 workers, food for 24 people and 14 kg of air a day for 30 kg water |

A room goes to the free spot nearest the click (the user, Dec 24: the first greenhouse, 4x2, "sits very awkwardly in the dome").
Quarters have three looks, by the column they stand in (`roomImage`): a dome of them has each.
One greenhouse feeds one quarters: two of each is a dome of 48 that grows all its food. Against habitats, once full:

|                   | Habitats, 96 beds | Dome with 4 quarters | Hydroponics for 48 | 2 greenhouses |
| ----------------- | ----------------- | -------------------- | ------------------ | ------------- |
| Beds / people fed | 96 (9.6 habitats) | 96                   | 48 (4 bays)        | 48            |
| Materials         | 96 t              | 76 t                 | 24 t               | 8 t + dome    |
| Ground            | 86 tiles          | 49 tiles             | 32 tiles           | 8 in a dome   |
| Power             | 48 kW             | 15 kW                | 24 kW              | 8 kW          |
| Workers           | 0                 | 0                    | 12                 | 4             |

The prototype's 14 beds a quarters would make a full dome 1.4 t a bed, worse than a habitat's 1 t. A dome pays off only
as it fills: with three quarters it weighs the same a bed as habitats, with fewer it is heavier.

### The large dome (branch mars-dome11)

Built Dec 25: `dome11`, 11x11, from 40 people on Mars. The same code as the 7x7, another entry in `DOMES`; every number a
default to confirm.

- **Eight 2x2 spots round a 3x3 park.** What goes in the middle is not decided (the user, Dec 24: "nothing for now"), so
  nothing can be put there: a pond, lawns, trees and benches. The spots go round it as a pinwheel, the same from each
  gate, and leave a straight walk from every gate to the park. A dome full of quarters has all three looks.
- **The same rooms, gates, pipes, stations and rules.** At most 4 domes a base, both sizes together.
- **35 t of steel and 65 t of glass**, 50 hours of one workshop. Taken down, it needs that much room in dry stores.
- **It holds** 8 t of air, 6 t of water, 2 t of food: water and food twice the 7x7's, as its rooms; air less than by its
  floor (12 t) or volume (17 t), so that filling it isn't endless.

| Full of quarters     | Habitats | 7x7    | 11x11  |
| -------------------- | -------- | ------ | ------ |
| Beds                 | 10       | 96     | 192    |
| Materials, with them | 10 t     | 76 t   | 132 t  |
| ... a bed            | 1 t      | 0.79 t | 0.69 t |
| Tiles a bed          | 0.9      | 0.51   | 0.63   |
| Power a bed          | 0.5 kW   | 0.16   | 0.16   |

A day, once full. Power is for the dome, its rooms, two stations and the air plant; arrays at 20 degrees north by the
year's mean (2.9 kW each), batteries for a 12 hour night. (So more arrays than in the 7x7's own table below.)

|                           | 7x7, 96 people | 11x11, 4 quarters, 4 greenhouses, 96 | 11x11, 8 quarters, 192 |
| ------------------------- | -------------- | ------------------------------------ | ---------------------- |
| Air lost and breathed     | 181 kg         | 241 kg, 56 made inside               | 321 kg                 |
| Air plants, once full     | 15% of one     | 15% of one                           | 27% of one             |
| Water                     | 960 kg         | 1,080 kg                             | 1,920 kg               |
| Food: needed / grown      | 173 / 0 kg     | 173 / 173 kg                         | 346 / 0 kg             |
| Dome and rooms            | 76 t           | 132 t                                | 132 t                  |
| Power                     | 24 kW          | 43 kW                                | 42 kW                  |
| ... arrays and batteries  | 8 and 2        | 15 and 3                             | 15 and 3               |
| Filling, one plant / two  | 4 / 2 days     | 7 / 4 days                           | 7 / 4 days             |
| Cut off, first to run out | water, 3 days  | water, 6 days                        | water, 3 days          |

Where the base is pinched:

1. **Oxygen for the flight home.** A base keeps 1.75 t for each of its crew before its air plants get any, but none for
   those who live in a dome: Mars is their home (Dec 25, the user; 192 of them would take 42 tanks). Nor does a crew rocket
   wait for their fuel. Moved out of a dome into a habitat, they count again.
2. **Water.** One ice mine beside a fuel plant at full power leaves 973 kg a day: too little for either. It takes a second
   mine, or a fuel plant that rests.
3. **Food.** Eight quarters eat what eight greenhouses in other domes grow, or 16 hydroponics bays. The train is no limit:
   250 kg a round, a round every few minutes.
4. **Ground.** 11x11 fits a plot easily, 15x15 with a station at every gate: four of those take a fifth of it.
   But it needs all its ground clear: on the plot it was tried on there are 4 rocks and drifts under one on average (1.6
   under a 7x7), and 31 places in 2,916 with none. Rovers clear them.

### Inside a dome

Zones on Mars are buildings with a purpose (the user, Dec 22). The mayor picks what a dome needs and places it. The
buildings agreed Dec 19, by purpose:

| Purpose | Buildings   |
| ------- | ----------- |
| Living  | quarters    |
| Food    | greenhouse  |
| Trade   | shops       |
| Health  | clinic, gym |
| Leisure | park        |

Machines stay outside: only what people need goes under the glass. Homes and jobs come from the buildings, as in the
prototype (branch mars-colony-proto, its README has every figure).

### Life support: the dome's challenge

Decided by the user (Dec 24): the challenge of a dome is making its life support sustainable, so building what makes its
oxygen and the rest is part of the first dome. Air and water reach it by pipe, food by train. Surviving Mars is an
inspiration, not a model to copy. The rest of this section is a proposal.

**The problem in our numbers.** One fuel plant makes 16 t of oxygen a sol and one ice mine digs 10 t of water; a person
breathes 0.84 kg and drinks 0.5 kg a day. Breathing alone would never be a challenge. So a dome needs **air**, which is
mostly nitrogen and argon, not the tanks' pure oxygen, and it needs a lot of it.

| Need  | Made by                                 | The catch                                                                 |
| ----- | --------------------------------------- | ------------------------------------------------------------------------- |
| Air   | Air plant (new, outside)                | takes power, and oxygen the crew's fuel home needs too                    |
| Water | Ice mine                                | the fuel plant, the air plant's oxygen and the greenhouses all draw on it |
| Food  | Greenhouse, in a dome                   | takes the spot of a quarters: a full living dome can't feed itself        |
| Power | Solar arrays and batteries, on the grid | a dome needs it every night                                               |

1. **Filling.** A finished dome is empty. It takes 5 t of air before anyone can live in it. Its gauge fills as air comes.
2. **Leaking.** It loses 2% of its air a day (100 kg), people or not, so it is never finished with.
3. **Its own stores.** Each dome keeps some air, water and food. Pipes and the train top them up; they are what it lives on when
   those or a plant stop.
4. **The balance.** The dome's panel shows, for each need, made and used a day and how long the store lasts. Numbers only.
5. **Falling short.** Low air, water or food: nobody new moves in, then people move to free beds elsewhere in the base,
   then the base's own rules (evacuation). No new way to die.
6. **Sustained.** A dome that lives 5 sols on what Mars makes, with nothing from Earth used, earns a milestone. (The
   11x11 dome waits for its 40 people only.)

**The order for the first dome:** air plant and pipe, station and track; the dome; fill it with air; water and food in store;
quarters; people.

Later: dust storms that dim the sun for days, wear and spare parts.

#### The rules (`shared/src/domelife.ts`; every number a default to confirm)

- **Air** is one number, 5 t when full. A dome opens when it is full. Under 90% nobody new moves in; under 80% everyone
  goes, till it is full again. A person breathes 0.84 kg a day out of it.
- **The air plant**: 3x3, 9 t of steel, 30 kW, no workers. At full power it makes 1,200 kg a day, a quarter of it oxygen
  from the base's tanks, and holds 1 t, each its own. Full, it stands still and draws nothing.
- **Water**: a dome holds 3 t. A person there uses **10 kg** a day (see below), a greenhouse 30 kg. People drink first.
- **Food**: a dome holds 1 t. A greenhouse stops when there is no room.
- **Falling short**: under 2 days of water or food nobody new moves in; under 1 day as many leave as leaves the rest a
  day. With no bed elsewhere they stay, and the base's own rules hold.
- **Mars-made or not**: every stock carries one more number, how much of it came from the Earth. What Mars made is used
  first. So a reserve flown in and left alone costs nothing, and a dome has used the Earth's goods only when it had to.
  Air made of the Earth's oxygen, and food grown on its water, count as the Earth's.
- **Sustained**: 5 sols with people there, open, nothing short and nothing of the Earth's used. Any of those starts it over.

#### Is it a real job? (Dec 24, worked out with the game's Mars sun, at 20 degrees north)

One dome, a day. Power is for the dome, its rooms, the station and the air plant; batteries carry the night.
(Worked out with the train bringing it all; a pipe adds 0.1 t of steel a tile.)

|                                 | 24 people, 2 greenhouses | 48 people        | 96 people       |
| ------------------------------- | ------------------------ | ---------------- | --------------- |
| Air lost and breathed           | 120 kg, 28 made inside   | 140 kg           | 181 kg          |
| Air plants, once full           | 8% of one                | 12% of one       | 15% of one      |
| Water                           | 300 kg                   | 480 kg           | 960 kg          |
| Food: needed / grown            | 43 / 86 kg               | 86 / 0 kg        | 173 / 0 kg      |
| Dome and rooms                  | 72 t                     | 68 t             | 76 t            |
| Air plant, 2 stations, 20 track | 23 t                     | 23 t             | 23 t            |
| Arrays and batteries to live    | 5 and 2 (13.5 t)         | 5 and 1 (10.5 t) | 6 and 2 (15 t)  |
| ... to fill it night and day    | 14 and 3 (30 t)          | 12 and 3 (27 t)  | 14 and 4 (33 t) |
| **Rockets of 30 t**             | **4**                    | **4**            | **4**           |
| All from the Earth, for 30 days | 10 t                     | 18 t             | 35 t            |
| Cut off, first to run out       | water, 10 days           | water, 6 days    | water, 3 days   |

- **Filling** takes 4 days with one plant at full power, 2 with two, about 10 by daylight alone.
- **Reachable with 16 people**: it needs 6 of them (2 in the workshop, 4 in two greenhouses), 4 rockets of materials and
  about 50 hours of workshop time.
- **Food is what decides**: a dome feeds itself with a greenhouse for each quarters: two and two, 48 people. A full dome of 96
  needs four greenhouses in other domes or 8 hydroponics bays.
- **Farther north it is harder**: at 40 degrees an array gives under a third as much in winter as in summer.

Where the first numbers failed, and what is proposed:

1. **Water** at the crew's 0.5 kg a day was nothing beside an ice mine's 10 t a sol. At 10 kg (drinking and washing) a full
   dome takes 960 kg, all that is left of one mine beside a fuel plant at full power (973 kg). In the rules; the habitats'
   crew still use 0.5.
2. **Oxygen** isn't a catch: the air takes at most 45 kg a day, of the 16 t a fuel plant makes. Left as it is: the plant's
   price is its power, and air made of it needs the fuel plant and the ice mine to be there.

#### A dome's people are crew

- The base's crew stays one number. A dome has a count of those of them who live there, never a list of its own. So
  arrivals (crew rockets only), return fuel, evacuation, storms and the housing rule work as they did.
- Dome beds are filled before habitats. Those in a dome live on its stores; the rest on the base's. If a dome runs out and
  there is no bed elsewhere, its people live on the base's.
- Greenhouse workers are dome people with no other job, taken by themselves.
- The base gives a dome only what it can spare: it keeps 4 days for its own crew and the oxygen for the flight home of all but the domes' people.
- If the base's own tanks run dry, its emergency stands for the dome's people too, as before.
- **The limit is evacuation**: 24 people need 42 t of oxygen and 12 t of methane, and three crew landers on pads. A base
  without them strands the rest, by the rules it had already.

### Pipes

Decided by the user (Dec 24): one shared pipe carries air and water, and ends at one of a dome's four gates. How
(`shared/src/marspipe.ts`; to confirm):

- **The mayor lays it by hand**, with its own tool, as track: 0.1 t of steel a tile, at most 200 tiles, made by the
  workshop. It joins the pipe beside it, and crosses a straight power line or track at a right angle.
- **What a piece of pipe carries**: the air of every air plant it touches, and, touching a tank for water or an ice mine,
  water, out of the base's one shared stock. Those it touches anywhere on their edge; domes only at their gates.
- **It flows all the time**, at each life step: air as the plants make and hold it, water up to what the dome holds, shared
  by the room each dome has. No most a pipe can carry.
- An air plant with no pipe fills up and stands still; a dome with none gets no air and no water. Their panels say so.
- **On the map** a pipe is a tile kind for each shape (`tiles.ts` PIPEBASE + the sides it goes on at, as buried power
  lines), and four for its crossings, which count as the power line or track they cross too. Drawn by
  `art/prototype/mars/pipe.py`.
- **An air plant has a port wherever a pipe goes into it** (the user, Dec 24: "so it looks like they are physically
  connected"): a valve house on its slab, any tile of its edge. So has a dome's gate.

### Ice tent

Decided by the user (Dec 25): on Mars the ice mine is an **ice tent**, in name and picture only (the module is still
`icemine`, its numbers unchanged). A see-through tent over icy ground; three mirrors throw the sun on it; the vapour
freezes in a cold trap beside it. No pit, no hauling, so a pipe has something to go into. The Moon keeps its mine.

- Its name and blurb are `MARS_BASE.defs.icemine`'s. Art: `art/prototype/mars/icetent.py`, drawn by `ICE_TENT` in
  `client/src/custom.ts`.
- The light from the mirrors shows only while it runs with the sun up. Without sun the mirrors are dull and it works on, on
  battery. Frost grows on the trap while it runs.
- It has a port wherever a pipe goes in, as the air plant: 20 tiles.

### Trains

- Robot trains bring a dome its food, from the base's freight station to one at the dome's gate. Air and water come by pipe (above; Dec 24, the user).
- Soil and steel go by train too (Steel, below).
- A dome cut off from its trains lives on its stores until they run out.

How (`shared/src/marsfreight.ts`; to confirm):

- **The mayor lays the track** by hand, as on the Earth: 0.1 t of steel a tile, at most 200 tiles. It links itself up.
- **Freight stations** (Dec 24, the user: enclosed, long, at the gates; `shared/src/marsstation.ts`): a closed hall, 5x2, 5 t
  of steel and 1 t of glass, 2 kW, the track through its outer row and out of both its short ends. Against a dome's gate it
  is that dome's, turned to suit, its airlock on the gate; anywhere else it is the base's own, with a loading dock. One tool:
  near a free gate it goes there by itself.
- **Trains run by themselves.** The base's station (its train with it, at most 2 a base) loads food from the base's stores,
  which need no track. Its train, a maglev, goes to the station of every dome on its piece of track, the
  nearest next, and back. One train a piece of track. A station without power or switched off isn't served.
- **Track goes from station to station**, and through them: it joins a hall at its two ends only. A gate (the tile outside
  the middle of each side of a dome) takes a pipe or a station. The train stops in the middle of the hall, out of sight.
- **A dome is taken up after its stations.**
- **Saves from before** (3x2 stations beside their track, 4 t of steel): each becomes the base's new one, over the track it
  loaded at or on its own ground; where none fits, its steel comes back. Track stays. A dome that had track to its bare
  gate gets no food until it has a station there.
- **What a round brings**: up to 250 kg of food, shared by the room each dome has. It comes up to 60% of a dome's store; what it grows over 80% goes back to the base.
- **Where a train is** follows from its line and the server's clock, as the Earth's passenger trains (`trainround.ts`, the
  same code), and what it brought from the rounds it has done. Its way along the track is theirs too (`trackline.ts`).
  It leaves a hall by the far end where the way on is there, else backs out by the end it came in at.
- **Track joins the track beside it.** It crosses a power line or a pipe at a right angle. Power reaches a dome
  anywhere on its edge; the gates are for stations and pipes.

### Steel made on Mars

Live since Dec 25 (`shared/src/marssteel.ts`; every number a default to confirm). Two buildings and the train between
them; any base can make steel, one on poor ground less.

- **The start is an iron meteorite** (the user, instead of a research tech). Each base has one: a dark, shiny rock 6 to 24
  tiles past a corner of its first plot, always on the same tile, on clear ground a rover can get to, never on a plot beside
  the base or on another base's. The milestone, listed once a base has the workshop, says to find a source of iron (the user,
  Dec 25); nothing says where. Query names it. A rover of the base's picks it up and sets it down
  at the workshop (or anywhere on the base: the workshop takes it from there). The workshop, with power and its crew, melts
  it in 4 hours, before what is outlined: 1 t of steel, and the milestone `marssteel`, for good. That unlocks the soil mine and the
  smelter, and freight stations and track where the 16-people milestone hasn't yet.
- A rover lost with it leaves it on the nearest free ground, or it is back where it was. Another city's rover can't take it.
  Another base's plot over it: it lies elsewhere. A base from before gets one as its save loads.
- **Soil mine**: 9x9 (the user, Dec 25), all of it clear ground, as a dome's; 8 t of steel, 2 workers, 10 kW. 60 t of soil a day (30 t till the user's "twice as fast", Dec 25) on average ground (14.5% iron), more or less by the
  iron under it; it holds 60 t.
- **Smelter**: 4x4, 20 t of steel, 2 workers, 60 kW. 60 t of soil a day into 6 t of steel and 2.4 t of oxygen, for 300 kg of water; it holds
  60 t of soil and 10 t of steel. The oxygen goes to the tanks by itself.
- With one of its two workers either does half. Both are off at night unless their mayor has them on. With nothing to do
  (full; no soil, no water) they stand idle and draw nothing.
- **Measured** (Dec 25, a test base on 13.8% iron): one mine and one smelter brought 2.85 t a day running day and night, about 1.5 t with
  nights off, at half of today's pace. Day and night is 70 kW: 23 clean solar arrays and 5 batteries for these two alone.
- **Their docks are in them** (`marsstation.ts` DOCKS): a hall over the track, which goes through the building's own tiles and out at both
  ends: the mine's along its south row, the smelter's down its east column.
- **One train a piece of track**, as for food: from the base's station round the domes, mines and smelters on it, with a car
  for each thing they give or take. A round moves up to 5 t of soil to the smelters and 2 t of steel to the dry stores, as
  far as there is room; what has none stays. A mine or smelter standing still is still served.
- Taken up, a mine leaves its heap on the ground; a smelter's steel goes to the stores, which need the room.
- **The iron in the ground** is Mars Odyssey's gamma-ray map (5 degrees; `marsironmap.ts`, made by `tools/src/gen-mars-iron.ts` from
  the PDS data set ODY-M-GRS-5-ELEMENTS-V1.0: Boynton et al. 2007, JGR Planets 112, E12S99), 10.6 to 19.3%. It measured
  no farther than about 45 to 57 degrees from the equator: beyond, the map goes over to the edge's average. Its map view
  shows at every zoom and on the globe.
- Glass still comes from the Earth. A glassworks would take the same soil.

### In the Earth city

Space rewards must show. A Mars quarter grows with the colony's population, and in the space view the colony's lights
show on Mars' night side.

## Build order

One step at a time, each playable by itself:

1. **Workshop** (built Dec 22): the module, the materials as goods in the Mars cargo list, recipes for today's modules.
   Unlocked by 8 people on Mars. Live since Dec 24, before the first dome (the user's call).
2. **First dome** (built Dec 24): the 16-people milestone, the 7x7 built by the workshop, quarters and greenhouse, and its life support:
   the air plant, filling, leaking, the dome's own stores.
3. **Pipes and trains** (built Dec 24): pipes for air and water, track and stations for food. Goes live together with step 2.
4. **Local steel** (built Dec 25), then glass: soil mine, smelter; a glassworks. The base is self-sustaining.
5. **Growth**: 11x11 and up, new plots, the other buildings inside.
6. **Colony ship**: docs/shipyard.md.
7. **Asteroids**, or another source.

## Open questions

1. **Milestones.** The people counts above.
2. **Colonists.** Only by rocket and ship, or births too? Do they pay taxes into the Earth city's budget?
3. **Running out.** Does a dome out of air lose people as in the prototype, or fly them home as the base does?
4. **Limits.** Domes, people and trains a colony, with about a dozen colonies running for months.
5. **Abandoned city.** What happens to its colony?

## Ideas not picked

Dome mechanics from Dec 19 (industry heat, people and plant balance), the search for life in drilled cores (Dec 22), the
methane fuel station, colonies trading with each other, marsquakes and dome breaches.
