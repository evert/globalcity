# Venus: landers that make fire less of a chore

Asked for on Dec 15: late in the game the Moon and the rest take over and the city becomes more of an idle game, so
something to collect in space that makes the home city less work, and fires most of all. Venus, as its ground is 460 °C:
what lasts there stands up to fire here. (That a city can be made fireproof with it is the game's own idea.)

## The landers

Two missions at the spaceport (missions.ts), each out of sight till it opens, as for any planet (docs/rockets.md, "Missions
to a planet stay out of sight"; Dec 16):

1. **Venus probe** (`venusprobe`), once the mayor has found Venus in space (a double-click on it). As the Mars probe: $2M,
   400,000 science, one a city, one way; it stays in orbit round Venus. Finding Venus says nothing of it: the row is
   just there.
2. **Venus lander** (`venus`), once the city's own probe has got there: its row appears under
   the probe's, one step further in (Dec 16), as the Moon base lander's is under the crewed orbit's; the probe's says
   Done. The probe works on in orbit and stays in the Active tab. A city that flew a lander before there was a probe
   keeps it, and can send the probe too. $2M each, about 1.3 days there now (0.7 to 4.3, as Venus comes and goes).

A city flies four landers, one at a time, and no more: after the fourth the row says Done, with nothing to launch. Each
works on the ground till the heat gets it, and what it taught is then the city's for good (`venus.ts`, `VENUS_LANDERS`;
used in sim.ts).

**What a lander brings is found out afterwards (Dec 16).** Nothing before or during a flight says that there is anything
to learn, that it is about fire, or that there are four: the panel only says what the lander does. The news of a
lander's end says in a sentence what its science led to (`VENUS_LANDERS`' `news`), and a click on any fire station
lists what its city has by now and no more (`fireBoons`, `fireStationRows`): what the station does with it, which needs
power, apart from what holds all over the city. From then on, with none under way and more to send, the panel adds that
the city's scientists believe the next lander will be more successful (`nextLanderBetter`), and no more than that.

**Every reward from space has to show in the city (Dec 16)**, in some way that anyone can see: the user's rule, for
these and any later ones. Each lander builds up every fire station of its city: taller, then another floor, then three
truck doors, then a helipad and an antenna with a slow red light in place of the FD sign; all of them have a fire truck
in an open door (`fireStationKind`, tile kinds from `FIRE_STATION_BASE`; `art/prototype/venus/firestation/steps.py`). Only
the picture changes, never the saved tiles:
`client/src/firestations.ts` draws them by the city's fire level (below), again when it changes.

Other mayors' Venus missions are there for anyone to see, in space and on the Venus map, and their news goes to everyone
online, Venus found or not (Dec 16): coming across them by luck is part of the fun.

| #   | Lasts       | After                                                    | Its city's                                                                                              |
| --- | ----------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | 32 minutes  | what Venera 13 was built for                             | fire spreads half as often (`CLADDING_SPREAD`)                                                          |
| 2   | 127 minutes | what it lasted (1982)                                    | fire stations work in a wildfire's first minute too (`wildfireGear`)                                    |
| 3   | 52 hours    | NASA's silicon carbide chips in Venus air, 521 h, at 10x | no fire breaks out by itself in reach of the city's powered fire stations, where 5% did (`fireSensors`) |
| 4   | 144 hours   | the same, 60 days, at 10x                                | fire stations reach 14 tiles, not 12 (`fireStationRange`), and each has a helicopter (below)            |

**The fire level (Dec 16).** How many landers have done their work is a number on the mayor's record, `fireLevel` (0 to 4,
`players.ts`), not counted from the flights each time: one place for the server's fires, the next lander, the panel and
every client's map to look. `launches.ts` raises it as a lander is done; everyone gets it with the city's plots
(`ClaimInfo`), again when it changes, and its mayor with their space programme. It goes when the mayor starts over, and
stays with a monument. The flights are saved at once and the mayors a little later, so a level lost to a crash in between
is caught up from the finished landers at the next start.

A lander's flight stays in the store when it is over (`left`), at most four a city, gone with the city: only its wreck, to
be seen on Venus.

## The fire helicopters (Dec 16)

With the fourth lander each powered fire station has a helicopter (asked for in place of one parked on its helipad). A
blaze anywhere in the city, however far, is the station's nearest its middle, and only that station's helicopter goes.
If it is out the blaze waits for it. It sees to its blazes one tile at a time, the nearest first, and flies home when
none is left. So fires close together get one helicopter, and fires in different parts of town one each.

- What burns within 6 tiles of something burning is one blaze (`LINK`). It goes by its middle, but stays with the
  helicopter already at it or on its way, so it doesn't change hands as it grows. One that breaks into far pieces midway
  between two stations can draw both.
- Over a fire it hovers 8 to 13 seconds (`FIRE_HELI_DOUSE_S`, up to the simulation's next step); then the tile below and
  the four beside it are out, leaving what a burnt-out fire leaves.
- A station that is demolished or loses its power has none: its blazes are the next nearest station's from then on, and
  its helicopter turns back (from over a fire, once that is out).
- `server/src/firehelis.ts` sends them, in steps, from sim.ts `tick`: those that have hovered long enough put their fire
  out before the fires spread. Nothing is saved: after a restart they are sent again.
- The server tells each leg once, as it starts (`fireHelis`, `HeliLeg`); where a helicopter is comes from that and the
  clock (`heliNow`), so everyone sees the same. `client/src/firehelis.ts` draws it, at the zooms the airport's shows at.
- Its sprite is Micropolis' helicopter in red (`art/prototype/venus/helicopter.py`). It takes off from `HELIPAD_PX`.

Tiles burnt in a park with nothing but fuel around, median and 90% of 200 fires or more, a city with all four landers:

| Fire                                  | Without | With    | Out after (median) |
| ------------------------------------- | ------- | ------- | ------------------ |
| One, 60 tiles from the station        | 1 / 5   | 1 / 3   | 40 s, then 35 s    |
| Wildfire in one place, 1 station      | 40 / 54 | 37 / 50 | 195 s, then 125 s  |
| Wildfire in one place, 4 stations     | 38 / 55 | 30 / 45 | 195 s, then 115 s  |
| Wildfire in one place, 8 stations     | 39 / 55 | 27 / 40 | 200 s, then 100 s  |
| Wildfire all over the city, 1 station | 37 / 55 | 31 / 46 | 205 s, then 135 s  |
| Wildfire all over, 4 stations         | 30 / 45 | 18 / 31 | 180 s, then 85 s   |
| Wildfire all over, 8 stations         | 24 / 39 | 10 / 18 | 170 s, then 40 s   |

(At the airport's speed with 10 seconds over a fire, one wildfire with one station burnt as much as without: 37 / 55.)

## Venus, the world

A world like Mars (`worlds.ts`), only small: 1024 x 512 tiles, as nothing is built there (docs/world-format.md). It is
made from Magellan's radar and topography (`tools/src/gen-venus.ts`); the server makes it when it starts without one,
as the others (about 250 MB to download, or copy `data/world-venus`, 2 MB, with `deploy/pi/push.sh --worlds=venus`).
Nothing on it is the server's but the ground: the client draws the landers from the flights.

- Each city has a field there (`venusSpot`, from the mayor's id, up to 54 degrees north or south), with a spot for each
  of its landers.
- The space view has the flight out, round Venus and down to the field (`planetflight.ts`). For its last minute, under
  the clouds, the flat map has it, and following it goes from one to the other as with the Moon (`journey.ts`).
- `client/src/venuslanders.ts` draws it as the Moon's landers are, with other sprites (`art/prototype/venus`): no flame,
  as it sinks under a brake disc in air as thick as water, and dust that hangs about. It browns in two steps, gives way,
  smokes for twenty minutes, and its wreck stays. The tile's card says whose it was and how long it lasted.
- Night there is at most about half as dark as elsewhere: it lasts two months, and a landing has to show.
