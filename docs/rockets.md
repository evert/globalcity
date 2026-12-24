# Missions

Status: built on branch `rockets` (Dec 13 2026), with moon-survival and the inbox merged in.

## Goal

A city's spaceport flies a chain of missions. Each one unlocks the next, and the chain ends at the Moon base
(docs/moon-survival.md):

```
probe ─┬─ weather satellite
       ├─ communications satellite
       ├─ Mars probe, Mars rover (no rows until its mayor has found Mars)
       ├─ Venus probe, Venus landers (no rows until its mayor has found Venus)
       ├─ custom missions (Deep space probes researched, Mars and Venus probes there): the Deep Space Probe, to a body found
       └─ crewed orbit ── Moon base landers
```

The first plan had players build rockets from parts, with a fuel budget (Δv) worked out by the rocket equation. That
designer was too hard to use, so it is gone (Dec 13): each mission has a fixed price and flight time, and a launch
sometimes fails.

## Decided

Decided Dec 10 2026, and changed Dec 13:

1. **Per city.** Each city works through the chain itself. A fresh start begins it again.
2. **Fixed prices, a small chance of failure.** A launch fails on its climb with a chance that goes 10, 8, 6, 5, 4, 3, 2%
   (`FAIL_CHANCES`) by how many the city has launched so far, failed ones and Moon landers from the Earth too (Dec 23;
   before, 20% less 5 points for each that made it, down to 5%). A failure costs the money and leaves
   the mission still to do. The news never mentions the crew.
3. **The probe is temporary.** It beeps in orbit for a few days, then burns up. Reaching orbit unlocks crewed flight
   and both satellites.
4. **Two satellites**, as planned on Dec 10: weather and communications. They don't wear out, but space hazards can
   destroy them. A city has at most one of each. The lunar orbiter is dropped.
5. **Crewed orbit opens the base.** After its splashdown the city can launch Moon base landers (until Dec 15 only
   once the world had the Moon base research too; that research is gone). No grandfathering (Dec 13): a city with a base from before the missions needs both too,
   and those bases go with the Moon reset. (Until Dec 14 a Moon landing mission came in between: two astronauts
   landed, walked for a day and flew home. It left nothing on the Moon to look at, so it is gone, and the first
   lander is the city's first Moon landing.)
6. **Moon base landers don't fail on launch.** Their risk is landing without a pad (moon-survival.md).

## The missions

Times are at the real pace; the server flies them `MISSION_SPEED` (10) times faster, as it does the landers.

| Mission                  | Needs                                                                   |    Price |        Science | Flight                                   | What it brings                                                                           |
| ------------------------ | ----------------------------------------------------------------------- | -------: | -------------: | ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| Probe                    | —                                                                       | $240,000 |         60,000 | 10 min up, 3 days in orbit, burns up     | Unlocks the next three                                                                   |
| Weather satellite        | probe, Weather satellites research                                      | $400,000 |         90,000 | 15 min to polar orbit, stays             | Clouds on the globe; floods, tornadoes, tropical storms and blizzards do half the damage |
| Communications satellite | probe, Communications satellites research                               | $640,000 |              0 | 5 h 28 min to geostationary orbit, stays | 5% more tax income (`COMMS_INCOME_BONUS`)                                                |
| Crewed orbit             | probe                                                                   | $800,000 |        150,000 | 10 min up, a day of orbits, splashdown   | Unlocks the Moon base; flies again for 20% less science                                  |
| Moon base lander         | crewed orbit                                                            |    $2.4M |              0 | as moon-survival.md                      | The base's cargo and crew; the city's first landing adds 150,000                         |
| Mars probe               | probe (Mars found)                                                      |    $2.0M |        200,000 | 30 days from 157M km (Dec 15), stays     | No row until Mars is found (Dec 16); sends pictures back                                 |
| Venus probe              | probe (Venus found)                                                     |    $2.0M |        200,000 | 20 days from 120M km (Dec 16), stays     | No row until Venus is found; sends pictures back                                         |
| Venus landers            | probe, Heat-proof electronics (Venus found)                             |    $4.0M |           none | 20 days from 120M km (Dec 15), stays     | A ship with five landers; the next once they are gone: docs/venus.md                     |
| Deep Space Probe         | Mars and Venus probes there, Deep space probes (Dec 21), the body found |  $2M/$1M | 200,000/50,000 | up to 16 days (Neptune)                  | Deep space: the planets / the moons; science only. Below                                 |

**Rules**

- Every mission needs a powered spaceport and the Space missions research, as the landers do; the satellites and
  the Venus landers each need their own research too (the Moon landers' went Dec 15).
- Missions fly at the same time, one of each kind: a mission that depends on another waits until that one is done.
  (A flight counts as under way on its way up, or with crew aboard.)
- **One rocket at a time (Dec 16).** After any launch, the landers' too, the spaceport's next rocket arrives 10 real
  minutes later (`SPACEPORT_COOLDOWN_MS`), and nothing launches till then: also when the last one failed on its climb,
  over a restart, and with the spaceport demolished and built anew. Landers flying home from the Moon don't count. It
  goes faster with MISSION_SPEED as the flights do (10 minutes at the usual 10). No notification when it's there.
- **The pad shows it** to everyone (`client/src/rockets.ts`): empty from liftoff till the next rocket, which rolls out of
  the assembly building along the crawlerway in the last 30 seconds. The liftoffs each pad did for show every half
  hour are gone: a rocket leaves only when its city launches.

**Flight paths (Dec 14).** The space view's paths to the Moon and to Mars are planned once a flight, in flightplan.ts
(the Moon) and planetflight.ts (Mars and Venus), and drawn from that plan; where the craft is comes from the same plan, so it is
always on its path. Each path is a smooth arc from where it really starts to where it really ends:

- Out to the Moon: from the city's spaceport (`FlightInfo.pad`), round the parking orbit, then the coast, in the plane
  through the pad and the Moon where it will be, swinging into lunar orbit.
- Home: off the Moon where it is then, the long way round, to come down into the sea at the splash spot where that is
  as it lands, the entry following on from the coast in the same plane, never turning back.
- To Mars and Venus: from the parking orbit to the planet where it will be, the short way round the sun, swinging into
  its orbit there (a probe) or round to its landing field (a Venus lander). Each flight's orbit is near-polar in a plane
  of its own (Dec 18, `orbitTurn`: turned round the pole and tipped up to 10° off it, from its mayor and launch time).

Near the Moon (or the Earth and Mars) the path moves with it, so it always leaves from and arrives at the world, at
any mission speed. The tests (flightplan.test.ts, planetflight.test.ts) check the ends, that there are no jumps, loops
or sharp turns, and that the craft stays on its drawn path, over many times, places and speeds.

**Research (Dec 13).** Every mission adds science to the world's research pool when it makes it, credited to its
mayor as the Moon base lab's is (it shows in the Research panel's contributors and the city's science):

- When: the probe and the satellites once in orbit, crewed orbit at splashdown, a Moon base lander at each touchdown
  (not one that crashes). A failed launch adds nothing.
- Once a city: a satellite that replaces one lost to a hazard adds nothing. The landers and crewed orbit repeat: crewed
  orbit can be flown again (Dec 14), one at a time, for 20% less science each time (`missionScience`; 10% till
  Dec 16): 150,000, 120,000, 96,000, counted per city, so at most 750,000 in all. The Mars and Venus probes repeat the
  same way (Dec 18): 200,000, 160,000, 128,000; one on its way at a time, and a new one takes over from the city's last
  one at the planet when it gets there (one at work each). What the first opens (Mars found, the Venus landers) it opens once.
- `MissionDef.science`, growing up the chain: 60,000, 90,000, none for the communications satellite (Dec 15: its
  tax bonus is its reward), 150,000, none for the landers (Dec 15) and
  200,000 each for the Mars and Venus probes. The toast of a mission that made it says how much ("+60,000 science for the world's
  research"), and so does the
  mission's facts line in the panel.
- **The first Moon landing (Dec 14).** A city's first lander to touch down adds `FIRST_LANDING_SCIENCE` (18,000)
  more, 36,000 in all: the Moon landing mission's science, which it took over when that mission went. The one-go
  part of the chain stays at 60,000, so the research isn't left short. `Launches.landed` keeps it once a city (the
  city's done missions get `lander`).
- **Dec 15:** the first landing adds `FIRST_LANDING_SCIENCE` = 300,000 and nothing else (the lander's own 360,000
  and the 360,000 bonus went: a few landings unlocked everything). The Moon base research went too: landers need only
  the crewed orbit.
- **Dec 16: every mission's science halved**, the first landing's too (150,000), and the crewed orbit's drop doubled to
  20%: in the last 18 hours before Fusion power, 20 crewed orbits made 82% of the world's science.
- **Only the first lander (Dec 14, later).** The landers after a city's first add no science: it's the crewed orbit
  that repeats for science. The panel says the first landing's science and nothing once it has landed.

**Scaled 20× (Dec 14).** Next to the research costs (Space missions 1.5M, Helium 3 25M) the amounts below made
missions a rounding error, so every mission's science and the first landing's extra went up 20×. The reasoning below
is the old sizing, kept for the record: missions now buy research far cheaper than universities (a lander $8 a
science, crewed orbit $3), on purpose, as the way a city with a spaceport pushes the world's research. The one-go
chain is now 1,200,000 science per city before the landers (its test in shared/test/science.test.ts).

How the amounts were first sized:

- **The cap is the landers**, the only mission a city can fly again and again. A university's science costs at least
  about $154 (its research budget and upkeep, at its cheapest funding, 50%), so a lander's must cost more: $3M for
  18,000 is $167 each. Spending money on landers never buys research faster than spending it on universities.
- **The chain is one go per city**: 60,000 science in all, the first landing's extra included, for $2.6M before the
  landers (cheaper than universities, but it can't be repeated; the first lander, 36,000 for $3M, is $83 each, once).
  That's about 4 hours of research for a world with 20 funded universities (14,400 an hour), 1.7% of the Moon base
  research or 5% of the weather satellite research; a dozen cities flying it give more than half of that. For one
  city it's about 28 hours of three universities' work.
- The amounts grow with the price, so a city sees more for the bigger missions; the lander stays at 18,000 because
  of the cap, and its first landing's extra comes once.

**The Mars probe (Dec 13).** The first mission past the Moon (until Dec 15 after the Space probes research too, now gone):

- **Flight: 30 days** at the real pace, 3 real days at the server's 10x, from 157 million km away; since Dec 15 it goes
  with how far Mars is at launch (`flightMsAt`): 2 real days at 101 million km (Feb 2027), 7 at 361 (May 2028). A real Hohmann transfer takes about 7 months
  (Mariner 4: 228 days), 21 real days at 10x: too long to wait. A month is 9 times a lander's flight, so it
  feels like a long voyage, and a player still sees it get there within the week.
- **One way.** It stays in Mars orbit and works there, as the satellites do (`satellite: true`, one at work per
  city; flown again since Dec 18, a new one replaces it), out of reach of debris and solar storms (`earthOrbit: false`, `stormLoss: 0`).
- **It discovers Mars** for its city when it gets there: the hidden `discover_mars` milestone, credited and announced
  as finding Mars in the Earth's sky is (net.ts `discoverByMission`), unless the city has it already. Others then hear
  "... discovered Mars" rather than of the probe.
- **$2.5M, 20,000 science:** dearer than the rest of the one-go missions, and the most science of them. That's
  $125 a science: more than the rest of the chain, less than a university's $154, and it flies once. The whole chain
  is now 80,000 science (with the first landing's) for $5.1M before the landers.
- The space view draws it on its way and in its orbit round Mars (see Flight paths above). Being in orbit it doesn't
  open Mars' flat map, which nobody can look at till something lands there (`canLookAt`, docs/one-simulation.md).

**Deep space probes (Dec 17).** A probe to each body of the solar system its mayor has found in space
(`RESEARCH_BODIES`: the other planets and the moons, ours too; not Mars, Venus or the Sun, which have their own), by the
same rule as Mars and Venus below:

- **Science only:** science once, and nothing else: no milestone, nothing unlocked (`MissionDef.researchOnly`). They
  are the Launch panel's Deep space.
- **Price and science:** the planets as the Mars probe ($2M, 200,000), the moons $1M and 50,000. All 21: 1,800,000
  science for $26M a city.
- **Flight:** the Mars probe's month at 157 million km, longer with the square root of the distance: about 7 real days to
  Jupiter, 9 to Saturn, 16 to Neptune. The Moon's: a lander's, as far as lunar orbit.
- They stay in orbit there for good, one a city. The way there is planetflight.ts's; the Moon's is the landers' plan
  (`moonTransfer`). Nobody's flat map opens by one.
- **Gate (Dec 21):** the tab shows once the world has researched Deep space probes (the last technology, as dear as
  Heat-proof electronics) and the city's own Mars and Venus probes have got there (`deepSpaceOpen`); the server refuses
  launches before then ("No such mission"). It has one row, "Deep Space Probe"; clicked, the bodies found are listed
  under it to pick the target from, those there or on their way greyed out. The Moon is left out (`isDeepSpaceTarget`;
  its probe's code is still there).

**Missions to a planet stay out of sight (Dec 16).** A mayor who hasn't found the planet isn't told there is a mission to
it: no row, not even a locked one, and a launch sent by hand gets "No such mission". One rule for every world
(launches.ts `found`, `knows`): the planet seen up close in space (`bodiesSeen`), discovered, or flown to. The server leaves
the mission out of the mayor's `SpaceProgram.cant`; the panel lists what is in it (`missionsShown`) and hears at once when
that grows. News of other cities' flights goes to everyone, and their craft are there to see in space. (Until then the
Mars probe had a locked row, "Find Mars".) Venus: docs/venus.md.

**Research for the missions (Dec 13).** Technologies come after Space missions in `TECHS`, each 1.75 times the
one before as always, unless it has a `need` of its own (Heat-proof electronics, Dec 16). The
probe and crewed orbit need only the spaceport (Space missions).

| Technology                |    Science | Gates                         | History                                                                                  |
| ------------------------- | ---------: | ----------------------------- | ---------------------------------------------------------------------------------------- |
| Weather satellites        |  2,627,470 | the weather satellite         | TIROS-1 (1960), Cape Canaveral: the first pictures of clouds from orbit                  |
| Communications satellites |  4,638,073 | the communications satellite  | Syncom 3 (1964), Cape Canaveral: the first geostationary one, as the mission flies       |
| Helium 3 mining           |  8,156,628 | the helium 3 mine on the Moon | none yet: no year. Apollo 11's samples (1969) showed the dust holds helium 3             |
| Fusion power              | 14,314,100 | the fusion power plant        | none on a grid: no year. NIF (2022) got more out of a fusion shot than its lasers put in |
| Heat-proof electronics    | 25,089,676 | the Venus landers             | NASA Glenn, Cleveland (2016): silicon carbide chips run for 521 hours at 460 °C          |

- Syncom 3 rather than Telstar 1 (1962): the communications satellite here goes to geostationary orbit, and Syncom 3
  was the first there. Telstar was in a low, elliptical orbit.
- From when Space missions is researched: with 20 funded universities, Weather satellites take 3.3 days, then
  Communications satellites 5.8 more (9.1 in all), then the Moon base 10.2 more (19.3 in all). With 50: 1.3, 3.7 and
  7.7 days in all.
- **Heat-proof electronics (Dec 16)** takes the usual 1.75 times the one before it: 10,775,576. At the 13,000 to 15,000
  science an hour of that day, about a month.
- What it unlocks is a secret within the secret: docs/venus.md. It has a picture of its own (`TechDef.picture`,
  `art/icons/heatproof.py`).
- `TechDef.year` can be null (nothing built yet); `first` then says what came closest. `hiddenUntil: 'spaceflight'`
  keeps them out of the Research panel (which shows the research under way and the one after it) until Space
  missions is in. `news` is their breakthrough text ("Spaceports can now launch weather satellites."), and the
  spaceport is their icon.
- **Space is a secret (Dec 13).** The breakthrough news of Space missions and every tech after it (`isSpaceTech`) goes
  only to mayors whose city has discovered the Moon (which unlocks the spaceport) or has a spaceport: the toast, the
  inbox, the news of a mayor who was away, and the push notification (only sign-ups linked to such a mayor). Others
  hear nothing of it. Space missions itself still shows in the Research panel as the research under way.
- Dec 15: the Moon base and Space probes research went (landers need only the crewed orbit, the Mars probe only the
  probe and Mars found), so Helium 3 mining and Fusion power moved up two places: the costs above are the new ones.
- A mission waiting on research shows locked in the panel ("🔒 Weather satellites research"), once the mission
  before it is done; the server refuses it with "Needs Weather satellites research" (`SpaceProgram.research` has
  the names). Landers need the Moon base research even for a city with a base already (no grandfathering).

**The spaceport comes with the Moon (Dec 13).** Discovering the Moon unlocks the tidal plant and the spaceport
(`DiscoveryDef.unlocks`); the spaceport still needs Space missions and 600,000 people. Discovering Mars is a hidden
milestone that unlocks nothing for now. A spaceport built before (when Mars brought it) stays: a building standing
without its unlock is grandfathered (sim.ts puts its tool in the city's unlocked list), and build.ts and the toolbar
accept that as the unlock, so it can be rebuilt too. The Milestones panel and the discovery's toast leave the
spaceport out until the world has researched Space missions. It is fire-proof, like the nuclear and fusion plants
(Dec 15, `Sim.ignite`): a fire never catches on it.

**The weather on the globe.** The 🌦 Weather button shows the real weather (the hour's clouds, NOAA's forecast) on
the zoomed-out flat map for everyone. On the globe, the clouds are the weather satellite's: only its city's mayor sees
them there. The button's tooltip says so. Losing the satellite to a hazard takes the clouds off the globe until a new
one is up. Snow on the ground stays for everyone.

**Space hazards.** Space is a risk, like the natural disasters on the ground (`disasters.ts`). Two hazards, checked
in real time, since the game's clock runs far too fast for them:

| Hazard        | How often                                                                        | What it hits                                                                                                                                |
| ------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Debris strike | each satellite in Earth orbit: 1 chance in 1,000 per real day (about 3% a month) | that one satellite                                                                                                                          |
| Solar storm   | each storm at the Earth (docs/solar-storms.md), once at its start                | every satellite in Earth orbit, each lost with 1 chance in 10; the geostationary ring 1 in 5; half that for a city with a solar watch probe |

- A satellite expects to last about a year and a half: long enough to be worth it, short enough that losing one
  happens.
- A loss gets a news line, as disasters do ("☄️ Debris destroyed Toronto's weather satellite"). Its effect stops,
  and its slot opens for a new launch.
- A solar storm is told to every player online at its start, and its losses are listed in the news. Since Dec 19
  the storms are the flares' (none while the `solarFlares` setting is off, but those fired by hand); the random one
  about every 3 months is gone.
- The rates are first guesses, to tune by play.

**Push notifications (Dec 15).** The 🔔 in Missions' Active tab signs this device up for its mayor's own missions, all
of them, those to come too (`notify.ts`, topic `missions`; `client/src/pushbell.ts`, shared with Research's 🔔). It and
the research news are signed up for and off apart, on the browser's one subscription: `missions_for` in notify.db is the
mayor whose missions the device hears of. The text is the mayor's toast, under a title of its own (`missionNotice`);
playing or not, as the research news.

- Told: a failed launch, orbit reached (probe, satellites, crew, Mars), splashdown, the first lander waiting in lunar
  orbit for a plot ("Pick a landing plot"), touchdown, a crash, a satellite lost to a hazard.
- Not told: the launch itself, the probe burning up as planned, an empty lander home with no helium 3 (no toast either).
- Each once: they come with the flights' steps, which are kept with the flight (`spaceflights.ts`). A flight's newer
  notification replaces its last one on the device.

**In the space view** (`shared/src/orbits.ts`, `client/src/globe.ts`): every flight climbs from its city's spaceport as
the landers' rocket, engine lit, on a dashed path: into low orbit, a polar orbit for the weather satellite, and on up
a transfer orbit to the geostationary ring for the communications satellite. Once there, the payload circles at its
real period as a small sprite (probe, satellite, crew capsule) named in its city's colour. Crew come home through
the fire of re-entry and down under parachutes; a crewed orbit circles in the plane through its spaceport and its
splashdown spot, so it comes down there.

Every flight, the landers and the rest alike (Dec 14), is drawn by one path (`globe.ts drawFlights`): a click on one
shows its card (what it is doing, how high or how far, when its next step comes, its mayor), a double-click follows
it with the camera, and a lander on its way out can be entered (the cockpit). Who sees what:

- The landers, out and home, show to everyone (as the space view lets them get there: following one leaves the Earth,
  so it needs an observatory, as the rest of space does). No name beside them: their card says whose they are.
- The other flights show through an observatory only, as the rest of space; named on their way up or down, and while
  the mouse is on one once it is there.

In the cockpit nothing shows but the view and its panel, by one rule (Dec 16, `UI.setCockpit`, `body.in-cockpit` in
`style.css`): whatever is on the page is hidden, for the keyboard and screen readers too, unless it is marked
`data-cockpit`: the space view's canvases, the cockpit's own and the notice that the connection is lost. A key works
there only if its shortcut says `cockpit`, no dialog opens, and toasts that come are dropped (the bell keeps a mayor's
own news). Coming out, however that happens, all is as it was.

**One climb for both views** (Dec 17, `shared/src/liftoff.ts`): the flat map and the space view have a rocket in the
same place at the same time. It stands on its pad for 5 seconds with its engines lit, rises straight up over it for 18,
till it has left the flat map (`LIFTOFF_MS`), and then bends over into its orbit. Those 23 seconds are the same at any
MISSION_SPEED; the climb takes at least 37 and a flight from the Earth at least 46 (`CLIMB_LEAST_MS`, `FLIGHT_LEAST_MS`),
however fast missions fly. One that fails does so two minutes up at the real pace, and no sooner than 30 seconds after
ignition (`FAIL_LEAST_MS`), past the flat map's sight. `client/test/liftoff.test.ts` compares the two views, at the
Moon and at sea too.

Following it from the one to the other (Dec 17), the rocket keeps its size and the last of its smoke (`drawTail`), and
the flat map leaves out its clouds, outlines and names while it zooms. The camera stays as close as it was on the map
at first, and draws back over the rest of the climb (`client/src/climbrange.ts`).

**The stages drop in orbit** (Dec 17): as the climb ends the rocket's stages fall behind and its nose opens, and what it
carried flies on: the crew's craft, a satellite or a probe (`globe.ts` `dropStages`; sheet by
`art/prototype/moon/rocket/stages_sheet.py`). A Moon flight keeps its whole rocket all the way; by the Moon's map it is the
lander alone.

**A failed launch is seen** (Dec 17, `shared/src/burst.ts`, `client/src/burst.ts`): a burst where the rocket is and its
pieces falling for six seconds, on the globe and on the flat map at the ground under it. The server keeps the failure to
itself till it happens, then sends it along as `bursts` in the `moonBases` message.

**Splashdown** (`shared/src/splash.ts`): crew splash down in the open sea nearest their spaceport (picked from the
flight's id when it launches), clear of the ice of the month they come down in. The capsule floats there for ten minutes, on the flat map and up close in the space
view, its parachutes on the water, dye round it and a recovery ship coming, then it's picked up. The splashdown
toast flies there.

On the flat map the last of the way down shows too (Dec 15, `capsuleDown`, `splashdown.ts`): for the last third of the
re-entry (about 30 seconds at the server's 10x) the capsule floats down under three parachutes to its spot, crew from
orbit and landers from the Moon alike, for everyone. Its place comes from the flight's own times, so it floats from the
splashdown on without waiting for the server's next tick.

**Landing on the Moon's map** (`shared/src/lunar.ts` `landersNow`, `client/src/landings.ts`): the last 35% of a
lander's descent (about 28 s at the server's pace) shows on the Moon's flat map for everyone, on its engine, with dust
near the ground. The server sends where it will stand as `FlightInfo.land`: the middle of its pad, or, with no pad,
where it would be put down now (it moves if something is built there). The first lander of a base lands at once, so it
has no descent to show. `MoonBaseInfo.parked` gives the landers on pads, so other mayors see them stay.

A flight can be followed all the way (Dec 15): double-click its craft anywhere it is drawn (the pad, the climb, space,
coming down), or pick it in the Missions dialog. The flat map goes up with it, space takes over at the same place and
scale, and the flat map where it comes down takes over as it shows there; for the other world that page is connected to
20 s ahead and opened in place. The camera stays where it came down. Dragging the map, going elsewhere or Escape lets
go; zooming doesn't. In the cockpit the flat map waits for the touchdown. Without an observatory it ends as the rocket
leaves the map. A Venus lander on its way down is followed the same way (docs/venus.md).

## Helium 3 and fusion power (Dec 13)

The Moon base's helium 3 mine and the landers that fly its helium 3 home are in docs/moon-survival.md. On the Earth
it fuels the fusion power plant (`helium3.ts`, `sim.ts` `he3Step`).

**The fusion power plant** (tool `fusion`, a 6×6 custom building, hotkey 8) needs two things: the world's Fusion power
research, and the city's own **Helium 3 milestone** (Dec 16): its Moon base has mined helium 3, any amount, flown home
or not. Either can come first.

- Until the city has the milestone the plant is hidden from it (`ToolDef.milestone`, `toolHidden`): no button, no
  hotkey, and the server answers "Unknown tool". The research is no secret: the Research panel lists Fusion power for
  everyone, as the other space techs, and its news goes to whom theirs goes. Another city's plant can be clicked, and
  its Energy tab shows its figures.
- With the milestone but not the research, the button stays hidden (a space tech: a secret until it's in); the Research
  panel and the milestone's row show the research.

**The milestones** (`helium3.ts`) come one at a time in the Milestones panel: Moon base, then Helium 3, then Fusion
power. Each row shows once the one before it is earned (or it is itself), whatever the research; while the research it
needs isn't in, it says so. Before it's earned the Helium 3 row doesn't name the plant.

- **Helium 3** (`PlayerRecord.helium3`): given the moment the base's first helium 3 is mined (`firstHelium3`,
  `moonbases.ts`), told to its mayor and to everyone. Saves from before it: a city with helium 3 in stock, a base that
  has mined some or a fusion plant has it, with no news; so does a city that takes over a plot with a plant.
- **Fusion power** (`PlayerRecord.fusionPower`): a fusion plant of the city's own makes power on a grid with zones of
  the city (`settleGrid`, `sim.ts`), its mayor away or not. An achievement: it unlocks nothing. Told only to mayors
  with the Helium 3 milestone (`SimToast.needs`).
- Both are for good: losing the base, running out or demolishing the plant changes nothing. A city that starts afresh
  loses them, and its stock of helium 3.
- Both count in the milestones percentage (18 in all), unearned ones too, as the hidden discoveries do.

| Plant   | Size | Cost     | Power               | Upkeep a game year | Fuel                                       |
| ------- | ---- | -------- | ------------------- | -----------------: | ------------------------------------------ |
| Nuclear | 4×4  | $50,000  | 1.2 GW              |             $9,000 | none                                       |
| Fusion  | 6×6  | $400,000 | 3 GW, while fuelled |            $30,000 | 1 kg of helium 3 a real day, from its base |

- 3 GW is two and a half nuclear plants on a little over twice the ground. Clean, steady, no weather; no meltdowns.
- **It burns helium 3** from its city's stock, `FUSION_BURN_KG_DAY` = 1 kg a real day per plant, whatever the
  grid draws. That is about right: deuterium and helium 3 give about 70 GWh a kilogram, and 3 GW for a day is
  72 GWh. With part of a step's burn, that part; then it stops.
  The burn is in real time, as the mine's output is: the game's clock runs too fast for it.
- **Its own city's stock**: helium 3 flown home from its Moon base, or bought from a connected city (goods-market.md,
  Dec 21; an earlier world market was taken out on Dec 14).
- **Out of helium 3, it stops** until a lander brings more: it makes no power, and the city's zones go without
  if nothing else carries them. The toast says so, once: "Your fusion plant is out of helium 3, so it makes no
  power. Buy some or fly some home from your Moon base." A city whose mayor is away burns on too (Dec 14), as the Moon bases live on: the helium 3 runs down offline.
  Its plants power its own zones first and sell only the surplus to neighbours, paid; an idle city never buys
  power, so once its helium 3 is gone the zones it can't power go dark until the mayor is back (Dec 14).
- One full Moon mine (1.5 kg a day) keeps one and a half plants going.
- The city's stock holds 200 kg at most (`HE3_CITY_MAX_KG`), about 6 months of one plant.
- Fire-proof, like the nuclear plant (Dec 14, `Sim.ignite`): a fire never catches on it.

**Where it shows.** Only once a city has helium 3 or a fusion plant (`PlayerStats.he3`): the Energy panel lists
Fusion among the plants and adds a Helium 3 line (the stock and how long it lasts); the plant's query shows its
output and the same line. The Energy chart has a Fusion colour. Out of helium 3, the plant's query shows its 0%
and "Out of helium 3: fly some home from your Moon base" in red, and so does the Energy panel's Helium 3 line; its
Fusion row is tagged "no helium 3" instead of "clean".

**The art** is drawn by script, `art/prototype/space/fusion.py`, in the Micropolis colours: the round reactor hall
(the tokamak inside, its magnet ring seen through the roof lights) on a podium, the long turbine hall to the south,
low fan cooling cells (no towers, no plume) to the north-east, the helium 3 tanks with yellow bands (as at the Moon
mine) by the gate in the north-west, the transformer yard and the line out in the south-west. At night the band of
windows round the reactor glows violet and pulses (2 frames).

## What a launch costs (Dec 23)

One price a rocket, whatever is aboard: the contents are free, the cost is taking them up. Each also takes steel and
hydrogen out of the city's stock. The server checks all three and takes all or nothing (`players.ts` `rocketShort`,
`useGoods`); a launch that fails on its climb gives nothing back.

| Rocket (`rocketSize`) | Steel | Flies                                     | Fails?                               |
| --------------------- | ----: | ----------------------------------------- | ------------------------------------ |
| small                 |  10 t | to Earth orbit                            | now and then                         |
| medium                |  25 t | probes, the Mars rover, the Venus landers | now and then                         |
| heavy                 |  50 t | Moon landers, rescues                     | never on its climb                   |
| heavy                 |  50 t | Mars base rockets                         | now and then, but not a starter load |

- The Mars rocket is $6M, with crew or without. A seat weighs 2.5 t with its 14 days of supplies, 8 at most, and shares
  the 30 t. Inside, one without crew is still `marscargo` and one with crew `marscrew`; the fuel home, habitat room,
  free pad and milestone are asked only of the second.
- **Landing with no free pad** is the big risk: days of flight lost, not just money. 1 in 4 crash on the Moon, 1 in 10 on
  Mars (a base's first lander is safe). The Launch panel says so over Launch, which then takes a second press
  (`launchSure`), and the flight's Active card says so till it has a pad. A pad that comes free goes to the flights under
  way with none, the first to get there first (`claimPads`), before any new rocket.
- A Mars base's first two rockets carry the starter loads (`MARS_BASE.kits`), in order and as they are: no other cargo,
  no crew (`marsbase.ts` `nextLoad`; `SpaceProgram.marsLoad` tells the client). After the second lifts off, any cargo and
  crew. These two alone can't be lost, at launch or landing, pad or no pad, so a base always gets started; the player
  isn't told (Dec 23, the user). Until Dec 23 they were missions of their own (`marsbuild1`,
  `marsbuild2`): a save's count as the cargo rocket (`launches.ts` `OLD_KINDS`) and as sent; a city past them packs
  freely at once (`oldLoads`).

## Fuel

`shared/src/fuel.ts`. A launch burns hydrogen to get its rocket up, by the rocket's size (`LIFT_FUEL_KG`: 500 kg small,
1 t medium, 2 t heavy; Dec 24), and for the weight it carries on from Earth orbit.

    kg of hydrogen = the rocket's own + payload kg x (e^(delta-v / 4.4) - 1) x 5/42

4.4 km/s is a hydrogen engine's exhaust; a seventh of its propellant is hydrogen, the rest oxygen, free on the Earth. The
5/42 is that seventh less a sixth, for what the rocket's own covers, so a full Moon lander takes 12.1 t as before.
Rounded in one place (`launchFuelKg`) to 100 kg, or 10 under a tonne.

| To                 | Delta-v (km/s) | Weight             |     Hydrogen |
| ------------------ | -------------: | ------------------ | -----------: |
| Earth orbit        |              0 | any                |       500 kg |
| the Moon's surface |            5.9 | packed, up to 30 t |  2 to 12.1 t |
| Mars's surface     |            4.4 | packed, up to 30 t |   2 to 8.1 t |
| Mars rover         |            4.4 | 4 t                |        1.8 t |
| round Mars         |            4.6 | 2 t                |        1.4 t |
| round Venus        |            4.4 | 2 t, landers 8 t   | 1.4 t, 2.6 t |
| solar watch probe  |            3.3 | 1 t                |        1.1 t |
| research probes    |     4.6 to 9.3 | 1 t                | 1.2 to 1.9 t |

- Hydrogen packed for a base comes out of the same stock: fuel and cargo together must fit it.
- Flights home, hops between bases and the fuel made on Mars stay as they were.
- **Stock**: 25 t a city, 50 t with a container terminal (`GOODS.hydrogen`). Industry makes 24 t a real day for each
  1,000, and 100 t of steel: about 3 full Moon landers a day in a city of a million (1,500 of industry). A city with a spaceport is topped up to 12 t once (`FIRST_FUEL_KG`, `PlayerRecord.fuelled`): at the first boot
  with this in it, or with its first spaceport.
- `LAUNCH_FUEL=0` turns it off for tests, as `LAUNCH_STEEL=0` does the steel.

## Launch places

`shared/src/launchplaces.ts` is one table of where rockets go: the region (tab) and body, a load to pack (its payload,
seats, goods and modules) or a fixed mission, price, rocket size and delta-v, and who is told of it. The price, steel,
fuel, the panel and the server's checks read it.

## The Launch panel

The spaceport's Launch panel (`client/src/moonui.ts`, `LaunchPanel`) has two tabs. **Active**: the flights under way and
the satellites at work. **Launch**:

1. The regions: Earth orbit, the Moon, Mars, Venus, deep space. One shows once its mayor is told of a place there; deep
   space wears the face of a body they have found. The planets are drawn by
   `art/ui/planets/strip.mjs`.
2. The places there, when there are two or more (Your base, Missions). Then a mission to pick, each with what it brings and its science, or why it is locked; or, for the Moon
   and Mars bases, one packing list of crew, supplies and modules. Stranded crews show at the top of the Moon's.
3. One foot for every launch: the payload, what stops it, the price, steel and hydrogen against the city's stock, the
   flight time, the chance it fails, and Launch. The hydrogen changes as you pack.

While the spaceport waits for its next rocket the foot says when it arrives. Deep space shows once the world has
researched Deep space probes (Dec 24); its bodies are locked, with what they wait for, till the city's own Mars and Venus
probes have got there. The solar watch probe is among the Earth's missions: it keeps between the Sun and the Earth.

## The code

- `shared/src/missions.ts`: `MISSIONS` (price, needs, times, crew, satellite or not), `failChance`, the hazards'
  rates, `FlightInfo` (every flight's one shape, the landers' too) and `flightStage` for the clients, `SpaceProgram`
  for a mayor's own.
- `server/src/spaceflights.ts` (`SpaceFlights`, Dec 14): every flight in space, the landers out and home and the
  other missions, in one store saved in `flights.json`, with the times of each flight's steps (a failed climb, lunar
  orbit, arrival, the end of its stay, splashdown). Each step is its mission's: `FlightSteps`, from launches.ts and
  moonbases.ts. It re-times landers on their way out when MISSION_SPEED changed, and lists every flight for
  everyone (ServerMsg `moonBases`, `flights`). It keeps the spaceports waiting for their next rocket too (`launch`,
  `rocketWait`; `pads` in the file and the message), one a mayor, dropped once over: a failed flight leaves no record of
  its own. `MoonBases.cantFly` refuses a launch by it, for every mission.
- `server/src/launches.ts` (`Launches`): every mission but the landers. It checks a launch (the common checks are
  `MoonBases.cantFly`), rolls its failure at launch and keeps it from everyone till it happens, does what each step
  of its flights brings (orbit, science, the probe's re-entry, splashdown), keeps each city's missions done, and rolls
  the hazards. What each city has flown is saved in `launches.json`.
- `server/src/moonbases.ts`: a city needs its crewed orbit done and the Moon base research to launch a lander, base or
  not (bases from before the missions go with the Moon reset), and its city's first lander to land adds its science
  and `FIRST_LANDING_SCIENCE` (the ones after it, none). Its landers fly through the store; it does their touchdown,
  crash or splashdown.
- Old saves (Dec 14): `launches.json` loads without the Moon landing. Its flights under way are dropped (no refund),
  and a `landing` among a mayor's done missions becomes `lander`, so a city that flew it doesn't get its science
  twice. Its lander is open, since it flew crewed orbit before.
- Saves from before the store (Dec 14): the landers in `moonbases.json` (each base's `missions` and `homeward`) and the
  other flights in `launches.json` are taken into `flights.json` as they load, and the old files saved without them.
  The store takes a flight once, by its id (the landers get one from their base and launch time), so a restart, or a
  crash between the saves, brings no second copy (spaceflights.test.ts).
- `server/src/sim.ts` (tax bonus) and `server/src/disasters.ts` (warnings) ask `sim.space`, set by `index.ts`.
- `shared/src/journey.ts` (`groundLegs`): when each flight shows on a flat map (its climb, its way down) and where.
  `client/src/journey.ts` (`Journey`): the flight followed, over the flat map, space and the change of world.
- `client/src/spacetex.ts` draws the globe's clouds only with a weather satellite at work (`setGlobeClouds`).
- Dev hook: `{t:'devSpace', done: [...]}` marks missions flown (tests, test servers).

## The spaceflight roadmap

1. **Missions** (this document).
2. **Planned burns:** flights stay paths worked out from the clock, with the player placing burns in the space view.
   No physics ticking on the server: a mission is a few burns, and every position comes from the time.
3. **Launch windows and other destinations** from `solar.ts`, starting with Mars, whose window opens every 26
   months. Its coast of about 7 months raises the question of speeding up time.
4. **Later:** crews, docking, stations, rescue missions.
