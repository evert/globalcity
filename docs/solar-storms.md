# Solar storms

Status: built on branch solar-storms: flares (step A), the Moon's dose (step B), the solar watch probe, satellites
and power grids on the Earth. Flares fire
by themselves only with the `solarFlares` setting on (off by default). A Moon hazard
on top of Moon survival (docs/moon-survival.md).

## Goal

Now and then the Sun flares. Most flares miss us. When one is aimed our way, some hours later its particles reach the
Earth and the Moon, and every Moon base is under a storm for a few hours (the Earth gets auroras). Crew in a habitat are safe. Crew out at a mine or on the rover take a dose. The mayor's choice is to shelter
(work stops) or to keep working (the dose adds up). A crew member over the limit stops working and has to fly home.
A base with water and power to spare can sit a storm out without noticing. A tight one has to spend either output or
crew.

## Flares have a direction (Dec 19)

The light of a flare goes everywhere: everyone sees the flash. Its particles don't. They follow the Sun's magnetic
field, which the turning Sun winds into a spiral (the Parker spiral), so a world is hit only when the flare is "well
connected" to it: about 60° west of the Sun's centre as seen from that world, near its western edge, not facing it.
The cloud thrown out with it (the CME) is a cone of about 30–90°; a rare wide one reaches worlds far apart.

- **Every flare has a direction:** a longitude on the Sun (heliocentric, the ecliptic of J2000), its active region's
  place at that moment, and a half-width. It hits a world when the world's field line starts within that half-width
  of it. The field line from a world at longitude λ and distance r (AU) starts on the Sun at λ + 61.4° × r (`SPIRAL`:
  the Sun's turn of 25.38 days, a 400 km/s wind). The game's own planet places (`heliocentric`, sky.ts) decide it.
- **The Moon shares the Earth's storms.** The Earth's field and air shield it: no dose there, but **auroras** on the
  Earth map, for everyone (no Moon base needed).
- **Mars gets its own storms**, when a cone points its way: the Earth and Mars are mostly hit at different times, both
  only near alignment or by a wide one. Its dose: "On Mars" below.
- **Active regions** (sunspot groups) live 10–40 days and turn with the Sun (25.38 days, sidereal). Each fires now and
  then, each time aimed where it is then: one can hit the Earth and, about two weeks later, Mars (as in May 2024).
  Two to four are active at a time.
- **Arrival:** really minutes to a few hours; here `STORM_WARN` (3 h) at 1 AU, in proportion to the distance (Mars
  about 4.6 h), as a game choice. A storm lasts `STORM_LENGTH` (6 h) wherever it hits.
- **The server keeps the regions and the next flare** to itself (`DATA_DIR/flares.json`); clients hear of a flare as it
  flashes (`{t:'flares'}`), with where it is aimed and whom it hits when. At most 6 regions and the last 20 flares of
  the last two days are kept.

## What happens

1. **Flare.** At its flare time the Sun in the space view flashes, and its cone shows where it's aimed. When it is
   aimed at the Earth, every base's panel shows the storm and when it hits. Mayors whose crew would take a dose get a
   web push.
2. **Waiting** (`STORM_WARN`, 3 h). Nothing changes yet. The mayor can switch modules to shelter.
3. **Storm** (`STORM_LENGTH`, 6 h), at every Moon base at once, day or night. At the start, crew working in a module
   set to shelter walk to a habitat, and that module stands still, as it does when it's off for the night. Crew who
   clean the arrays stay in. Everyone else keeps on and takes a dose each step, at their place's rate.
4. **All clear.** The crew walk back out and the modules run again. A crew member whose dose went over `DOSE_LIMIT`
   is **grounded**: no work and no cleaning, still eating and breathing, until a lander takes them home (four fly
   by themselves).
5. **Recovery.** Each crew member's dose falls by `DOSE_HEAL` a day, down to 0. Being grounded doesn't heal: it lasts
   until they fly home.

## Numbers (first proposals)

| What                            | Proposal                                                     | Constant       |
| ------------------------------- | ------------------------------------------------------------ | -------------- |
| Flares                          | 2–4 active regions, each firing every 30 h on average        | `REGION_*`     |
| Cone half-width                 | 10–35°; 1 in 20 wide, 70–110°                                | `HALF_*`       |
| Storms at the Earth and Moon    | about one flare in seven aimed at us: every ~72 h on average |                |
| Warning (flare → storm)         | 3 h                                                          | `STORM_WARN`   |
| Length                          | 6 h                                                          | `STORM_LENGTH` |
| Dose outside                    | 50 mSv an hour: 300 a storm                                  | `DOSE_OUT`     |
| Dose in a work module or lander | 10 mSv an hour: 60 a storm                                   | `DOSE_IN`      |
| By lunar night (Dec 20)         | half of either, hour by hour at the base's own sun           | `NIGHT_DOSE`   |
| Dose in a habitat               | 0                                                            |                |
| Limit                           | 600 mSv (NASA's career limit)                                | `DOSE_LIMIT`   |
| Recovery                        | −10 mSv a day (an outside storm is gone in 30 days)          | `DOSE_HEAL`    |

**Where crew are**, by the modules with staff in `lunar.ts` (`STAFF_ORDER`):

- **Outside** (`DOSE_OUT`): `icemine`, `he3mine`, `garage` (the driver is out on the rover), and the cleaners, who
  always shelter.
- **Inside a work module** (`DOSE_IN`): `lab`, `hydroponics`, `fuelcell`. They are pressurised but thin-walled. Crew
  living in a parked lander get this rate too.
- **Shelter** (0): a running `habitat`, for its own crew, and for the crew who walked in from a module set to shelter.

**What this adds up to.** The same people work outside in every storm (Dec 21), so a miner who works through daytime
storms takes 300 mSv each time and loses about 30 to recovery between two: grounded in the third storm, about a week
in, unless the mayor swaps them. By night it takes twice as many. A base that shelters loses 6 h of mine work every 3
days (about 8%); less if its mines are off at night, as storms then cost them nothing. An inside worker takes
about 60 every 3 days and loses about 30, so their dose creeps up slowly. The fuel cell plant's night worker counts
here.

## Crew and mayor

**What the crew does by itself**

- Each keeps their job, and with it their dose (Dec 21, the user: no rotating by themselves, it made storms too easy).
  `crewJobs` (lunarlife.ts) says who works where; the save has it beside the doses (`doseAt`). Doses from older saves
  get jobs once: the lowest dose the most needed work.
- At the start of a storm they walk in from modules set to shelter, and stop cleaning.
- Grounded crew leave their job and no one takes it over; a helium 3 mine short of its shift of 3 stops.
- Who leaves the base (`crewLeaving`): the grounded first, then others with no job (highest dose first), then from the
  least needed work.
- Of the crew the habitats don't house, the same ones stay in the landers.

**Swapping by hand (Dec 21).** A module's − takes off the worker with the highest dose there, its + sends the one with
the lowest dose of those with no job.

**Bringing them in (Dec 21).** While a storm is on, an outside module's dialog has "Bring crew in", for every city: it
switches the module off, its crew keep their jobs in the habitat, and it stays off after the storm till the mayor
switches it on ("Send crew out").

**What the mayor decides.** One new switch per module, next to the night setting: **In storms: Work / Shelter**. It
exists only on the outside modules (ice mine, helium 3 mine, rover garage). The inside modules always work at
`DOSE_IN`. The fuel cell plant has no switches and keeps working, as it does now. There's no base-wide switch.
Default: **Work**, so bases behave as they do today until the mayor acts (see Q1).

## What's visible

- **Space view:** at the flare, a white flash on the Sun at its active region that fades to a bright spot within a
  minute or two. Its cone grows out from the Sun on the plane of the planets as the particles go, bent along the
  spiral, so whoever looks can read whether it's aimed at them; it fades once it has passed. Only cities with an
  observatory see it, as with the rest of space; no text says what it means.
- **Earth map:** while a storm is at the Earth, auroras on the night side: a green band round each magnetic pole,
  reaching about 55° magnetic latitude, zoomed out and zoomed in.
- **Moon map:** at the storm's start, one astronaut per sheltering worker walks from their module to the nearest
  running habitat, and walks back at the all clear. This reuses the cleaner's walk and sprite (`client/src/cleaner.ts`)
  without the brush, worked out on each page from the storm's times, like the cleaner. The sheltering modules show as
  stopped (`MoonBaseInfo.stopped`, as now), the rover stops where it is, and no one is out cleaning.
- **Base panel / corner box:** "Solar storm in 2 h 40 min", then "Solar storm: 3 h 10 min left" with who
  is outside, in modules and in landers, what each takes an hour now, and the highest dose of the 600 limit. Each
  module's row and dialog show its own crew's doses and rate. The crew
  section shows each member's dose, "Dose 0 · 60 · 300 · 610 mSv", and "Grounded: 1".
- **Module dialog:** the storm switch, for outside modules.
- No text about causes or what to do (players figure it out). All copy goes to the user's sign-off (`npm run copy`).

## Web push

- **At the flare**, only to a mayor whose base would take an outside dose in this storm: crew at an outside module
  that is set to Work and will run at the storm's time (on, and set to run at night if it's night then). Text: "Solar
  storm at your Moon base in 3 h." A base that shelters gets nothing, so the pushes don't pile up every 3 days.
- **When crew are grounded**, once per storm: "2 crew at your Moon base are over 600 mSv."
- Sent through `tell()` with a `MissionPush`, like the dust warning (`warnDust`).

## Other systems

- **Dust cleaner:** no cleaning while a storm is on (`moveDust` gets 0 idle crew for those steps). Dust keeps building.
- **Night:** a storm hits by night too, but most outside modules are off then (`nightOn: false`), so night storms
  mainly reach the fuel cell plant's worker and modules switched on for the night.
- **Habitats short of power:** crew living in a lander take `DOSE_IN`. If a sheltering worker can't fit in a running
  habitat they go to a lander (`DOSE_IN`).
- **Evacuation, emergency, standby:** a stranded or standby base is frozen (as in `lifeRates`), so no dose. A rescue
  lander takes grounded crew first. Crew who come home lose their dose. A city that's abandoned brings its crew home,
  as now.
- **Flights, hops, return flights:** no dose in flight. Crew are safe from liftoff (decision 4), and flights run at
  10×. Storms don't stop launches or landings. Crew landing during a storm come down into the shelter of their habitat
  like everyone else.
- **Milestone:** grounding isn't an emergency, so it doesn't break the full-cycle run.
- **Forecast:** unchanged (simple on purpose). The storm line is the warning.

## On Mars (Dec 22)

The same engine and numbers (`BaseWorld.storms`: 'mars'), from the flares that hit Mars.

- **Who takes a dose:** only crew in the lab, the hydroponics bay or a parked lander (`DOSE_IN`, half by night): at most
  60 mSv a storm. No one works outside: the ice mine digs with no crew, so it has no storm switch and never stops for a
  storm (`hasStormSwitch`). Rovers and modules without crew go on as ever.
- **News** only for mayors with crew there; no push, since no one is out. Needs you has a line for each world of mine that
  is hit (`client/src/stormalerts.ts`): with the probe to the Sun from there, else to that base.
- **A storm over before the server started** gives no dose as a base catches up (`stormsFrom`).

## Solar watch probe (Dec 19)

A probe parked between the Sun and the Earth, as SOHO is at L1 (1.5 million km sunward), sees a flare's cloud leave.

- **Without one**, a city hears of a storm `STORM_SHORT_WARN_MS` (30 min) before it hits: the base panel's line and
  the push. The flash on the Sun shows to everyone with an observatory; the cone doesn't.
- **With one**, its own city (no one else) hears at the flare, 3 h ahead, and sees the cone in the space view.
- **Secret:** the mission row appears only once the city has found the Sun (double-click in the space view,
  `bodiesSeen`), like the planets' probes; no locked row or hint before that.
- **Mission** (`missions.ts` `sunprobe`, `sunwatch.ts`): after the first probe, no research, $1.5M, 100,000 science,
  10 days out (1 at the server's pace), then it stays round a slow halo loop at L1, out of every hazard. One a city.
- **City reward:** its arrival unlocks the **ground station** (2x2, $20,000, one a city, needs power), a dish with a
  blinking beacon at night (`art/prototype/groundstation`). Hidden until then.

## On the Earth (Dec 19)

- **Satellites:** each satellite in Earth orbit rolls its `stormLoss` once at the start of each storm at the Earth
  (launches.ts), halved (`STORM_LOSS_WATCHED`) for a city with its solar watch probe in place. The old random storm
  (about every 91 days) is gone, its `stormAt` dropped from launches.json. No flares, no losses.
- **Power grids** (`server/src/gridtrip.ts`, `shared/src/geomag.ts`): a city under the aurora band, round either
  magnetic pole (the auroras' tilted dipole), day side or night side, is rolled once a storm, the first moment its
  mayor is playing in it: the disasters' rule (last seen within `FIRE_OWNER_ONLINE_MS`, online for
  `DISASTER_JOIN_GRACE_MS`), so idle and frozen cities are never hit. Odds: 0 below magnetic latitude 45, rising to
  full at 55 (the red glow); full odds `0.15 + 0.0015` per power-line tile, at most 0.6; halved with a solar watch
  probe. A trip puts the city's whole grid out for 5 minutes (`GRID_TRIP_MS`), then power comes back by itself: the
  usual bolts and dark zones, no news line. In memory only (a restart mid-storm may roll a city again). `devTrip`
  (DEV_HOOKS) trips a city by name.
- In a pure dipole the southern band sits lower: Hobart and Dunedin get about half odds, Patagonia almost none;
  Scandinavia, Canada, St Petersburg full; London, Amsterdam, Toronto, Chicago most; Paris, New York about half.

- `shared/src/flares.ts` (new): `FlareInfo`, the spiral (`SPIRAL`, `footOf`), whom a flare hits (`flareHits`), the
  cone's edges for drawing, and the dose constants. Tests in `shared/test/flares.test.ts`.
- `server/src/flares.ts` (new): the active regions, the next flare (server only, never sent, so clients can't read the
  future) and the last flares, saved in `DATA_DIR/flares.json`; `{t:'flares'}` to everyone on hello and when one
  flashes or ends. The Sun fires flares by itself only while the `solarFlares` setting is on (off by default:
  `deploy/pi/admin.sh set solarFlares on`); by hand, `deploy/pi/admin.sh flare earth|mars|none|<degrees> [half]`
  (`POST /admin/flare`) fires one now, on prod too, and `devFlare` (DEV_HOOKS, `?flare=` on the test server).
- `shared/src/lunarlife.ts` (step B): `LifeBase` gets `storms` (start/end pairs at the Moon) and `dose: number[]` (one
  per crew member). In `lifeFlows`, a module set to shelter doesn't run while a storm is on (the night path) and `idle`
  doesn't clean. `step` adds dose and recovery, each at their own job's rate (`crewRates`), so a base stepped in pieces comes out the same as one
  stepped in one go, as dust does. `LifeResult` returns the new doses.
- `server/src/moonbases.ts` (step B): `BaseRec.dose?: number[]` (absent means all 0; its length is the crew count) and
  `switches[key].storm?: 'shelter'`. The storms come from the flares. Events: the flare (push), the start, the end
  (grounding, push). Grounded crew are seated first in `sendHome`, `leave` and rescue.
- `MoonBaseInfo` / `MyMoonBase`: the storm's `{ flare, start, end }` or null; the doses on `MyMoonBase` only.
- Client: `globe.ts` for the Sun's flash and the cone, `aurora.ts` (new) for the Earth map's auroras, `moonui.ts` for
  the panel, line and switch, `cleaner.ts` for the walk in and out.
- **Bounded:** at most 6 regions and 20 flares (two days), the doses are one number per crew member (clamped at
  1,000), and the next flare is a single time per region.

## Later

- **Regolith cover:** a rover garage job that banks regolith over a pressurised module (lab, hydroponics, fuel cell
  plant) over some rover-hours. A covered module works through storms with no dose. The mines can't be covered: they
  stay the real choice.
- **Mars:** its own storms from the flares aimed at it (above), on the one solar-system clock. Weaker there: 1/r² at
  1.52 AU (about 0.43), halved again by the air, for about 0.2× the Moon's dose per storm. They matter once a Mars base
  has crew (robots come first).
- Sunspots on the Sun's disc for the active regions, so a region turning towards us can be watched.
- Storms of different strength (the flare's class shown on the Sun as a true number), if a single size turns out
  dull.

## Open questions for the user

Working answers, not yet confirmed by the user (Dec 19: taken as given to build on for now).

1. **Default for the storm switch: Work or Shelter?** Recommend **Work**. Bases behave as they do today, and the hazard
   is real for a mayor who doesn't act. With Shelter as the default, storms cost about 8% of mine time and nothing
   else.
2. **Do inside modules (lab, hydroponics, fuel cell plant) take a dose?** Recommend **yes, at `DOSE_IN`, with no
   switch**. It's small and recovery mostly cancels it. Without it, only the mines and the garage matter.
3. **Grounded crew: wait for a lander, or leave on their own?** Decided by the user, Dec 22: **four of them fly home by
   themselves** (`GROUNDED_HOME`) on a parked lander, the base's last one too. Fewer than four wait for more, for the
   mayor to send a lander, or for an evacuation, which take them first.
4. **Does dose recover?** Recommend **yes, −10 mSv a day**. In reality it doesn't, but without recovery every crew
   member is eventually grounded even at a base that only takes inside doses.
5. **Shared dose (lowest first) or fixed jobs?** Decided by the user, Dec 21: **fixed jobs**, swapped by hand (above).
6. **Storm numbers:** every ~72 h on average at the Earth and Moon, 3 h warning, 6 h long. Recommend **these to
   start**, to tune in play.
   If sheltering turns out too cheap, make storms longer before making them more frequent.
7. **Regolith cover: over work modules (as above) or over habitats?** Habitats are already safe here, so recommend
   **work modules**.
8. **Mars:** its own storms from flares aimed at it (Dec 19), at about 0.2× the dose, built with the Mars crew stage.

**One storm made stronger by hand** (Dec 22): `deploy/pi/admin.sh storm earth 2` doubles the dose of the storm on or
coming there (`FlareHit.strength`), from that moment on. Later storms are as usual.

**Doses differ from person to person** (Dec 22): in each storm, each of the crew takes up to 20% more or less than the
usual (`DOSE_SPREAD`, `crewLuck`), so they reach the limit, and fly home, at different times. A helium 3 mine short of its shift of 3
stops, which spares the rest of its crew.
