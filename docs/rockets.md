# Missions

Status: built on branch `rockets` (Dec 13 2026), with moon-survival and the inbox merged in.

## Goal

A city's spaceport flies a chain of missions. Each one unlocks the next, and the chain ends at the Moon base
(docs/moon-survival.md):

```
probe ─┬─ weather satellite
       ├─ communications satellite
       ├─ Mars probe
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
   city can launch Moon base landers, once the world has the Moon base research. No grandfathering (Dec 13): a city
   with a base from before the missions needs both too, and those bases go with the Moon reset.
6. **Moon base landers don't fail on launch.** Their risk is landing without a pad (moon-survival.md).

## The missions

Times are at the real pace; the server flies them `MISSION_SPEED` (10) times faster, as it does the landers.

| Mission                  | Needs                                     |    Price | Science | Flight                                   | What it brings                                                                           |
| ------------------------ | ----------------------------------------- | -------: | ------: | ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| Probe                    | —                                         | $300,000 |   6,000 | 10 min up, 3 days in orbit, burns up     | Unlocks the next three                                                                   |
| Weather satellite        | probe, Weather satellites research        | $500,000 |   9,000 | 15 min to polar orbit, stays             | Clouds on the globe; floods, tornadoes, tropical storms and blizzards do half the damage |
| Communications satellite | probe, Communications satellites research | $800,000 |  12,000 | 5 h 28 min to geostationary orbit, stays | 10% more tax income (`COMMS_INCOME_BONUS`)                                               |
| Crewed orbit             | probe                                     |    $1.0M |  15,000 | 10 min up, a day of orbits, splashdown   | Unlocks the Moon landing                                                                 |
| Moon landing             | crewed orbit                              |    $2.0M |  18,000 | 80 h out, a day on the Moon, 78 h home   | Unlocks the Moon base                                                                    |
| Moon base lander         | Moon landing, Moon base research          |    $3.0M |  18,000 | as moon-survival.md                      | The base's cargo and crew                                                                |
| Mars probe               | probe, Space probes research              |    $2.5M |  20,000 | 30 days to Mars orbit, stays             | Discovers Mars for its city (the hidden milestone); sends pictures back                  |

**Rules**

- Every mission needs a powered spaceport and the Space missions research, as the landers do; the satellites and the
  landers each need their own research too.
- One flight under way at a time: one on its way up, or with crew aboard. A probe beeping in orbit, a satellite at
  work and the Moon base's landers don't count.
- The Moon landing flies the landers' path (lunar.ts), out and home, so the space view draws it like a lander, with
  its cockpit.

**Research (Dec 13).** Every mission adds science to the world's research pool when it makes it, credited to its
mayor as the Moon base lab's is (it shows in the Research panel's contributors and the city's science):

- When: the probe and the satellites once in orbit, crewed orbit and the Moon landing at splashdown, a Moon base
  lander at each touchdown (not one that crashes). A failed launch adds nothing.
- Once a city: a satellite that replaces one lost to a hazard adds nothing. Only the landers repeat.
- `MissionDef.science`, growing up the chain: 6,000, 9,000, 12,000, 15,000, 18,000, and 18,000 for each lander. The
  toast of a mission that made it says how much ("+6,000 science for the world's research"), and so does the
  mission's facts line in the panel.

How the amounts were sized:

- **The cap is the landers**, the only mission a city can fly again and again. A university's science costs at least
  about $154 (its research budget and upkeep, at its cheapest funding, 50%), so a lander's must cost more: $3M for
  18,000 is $167 each. Spending money on landers never buys research faster than spending it on universities.
- **The chain is one go per city**: 60,000 science in all for $4.6M (about $77 each, cheaper than universities, but
  it can't be repeated). That's about 4 hours of research for a world with 20 funded universities (14,400 an hour),
  1.7% of the Moon base research or 5% of the weather satellite research; a dozen cities flying it give
  more than half of that. For one city it's about 28 hours of three universities' work.
- The amounts grow with the price, so a city sees more for the bigger missions; the lander stays level with the
  Moon landing because of the cap.

**The Mars probe (Dec 13).** The first mission past the Moon, after the Space probes research:

- **Flight: 30 days** at the real pace, 3 real days at the server's 10x. A real Hohmann transfer takes about 7 months
  (Mariner 4: 228 days), 21 real days at 10x: too long to wait. A month is 9 times the Moon landing's flight, so it
  feels like a long voyage, and a player still sees it get there within the week.
- **One way, once a city.** It stays in Mars orbit and works there, as the satellites do (`satellite: true`, one per
  city), out of reach of debris and solar storms (`earthOrbit: false`, `stormLoss: 0`).
- **It discovers Mars** for its city when it gets there: the hidden `discover_mars` milestone, credited and announced
  as finding Mars in the Earth's sky is (net.ts `discoverByMission`), unless the city has it already. Others then hear
  "... discovered Mars" rather than of the probe.
- **$2.5M, 20,000 science:** dearer than the Moon landing ($2M), and the most science of the one-go missions. That's
  $125 a science: more than the rest of the chain, less than a university's $154, and it flies once. The whole chain
  is now 80,000 science for $7.1M (about $89 each).
- The space view doesn't draw it yet (the flights' drawing is being reworked): it is in the flights list
  (`FlightInfo`, kind `mars`), with its launch and arrival times.

**Research for the missions (Dec 13).** Technologies come after Space missions in `TECHS`, each 1.75 times the
one before as always. The probe, crewed orbit and the Moon landing need only the spaceport (Space missions).

| Technology                |    Science | Gates                         | History                                                                                     |
| ------------------------- | ---------: | ----------------------------- | ------------------------------------------------------------------------------------------- |
| Weather satellites        |  1,148,916 | the weather satellite         | TIROS-1 (1960), Cape Canaveral: the first pictures of clouds from orbit                     |
| Communications satellites |  2,010,603 | the communications satellite  | Syncom 3 (1964), Cape Canaveral: the first geostationary one, as the mission flies          |
| Moon base                 |  3,518,555 | the Moon base landers         | none built: no year. Project Horizon (US Army, 1959) planned one for 12; it stayed on paper |
| Space probes              |  6,157,472 | the Mars probe                | Mariner 4 (1965): the first fly-by of Mars, and the first close pictures of another planet  |
| Helium 3 mining           | 10,775,576 | the helium 3 mine on the Moon | none yet: no year. Apollo 11's samples (1969) showed the dust holds helium 3                |

- Syncom 3 rather than Telstar 1 (1962): the communications satellite here goes to geostationary orbit, and Syncom 3
  was the first there. Telstar was in a low, elliptical orbit.
- From when Space missions is researched: with 20 funded universities, Weather satellites take 3.3 days, then
  Communications satellites 5.8 more (9.1 in all), then the Moon base 10.2 more (19.3 in all). With 50: 1.3, 3.7 and
  7.7 days in all.
- `TechDef.year` can be null (nothing built yet); `first` then says what came closest. `hiddenUntil: 'spaceflight'`
  keeps them out of the Research panel (which shows the research under way and the one after it) until Space
  missions is in. `news` is their breakthrough text ("Spaceports can now launch weather satellites."), and the
  spaceport is their icon.
- **Space is a secret (Dec 13).** The breakthrough news of Space missions and every tech after it (`isSpaceTech`) goes
  only to mayors whose city has discovered the Moon (which unlocks the spaceport) or has a spaceport: the toast, the
  inbox, the news of a mayor who was away, and the push notification (only sign-ups linked to such a mayor). Others
  hear nothing of it. Space missions itself still shows in the Research panel as the research under way.
- Space probes takes 17.8 more days with 20 funded universities after the Moon base, 7.1 with 50.
- A mission waiting on research shows locked in the panel ("🔒 Weather satellites research"), once the mission
  before it is done; the server refuses it with "Needs Weather satellites research" (`SpaceProgram.research` has
  the names). Landers need the Moon base research even for a city with a base already (no grandfathering).

**The spaceport comes with the Moon (Dec 13).** Discovering the Moon unlocks the tidal plant and the spaceport
(`DiscoveryDef.unlocks`); the spaceport still needs Space missions and 600,000 people. Discovering Mars is a hidden
milestone that unlocks nothing for now. A spaceport built before (when Mars brought it) stays: a building standing
without its unlock is grandfathered (sim.ts puts its tool in the city's unlocked list), and build.ts and the toolbar
accept that as the unlock, so it can be rebuilt too. The Milestones panel and the discovery's toast leave the
spaceport out until the world has researched Space missions.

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

**In the space view:** working satellites circle the Earth, in polar orbits and on the geostationary ring, as dots
coloured by city. A lunar orbiter circles the Moon. It's the same drawing as the landers in flight now.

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
- `server/src/moonbases.ts`: a city needs its Moon landing done and the Moon base research to launch a lander, base or
  not (bases from before the missions go with the Moon reset), and each lander that lands adds its science.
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
