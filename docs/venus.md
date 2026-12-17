# Venus: landers that make fire less of a chore

Asked for on Dec 15: late in the game the Moon and the rest take over and the city becomes more of an idle game, so
something to collect in space that makes the home city less work, and fires most of all. Venus, as its ground is 460 °C:
what lasts there stands up to fire here. (That a city can be made fireproof with it is the game's own idea.)

**The landers are switched off (Dec 16)**, until `deploy/pi/admin.sh set venusLanders on` (`server/src/settings.ts`; a local
server: `"venusLanders": true` in its `settings.json`). Off, nothing tells of them and nobody can launch one, also with a
probe at Venus, so nobody gets what they bring either; the probe works in full. The switch works at once for everyone
playing. Switched off again, a city keeps the fire level it has, and a lander under way finishes.

## The landers

Two missions at the spaceport (missions.ts), each out of sight till it opens, as for any planet (docs/rockets.md, "Missions
to a planet stay out of sight"; Dec 16):

1. **Venus probe** (`venusprobe`), once the mayor has found Venus in space (a double-click on it). As the Mars probe: $2M,
   200,000 science, one a city, one way; it stays in orbit round Venus. Finding Venus says nothing of it: the row is
   just there.
2. **Venus lander** (`venus`), once the city's own probe has got there: its row appears under
   the probe's, one step further in (Dec 16), as the Moon base lander's is under the crewed orbit's; the probe's says
   Done. It waits for the world's Heat-proof electronics research (below). The probe works on in orbit and stays in the Active tab. A city that flew a lander before there was a probe
   keeps it, and can send the probe too. $2M each, about 1.3 days there now (0.7 to 4.3, as Venus comes and goes).

**Heat-proof electronics (Dec 16)**, the world's research after Fusion power (docs/rockets.md), opens the landers: the
heat is what kills them. In April 2016 NASA Glenn in Cleveland ran silicon carbide chips for 521 hours in Venus'
conditions. Till it is done the lander's row is there but locked, "Needs Heat-proof electronics research", also for a city
that has flown one before; the probe needs none. Space stays a secret: everyone who sees the space techs sees this one,
but its texts and its news never mention Venus, and its "Unlocks: Venus landers" line is only there for a mayor who has
the landers' row (`techUnlocksFor`): Venus found, the probe there.

With `venusLanders` off the row is there all the same, locked, till the research is done (Dec 17): something to look
forward to. It has the name, the words and the price ($4M) of the mission to come, a ship with five landers.

A city flies four landers, one at a time, and no more: after the fourth the row says Done, with nothing to launch. Each
works on the ground till the heat gets it, and what it taught is then the city's for good (`venus.ts`, `VENUS_LANDERS`;
used in sim.ts).

**What a lander brings is found out afterwards (Dec 16).** Nothing before or during a flight says that there is anything
to learn, that it is about fire, or that there are four: the panel only says what the lander does. The news of a
lander's end says in a sentence what its science led to (`VENUS_LANDERS`' `news`), and a click on any fire station
lists what its city has by now and no more (`fireBoons`, `fireStationRows`), all of which needs the station's power. From then on, with none under way and more to send, the panel adds that
the city's scientists believe the next lander will be more successful (`nextLanderBetter`), and no more than that.

**Every reward from space has to show in the city (Dec 16)**, in some way that anyone can see: the user's rule, for
these and any later ones. Each of the first three landers builds up every fire station of its city: taller, then another floor, then three
truck doors; these three have a fire truck in an open door, and a city
without any keeps the station there always was (`fireStationKind`, tile kinds from `FIRE_STATION_BASE`; `art/prototype/venus/firestation/steps.py`). Only
the picture changes, never the saved tiles (the fourth brings a building of its own, below):
`client/src/firestations.ts` draws them by the city's fire level (below), again when it changes.

Other mayors' Venus missions are there for anyone to see, in space and on the Venus map, and their news goes to everyone
online, Venus found or not (Dec 16): coming across them by luck is part of the fun.

| #   | Lasts       | After                                                    | Its city's                                                                                              |
| --- | ----------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | 32 minutes  | what Venera 13 was built for                             | fire stations work in a wildfire's first minute too (`wildfireGear`)                                    |
| 2   | 127 minutes | what it lasted (1982)                                    | no fire breaks out by itself in reach of the city's powered fire stations, where 5% did (`fireSensors`) |
| 3   | 52 hours    | NASA's silicon carbide chips in Venus air, 521 h, at 10x | fire stations reach 14 tiles, not 12 (`fireStationRange`)                                               |
| 4   | 144 hours   | the same, 60 days, at 10x                                | it can build bases for fire helicopters (below)                                                         |

(Until later on Dec 16 the first brought a cladding that had fire spread half as often all over the city, and the
others came one later, the reach with the helicopters.)

What the suits do, in tiles burnt by a wildfire's five fires in a park with nothing but fuel around (median and 90% of
200, no helicopters). Beyond the stations' reach it rages as ever:

| Wildfire                       | Without   | With the suits |
| ------------------------------ | --------- | -------------- |
| In reach of 1 station          | 78 / 98   | 7 / 11         |
| In reach of 4 stations at once | 79 / 95   | 14 / 16        |
| Out of reach                   | 123 / 154 | 125 / 169      |
| All over the city, 4 stations  | 125 / 171 | 114 / 168      |

**The fire level (Dec 16).** How many landers have done their work is a number on the mayor's record, `fireLevel` (0 to 4,
`players.ts`), not counted from the flights each time: one place for the server's fires, the next lander, the panel and
every client's map to look. `launches.ts` raises it as a lander is done; everyone gets it with the city's plots
(`ClaimInfo`), again when it changes, and its mayor with their space programme. It goes when the mayor starts over, and
stays with a monument. The flights are saved at once and the mayors a little later, so a level lost to a crash in between
is caught up from the finished landers at the next start.

A lander's flight stays in the store when it is over (`left`), at most four a city, gone with the city: only its wreck, to
be seen on Venus.

## The fire helicopters and their base (Dec 16)

The fourth lander lets its city build **firefighter helicopter bases** (`helibase`, 4x4, $5,000, `UPKEEP_HELIBASE`), as
many as it likes. Until then nothing in the game tells of them, and the server knows no such tool; the news of that lander
is how its mayor hears, and the tool is in the toolbar from that moment (`unlockedOf`, net.ts `cityChanged`). It goes with
the fire level, at a fresh start. (For some hours the helicopters were the fire stations' own, on a helipad on the roof.)

Each powered base has one helicopter. A blaze anywhere in the city, however far, is the base's nearest its middle, and
only that base's helicopter goes. If it is out the blaze waits for it. It sees to its blazes one tile at a time, the
nearest first, and flies home when none is left. So fires close together get one helicopter, and fires in different parts
of town one each. Fire stations send none, and a base protects nothing around it.

- What burns within 6 tiles of something burning is one blaze (`LINK`). It goes by its middle, but stays with the
  helicopter already at it or on its way, so it doesn't change hands as it grows. One that breaks into far pieces midway
  between two bases can draw both.
- Over a fire it hovers 8 to 13 seconds (`FIRE_HELI_DOUSE_S`, up to the simulation's next step); then the tile below and
  the four beside it are out, leaving what a burnt-out fire leaves.
- A base that is demolished or loses its power sends none: its blazes are the next nearest base's from then on, and its
  helicopter turns back (from over a fire, once that is out).
- `server/src/firehelis.ts` sends them, in steps, from sim.ts `tick`: those that have hovered long enough put their fire
  out before the fires spread. Nothing is saved: after a restart they are sent again.
- The server tells each leg once, as it starts (`fireHelis`, `HeliLeg`, with whose base it is); where a helicopter is
  comes from that and the clock (`heliNow`), so everyone sees the same. `client/src/firehelis.ts` draws it, at the zooms
  the airport's shows at.
- It stands on its pad while it is home, without power too, and is gone from there while it's out, for everyone: a picture
  over the base's (`helibase-parked.png`), which has an H on the pad. Both, and the night lights with their slow red blink,
  are made by `art/prototype/venus/helibase/helibase.py`; the flying one is Micropolis' helicopter in red
  (`art/prototype/venus/helicopter.py`), over `HELIPAD_PX`.

What a wildfire burns in a city with all four landers and four fire stations: tiles, median and 90% of 300, and how long
it lasts (median). "In one place" is its five fires together, out of the stations' reach:

| Wildfire                         | No base          | 1 base           | 4 bases         |
| -------------------------------- | ---------------- | ---------------- | --------------- |
| Parks only, in one place         | 126 / 162, 295 s | 107 / 139, 185 s | 72 / 100, 155 s |
| Parks only, all over the city    | 104 / 162, 290 s | 80 / 122, 185 s  | 30 / 60, 95 s   |
| Homes and roads, in one place    | 117 / 144, 175 s | 113 / 137, 115 s | 84 / 105, 85 s  |
| Homes and roads, all over (lots) | 112 / 152 (10)   | 96 / 142 (8)     | 59 / 94 (6)     |

(A lot costs $100 to lay again, so a base never earns back its price in money: it is there for the fires nobody has to
see to any more.)

## Venus, the world

A world like Mars (`worlds.ts`), only small: 1024 x 512 tiles, as nothing is built there (docs/world-format.md). It is
made from Magellan's radar and topography (`tools/src/gen-venus.ts`); the server makes it when it starts without one,
as the others (about 250 MB to download, or copy `data/world-venus`, 2 MB, with `deploy/pi/push.sh --worlds=venus`).
Nothing on it is the server's but the ground: the client draws the landers from the flights.

- Its flat map opens for a city with the touchdown of its first lander, for good, with everyone's landers and wrecks on
  it (`canLookAt`, docs/one-simulation.md). Following its own first lander down goes on to the map as it comes out of the
  clouds. Before that, and with `venusLanders` off, there is the globe only: other cities' landers are followed in space.
- Each city has a field there (`venusSpot`, from the mayor's id, up to 54 degrees north or south), with a spot for each
  of its landers.
- The space view has the flight out, round Venus and down to the field (`planetflight.ts`). For its last minute, under
  the clouds, the flat map has it, and following it goes from one to the other as with the Moon (`journey.ts`).
- `client/src/venuslanders.ts` draws it as the Moon's landers are, with other sprites (`art/prototype/venus`): no flame,
  as it sinks under a brake disc in air as thick as water, and dust that hangs about. It browns in two steps, gives way,
  smokes for twenty minutes, and its wreck stays. The tile's card says whose it was and how long it lasted.
- Night there is at most about half as dark as elsewhere: it lasts two months, and a landing has to show.
