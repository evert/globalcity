# Missions

Status: built on branch `rockets` (Dec 13 2026), with moon-survival and the inbox merged in.

## Goal

A city's spaceport flies a chain of missions. Each one unlocks the next, and the chain ends at the Moon base
(docs/moon-survival.md):

```
probe ─┬─ weather satellite
       ├─ communications satellite
       └─ crewed orbit ── Moon landing ── Moon base landers
```

The first plan had players build rockets from parts, with a fuel budget (Δv) worked out by the rocket equation. That
designer was too hard to use, so it is gone (Dec 13): each mission has a fixed price and flight time, and a launch
sometimes fails.

## Decided

Decided Dec 10 2026, and changed Dec 13:

1. **Per city.** Each city works through the chain itself. A fresh start begins it again.
2. **Fixed prices, a small chance of failure.** A launch fails on its climb with a chance that starts at 20% and
   drops by 5 points for each of the city's launches that made it, down to 5%. A failure costs the money and leaves
   the mission still to do. Crew always get away safely (the launch escape tower).
3. **The probe is temporary.** It beeps in orbit for a few days, then burns up. Reaching orbit unlocks crewed flight
   and both satellites.
4. **Two satellites**, as planned on Dec 10: weather and communications. They don't wear out, but space hazards can
   destroy them. A city has at most one of each. The lunar orbiter is dropped.
5. **The Moon landing opens the base.** Two astronauts land, walk for a day and fly home; after the splashdown the
   city can launch Moon base landers. A city with a base from before the missions keeps it.
6. **Moon base landers don't fail on launch.** Their risk is landing without a pad (moon-survival.md).

## The missions

Times are at the real pace; the server flies them `MISSION_SPEED` (10) times faster, as it does the landers.

| Mission                  | Needs        |    Price | Flight                                   | What it brings                                                                           |
| ------------------------ | ------------ | -------: | ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| Probe                    | —            | $300,000 | 10 min up, 3 days in orbit, burns up     | Unlocks the next three                                                                   |
| Weather satellite        | probe        | $500,000 | 15 min to polar orbit, stays             | Clouds on the globe; floods, tornadoes, tropical storms and blizzards do half the damage |
| Communications satellite | probe        | $800,000 | 5 h 28 min to geostationary orbit, stays | 10% more tax income (`COMMS_INCOME_BONUS`)                                               |
| Crewed orbit             | probe        |    $1.0M | 10 min up, a day of orbits, splashdown   | Unlocks the Moon landing                                                                 |
| Moon landing             | crewed orbit |    $2.0M | 80 h out, a day on the Moon, 78 h home   | Unlocks the Moon base                                                                    |
| Moon base lander         | Moon landing |    $3.0M | as moon-survival.md                      | The base's cargo and crew                                                                |

**Rules**

- Every mission needs a powered spaceport and the Space missions research, as the landers do.
- One flight under way at a time: one on its way up, or with crew aboard. A probe beeping in orbit, a satellite at
  work and the Moon base's landers don't count.
- The Moon landing flies the landers' path (lunar.ts), out and home, so the space view draws it like a lander, with
  its cockpit.

**The weather on the globe.** The 🌦 Weather button shows the real weather (the hour's clouds, NOAA's forecast) on
the zoomed-out flat map for everyone. On the globe, the clouds are the weather satellite's: only its city's mayor sees
them there. The button's tooltip says so. Losing the satellite to a hazard takes the clouds off the globe until a new
one is up. Snow on the ground stays for everyone.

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

**In the space view** (`shared/src/orbits.ts`, `client/src/globe.ts`): every flight climbs from its city's spaceport as
the landers' rocket, engine lit, on a dashed path: into low orbit, a polar orbit for the weather satellite, and on up
a transfer orbit to the geostationary ring for the communications satellite. Once there, the payload circles at its
real period as a small sprite (probe, satellite, crew capsule) named in its city's colour. Crew come home through
the fire of re-entry and down under parachutes; a crewed orbit circles in the plane through its spaceport and its
splashdown spot, so it comes down there.

**Splashdown** (`shared/src/splash.ts`): crew splash down in the open sea nearest their spaceport (picked from the
flight's id when it launches). The capsule floats there for ten minutes, on the flat map and up close in the space
view, its parachutes on the water, dye round it and a recovery ship coming, then it's picked up. The splashdown
toast flies there.

## The Launch panel

The spaceport's Launch panel (`client/src/moonui.ts`, `LaunchPanel`) is the 🚀 Spaceport:

1. The flights under way, each with a progress bar, and the satellites at work.
2. The missions, in the order they unlock, indented as the chain goes, each with its state on the right: its price,
   🔒 and what it needs, Under way, In orbit, At work, or ✓ Done. The next mission to do is picked to start with.
3. The mission picked: what it brings, where it goes, how long it takes, and the chance it fails. For the Moon base
   lander, the cargo as before.
4. Launch, with its price, or why not.

## The code

- `shared/src/missions.ts`: `MISSIONS` (price, needs, times, crew, satellite or not), `failChance`, the hazards'
  rates, `FlightInfo` and `flightStage` for the clients, `SpaceProgram` for a mayor's own.
- `server/src/launches.ts` (`Launches`): every mission but the landers. It checks a launch (the common checks are
  `MoonBases.cantFly`), rolls its failure at launch and keeps it from everyone till it happens, steps each flight
  through arrival, stay, flight home and splashdown, keeps each city's missions done, and rolls the hazards. Saved in
  `launches.json`.
- `server/src/moonbases.ts`: a city needs its Moon landing done to launch a lander (bases from before the missions go with the Moon reset).
- `server/src/sim.ts` (tax bonus) and `server/src/disasters.ts` (warnings) ask `sim.space`, set by `index.ts`.
- `client/src/spacetex.ts` draws the globe's clouds only with a weather satellite at work (`setGlobeClouds`).
- Dev hook: `{t:'devSpace', done: [...]}` marks missions flown (tests, test servers).

## The spaceflight roadmap

1. **Missions** (this document).
2. **Planned burns:** flights stay paths worked out from the clock, with the player placing burns in the space view.
   No physics ticking on the server: a mission is a few burns, and every position comes from the time.
3. **Launch windows and other destinations** from `solar.ts`, starting with Mars, whose window opens every 26
   months. Its coast of about 7 months raises the question of speeding up time.
4. **Later:** crews, docking, stations, rescue missions.
