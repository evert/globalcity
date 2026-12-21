# Mars base and colony

Status: stage 3 (the base) is built on branch `mars-base`. Every number in it is a default to confirm (listed at the
end of stage 3). Stage 4 (the colony) is still a proposal.

## The plan

Mars comes in five stages, each its own kind of challenge:

1. **Probe** (live): the `mars` mission, a satellite in orbit.
2. **Rover** (live, docs/mars-rover.md): a programmed rover on the real Mars map. One survey a city. Its last goal
   claims a 4x4 **base site** it drilled.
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
7. **The cargo rocket** (`marscargo`) is the next launch from Earth. The mayor packs a 20 t manifest. In orbit, the
   mayor picks where it lands, with the light delay.
8. **The crew rocket** (`marscrew`) is shown from the start. It stays locked until the tanks hold the fuel to fly
   everyone home.
9. **Robot-assisted building** uses the rover's VM, light delay, battery and wear, plus new instructions: GRAB, DROP,
   CABLE. After the first cargo touches down, every machine also gets SMASH (break the rock ahead) and FILL (fill the
   sand ahead). The rover test yard has levels for them (hidden from players without a city on /rovers).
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

Taken as recommended, not asked (Dec 20): the crew lander brings 30 days of air, water and food for those aboard, and
a greenhouse grows more food; a "Send 4 home" button flies a lander home on the tanks; the lab and the greenhouse take 1
worker each; the crew rocket costs $8M.

## Stage 3: the base (built)

### The mayor's way, survey to crew

1. The rover's survey is complete; its claimed site sets the city's first Mars plot (outlined in the city's colour).
2. The Launch panel shows the Mars cargo rocket, and the crew rocket locked. The mayor packs the cargo rocket from
   machines, modules, cable and supplies, each with its weight and price, up to 20 t.
3. The rocket flies to Mars (the planet-flight time) and waits in orbit. The Mars panel's base block shows it in
   orbit; the mayor picks the landing spot in the plot on the map and sends Land. Land reaches it a light time
   later, then the lander comes down over 30 s, drawn on everyone's map.
4. Touchdown: machines roll off, packed modules stand round the lander as crates, cable goes into the stock, and
   supplies go into the crew's stores. The first touchdown opens SMASH and FILL, and the parked survey rover joins as
   Rover 1.
5. The panel's chips pick which machine to program: each keeps its own program, log and battery. Robots GRAB a
   crate, DROP it as a module (with a ghost of where it goes) and lay CABLE. Machines charge on or next to a live
   grid.
6. Solar arrays and batteries power what touches them or is cabled to them. The ice mine digs water, the fuel plant
   turns it into methane and oxygen, and tanks hold them. The base block shows stock, power, the rates a sol, and
   the crew rocket's fuel held against needed.
7. The crew rocket unlocks once the tanks hold everyone's fuel home (on Mars, on the way, aboard) and a powered
   habitat has room. The mayor picks 1 to 4 seats, launches, and lands it in the plot the same way.
8. With crew on Mars: no light delay. The mayor clicks a crate, then a spot, to set it down; Pack up turns a clicked
   module back into a crate; Lay cable lays and lifts cable from the stock. The crew staff greenhouses, then labs;
   labs add science. "Send 4 home" flies a lander home on the tanks.

### Where it lives

- Rules: `shared/src/marsbase.ts` (cargo, ground, power, fuel), `shared/src/marscrew.ts` (crew, supplies,
  evacuation), `shared/src/rovervm.ts` (the new ops).
- Server: `server/src/marsbase.ts` (`MarsBases`, saved in `marsbase.json` beside `marsrovers.json`),
  `server/src/marsrovers.ts` (survey rover joining, plot claims), `server/src/launches.ts` (the two rockets).
- Client: `client/src/marsbaseart.ts` (map drawing, plots), `client/src/marsbasepanel.ts` (the base block),
  `client/src/marspanel.ts` (machine picking, landing, crew tools), `client/src/moonui.ts` (manifest, crew rocket).

### Defaults to confirm

| What                | Default                                                                                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cargo rocket        | $4M, 20 t payload, at most 3 rockets on their way at once                                                                                                                     |
| Robot / rover       | 1 t each, $0.5M / $1.5M; robot battery 400 Wh, rover as the survey rover's                                                                                                    |
| Solar array         | 2x2, 1.5 t, $0.2M, 10 kW with the sun overhead                                                                                                                                |
| Battery             | 3x2, 3 t, $0.4M, 200 kWh, 50 kW in or out                                                                                                                                     |
| Ice mine            | 5x5, 8 t, $1M, 10 kW, 10 t of water a sol at any depth, holds 500 kg                                                                                                          |
| Fuel plant          | 3x3, 6 t, $1.5M, 20 kW; a sol takes 9 t of water, makes 4 t methane and 16 t oxygen                                                                                           |
| Tanks               | 2x2, 1.5 t, $0.15M; methane 2 t, oxygen 8 t, water 5 t                                                                                                                        |
| Cable               | a 1 t drum, $50k, lays 50 tiles                                                                                                                                               |
| Habitat             | 3x3, 10 t, $2M, 5 kW, holds 10 crew (powered fully or not at all)                                                                                                             |
| Lab                 | 3x3, 8 t, $2M, 3 kW, 1 worker, the Moon's science an hour a worker                                                                                                            |
| Greenhouse          | 4x2, 6 t, $1.5M, 6 kW, 1 worker; grows food for 4, takes 5 kg water a day                                                                                                     |
| Supplies            | water, oxygen, food: 1 t units, $0.1M each; kept up to 20 t each                                                                                                              |
| Crew use a day      | the Moon's: 0.84 kg oxygen, 0.5 kg water, 1.8 kg food a person                                                                                                                |
| Crew rocket         | $8M, 1 to 4 seats, brings 30 days of supplies for those aboard                                                                                                                |
| Fuel home           | 500 kg methane + 1,750 kg oxygen a person; the way home takes as long as the flight out                                                                                       |
| Evacuation          | at 3 days of any supply left (or no room in a powered habitat), one lander of up to 4 a step                                                                                  |
| Machine grid charge | 60 Wh every 10 minutes on or next to a live grid                                                                                                                              |
| Light delay         | the real one; none while crew are on Mars                                                                                                                                     |
| Cargo landing       | 30 s from Land reaching Mars to touchdown                                                                                                                                     |
| Caps                | 8 machines, 40 modules and crates, 400 cable tiles, 8 cargo landers (the oldest taken apart), 600 cleared tiles a city and 6,000 in all, 8 wrecks, 20 crews on their way home |
| Plot                | the 64x64 plot holding the site's middle                                                                                                                                      |
| New op costs        | GRAB 5 Wh/60 s, DROP 20 Wh/600 s, CABLE 2 Wh/60 s, SMASH 25 Wh/900 s, FILL 15 Wh/600 s                                                                                        |

### Not built yet

- More plots, dust storms, radiation, wear and spare parts, rescue between bases, a milestone, and the Earth city
  buildings (Mars mission control, methane station).
- Crew lost: news only; no standby or plaque as on the Moon yet.
- A machine's ground holds only its own base's things: near another city's base it may drive through its modules.

### Payoff (proposal)

- Science from staffed labs (built).
- A milestone: a base that runs a stretch of sols with no evacuation and the fuel for everyone's trip home.
- In the Earth city (it must show): a **Mars mission control** building; a **methane fuel station** that cuts nearby
  pollution, from what the fuel plant taught.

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
