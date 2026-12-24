# One base engine for the Moon and Mars

Status: plan, Dec 21 2026. The user: "You need to share way more code with the moon base and reuse it's concepts.
Tanks already exists there and we have names for things.. the fact that you are putting a new spin on this suggests
refactoring may be needed to make sure the same engine is used everywhere".

## Core idea

Mars already has a tile World (game.ts `maps.get('mars')`, data/world-mars, save/mars/chunks + buildings.json). The first
Mars base ignored it and kept its own arrays (server/src/marsbase.ts Base.mods/crates/landers/cables, drawn by
client/src/marsbaseart.ts). Instead the Mars base lives in the Mars World exactly as the Moon base lives in the Moon's:
modules are custom buildings `moon_<id>` placed via applyBuildRules(moonBase), cable is `wire` tiles, grids are the
CONDBIT union-find (moonbases.ts grids()), tiles flush via world.pending -> 'tiles'. One server core carved out of
moonbases.ts runs both; one life engine (lunarlife.ts) steps both; the Moon's numbers stay the default.

## User decisions (Dec 21) — these override the plan's recommendations

1. Crew air/water: the Moon's way — one water and one oxygen stock shared with production, with the crew's return fuel
   (methane + oxygen per seat) held back so breathing/hydrogen can't eat it.
2. Power/fuel: AS BUILT — a Mars battery module and a Mars fuel plant (water -> methane + oxygen). They become new
   ModuleIds in the shared registry, Mars-only (filtered out of the Moon's lists). No Moon Hydrogen plant on Mars.
3. Names: the Moon's names everywhere (Research lab, Hydroponics bay, Power line, Pick up, ...); ONE Storage tank
   (`tank`) whose content is set: water, oxygen, hydrogen or methane (TankHolds gains 'methane', Mars only).
4. Staffing: the Moon's — labs and bays up to 3, mayor assigns workers; ice mine and fuel plant run without crew.
5. Building with crew: the Moon toolbar — pick a module, click a spot, a landed crate of that kind is used up.
6. Landing: the Moon's landing pads. The first cargo lander lands bare (as the Moon's first); later landers need a free
   pad (robots DROP pads before crew), with the Moon's bare-ground rule otherwise. Scrapped landers -> Storage tank.
7. Stranded: the Moon's rule — crew who can't leave are stranded 48 h; a landing or fuel made in time saves them.
8. Hazards: the Moon's solar storms, dose and shelter switch, AND the Moon's dust (lunardust.ts), on Mars too.
9. Art: Mars versions of the module sprites before the playtest (art helper, branch mars-base-art); per-world sprite
   lookup on the client (Mars image if present, else Moon's).
   Earlier Mars decisions still stand (docs/mars-colony.md): survey site -> first 64x64 grid plot; robots/rovers on the
   rover VM with light delay (GRAB/DROP/CABLE, SMASH/FILL after first cargo); robots and the mayor build only in the plot;
   rovers clear anywhere, cleared tiles shared; fuel for a crew's return in ~1 real day for a modest base, same at every
   site; crew rocket unlocks with return fuel for everyone + a powered habitat with room (10); landers 4 seats;
   evacuate at 3 days of any supply left, in batches of 4, re-checking after each; no light delay with crew on the ground;
   the Mars rocket $6M, contents free (Dec 23).

## Engine design

- shared/src/baseworld.ts: `interface BaseWorld` with MOON_BASE and MARS_BASE: id; module set + per-module overrides
  (w,h,tonnes,kw,workers,nightOn,price); payloadT, crewSeats, seatT, kits; supply unit; cable unit; tankHolds, tankKg,
  canisterKg/max, habitat stores; sun(lat,lon,ms)->0..1 (Moon on/off, Mars sin elevation), forecastMs; standby
  (Moon true, Mars false: robots run it uncrewed); module outputs; storms; dust; evac {days, batch, rescueMs};
  returnFuel per seat or null; landing {pads, firstBare, bareCrashOdds}; cargoLanderSeats; lightDelay; clickBuild
  ('always'|'crew'); ground?(x,y) for rocks/cleared tiles.
- lunar.ts / lunarlife.ts stay the engine; functions reading a Moon constant read it through the world (optional last
  param or LifeBase.world, default MOON_BASE). No Moon call site changes. lifeFlows takes numeric sun; adds liveGrids.
- server/src/basecore.ts: class BaseCore(World, BaseWorld) moved VERBATIM out of moonbases.ts: placed, lifeBase, grids,
  darkModules, flowsNow, workforce, cantWork, fitWorkers, fitHoused, stow, stowAt, openGround, setTank, ventTank, live
  core, runOut, board, relieve, lose, leave (world hook), setSwitch, sendHome, landerAt, livingIn, scrapLander, builder,
  build, parkLander, cantClear, life(). BaseRecCore keeps BaseRec's field names so moonbases.json is unchanged.
  MoonBases keeps Moon-only parts (flights, launch, landHere, touchDown, splashDown, crash, garage survey, He3,
  milestone, news, cityEnded, claims). MarsBases is rewritten on BaseCore with the Mars World + MARS_BASE.
- Mars-only plug-ins: machines/VM stay in server/src/marsbase.ts; act() calls the core (DROP -> core.place, same rules
  as a click; GRAB -> core.pickUp; CABLE -> core.wire). Crates are 1x1 custom buildings `moon_crate_<ModuleId>` (hidden
  like canisters) placed round a lander with openGround. Cargo landers are lander buildings + LanderRec with 0 seats.
  Cleared tiles stay in MarsBases, feeding MARS_BASE.ground and a new BuildOpts.blocked?(x,y) callback (server and
  client Predictor, which turns moonBase on for 'mars' with marsrocks.ts heights). Kinds keep the moon_ prefix in every
  world (Moon saves hold them); add BASE_KIND_PREFIX alias.

## The Moon must not change

Before any refactor commit, add and pass: shared/test/lunarlife.golden.test.ts (~12 LifeBase fixtures through
advanceLife over 3 lunar days + lifeFlows, lifeRates, forecastLife, lifeCaps, dustTrouble, snapshotted);
server/test/moonsave.test.ts (fixture moonbases.json with legacy fields + Moon World buildings, fixed skew and seeded
rand, tick N hours, then build/switch/tank/sendHome/scrap; snapshot list(), mine() and the saved file incl. exact key
set); Moon world-list assertions (toolbar tools, TANK_HOLDS options, checkManifest ids, isTankHolds on the Moon exactly
today's). Existing Moon tests stay green: shared lunarlife/lunarstorm/lunardust/lunar/moonbase; server moonbase,
mooncanisters, moontanks, moonreset, moonstats, moon, launches; client moonwork, moontools, launchpanel.

## Migration

Moon: none. Mars (unshipped): marsbase.json -> { v: 2, bases, cleared }; bases are BaseRecCore + Mars-only fields
(site, machines, cargo, wrecks, clean, home); modules/crates/cable/landers live in the Mars World. A v1 file keeps
`cleared`, drops bases (logged); survey rovers that had joined a dropped base are re-parked. game.ts passes the Mars
World through MarsRovers into MarsBases.

## Order of work (each step green: tests, typecheck, oxlint)

1. Moon golden tests, no code change.
2. baseworld.ts + MOON_BASE threaded through lunar.ts/lunarlife.ts with defaults; goldens unchanged.
3. Engine extensions behind params (numeric sun, standby, per-module outputs, liveGrids, battery + fuel plant ids,
   methane tank holds, return-fuel reserve, evacuees() batches) + MARS_BASE + shared/test/baselife.test.ts (modest
   base fills crew fuel in ~20–28 h, runs uncrewed, solar follows the sun).
4. Extract server/src/basecore.ts from moonbases.ts (4a placement/grids/stow/build; 4b life/evac/switch/tank/
   sendHome/scrap/life()).
5. build.ts blocked callback, crate kinds, Mars-only ids filtered from Moon lists.
6. Per-world manifests (checkManifest, manifestTonnes take the world); delete MARS_CARGO and marscrew.ts.
7. Rewrite server/src/marsbase.ts on BaseCore (pads, stranded 48 h, storms + dust on Mars), v1 drop, rewritten tests.
8. net.ts: 'build' on 'mars' -> MarsBases; moonSwitch/moonTank/moonSendHome/moonScrap gain a world.
9. Client: MoonToolbar, ModulePanel, BasePanel, MoonHud take a world; one manifest packer; marsbaseart.ts keeps only
   descending landers, DROP ghost, robots; marsbasepanel.ts keeps machines + cargo in orbit. Verify early that the
   custom-building layer draws above MarsRockLayer on Mars.
10. Per-world sprite lookup for module kinds; swap in the Mars art; update docs/mars-colony.md.
