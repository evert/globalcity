// Applying build tools (the 'build' client message). The rules themselves are shared (shared/src/build.ts) so
// the client can predict a build; this adapts the world and the player record to them and books the cost.

import { config } from './config.ts';
import {
  CROPS,
  FIELD_SOILS,
  describeField,
  isFieldTile,
  pastureOf,
  isTrack,
  type ToolId,
  type QueryInfo,
  TICK_MS,
  RESEARCH_COST,
  scienceAt,
  gameYearAmount,
  Biome,
  baseBiome,
  baseIsFrozen,
  LOMASK,
  FOUNTAIN,
  PARKBASE,
  LASTPARK,
  PARK_ART,
  PARK_NAMES,
  isBurntKind,
  FIRE,
  LASTFIRE,
  FLOOD,
  LASTFLOOD,
  RADTILE,
  FIRSTRIVEDGE,
  LASTRIVEDGE,
  HBRIDGE,
  VBRIDGE,
  HROADPOWER,
  VROADPOWER,
  LTRFBASE,
  HTRFBASE,
  LASTROAD,
  POLICE_RANGE,
  isUnderwaterWireId,
  isBuried,
  RAILHPOWERV,
  RAILVPOWERH,
  HRAIL,
  VRAIL,
  HRAILROAD,
  VRAILROAD,
  FREEZ,
  COMCLR,
  INDCLR,
  HOSPITALBASE,
  CHURCHBASE,
  COMBASE,
  PORTBASE,
  LASTPORT,
  AIRPORTBASE,
  LASTAIRPORT,
  COALBASE,
  LASTPOWERPLANT,
  FIRESTBASE,
  POLICESTBASE,
  STADIUMBASE,
  FULLSTADIUMBASE,
  NUCLEARBASE,
  LASTZONE,
  chunkOf,
  isDirt,
  isWater,
  isTree,
  isRubble,
  isSinkhole,
  isRoad,
  isPipe,
  isRail,
  isWire,
  isHouse,
  isResZone,
  isComZone,
  isIndZone,
  isPowered,
  CITYHALLBASE,
  LASTCITYHALL,
  SCHOOLBASE,
  LASTSCHOOL,
  WINDBASE,
  LASTWIND,
  OFFSHOREBASE,
  LASTOFFSHORE,
  displayPopulation,
  CUSTOM_BUILDINGS,
  isCustomTile,
  inSeason,
  applyBuildRules,
  countCustomIn,
  countMilestoneIn,
  findZoneCenter,
  isBuildingTile,
  isParkTile,
  type BuildPlayer,
  type BuildResult,
  type BuildOpts,
  isBikeRoad,
  BRWH,
  BRWV,
  HBRDG0,
  HBRDG3,
  VBRDG0,
  VBRDG3,
  plainRoadId,
  copy,
  moduleNameOn,
  type BaseWorld,
} from '@globalcity/shared';
import type { World } from './world.ts';
import type { Players, PlayerRecord } from './players.ts';
import { unlockedOf, spend, seasonMonth } from './players.ts';
import { zonePop, zoneKind } from './zones.ts';
import { randInt } from './util.ts';

export { fixZone, trafficLevel, waterNear, SEAPORT_WATER_RANGE, type BuildResult } from '@globalcity/shared';

export interface BuildCtx {
  world: World;
  players: Players;
  /** number of cities on the rail network through tile (x,y), for the query tool (optional) */
  railCitiesAt?: (x: number, y: number) => number;
  /** a zone's route status, for the query tool (optional; undefined while the route check is off) */
  routeAt?: (x: number, y: number) => QueryInfo['route'];
  /** how a zone's trips are made (optional) */
  tripModeAt?: (x: number, y: number) => 'walk' | 'bike' | 'car' | undefined;
  /** does a zone's route ride a train part of the way (optional) */
  trainAt?: (x: number, y: number) => boolean;
  /** the power plant centred at (x, y): what it makes now and at most (optional) */
  plantAt?: (x: number, y: number) => QueryInfo['power'] | null;
  /** why a zone isn't growing or is shrinking (optional) */
  growthAt?: (x: number, y: number) => QueryInfo['growth'];
}

/** For the query tool: also another world than the Earth, where no city has plots (`players` null); `base`, its modules. */
export type QueryCtx = Omit<BuildCtx, 'players'> & { players: Players | null; base?: BaseWorld };

/** How many custom-layer buildings of `kind` stand in p's plots. */
export function countCustom(world: World, p: PlayerRecord, kind: string): number {
  return countCustomIn(world, p.chunks, kind);
}

/** How many of milestone building `b` stand in p's plots (tile buildings by centre id, custom ones by kind). */
export function countMilestone(world: World, p: PlayerRecord, b: string): number {
  return countMilestoneIn(world, p.chunks, b);
}

/** The player record as the shared build rules see it. */
function buildPlayer(ctx: BuildCtx, p: PlayerRecord): BuildPlayer {
  const { world, players } = ctx;
  return {
    get funds() {
      return p.funds;
    },
    ownsChunk: (cx, cy) => players.ownsChunk(p, cx, cy),
    unlocked: () => unlockedOf(p),
    inSeason: (tool) => inSeason(tool, seasonMonth()),
    get railLinked() {
      return !!p.railLinked;
    },
    countMilestone: (b) => countMilestone(world, p, b),
    countCustom: (kind) => countCustom(world, p, kind),
    get peakPop() {
      return p.peakPop ?? 0;
    },
    get sciencePool() {
      return players.science;
    },
    get bikeSet() {
      return players.bikeSetOf(p);
    },
  };
}

/** Build in p's city at no cost (the admin's build): every other rule as when they build it themselves. */
export function applyFreeBuild(ctx: BuildCtx, p: PlayerRecord, toolId: ToolId, x: number, y: number): BuildResult {
  const result = applyBuildRules(ctx.world, { ...buildPlayer(ctx, p), funds: Infinity }, toolId, x, y, {}, randInt);
  if (result.ok) {
    p.active = true;
    ctx.players.dirty = true;
  }
  return result;
}

export function applyBuild(ctx: BuildCtx, p: PlayerRecord, toolId: ToolId, x: number, y: number, opts: BuildOpts = {}): BuildResult {
  const result = applyBuildRules(ctx.world, buildPlayer(ctx, p), toolId, x, y, opts, randInt);
  if (result.ok) {
    spend(p, 'construction', result.cost);
    p.active = true;
    ctx.players.dirty = true;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Query tool
// ---------------------------------------------------------------------------

export function queryTile(ctx: QueryCtx, x: number, y: number): QueryInfo {
  const { world, players } = ctx;
  const v = world.get(x, y);
  let name: string;
  let zonePopN: number | undefined;
  let zoneKindQ: 'res' | 'com' | 'ind' | undefined;
  let powered = isPowered(v);

  const zone = isBuildingTile(v) ? findZoneCenter(world, x, y) : null;
  const custom = isCustomTile(v) ? world.buildings.at(x, y) : undefined;
  if (zone) {
    const cv = world.get(zone.cx, zone.cy);
    powered = isPowered(cv);
    const kind = zoneKind(cv);
    if (kind === 'res' || kind === 'com' || kind === 'ind') {
      // the same scale as the city's population: zone units x20 for homes, x8 x20 for jobs (displayPopulation)
      const units = zonePop(world, zone.cx, zone.cy, cv);
      zonePopN = kind === 'res' ? displayPopulation(units, 0, 0) : displayPopulation(0, units, 0);
      zoneKindQ = kind;
      const cid = cv & LOMASK;
      const empty = cid === FREEZ || cid === COMCLR || cid === INDCLR;
      const label =
        kind === 'res'
          ? copy.queryServer.queryTile.residential
          : kind === 'com'
            ? copy.queryServer.queryTile.commercial
            : copy.queryServer.queryTile.industrial;
      name = copy.queryServer.queryTile.zoneEmpty(label, empty, kind !== 'res');
    } else {
      name = custom
        ? (moduleNameOn(custom.kind, ctx.base) ?? CUSTOM_BUILDINGS[custom.kind]?.name ?? copy.queryServer.queryTile.building)
        : buildingName(cv & LOMASK);
    }
  } else {
    name = terrainName(v, world.base[y * world.W + x]);
    if (isRail(v) && ctx.railCitiesAt) {
      const n = ctx.railCitiesAt(x, y);
      if (n >= 2) name = copy.queryServer.queryTile.linksCities(name, n);
    }
  }
  const c = chunkOf(x, y);
  const owner = players?.ownerOf(c.cx, c.cy);
  const info: QueryInfo = { x, y, tile: v, name, powered };
  if (custom?.kind === 'university') {
    const funding = custom.funding ?? 1;
    info.research = {
      funding,
      perHour: powered ? Math.round(scienceAt(funding) * config.researchSpeed * (3_600_000 / TICK_MS)) : 0,
      costPerYear: gameYearAmount(RESEARCH_COST * funding),
    };
  }
  if (owner) info.owner = players!.publicOf(owner);
  const power = zone ? ctx.plantAt?.(zone.cx, zone.cy) : null;
  if (power) info.power = power;
  if (zonePopN !== undefined) {
    info.zonePop = zonePopN;
    if (zoneKindQ) info.zoneKind = zoneKindQ;
    const route = ctx.routeAt?.(x, y);
    if (route) info.route = route;
    const mode = route === 'ok' ? ctx.tripModeAt?.(x, y) : undefined;
    if (mode === 'walk' || mode === 'bike') info.routeBy = mode;
    else if (mode === 'car' && ctx.trainAt?.(x, y)) info.routeByTrain = true;
    const growth = ctx.growthAt?.(x, y);
    if (growth) info.growth = growth;
  }
  return info;
}

function buildingName(id: number): string {
  if (id >= HOSPITALBASE && id < CHURCHBASE) return copy.queryServer.buildingName.hospital;
  if (id >= CHURCHBASE && id < COMBASE) return copy.queryServer.buildingName.church;
  if (id >= PORTBASE && id <= LASTPORT) return copy.queryServer.buildingName.seaport;
  if (id >= CITYHALLBASE && id <= LASTCITYHALL) return copy.queryServer.buildingName.cityHall;
  if (id >= SCHOOLBASE && id <= LASTSCHOOL) return copy.queryServer.buildingName.elementarySchool;
  if (id >= WINDBASE && id <= LASTWIND) return copy.queryServer.buildingName.windFarm;
  if (id >= OFFSHOREBASE && id <= LASTOFFSHORE) return copy.queryServer.buildingName.offshoreWindFarm;
  if (id >= AIRPORTBASE && id <= LASTAIRPORT) return copy.queryServer.buildingName.airport;
  if (id >= COALBASE && id <= LASTPOWERPLANT) return copy.queryServer.buildingName.coalPowerPlant;
  if (id >= FIRESTBASE && id < POLICESTBASE) return copy.queryServer.buildingName.fireStation;
  if (id >= POLICESTBASE && id < STADIUMBASE) return copy.queryServer.buildingName.policeStation(POLICE_RANGE);
  if (id >= STADIUMBASE && id < NUCLEARBASE) return id >= FULLSTADIUMBASE ? copy.queryServer.buildingName.stadiumGameOn : copy.queryServer.buildingName.stadium;
  if (id >= NUCLEARBASE && id <= LASTZONE) return copy.queryServer.buildingName.nuclearPowerPlant;
  if (isResZone(id)) return copy.queryServer.buildingName.residentialZone;
  if (isComZone(id)) return copy.queryServer.buildingName.commercialZone;
  if (isIndZone(id)) return copy.queryServer.buildingName.industrialZone;
  return copy.queryServer.buildingName.tile(id);
}

const GROUND_NAMES: Record<Biome, string> = {
  [Biome.Temperate]: copy.queryServer.groundNames.Temperate,
  [Biome.Desert]: copy.queryServer.groundNames.Desert,
  [Biome.Steppe]: copy.queryServer.groundNames.Steppe,
  [Biome.Tundra]: copy.queryServer.groundNames.Tundra,
  [Biome.Boreal]: copy.queryServer.groundNames.Boreal,
  [Biome.Snow]: copy.queryServer.groundNames.Snow,
  [Biome.Oceanic]: copy.queryServer.groundNames.Oceanic,
  [Biome.Tropical]: copy.queryServer.groundNames.Tropical,
  [Biome.Mediterranean]: copy.queryServer.groundNames.Mediterranean,
  [Biome.Regolith0]: copy.queryServer.groundNames.Regolith0,
  [Biome.Regolith1]: copy.queryServer.groundNames.Regolith1,
  [Biome.Regolith2]: copy.queryServer.groundNames.Regolith2,
  [Biome.Regolith3]: copy.queryServer.groundNames.Regolith3,
  [Biome.Regolith4]: copy.queryServer.groundNames.Regolith4,
  [Biome.Regolith5]: copy.queryServer.groundNames.Regolith5,
  [Biome.Rust0]: copy.queryServer.groundNames.Rust0,
  [Biome.Rust1]: copy.queryServer.groundNames.Rust1,
  [Biome.Rust2]: copy.queryServer.groundNames.Rust2,
  [Biome.Rust3]: copy.queryServer.groundNames.Rust3,
  [Biome.Rust4]: copy.queryServer.groundNames.Rust4,
  [Biome.Rust5]: copy.queryServer.groundNames.Rust5,
  [Biome.PolarCap]: copy.queryServer.groundNames.PolarCap,
  [Biome.Basalt0]: copy.queryServer.groundNames.Basalt0,
  [Biome.Basalt1]: copy.queryServer.groundNames.Basalt1,
  [Biome.Basalt2]: copy.queryServer.groundNames.Basalt2,
  [Biome.Basalt3]: copy.queryServer.groundNames.Basalt3,
  [Biome.Basalt4]: copy.queryServer.groundNames.Basalt4,
  [Biome.Basalt5]: copy.queryServer.groundNames.Basalt5,
};
function terrainName(v: number, base: number): string {
  const id = v & LOMASK;
  if (isTrack(v)) return copy.farm.tileNames.track;
  if (isFieldTile(v)) {
    const { look } = describeField(id);
    if (pastureOf(v) >= 0) return copy.farm.tileNames.pasture;
    return look < FIELD_SOILS
      ? look < 2
        ? copy.farm.tileNames.soil
        : copy.farm.tileNames.stubble
      : copy.farm.crops[CROPS[Math.floor((look - FIELD_SOILS) / 24)].id];
  }
  if (isBuried(v)) return copy.queryServer.terrainName.buriedPowerLine;
  if (isDirt(v)) return GROUND_NAMES[baseBiome(base)] ?? copy.queryServer.terrainName.dirt;
  if (isWater(v))
    return baseIsFrozen(base)
      ? id >= FIRSTRIVEDGE && id <= LASTRIVEDGE
        ? copy.queryServer.terrainName.icyShore
        : copy.queryServer.terrainName.ice
      : id >= FIRSTRIVEDGE && id <= LASTRIVEDGE
        ? copy.queryServer.terrainName.shoreline
        : copy.queryServer.terrainName.water;
  if (isTree(v)) return baseBiome(base) === Biome.Boreal ? copy.queryServer.terrainName.snowyWoods : copy.queryServer.terrainName.woods;
  if (id === FOUNTAIN) return copy.queryServer.terrainName.fountain;
  if (id >= PARKBASE && id <= LASTPARK) return PARK_NAMES[PARK_ART[id - PARKBASE]];
  if (isParkTile(id)) return copy.queryServer.terrainName.park;
  if (isBurntKind(id)) return copy.queryServer.terrainName.burntWoods;
  if (isRubble(v)) return copy.queryServer.terrainName.rubble;
  if (id >= FLOOD && id <= LASTFLOOD) return copy.queryServer.terrainName.flood;
  if (id === RADTILE) return copy.queryServer.terrainName.radioactiveWaste;
  if (isSinkhole(v)) return copy.queryServer.terrainName.sinkhole;
  if (id >= FIRE && id <= LASTFIRE) return copy.queryServer.terrainName.fire;
  if (id === HBRIDGE || id === VBRIDGE) return copy.queryServer.terrainName.bridge;
  if (id === BRWH || id === BRWV || (id >= HBRDG0 && id <= HBRDG3) || (id >= VBRDG0 && id <= VBRDG3)) return copy.queryServer.terrainName.drawbridgeOpenForShip;
  const bike = isBikeRoad(v);
  const road = plainRoadId(id); // roads with bike lanes are named like the road they are
  if (road === HROADPOWER || road === VROADPOWER) return copy.queryServer.terrainName.roadWithPowerLine(bike);
  if (id === HRAILROAD || id === VRAILROAD) return copy.queryServer.terrainName.railCrossing;
  if (id === RAILHPOWERV || id === RAILVPOWERH) return copy.queryServer.terrainName.railWithPowerLine;
  if (road >= LTRFBASE && road <= LASTROAD)
    return road >= HTRFBASE ? copy.queryServer.terrainName.roadHeavyTraffic(bike) : copy.queryServer.terrainName.roadLightTraffic(bike);
  if (isRoad(v)) return copy.queryServer.terrainName.road(bike);
  if (isPipe(v))
    return isWire(v)
      ? copy.queryServer.terrainName.pipeWithPowerLine
      : isRail(v)
        ? copy.queryServer.terrainName.pipeWithRail
        : copy.queryServer.terrainName.pipe;
  if (isUnderwaterWireId(id)) return copy.queryServer.terrainName.underwaterPowerLine;
  if (isWire(v)) return copy.queryServer.terrainName.powerLine;
  if (id === HRAIL || id === VRAIL) return copy.queryServer.terrainName.underwaterRail;
  if (isRail(v)) return copy.queryServer.terrainName.rail;
  if (isHouse(v)) return copy.queryServer.terrainName.house;
  return buildingName(id);
}
