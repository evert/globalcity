# Rockets: design your own Moon rocket

Status: design, not built. Step 1 of the spaceflight roadmap (at the end of this document).

## Goal

Today a Moon launch is a flat $3,000,000 and a lander always carries up to 30 t. This step makes the player build the
rocket. They stack stages from a few parts, and real rocket physics decides how far it gets: the fuel budget, called
delta-v (Δv), worked out with the rocket equation, plus thrust-to-weight. A bigger payload needs a much bigger rocket.
The puzzle is staging: dropping empty tanks on the way up.

The flight itself does not change: the same Apollo timeline, path and drawing (`lunar.ts`: `flightAt`, `flightPoint`).
The rocket only decides whether the lander gets there, and what the launch costs.

This must be our own game in the genre: the mechanics are fair game, but no names, characters or art from existing
games. Parts get plain names that say what they are.

## The fuel budget

A Moon landing has four legs. Each needs this much Δv (m/s). The climb includes gravity and drag losses, so every
stage can be worked out with its vacuum efficiency (specific impulse, Isp).

| Leg                   |   Δv (m/s) | Notes                                                  |
| --------------------- | ---------: | ------------------------------------------------------ |
| Climb to Earth orbit  |      9,400 | the launch and the parking orbit, 185 km up            |
| Trans-lunar injection |      3,150 | the burn out of Earth orbit towards the Moon           |
| Lunar orbit insertion |        850 | slowing into orbit 111 km over the Moon                |
| Descent and landing   |      1,900 | from lunar orbit to the ground, with a margin to hover |
| **In all**            | **15,300** |                                                        |

Stages burn from the bottom up. A stage's Δv is `Isp × g0 × ln(full mass / empty mass)`, where the masses include
everything above it. It goes into the current leg; whatever is left over carries on into the next leg. A stage is
dropped when its tanks run dry.

**Rules on thrust**

- At liftoff, the first stage needs a thrust-to-weight ratio (TWR) of at least 1.2 in Earth's gravity.
- Any later stage that still burns during the climb needs a TWR of at least 0.7 in Earth's gravity, otherwise it
  falls back before it reaches orbit.
- The stage that starts the descent needs landing legs and a TWR of at least 2 in the Moon's gravity (1.62 m/s²).

## Parts

Prices are first guesses, set so that a 30 t landing costs a little more than a launch does today.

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

The payload is the cargo the player already packs (`Manifest`, the base modules), now with no fixed 30 t limit. The
base's 90 t in all (`BASE_PAYLOAD_MAX`) and its three launches (`MAX_LAUNCHES`) stay as they are.

### Reference designs

These are the lightest designs a brute-force search found over these parts that meet all the rules above, for a
four-stage stack: boosters, upper stage, injection stage, lander.

| Payload landed | Liftoff mass | Price | Stages, from the bottom                                                                                                                                                          |
| -------------: | -----------: | ----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|            8 t |      1,950 t | $1.4M | 4 booster engines + 3 large kerosene tanks · 5 upper engines + 4 large hydrogen tanks · 1 upper engine + 3 small hydrogen tanks · 1 lander engine + 2 hypergolic tanks + legs    |
|           30 t |      5,630 t | $3.7M | 10 booster engines + 9 large kerosene tanks · 14 upper engines + 12 large hydrogen tanks · 1 upper engine + 1 large hydrogen tank · 4 lander engines + 4 hypergolic tanks + legs |

For scale, a Saturn V weighed about 2,970 t and landed a 15 t lunar module. The 30 t design is about twice that,
which is right for twice the cargo. Engines are the second stage's cost: its 14 engines are what the 0.7 rule asks
for. A bigger upper-stage engine could be a later part.

The Launch panel offers these two as presets, "Light lander" and "Heavy lander", so players don't have to design
anything. Tinkering is for those who want to save money or carry more.

## The Launch panel

The spaceport's Launch panel (`client/src/moonui.ts`, `LaunchPanel`) gets a Rocket section above the cargo:

- **Stages:** one row per stage, from the bottom up. Each row has + and − for each engine and tank, and the landing
  legs on the top stage. Buttons add or remove a stage, and a menu picks a preset or a saved design.
- **The mission bar:** one bar split into the four legs, filled as far as this rocket gets with this cargo. Each
  stage's share is shaded, and it is red where the fuel runs out. Next to it: the liftoff mass, the liftoff TWR and
  the price.
- **Advice in words** where the rocket falls short, worked out from the check, for example: "The lander stage runs
  dry 600 m/s above the Moon", or "Stage 1 can't lift off: TWR 0.9, it needs 1.2".
- **Saving:** a player keeps up to 5 named designs.

It all updates as the player changes the cargo or the rocket, since the check is cheap shared code.

## When a rocket falls short

Recommendation: let it launch, after a clear confirm that names where it will fail. Failure is the lesson that makes
designing worth it. A failed launch costs its money and cargo, but **does not use up one of the base's three
launches**: losing a slot to an experiment would be too harsh.

Where it fails decides what happens. Each outcome is a function of the mission's time, like the flight itself.

| Runs short in                                  | What happens                                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| The climb                                      | Falls back: lost over the ocean. A news line.                                                                  |
| Trans-lunar injection                          | Stuck in Earth orbit. It goes on circling, visible in the space view, for a week of real time, then re-enters. |
| Lunar orbit insertion                          | Swings past the Moon and back out, lost.                                                                       |
| The descent (or no legs, or too little thrust) | Crashes on the Moon. A crater mark on the Moon page, near the site picked.                                     |

Choosing the landing site already happens in lunar orbit (`moonSite`), so a lander with fuel for orbit but not for
the descent still asks for a site, then crashes there.

## The code

**New: `shared/src/rockets.ts`.** Pure functions, unit-tested:

- `PARTS`: the tables above.
- `RocketDesign`: `{ name?: string; stages: { engines: Partial<Record<EngineId, number>>; tanks: Partial<Record<TankId, number>>; legs?: boolean }[] }`,
  from the bottom up, with caps: at most 6 stages, 20 of any part in a stage.
- `checkDesign(d: unknown): string | null`: the shape, fuels that match, the caps.
- `flyDesign(d, payloadT): RocketReport`. Per stage: its mass, Δv, TWR and the legs it covers. For the rocket: the
  legs it completes, `failsIn: Leg | null`, the shortfall in m/s, why (`'fuel' | 'twr' | 'legs'`), the liftoff mass
  and the price. The panel draws from it, the server decides from it, and so do the tests.
- `PRESETS`: the reference designs.

**`shared/src/lunar.ts`**

- `checkManifest` drops the fixed `PAYLOAD_PER_LAUNCH` check. Keep `BASE_PAYLOAD_MAX` and the unique-module rule.
- `LAUNCH_COST` goes; the price comes from `flyDesign`. Keep a flat fee, such as $500,000 for the pad and crew, so
  that a launch is never cheap.

**`shared/src/protocol.ts`**

- `launch` gains `rocket: RocketDesign`. With no rocket the server flies the preset that fits the cargo, so a client
  that has not reloaded keeps working.
- `MissionInfo` gains `failsIn?: Leg`, so that every client draws the outcome.
- A new message, `{ t: 'saveRocket'; design: RocketDesign | null; slot: number }`, and the welcome sends the saved
  designs.

**`server/src/moonbases.ts`**

- `launch` validates with `checkDesign`, prices with `flyDesign`, and stores the outcome on the mission record
  (`failsIn`).
- `MAX_LAUNCHES` counts only missions that did not fail.
- A mission that fails never delivers its manifest. The landing step skips it, and the crash places a mark.
- Old missions in saves have no `failsIn`, so they fly as they always did.

**`server/src/players.ts`:** `rockets?: RocketDesign[]`, at most 5, kept through a fresh start like `bodiesSeen`.

**Client**

- The Rocket section in `LaunchPanel`.
- In `globe.ts`, failed flights draw their outcome: a rocket left circling the Earth, one swinging past the Moon.
- A crater mark on the Moon page.

**Tests**

- `flyDesign` against hand-worked numbers: a single stage, leftover Δv carrying into the next leg, each TWR rule,
  each place a rocket can fall short.
- The presets reach the ground with their payloads.
- Server: a failed launch charges money, keeps the launch slot, and lands no cargo.
- An old save's missions load and land.

**Art (optional):** a small side-on rocket drawing in the panel, stacked from part sprites in the game's palette
(the sprite-ai MCP), so the design is visible as it is built.

## Open questions

1. Let short rockets launch (recommended above), or block them?
2. Should parts be built by the city's industry, not bought? It ties space to the economy, but it is a bigger step;
   it could come later.
3. Keep realistic numbers, so that rockets of thousands of tonnes are normal, or soften the budget? Realistic fits
   the game's Apollo timeline and gravity model; the presets keep it approachable.

## The spaceflight roadmap

1. **Rockets and the fuel budget** (this document).
2. **Planned burns:** flights stay paths worked out from the clock, with the player placing burns in the space view.
   No physics ticking on the server: a mission is a few burns, and every position comes from the time.
3. **Launch windows and other destinations** from `solar.ts`, starting with Mars, whose window opens every 26
   months. Its coast of about 7 months raises the question of speeding up time.
4. **Later:** crews, docking, stations, rescue missions.
