# Mars base and colony

Status: stage 3 (the base) is built on branch `mars-base`. Every number in it is a default to confirm (listed at the
end of stage 3). Stage 4 (the colony) is still a proposal.

## The plan

Mars comes in five stages, each its own kind of challenge:

1. **Probe** (live): the `mars` mission, a satellite in orbit.
2. **Rover** (live, docs/mars-rover.md): a programmed rover on the real Mars map. One survey a city. Its last goal
   claims a 5x5 **base site** it drilled (4x4 before Dec 22), which becomes its first landing pad.
3. **Base** (built): robots, then crew, on the city's first Mars plot.
4. **Colony**: the base grows into a settlement: zones in domes, run by the city simulation.
5. **Terraforming**: later, not in this doc.

The Moon asks whether you can keep a base alive. Mars asks whether you can manage without Earth's help, because help
is days away.

## Decided

Decided by the user Dec 18 2026:

1. **Robots first.** The base starts with uncrewed landers bringing robots and a fuel plant. The robots are programmed
   as the rover is, and each program waits the real light time. Crew come later.
2. **No launch windows.** Flights go any time; the trip takes longer the further Mars is (`flightMsAt`).
3. **One colony per city.** No shared Mars city.
4. **The colony is zones in domes**, run by the city simulation. No cars. All new art.
5. **One clock for the whole solar system** (`marsClock`, `marsSubsolarPoint` in sun.ts: a sol is 24 h 39 m).

Decided by the user Dec 20 2026:

6. **One rover survey, then the base.** No more survey rovers once the survey is complete. A rover lost before its
   survey was complete can still be replaced. The finished survey rover joins the base with its first cargo.
7. **The cargo rocket** (`marscargo`) is the next launch from Earth. The mayor packs a 30 t manifest (20 t till Dec 22). In orbit, the
   mayor picks where it lands, with the light delay.
8. **The crew rocket** (`marscrew`) is shown from the start. It stays locked until the tanks hold the fuel to fly
   everyone home.
9. **Robot-assisted building** uses the rover's VM, light delay, battery and wear, plus new instructions: GRAB, DROP,
   CABLE. After the first cargo touches down, every machine also gets SMASH (break the rock ahead) and FILL (fill the
   sand ahead). The rover test yard has levels for them (hidden from players without a city on /rovers), locked till
   the city can build on Mars (16, Dec 22), told by the news of whichever comes last.
10. **Cleared rocks and sand are everyone's.** Every city's map and machines see a cleared tile as clear. Machines
    can clear anywhere they can drive, even outside their plot, within a cap per city and in all.
11. **Fuel pace.** A modest first base fills a crew's fuel home in about a day. Every site fills at the same speed:
    the ice's depth is shown, but it doesn't change the yield, because no city can survey for a better site.
12. **Prices kept**: the cargo rocket $4M plus what it carries; a first useful base costs about $13.5M.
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

Decided by the user Dec 22 2026:

16. **The Moon base first.** A city builds on Mars once it has the Moon base milestone and a claimed base site, in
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
2. The Launch panel's Mars base opens as soon as the rover has claimed a base site (its survey complete or not; launching
   pins the site). The first two rockets carry the starter loads (`MARS_BASE.kits`), as they are: a rover, ice mine, fuel
   plant, solar arrays and tanks; then a rover, battery, habitat, solar arrays, cable, water, oxygen and food. After
   them the mayor packs up to 30 t of crew, supplies, modules and rovers (docs/rockets.md, What a launch costs). One down
   before the survey is complete starts the base; the survey rover joins it once its survey is complete.
3. The rocket flies to Mars and waits in orbit. The Mars panel's base block shows it in orbit; the mayor picks the
   spot on the map and sends Land. Land reaches it a light time later, then the lander comes down over 30 s, drawn on
   everyone's map. The first comes down on the bare ground there; the rest on the free landing pad nearest the spot
   (none free: refused, as on the Moon).
4. Touchdown: machines roll off; modules stay packed as crates round the lander (the base's cargo); cable and
   supplies go to the stock and stores. The first touchdown opens SMASH and FILL, and the parked survey rover joins.
5. Before crew, the Moon's toolbar places **blueprints** (Dec 21): pick a module with a crate on the plot, click a spot
   (the click's rules; machines may stand there). Each crate backs one blueprint (a crate used or scrapped takes its
   blueprint with it); Pick up takes one away; at most 24 a base; only their own mayor sees them. The panel's chips
   pick which machine to program. (Dec 21: the only machine is the rover, with the arm; the robots were merged into
   it, and "robot" below is a base rover.) A robot carrying a crate that DROPs facing any tile of a blueprint for it builds the
   module there (its footprint clear, the robot not on it), using the blueprint up; the blueprint lights up while a
   robot faces it holding its crate. DROP with no blueprint ahead sets the crate down, packed, on the tile ahead; facing
   a blueprint for another module it stops. Robots GRAB a module back into a crate, lay CABLE, and GRAB an empty cargo
   lander: scrapped into a storage tank crate, freeing its pad (the Moon's scrap). Machines charge on or next to a live
   grid.
6. With no crew the base runs on (no standby): solar arrays and batteries power their grids, the ice mine digs water,
   the fuel plant makes methane and oxygen into the storage tanks (each set to hold water, oxygen or methane in its
   module panel). The Moon's base panel, module panels and HUD show it all.
   On the way there, three milestone steps (Dec 22), each once per city and kept: **Power on** (a module runs on solar
   power), **First fuel** (the fuel plant's first methane), **Return fuel** (the tanks hold one crew member's fuel home:
   500 kg methane, 1,750 kg oxygen).
7. The first time the tanks hold everyone's fuel home (on Mars, on the way, aboard) and a powered habitat has room,
   the city wins the **Mars base milestone** (shared/src/marsmilestone.ts), kept for good. It unlocks the crew rocket
   (its Launch-panel row reads "🔒 Mars base" till then, its tooltip the fuel and room held and needed) and **Mars
   mission control** in the Earth city: 6x4, $30,000, one per city; while powered its city's industry pays 5% more
   tax (a budget line of its own). After that the crew rocket goes when the fuel and room are there. The mayor picks 1 to 4 seats, launches, and lands it on a pad the same way. The crew bring 30
   days of supplies.
8. With crew on Mars: no light delay, and the Moon's toolbar: modules from the cargo set up by click (on a blueprint of
   it just there: used up), Pick up, power
   lines, Scrap and Fly home in the module panel. Down to 3 days of any supply, a lander of up to 4 flies home on the
   tanks' fuel, and the next when it is so again; out of a supply with no way home, stranded 48 hours as on the Moon.

### Where it lives

- Rules: `shared/src/baseworld.ts` (`MARS_BASE`), `shared/src/lunar.ts` and `shared/src/lunarlife.ts` (the engine's
  modules and life), `shared/src/marsbase.ts` (bounds, plot, machines' kit), `shared/src/rovervm.ts` (the new ops).
- Server: `server/src/basecore.ts` (the engine), `server/src/marsbase.ts` (`MarsBases`: landings, machines, crew
  flights; saved in `marsbase.json` v2), `server/src/marsrovers.ts` (survey rover joining, plot claims),
  `server/src/launches.ts` (the two rockets).
- Client: the Moon's panels and toolbar (`client/src/moonui.ts`), Mars' art by `client/src/custom.ts` `MARS_ART`,
  `client/src/marsbaseart.ts` (landers on pads and coming down, ghosts, plots), `client/src/marsbasepanel.ts` (the
  base block), `client/src/marspanel.ts` (machine picking, landing).

### Defaults

| What                | Default                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| Cargo rocket        | $6M (Dec 23; crew or not, contents free), 30 t payload, at most 3 rockets on their way at once               |
| Rover               | 1 t, $0.5M; the arm (GRAB, DROP, CABLE), no sensors; the survey rover's 600 Wh battery (Dec 21: one kind)    |
| Modules             | the Moon's sizes, weights and power; free (Dec 23); the ice mine 5x5, 8 t, 10 kW, no workers                 |
| Battery             | 200 kWh, 50 kW in or out                                                                                     |
| Ice mine            | 10 t of water a sol, holds 500 kg                                                                            |
| Fuel plant          | a sol takes 9 t of water, makes 4 t methane and 16 t oxygen                                                  |
| Storage tank        | water 5 t, oxygen 8 t or methane 2 t                                                                         |
| Supplies            | water, oxygen, food (goods.ts): by the kg, 1 t a step, free, at most 10 t of each a rocket (Dec 22)          |
| Crew rocket         | $8M, 1 to 4 seats, brings 30 days of supplies for those aboard                                               |
| Fuel home           | 500 kg methane + 1,750 kg oxygen a person; the way home takes as long as the flight out                      |
| Evacuation          | at 3 days of any supply left, one lander of up to 4 at a time, as far as the fuel goes                       |
| Machine grid charge | 60 Wh every 10 minutes on or next to a live grid                                                             |
| Light delay         | the real one; none while crew are on Mars                                                                    |
| Caps                | 8 machines, 3 rockets on their way, 600 cleared tiles a city and 6,000 in all, 8 wrecks, 20 crews going home |
| Plot                | the 64x64 plot holding the site                                                                              |
| Old saves           | bases from before the engine dropped (their cleared ground kept, their survey rovers parked again)           |

### Not built yet

- More plots, wear and spare parts, rescue between bases, and the methane station in the Earth city.

### Payoff (proposal)

- Science from staffed labs (built).
- A milestone: a base that runs a stretch of sols with no evacuation and the fuel for everyone's trip home.
- In the Earth city (it must show): a **Mars mission control** building; a **methane fuel station** that cuts nearby
  pollution, from what the fuel plant taught.

## To try a finished base

A test server with `DEV_HOOKS=1 MISSION_SPEED=8640 LAUNCH_FAILS=0 ROCKET_WAIT=0 DATA_DIR=<a new folder>`, then
`npx tsx tools/src/mars-cities.ts <server> <the page's address> [city names]`: a city each with its base built and powered,
its tanks full, two crews of eight on Mars with a lander each, and a link to play it. It takes seconds a city, five
cities at most a save. Flights to Mars and home take about five minutes. `devBase` (net.ts) sets a base's `stock` and how
many minutes its flights `home` take.

## Stage 4: the colony (proposal, to confirm)

### Zones in domes

- The colony grows from the base, on the Mars map around the site. It is the city's colony, not a second city: same
  mayor, same money.
- **Domes** are buildings, in a few sizes. Zones can be placed only inside a dome, and grow only there.
- The zones are the Earth's three: residential, commercial and industrial, with all new Mars art in the oblique view
  (stacked habitats, workshops, printers, greenhouses).
- A dome needs air, water, power and heat. It draws them from the base's stocks through the life model, per colonist.
  The colony stays a survival game as it grows.

### No cars

Proposal: inside a dome everyone walks, so every zone in a dome reaches every other one there, with no roads.
**Tubes** (pressurized corridors) link domes for people. **Freight robots** run outside on tracks between domes, mines
and the pads, like freight rail. There's no traffic sim, but tubes and tracks have a capacity that shows.

### Colonists

- Every colonist is flown there: no free migration as on Earth. A residential zone has room; colonists fill it.
- They arrive on landers (4 seats) or on a larger **colony ship** (new, needs research), on flights of 1 to 8 real days.
- The Earth city shapes who goes (proposal): education sends scientists, industry sends engineers, size sends more
  people. The Earth city loses the few who leave.
- Later, births on Mars. The first Mars-born colonist is a milestone.
- Unhappy colonists fly home if a fuelled lander has seats.

### Pace

- The Earth's simulation already steps every 5 s for growth, taxes and upkeep, with a slower calendar on top
  (constants.ts `TICK_MS`, `STEPS_PER_MONTH`). Proposal: the colony steps at the same pace, so zones grow and money
  flows within hours, while its calendar is the real sol. No game years on Mars.

### Independence

- Each need (air, water, food, power, parts) shows how much the colony makes itself.
- Cargo from Earth costs more as the colony grows, which pushes towards making things locally.
- Milestones: first Mars-born, food all local, fully independent. Independence opens stage 5.

### Colonies together

- Ice is shallow near the poles and the sun is better at the equator (`iceAt`), so no site has everything.
- Colonies of different cities can link by freight track or pipeline and trade water for power, or the like.

### Disasters

Marsquakes (hazards.bin already has them everywhere), dome breaches, dust storms, cold snaps. Players learn the causes
themselves.

### In the Earth city

A **Mars quarter** or Mars-glass buildings, with more of them as the colony grows. In the space view, the colony's
lights on Mars' night side.

## Open questions

1. **Sim pace.** Zones on Mars step every 5 s like the Earth's, under a real-sol calendar? Or slower?
2. **Money.** Do the colony's taxes and costs go into the Earth city's budget, or does the colony have its own?
3. **Getting there.** Without cars, are people tubes, freight tracks and walking inside domes enough? Do tubes have a
   capacity?
4. **Domes.** Which sizes, and how many zones does each hold? Are domes capped per colony, to keep the server
   bounded?
5. **Colonists.** Do they come only on landers and a colony ship, with zones filling only with real arrivals? How fast
   are births?
6. **Robots.** How much of the base build is programming? All placing and cabling by program, or only some jobs, with
   the rest by click as on the Moon?
7. **Fuel before crew.** Return fuel for every seat before any crew launch?
8. **Rescue.** No rescue from Earth, only from landers already on Mars?
9. **Radiation, perchlorates, spare parts.** Which go in at first, and what does a radiation dose do?
10. **Storms.** How often, and is a global storm meant to end a base that hasn't prepared?
11. **The sim on Mars.** It runs on the Earth only today. Run the Earth's sim for the colonies too, or write a small
    sim of its own? This is the biggest piece of work.
12. **Server cost.** About a dozen colonies running for months: what caps the colonists, domes and history (see
    the long-running-server and map-performance notes)?
13. **Abandoned city.** Its colonists fly home and the colony becomes a monument, as on the Moon?
14. **Research.** Which research gates the cargo lander, the fuel plant, domes and the colony ship?
15. **Earth rewards.** Which buildings in the city does each milestone give?
