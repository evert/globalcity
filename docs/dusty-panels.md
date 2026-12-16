# Dusty solar arrays

Status: proposal, not built. Drawings: `art/prototype/moon/dust/`.

**In short:** arrays lose about 1% of their power a day, never more than 40%. Crew without a job clean them. Landings and
launches within 8 tiles throw more dust. The mayor chooses: keep someone free, land more arrays, or move the pad.

## Rules

1. **Dust** gathers day and night, the same everywhere, slower as it builds up: each 10-minute step adds
   `1%/144 × (1 − dust/40%)`. Uncleaned: 6% after a week, 12% after two, 21% after a month, 36% after three; never 40%.
   An array makes `10 kW × (1 − dust)`. Nothing gathers while a base is on standby or stranded. All arrays start clean.
2. **Landings and launches** each add 10% to an array right beside the pad, 1.25 points less for each tile between their
   edges, nothing from 8 tiles on (slowed near 40% like the rest). Without a pad the dust goes twice as far, 16 tiles.
   A crash counts as a landing; scrapping a lander doesn't. Pads that stand now stay: a free one can be taken up and
   placed again at no cost.
3. **Cleaning:** crew who live in a habitat and have no job clean by themselves, day and night, the dustiest array first.
   Each takes off 8 points of dust a day, so one keeps 8 arrays clean; an array at 20% takes 2½ days. No switch, no
   clicks. Crew whose module is off for the night still have a job, so they don't clean. Not the garage's driver: most
   bases have one, and then there's nothing to choose.

## What's stored

One number per array, `switches[key].dust` (0 to 0.4), gone when the array is. Plus one per base, the dust of the arrays
taken up, so taking an array up and placing it again doesn't clean it.

- **lunarlife.ts:** `LifeModule.dust`; `flowsWith` counts it; `step` adds dust, then cleans; `advanceLife` returns it. The
  forecast and rates follow, as they run the same steps. In the test script one go, 4 and 960 pieces came out identical.
  The forecast leaves out landings to come.
- **moonbases.ts:** `live` saves it; `touchDown`, `crash` and `leave` add a blast after `live`; placing and taking up.
- **Client:** two more pictures, picked by dust in `renderer.ts` (own base only, as for stopped modules); the texts below.
- **Size:** about 150 lines and 80 of tests. No change to old saves: no number means clean.

## What the player sees

- **Map:** dusty from 5%, very dusty from 20%.
- **Array:** "Making 7.9 kW · 21% dust", then "2 crew cleaning" or "No free crew to clean".
- **Pad:** "Dust reaches 4 solar arrays".
- **Base power line:** "28 kW used · 63 of 80 kW made".
- **Warning** when the average passes 20%, in the Base panel and as one notification: "Dusty solar arrays: 17 kW lost".
  The "fuel cells run out in" line already looks 30 days ahead, so it shows the trouble about a month before.

## Simulated, three lunar days from sunrise

Hydroponics off at night; landers seat everyone. "Beside": arrays in two rows from the pad, a landing and a launch a week.

| Base                                          | Never cleaned                          | Crew cleaning               | Beside the pad                          |
| --------------------------------------------- | -------------------------------------- | --------------------------- | --------------------------------------- |
| 12 crew as asked (8 arrays, 1 fuel cell plant) | night 3: dark after 167 h, air out day 80 | as without dust (5 are free) | 5 free: as without dust                 |
| 12 crew that lasts (+1 plant, +1 ice mine)    | night 2: dark after 290 h, air out day 55 | 1 free: all nights fine     | 1 free fails night 2, 2 night 3, 3 fine |
| 4 crew, 4 arrays (1 habitat, plant, farm, ice) | night 3: dark after 343 h, air out day 87 | 1 free: all nights fine     | 1 free: all nights fine                 |

- The 12-crew base as asked goes dark after 250 h every night even with clean arrays (one plant stores too little), and
  runs out of water on day 69 (no ice mine). Hence the second row.
- **Away a week:** nothing happens. **A month:** still fine; back on day 30, freeing 2 crew saves the second night,
  freeing 1 doesn't. **Two months with everyone at work:** a tight base is lost.
- **Never cleaning** works for good (six lunar days tried) with 12 arrays instead of 8, or 5 instead of 4.

## Not sure yet

- A base with many idle crew won't notice dust. How many live bases that is, and where their pads stand, isn't checked.
- A landing and a launch a week is a guess.
