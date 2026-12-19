# Solar storms

Status: design, not built. A Moon hazard on top of Moon survival (docs/moon-survival.md).

## Goal

Now and then the Sun flares. Some hours later its particles reach the Moon and every base is under a storm for a few
hours. Crew in a habitat are safe. Crew out at a mine or on the rover take a dose. The mayor's choice is to shelter
(work stops) or to keep working (the dose adds up). A crew member over the limit stops working and has to fly home.
A base with water and power to spare can sit a storm out without noticing. A tight one has to spend either output or
crew.

## What happens

1. **Flare.** A storm is planned on the server (below). At its flare time the Sun in the space view flashes, and every
   base's panel shows the storm and when it hits. Mayors whose crew would take a dose get a web push.
2. **Waiting** (`STORM_WARN`, 3 h). Nothing changes yet. The mayor can switch modules to shelter.
3. **Storm** (`STORM_LENGTH`, 6 h), at every Moon base at once, day or night. At the start, crew working in a module
   set to shelter walk to a habitat, and that module stands still, as it does when it's off for the night. Crew who
   clean the arrays stay in. Everyone else keeps on and takes a dose each step, at their place's rate.
4. **All clear.** The crew walk back out and the modules run again. A crew member whose dose went over `DOSE_LIMIT`
   is **grounded**: no work and no cleaning, still eating and breathing, until a lander takes them home.
5. **Recovery.** Each crew member's dose falls by `DOSE_HEAL` a day, down to 0. Being grounded doesn't heal: it lasts
   until they fly home.

## Numbers (first proposals)

| What                            | Proposal                                                    | Constant          |
| ------------------------------- | ----------------------------------------------------------- | ----------------- |
| How often                       | at random, 72 h apart on average, never closer than 12 h    | `STORM_GAP_*`     |
| Warning (flare → storm)         | 3 h                                                         | `STORM_WARN`      |
| Length                          | 6 h                                                         | `STORM_LENGTH`    |
| Dose outside                    | 50 mSv an hour: 300 a storm                                 | `DOSE_OUT`        |
| Dose in a work module or lander | 10 mSv an hour: 60 a storm                                  | `DOSE_IN`         |
| Dose in a habitat               | 0                                                           |                   |
| Limit                           | 600 mSv (NASA's career limit)                               | `DOSE_LIMIT`      |
| Recovery                        | −10 mSv a day (an outside storm is gone in 30 days)         | `DOSE_HEAL`       |

**Where crew are**, by the modules with staff in `lunar.ts` (`STAFF_ORDER`):

- **Outside** (`DOSE_OUT`): `icemine`, `he3mine`, `garage` (the driver is out on the rover), and the cleaners, who
  always shelter.
- **Inside a work module** (`DOSE_IN`): `lab`, `hydroponics`, `fuelcell`. They are pressurised but thin-walled. Crew
  living in a parked lander get this rate too.
- **Shelter** (0): a running `habitat`, for its own crew, and for the crew who walked in from a module set to shelter.

**What this adds up to.** Take a base of 6 with 3 at the ice mine, working through every storm. Each storm adds 900
mSv and recovery takes off about 180, so after about five storms (around two weeks) the crew starts getting grounded.
A base that shelters loses 6 h of mine work every 3 days (about 8%), and only when the storm falls by day, since the
mines are off at night anyway. Inside workers take about 60 every 3 days and lose about 30 to recovery, so their dose
creeps up slowly. The fuel cell plant's night worker counts here.

## Crew and mayor

**What the crew does by itself**

- They share the dose: in each step outside work goes to the crew with the lowest dose first. Ice-mine work rotates,
  and the panel shows the whole crew's doses rising together.
- At the start of a storm they walk in from modules set to shelter, and stop cleaning.
- Grounded crew give up their jobs (`fitWorkers`, the same as crew moving into a lander). `sendHome` and an evacuation
  (`leave`) seat grounded crew first.

**What the mayor decides.** One new switch per module, next to the night setting: **In storms: Work / Shelter**. It
exists only on the outside modules (ice mine, helium 3 mine, rover garage). The inside modules always work at
`DOSE_IN`. The fuel cell plant has no switches and keeps working, as it does now. There's no base-wide switch.
Default: **Work**, so bases behave as they do today until the mayor acts (see Q1).

## What's visible

- **Space view:** at the flare, a white flash on the Sun's disc that fades to a bright spot within a minute or two.
  The spot stays until the storm ends. Only cities with an observatory see it, as with the rest of space.
- **Moon map:** at the storm's start, one astronaut per sheltering worker walks from their module to the nearest
  running habitat, and walks back at the all clear. This reuses the cleaner's walk and sprite (`client/src/cleaner.ts`)
  without the brush, worked out on each page from the storm's times, like the cleaner. The sheltering modules show as
  stopped (`MoonBaseInfo.stopped`, as now), the rover stops where it is, and no one is out cleaning.
- **Base panel / corner box:** one line, "Solar storm in 2 h 40 min", then "Solar storm: 3 h 10 min left". The crew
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

## Code

- `shared/src/solarstorms.ts` (new): the constants, `doseRate(id, inside)` and `stormAt(storms, ms)`. Tests in
  `shared/test/solarstorms.test.ts`.
- `shared/src/lunarlife.ts`: `LifeBase` gets `storms` (start/end pairs) and `dose: number[]` (one per crew member).
  In `lifeFlows`, a module set to shelter doesn't run while a storm is on (the night path) and `idle` doesn't clean.
  `step` adds dose and recovery, lowest dose first, so a base stepped in pieces comes out the same as one stepped in
  one go, as dust does. `LifeResult` returns the new doses.
- `server/src/moonbases.ts`: `BaseRec.dose?: number[]` (absent means all 0; its length is the crew count) and
  `switches[key].storm?: 'shelter'`. Storms are one record for the whole Moon: `{ next, storms }` in the bases' save,
  holding the next flare (server only, never sent, so clients can't read the future) and the last 20 storms. Every
  base is stepped each tick, so 20 is plenty. Events: the flare (push), the start, the end (grounding, push). Grounded
  crew are seated first in `sendHome`, `leave` and rescue. Add `devFlare()` next to `devSkip`.
- `MoonBaseInfo` / `MyMoonBase`: the storm's `{ flare, start, end }` or null; the doses on `MyMoonBase` only.
- Client: `globe.ts` / `spacegl.ts` for the Sun's flash and spot (`uMode 2`), `moonui.ts` for the panel, line and
  switch, `cleaner.ts` for the walk in and out.
- **Bounded:** the storm list is capped at 20, the doses are one number per crew member (clamped at 1,000), and the
  next flare is a single time.

## Later

- **Regolith cover:** a rover garage job that banks regolith over a pressurised module (lab, hydroponics, fuel cell
  plant) over some rover-hours. A covered module works through storms with no dose. The mines can't be covered: they
  stay the real choice.
- **Mars:** the same flares on the one solar-system clock, arriving some hours later. They're weaker at Mars: 1/r² at
  1.52 AU (about 0.43), halved again by the atmosphere, for about 0.2× the Moon's dose. They only matter once a Mars
  base has crew (robots come first).
- Storms of different strength (the flare's class shown on the Sun as a true number), if a single size turns out
  dull.

## Open questions for the user

1. **Default for the storm switch: Work or Shelter?** Recommend **Work**. Bases behave as they do today, and the hazard
   is real for a mayor who doesn't act. With Shelter as the default, storms cost about 8% of mine time and nothing
   else.
2. **Do inside modules (lab, hydroponics, fuel cell plant) take a dose?** Recommend **yes, at `DOSE_IN`, with no
   switch**. It's small and recovery mostly cancels it. Without it, only the mines and the garage matter.
3. **Grounded crew: wait for a lander, or leave on their own?** Recommend **they wait**, grounded, until the mayor
   sends a lander home or an evacuation takes them first. Leaving on their own would use up a lifeboat without the
   mayor's say.
4. **Does dose recover?** Recommend **yes, −10 mSv a day**. In reality it doesn't, but without recovery every crew
   member is eventually grounded even at a base that only takes inside doses.
5. **Shared dose (lowest first) or fixed jobs?** Recommend **shared**. Crew are a count, not people, today. Sharing
   lasts longest, and the panel shows it coming. The catch is that the crew reaches the limit together.
6. **Storm numbers:** every 72 h on average, 3 h warning, 6 h long. Recommend **these to start**, to tune in play.
   If sheltering turns out too cheap, make storms longer before making them more frequent.
7. **Regolith cover: over work modules (as above) or over habitats?** Habitats are already safe here, so recommend
   **work modules**.
8. **Mars:** recommend **the same flares at 0.2×**, built with the Mars crew stage, not now.
