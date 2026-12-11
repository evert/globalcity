# Rockets and missions

Status: design, not built. Step 1 of the spaceflight roadmap (at the end of this document).

## Goal

Today the spaceport does one thing: a Moon launch, a flat $3,000,000, with a lander that always carries up to 30 t.
This step brings two changes:

- **Mission types.** A launch can put up a weather satellite, a communications satellite or a lunar orbiter, as well
  as a Moon lander. Each has its own destination, payload and reward.
- **The player builds the rocket.** They stack stages from a few parts, and real rocket physics decides how far it
  gets: the fuel budget, called delta-v (Δv), worked out with the rocket equation, plus thrust-to-weight. A bigger
  payload, or one going further, needs a much bigger rocket. The puzzle is staging: dropping empty tanks on the way up.

Flights keep working the way they do now: worked out from the clock, at the real pace (`lunar.ts`: `flightAt`,
`flightPoint`). The rocket decides whether the payload gets there, and what the launch costs.

This must be our own game in the genre: the mechanics are fair game, but no names, characters or art from existing
games. Parts get plain names that say what they are.

## Decided

Decided Dec 10 2026.

1. **Rockets that fall short still launch, and fail.** The player is warned first.
2. **Parts are bought**, not built by the city's industry.
3. **The numbers are realistic:** rockets of thousands of tonnes are normal, with presets to keep it approachable.
4. **There are several mission types** (below).
5. **Satellites don't wear out,** but space hazards can destroy them by chance (below).

## Mission types

| Mission                  | Where it goes                     | Δv (m/s) |                         Payload | Flight   | What it does                                                                                                                          |
| ------------------------ | --------------------------------- | -------: | ------------------------------: | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Weather satellite        | polar orbit, 800 km up            |    9,700 |                             2 t | 15 min   | The weather on the globe (below), and storm warnings: floods, tornadoes, tropical storms and blizzards do half the damage in the city |
| Communications satellite | geostationary orbit, 35,786 km up |   13,310 |                             4 t | 5 h 30 m | Productivity: the city's tax income goes up 10% (`COMMS_INCOME_BONUS`)                                                                |
| Lunar orbiter            | orbit 111 km over the Moon        |   13,400 |                             2 t | 76 h     | Science for the world's research pool, like 10 universities at standard funding                                                       |
| Moon lander              | the Moon's surface                |   15,300 | the cargo packed (base modules) | 103 h    | Delivers modules to the city's Moon base, as today                                                                                    |

The rewards are first proposals, to tune against the simulation.

**Rules**

- Every mission needs a powered spaceport and the Space missions research, as Moon launches do now.
- A city has one launch in flight at a time, of any type.
- A satellite or orbiter never wears out: it works until a space hazard destroys it (below), or until the city is
  gone. If the mayor starts afresh, the city's satellites go with it.
- A city has at most one satellite of each kind. Once it has one, that mission is done: its card says so, and the
  server refuses a second. A failed launch doesn't count, so the player can try again.
- So there are at most three satellites per city. That bound matters for a server that runs for months.
- Since a satellite lasts a long time, tune its reward for that: a working satellite should be worth about what a
  building of its price would be.
- A Moon base keeps its three landings (`MAX_LAUNCHES`) and its 90 t of cargo in all (`BASE_PAYLOAD_MAX`).
  Satellite launches don't count towards these.

**The weather on the globe.** Today the 🌦 Weather button shows the real weather (the hour's clouds, NOAA's
forecast) on the zoomed-out flat map and on the globe alike. With this step, the globe's clouds become the weather
satellite's: its city's mayor sees them on the globe, with the Weather button there. Without one, the globe has no
clouds and no Weather button; its tooltip on the flat map says a weather satellite brings the weather to the globe.
The flat map's weather stays for everyone, and so does the snow on the ground. Losing the satellite to a hazard takes
the clouds off the globe until a new one is up.

**Space hazards.** Space is a risk, like the natural disasters on the ground (`disasters.ts`). Two hazards, checked
in real time, since the game's clock runs far too fast for them:

| Hazard        | How often                                                                        | What it hits                                                                                                       |
| ------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Debris strike | each satellite in Earth orbit: 1 chance in 1,000 per real day (about 3% a month) | that one satellite                                                                                                 |
| Solar storm   | a world event, about every 3 real months                                         | every satellite at once, each lost with 1 chance in 10; the geostationary ring, out of the Earth's shelter, 1 in 5 |

- A satellite expects to last about a year and a half: long enough to be worth it, short enough that losing one
  happens.
- A loss gets a news line, as disasters do ("☄️ Debris destroyed Toronto's weather satellite"). Its effect stops,
  and its slot opens for a new launch.
- A solar storm is told to every player online, with a sunward glow on the space view while it lasts, and its
  losses are listed in the news.
- The rates are first guesses, to tune by play.

**In the space view:** working satellites circle the Earth, in polar orbits and on the geostationary ring, as dots
coloured by city. A lunar orbiter circles the Moon. It's the same drawing as the landers in flight now.

## The fuel budget

Each mission is a list of legs, and each leg needs this much Δv (m/s). The climb includes gravity and drag losses,
so every stage can be worked out with its vacuum efficiency (specific impulse, Isp).

| Leg                          | Δv (m/s) | Notes                                                                                            |
| ---------------------------- | -------: | ------------------------------------------------------------------------------------------------ |
| Climb to Earth orbit         |    9,400 | the launch and a parking orbit 185 km up (9,700 to a polar orbit: no help from the Earth's turn) |
| Transfer to geostationary    |    2,440 | the burn onto the transfer orbit                                                                 |
| Circularise at geostationary |    1,470 | the burn at the top of it, with the turn to the equator                                          |
| Trans-lunar injection        |    3,150 | the burn out of Earth orbit towards the Moon                                                     |
| Lunar orbit insertion        |      850 | slowing into orbit 111 km over the Moon                                                          |
| Descent and landing          |    1,900 | from lunar orbit to the ground, with a margin to hover                                           |

| Mission                  | Legs                                                         | In all |
| ------------------------ | ------------------------------------------------------------ | -----: |
| Weather satellite        | climb (polar)                                                |  9,700 |
| Communications satellite | climb, transfer, circularise                                 | 13,310 |
| Lunar orbiter            | climb, trans-lunar injection, lunar orbit insertion          | 13,400 |
| Moon lander              | climb, trans-lunar injection, lunar orbit insertion, descent | 15,300 |

Stages burn from the bottom up. A stage's Δv is `Isp × g0 × ln(full mass / empty mass)`, where the masses include
everything above it. It goes into the current leg; whatever is left over carries on into the next leg. A stage is
dropped when its tanks run dry.

**Rules on thrust**

- At liftoff, the first stage needs a thrust-to-weight ratio (TWR) of at least 1.2 in Earth's gravity.
- Any later stage that still burns during the climb needs a TWR of at least 0.7 in Earth's gravity, otherwise it
  falls back before it reaches orbit.
- A lander: only the top stage lands. It needs landing legs and a TWR of at least 2 in the Moon's gravity
  (1.62 m/s²) when the descent starts. A stage below it that reaches lunar orbit with fuel to spare is dropped there,
  its fuel unused.

## Parts

Prices are first guesses. With the launch fee below, a 30 t landing costs a little more than a launch does today.

**Engines.** Every engine in a stage must burn the same fuel as that stage's tanks.

| Part               | Fuel            | Thrust (kN) | Isp (s) | Mass (t) |   Price |
| ------------------ | --------------- | ----------: | ------: | -------: | ------: |
| Booster engine     | kerosene–oxygen |       7,000 |     295 |      8.5 | $60,000 |
| Upper-stage engine | hydrogen–oxygen |       1,000 |     425 |      1.6 | $40,000 |
| Lander engine      | hypergolic      |         100 |     315 |      0.4 | $15,000 |

**Tanks.** A tank's price includes its fuel. Fuel costs per tonne: kerosene–oxygen $150, hydrogen–oxygen $600,
hypergolic $2,000.

| Part                       | Fuel (t) | Empty (t) | Tank price |
| -------------------------- | -------: | --------: | ---------: |
| Large kerosene–oxygen tank |      400 |        16 |    $30,000 |
| Small kerosene–oxygen tank |      100 |         5 |    $10,000 |
| Large hydrogen–oxygen tank |      120 |        11 |    $40,000 |
| Small hydrogen–oxygen tank |       30 |       3.5 |    $12,000 |
| Hypergolic tank            |        8 |       0.6 |     $6,000 |

**Other parts**

| Part         | Mass (t) |   Price | Notes                                 |
| ------------ | -------: | ------: | ------------------------------------- |
| Landing legs |      2.5 | $50,000 | the top stage only; needed to land    |
| Interstage   |        1 |       — | every stage gets one, dropped with it |

**Launch fee:** every launch also pays $250,000 for the pad and crew.

### Reference designs

These are the cheapest (satellites) or lightest (landers) designs a brute-force search found over these parts that
meet all the rules above. Prices include the launch fee.

| Mission                  | Liftoff mass |    Price | Stages, from the bottom                                                                                                                                                          |
| ------------------------ | -----------: | -------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Weather satellite        |        260 t | $430,000 | 1 booster engine + 2 small kerosene tanks · 1 upper engine + 1 small hydrogen tank                                                                                               |
| Communications satellite |        570 t | $600,000 | 1 booster engine + 1 large kerosene tank · 1 upper engine + 3 small hydrogen tanks · 1 upper engine + 1 small hydrogen tank                                                      |
| Lunar orbiter            |        530 t | $570,000 | 1 booster engine + 1 large kerosene tank · 1 upper engine + 2 small hydrogen tanks · 1 upper engine + 1 small hydrogen tank                                                      |
| Moon lander, 8 t         |      1,950 t |   $1.65M | 4 booster engines + 3 large kerosene tanks · 5 upper engines + 4 large hydrogen tanks · 1 upper engine + 3 small hydrogen tanks · 1 lander engine + 2 hypergolic tanks + legs    |
| Moon lander, 30 t        |      5,630 t |    $3.9M | 10 booster engines + 9 large kerosene tanks · 14 upper engines + 12 large hydrogen tanks · 1 upper engine + 1 large hydrogen tank · 4 lander engines + 4 hypergolic tanks + legs |

For scale, a Saturn V weighed about 2,970 t and landed a 15 t lunar module. The 30 t lander is about twice that,
which is right for twice the cargo. Engines are the second stage's cost: its 14 engines are what the 0.7 rule asks
for. A bigger upper-stage engine could be a later part.

The Launch panel offers these as presets, so players don't have to design anything. Tinkering is for those who want
to save money or carry more.

## The Launch panel

The spaceport's Launch panel (`client/src/moonui.ts`, `LaunchPanel`) becomes:

1. **The mission:** four cards (weather satellite, communications satellite, lunar orbiter, Moon lander). Each says
   what it does, its Δv and, for a satellite, whether the city already has one working.
2. **The payload:** fixed for a satellite or orbiter. For a lander it is the cargo, packed as today.
3. **The rocket:**
   - one row per stage, from the bottom up, with + and − for each engine and tank, and the landing legs on the top
     stage;
   - buttons to add or remove a stage, and a menu to pick the mission's preset or a saved design;
   - a player keeps up to 5 named designs, for any mission.
4. **The mission bar:** one bar split into the mission's legs, filled as far as this rocket gets with this payload.
   Each stage's share is shaded, and it is red where the fuel runs out. Next to it: the liftoff mass, the liftoff
   TWR and the price.
5. **Advice in words** where the rocket falls short, worked out from the check, for example: "The lander stage runs
   dry 600 m/s above the Moon", or "Stage 1 can't lift off: TWR 0.9, it needs 1.2".
6. **Launch.** A rocket that falls short asks the player to confirm, naming where it will fail.

It all updates as the player changes the mission, the payload or the rocket, since the check is cheap shared code.

**For now (Dec 10): only the mission.** The panel is the four mission cards (each with its price and flight time, or
"in place"), what the picked mission does, the lander's cargo, and Launch on the mission's ready-made rocket. The
rocket designer (`client/src/rocketui.ts`, items 3 to 6 above) was too hard to use as built and waits for later; the
server still takes any design.

## When a rocket falls short

It launches and fails. A failed launch costs its money and its payload. A lander that fails **does not use up one of
the base's three landings**: losing a slot to an experiment would be too harsh.

Where it fails decides what happens. Each outcome is a function of the mission's time, like the flight itself.

| Runs short in                                  | What happens                                                                                                         |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| The climb                                      | Falls back: lost over the ocean.                                                                                     |
| The transfer or circularisation                | Stuck in the wrong orbit, of no use. It circles, visible in the space view, for a week of real time, then re-enters. |
| Trans-lunar injection                          | Stuck in Earth orbit, as above.                                                                                      |
| Lunar orbit insertion                          | Swings past the Moon and back out, lost.                                                                             |
| The descent (or no legs, or too little thrust) | Crashes on the Moon. A crater mark on the Moon page, near the site picked.                                           |

Each failure gets a news line, as launches do now. Choosing the landing site already happens in lunar orbit
(`moonSite`), so a lander with fuel for orbit but not for the descent still asks for a site, then crashes there.

## The code

**New: `shared/src/rockets.ts`.** Pure functions, unit-tested:

- `PARTS`: the tables above.
- `LEGS`: the legs and their Δv.
- `RocketDesign`: `{ name?: string; stages: { engines: Partial<Record<EngineId, number>>; tanks: Partial<Record<TankId, number>>; legs?: boolean }[] }`,
  from the bottom up, with caps: at most 6 stages, 20 of any part in a stage.
- `checkDesign(d: unknown): string | null`: the shape, fuels that match, the caps.
- `flyDesign(d, payloadT, legs): RocketReport`.
  - Per stage: its mass, Δv, TWR and the legs it covers.
  - For the rocket: the legs it completes, `failsIn: Leg | null`, the shortfall in m/s, why
    (`'fuel' | 'twr' | 'legs'`), the liftoff mass and the price.
  - The panel draws from it, the server decides from it, and so do the tests.
- `PRESETS`: the reference designs, per mission.

**New: `shared/src/missions.ts`.** The mission types:

- `MISSIONS`: per type, its legs, its payload (fixed tonnes, or the cargo), its flight timeline, its effect and how
  long it works.
- Timelines for the satellites and the orbiter: a climb of 10 minutes, then the transfer coast for the communications
  satellite. The orbiter follows the Apollo timeline as far as lunar orbit insertion.
- `satelliteAt(kind, ms)`: where a satellite is, for drawing.

**`shared/src/lunar.ts`**

- `checkManifest` drops the fixed `PAYLOAD_PER_LAUNCH` check. Keep `BASE_PAYLOAD_MAX` and the unique-module rule.
- `LAUNCH_COST` goes: the price is the launch fee plus the rocket's price from `flyDesign`.

**`shared/src/protocol.ts`**

- `launch` gains `kind: MissionKind` (default `'lander'`) and `rocket: RocketDesign`. With no rocket the server flies
  the mission's preset (for a lander, the one that fits the cargo), so a client that has not reloaded keeps working.
- `MissionInfo` gains `kind` and `failsIn?: Leg`, so that every client draws the outcome.
- The world's satellites (kind, city, colour, launched) go to every client, for the space view.
- A new message, `{ t: 'saveRocket'; design: RocketDesign | null; slot: number }`, and the welcome sends the saved
  designs.

**New: `server/src/launches.ts`.** Every launch, of any type, goes through here: it checks the spaceport and the one
launch in flight, prices the rocket and stores the mission with its outcome (`failsIn`). It owns the working
satellites (per city, per kind), rolls the space hazards (seeded, testable) and saves them like the Moon bases. Landers hand over to
`moonbases.ts` on arrival, as they do now.

**`server/src/moonbases.ts`**

- `MAX_LAUNCHES` counts only landers that did not fail.
- A mission that fails never delivers its manifest. The landing step skips it, and the crash places a mark.
- Old missions in saves have no `kind` (they are landers) and no `failsIn`, so they fly as they always did.

**`server/src/sim.ts`:** the effects.

- Weather satellite: the globe's clouds are a client matter (below); the server halves the damage of floods, tornadoes, tropical storms and blizzards in the city.
- Communications satellite: the city's tax income goes up by `COMMS_INCOME_BONUS` (10%). Income rather than demand:
  a reward that scales with the city, worth a launch this expensive.
- Lunar orbiter: science into the world's pool every tick, as a university's goes.

**`server/src/players.ts`:** `rockets?: RocketDesign[]`, at most 5, kept through a fresh start like `bodiesSeen`.

**Client**

- The new Launch panel.
- The globe's clouds and Weather button only with the city's weather satellite (`spacetex.ts`: `cloudsOn`; `ui.ts`:
  the Weather button in globe mode).
- In `globe.ts`: satellites in orbit, and failed flights' outcomes (a rocket left circling the Earth, one swinging
  past the Moon).
- A crater mark on the Moon page.
- The city's working satellites in its stats or info panel.

**Tests**

- `flyDesign` against hand-worked numbers: a single stage, leftover Δv carrying into the next leg, each TWR rule,
  each place a rocket can fall short.
- Every preset reaches its mission's goal with its payload.
- Server:
  - a failed launch charges money, keeps the base's landing slot, and delivers nothing;
  - one launch in flight per city;
  - a second satellite of a kind is refused, but a retry after a failure is not;
  - a fresh start removes the city's satellites;
  - each effect applies once its satellite is in place, and stops when a hazard destroys it;
  - the welcome and updates tell the mayor's client its satellites, for the globe's weather;
  - the hazards' rates, with a seeded random source;
- An old save's missions load and land.

**Art:**

- A satellite sprite for each kind, in the oblique view like the other buildings' art, for the panel and the space
  view.
- Optional: a small side-on rocket drawing in the panel, stacked from part sprites in the game's palette (the
  sprite-ai MCP), so the design is visible as it is built.

## Order of work

1. `rockets.ts` and `missions.ts`, with their tests.
2. The server: `launches.ts`, the protocol, Moon landers moved onto it with presets (no change for players yet).
3. The Launch panel: missions (the rocket designer later).
4. Satellites: their effects and drawing.
5. Failures: their drawing and the crater.

## The spaceflight roadmap

1. **Rockets, missions and the fuel budget** (this document).
2. **Planned burns:** flights stay paths worked out from the clock, with the player placing burns in the space view.
   No physics ticking on the server: a mission is a few burns, and every position comes from the time.
3. **Launch windows and other destinations** from `solar.ts`, starting with Mars, whose window opens every 26
   months. Its coast of about 7 months raises the question of speeding up time.
4. **Later:** crews, docking, stations, rescue missions.
