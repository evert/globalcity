# Venus: landers that make fire less of a chore

Asked for on Dec 15: late in the game the Moon and the rest take over and the city becomes more of an idle game, so
something to collect in space that makes the home city less work, and fires most of all. Venus, as its ground is 460 °C:
what lasts there stands up to fire here. (That a city can be made fireproof with it is the game's own idea.)

**The landers have a switch**: `deploy/pi/admin.sh set venusLanders on` (`server/src/settings.ts`; a local server:
`"venusLanders": true` in its `settings.json`; off by default, on in the live game since Dec 17). Off, nobody can launch
one, also with a probe at Venus, so nobody gets what they bring either; the probe works in full. The switch works at once for everyone
playing. Switched off again, a city keeps the fire level it has, and a ship under way gets there.

## The missions

Two missions at the spaceport (missions.ts), each out of sight till it opens, as for any planet (docs/rockets.md, "Missions
to a planet stay out of sight"; Dec 16):

1. **Venus probe** (`venusprobe`), once the mayor has found Venus in space (a double-click on it). As the Mars probe: $2M,
   200,000 science, one a city, one way; it stays in orbit round Venus. Finding Venus says nothing of it: the row is
   just there.
2. **Venus landers** (`venus`), once the mayor has found Venus, with or without a probe there (Dec 22; before, the city's
   own probe had to get there first): a ship with five landers. Its row is under the probe's, with the city's four requests, and waits for the world's Heat-proof electronics
   research. $4M each, 1 to 4 days there, as Venus comes and goes.

**Heat-proof electronics (Dec 16)**, the world's research after Fusion power (docs/rockets.md), opens the landers: the
heat is what kills them. In April 2016 NASA Glenn in Cleveland ran silicon carbide chips for 521 hours in Venus'
conditions. Till it is done the lander's row is there but locked, "Needs Heat-proof electronics research", also for a city
that has flown one before; the probe needs none. Space stays a secret: everyone who sees the space techs sees this one,
but its texts and its news never mention Venus, and its "Unlocks: Venus landers" line is only there for a mayor who has
the landers' row (`techUnlocksFor`): Venus found.

With `venusLanders` off the row is there all the same, locked, till the research is done (Dec 17): something to look
forward to. It has the name, the words and the price ($4M) of the mission to come, a ship with five landers.

## The landers: a puzzle (Dec 16)

The city's scientists have four requests, and every lander is planned to answer them before the heat gets it. Each
request answered is one step of the fire level: the rewards below, in their order. (It took the place of four landers
sent one by one, never flown on the live server; a prototype is on the branch `venus-puzzle`.)

- **The ship.** The mission costs $4M and waits in orbit round Venus with five landers and one hold of parts
  (`SHIP_HOLD`). A next one can go once its landers are gone, and none after the last request is answered. The Venus map
  opens for a city when its first ship gets there.
- **A drop** is a landing square (below), a pack (60 kg at most) and up to 16 jobs, done one after another. It counts at once, and its
  run, from the touchdown on, is seen by everyone looking, a minute of it in 0.75 s. The server works out the whole run at the drop, so a
  restart or a closed page loses nothing.
- **Nothing is left to chance**: the same plan at the same place does the same. Only results sent while the ship is
  overhead count. What a mayor can look up: what lies on the ground, heights, heat and rough ground (the map views), the
  names, the smoke, when the ship is overhead, and the timetable a plan comes to. What they have to find out: how fast
  the heat gets in, what gives out when, what the jobs warm, what is under a crust, and when it erupts.
- **The surface is there to see (after the first playtest, Dec 16)**, on the map, for everyone, from the start: having to
  take a picture to see a mountain's frost felt wrong. A photo finds nothing new and shows what the map has. A drill that
  brings none of what was asked for says so: "basalt, no frost".
- **Requests** (`VENUS_ASKS`, `ASK_POOL` in `shared/src/venuslander.ts`, words in `copy/venusMissions.ts`): eleven in four groups,
  a city has one of each group, always one about a volcano and one easy one. To drop or add one, change the pool: a
  city that had one that is gone gets another, and one that had answered it keeps what that brought and its place in the
  count (`past`). (A twelfth, two quakes heard from right above a chasm, went after the playtest of Dec 17, and the
  quakes and the chasms with it.)
- **Records.** A mayor has every lander they sent, failed ones too: where, pack, jobs, temperatures, what broke when,
  what was sent and what was left; from a list or the wreck, and one can be the start of the next plan.
- **Zoomed out** the map shows a mayor only their own landers, wrecks and scrap: others' have to be looked for closer up.
- **Who sees what.** Where a lander came down, that it works, how long it lasted and its wreck: everyone. What it does as it
  works, and what it found: its own city. The page is
  never sent when the volcano erupts before its city has recorded it, nor how a run under way ends. No rule of the heat is in the page's code:
  those are in `server/src/venusrun.ts` and `venussites.ts`.
- **The milestone.** The fourth answer is one, Venus science, told to everyone: that the city has completed it, nothing
  of what it found or what it brought. The first three are the city's own news. Its row in the Milestones panel is there
  once the city's first ship got there, and goes by quarters (Dec 17): four steps, and under them what each answer so far
  brought, nothing of what is still to come (`client/src/venusmilestone.ts`). In the percentage of its milestones each
  answer is one, four in all, only while `venusLanders` is on and the research is done (`milestonePercent`, by the fire level: the unlocked list
  has nothing of it before the fourth).
- **The volcano at work** smokes for everyone to see, and is another one every two weeks. When it erupts is for who has
  found out.

### Landing squares, and a planet that gets messier (Dec 17)

The map is small and wrecks show where others went, so everyone landed on top of everyone. A mayor picks a **square of
4 x 4 tiles** (`VENUS_SQUARE`; 256 x 128 of them), outlined when it is pointed at or picked, and the lander, 2 x 2 tiles,
comes down at a random free one of its four places (`server/src/venuslandings.ts`). Where makes no difference: all of a
square counts alike, with one height, roughness and kind of ground.

- **A square's values** (`squaresOf`): as high as its tile that stands out most from the land around, so a peak of one
  tile stays a peak and a pit a pit; as rough as its tiles are on average. What lies there is worked out by square. A
  volcano's summit is the four squares around its top, all the same for its gas.
- **What is drawn is what counts** (`venusTiles`): frost, hills and slopes fill their squares, worn back in bays where
  they end and never on the next square; a channel is a bed of about a tile and a half that winds through its squares
  (`channelCourse`). The map views step by square.
- **A wreck** stays whole for 5 days, lies in big pieces for a week, is scrap for three more, and then a stain
  (`wreckStage`; the page works it out from the times). A square with no free place breaks up its oldest wreck as the next
  lander touches down. Scrap can be landed on. A lander at work never is: with four at work the square is full, and the
  ship keeps its lander. None of it changes the ground or the rules.
- **City names stay**, also when the city is gone: a square's card lists whose landers came down there, the last five,
  and how many more.
- **What is kept**: the last 10 of a square and the last 1,500 in all, the rest as a count for their square, which is
  drawn as worn ground (`KEEP`, `ALL`). That is about 200 KB, sent whole to whoever opens the map (`venus`), and then only
  what changes (`venusLanders`).
- A save from before has no landings: they are made from the cities' records, each in the square its tile is in.
  A record keeps the height it landed at (`metres`), as its answers went by that.
- The parts in the scrap are `art/prototype/venus/scrap.py`'s; `client/src/venusscrap.ts` strews them.

A photo shows its own square and the eight around it, and an eruption is heard three squares away: about as far as before.

### Spoilers: what is where, and how fair it is

Places come from the real map and the gazetteer (`venussites.ts`): folds are the rough ground of the tesserae; mountains
are ground well above what's around it, or called Mons or Tholus; frost lies on them between 4.4 and 8.6 km, here and
there; channels follow the valles (Baltis Vallis by hand), over the lowest ground between their ends. The far south, with Magellan's gaps, is needed for nothing. The map shows
the same squares that the server goes by (`VenusSites.bits`, `VENUS_ON`).

`npx tsx tools/src/venus-bots.ts 300` plays it: whether each thing can be done at places that are right for it, and a
bot that knows what a mayor sees and learns the rest. Of 1,000 cities 66% are done with one ship and 100% with two, 5
landers in the middle (65% and 99% before the landing squares; 52% and 97% while places had to be found). A sensible first
plan for one request alone does it nearly always, except for air from the volcano as it erupts (38%) and a photo of that
(30%), as its times have to be heard first. Each can be done at every place that is right for it.

The microphone is needed for the hour of sound, which one city in three is asked for. Hearing when the volcano erupts helps
the bots little: before the squares, of 1,000 cities 65% are done with one ship, and 64% by bots that never listen for it.

Ways to make it harder, tried with the bots when a ship carried three drills and seven batteries (now four and nine, which
changes nothing for them) and quakes were asked for, none built:

| Change                                                 | One ship | Two ships | Landers |
| ------------------------------------------------------ | -------- | --------- | ------- |
| as it is                                               | 63%      | 99%       | 5       |
| the heat gets in 20% faster (`LEAK` 0.0162)            | 48%      | 99%       | 6       |
| 7 insulation, 10 coolant, 5 batteries, not 9, 13 and 7 | 40%      | 99%       | 6       |
| four landers a ship                                    | 37%      | 99%       | 5       |

A lighter lander (54 or 50 kg) hardly changes that, and at 50 kg two photos an hour apart can't be done at most places.
Three drills through a crust, not two, can't be done at most places with frost.

### To try it out

A test server with an empty save, `DEV_HOOKS=1 MISSION_SPEED=40000 DATA_DIR=<a new folder>`, then
`npx tsx tools/src/venus-cities.ts <server> <its DATA_DIR>`: three cities with all eleven requests between them, each with
a ship at Venus, and a link to play each. With `DEV_HOOKS` the panel has two more buttons, a new ship at once and
starting over; the live server runs without and takes neither. A ship launched there is at Venus within half a minute.

## What the answers bring

What each answered request brings the city, for good, in this order whatever the request was (`venus.ts`, `VENUS_LANDERS`;
used in sim.ts):

| #   | Its city's                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------- |
| 1   | fire stations work in a wildfire's first minute too (`wildfireGear`)                                    |
| 2   | no fire breaks out by itself in reach of the city's powered fire stations, where 5% did (`fireSensors`) |
| 3   | fire stations reach 14 tiles, not 12 (`fireStationRange`)                                               |
| 4   | it can build bases for fire helicopters (below)                                                         |

Nothing says before an answer that it brings anything, or that it is about fire: its news does (`VENUS_LANDERS`' `news`),
the lander's record keeps it with a picture, and a click on any fire station lists what its city has by now and no more
(`fireBoons`, `fireStationRows`), all of which needs the station's power.

**Every reward from space has to show in the city (Dec 16)**, in some way that anyone can see: the user's rule, for
these and any later ones. Each of the first three answers builds up every fire station of its city: taller, then another floor, then three
truck doors; these three have a fire truck in an open door, and a city
without any keeps the station there always was (`fireStationKind`, tile kinds from `FIRE_STATION_BASE`; `art/prototype/venus/firestation/steps.py`). Only
the picture changes, never the saved tiles (the fourth brings a building of its own, below):
`client/src/firestations.ts` draws them by the city's fire level (below), again when it changes.

Other mayors' Venus missions are there for anyone to see, in space and on the Venus map, and their news goes to everyone
online, Venus found or not (Dec 16): coming across them by luck is part of the fun.

What the suits do, in tiles burnt by a wildfire's five fires in a park with nothing but fuel around (median and 90% of
200, no helicopters). Beyond the stations' reach it rages as ever:

| Wildfire                       | Without   | With the suits |
| ------------------------------ | --------- | -------------- |
| In reach of 1 station          | 78 / 98   | 7 / 11         |
| In reach of 4 stations at once | 79 / 95   | 14 / 16        |
| Out of reach                   | 123 / 154 | 125 / 169      |
| All over the city, 4 stations  | 125 / 171 | 114 / 168      |

**The fire level (Dec 16).** How many of its requests a city has had answered is a number on the mayor's record, `fireLevel`
(0 to 4, `players.ts`): one place for the server's fires, the panel and every client's map to look. `launches.ts` raises
it as a lander's run ends; everyone gets it with the city's plots (`ClaimInfo`), again when it changes, and its mayor with
their space programme. It goes when the mayor starts over, and stays with a monument. `venus.json` is saved at once and
the mayors a little later, so a level lost to a crash in between is caught up at the next start.

## The fire helicopters and their base (Dec 16)

The fourth lander lets its city build **firefighter helicopter bases** (`helibase`, 4x4, $5,000, `UPKEEP_HELIBASE`), as
many as it likes. Until then nothing in the game tells of them, and the server knows no such tool; the news of that lander
is how its mayor hears, and the tool is in the toolbar from that moment (`unlockedOf`, net.ts `cityChanged`). It goes with
the fire level, at a fresh start. (For some hours the helicopters were the fire stations' own, on a helipad on the roof.)

Each powered base has one helicopter. A blaze anywhere in the city, however far, is the base's nearest its middle, and
only that base's helicopter goes. If it is out the blaze waits for it. It sees to its blazes one tile at a time, the
nearest first, and flies home when none is left. So fires close together get one helicopter, and fires in different parts
of town one each. Fire stations send none. A powered base also covers what is around it
as a fire station does, 2 tiles further (`heliportRange`: 16 tiles; Dec 22).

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

## The way down (Dec 17)

On Land the page follows the lander down, as a flight to the Moon is followed (docs/rockets.md, `journey.ts`): the space
view with its ship in orbit, the lander let go, a burn that turns it out of the ship's way round, the curve down to its
spot, the glow as it meets the air, three parachutes; then the flat map takes over at the same place and scale, zooms in,
and it sinks to its place in the square under its brake disc.

- **A flight of its own.** The server sends the very spot a ship's lander comes down on (`landerSpot`) and when it touches
  down (`FlightInfo.venus.drop`);
  `withDrops` (`shared/src/venusdrop.ts`) adds it to the flights a page has, from Land to touchdown, with a ground leg on
  Venus (`groundLegs`). So its card, following it, the hand-over and letting go are the Moon landers' code. Anyone in
  space by Venus sees it at the same moment and can follow it.
- **The times are the server's**: touchdown is `LANDER_DROP` (25 of a lander's minutes, 18.75 s) after Land, and the run
  starts then. 3.75 s go to the camera's way up to the ship (out of the flat map, no cut), 15 s (`DROP_MS`) from letting go to touchdown, the last 5.25 s of
  them (`LANDER_FALL`) on the flat map. Every page works out the steps (`DROP`) and the path from the touchdown alone, so
  one opened halfway comes in halfway, and follows it if it is the mayor's own.
- Let go of, it can be followed again: a double-click on it, or "Show on the map" in the panel.
- The camera starts with all of the planet behind the ship and comes closer in to the lander (`keepRange`).
- Near its edges the map can't have the lander in its middle; the space view then hands over with it as far off
  (`Renderer.within`).
- With no space view (no observatory, no WebGL) it is sent straight to the flat map's part (`quick`).
- The news of a landing comes as it lands. An earlier, cinematic version is on branch `venus-drop`.

## Venus, the world

A world like Mars (`worlds.ts`), only small: 1024 x 512 tiles, as nothing is built there (docs/world-format.md). It is
made from Magellan's radar and topography (`tools/src/gen-venus.ts`); the server makes it when it starts without one,
as the others (about 250 MB to download, or copy `data/world-venus`, 2 MB, with `deploy/pi/push.sh --worlds=venus`).
The landers, the wrecks and the smoke on it come from `venusmissions.ts` (`ServerMsg` 'venus').

- Its flat map opens for a city when its first ship is in orbit, for good, with everyone's landers and wrecks on it
  (`canLookAt`, docs/one-simulation.md). Before that, and with `venusLanders` off, there is the globe only.
- The panel is beside the map (`client/src/venuspanel.ts`) and moves by its title, as the dialogs do (`draggable.ts`); on a
  phone it is a sheet along the bottom, pulled up, half up or down by its title. The map never makes room for it: it has
  the limits it has everywhere. A city with a ship there opens Venus on this map. A click on the map picks the next
  lander's spot, zoomed out too, or opens the record of one's own lander there.
- The space view has the ship's flight out and its orbit (`planetflight.ts`), with as many landers on its frame as it has
  left, and a lander on its way down, for everyone (below).
- `client/src/venuslanders.ts` draws them, over the map views too, with sprites of `art/prototype/venus`. They stand
  upright over their tile (Dec 16: the buildings' slant is for large things, not for ships), so one comes straight down: no
  flame, as it sinks under a brake disc in air as thick as water, and dust that hangs about. It does its jobs for all to see, gives
  way, smokes for a while, and leaves its wreck.
- **What lies on the ground** is drawn into it: frost, lava channels, folded hills and the mountains' slopes.
  The server works it out as it starts (`venussites.ts`, about 0.3 s) and sends it with the ground (`VenusGroundMap.on`).
  Close up it is `client/src/venussurface.ts`, over a map view too (without the slopes there); the flat map further out,
  the globe and the minimap have it in the map's pictures (`venusMapIndices`, `shared/src/maptiles.ts`). White is frost
  and nothing else, so the map views have no white.
- **Map views (Dec 16).** Its Map view menu has three of its own instead of a city's: Height, Heat and Rough ground
  (`client/src/venusviews.ts`; `views` in `worlddefs.ts`). They show at every zoom, as that is where a mountain is looked
  for: further out a pixel is the highest of its tiles (the average, for roughness), and ground over 8 km is never drawn
  smaller than 7 px. Over 8 km there is Maxwell Montes, 27 squares, and the top of Maat Mons, one.
  The globe has them too (Dec 17, `client/src/globeviews.ts`): the same picture round the ball, over the night side as on the
  map, with what lies on the ground over it; made while the page is idle, so that turning one on costs no frame. The
  view stays on from the one to the other. Another world's go in `GLOBE_VIEWS`.
- **The dock (Dec 17)** is Venus' own once its map is open to the city, or others' landers are there (`UI.refreshDock`; the
  same under ☰ on a phone). My landers (G) flies to the city's newest, again to the one before. Venus (H) puts the panel
  away altogether and back: the plan and the run in it go on, and a dot on the button says that a run ended meanwhile.
  Venus stats (`venusstats.ts`): each city's landers and how many of its requests are answered, never which
  (`VenusMissions.tally`).
- The ground of a square is `venusGround` (`venusGroundAt`: of a tile's) (`shared/src/venusground.ts`): metres, to 10; roughness, 1 to 5; °C. The server
  has it as `WorldMap.ground`, the client gets it all once, as the map opens (`/map/venus/ground`, about 40 KB). A
  tile's card says all three.
- Night there is at most about half as dark as elsewhere: it lasts two months, and a landing has to show.
