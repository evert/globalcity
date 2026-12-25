// Canvas 2D renderer: tile mode (chunk canvases blitted from the sprite sheet) and
// overview mode (minimap + claim rectangles). Redraws only when invalidated.
import {
  CHUNK,
  CHUNKS_X,
  CHUNKS_Y,
  WORLD_W,
  WORLD_H,
  TILE_PX,
  IMPACT,
  VENUS_SQUARE,
  MAX_SUBSCRIBED_CHUNKS,
  LOMASK,
  ZONEBIT,
  PWRBIT,
  ANIMBIT,
  LIGHTNINGBOLT,
  OFFSHORE,
  isFireStationTile,
  FIRE,
  LASTFIRE,
  TOOLS,
  CUSTOM_BUILDINGS,
  STACK_FRAMES,
  isTerminal,
  isWater,
  terminalKindAt,
  footprintOrigin,
  stationKind,
  toolW,
  toolH,
  chunkKey,
  parseChunkKey,
  clamp,
  inWorld,
  artKind,
  skinLook,
  lookIn,
  ringIndex,
  ringWidth,
  BASE_BIOME_MASK,
  Biome,
  Disaster,
  DISASTERS,
  MELTDOWN_RADIUS,
  TICK_MS,
  type ActiveDisaster,
  type AsteroidInfo,
  type FlareInfo,
  stormsOn,
  DIRT,
  isCustomTile,
  isRoad,
  isFieldTile,
  SLEIGH_TILES,
  SLEIGH_PX,
  SLEIGH_NOSE,
  type Sleigh,
  describeLook,
  recolourPixels,
  PARKBASE,
  CUSTOMCENTRE,
  PARK_BUILDINGS,
  roundaboutTile,
  roundaboutClass,
  railCorner,
  railDiagonalTile,
  ROUNDABOUT_REACH,
  windShare,
  copy,
  MARS_W,
  type MarsBaseInfo,
  shopTonnes,
  AHEAD,
  groundAt,
  type DomeSeen,
  isDomeId,
  isLineId,
  isPipe,
  DOMES,
  pipePorts,
  isRail,
  HRAIL,
  VRAIL,
  hallOf,
  isRoomId,
  roomOfTool,
  MARS_CREW_LANDER_KIND,
  spotOn,
} from '@globalcity/shared';
import { DOME_KINDS, domeLayers, domeLit, roomImage, type DomeLayer } from './marsdome.ts';
import { CAR, MARS_PIPE, MARS_TRACK, MARS_TRAIN, MARS_TRAIN_LIGHTS, freightCars, pipeFrame, trackFrame, underLine, type CarNow } from './marsfreight.ts';
import { STATION_KINDS, backToFront, carBox, carIn, cutAtDoor, infront, stationPicture, type Box, type Item } from './marsstation.ts';
import type { ClaimInfo, CustomBuilding, LanderNow, MoonBaseInfo, MoonLife, MoonModuleInfo, MyMoonBase, ToolId } from '@globalcity/shared';
import {
  BURST_MS,
  dropId,
  groundLegAt,
  MODULES,
  fireStationRange,
  heliportRange,
  onPad,
  type PlotAt,
  type FlightInfo,
  type PassengerLine,
  type Shipment,
} from '@globalcity/shared';
import { DX, DY, MARS_BASE, moduleKind, planAt } from '@globalcity/shared';
import type { SpriteSheet, Minimap } from './assets.ts';
import { drawSinkDust } from './sinkdust.ts';
import type { TileSkins } from './skins.ts';
import { mapBase } from './address.ts';
import { TradeLayer, type Terminal } from './tradecraft.ts';
import { PassengerLayer } from './passengertrain.ts';
import { PASSENGER_SHIP, drawPlaneMark, drawShipMark } from './shipmark.ts';
import { drawTile, proceduralMinimap, versioned } from './assets.ts';
import { ANI_TILE, isAnimatedId } from './anim.ts';
import { TileMap, DIRTY_ALL } from './map.ts';
import type { AppState, ClaimIdle } from './state.ts';
import { claimIdleState, claimLabel, claimShortLabel } from './state.ts';
import { Emitter } from './emitter.ts';
import { onReducedMotionChange, reducedMotion } from './motion.ts';
import { PresenceTracker, presenceLabel, PRESENCE_STALE_MS } from './presence.ts';
import type { SpriteEngine } from './sprites.ts';
import { FireHeliLayer, drawFireHeli, drawSteam } from './firehelis.ts';
import { FlightLayer, ShipLayer, SantaLayer } from './flights.ts';
import { drawBurst } from './burst.ts';
import { Fireworks, RISE_S, type FireworkHeard } from './fireworks.ts';
import { fireworkSounds } from './sound.ts';
import { FALL_MS, asteroidMoves, drawAsteroid } from './asteroidview.ts';
import { LANDING_REACH_TILES, LandingLayer, drawLanderFar, drawLanding } from './landings.ts';
import { SplashLayer, drawCapsuleDown, drawSplashdown } from './splashdown.ts';
import { AT_SEA, drawPixels, drawToSea } from './capsule.ts';
import { OVERLAY_DIM, OverlayLayer } from './overlays.ts';
import { ironImage, isIronMode } from './marsviews.ts';
import { GROUND_STEPS, VenusViews, isGroundMode, venusGroundLoader, venusViews } from './venusviews.ts';
import {
  CustomLayer,
  DUSTY_SOLAR,
  ICE_TENT,
  MARS_DUSTY_SOLAR,
  artOf,
  HELI_PARKED,
  OFFSHORE_ROTOR,
  OFFSHORE_ROTOR_FRAMES,
  MAKING_LOOKS,
  makingFrame,
  PORTS,
  ROCKET_IMAGE,
  VENUS_LANDER_IMAGE,
  VENUS_SCRAP_IMAGE,
  VENUS_WRECK_IMAGE,
  workKey,
} from './custom.ts';
import {
  VENUS_LANDER_FRAMES,
  VenusLanders,
  drawVenusLander,
  drawVenusLanderSmall,
  drawVenusScrapSmall,
  drawVenusSmoke,
  drawVenusSpot,
  stands,
  type VenusLanderNow,
} from './venuslanders.ts';
import { VenusScrapLayer } from './venusscrap.ts';
import { VenusSurfaceLayer } from './venussurface.ts';
import { CleanerLayer, ShelterLayer } from './cleaner.ts';
import { marsThing, moonThing, type Thing } from './things.ts';
import { MINE_DUST_MIN_TILE, drawMineDust } from './minedust.ts';
import { RoverLayer, ROVER_IMAGE, type RoverView } from './rovers.ts';
import { drawMars, drawMarsMarks, drawMarsPick, drawMarsSites, type MarsMine } from './marsmap.ts';
import { MELT_IMAGE, drawCrewLanderFar, drawMarsBases, drawMarsLit, drawMarsPlots, drawPlotPick, type BaseGhosts, type PlanGhost } from './marsbaseart.ts';
import { LANDING_IMAGE, SHIELD_IMAGE } from './marslanding.ts';
import { LOADER_IMAGE, MarsLoader } from './marsloader.ts';
import { CREW_IMAGE, CREW_MIN_TILE, CrewLayer, drawParked } from './crews.ts';
import { MarsRockLayer, type MarsHeights } from './marsrocks.ts';
import { MAX_ZOOM, TILE_MODE_ZOOM, closeness, craftScale, craftSpot } from './zoom.ts';
import { FarmLayer, farmBiome, farmLook, hasFarmArt, nearPlots } from './farmart.ts';
import { fenceMinZoom, fencedAt, type Fence, FENCE_MAX_ZOOM } from './fence.ts';
import { drawYardNumber } from './yardnumber.ts';
import { drawYardRover } from './yardrover.ts';
import { MARS_ROVER } from './marsroversprite.ts';
import { craftAt, lookOf } from './crafts.ts';
import { Hits, type Hit } from './hits.ts';
import { CLIMB_TILES, drawRocket, drawRocketFar, drawTail, padRocketAt, ROCKET, TAIL_PX, rocketRedrawIn } from './rockets.ts';
import { NightLayer, NIGHT_REFRESH_MS } from './night.ts';
import { AuroraLayer } from './aurora.ts';
import { onLowGraphics } from './lowgfx.ts';
import { WeatherLayer, WEATHER_GRID_W, WEATHER_GRID_H } from './weather.ts';
import { NightLights, type NightImage } from './nightlights.ts';
import { StationTiles } from './firestations.ts';

/** How strong the auroras are over the zoomed-in city (they're overhead: a glow over it all). */
const AURORA_CITY = 0.35;
/** How much of the night shade the zoomed-in city gets: dim, never dark, so building stays easy at night. */
const NIGHT_CITY_DIM = 0.8;
/** The night side again while a Mars landing spot is picked (alpha), so day and night read plainly. */
const MARS_PICK_NIGHT = 0.55;
const DIM = `rgba(${OVERLAY_DIM.join(',')})`;
/** How strong the city lights are on the world map once they are on. */
const NIGHT_MAP_LIGHTS = 0.8;
/** Night level (0..1) at which a plot's lights switch on: halfway through dusk, the sun about 4° below the horizon. */
const LIGHTS_ON = 0.5;
import { MapTileLayer } from './maptiles.ts';
import { AHEAD_MS, BAND, BUILD_MS, BUILD_STILL_MS, Heading, buildOrder, buildUntil, plainPixels, type Wanted } from './chunkbuild.ts';
import { DETAIL_DIR, DETAIL_PX, Detail, isWoods, swapColours } from './detail.ts';
import { PUT_DONE, PUT_NOT } from './skins.ts';
import { perfEnd, perfNow } from './perf.ts';
import { WORLD_W as FLIGHT_WORLD_W, flightTrail } from '@globalcity/shared';

export interface Camera {
  x: number;
  y: number;
  zoom: number;
}
export interface TilePos {
  x: number;
  y: number;
}
export interface ChunkRect {
  cx0: number;
  cy0: number;
  cx1: number;
  cy1: number;
}

/** A well-mixed hash of an integer to [0, 1). */
const hash01 = (n: number): number => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
export { TILE_MODE_ZOOM, MAX_ZOOM };

/** A craft the camera stays with (journey.ts; a trade train or ship, followship.ts). */
export interface CameraTrack {
  id: string;
  /** `ground`: one that stays on the map, drawn by its own layer: the camera only goes with it */
  look: 'rocket' | 'lander' | 'capsule' | 'venus' | 'mars' | 'marsup' | 'ground';
  /** where it is drawn at `now` (ms, this page's clock; tiles), zoomed in */
  at(now: number): { x: number; y: number };
  /** the ground straight under it, where the space view has it: zoomed out to `minZoom` (the space view takes over
   *  there) the map shows it there, and on the way in between between the two */
  under(): { x: number; y: number };
  minZoom: number;
  /** the pad a rocket left (its middle tile), and how long ago at `now` (ms) */
  pad?: { x: number; y: number; since(now: number): number };
  /** the player moved the map, or flew somewhere else */
  letGo(): void;
}
/** A zoom of the map while it follows a craft; `hold`: the player's own zooming waits till it is done. */
interface TrackGlide {
  from: number;
  to: number;
  t0: number;
  ms: number;
  ease: (t: number) => number;
  hold: boolean;
  done?: () => void;
}
/** The camera gets to a craft it starts to follow in this long; and how often, as it follows one, it asks for the map
 *  it comes over (ms). */
const TRACK_MS = 700,
  TRACK_SETTLE_MS = 200;
/** Pixels per tile a chunk canvas is drawn at: the sprite size, or half of it when that is all the screen shows
 *  (zoomed out to the tile view's limit on a standard-density screen), which is a quarter of the pixels. */
const chunkRes = (devicePxPerTile: number): number => (devicePxPerTile <= TILE_PX / 2 + 1e-6 ? TILE_PX / 2 : TILE_PX);
const MAX_CHUNK_CANVASES = 120;
/** (at 32 px a tile a plot takes 16 MB: those a farmer can see, and no more) */
const MAX_SHARP_CANVASES = 9;
/** Time for drawing plots' night lights anew in a frame (ms; one at least). */
const LIGHTS_MS = 4;
const SETTLE_MS = 150;
/** A zoom step (the wheel, the keys) glides to its level in this long (ms). */
const ZOOM_GLIDE_MS = 220;
/** A capsule coming down is drawn up to this far from its spot (tiles: splashdown.ts OPEN_PX and its parachutes), and
 *  zoomed out, from this many of its pixels up. */
const CAPSULE_REACH_TILES = 18,
  CAPSULE_FAR_PX = 32;
/** No chunks (forVisibleChunks over nothing). */
const EMPTY_RECT: ChunkRect = { cx0: 0, cy0: 0, cx1: -1, cy1: -1 };
/** Moving things (traffic, trains, boats, planes, other mayors' pointers) are drawn at most this often, ms: half the
 *  usual screen rate is smooth enough for them, and a busy city on screen is redrawn half as often. */
const MOVING_FRAME_MS = 33;
/** Tile animation cadence (Micropolis animates at ~5 fps). */
export const ANIM_MS = 200;
const FLASH_MS = 2000;
/** A monster fades in and out this long. */
const MONSTER_FADE_MS = 1500;
/** ...and is drawn at least this wide (CSS px), to be found zoomed out. */
const MONSTER_LEAST_PX = 28;

type RendererEvents = { camera: Camera; settle: Camera; hover: TilePos | null; touchCursor: TilePos | null };

/** `anim`: tile indices in this chunk that animate (ANIMBIT set, or an animated id for old servers);
 *  `frame`: the tile id currently drawn for each of them (advanced through ANI_TILE every ANIM_MS while on screen). */
interface ChunkCanvas {
  key: string;
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  lastUse: number;
  anim: Set<number>;
  frame: Map<number, number>;
  /** tile indices of the offshore wind farms' centre tiles (OFFSHORE) here: their rotors are drawn turning on top */
  rotors: Set<number>;
  /** the fire stations' tiles here, drawn as their city's Venus landers have built them up (firestations.ts) */
  stations: StationTiles;
  res: number;
  /** look -> tiles drawn with a stand-in while that look's sheet is on its way (skins.ts): drawn again when it comes */
  waiting: Map<number, number[]> | null;
  /** per tile: drawn as snowy ground (real weather), as of weather.snowVersion snowVer; null: no snow here */
  snow: Uint8Array | null;
  snowVer: number;
  /** per tile: what about it can make or break a roundabout or diagonal track (JOIN_CLASS), as last drawn */
  ring: Uint8Array;
  /** tile index -> the piece of a roundabout or of diagonal track drawn there */
  round: Map<number, number>;
  /** a farm's plot, or one beside it (farmart.ts); the farm is on this one */
  farm: boolean;
  farmed: boolean;
  /** to be drawn anew (its tiles came again, or have another owner); it stands in until that is done */
  stale: boolean;
}

/** A plot being drawn (buildStep): the rows of tiles before `row` are. */
interface ChunkBuild {
  cc: ChunkCanvas;
  cx: number;
  cy: number;
  tiles: Uint32Array;
  row: number;
}

/**
 * Look `look` (looks.ts) under snow lying: plain ground, trees, buildings and shores in the boreal skin (snowy
 * ground, snow-laden trees), border transitions too. Ice sheets and snowy ground already are; ice stays ice.
 */
export function snowyLook(look: number): number {
  const d = describeLook(look);
  if (d.kind === 'ice') return look; // ice against open water
  if (d.kind === 'skin' && (d.biome === Biome.Boreal || d.biome === Biome.Snow)) return look;
  return skinLook(Biome.Boreal, d.kind === 'skin' && d.frozen);
}

const ALL_SNOW = new Uint8Array(CHUNK * CHUNK).fill(1);

/** A farm's land on the screen (CSS px), and how hard it rains there (0-3). */
export interface FarmSky {
  x: number;
  y: number;
  w: number;
  h: number;
  rain: number;
}

const RING_W = ringWidth(CHUNK);
const sameSnow = (a: Uint8Array | null, b: Uint8Array | null): boolean => a === b || (!!a && !!b && a.every((v, i) => v === b[i]));

export function isFireTile(v: number): boolean {
  const id = v & LOMASK;
  return id >= FIRE && id <= LASTFIRE;
}
/** True when the tile value animates: the server flags animated tiles with ANIMBIT; old servers do not, so animated ids count too. */
/**
 * Ids that sit in a closed animation loop (fire, smoke, traffic, radar, ...). ANI_TILE also holds
 * one-way "still -> animated" switches (e.g. coal plant 747 -> smoke 916, nuclear 820 -> swirl 952)
 * that the server applies only while a building is powered, so those must NOT animate on their own.
 */
const LOOPING = (() => {
  const set = new Set<number>();
  for (let id = 0; id < ANI_TILE.length; id++) {
    if (!isAnimatedId(id)) continue;
    let cur = id;
    for (let k = 0; k < 32; k++) {
      cur = ANI_TILE[cur];
      if (cur === id) {
        set.add(id);
        break;
      }
    }
  }
  return set;
})();
/** Animate when the server flagged it (ANIMBIT), or, for old servers, when the id is in a closed loop. */
export function isAnimatedTile(v: number): boolean {
  return (v & ANIMBIT) !== 0 || LOOPING.has(v & LOMASK);
}

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function withAlpha(hex: string, a: number): string {
  const c = parseHex(hex);
  return c ? `rgba(${c[0]},${c[1]},${c[2]},${a})` : `rgba(255,255,255,${a})`;
}

/** Mostly-grey version of a player colour, for abandoned plots. */
export function desaturate(hex: string, keep = 0.25): string {
  const c = parseHex(hex) ?? [200, 200, 200];
  const l = Math.round(0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]);
  const mix = (v: number) => Math.round(l + (v - l) * keep);
  return `#${[mix(c[0]), mix(c[1]), mix(c[2])].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** How a claim is drawn: its (possibly greyed) colour, the label, and whether it is abandoned. */
export interface ClaimStyle {
  color: string;
  label: string;
  idle: ClaimIdle;
  abandoned: boolean;
}
export function claimStyle(c: ClaimInfo, own: boolean): ClaimStyle {
  const idle = claimIdleState(c);
  const abandoned = idle === 'abandoned';
  return { color: abandoned ? desaturate(c.color) : c.color, label: claimLabel(c, own), idle, abandoned };
}

/** Test hook record of a presence marker drawn in the last frame. */
export interface DrawnPresence {
  id: string;
  kind: 'cursor' | 'dot';
  x: number;
  y: number;
  label: string;
}

/** Tools whose hover box skips the build rules (canPlace): the drag tools, the query and the bulldozer. (Not
 *  input.ts LINE_TOOLS, the drags that lock to one axis.) */
const NO_PLACE_CHECK_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>([
  'query',
  'bulldozer',
  'road',
  'bikelane',
  'rail',
  'wire',
  'pipe',
  'buried',
  'track',
  'field',
  'pasture',
  'unfield',
]);

/** The status chips on my Moon base's modules that aren't running (drawModuleState): a 9x9 pixel glyph on a coloured
 *  square, in the game's own palette. */
const MODULE_CHIPS: Record<'off' | 'night' | 'unstaffed' | 'shed' | 'dry' | 'storm', { fill: string; glyph: string; bits: string[] }> = {
  // switched off: pause bars on slate
  off: {
    fill: '#5a6478',
    glyph: '#eef1f6',
    bits: ['.........', '..##.##..', '..##.##..', '..##.##..', '..##.##..', '..##.##..', '..##.##..', '..##.##..', '.........'],
  },
  // off for the lunar night (its night setting): a crescent on night blue
  night: {
    fill: '#2b3d73',
    glyph: '#dfe7ff',
    bits: ['...###...', '.####....', '.###.....', '###......', '###......', '###......', '.###.....', '.####....', '...###...'],
  },
  // no crew free to run it: a person, head and shoulders, on amber
  unstaffed: {
    fill: '#d99a2b',
    glyph: '#21170a',
    bits: ['...###...', '..#####..', '..#####..', '...###...', '.........', '.#######.', '#########', '#########', '#########'],
  },
  // shut down for power: the bolt, yellow on red
  shed: {
    fill: '#b8322c',
    glyph: '#ffd84a',
    bits: ['.....###.', '....###..', '...###...', '..######.', '.######..', '...###...', '..###....', '.###.....', '.##......'],
  },
  // its crew sheltering from a solar storm: the sun, yellow on violet
  storm: {
    fill: '#5b3a8c',
    glyph: '#ffd84a',
    bits: ['#...#...#', '.#.....#.', '...###...', '..#####..', '#.#####.#', '..#####..', '...###...', '.#.....#.', '#...#...#'],
  },
  // hydroponics with no water to use: a drop, blue on the same red
  dry: {
    fill: '#b8322c',
    glyph: '#9fd8ff',
    bits: ['....#....', '....#....', '...###...', '...###...', '..#####..', '.#######.', '.#######.', '.#######.', '..#####..'],
  },
};

/** What about a tile can change the look of those round it, in a roundabout (roundaboutClass) or in diagonal track (a
 *  rail corner: RAIL_CLASS and up). A table: it is asked for every tile of a plot being drawn. */
const RAIL_CLASS = 100;
const JOIN_CLASS = Uint8Array.from({ length: LOMASK + 1 }, (_, k) => {
  const c = railCorner(k);
  return c < 0 ? roundaboutClass(k) : RAIL_CLASS + c;
});
/** The piece of a roundabout or of diagonal track to draw at (x, y), whose JOIN_CLASS is `cls`; null: its own picture. */
const joinedTile = (get: (x: number, y: number) => number | undefined, x: number, y: number, cls: number): number | null =>
  cls >= RAIL_CLASS ? railDiagonalTile(get, x, y) : roundaboutTile(get, x, y);

export class Renderer extends Emitter<RendererEvents> {
  readonly ctx: CanvasRenderingContext2D;
  cam: Camera = { x: WORLD_W / 2, y: WORLD_H / 2, zoom: 0.03 };
  hover: TilePos | null = null;
  /** the plots offered while my Mars base's next is picked (marsplots.ts); null: it isn't */
  plotPick: readonly PlotAt[] | null = null;
  /** Phones have no hover: the tile last touched (or the end of the line being drawn) stands in as the
   *  cursor other players see. Not drawn locally. */
  touchCursor: TilePos | null = null;
  /** touch drawing waiting to be confirmed: every tile it would build (`ok` false where it can't) */
  /** a drawing of builds to come (touch drawing, an area box): each tile, and for a box its outline */
  plan: { tool: ToolId; tiles: readonly (TilePos & { ok: boolean })[]; area?: { x0: number; y0: number; x1: number; y1: number } } | null = null;
  cssW = 1;
  cssH = 1;
  dpr = 1;
  /** chunks currently subscribed (for the pending-vs-unsubscribed checker shade) */
  subscribed = new Set<string>();
  /** css px covered by fixed UI along the left / top edges (toolbar, top bar); chunk labels are kept out from under them */
  overlayInset = { left: 0, top: 0 };
  private chunkCanvases = new Map<string, ChunkCanvas>();
  private frame = 0;
  private scheduled = false;
  /** when the last frame was drawn, and the timer for the next frame of moving things (invalidateMoving) */
  private lastRenderAt = 0;
  private movingTimer: ReturnType<typeof setTimeout> | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private checker: CanvasPattern | null = null;
  private fly: { from: Camera; to: Camera; t0: number; ms: number } | null = null;
  private pendingBuilds = 0;
  /** the plot being drawn, and where the camera is going (chunkbuild.ts) */
  private building: ChunkBuild | null = null;
  private readonly heading = new Heading();
  readonly animated: boolean;
  /** tile animation: steps taken so far, chunk canvases with animated tiles blitted in the last frame, pending timer */
  animStep = 0;
  private visibleAnim: ChunkCanvas[] = [];
  /** the chunks drawn this frame with offshore wind farms in them */
  private visibleRotors: ChunkCanvas[] = [];
  private animTimer: ReturnType<typeof setTimeout> | null = null;
  /** cosmetic sprites (trains, ship, plane, helicopter) drawn over the tiles in tile mode; null = none */
  sprites: SpriteEngine | null = null;
  /** inter-city air traffic (airports published by the server) */
  readonly flightLayer = new FlightLayer();
  /** ships between seaports */
  readonly shipLayer = new ShipLayer();
  /** goods on their way, by train and ship */
  readonly tradeLayer = new TradeLayer();
  /** the passenger trains between Grand Centrals */
  readonly passengerLayer = new PassengerLayer();
  /** the container terminals in sight where a ship or train is loading or unloading */
  private readonly terminalsAtWork: Terminal[] = [];
  private readonly openWater = (x: number, y: number): boolean => isWater(this.map.get(x, y) ?? 0);
  /** Santa's sleigh in December (see shared/santa.ts) and its sprite */
  readonly santaLayer = new SantaLayer();
  /** New Year's fireworks over the celebrating cities */
  readonly fireworks = new Fireworks();
  /** capsules floating at sea after their splashdown (the Earth's map) */
  readonly splashLayer = new SplashLayer();
  /** the fire stations' helicopters, out to a fire (firehelis.ts) */
  readonly fireHelis = new FireHeliLayer();
  /** the repair depots' crews (crews.ts) */
  readonly crews = new CrewLayer();
  /** landers coming down on the Moon (the Moon's map) */
  readonly landingLayer = new LandingLayer();
  /** the cities' landers on Venus, and the spot picked for my next (Venus' map) */
  readonly venusLayer = new VenusLanders();
  private readonly venusScrap = new VenusScrapLayer();
  venusSpot: TilePos | null = null;
  /** my rover's goals on Mars, and where I mean it to land (marspanel.ts) */
  marsMine: MarsMine | null = null;
  private marsTimer: ReturnType<typeof setTimeout> | null = null;
  /** The capsules or landers changed: draw them, and again as the next one comes into view (nothing to do till then). */
  wakeForDescents(): void {
    if (this.descentTimer) clearTimeout(this.descentTimer);
    this.descentTimer = null;
    const ms = Math.min(this.splashLayer.nextIn() ?? Infinity, this.landingLayer.nextIn() ?? Infinity);
    if (ms === Infinity) return;
    // (a timer holds 24 days at most: a later one is set again then)
    this.descentTimer = setTimeout(
      () => {
        this.invalidate();
        this.wakeForDescents();
      },
      Math.min(ms + 5, 2 ** 31 - 1),
    );
  }
  private descentTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly sleighImg: HTMLImageElement = (() => {
    const i = new Image();
    i.onload = () => this.invalidate();
    i.src = versioned('/assets/vehicles/sleigh.png');
    return i;
  })();
  /** map overlays (power, fire, crime, traffic, land value), zoomed-in view only */
  overlay!: OverlayLayer;
  private readonly venusSurface = new VenusSurfaceLayer(venusGroundLoader);
  private readonly marsRocks = new MarsRockLayer(() => this.invalidate());
  /** Mars' heights as the rocks have them (the rover panel's check of a landing site). */
  get marsHeights(): MarsHeights {
    return this.marsRocks.heights;
  }
  /** custom-building layer: non-square buildings drawn as one image */
  readonly customs = new CustomLayer();
  /** what this frame drew over the tiles, for a click to find (pickAt) */
  readonly hits = new Hits();
  /** the Moon's rovers and the ice they found (rovers.ts) */
  private readonly rovers = new RoverLayer(this.customs);
  /** the crew out cleaning the Moon's solar arrays (cleaner.ts) */
  private readonly cleaners = new CleanerLayer(this.customs);
  /** the crew walking to shelter from a solar storm and back (cleaner.ts), the storms at the Moon, and the timer for
   *  the next walks to begin */
  private readonly shelters = new ShelterLayer(this.customs);
  private moonStorms: [number, number][] = [];
  private shelterTimer: { at: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private roverTimer: ReturnType<typeof setTimeout> | null = null;
  /** pending redraw for the next frame of an animated custom building on screen */
  private customAnimTimer: ReturnType<typeof setTimeout> | null = null;
  /** when it is due (Date.now()) */
  private customAnimAt = 0;
  /** the next frame of blinking night lights (custom buildings' nightFrames) */
  private blinkTimer: ReturnType<typeof setTimeout> | null = null;
  /** zoomed-out map view: per-plot pixel images + tile-coloured terrain with specks */
  mapTiles!: MapTileLayer;
  private openMap(): void {
    const m = (this.mapTiles = new MapTileLayer(mapBase(this.state.here.world)));
    m.onUpdate = () => this.invalidate();
    // (the corner minimap starts plain and becomes the server's image of the whole world once that loads)
    m.onWorldImage = (img) => {
      Object.assign(this.minimap, { image: img, width: img.width, height: img.height, procedural: false });
      this.onMinimap();
    };
    if (this.state.here.def.views === 'ground') void venusGroundLoader.load().then(() => this.invalidate());
    if (!this.animated) return;
    m.snow = this.sky; // it shows the snow lying on the ground
    m.maybeRefresh();
  }
  /** the minimap's image changed */
  onMinimap: () => void = () => {};
  /** natural disasters on the go (server 'disasters' messages); `from`: where a tornado was, to glide from */
  private disasters: { d: ActiveDisaster; from: { x: number; y: number }; at: number }[] = [];
  /** monsters: which way each faces, since when it has been here, and since when it is gone (it fades) */
  private monsters = new Map<number, { d: ActiveDisaster; vx: number; vy: number; since: number; gone: number }>();
  private disasterTimer: ReturnType<typeof setTimeout> | null = null;
  /** every tile in every look (shared/src/looks.ts); until it loads, tiles are drawn from the plain sheet */
  /** the tiles in their looks (biomes, ice, borders), made as they are needed; null: the plain sheet */
  skins: TileSkins | null = null;
  /** scratch canvas the zoomed-out map's night lights are drawn into before the night mask is applied */
  private lightsLayer: HTMLCanvasElement | null = null;
  /** real-time day and night (the actual sun over the actual Earth) */
  readonly night: NightLayer;
  /** auroras on the Earth while a solar storm is there (aurora.ts) */
  readonly aurora: AuroraLayer;
  /** the real weather, the Earth's (weather.ts; the globe shares it) */
  readonly weather: WeatherLayer;
  /** the weather over the map on the screen: clouds over it, overcast and rain or snow zoomed in. Away from the Earth
   *  there is none (one that never starts). */
  get sky(): WeatherLayer {
    return this.state.here.def.weather ? this.weather : (this.noWeather ??= new WeatherLayer());
  }
  private noWeather: WeatherLayer | null = null;
  /** lit windows for the zoomed-in view at night (derived from the tile art once the sheet loads) */
  private nightLights: NightLights | null = null;
  /** the zoomed-out map drawn ahead of time (see renderOverview); x, y: its offset from the world's top-left */
  private ovCache: { canvas: HTMLCanvasElement; key: string; x: number; y: number; claims: Map<string, ClaimStyle> } | null = null;
  private ovLastZoom = NaN;
  /** bumped whenever the plots (or who I am) change, so the cached overview is redrawn */
  private claimsVersion = 0;
  private flightTimer: ReturnType<typeof setTimeout> | null = null;
  /** transient marker (pulsing red ring) around a tile, e.g. after clicking a fire toast */
  private flash: { x: number; y: number; t0: number } | null = null;
  /** other players' markers, interpolated between presence frames */
  readonly presence: PresenceTracker;
  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  /** test hooks: what the last frame drew */
  drawnClaims = new Map<string, ClaimStyle>();
  drawnPresence: DrawnPresence[] = [];

  constructor(
    readonly canvas: HTMLCanvasElement,
    public sheet: SpriteSheet,
    public minimap: Minimap,
    readonly map: TileMap,
    readonly state: AppState,
    opts: { animated?: boolean; weather?: WeatherLayer } = {},
  ) {
    super();
    this.animated = opts.animated ?? true;
    this.weather = opts.weather ?? new WeatherLayer();
    this.night = new NightLayer(state.here.world);
    this.tradeLayer.onReady = this.passengerLayer.onReady = () => this.invalidate();
    this.aurora = new AuroraLayer();
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2d context unavailable');
    this.ctx = ctx;
    map.on('chunk', ({ cx, cy }) => {
      this.roundaboutsBeside(cx, cy);
      this.invalidate();
    });
    this.overlay = new OverlayLayer(map);
    // police reach doubles in a city with a powered university: the overlay asks who owns what
    this.overlay.ownerAt = (x, y) => this.state.here.claims.get(chunkKey(Math.floor(x / CHUNK), Math.floor(y / CHUNK)))?.ownerId;
    // (their fire stations reach further in a city whose Venus landers taught it to: venus.ts)
    this.overlay.fireRangeOf = (owner) => fireStationRange((owner && this.fireLevels().get(owner)) || 0);
    this.overlay.farStations = () => [...this.fireLevels()].flatMap(([o, level]) => (fireStationRange(level) > fireStationRange(0) ? [o] : [])).join(',');
    this.overlay.uniOwners = () => {
      const out = new Set<string>();
      for (const u of this.overlay.universities()) {
        const o = this.overlay.ownerAt(u.x, u.y);
        if (o) out.add(o);
      }
      return out;
    };
    // (and a powered university counts as a school for the homes around it: the facilities view)
    this.overlay.universities = () => {
      const out: { x: number; y: number }[] = [];
      for (const b of this.customs.ofKind('university')) {
        const v = this.map.get(b.x + 1, b.y + 1);
        if (v !== undefined && v & PWRBIT) out.push({ x: b.x + 1, y: b.y + 1 });
      }
      return out;
    };
    // (the rover test yard is a school too, with or without power)
    this.overlay.yards = () => [...this.customs.ofKind('roveryard')].map((b) => ({ x: b.x + 1, y: b.y + 1 }));
    // the facilities view: a 2x2 park counts as a park for the homes around it
    this.overlay.windAt = (x, y) => this.sky.windAt(x, y);
    this.overlay.buildingKindAt = (x, y) => this.customs.at(x, y)?.kind;
    this.overlay.parkBuildingAt = (x, y) => PARK_BUILDINGS.has(this.customs.at(x, y)?.kind ?? '');
    // a powered fire heliport covers what's around it as a fire station does
    this.overlay.heliports = () => {
      const out: { x: number; y: number; range: number }[] = [];
      for (const b of this.customs.ofKind('helibase')) {
        const x = b.x + 1,
          y = b.y + 1,
          owner = this.overlay.ownerAt(x, y);
        if ((this.map.get(x, y) ?? 0) & PWRBIT) out.push({ x, y, range: heliportRange((owner && this.fireLevels().get(owner)) || 0) });
      }
      return out;
    };
    // a powered Christmas tree raises land value around it: the overlay asks where the lit ones stand
    this.overlay.xmasTrees = () => {
      const out: { x: number; y: number }[] = [];
      for (const b of this.customs.ofKind('christmastree')) {
        const v = this.map.get(b.x + 1, b.y + 1);
        if (v !== undefined && v & PWRBIT) out.push({ x: b.x + 1, y: b.y + 1 });
      }
      return out;
    };
    try {
      this.nightLights = new NightLights(sheet);
      this.nightLights.onReady = () => this.invalidate();
    } catch {
      this.nightLights = null;
    }
    this.customs.onChange = () => this.invalidate();
    this.customs.onTrack = () => {
      if (this.state.here.world === 'mars') for (const key of this.chunkCanvases.keys()) this.redraw(key);
      this.building = null;
    };
    onReducedMotionChange(() => this.invalidate());
    // low graphics switched: the night, the auroras and the clouds drawn anew (their versions move on)
    onLowGraphics(() => {
      this.night.update();
      this.aurora.update();
      this.invalidate();
    });
    // day and night move with the real sun: check once a minute and redraw when the shade changed
    if (this.animated)
      setInterval(() => {
        const night = this.night.update();
        if (this.aurora.update() || night) this.invalidate();
      }, NIGHT_REFRESH_MS);
    if (this.animated) {
      this.weather.onChange = () => {
        if (this.overlay.mode === 'wind') this.overlay.invalidate(); // (a new hour's wind)
        this.invalidate();
      };
    }
    this.openMap();
    state.on('world', () => this.newWorld());
    this.customs.load();
    this.farmLayer.onChange = (key) => this.farmsChanged(key);
    this.overlay.isOwn = (cx, cy) => this.state.here.ownsChunk(cx, cy);
    map.on('tiles', () => this.invalidate());
    map.on('drop', (key) => {
      this.chunkCanvases.delete(key);
      if (this.building?.cc.key === key) this.building = null;
      this.invalidate();
    });
    state.on('claims', () => {
      this.claimsVersion++;
      this.levels = null;
      this.overlay.claimsChanged();
      this.invalidate();
    });
    state.on('stats', () => this.invalidate());
    state.on('moon', () => this.invalidate()); // (my base's modules: what they're doing, landers on pads)
    state.on('tool', () => this.invalidate());
    state.on('me', () => {
      for (const key of this.chunkCanvases.keys()) this.redraw(key);
      this.building = null;
      this.overlay.invalidate(); // (which plots are your own)
      this.claimsVersion++;
      this.invalidate();
    });
    this.presence = new PresenceTracker(state);
    state.on('presence', () => {
      this.invalidate();
      // when frames stop, one more redraw after the stale timeout removes the markers
      if (this.animated) {
        if (this.presenceTimer) clearTimeout(this.presenceTimer);
        this.presenceTimer = setTimeout(() => {
          this.presenceTimer = null;
          this.invalidate();
        }, PRESENCE_STALE_MS + 50);
      }
    });
  }

  // ---------- sizing ----------
  setSize(cssW: number, cssH: number, dpr = 1): void {
    const wasFit = this.cam.zoom <= this.fitZoom() * 1.001;
    this.cssW = Math.max(1, cssW);
    this.cssH = Math.max(1, cssH);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.cssW * dpr);
    this.canvas.height = Math.round(this.cssH * dpr);
    if (wasFit) this.cam.zoom = this.fitZoom();
    this.setCamera(this.cam.x, this.cam.y, this.cam.zoom);
    this.invalidate();
  }

  resizeToWindow(): void {
    // Measure the canvas itself: on phones window.innerHeight and the CSS height differ while the
    // address bar is visible, and a mismatch stretches the bitmap so taps land on the wrong tile.
    const r = this.canvas.getBoundingClientRect();
    const w = r.width > 0 ? r.width : window.innerWidth,
      h = r.height > 0 ? r.height : window.innerHeight;
    this.setSize(w, h, Math.min(2, window.devicePixelRatio || 1));
  }

  /** Re-measure if the canvas's size on screen no longer matches (a resize event can fire before layout
   *  settles, which leaves the map stretched and taps off by a tile or so). Returns true when it changed. */
  syncSize(): boolean {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (r.width <= 0 || r.height <= 0) return false;
    if (Math.abs(r.width - this.cssW) < 0.5 && Math.abs(r.height - this.cssH) < 0.5 && dpr === this.dpr) return false;
    this.setSize(r.width, r.height, dpr);
    return true;
  }

  // ---------- camera ----------
  tilePx(): number {
    return TILE_PX * this.cam.zoom;
  }
  isTileMode(): boolean {
    return this.cam.zoom >= TILE_MODE_ZOOM - 1e-9;
  }
  fitZoom(): number {
    return Math.min(this.cssW / (WORLD_W * TILE_PX), this.cssH / (WORLD_H * TILE_PX));
  }
  minZoom(): number {
    return this.fence ? fenceMinZoom(this.fence, this.cssW, this.cssH) : Math.min(this.fitZoom(), TILE_MODE_ZOOM);
  }
  maxZoom(): number {
    return this.fence ? FENCE_MAX_ZOOM : MAX_ZOOM;
  }
  /** all that can be looked at (a farmer's land and a little round it), or null: the whole map */
  private fence: Fence | null = null;
  /** Keep the camera in `f`. */
  setFence(f: Fence | null): void {
    this.fence = f;
    this.setDetail(f !== null);
    this.setCamera(this.cam.x, this.cam.y, this.cam.zoom);
    this.invalidate();
  }
  get fenced(): boolean {
    return this.fence !== null;
  }

  zoomLevels(): number[] {
    if (this.fence) {
      const least = this.minZoom();
      return [...new Set([least, 1, 2, FENCE_MAX_ZOOM])].filter((z) => z >= least).sort((a, b) => a - b);
    }
    const fit = this.fitZoom();
    const levels = [MAX_ZOOM, 2, 1, TILE_MODE_ZOOM];
    let z = TILE_MODE_ZOOM;
    while (z / 2 > fit * 1.15) {
      z /= 2;
      levels.push(z);
    }
    levels.push(fit);
    return [...new Set(levels)].sort((a, b) => a - b);
  }

  setCamera(atX: number, atY: number, zoom: number): void {
    zoom = clamp(zoom, this.minZoom(), this.maxZoom());
    const { x, y } = this.within(atX, atY, zoom);
    const changed = x !== this.cam.x || y !== this.cam.y || zoom !== this.cam.zoom;
    this.cam = { x, y, zoom };
    if (changed) {
      this.invalidate();
      this.emit('camera', this.cam);
    }
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      this.emit('settle', this.cam);
    }, SETTLE_MS);
  }

  /** The middle of the map (tiles) when it is to show (x, y) there at `zoom`: no further than its edges. */
  within(x: number, y: number, zoom: number): { x: number; y: number } {
    if (this.fence) return fencedAt(this.fence, x, y, this.cssW / (TILE_PX * zoom), this.cssH / (TILE_PX * zoom));
    const halfW = this.cssW / 2 / (TILE_PX * zoom);
    const halfH = this.cssH / 2 / (TILE_PX * zoom);
    return {
      x: halfW * 2 >= WORLD_W ? WORLD_W / 2 : clamp(x, halfW, WORLD_W - halfW),
      y: halfH * 2 >= WORLD_H ? WORLD_H / 2 : clamp(y, halfH, WORLD_H - halfH),
    };
  }

  // ---------- following a craft ----------
  private track: CameraTrack | null = null;
  private trackFrom: { dx: number; dy: number; t0: number } | null = null;
  private trackGlide: TrackGlide | null = null;
  private trackSettled = 0;
  get tracking(): boolean {
    return this.track !== null;
  }
  /** the craft followed (CameraTrack id), or null */
  get trackedId(): string | null {
    return this.track?.id ?? null;
  }
  /** Keep the camera on a craft (gliding to it from where it is), zooming to `zoom`. */
  trackCraft(t: CameraTrack, zoom: number, ms = TRACK_MS): void {
    this.fly = this.zoomGlide = null;
    this.track = t;
    const p = this.trackedAt(Date.now())!,
      now = performance.now();
    this.trackFrom = { dx: this.cam.x - p.x, dy: this.cam.y - p.y, t0: now };
    this.trackZoom(zoom, ms, (k) => 1 - (1 - k) ** 2);
  }
  /** Zoom on the craft followed. */
  trackZoom(to: number, ms: number, ease: (t: number) => number, hold = false, done?: () => void): void {
    this.trackOut = false;
    this.trackGlide = { from: this.cam.zoom, to: clamp(to, this.minZoom(), this.maxZoom()), t0: performance.now(), ms, ease, hold, done };
    this.invalidate();
  }
  /** Follow no craft: the camera stays where it is. */
  untrack(): void {
    this.track = this.trackFrom = this.trackGlide = null;
    this.trackOut = false;
  }
  private letGo(): void {
    const t = this.track;
    this.untrack();
    t?.letGo();
  }
  /** Is the craft followed still on its way between the space view's picture and the map's own (zoom.ts)? */
  private get trackedFar(): boolean {
    const t = this.track;
    return !!t && t.look !== 'ground' && (!this.isTileMode() || closeness(this.cam.zoom, t.minZoom) < 1 || this.handing !== null);
  }
  /** Zooming out to the space view with a rocket or a Moon lander, or in from it: the zoom at the map's end. */
  private get handing(): number | null {
    const z = this.trackGlide,
      t = this.track;
    if (!z || !t || (t.look !== 'rocket' && t.look !== 'lander' && t.look !== 'marsup')) return null;
    return z.hold ? z.from : z.from <= t.minZoom * 1.01 ? z.to : null;
  }
  /** How big the craft followed is drawn then (CSS px to an art px): as on the map at the one end and as in the space view
   *  at the other, all the way between. */
  private handedScale(t: CameraTrack): number {
    const map = this.handing;
    return map === null ? craftScale(this.cam.zoom, t.minZoom) : map ** (1 - clamp(Math.log(map / this.cam.zoom) / Math.log(map / t.minZoom), 0, 1));
  }
  /** Is the map on its way to or from the space view, following a craft? (Nothing else is shown then that comes and goes.) */
  get passing(): boolean {
    const z = this.trackGlide;
    return !!this.track && this.track.look !== 'ground' && (z ? z.hold || z.from <= this.track.minZoom * 1.01 : this.trackOut);
  }
  /** it has zoomed all the way out, and waits for the space view */
  private trackOut = false;
  /** Where the craft followed shows at the zoom now (tiles). */
  private trackedAt(now: number): { x: number; y: number } | null {
    const t = this.track;
    if (!t) return null;
    const p = t.at(now);
    return this.trackedFar ? craftSpot(p, t.under(), this.cam.zoom, t.minZoom, WORLD_W) : p;
  }
  private stepTrack(now: number): void {
    if (!this.track) return;
    const z = this.trackGlide;
    let done: (() => void) | undefined;
    if (z) {
      const t = clamp((now - z.t0) / z.ms, 0, 1);
      // (the zoom first: where the craft shows goes by it)
      this.cam = { ...this.cam, zoom: t < 1 ? z.from * (z.to / z.from) ** z.ease(t) : z.to };
      if (t >= 1) {
        this.trackGlide = null;
        this.trackOut = z.hold;
        done = z.done;
      } else this.invalidate();
    }
    const p = this.trackedAt(this.wall)!;
    const f = this.trackFrom;
    const k = f ? 1 - clamp((now - f.t0) / TRACK_MS, 0, 1) : 0;
    if (k <= 0) this.trackFrom = null;
    const e = k * k * (3 - 2 * k);
    const before = this.cam;
    this.setCamera(p.x + (f ? f.dx * e : 0), p.y + (f ? f.dy * e : 0), this.cam.zoom);
    if (z && before.x === this.cam.x && before.y === this.cam.y) this.emit('camera', this.cam);
    // (it doesn't settle while it moves: the map it comes over is asked for as it goes)
    if (this.isTileMode() && now - this.trackSettled > TRACK_SETTLE_MS) {
      this.trackSettled = now;
      this.emit('settle', this.cam);
    }
    this.invalidateMoving();
    done?.();
  }
  /** The trail from `pad` to its rocket at (x, y), too far out for its puffs: a thin white line, going as it gets there. */
  private drawFarTrail(g: CanvasRenderingContext2D, pad: { x: number; y: number }, x: number, y: number, night: boolean): void {
    const w = 8 * this.cam.zoom * this.dpr;
    g.globalAlpha = Math.min(1, w / 1.5);
    for (const [colour, wide] of night
      ? ([
          ['#1a1d29', 2],
          ['#8c93ad', 0],
        ] as const)
      : ([
          ['#3f3f3f', 2],
          ['#ffffff', 0],
        ] as const)) {
      g.strokeStyle = colour;
      g.lineWidth = Math.max(1, w) + (w > 2 ? wide : 0);
      g.beginPath();
      g.moveTo(this.dx(pad.x + 1), this.dy(pad.y + 1));
      g.lineTo(x, y);
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  /** The craft followed, while it isn't drawn with the map's others (trackedFar). `shaded`: under the night's shade. */
  private drawTracked(g: CanvasRenderingContext2D, shaded = false): void {
    const t = this.track,
      p = this.trackedAt(this.wall);
    if (!t || !p) return;
    // (by the camera that stays with it, not by the ground: it holds still on the screen)
    const x = Math.round(((p.x - this.cam.x) * this.tilePx() + this.cssW / 2) * this.dpr),
      y = Math.round(((p.y - this.cam.y) * this.tilePx() + this.cssH / 2) * this.dpr);
    const s = this.dpr * this.handedScale(t);
    if (t.look === 'rocket') {
      // (its own rocket's sprite once it's in)
      let r = t.pad ? padRocketAt(t.pad, this.wall) : ROCKET,
        img = this.customs.ready(r.image);
      if (!img) {
        r = ROCKET;
        img = this.customs.ready(ROCKET_IMAGE);
      }
      if (img && t.pad) {
        const night = this.nightAtChunk(Math.floor(t.pad.x / CHUNK), Math.floor(t.pad.y / CHUNK)) >= LIGHTS_ON;
        if (!this.isTileMode()) this.drawFarTrail(g, t.pad, x, y, night);
        drawTail(g, x, y, Math.PI / 4, s, t.pad.since(this.wall), night, 0, 1, r.baseY / 2);
      }
      // (under the night's shade at its pad, as the map has it now: dimmed zoomed in)
      const shade = t.pad ? this.shadeAtTile(t.pad.x, t.pad.y) * (this.isTileMode() ? NIGHT_CITY_DIM : 1) : 0;
      if (img) drawRocketFar(g, img, x, y, s, this.wall, shade, r, !t.pad || t.pad.since(this.wall) >= 0);
    } else if (t.look === 'lander') {
      // (on the map the night's shade falls on it, in the space view it doesn't: from the one to the other on the way)
      const img = this.customs.ready('moon_lander'),
        map = this.handing,
        lit = shaded || map === null || !this.isTileMode() ? 1 : clamp(Math.log(map / this.cam.zoom) / Math.log(map / TILE_MODE_ZOOM), 0, 1);
      if (img) drawLanderFar(g, img, x, y, s, 1, this.wall, lit);
    } else if (t.look === 'venus') {
      const img = this.customs.ready(VENUS_LANDER_IMAGE);
      if (img) drawLanderFar(g, img, x, y, s, VENUS_LANDER_FRAMES);
    } else if (t.look === 'marsup') {
      const img = this.customs.ready(MARS_CREW_LANDER_KIND);
      if (img) drawCrewLanderFar(g, img, x, y, s, this.wall);
    } else if (t.look === 'mars') {
      // (the rovers' layer draws its landing, near and far: marslanding.ts)
    } else if (t.look === 'capsule') {
      const px = Math.max(1, Math.round(2 * this.dpr));
      drawToSea(g, x, y, px, 0);
    }
  }

  panBy(dxCss: number, dyCss: number): void {
    this.letGo();
    this.fly = null;
    const tp = this.tilePx();
    this.setCamera(this.cam.x - dxCss / tp, this.cam.y - dyCss / tp, this.cam.zoom);
  }

  /** Scenic mode (scenic.ts): the map alone, no cursors (ours or other players'), no flash. */
  scenic = false;

  /** Is every chunk on screen drawn: none still to load or to build? (Always, zoomed out.) */
  viewDrawn(): boolean {
    if (!this.isTileMode()) return true;
    if (this.pendingBuilds > 0) return false;
    let ok = true;
    this.forVisibleChunks(this.visibleChunkRect(0), (cx, cy) => {
      if (this.chunkCanvases.get(chunkKey(cx, cy))?.stale !== false) ok = false;
    });
    return ok;
  }

  /** The player zoomed (the wheel, a pinch, the keys; not a fly or a link), to this zoom; `glide`: on the way to
   *  another (a zoom step gliding there). */
  onUserZoom: ((zoom: number, glide?: { to: number }) => void) | null = null;

  /** Change zoom keeping the world point under (cssX, cssY) fixed. */
  zoomAround(cssX: number, cssY: number, zoom: number): void {
    this.zoomGlide = null;
    this.zoomAt(cssX, cssY, zoom);
  }
  private zoomAt(cssX: number, cssY: number, zoom: number, glide?: { to: number }): void {
    if (this.track) {
      // (round the craft, and no further out than the flat map goes while it shows it)
      if (this.trackGlide?.hold) return;
      this.trackGlide = null;
      this.setCamera(this.cam.x, this.cam.y, Math.max(this.track.minZoom, zoom));
      return;
    }
    this.fly = null;
    zoom = clamp(zoom, this.minZoom(), this.maxZoom());
    // (by the camera itself, not the whole pixel the picture is drawn on: a pinch is many small steps)
    const per = 1 / this.tilePx() - 1 / (TILE_PX * zoom);
    this.setCamera(this.cam.x + (cssX - this.cssW / 2) * per, this.cam.y + (cssY - this.cssH / 2) * per, zoom);
    this.onUserZoom?.(zoom, glide);
  }

  /** A zoom step gliding to its level round a screen point (ZOOM_GLIDE_MS), the next step going on from where this
   *  one is headed. */
  private zoomGlide: { from: number; to: number; t0: number; ms: number; x: number; y: number } | null = null;
  /** Glide to `zoom` round a screen point (CSS px). */
  glideZoom(cssX: number, cssY: number, zoom: number, ms = ZOOM_GLIDE_MS): void {
    zoom = clamp(zoom, this.minZoom(), this.maxZoom());
    if (ms <= 0) return this.zoomAround(cssX, cssY, zoom);
    this.fly = null;
    this.zoomGlide = { from: this.cam.zoom, to: zoom, t0: performance.now(), ms, x: cssX, y: cssY };
    this.invalidate();
  }
  /** Stop a zoom glide where it is (the globe takes it over). */
  stopZoomGlide(): void {
    this.zoomGlide = null;
  }
  private stepZoomGlide(now: number): void {
    const g = this.zoomGlide;
    if (!g) return;
    const t = clamp((now - g.t0) / g.ms, 0, 1);
    const e = 1 - (1 - t) ** 3; // (quick off the mark, easing in)
    const done = t >= 1;
    if (done) this.zoomGlide = null;
    this.zoomAt(g.x, g.y, g.from * (g.to / g.from) ** e, done ? undefined : { to: g.to });
    if (!done && this.zoomGlide) this.invalidate();
  }

  zoomStep(dir: 1 | -1, cssX = this.cssW / 2, cssY = this.cssH / 2, ms = ZOOM_GLIDE_MS): void {
    const levels = this.zoomLevels();
    const z = this.zoomGlide?.to ?? this.cam.zoom;
    let target = z;
    if (dir > 0) {
      const next = levels.find((l) => l > z * 1.001);
      target = next ?? levels[levels.length - 1];
    } else {
      const prev = [...levels].reverse().find((l) => l < z / 1.001);
      target = prev ?? levels[0];
    }
    this.glideZoom(cssX, cssY, target, ms);
  }

  flyTo(x: number, y: number, zoom: number, ms = 700): void {
    this.letGo();
    zoom = clamp(zoom, this.minZoom(), this.maxZoom());
    this.fly = { from: { ...this.cam }, to: { x, y, zoom }, t0: performance.now(), ms };
    this.invalidate();
  }

  /** Flash a pulsing ring around tile (x,y) for ~2 s. */
  flashTile(x: number, y: number, now = performance.now()): void {
    this.flash = { x, y, t0: now };
    this.invalidate();
  }
  get flashActive(): boolean {
    return this.flash !== null;
  }

  /** Fit the whole world in the window. */
  showWorld(): void {
    this.letGo();
    this.fly = null;
    this.setCamera(WORLD_W / 2, WORLD_H / 2, this.fitZoom());
  }

  /** (by the picture as it is drawn, its corner on a whole pixel: dx) */
  screenToTile(cssX: number, cssY: number): { x: number; y: number } {
    const tp = this.tilePx();
    return { x: (cssX - this.cornerX() / this.dpr) / tp, y: (cssY - this.cornerY() / this.dpr) / tp };
  }
  tileToScreen(tx: number, ty: number): { x: number; y: number } {
    const tp = this.tilePx();
    return { x: tx * tp + this.cornerX() / this.dpr, y: ty * tp + this.cornerY() / this.dpr };
  }
  /** What was drawn over the tiles under a screen point (CSS px), if anything (hits.ts): what the last frame drew, and
   *  the missions' crafts near the ground, over it all. */
  pickAt(cssX: number, cssY: number): Hit | null {
    const n = this.hits.size,
      d = this.dpr;
    // (the crafts: found from the flights, as the camera that follows one has them; only now, not each frame)
    const { list, offset } = this.flights(),
      now = Date.now() + offset,
      here = this.state.here.world,
      close = this.isTileMode(),
      reach = Math.max(16, 1.6 * this.tilePx()) * d;
    for (const f of list) {
      const leg = groundLegAt(f, now);
      // (a Mars rover coming down: the rovers' layer has it)
      if (!leg || leg.world !== here || now >= leg.to || (leg.world === 'mars' && leg.way === 'down')) continue;
      // (zoomed out only the capsules show)
      if (!close && lookOf(leg) !== 'capsule') continue;
      const p = craftAt(f, leg, now),
        at = this.tileToScreen(p.x, p.y);
      this.hits.around('flight', f.id, at.x * d, at.y * d, reach);
    }
    const hit = this.hits.at(cssX * d, cssY * d, d);
    this.hits.cut(n);
    return hit;
  }
  /** The missions' flights (main.ts), and the server's clock less ours. */
  flights: () => { list: readonly FlightInfo[]; offset: number } = () => ({ list: [], offset: 0 });

  /** Visible world rect in tile units. */
  viewRect(): { x0: number; y0: number; x1: number; y1: number } {
    const a = this.screenToTile(0, 0),
      b = this.screenToTile(this.cssW, this.cssH);
    return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
  }
  centerChunk(): { cx: number; cy: number } {
    return { cx: clamp(Math.floor(this.cam.x / CHUNK), 0, CHUNKS_X - 1), cy: clamp(Math.floor(this.cam.y / CHUNK), 0, CHUNKS_Y - 1) };
  }

  visibleChunkRect(margin = 0): ChunkRect {
    const v = this.viewRect();
    return {
      cx0: clamp(Math.floor(v.x0 / CHUNK) - margin, 0, CHUNKS_X - 1),
      cy0: clamp(Math.floor(v.y0 / CHUNK) - margin, 0, CHUNKS_Y - 1),
      cx1: clamp(Math.floor((v.x1 - 1e-6) / CHUNK) + margin, 0, CHUNKS_X - 1),
      cy1: clamp(Math.floor((v.y1 - 1e-6) / CHUNK) + margin, 0, CHUNKS_Y - 1),
    };
  }

  /** Calls `fn` for each chunk of `r` that is on screen, with its screen rectangle (device pixels). */
  private forVisibleChunks(r: ChunkRect, fn: (cx: number, cy: number, x0: number, y0: number, x1: number, y1: number) => void): void {
    const W = this.canvas.width,
      H = this.canvas.height;
    for (let cy = r.cy0; cy <= r.cy1; cy++) {
      const y0 = this.dy(cy * CHUNK),
        y1 = this.dy((cy + 1) * CHUNK);
      if (y1 <= 0 || y0 >= H) continue;
      for (let cx = r.cx0; cx <= r.cx1; cx++) {
        const x0 = this.dx(cx * CHUNK),
          x1 = this.dx((cx + 1) * CHUNK);
        if (x1 <= 0 || x0 >= W) continue;
        fn(cx, cy, x0, y0, x1, y1);
      }
    }
  }

  /** Chunks the client wants subscribed for the current camera: viewport + 1 chunk margin, capped, nearest first. */
  desiredSubscription(): [number, number][] {
    if (!this.isTileMode()) return [];
    const r = this.visibleChunkRect(1);
    const out: [number, number][] = [];
    for (let cy = r.cy0; cy <= r.cy1; cy++) for (let cx = r.cx0; cx <= r.cx1; cx++) out.push([cx, cy]);
    const ccx = this.cam.x / CHUNK - 0.5,
      ccy = this.cam.y / CHUNK - 0.5;
    out.sort((a, b) => (a[0] - ccx) ** 2 + (a[1] - ccy) ** 2 - ((b[0] - ccx) ** 2 + (b[1] - ccy) ** 2));
    return out.slice(0, MAX_SUBSCRIBED_CHUNKS);
  }

  setHover(p: TilePos | null): void {
    const same = (!p && !this.hover) || (!!p && !!this.hover && p.x === this.hover.x && p.y === this.hover.y);
    if (same) return;
    this.hover = p;
    this.emit('hover', p);
    this.invalidate();
  }

  setTouchCursor(p: TilePos | null): void {
    const same = (!p && !this.touchCursor) || (!!p && !!this.touchCursor && p.x === this.touchCursor.x && p.y === this.touchCursor.y);
    if (same) return;
    this.touchCursor = p;
    this.emit('touchCursor', p);
  }

  setPlan(plan: Renderer['plan']): void {
    this.plan = plan;
    this.invalidate();
  }

  /** Another world is on the screen: nothing of the last one's map stays. (What every world shares does: the tile art,
   *  the buildings' images.) */
  private newWorld(): void {
    this.fly = this.zoomGlide = this.flash = null;
    this.untrack();
    this.setHover(null);
    this.setTouchCursor(null);
    this.setPlan(null);
    this.chunkCanvases.clear();
    this.building = null;
    this.visibleAnim = this.visibleRotors = [];
    this.ovCache = null;
    this.subscribed = new Set();
    this.disasters = [];
    this.monsters.clear();
    this.flightLayer.set([], Date.now());
    this.shipLayer.set([], [], Date.now());
    this.tradeLayer.clear();
    this.passengerLayer.clear();
    this.santaLayer.set([], Date.now());
    this.fireworks.set([], Date.now());
    this.splashLayer.set([], [], 0);
    this.fireHelis.set([], Date.now(), true);
    this.crews.set([], Date.now(), true);
    this.landingLayer.set([], 0);
    this.bursts = [];
    this.venusLayer.set([], [], null, 0);
    this.venusSpot = null;
    this.wakeForDescents();
    this.customs.settle();
    this.customs.set([]);
    this.overlay.invalidate();
    this.sprites?.clear();
    this.farmLayer.clear();
    this.night.setWorld(this.state.here.world);
    this.marsRocks.clear();
    this.mapTiles.close();
    Object.assign(this.minimap, proceduralMinimap());
    this.openMap();
    this.showWorld();
    this.invalidate();
  }

  // ---------- frame scheduling ----------
  invalidate(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    if (this.animated)
      requestAnimationFrame(() => {
        this.scheduled = false;
        this.render();
      });
    else this.scheduled = false;
  }

  /** Ask for the next frame of moving things: drawn no sooner than MOVING_FRAME_MS after the last frame. */
  private invalidateMoving(): void {
    if (this.scheduled || this.movingTimer || !this.animated) return;
    const wait = MOVING_FRAME_MS - (performance.now() - this.lastRenderAt);
    if (wait <= 0) this.invalidate();
    else
      this.movingTimer = setTimeout(() => {
        this.movingTimer = null;
        this.invalidate();
      }, wait);
  }

  private stepFly(now: number): void {
    const f = this.fly;
    if (!f) return;
    const t = clamp((now - f.t0) / f.ms, 0, 1);
    const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    // interpolate zoom geometrically, position linearly
    const zoom = f.from.zoom * (f.to.zoom / f.from.zoom) ** e;
    this.setCamera(f.from.x + (f.to.x - f.from.x) * e, f.from.y + (f.to.y - f.from.y) * e, zoom);
    if (t >= 1) this.fly = null;
    else this.invalidate();
  }

  /** The asteroid on its way (asteroidview.ts), the server's clock less ours: drawn on the Earth. */
  private asteroid: AsteroidInfo | null = null;
  private asteroidOffset = 0;
  private asteroidTimer: ReturnType<typeof setTimeout> | undefined;
  setAsteroid(a: AsteroidInfo | null, offset: number): void {
    this.asteroid = a;
    this.asteroidOffset = offset;
    clearTimeout(this.asteroidTimer);
    // (still till it comes down)
    const wait = a ? a.hitsAt - FALL_MS - (Date.now() + offset) : 0;
    if (wait > 0 && wait < 2 ** 31) this.asteroidTimer = setTimeout(() => this.invalidate(), wait);
    this.invalidate();
  }
  private renderAsteroid(g: CanvasRenderingContext2D): void {
    const a = this.asteroid;
    if (!a || this.state.here.world !== 'earth') return;
    const now = Date.now() + this.asteroidOffset,
      d = this.dpr,
      tile = this.tilePx() * d,
      s = Math.max(1, this.cam.zoom) * d,
      margin = Math.max(IMPACT.reach * 2 * tile, 700 * s);
    const y = this.dy(a.y + 0.5);
    if (y < -margin || y > this.canvas.height + margin) return;
    for (const off of [0, -FLIGHT_WORLD_W, FLIGHT_WORLD_W]) {
      const x = this.dx(a.x + 0.5 + off);
      if (x < -margin || x > this.canvas.width + margin) continue;
      const night = this.nightAtChunk(Math.floor(a.x / CHUNK), Math.floor(a.y / CHUNK)) >= LIGHTS_ON;
      drawAsteroid(g, a, now, x, y, tile, s, d, night, reducedMotion());
      if (asteroidMoves(a, now)) this.invalidate();
    }
  }

  /** The solar flares that show (flares.ts), the server's clock less ours: auroras while a storm is at the Earth. */
  setFlares(list: readonly FlareInfo[], offset: number): void {
    this.aurora.setFlares(list, offset);
    this.moonStorms = stormsOn(list, 'earth').map(([start, end]) => [start, end]);
    this.night.update();
    if (this.aurora.update()) this.invalidate();
  }
  /** Are auroras to be drawn now (on the Earth, a storm there)? */
  private auroraShown(): boolean {
    return this.aurora.on && this.state.here.world === 'earth';
  }

  /** New list of disasters on the go: tornadoes glide from where they were to where they are now. */
  setDisasters(list: ActiveDisaster[]): void {
    const prev = new Map(this.disasters.map((e) => [e.d.id, e]));
    const t = performance.now();
    this.disasters = list.map((d) => {
      const old = prev.get(d.id);
      const from = old ? this.disasterPos(old, t) : { x: d.x, y: d.y };
      return { d, from, at: t };
    });
    this.trackMonsters(t);
    this.invalidate();
  }

  /** Which way the monsters face now, those just come and those just gone. */
  private trackMonsters(t: number): void {
    const here = new Set<number>();
    for (const { d, from } of this.disasters) {
      if (d.kind !== Disaster.Monster) continue;
      here.add(d.id);
      const old = this.monsters.get(d.id);
      const vx = d.x - from.x,
        vy = d.y - from.y;
      const m = old ?? { d, vx: 0, vy: 1, since: t, gone: 0 };
      m.d = d;
      if (vx || vy) [m.vx, m.vy] = [vx, vy];
      if (!old) this.monsters.set(d.id, m);
    }
    for (const [id, m] of this.monsters) if (!here.has(id)) m.gone ||= t;
  }

  /** The monsters, over the city: they fade in and out, and swim darker in the water. True while there is one in view. */
  private renderMonsters(g: CanvasRenderingContext2D, now: number, still: boolean): boolean {
    let shown = false;
    const tp = this.tilePx() * this.dpr;
    for (const [id, m] of this.monsters) {
      if (m.gone && now - m.gone > MONSTER_FADE_MS) {
        this.monsters.delete(id);
        continue;
      }
      const e = this.disasters.find((o) => o.d.id === id);
      const p = e ? this.disasterPos(e, now) : m.d;
      const x = this.dx(p.x + 0.5),
        y = this.dy(p.y + 0.5);
      if (x < -tp * 3 || y < -tp * 3 || x > this.canvas.width + tp * 3 || y > this.canvas.height + tp * 3) continue;
      const fade = Math.min(1, (now - m.since) / MONSTER_FADE_MS) * (m.gone ? 1 - (now - m.gone) / MONSTER_FADE_MS : 1);
      // (swimming: water all under it, not a stream it steps over)
      const wet = [-1, 1].every((dx) => [-1, 1].every((dy) => this.openWater(Math.floor(p.x) + dx, Math.floor(p.y) + dy)));
      g.globalAlpha = Math.max(0, fade) * (wet ? 0.55 : 1);
      this.sprites?.drawMonster(g, x, y, Math.max(tp * 3, MONSTER_LEAST_PX * this.dpr), m.vx, m.vy, still || !e ? 0 : now);
      g.globalAlpha = 1;
      if (e) this.hits.around('disaster', e.d, x, y, Math.max(tp * 1.5, (MONSTER_LEAST_PX * this.dpr) / 2));
      shown = true;
    }
    return shown;
  }

  /** Where a disaster is drawn right now (tornadoes move between server steps). */
  private disasterPos(e: { d: ActiveDisaster; from: { x: number; y: number }; at: number }, t: number): { x: number; y: number } {
    const k = Math.min(1, (t - e.at) / TICK_MS);
    return { x: e.from.x + (e.d.x - e.from.x) * k, y: e.from.y + (e.d.y - e.from.y) * k };
  }

  /** A quake in view shakes the picture (not with reduced motion). */
  private quakeShake(): { x: number; y: number } {
    if (reducedMotion()) return { x: 0, y: 0 };
    const v = this.viewRect(),
      now = Date.now();
    for (const { d } of this.disasters) {
      if ((d.kind !== Disaster.Earthquake && d.kind !== Disaster.Asteroid) || now > d.until) continue;
      if (d.x < v.x0 - 64 || d.x > v.x1 + 64 || d.y < v.y0 - 64 || d.y > v.y1 + 64) continue;
      const a = Math.min(1, (d.until - now) / 3000) * 4 * this.dpr;
      return { x: Math.round((Math.random() - 0.5) * a * 2), y: Math.round((Math.random() - 0.5) * a * 2) };
    }
    return { x: 0, y: 0 };
  }

  /** Tornadoes, snow and rain over the cities they hit; zoomed out, a marker for each disaster. */
  private renderDisasters(g: CanvasRenderingContext2D, now: number): void {
    if (!this.disasters.length && !this.monsters.size) return;
    const tile = this.isTileMode(),
      d = this.dpr,
      W = this.canvas.width,
      H = this.canvas.height;
    let animate = false;
    // with reduced motion: a still picture (the rings don't pulse, the snow and rain don't fall)
    const still = reducedMotion();
    if (tile && this.monsters.size && this.renderMonsters(g, now, still)) animate = true;
    for (const e of this.disasters) {
      const p = this.disasterPos(e, now),
        x = this.dx(p.x),
        y = this.dy(p.y);
      const kind = e.d.kind;
      if (!tile) {
        if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
        // a pulsing ring and the disaster's emoji
        const r = (8 + (still ? 0 : 3 * Math.sin(now / 250))) * d;
        g.strokeStyle = 'rgba(255,80,40,0.9)';
        g.lineWidth = Math.max(1, 2 * d);
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.stroke();
        g.font = `${Math.round(14 * d)}px sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(DISASTERS[kind].emoji, x, y - r - 8 * d);
        this.hits.add('disaster', e.d, x - r, y - r - 16 * d, x + r, y + r);
        if (!still) animate = true;
        continue;
      }
      const tp = this.tilePx() * d;
      if (kind === Disaster.Tornado) {
        if (x < -tp * 6 || y < -tp * 6 || x > W + tp * 6 || y > H + tp * 6) continue;
        this.hits.add('disaster', e.d, x - tp * 1.5, y - tp * 2.4, x + tp * 1.5, y + tp * 0.6);
        if (this.sprites) this.sprites.drawTornado(g, x, y, tp * 3, now);
        else {
          g.fillStyle = 'rgba(200,200,200,0.8)';
          g.fillRect(x - tp, y - tp * 2, tp * 2, tp * 2);
        }
        animate = true;
      } else if (kind === Disaster.Blizzard || kind === Disaster.Storm) {
        // snow or rain over the city: a deterministic field of flakes/streaks drifting with time
        const span = 48 * tp; // about the size of a city
        if (x < -span || y < -span || x > W + span || y > H + span) continue;
        g.save();
        g.beginPath();
        g.arc(x, y, span, 0, Math.PI * 2);
        g.clip();
        const snow = kind === Disaster.Blizzard;
        // a haze over the city (a whiteout, or grey rain), then the flakes or streaks
        const haze = g.createRadialGradient(x, y, span * 0.2, x, y, span);
        haze.addColorStop(0, snow ? 'rgba(235,242,250,0.38)' : 'rgba(40,55,80,0.32)');
        haze.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = haze;
        g.fillRect(x - span, y - span, span * 2, span * 2);
        g.fillStyle = snow ? 'rgba(255,255,255,0.9)' : 'rgba(170,200,255,0.6)';
        g.strokeStyle = 'rgba(190,215,255,0.7)';
        g.lineWidth = Math.max(1, d);
        const n = 1100,
          t = still ? 0 : now / 1000,
          flake = Math.max(2, Math.round(tp / 5));
        // one path for all the streaks, stroked once (one colour)
        if (!snow) g.beginPath();
        for (let i = 0; i < n; i++) {
          const fx = hash01(i * 2 + 1),
            fy = hash01(i * 2 + 2); // independent positions, no stripes
          const px = x - span + ((fx * 2 * span + t * (snow ? 30 : 160) * d) % (2 * span));
          const py = y - span + ((fy * 2 * span + t * (snow ? 60 : 420) * d) % (2 * span));
          if (snow) g.fillRect(px, py, flake, flake);
          else {
            g.moveTo(px, py);
            g.lineTo(px - 3 * d, py + 9 * d);
          }
        }
        if (!snow) g.stroke();
        g.restore();
        if (!still) animate = true;
      } else if (kind === Disaster.Sinkhole) {
        if (still || x < -tp * 6 || y < -tp * 6 || x > W + tp * 6 || y > H + tp * 6) continue;
        if (drawSinkDust(g, x + tp / 2, y + tp / 2, tp, e.d.until)) animate = true;
      } else if (kind === Disaster.Meltdown) {
        // a sickly green glow over the fallout, pulsing
        const span = MELTDOWN_RADIUS * tp;
        if (x < -span || y < -span || x > W + span || y > H + span) continue;
        const a = 0.22 + (still ? 0 : 0.1 * Math.sin(now / 400));
        const glow = g.createRadialGradient(x, y, 0, x, y, span);
        glow.addColorStop(0, `rgba(150,255,60,${a + 0.12})`);
        glow.addColorStop(0.6, `rgba(120,230,40,${a * 0.6})`);
        glow.addColorStop(1, 'rgba(120,230,40,0)');
        g.fillStyle = glow;
        g.fillRect(x - span, y - span, span * 2, span * 2);
        if (!still) animate = true;
      }
    }
    if (animate && this.animated && !this.disasterTimer)
      this.disasterTimer = setTimeout(() => {
        this.disasterTimer = null;
        this.invalidate();
      }, 80);
  }

  // ---------- rendering ----------
  /** this frame's time (Date.now()): the craft, and the camera that stays with one, at the same moment */
  private wall = Date.now();
  render(now = performance.now()): void {
    const t0 = perfNow();
    this.frame++;
    this.lastRenderAt = now;
    // (this frame draws the moving things too; they ask again for their next one)
    if (this.movingTimer) {
      clearTimeout(this.movingTimer);
      this.movingTimer = null;
    }
    this.wall = Date.now();
    this.stepFly(now);
    this.stepZoomGlide(now);
    this.stepTrack(now);
    const g = this.ctx;
    const shake = this.quakeShake();
    g.setTransform(1, 0, 0, 1, shake.x, shake.y);
    if (shake.x || shake.y) this.invalidate();
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#05080f';
    g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    this.processDirty();
    this.visibleAnim.length = 0;
    this.visibleRotors.length = 0;
    this.drawnClaims.clear();
    this.hits.clear();
    if (this.isTileMode()) {
      this.ovCache = null;
      this.ovLastZoom = NaN;
      this.renderTiles(g, now);
    } else this.renderOverview(g);
    this.renderFlights(g);
    if (this.state.here.def.arrivals === 'venus') this.drawVenus(g);
    if (this.state.here.world === 'mars') {
      // (zoomed in, the rovers are the ground's, drawn under the night's shade: renderTiles)
      if (!this.isTileMode()) this.drawMarsRovers(g);
      this.drawMarsPick(g);
      if (this.plotPick) {
        const me = this.state.me;
        if (!this.isTileMode()) drawMarsPlots(g, this.roverView(), this.marsBasesDrawn(), me?.id ?? null, this.dpr, this.overlayInset);
        drawPlotPick(g, this.roverView(), this.plotPick, me?.color ?? '#ffffff', this.hover, this.dpr);
      }
    }
    if (this.trackedFar) this.drawTracked(g);
    this.renderDisasters(g, now);
    this.renderAsteroid(g);
    if (!this.scenic) {
      this.renderPresence(g, now);
      this.renderFlash(g, now);
    }
    this.evictCanvases();
    if (this.pendingBuilds > 0) this.invalidate();
    if (this.visibleAnim.length && this.animated) this.scheduleAnim();
    perfEnd('render', t0);
  }

  // ---------- tile animation ----------
  /** True when at least one animated tile (fire, smoke, traffic, ...) was blitted in the last frame. */
  get animVisible(): boolean {
    return this.visibleAnim.length > 0;
  }
  /** True when a tile animation timer is pending (test hook: must be false while nothing animated is on screen). */
  get animTimerPending(): boolean {
    return this.animTimer !== null;
  }

  private scheduleAnim(): void {
    if (this.animTimer) return;
    this.animTimer = setTimeout(() => {
      this.animTimer = null;
      this.stepAnim();
    }, ANIM_MS);
  }

  /** Advance every animated tile of the on-screen chunks one frame through ANI_TILE, redraw just those tiles, invalidate. */
  stepAnim(): void {
    if (!this.visibleAnim.length) return; // nothing animated on screen: costs nothing
    const t0 = perfNow();
    this.animStep++;
    for (const cc of this.visibleAnim) {
      if (this.chunkCanvases.get(cc.key) !== cc) continue; // evicted or rebuilt since the last frame
      const { cx, cy } = parseChunkKey(cc.key);
      const tiles = this.map.getChunk(cx, cy);
      if (!tiles) continue;
      const own = this.state.here.ownsChunk(cx, cy);
      for (const idx of cc.anim) {
        const cur = cc.frame.get(idx) ?? tiles[idx] & LOMASK;
        const next = ANI_TILE[cur];
        if (next === undefined || next === cur) continue;
        cc.frame.set(idx, next);
        this.drawFrame(cc, tiles[idx], idx, next, own);
      }
    }
    perfEnd('anim', t0);
    this.invalidate();
  }

  /** Test hook: the tile id currently drawn for world tile (x,y), or undefined if its chunk canvas is not built. */
  frameAt(x: number, y: number): number | undefined {
    const cx = Math.floor(x / CHUNK),
      cy = Math.floor(y / CHUNK);
    const cc = this.chunkCanvases.get(chunkKey(cx, cy));
    if (!cc) return undefined;
    const idx = (y - cy * CHUNK) * CHUNK + (x - cx * CHUNK);
    return cc.frame.get(idx) ?? (this.map.getChunk(cx, cy)?.[idx] ?? 0) & LOMASK;
  }

  /** Test hook: number of animated tiles tracked in a chunk's canvas. */
  animCount(cx: number, cy: number): number {
    return this.chunkCanvases.get(chunkKey(cx, cy))?.anim.size ?? 0;
  }

  // ---------- sprites ----------
  private renderSprites(g: CanvasRenderingContext2D, now: number): void {
    const s = this.sprites;
    if (!s) return;
    const v = this.viewRect(),
      r = this.visibleChunkRect(0);
    const more = s.frame(now, { ...v, ...r });
    s.draw(g, (tx, ty) => ({ x: this.dx(tx), y: this.dy(ty) }), this.tilePx() * this.dpr, this.hits);
    if (more) this.invalidateMoving();
  }

  /** Rockets lost on their climb (burst.ts): when (this page's clock), and the ground under them (tiles). */
  bursts: { key: string; at: number; spot: { x: number; y: number } | null }[] = [];
  private renderFlights(g: CanvasRenderingContext2D): void {
    const flights = this.flightLayer.interCity ? this.flightLayer.flights() : [];
    const ships = this.shipLayer.voyages();
    const sleigh = this.santaLayer.sleigh();
    const trade = this.tradeLayer.active().length > 0;
    const capsules = this.splashLayer.now(this.wall);
    const helis = this.isTileMode() && this.fireHelis.any;
    this.bursts = this.bursts.filter((b) => this.wall < b.at + BURST_MS);
    if (
      !flights.length &&
      !ships.length &&
      !sleigh &&
      !capsules.length &&
      !helis &&
      !this.bursts.length &&
      !trade &&
      !this.passengerLayer.lines.length &&
      !this.fireworks.any
    ) {
      if (this.flightLayer.interCity || this.shipLayer.routes.length || this.santaLayer.active || this.splashLayer.any) this.scheduleFlights(2000);
      return;
    }
    const W = this.canvas.width,
      H = this.canvas.height,
      d = this.dpr;
    const tile = this.isTileMode();
    // the world wraps at the date line: try the position and its copies one world-width either side
    const toPx = (tx: number, ty: number, margin = 64 * d) => {
      for (const off of [0, -FLIGHT_WORLD_W, FLIGHT_WORLD_W]) {
        const x = this.dx(tx + off),
          y = this.dy(ty);
        if (x > -margin && x < W + margin && y > -margin && y < H + margin) return { x, y };
      }
      return null;
    };
    let visible = 0;
    // (a click on a plane or a ship: its card; the sprites are 3 tiles, zoomed out a 10 px arrow)
    const reach = (tile ? 1.5 * this.tilePx() : 7) * d;
    for (const f of flights) {
      const at = toPx(f.x, f.y);
      if (!at) continue;
      visible++;
      this.hits.around('plane', f, at.x, at.y, reach);
    }
    for (const v of ships) {
      const at = toPx(v.x, v.y);
      if (!at) continue;
      visible++;
      this.hits.around('ship', v, at.x, at.y, reach);
    }
    if (sleigh && toPx(sleigh.x, sleigh.y)) visible++;
    const far = this.trackedFar ? this.track!.id : null;
    for (const c of capsules) {
      if (c.id !== undefined && c.id === far) continue; // (drawTracked)
      // (one coming down is drawn well above its spot: its spot may be a way below the view)
      const at = toPx(c.x + 0.5, c.y + 0.5, c.down < 1 ? CAPSULE_REACH_TILES * this.tilePx() * d + 64 * d : 64 * d);
      if (!at) continue;
      visible++;
      // (coming down it is its flight's: pickAt)
      if (c.down >= 1) this.hits.around('thing', 'capsule', at.x, at.y, reach, c.x, c.y);
      if (tile) {
        const art = (this.tilePx() * d) / TILE_PX;
        if (c.down < 1) drawCapsuleDown(g, at.x, at.y, art, c.down, performance.now(), c.id !== undefined && c.id === this.track?.id);
        else drawSplashdown(g, at.x, at.y, art, c.age, (sx, sy, vx, vy) => this.sprites?.drawShipAt(g, sx, sy, vx, vy, this.tilePx() * d * 3));
      } else {
        const px = Math.max(1, Math.round(2 * d));
        if (c.down < 1) {
          const up = Math.round(CAPSULE_FAR_PX * (1 - c.down)) * px;
          g.globalAlpha = Math.min(1, c.down / 0.04);
          drawToSea(g, at.x + Math.round(up / px / 2) * px, at.y, px, up);
          g.globalAlpha = 1;
        } else drawPixels(g, AT_SEA, at.x, at.y, px);
      }
    }
    for (const b of this.bursts) {
      const at = b.spot && toPx(b.spot.x, b.spot.y, 160 * d);
      if (!at) continue;
      const night = this.nightAtChunk(Math.floor(b.spot!.x / CHUNK), Math.floor(b.spot!.y / CHUNK)) >= LIGHTS_ON;
      if (drawBurst(g, b.key, at.x, at.y, Math.max(1, this.cam.zoom) * d, this.wall - b.at, 0, night)) this.invalidateMoving();
    }
    if (helis) {
      const art = (this.tilePx() * d) / TILE_PX;
      for (const s of this.fireHelis.steaming()) {
        const at = toPx(s.x, s.y);
        if (!at) continue;
        visible++;
        drawSteam(g, at.x, at.y, art, s.age, s.left);
      }
      for (const h of this.fireHelis.flying()) {
        const at = toPx(h.x, h.y, 64 * art);
        if (!at) continue;
        visible++;
        drawFireHeli(g, at.x, at.y, art, h, () => this.invalidate());
        // (a click on it: its base's)
        this.hits.around('tile', null, at.x, at.y, this.tilePx() * d, h.base[0], h.base[1]);
      }
      if (this.fireHelis.landed()) this.invalidate(); // (it stands on its pad now)
    }
    const hitTrade = (s: Shipment, x: number, y: number, rx: number, ry = rx): void => this.hits.add('trade', s, x - rx, y - ry, x + rx, y + ry);
    const hitPassenger = (l: PassengerLine, x: number, y: number, r: number): void => this.hits.around('passenger', l, x, y, r);
    if (tile) {
      visible += this.passengerLayer.drawNear(g, toPx, this.tilePx() * d, (x, y) => this.map.get(x, y), hitPassenger);
      if (trade) visible += this.tradeLayer.drawNear(g, toPx, this.tilePx() * d, (x, y) => this.map.get(x, y), hitTrade);
      for (const b of this.terminalsAtWork)
        this.tradeLayer.drawCranes(g, b, this.dx(b.x), this.dy(b.y), (this.tilePx() * d) / TILE_PX, this.openWater, this.tradeLayer.workAt(b));
      // zoomed in: the Micropolis sprites at true scale (48px sprite = 3 tiles)
      if (this.sprites) {
        this.sprites.drawFlights(g, flights, toPx, this.tilePx() * d * 3);
        this.sprites.drawShips(g, ships, toPx, this.tilePx() * d * 3);
      }
      if (sleigh) this.drawSleigh(g, sleigh, toPx, this.tilePx() * d * SLEIGH_TILES);
    } else {
      // world map: simple shapes and faint trails
      g.save();
      g.lineWidth = Math.max(1, Math.round(d));
      g.setLineDash([Math.round(3 * d), Math.round(4 * d)]);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      for (const f of flights) {
        // the great circle flown so far: on the flat map a long haul bends towards the pole
        const trail = flightTrail(f);
        for (const off of [0, -FLIGHT_WORLD_W, FLIGHT_WORLD_W]) {
          g.beginPath();
          g.moveTo(this.dx(trail[0].x + off), this.dy(trail[0].y));
          for (const p of trail) g.lineTo(this.dx(p.x + off), this.dy(p.y));
          g.stroke();
        }
      }
      g.strokeStyle = 'rgba(160,220,255,0.45)';
      for (const v of ships)
        for (const off of [0, -FLIGHT_WORLD_W, FLIGHT_WORLD_W]) {
          g.beginPath();
          g.moveTo(this.dx(v.trail[0] + off), this.dy(v.trail[1]));
          for (let i = 2; i < v.trail.length; i += 2) g.lineTo(this.dx(v.trail[i] + off), this.dy(v.trail[i + 1]));
          g.stroke();
        }
      g.setLineDash([]);
      const r = Math.round(5 * d);
      for (const f of flights) {
        const at = toPx(f.x, f.y);
        if (!at) continue;
        drawPlaneMark(g, at.x, at.y, f.vx, f.vy, r);
      }
      for (const v of ships) {
        const at = toPx(v.x, v.y);
        if (!at) continue;
        drawShipMark(g, PASSENGER_SHIP, at.x, at.y, v.vx, v.vy, Math.max(1, Math.round(d)));
      }
      g.restore();
      visible += this.passengerLayer.drawFar(g, toPx, d, hitPassenger);
      if (trade)
        visible += this.tradeLayer.drawFar(
          g,
          (pts) => {
            for (const off of [0, -FLIGHT_WORLD_W, FLIGHT_WORLD_W]) {
              g.beginPath();
              for (let i = 0; i < pts.length; i += 2) g.lineTo(this.dx(pts[i] + off), this.dy(pts[i + 1]));
              g.stroke();
            }
          },
          toPx,
          d,
          hitTrade,
        );
      if (sleigh) this.drawSleigh(g, sleigh, toPx, Math.round(30 * d));
    }
    if (this.fireworks.any && this.animated) visible += this.drawFireworks(g, toPx);
    if (visible > 0) {
      if (tile) this.invalidateMoving();
      else this.scheduleFlights(100);
    } else this.scheduleFlights(1000);
  }

  /** New Year's fireworks (fireworks.ts), above everything else that moves. Returns how much of it is on the screen. */
  private drawFireworks(g: CanvasRenderingContext2D, toPx: (tx: number, ty: number) => { x: number; y: number } | null): number {
    const d = this.dpr;
    if (!this.isTileMode()) return this.fireworks.drawFar(g, this.wall, Math.max(1, Math.round(d)), toPx);
    // (a plot below the view, too: its shells burst up in it)
    const r = this.visibleChunkRect(1),
      plots: { cx: number; cy: number; owner: string }[] = [];
    for (let cy = r.cy0; cy <= r.cy1; cy++)
      for (let cx = r.cx0; cx <= r.cx1; cx++) {
        const owner = this.state.here.claimAt(cx, cy)?.ownerId;
        if (owner) plots.push({ cx, cy, owner });
      }
    return this.fireworks.drawNear(
      g,
      plots,
      this.wall,
      Math.max(1, this.cam.zoom) * d,
      (tx, ty) => ({ x: this.dx(tx), y: this.dy(ty) }),
      this.viewRect(),
      this.fireworkHeard,
    );
  }
  /** A shell sounds from where it is on the screen: softer (and a touch later) away from the middle and further out. */
  private readonly fireworkHeard: FireworkHeard = (what, x, y, crackles) => {
    const sounds = fireworkSounds();
    if (!sounds) return;
    const across = (2 * x) / this.canvas.width - 1,
      far = Math.hypot(across, (2 * y) / this.canvas.height - 1);
    const gain = Math.min(1, 0.45 + 0.35 * this.cam.zoom) / (1 + far * far);
    if (what === 'launch') sounds.launch({ pan: across * 0.7, gain, late: far * 0.12 }, RISE_S);
    else sounds.burst({ pan: across * 0.7, gain, late: far * 0.12 }, crackles);
  };

  /** Santa's sleigh, `w` device px wide, flying over its position (it faces west, the way it always flies), fading
   *  in and out as it arrives and leaves. At night the lead reindeer's nose glows red. */
  private drawSleigh(g: CanvasRenderingContext2D, s: Sleigh, toPx: (tx: number, ty: number) => { x: number; y: number } | null, w: number): void {
    const at = toPx(s.x, s.y);
    const img = this.sleighImg;
    if (!at || !img.complete || !img.naturalWidth) return;
    const h = (w * SLEIGH_PX.h) / SLEIGH_PX.w;
    const x0 = Math.round(at.x - w / 2),
      y0 = Math.round(at.y - h * 0.9); // riding just above the tree top
    this.hits.add('thing', 'sleigh', x0, y0, x0 + w, y0 + h, Math.floor(s.x), Math.floor(s.y));
    g.imageSmoothingEnabled = false;
    g.globalAlpha = s.alpha;
    g.drawImage(img, x0, y0, Math.round(w), Math.round(h));
    if (this.nightAtChunk(Math.floor(s.x / CHUNK), Math.floor(s.y / CHUNK)) < LIGHTS_ON) {
      g.globalAlpha = 1;
      return;
    }
    const nx = x0 + ((SLEIGH_NOSE.x + 0.5) * w) / SLEIGH_PX.w,
      ny = y0 + ((SLEIGH_NOSE.y + 0.5) * h) / SLEIGH_PX.h;
    const r = Math.max(3 * this.dpr, w * 0.07) * (0.85 + 0.15 * Math.sin(performance.now() / 180));
    const glow = g.createRadialGradient(nx, ny, 0, nx, ny, r);
    glow.addColorStop(0, 'rgba(255,80,60,0.95)');
    glow.addColorStop(0.35, 'rgba(255,60,40,0.5)');
    glow.addColorStop(1, 'rgba(255,40,30,0)');
    g.fillStyle = glow;
    g.fillRect(nx - r, ny - r, r * 2, r * 2);
    g.globalAlpha = 1;
  }

  /** Redraw later for flights (overview needs ~10 fps; off-screen flights only a slow check). */
  private scheduleFlights(ms: number): void {
    if (!this.animated || this.flightTimer) return;
    this.flightTimer = setTimeout(() => {
      this.flightTimer = null;
      this.invalidate();
    }, ms);
  }

  private renderFlash(g: CanvasRenderingContext2D, now: number): void {
    const f = this.flash;
    if (!f) return;
    const t = (now - f.t0) / FLASH_MS;
    if (t >= 1) {
      this.flash = null;
      return;
    }
    const cxp = (this.dx(f.x) + this.dx(f.x + 1)) / 2,
      cyp = (this.dy(f.y) + this.dy(f.y + 1)) / 2;
    const pulse = ((now - f.t0) % 600) / 600; // 0..1 three times
    const base = Math.max(this.tilePx() * this.dpr * 0.7, 8 * this.dpr);
    const rad = base + pulse * base * 1.6;
    g.lineWidth = Math.max(2, Math.round(3 * this.dpr));
    g.strokeStyle = `rgba(255,70,50,${(1 - pulse) * (1 - t * 0.5)})`;
    g.beginPath();
    g.arc(cxp, cyp, rad, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255,200,80,0.9)';
    g.lineWidth = Math.max(1, Math.round(1.5 * this.dpr));
    g.beginPath();
    g.arc(cxp, cyp, base * 0.6, 0, Math.PI * 2);
    g.stroke();
    if (this.animated) this.invalidate();
  }

  /** Where the world's top-left corner is on the screen (device px), on a whole pixel. */
  private cornerX(): number {
    return Math.round((this.cssW / 2 - this.cam.x * this.tilePx()) * this.dpr);
  }
  private cornerY(): number {
    return Math.round((this.cssH / 2 - this.cam.y * this.tilePx()) * this.dpr);
  }
  /** Device-pixel x of a world tile x coordinate. The place and the camera are each rounded on their own: a plot is as
   *  wide wherever the camera is, so panning moves the picture by whole pixels and changes nothing in it (rounded
   *  together, at the zooms between the levels, plots and buildings change size by a pixel from frame to frame). */
  private dx(tx: number): number {
    return Math.round(tx * this.tilePx() * this.dpr) + this.cornerX();
  }
  private dy(ty: number): number {
    return Math.round(ty * this.tilePx() * this.dpr) + this.cornerY();
  }

  private getChecker(g: CanvasRenderingContext2D): CanvasPattern | null {
    if (this.checker) return this.checker;
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const cg = c.getContext('2d')!;
    cg.fillStyle = '#0c1018';
    cg.fillRect(0, 0, 32, 32);
    cg.fillStyle = '#121824';
    cg.fillRect(0, 0, 16, 16);
    cg.fillRect(16, 16, 16, 16);
    this.checker = g.createPattern(c, 'repeat');
    return this.checker;
  }

  private renderTiles(g: CanvasRenderingContext2D, now: number): void {
    const r = this.visibleChunkRect(0);
    const W = this.canvas.width,
      H = this.canvas.height;
    // (perf overlay: each pass timed on its own, r.*)
    let tp = perfNow();
    const lap = (name: string): void => {
      perfEnd(name, tp);
      tp = perfNow();
    };
    this.buildChunks(r, now);
    lap('r.build');
    // 1. chunk blits
    this.forVisibleChunks(r, (cx, cy, x0, y0, x1, y1) => {
      const key = chunkKey(cx, cy);
      const cc = this.chunkCanvases.get(key);
      if (cc) {
        cc.lastUse = this.frame;
        if (cc.anim.size) this.visibleAnim.push(cc);
        if (cc.rotors.size) this.visibleRotors.push(cc);
        if (cc.stations.at.size && cc.stations.changed(this.fireLevelAt(cx, cy))) this.redrawStations(cc, cx, cy);
        g.drawImage(cc.canvas, 0, 0, cc.canvas.width, cc.canvas.height, x0, y0, x1 - x0, y1 - y0);
        return;
      }
      // not here or not drawn yet: as the zoomed-out map has it, where that is known
      if (!this.mapTiles.drawPiece(g, cx * CHUNK, cy * CHUNK, CHUNK, x0, y0, x1 - x0, y1 - y0)) {
        g.fillStyle = this.getChecker(g) ?? '#0c1018';
        g.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
      if (this.subscribed.has(key) && !this.map.has(cx, cy)) {
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.font = `${Math.round(11 * this.dpr)}px ui-monospace, monospace`;
        g.textBaseline = 'middle';
        g.textAlign = 'center';
        g.fillText(copy.renderer.tiles.loading, (x0 + x1) / 2, (y0 + y1) / 2);
      }
    });
    if (this.state.here.def.views === 'ground' && !isGroundMode(this.overlay.mode)) this.drawVenusSurface(g, r);
    if (this.state.here.world === 'mars') this.drawMarsRocks(g);
    lap('r.chunks');
    // 1. custom-layer buildings: one image over the whole footprint (+ the unpowered bolt for your own)
    let customAnimMs = Infinity;
    // (on the Moon: the ice the rovers found, under the modules)
    const rovers = this.state.here.def.home === 'base' ? this.moonRoverBases() : null;
    if (rovers) this.rovers.drawIce(g, rovers, this.roverView());
    const landings = this.landingLayer.now(this.wall);
    // (on the Moon and Mars: the dust on every base's solar arrays, and the modules standing still)
    const onMars = this.state.here.world === 'mars';
    const bases = rovers ?? (onMars ? this.marsBasesHere() : null);
    const dusty = new Map(bases?.flatMap((b) => (b.dust ?? []).map(([x, y, look]) => [`${x},${y}`, look] as const)));
    const stopped = bases ? this.stoppedModules(bases) : null;
    // (and what the fuel cell plants and the batteries do: a look this page doesn't know is no look)
    const making = new Map(bases?.flatMap((b) => (b.making ?? []).map(([x, y, makes]) => [`${x},${y}`, MAKING_LOOKS[makes]] as const)));
    // (and the workshops melting a meteorite)
    const melting = new Set((bases as readonly MarsBaseInfo[] | null)?.flatMap((b) => (b.melts ? [`${b.melts.x},${b.melts.y}`] : [])));
    {
      const v = this.viewRect();
      g.imageSmoothingEnabled = false;
      const life = this.state.baseHere?.life ?? null;
      const mods = life ? new Map(life.modules.map((m) => [`${m.x},${m.y}`, m])) : null;
      this.terminalsAtWork.length = 0;
      const sharp = this.detailed;
      const standing: Item[] = [],
        stations: { b: CustomBuilding & Box; i: number }[] = [],
        out = onMars ? 2 : 0; // (Mars' domes and stations stand out up-right past their tiles)
      for (const b of this.customs.within(Math.floor(v.x0) - out, Math.floor(v.y0), Math.ceil(v.x1), Math.ceil(v.y1) + out)) {
        const at = stopped && (`${b.x},${b.y}` as const);
        const look = at && b.kind === 'moon_solar' ? dusty.get(at) : undefined;
        // (Mars' ice tent: by the sun on its mirrors)
        const tent = onMars && b.kind === ICE_TENT.kind,
          sunny = tent && this.sunAtTile(b.x + b.w / 2, b.y + b.h / 2);
        const art = tent && !sunny ? ICE_TENT.dark : artOf(b.kind, this.state.here.world);
        const img =
          (look && this.customs.ready((onMars ? MARS_DUSTY_SOLAR : DUSTY_SOLAR)[look])) ||
          (onMars && this.customs.ready(art)) ||
          (this.farmLayer.any && this.farmLayer.snowAt(Math.floor(b.x / CHUNK), Math.floor(b.y / CHUNK)) && this.farmLayer.snowy(b.kind, sharp)) ||
          (sharp && (this.farmLayer.bare(b.kind) ?? this.detail!.building(b.kind))) ||
          this.customs.ready(b.kind);
        const x0 = this.dx(b.x),
          y0 = this.dy(b.y),
          x1 = this.dx(b.x + b.w),
          y1 = this.dy(b.y + b.h);
        const def = CUSTOM_BUILDINGS[b.kind];
        const mod = at ? mods?.get(at) : undefined;
        if (onMars && STATION_KINDS.has(b.kind)) {
          // (among the domes and trains; at work with its frames, as below; what track its hall doesn't cover is the ground's)
          const n = def?.workFrames ?? 0,
            ms = def?.workFrameMs ?? 0;
          const strip = at && n && ms && !stopped.has(at) ? this.customs.ready(workKey(b.kind)) : null;
          if (strip) customAnimMs = Math.min(customAnimMs, ms - (Date.now() % ms) + 5);
          if (hallOf(b.kind)?.works) this.drawDockTrack(g, b);
          stations.push({ b, i: standing.length });
          standing.push({
            box: b,
            draw: () => {
              const off = mod ? !['running', 'full', 'idle'].includes(mod.state) : stopped!.has(at as string);
              if (strip && !off) this.drawStation(g, b, strip, { n, i: (Math.floor(Date.now() / ms) + b.x * 7 + b.y * 13) % n });
              else if (img) this.drawStation(g, b, off ? this.dimmedImage(img) : img);
              if (mod) this.drawModuleState(g, mod, null, x0, y0, x1, y1, life!);
            },
          });
          continue;
        }
        // at work (a module its base doesn't list as standing still): its work frames (CustomDef.workFrames), each on its own frame
        const still = !!at && stopped.has(at);
        // (a fuel cell plant, a battery: those for what it does)
        const makes = at ? making.get(at) : undefined;
        const wn = makes ? makes.frames : tent ? ICE_TENT.frames : (def?.workFrames ?? 0),
          wms = makes ? makes.ms : tent ? ICE_TENT.frameMs : (def?.workFrameMs ?? 0);
        const work =
          img && at && wn && wms && !still
            ? this.customs.ready(makes ? makes.art : tent ? `${art}-work` : melting.has(at) ? MELT_IMAGE : workKey(b.kind))
            : null;
        if (work) {
          const fw = work.naturalWidth / wn;
          const f = makes
            ? makingFrame(makes, b.x, b.y, Date.now(), this.animated && !reducedMotion())
            : (Math.floor(Date.now() / wms) + b.x * 7 + b.y * 13) % wn;
          g.drawImage(work, f * fw, 0, fw, work.naturalHeight, x0, y0, x1 - x0, y1 - y0);
          customAnimMs = Math.min(customAnimMs, wms - (Date.now() % wms) + 5);
        } else if (img && def?.frames && def.frameMs) {
          // animated building: a strip of frames, all players see the same frame (wall clock); many of one kind
          // (wind turbines) each start on their own frame, so a field of them doesn't move in lockstep
          const fw = img.naturalWidth / def.frames;
          const phase = def.biomeArt ? (b.x * 7 + b.y * 13) % def.frames : 0;
          const ms = b.kind === 'windturbine' ? this.turbineFrameMs(b.x + 1, b.y + 1, def.frameMs) : def.frameMs;
          const f = (ms ? Math.floor(Date.now() / ms) + phase : phase) % def.frames;
          const src = def.biomeArt ? this.biomeImage(b.kind, img, b.x, b.y) : img;
          g.drawImage(src, f * fw, 0, fw, img.naturalHeight, x0, y0, x1 - x0, y1 - y0);
          if (ms) customAnimMs = Math.min(customAnimMs, ms - (Date.now() % ms) + 5);
        } else if (img && isTerminal(b.kind)) {
          // its stacks stand as high as what the city holds
          const fw = img.naturalWidth / STACK_FRAMES,
            n = this.state.here.claimAt(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK))?.stacks ?? 0;
          g.drawImage(img, Math.min(n, STACK_FRAMES - 1) * fw, 0, fw, img.naturalHeight, x0, y0, x1 - x0, y1 - y0);
        } else if (img) g.drawImage(def?.biomeArt ? this.biomeImage(b.kind, img, b.x, b.y) : img, x0, y0, x1 - x0, y1 - y0);
        // a container terminal's cranes: at work they are drawn over the ship and the train (renderFlights)
        if (img && isTerminal(b.kind)) {
          const t = { kind: b.kind, x: b.x, y: b.y };
          if (this.isTileMode() && this.tradeLayer.workAt(t)) this.terminalsAtWork.push(t);
          else {
            const on = this.animated && this.isTileMode() && ((this.map.get(b.x + 1, b.y + 1) ?? 0) & PWRBIT) !== 0;
            customAnimMs = Math.min(customAnimMs, this.tradeLayer.drawCranes(g, t, x0, y0, (x1 - x0) / (16 * b.w), this.openWater, null, on));
          }
        }
        // a rover test yard: its mayor's highest level solved, on its roof, and its rover driving the course
        if (img && b.kind === 'roveryard') {
          const n = this.state.here.claimAt(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK))?.yardLevel;
          if (n) drawYardNumber(g, n, x0, y0, x1, y1);
          const rover = this.customs.ready(MARS_ROVER.image);
          if (rover) customAnimMs = Math.min(customAnimMs, drawYardRover(g, rover, b.x, b.y, x0, y0, x1, Date.now(), this.animated));
        }
        if (img && b.kind === 'depot' && (x1 - x0) / b.w >= CREW_MIN_TILE) {
          // its crews, parked in their bays while they aren't out
          const crew = this.customs.ready(CREW_IMAGE);
          if (crew) drawParked(g, crew, x0, y0, (x1 - x0) / (16 * b.w), (bay) => this.crews.out(b.x, b.y, bay));
        }
        if (img && b.kind === 'helibase' && !this.fireHelis.out(b.x + 1, b.y + 1)) {
          // its helicopter, on its pad while it isn't out
          const parked = this.customs.ready(HELI_PARKED);
          if (parked) g.drawImage(parked, x0, y0, x1 - x0, y1 - y0);
        }
        if (img && b.kind === 'spaceport') {
          // its rocket, standing on the pad (the launch is drawn after the night shade: it shines)
          if (this.customs.ready(ROCKET_IMAGE))
            drawRocket(g, this.rocketImage, b, x0, y0, (x1 - x0) / img.naturalWidth, this.wall, false, false, this.followsPad(b) ? 1 : 0);
          if (this.animated) customAnimMs = Math.min(customAnimMs, rocketRedrawIn(b.x, b.y, Date.now()));
        }
        // (a pad's lander coming down now is drawn over it, not its ghost)
        if (mod && !isDomeId(mod.id) && !(mod.lander === 'coming' && landings.some((l) => l.x === b.x + 1 && l.y === b.y + 1)))
          this.drawModuleState(g, mod, img, x0, y0, x1, y1, life!);
        // (another base's module standing still: greyed as mine are, without the chip that says why)
        else if (!mod && still && img) g.drawImage(this.dimmedImage(img), x0, y0, x1 - x0, y1 - y0);
        if (onMars && PORTS[b.kind]) this.drawPorts(g, b, work && sunny ? ICE_TENT.litPorts : PORTS[b.kind], still, x0, y0, x1, y1);
        if (onMars && DOME_KINDS.has(b.kind)) {
          // (over the trains and what stands north of it)
          standing.push({
            box: b,
            draw: () => {
              this.drawDome(g, b);
              if (mod) this.drawModuleState(g, mod, null, x0, y0, x1, y1, life!);
            },
          });
          continue;
        }
        const cv = this.map.get(b.x + 1, b.y + 1);
        if (
          !def?.noPower &&
          cv !== undefined &&
          cv & ZONEBIT &&
          !(cv & PWRBIT) &&
          this.state.here.ownsChunk(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK))
        ) {
          const t = this.tilePx() * this.dpr;
          drawTile(g, this.sheet, LIGHTNINGBOLT, this.dx(b.x + 1), this.dy(b.y + 1), t, t);
        }
      }
      if (onMars) customAnimMs = Math.min(customAnimMs, this.standFreight(g, bases!, stopped, v, standing, stations));
      for (const i of standing.length > 1 ? backToFront(standing) : standing.keys()) standing[i].draw();
    }
    // the repair depots' crews out (crews.ts): driving, or at work where they stopped; zoomed in only, those in view
    if (this.crews.any && this.isTileMode()) {
      const crewPx = this.tilePx() * this.dpr;
      const crew = crewPx >= CREW_MIN_TILE ? this.customs.ready(CREW_IMAGE) : null;
      if (crew) {
        const view = this.viewRect();
        const to = (tx: number, ty: number): { x: number; y: number } | null =>
          tx < view.x0 - 1 || tx > view.x1 + 1 || ty < view.y0 - 1 || ty > view.y1 + 1 ? null : { x: this.dx(tx), y: this.dy(ty) };
        const ms = this.crews.draw(g, crew, to, crewPx / 16, this.hits);
        if (this.animated) customAnimMs = Math.min(customAnimMs, ms === 0 ? MOVING_FRAME_MS : ms);
      }
    }
    // offshore wind farms' rotors, turning with the wind like the land turbines' (over their tiles, drawn without blades)
    const rotor = this.visibleRotors.length ? this.customs.ready(OFFSHORE_ROTOR) : null;
    if (rotor) {
      const fw = rotor.naturalWidth / OFFSHORE_ROTOR_FRAMES,
        fastest = CUSTOM_BUILDINGS.windturbine.frameMs!;
      for (const cc of this.visibleRotors) {
        const { cx, cy } = parseChunkKey(cc.key);
        for (const idx of cc.rotors) {
          const x = cx * CHUNK + (idx % CHUNK) - 1,
            y = cy * CHUNK + Math.floor(idx / CHUNK) - 1;
          const ms = this.turbineFrameMs(x + 1, y + 1, fastest, true);
          const phase = (x * 7 + y * 13) % OFFSHORE_ROTOR_FRAMES;
          const f = (ms ? Math.floor(Date.now() / ms) + phase : phase) % OFFSHORE_ROTOR_FRAMES;
          const x0 = this.dx(x),
            y0 = this.dy(y);
          g.drawImage(rotor, f * fw, 0, fw, rotor.naturalHeight, x0, y0, this.dx(x + 4) - x0, this.dy(y + 4) - y0);
          if (ms) customAnimMs = Math.min(customAnimMs, ms - (Date.now() % ms) + 5);
        }
      }
    }
    // the Moon's rovers, over the modules: out on their way, or parked by their garages; on Mars, its crew out
    // cleaning the solar arrays (Dec 22, the user)
    if (rovers) this.drawRovers(g, rovers);
    else if (onMars && bases) this.drawRovers(g, bases, true);
    // landers: those parked on the other bases' pads (my own: drawModuleState), and those coming down
    if (rovers) this.drawLandings(g, rovers, landings);
    if (this.trackedFar && this.track!.look === 'lander') this.drawTracked(g, true);
    // Mars' rovers, their tracks, wrecks and heat shields, and my rover's goals: on the ground, as its rocks
    if (this.state.here.world === 'mars' && this.state.marsSites.length) drawMarsSites(g, this.roverView(), this.isTileMode(), this.state.marsSites);
    if (this.state.here.world === 'mars') this.syncMarsCleared();
    if (this.state.here.world === 'mars' && (this.state.marsBases.length || this.marsGhosts?.land)) this.drawMarsBases(g);
    if (this.state.here.world === 'mars') this.drawMarsRovers(g);
    // the farms' tractors
    if (this.farmLayer.any && this.isTileMode()) {
      const v = this.viewRect(),
        t = this.tilePx() * this.dpr;
      const to = (x: number, y: number): { x: number; y: number } | null =>
        x < v.x0 - 2 || x > v.x1 + 2 || y < v.y0 - 2 || y > v.y1 + 2 ? null : { x: this.dx(x), y: this.dy(y) };
      Object.assign(this.farmLayer.eye, { x: this.cam.x, y: this.cam.y });
      const cows = this.farmLayer.drawCows(g, this.mapGet, to, t, reducedMotion() || !this.animated, this.hits);
      if (this.animated) customAnimMs = Math.min(customAnimMs, Math.max(MOVING_FRAME_MS + 1, cows));
      if (this.farmLayer.drawTractors(g, to, t, reducedMotion(), this.hits) && this.animated) customAnimMs = Math.min(customAnimMs, MOVING_FRAME_MS);
    }
    // (custom buildings' next frame: scheduled once the rockets have had their say, 1c)
    lap('r.customs');
    // 1a. weather: the city dims where it rains (snow lying is drawn in the tiles themselves; cloud shadows and what
    // falls are drawn over everything, see WeatherOverlay)
    if (this.sky.shadeShown) {
      g.imageSmoothingEnabled = true;
      const farms = this.farmSkies();
      if (farms.length) {
        // (not over a farm's land)
        g.save();
        g.beginPath();
        g.rect(0, 0, W, H);
        for (const f of farms) g.rect(f.x * this.dpr, f.y * this.dpr, f.w * this.dpr, f.h * this.dpr);
        g.clip('evenodd');
      }
      this.drawWorldImage(g, this.sky.shade, this.sky.shade.width, this.sky.shade.height, 0, 0, W, H);
      if (farms.length) g.restore();
      g.imageSmoothingEnabled = false;
    }
    lap('r.rainshade');
    // 1b. night: the real-time shade over the city (dimmed, never dark), then the lit windows of plots in the dark
    this.night.update();
    {
      const v = this.viewRect();
      const nc = this.night.canvas;
      g.imageSmoothingEnabled = !this.night.blocky;
      g.globalAlpha = NIGHT_CITY_DIM;
      this.drawWorldImage(g, nc, nc.width, nc.height, 0, 0, W, H);
      g.globalAlpha = 1;
      g.imageSmoothingEnabled = false;
      const lights = this.nightLights;
      if (lights) {
        let blinkMs = Infinity;
        // (a plot's lights drawn anew take a while: as many as there is time for this frame, one at least)
        const end = this.animated ? performance.now() + LIGHTS_MS : Infinity;
        this.forVisibleChunks(r, (cx, cy, x0, y0, x1, y1) => {
          if (!this.lightsOnAt(cx, cy)) return;
          const key = chunkKey(cx, cy),
            tiles = this.map.getChunk(cx, cy);
          if (!tiles || !this.chunkCanvases.has(key)) return; // (not drawn yet: nor are its lights)
          const level = this.fireLevelAt(cx, cy);
          const im = lights.canvasFor(key, tiles, this.frame, level, end);
          if (!lights.put) this.pendingBuilds++;
          if (im) this.drawNightImage(g, im, x0, y0, x1 - x0, y1 - y0);
        });
        // (a module that's stopped, greyed by day, has its lights off: no kiln aglow)
        const out = onMars ? 2 : 0;
        for (const b of this.customs.within(Math.floor(v.x0) - out, Math.floor(v.y0), Math.ceil(v.x1), Math.ceil(v.y1) + out)) {
          const def = CUSTOM_BUILDINGS[b.kind];
          if (!def || !this.lightsOnAt(Math.floor(b.x / CHUNK), Math.floor(b.y / CHUNK))) continue;
          if (!def.noPower && !((this.map.get(b.x + 1, b.y + 1) ?? 0) & PWRBIT)) continue; // no power, no lights
          if (stopped?.has(`${b.x},${b.y}`)) continue;
          const makes = making.get(`${b.x},${b.y}`);
          const art = makes ? makes.art : melting.has(`${b.x},${b.y}`) ? MELT_IMAGE : this.state.here.world === 'mars' ? artOf(b.kind, 'mars') : b.kind;
          const frames = lights.forCustom(art === b.kind ? def.image : `/assets/buildings/${art}.png`, makes ? makes.frames : (def.nightFrames ?? 1));
          if (!frames) continue;
          // blinking lights: every player sees the same frame (wall clock); draw again when the next one is due
          let f = 0;
          if (makes) {
            // (in step with its frames by day)
            f = makingFrame(makes, b.x, b.y, Date.now(), this.animated && !reducedMotion());
            blinkMs = Math.min(blinkMs, makes.ms - (Date.now() % makes.ms) + 5);
          } else if (def.nightFrames && def.nightFrameMs) {
            f = Math.floor(Date.now() / def.nightFrameMs) % frames.length;
            blinkMs = Math.min(blinkMs, def.nightFrameMs - (Date.now() % def.nightFrameMs) + 5);
          }
          const p = STATION_KINDS.has(b.kind) ? stationPicture(b.kind, b.x, b.y) : b;
          this.drawNightImage(g, frames[f], this.dx(p.x), this.dy(p.y), this.dx(p.x + p.w) - this.dx(p.x), this.dy(p.y + p.h) - this.dy(p.y));
          for (const l of this.domeOf(b)) {
            const lit = domeLit(l.image) ? lights.forCustom(`/assets/buildings/${l.image}.png`) : null;
            if (lit)
              this.drawNightImage(
                g,
                lit[0],
                this.dx(b.x + l.x),
                this.dy(b.y + l.y),
                this.dx(b.x + l.x + l.w) - this.dx(b.x + l.x),
                this.dy(b.y + l.y + l.h) - this.dy(b.y + l.y),
              );
          }
        }
        this.drawFreightLights(g);
        if (blinkMs < Infinity && this.animated && !this.blinkTimer) {
          this.blinkTimer = setTimeout(() => {
            this.blinkTimer = null;
            this.invalidate();
          }, blinkMs);
        }
        g.globalAlpha = 1;
      }
    }
    // auroras overhead, while a solar storm is at the Earth (aurora.ts)
    if (this.auroraShown()) {
      g.imageSmoothingEnabled = true;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = AURORA_CITY;
      this.drawWorldImage(g, this.aurora.canvas, this.aurora.canvas.width, this.aurora.canvas.height, 0, 0, W, H);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      g.imageSmoothingEnabled = false;
    }
    // (my rover's goals' flags and pegs on Mars: over the shade, to read at night)
    if (this.state.here.world === 'mars') this.drawMarsMarks(g);
    // (the flames of landers coming down on Mars, and a crash's flash: as bright)
    if (this.state.here.world === 'mars' && this.state.marsBases.length) this.drawMarsLit(g);
    lap('r.night');
    // (the flames of landers coming down on the Moon shine by night too)
    if (landings.length) this.drawLandings(g, [], landings, true);
    // 1c. rockets lifting off from spaceports: the flame, the smoke and the climbing rocket, bright by night too
    {
      const v = this.viewRect(),
        rocket = this.customs.ready(ROCKET_IMAGE),
        img = this.customs.ready('spaceport');
      // (a rocket climbs far up and away from its pad: look for pads that far below the view and to its left)
      if (rocket && img)
        for (const b of this.customs.within(Math.floor(v.x0) - 8 - CLIMB_TILES, Math.floor(v.y0), Math.ceil(v.x1), Math.ceil(v.y1) + CLIMB_TILES)) {
          if (b.kind !== 'spaceport') continue;
          const x0 = this.dx(b.x),
            x1 = this.dx(b.x + b.w);
          const night = this.nightAtChunk(Math.floor(b.x / CHUNK), Math.floor(b.y / CHUNK)) >= LIGHTS_ON;
          const apart = this.followsPad(b) ? (TAIL_PX * this.handedScale(this.track!)) / this.cam.zoom : 0;
          // (the night's shade on the climbing rocket as on its spaceport: its flame shines)
          const shade = this.shadeAtTile(b.x + (b.w >> 1), b.y + (b.h >> 1)) * NIGHT_CITY_DIM;
          drawRocket(g, this.rocketImage, b, x0, this.dy(b.y), (x1 - x0) / img.naturalWidth, this.wall, true, night, apart, shade);
          if (this.animated) customAnimMs = Math.min(customAnimMs, rocketRedrawIn(b.x, b.y, Date.now()));
        }
      // a rocket lifting off: every frame the screen allows (MOVING_FRAME_MS apart), not a timer and then a frame
      if (customAnimMs <= MOVING_FRAME_MS) this.invalidateMoving();
      // (a redraw still far off, a pad's next rocket, gives way to a sooner one)
      else if (customAnimMs < Infinity && this.animated && (!this.customAnimTimer || Date.now() + customAnimMs < this.customAnimAt)) {
        if (this.customAnimTimer) clearTimeout(this.customAnimTimer);
        this.customAnimAt = Date.now() + customAnimMs;
        this.customAnimTimer = setTimeout(() => {
          this.customAnimTimer = null;
          this.invalidate();
        }, customAnimMs);
      }
    }
    lap('r.rockets');
    // 1a. map overlay: dim the city, then one pixel per tile from the overlay layer
    if (this.overlay.mode !== 'none') {
      this.overlay.ownCrime = this.state.stats?.crime ?? 0;
      this.overlay.ownPeak = this.state.stats?.peakPop ?? 0;
      g.fillStyle = DIM;
      g.fillRect(0, 0, W, H);
      g.imageSmoothingEnabled = false;
      if (isGroundMode(this.overlay.mode)) {
        this.drawGroundView(g, 0, 0, W, H);
        this.drawVenusSurface(g, r); // (over the view, so that both are read at once)
      } else if (isIronMode(this.overlay.mode)) this.drawIronView(g, 0, 0, W, H);
      else
        this.forVisibleChunks(r, (cx, cy, x0, y0, x1, y1) => {
          const oc = this.overlay.canvasFor(cx, cy);
          if (oc) g.drawImage(oc, x0, y0, x1 - x0, y1 - y0);
        });
      if (this.overlay.mode === 'wind') this.drawWindArrows(g);
    }
    // 1b. sprites above the tiles, below outlines / labels / cursor
    lap('r.overlay');
    if (this.overlay.mode === 'none') this.renderSprites(g, now);
    lap('r.sprites');
    // 2. chunk borders + claims (not in scenic mode: the map alone); the borders only where a plot can be had (a city's on
    // the Earth, a base's on the Moon): elsewhere they'd be seams in the ground
    const plots = this.state.here.def.home !== null;
    g.lineWidth = Math.max(1, Math.round(this.dpr));
    const me = this.state.me;
    const labelFont = `${Math.round(12 * this.dpr)}px ui-monospace, Menlo, Consolas, monospace`;
    const labelled = new Set<string>();
    this.forVisibleChunks(this.scenic ? EMPTY_RECT : r, (cx, cy, x0, y0, x1, y1) => {
      const claim = this.state.here.claimAt(cx, cy);
      if (claim && this.farmOverlay && claim.farm && claim.ownerId === `farm:${me?.id}`) return; // (its own outline: farmOverlay)
      if (claim) {
        const own = !!me && claim.ownerId === me.id;
        const st = claimStyle(claim, own);
        this.drawnClaims.set(chunkKey(cx, cy), st);
        // No tint over the artwork: ownership is shown by an outline around the whole city (only the
        // edges that face land this city does not own are drawn, so multi-plot cities merge into one
        // shape) plus one name chip per city. Fills are only used in the overview.
        const bw = Math.max(2, Math.round((own ? 3 : 2) * this.dpr));
        const inset = bw / 2 + 1;
        const edges: [number, number, number, number][] = [];
        if (!this.sameOwner(cx, cy - 1, claim.ownerId)) edges.push([x0, y0 + inset, x1, y0 + inset]);
        if (!this.sameOwner(cx, cy + 1, claim.ownerId)) edges.push([x0, y1 - inset, x1, y1 - inset]);
        if (!this.sameOwner(cx - 1, cy, claim.ownerId)) edges.push([x0 + inset, y0, x0 + inset, y1]);
        if (!this.sameOwner(cx + 1, cy, claim.ownerId)) edges.push([x1 - inset, y0, x1 - inset, y1]);
        if (edges.length) {
          g.setLineDash(st.abandoned ? [Math.round(10 * this.dpr), Math.round(7 * this.dpr)] : []);
          for (const [pass, style, lw] of [
            [0, 'rgba(0,0,0,0.45)', bw + Math.max(2, Math.round(2 * this.dpr))],
            [1, st.abandoned ? 'rgba(200,200,200,0.9)' : withAlpha(st.color, own ? 1 : 0.85), bw],
          ] as [number, string, number][]) {
            void pass;
            g.strokeStyle = style;
            g.lineWidth = lw;
            g.beginPath();
            for (const [ax, ay, bx, by] of edges) {
              g.moveTo(ax, ay);
              g.lineTo(bx, by);
            }
            g.stroke();
          }
          g.setLineDash([]);
        }
        if (!labelled.has(claim.ownerId) && x1 - x0 >= 90 * this.dpr) {
          // one label per city: on the first (top-left-most) visible plot, in the visible part of it
          // and out from under the toolbar / top bar, so partially scrolled plots stay identifiable
          labelled.add(claim.ownerId);
          g.font = labelFont;
          g.textBaseline = 'top';
          g.textAlign = 'left';
          const tw = g.measureText(st.label).width;
          const px = Math.round(6 * this.dpr),
            py = Math.round(4 * this.dpr);
          const insetL = Math.round(this.overlayInset.left * this.dpr),
            insetT = Math.round(this.overlayInset.top * this.dpr);
          const lx = x1 - insetL >= tw + 3 * px ? Math.max(x0, insetL) : Math.max(x0, 0);
          const ly = y1 - insetT >= 40 * this.dpr ? Math.max(y0, insetT) : Math.max(y0, 0);
          g.fillStyle = 'rgba(0,0,0,0.55)';
          g.fillRect(lx + px, ly + py, tw + px, Math.round(16 * this.dpr));
          g.fillStyle = st.abandoned ? '#b8b8b8' : st.color;
          g.fillText(st.label, lx + px + px / 2, ly + py + Math.round(2 * this.dpr));
        }
      } else if (plots) {
        g.strokeStyle = 'rgba(255,255,255,0.08)';
        g.lineWidth = Math.max(1, Math.round(this.dpr));
        g.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
      }
    });
    // 3. world edge
    g.strokeStyle = this.scenic ? 'transparent' : 'rgba(255,255,255,0.25)';
    g.strokeRect(this.dx(0) + 0.5, this.dy(0) + 0.5, this.dx(WORLD_W) - this.dx(0) - 1, this.dy(WORLD_H) - this.dy(0) - 1);
    lap('r.claims');
    this.farmOverlay?.(
      g,
      (x) => this.dx(x),
      (y) => this.dy(y),
      this.tilePx() * this.dpr,
    );
    // 4. tool footprint
    if (!this.scenic) this.renderCursor(g);
    lap('r.cursor');
  }

  /** Could this tool be built here (the build rules on the client's map: Predictor.canPlace)? null: can't tell. */
  canPlace: ((tool: ToolId, x: number, y: number) => boolean | null) | null = null;

  /** What a click of a tool places, and by what click (Actions.placeAs). */
  placeAs: (tool: ToolId, x: number, y: number) => { tool: ToolId; x: number; y: number } = (tool, x, y) => ({ tool, x, y });

  private renderCursor(g: CanvasRenderingContext2D): void {
    this.renderPlan(g);
    const h = this.hover;
    if (!h || !inWorld(h.x, h.y) || this.state.here.def.arrivals === 'venus' || this.plotPick) return; // (Venus' is a landing square: drawVenus; a plot picked: drawPlotPick)
    const as = this.placeAs(this.state.tool, h.x, h.y),
      tool = TOOLS[as.tool];
    // (an extra lander goes in the middle of the landing pad under the pointer)
    const pad = tool.id === 'moon_lander' ? this.customs.at(h.x, h.y) : undefined;
    const on = pad?.kind === 'moon_pad' ? onPad(pad) : null;
    const { x0, y0 } = on ? { x0: on.x, y0: on.y } : footprintOrigin(tool, as.x, as.y);
    const fw = toolW(tool),
      fh = toolH(tool);
    let ok = this.state.funds >= tool.cost;
    if (tool.id !== 'query') {
      for (let y = y0; y < y0 + fh && ok; y++)
        for (let x = x0; x < x0 + fw; x++) {
          if (!inWorld(x, y) || !this.state.here.canBuildOn(Math.floor(x / CHUNK), Math.floor(y / CHUNK))) {
            ok = false;
            break;
          }
        }
    }
    // zones and buildings: red where they can't stand (water, something in the way, one per city, ...); roads, rails,
    // lines and the bulldozer keep the plain box, as they are dragged over what is there
    if (ok && !NO_PLACE_CHECK_TOOLS.has(tool.id) && this.canPlace?.(tool.id, as.x, as.y) === false) ok = false;
    const px0 = this.dx(x0),
      py0 = this.dy(y0),
      px1 = this.dx(x0 + fw),
      py1 = this.dy(y0 + fh);
    if (STATION_KINDS.has(tool.id) && this.isTileMode()) {
      // (as it would stand here: at a dome's gate, or the base's own)
      const img = this.customs.ready(tool.id);
      g.globalAlpha = 0.6;
      g.imageSmoothingEnabled = false;
      if (img) this.drawStation(g, { kind: tool.id, x: x0, y: y0 }, img);
      g.globalAlpha = 1;
    }
    if (tool.id === 'terminal' && ok && this.isTileMode()) {
      // as it would stand here: which side its quay is on, or none
      const kind = terminalKindAt(x0, y0, this.openWater),
        img = this.customs.ready(kind);
      if (img) {
        g.globalAlpha = 0.6;
        g.imageSmoothingEnabled = false;
        g.drawImage(img, 0, 0, img.naturalWidth / STACK_FRAMES, img.naturalHeight, px0, py0, px1 - px0, py1 - py0);
        this.tradeLayer.drawCranes(g, { kind, x: x0, y: y0 }, px0, py0, (px1 - px0) / (16 * fw), this.openWater, null);
        g.globalAlpha = 1;
      }
    }
    g.fillStyle = ok ? 'rgba(255,255,255,0.12)' : 'rgba(255,60,60,0.18)';
    g.fillRect(px0, py0, px1 - px0, py1 - py0);
    g.lineWidth = Math.max(2, Math.round(2 * this.dpr));
    g.strokeStyle = ok ? 'rgba(255,255,255,0.95)' : 'rgba(255,70,70,0.95)';
    g.strokeRect(px0 + 1, py0 + 1, px1 - px0 - 2, py1 - py0 - 2);
  }

  /** The touch drawing: each footprint it would build, see-through, red where it can't be built. */
  private renderPlan(g: CanvasRenderingContext2D): void {
    const plan = this.plan;
    if (!plan || !plan.tiles.length) return;
    g.lineWidth = Math.max(1, Math.round(this.dpr));
    const box = plan.area;
    for (const t of plan.tiles) {
      const as = this.placeAs(plan.tool, t.x, t.y),
        tool = TOOLS[as.tool],
        fw = toolW(tool),
        fh = toolH(tool);
      const { x0, y0 } = footprintOrigin(tool, as.x, as.y);
      const px0 = this.dx(x0),
        py0 = this.dy(y0),
        px1 = this.dx(x0 + fw),
        py1 = this.dy(y0 + fh);
      g.fillStyle = t.ok ? `rgba(255,255,255,${box ? 0.22 : 0.35})` : 'rgba(255,60,60,0.35)';
      g.fillRect(px0, py0, px1 - px0, py1 - py0);
      if (box && fw === 1) continue; // a box of single tiles: one outline round it, not one per tile
      g.strokeStyle = t.ok ? 'rgba(255,255,255,0.8)' : 'rgba(255,70,70,0.8)';
      g.strokeRect(px0 + 0.5, py0 + 0.5, px1 - px0 - 1, py1 - py0 - 1);
    }
    if (box) {
      const px0 = this.dx(box.x0),
        py0 = this.dy(box.y0),
        px1 = this.dx(box.x1),
        py1 = this.dy(box.y1);
      g.lineWidth = Math.max(2, Math.round(2 * this.dpr));
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.strokeRect(px0 + 1, py0 + 1, px1 - px0 - 2, py1 - py0 - 2);
    }
  }

  /**
   * The zoomed-out map does not change while it is panned, and drawing it (every plot, and at night every
   * plot's lights and glow) is slow on phones. It is drawn once into an image a margin larger than the
   * screen, which is then only shifted as the view moves. Redrawn when the zoom, the plots, the overview
   * snapshot or the night change, or when the view pans past the margin.
   */
  private renderOverview(g: CanvasRenderingContext2D): void {
    this.mapTiles.maybeRefresh();
    this.night.update();
    const W = this.canvas.width,
      H = this.canvas.height;
    const left = this.dx(0),
      top = this.dy(0),
      right = this.dx(WORLD_W),
      bottom = this.dy(WORLD_H);
    const vx0 = Math.max(0, left),
      vy0 = Math.max(0, top),
      vx1 = Math.min(W, right),
      vy1 = Math.min(H, bottom);
    const zoom = this.cam.zoom,
      zooming = zoom !== this.ovLastZoom;
    this.ovLastZoom = zoom;
    const key = `${zoom}|${this.dpr}|${W}x${H}|${this.claimsVersion}|${this.mapTiles.version}|${this.night.version}|${this.sky.version}|${this.state.me?.id ?? ''}|${this.overlay.mode}${venusGroundLoader.get() ? 1 : 0}|${this.passing}|${this.auroraShown() ? this.aurora.version : ''}`;
    let c = this.ovCache;
    // the cache's position is kept relative to the world's top-left corner, so it moves with the map
    const fits = !!c && c.key === key && vx0 - left >= c.x && vy0 - top >= c.y && vx1 - left <= c.x + c.canvas.width && vy1 - top <= c.y + c.canvas.height;
    if (!fits) {
      // while zooming every frame differs: draw straight to the screen, cache once the zoom holds still
      if (zooming || vx1 <= vx0 || vy1 <= vy0) {
        this.drawOverview(g, vx0, vy0, vx1, vy1);
        return;
      }
      const m = Math.round(Math.min(W, H) * 0.3);
      const x0 = Math.max(left, vx0 - m),
        y0 = Math.max(top, vy0 - m),
        x1 = Math.min(right, vx1 + m),
        y1 = Math.min(bottom, vy1 + m);
      const canvas = c?.canvas ?? document.createElement('canvas');
      canvas.width = x1 - x0;
      canvas.height = y1 - y0; // also clears it and resets its context state
      const cg = canvas.getContext('2d', { alpha: false })!;
      cg.setTransform(1, 0, 0, 1, -x0, -y0);
      this.drawOverview(cg, x0, y0, x1, y1);
      c = this.ovCache = { canvas, key, x: x0 - left, y: y0 - top, claims: new Map(this.drawnClaims) };
    } else {
      for (const [k, v] of c!.claims) this.drawnClaims.set(k, v);
    }
    g.imageSmoothingEnabled = false;
    g.drawImage(c!.canvas, left + c!.x, top + c!.y);
  }

  /**
   * Draw an image that spans the whole world (night shade, its mask) over the screen rectangle (rx0, ry0)-(rx1, ry1)
   * (device pixels), using only the part of it under that rectangle. Zoomed in, the whole world is wider than the
   * largest image a canvas will draw (32,768 pixels), and such a drawImage is silently skipped.
   */
  private drawWorldImage(
    g: CanvasRenderingContext2D,
    img: CanvasImageSource,
    iw: number,
    ih: number,
    rx0: number,
    ry0: number,
    rx1: number,
    ry1: number,
  ): void {
    const left = this.dx(0),
      top = this.dy(0),
      right = this.dx(WORLD_W),
      bottom = this.dy(WORLD_H);
    const x0 = Math.max(rx0, left),
      y0 = Math.max(ry0, top),
      x1 = Math.min(rx1, right),
      y1 = Math.min(ry1, bottom);
    if (x1 <= x0 || y1 <= y0) return;
    const sx = (v: number) => ((v - left) / (right - left)) * iw,
      sy = (v: number) => ((v - top) / (bottom - top)) * ih;
    g.drawImage(img, sx(x0), sy(y0), sx(x1) - sx(x0), sy(y1) - sy(y0), x0, y0, x1 - x0, y1 - y0);
  }

  /** What lies on Venus' ground (venussurface.ts), over its chunks `r`. */
  private drawVenusSurface(g: CanvasRenderingContext2D, r: ChunkRect): void {
    const budget = { left: 1 }, // (chunks drawn anew a frame)
      half = chunkRes(this.tilePx() * this.dpr) < TILE_PX;
    const was = g.imageSmoothingEnabled;
    g.imageSmoothingEnabled = false;
    this.forVisibleChunks(r, (cx, cy, x0, y0, x1, y1) => {
      const c = this.venusSurface.chunk(cx, cy, half, isGroundMode(this.overlay.mode), budget);
      if (c) g.drawImage(c, x0, y0, x1 - x0, y1 - y0);
      else if (c === undefined && venusGroundLoader.get()) this.pendingBuilds++;
    });
    g.imageSmoothingEnabled = was;
  }
  /** The rocks and sand on Mars (marsrocks.ts), over its ground. */
  private drawMarsRocks(g: CanvasRenderingContext2D): void {
    const v = this.viewRect();
    this.pendingBuilds += this.marsRocks.draw(g, v.x0, v.y0, v.x1, v.y1, this.tilePx() * this.dpr, this.dx(0), this.dy(0), this.animated);
  }
  /** Venus' height, heat or roughness (venusviews.ts) over the screen rectangle (rx0, ry0)-(rx1, ry1) (device pixels). */
  private drawGroundView(g: CanvasRenderingContext2D, rx0: number, ry0: number, rx1: number, ry1: number): void {
    const mode = this.overlay.mode,
      px = this.tilePx() * this.dpr;
    if (!isGroundMode(mode)) return;
    const img = venusViews.image(mode, VenusViews.levelFor(px));
    if (!img) return;
    this.drawWorldImage(g, img, img.width, img.height, rx0, ry0, rx1, ry1);
    for (const { at, size } of venusViews.smallTops(mode, px, this.dpr)) {
      const x = this.dx(at.x * VENUS_SQUARE) - (size >> 1),
        y = this.dy(at.y * VENUS_SQUARE) - (size >> 1),
        b = Math.max(1, Math.round(this.dpr));
      g.fillStyle = '#000';
      g.fillRect(x - b, y - b, size + 2 * b, size + 2 * b);
      g.fillStyle = GROUND_STEPS.height.colour.at(-1)!;
      g.fillRect(x, y, size, size);
    }
  }

  /** The iron in Mars' ground (marsviews.ts) over the screen rectangle (rx0, ry0)-(rx1, ry1) (device pixels). */
  private drawIronView(g: CanvasRenderingContext2D, rx0: number, ry0: number, rx1: number, ry1: number): void {
    const img = ironImage();
    this.drawWorldImage(g, img, img.width, img.height, rx0, ry0, rx1, ry1);
  }

  /** Chunks under a rectangle of the screen (device pixels). */
  private chunkRectOf(x0: number, y0: number, x1: number, y1: number): ChunkRect {
    const s = this.tilePx() * this.dpr;
    const tx = (x: number) => (x - this.cornerX()) / s,
      ty = (y: number) => (y - this.cornerY()) / s;
    return {
      cx0: clamp(Math.floor(tx(x0) / CHUNK), 0, CHUNKS_X - 1),
      cy0: clamp(Math.floor(ty(y0) / CHUNK), 0, CHUNKS_Y - 1),
      cx1: clamp(Math.floor((tx(x1) - 1e-6) / CHUNK), 0, CHUNKS_X - 1),
      cy1: clamp(Math.floor((ty(y1) - 1e-6) / CHUNK), 0, CHUNKS_Y - 1),
    };
  }

  /** Draw the zoomed-out map for the screen rectangle (rx0, ry0)-(rx1, ry1), in device pixels. */
  private drawOverview(g: CanvasRenderingContext2D, rx0: number, ry0: number, rx1: number, ry1: number): void {
    const t0 = perfNow();
    try {
      this.drawOverviewParts(g, rx0, ry0, rx1, ry1);
    } finally {
      perfEnd('overview', t0);
    }
  }
  private drawOverviewParts(g: CanvasRenderingContext2D, rx0: number, ry0: number, rx1: number, ry1: number): void {
    const left = this.dx(0),
      top = this.dy(0),
      right = this.dx(WORLD_W),
      bottom = this.dy(WORLD_H);
    const tpx = this.tilePx() * this.dpr;
    const vr = this.chunkRectOf(rx0, ry0, rx1, ry1);
    const level = MapTileLayer.levelFor(tpx);
    const view = { x: (tx: number) => this.dx(tx), y: (ty: number) => this.dy(ty) };
    // the map: terrain and every city, as server-rendered images (one pixel per tile at the closest zoom)
    g.imageSmoothingEnabled = false;
    if (this.mapTiles.ready) this.mapTiles.draw(g, 'day', level, view, rx0, ry0, rx1, ry1);
    else this.drawWorldImage(g, this.minimap.image, this.minimap.width, this.minimap.height, rx0, ry0, rx1, ry1);
    // night: the real-time shade over the whole map, then the lights of the cities on the dark side, then the clouds
    // (real weather, shaded by the night themselves) over both
    g.imageSmoothingEnabled = !this.night.blocky;
    this.drawWorldImage(g, this.night.canvas, this.night.canvas.width, this.night.canvas.height, rx0, ry0, rx1, ry1);
    g.imageSmoothingEnabled = true;
    if (this.mapTiles.ready && rx1 > rx0 && ry1 > ry0) {
      const lc = (this.lightsLayer ??= document.createElement('canvas'));
      if (lc.width !== rx1 - rx0 || lc.height !== ry1 - ry0) {
        lc.width = rx1 - rx0;
        lc.height = ry1 - ry0;
      } else lc.getContext('2d')!.clearRect(0, 0, lc.width, lc.height);
      const lg = lc.getContext('2d')!;
      lg.setTransform(1, 0, 0, 1, -rx0, -ry0);
      lg.imageSmoothingEnabled = level > 0; // far out the lights are a glow: let it blur
      lg.globalCompositeOperation = 'source-over';
      this.mapTiles.draw(lg, 'lights', level, view, rx0, ry0, rx1, ry1);
      lg.globalCompositeOperation = 'destination-in';
      lg.imageSmoothingEnabled = !this.night.blocky;
      this.drawWorldImage(lg, this.night.mask, this.night.mask.width, this.night.mask.height, rx0, ry0, rx1, ry1);
      lg.globalCompositeOperation = 'source-over';
      lg.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = NIGHT_MAP_LIGHTS;
      g.drawImage(lc, rx0, ry0);
      g.globalAlpha = 1;
    }
    if (this.sky.cloudsShown && !this.passing) {
      const clouds = this.sky.shadedClouds(this.night.canvas, this.night.version);
      this.drawWorldImage(g, clouds, clouds.width, clouds.height, rx0, ry0, rx1, ry1);
    }
    // auroras, high over the clouds (aurora.ts)
    if (this.auroraShown()) {
      g.globalCompositeOperation = 'lighter';
      this.drawWorldImage(g, this.aurora.canvas, this.aurora.canvas.width, this.aurora.canvas.height, rx0, ry0, rx1, ry1);
      g.globalCompositeOperation = 'source-over';
    }
    g.imageSmoothingEnabled = false;
    // Venus' and Mars' map views show out here too (a city's only over its tiles)
    if (isIronMode(this.overlay.mode)) {
      g.fillStyle = DIM;
      g.fillRect(rx0, ry0, rx1 - rx0, ry1 - ry0);
      this.drawIronView(g, rx0, ry0, rx1, ry1);
    }
    if (isGroundMode(this.overlay.mode)) {
      g.fillStyle = DIM;
      g.fillRect(rx0, ry0, rx1 - rx0, ry1 - ry0);
      this.drawGroundView(g, rx0, ry0, rx1, ry1);
      const on = this.venusSurface.world();
      if (on) this.drawWorldImage(g, on, on.width, on.height, rx0, ry0, rx1, ry1);
    }
    // chunk grid at the higher overview zooms (where a plot can be had: renderTiles)
    if (this.cam.zoom >= 0.125 && !this.passing && this.state.here.def.home !== null) {
      const r = vr;
      g.strokeStyle = 'rgba(255,255,255,0.06)';
      g.lineWidth = 1;
      g.beginPath();
      for (let cx = r.cx0; cx <= r.cx1 + 1; cx++) {
        const x = this.dx(cx * CHUNK) + 0.5;
        g.moveTo(x, ry0);
        g.lineTo(x, ry1);
      }
      for (let cy = r.cy0; cy <= r.cy1 + 1; cy++) {
        const y = this.dy(cy * CHUNK) + 0.5;
        g.moveTo(rx0, y);
        g.lineTo(rx1, y);
      }
      g.stroke();
    }
    // claims
    const me = this.state.me;
    const showNames = this.cam.zoom >= 0.25 && !this.passing;
    // at the two most zoomed-out levels cities are just their own pixels: no coloured square or outline around them
    const levels = this.zoomLevels();
    const farOut = this.passing || this.cam.zoom <= (levels[1] ?? levels[0]) + 1e-9;
    const v = vr;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    // Group visible plots by city so multi-plot cities render as one shape with one name.
    const cities = new Map<string, ClaimInfo[]>();
    for (const claim of this.state.here.claims.values()) {
      if (claim.cx < v.cx0 || claim.cx > v.cx1 || claim.cy < v.cy0 || claim.cy > v.cy1) continue;
      const list = cities.get(claim.ownerId);
      if (list) list.push(claim);
      else cities.set(claim.ownerId, [claim]);
    }
    for (const plots of cities.values()) {
      const first = plots[0];
      const own = !!me && first.ownerId === me.id;
      const st = claimStyle(first, own);
      let bx0 = Infinity,
        by0 = Infinity,
        bx1 = -Infinity,
        by1 = -Infinity,
        w = 1,
        h = 1;
      // With a pixel image of the plot, tint only when fully zoomed out (a plot is then a few pixels wide and
      // the owner colour is what makes cities findable); without one (snapshot not loaded yet) fill as before.
      const tpxNow = this.tilePx() * this.dpr;
      for (const claim of plots) {
        this.drawnClaims.set(chunkKey(claim.cx, claim.cy), st);
        const x0 = this.dx(claim.cx * CHUNK),
          x1 = this.dx((claim.cx + 1) * CHUNK);
        const y0 = this.dy(claim.cy * CHUNK),
          y1 = this.dy((claim.cy + 1) * CHUNK);
        w = Math.max(1, x1 - x0);
        h = Math.max(1, y1 - y0);
        const hasImg = this.mapTiles.ready;
        // at night the owner tint fades so the city lights (drawn underneath) show through
        const alpha =
          (!hasImg ? (st.abandoned ? 0.45 : own ? 0.7 : 0.5) : farOut ? 0 : tpxNow < 0.5 ? 0.55 : tpxNow < 1 ? 0.3 : 0) *
          (1 - 0.85 * this.nightAtChunk(claim.cx, claim.cy));
        if (alpha <= 0) continue;
        g.fillStyle = withAlpha(st.color, alpha);
        g.fillRect(x0, y0, w, h);
        bx0 = Math.min(bx0, x0);
        by0 = Math.min(by0, y0);
        bx1 = Math.max(bx1, x1);
        by1 = Math.max(by1, y1);
      }
      if (w >= 6 && !farOut) {
        // outline only the outer edges of the city: white for yours, the owner's colour for everyone else
        g.strokeStyle = own ? '#ffffff' : st.abandoned ? 'rgba(255,255,255,0.5)' : withAlpha(st.color, 0.9);
        g.lineWidth = Math.max(1, Math.round((own ? 1.5 : 1) * this.dpr));
        g.setLineDash(st.abandoned ? [3, 3] : []);
        g.beginPath();
        for (const claim of plots) {
          const x0 = this.dx(claim.cx * CHUNK) + 0.5,
            x1 = this.dx((claim.cx + 1) * CHUNK) - 0.5;
          const y0 = this.dy(claim.cy * CHUNK) + 0.5,
            y1 = this.dy((claim.cy + 1) * CHUNK) - 0.5;
          if (!this.sameOwner(claim.cx, claim.cy - 1, claim.ownerId)) {
            g.moveTo(x0, y0);
            g.lineTo(x1, y0);
          }
          if (!this.sameOwner(claim.cx, claim.cy + 1, claim.ownerId)) {
            g.moveTo(x0, y1);
            g.lineTo(x1, y1);
          }
          if (!this.sameOwner(claim.cx - 1, claim.cy, claim.ownerId)) {
            g.moveTo(x0, y0);
            g.lineTo(x0, y1);
          }
          if (!this.sameOwner(claim.cx + 1, claim.cy, claim.ownerId)) {
            g.moveTo(x1, y0);
            g.lineTo(x1, y1);
          }
        }
        g.stroke();
        g.setLineDash([]);
      }
      if (showNames && w >= 48 * this.dpr) {
        // one name per city, on the plot nearest the centre of the city's visible bounding box
        const mx = (bx0 + bx1) / 2,
          my = (by0 + by1) / 2;
        let best = first,
          bd = Infinity;
        for (const claim of plots) {
          const cxp = this.dx(claim.cx * CHUNK + CHUNK / 2),
            cyp = this.dy(claim.cy * CHUNK + CHUNK / 2);
          const d = Math.hypot(cxp - mx, cyp - my);
          if (d < bd) {
            bd = d;
            best = claim;
          }
        }
        const name = claimShortLabel(best);
        const span = Math.min(bx1 - bx0, 3 * w); // allow wider text across a multi-plot city
        const fs = clamp(Math.floor(span / 9), 9 * this.dpr, 14 * this.dpr);
        g.font = `${fs}px ui-monospace, Menlo, Consolas, monospace`;
        const tw = g.measureText(name).width;
        const cxp = this.dx(best.cx * CHUNK + CHUNK / 2),
          cyp = this.dy(best.cy * CHUNK + CHUNK / 2);
        // fits inside the plot, or inside the city's horizontal extent when the row is contiguous
        const rowW = plots.filter((c) => c.cy === best.cy).length * w;
        if (tw <= Math.max(w, rowW) - 6 * this.dpr) {
          g.fillStyle = 'rgba(0,0,0,0.7)';
          g.fillText(name, cxp + 1, cyp + 1);
          g.fillStyle = st.abandoned ? '#c0c0c0' : '#ffffff';
          g.fillText(name, cxp, cyp);
        }
      }
    }
    g.strokeStyle = 'rgba(255,255,255,0.3)';
    g.lineWidth = 1;
    g.strokeRect(left + 0.5, top + 0.5, right - left - 1, bottom - top - 1);
  }

  /** Night lights: the soft glow (light bleeding into the dark around the windows), then the crisp windows. */
  private drawNightImage(g: CanvasRenderingContext2D, im: NightImage, x: number, y: number, w: number, h: number): void {
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.drawImage(im.glow, x, y, w, h);
    g.imageSmoothingEnabled = false;
    g.drawImage(im.canvas, x, y, w, h);
  }

  /** A custom building's image in the colours of the biome under its north-west tile (CustomDef.biomeArt), made
   *  once per kind and biome. */
  private biomeImage(kind: string, img: HTMLImageElement, x: number, y: number): CanvasImageSource {
    let biome = this.biomeAt(x, y),
      snow = false;
    if (kind.startsWith('farm')) {
      snow = this.farmLayer.snowAt(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
      biome = farmBiome(biome, snow);
    }
    if (!biome) return img;
    const sharp = this.detail !== null && img.src.includes(DETAIL_DIR);
    const key = `${kind}|${biome}${snow ? '|snow' : ''}${sharp ? '|32' : ''}`;
    let c = this.biomeImages.get(key);
    if (!c) {
      const t0 = perfNow();
      c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, c.width, c.height);
      // a park's lawn takes the biome's lawn; a building on bare ground ('ground') the biome's ground
      if (sharp) swapColours(data.data, this.detail!.swap(CUSTOM_BUILDINGS[kind]?.biomeArt === 'ground' ? 'other' : 'buildings', biome));
      else recolourPixels(data.data, biome * 2, CUSTOM_BUILDINGS[kind]?.biomeArt === 'ground' ? CUSTOMCENTRE : PARKBASE);
      g.putImageData(data, 0, 0);
      this.biomeImages.set(key, c);
      perfEnd('custom.biome', t0);
    }
    return c;
  }
  private readonly biomeImages = new Map<string, HTMLCanvasElement>();

  /** How dark it is (0..1) at the centre of plot (cx, cy) right now. */
  private nightAtChunk(cx: number, cy: number): number {
    const lat = 90 - (((cy + 0.5) * CHUNK) / WORLD_H) * 180,
      lon = (((cx + 0.5) * CHUNK) / WORLD_W) * 360 - 180;
    return this.night.levelAt(lat, lon);
  }

  /** Is the rocket of spaceport `b` the craft followed, drawn by itself (drawTracked)? */
  private followsPad(b: { x: number; y: number; w: number; h: number }): boolean {
    const pad = this.trackedFar ? this.track!.pad : undefined;
    return !!pad && b.x + (b.w >> 1) === pad.x && b.y + (b.h >> 1) === pad.y;
  }
  /** The rockets' images by key (rockets.ts drawRocket), loaded or not. */
  private readonly rocketImage = (key: string): HTMLImageElement | null => this.customs.ready(key);

  /** The night's shade (its alpha, night.ts) over tile (x, y) right now, before the zoomed-in city's dimming. */
  private shadeAtTile(x: number, y: number): number {
    return this.night.shadeAt(90 - ((y + 0.5) / WORLD_H) * 180, ((x + 0.5) / WORLD_W) * 360 - 180);
  }

  /** Is the sun up over tile (x, y)? */
  private sunAtTile(x: number, y: number): boolean {
    return this.night.sunUpAt(90 - (y / WORLD_H) * 180, (x / WORLD_W) * 360 - 180);
  }

  /** Lights are on or off, never half: they all switch on together when plot (cx, cy) gets dark enough. */
  private lightsOnAt(cx: number, cy: number): boolean {
    return this.nightAtChunk(cx, cy) >= LIGHTS_ON;
  }

  /** True if chunk (cx,cy) is claimed by `ownerId` (used to merge adjacent plots of one city). */
  private sameOwner(cx: number, cy: number, ownerId: string): boolean {
    return this.state.here.claimAt(cx, cy)?.ownerId === ownerId;
  }

  // ---------- presence (other players) ----------
  /** Small dark chip with coloured text; (x, y) is the chip's top-left in device pixels. Returns its width. */
  private drawChip(g: CanvasRenderingContext2D, x: number, y: number, text: string, color: string): number {
    const d = this.dpr;
    g.font = `${Math.round(11 * d)}px ui-monospace, Menlo, Consolas, monospace`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    const padX = Math.round(5 * d),
      h = Math.round(16 * d);
    const tw = Math.ceil(g.measureText(text).width);
    const w = tw + padX * 2;
    g.fillStyle = 'rgba(8,10,16,0.78)';
    g.beginPath();
    g.roundRect(x, y, w, h, Math.round(3 * d));
    g.fill();
    g.strokeStyle = withAlpha(color, 0.6);
    g.lineWidth = 1;
    g.beginPath();
    g.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, Math.round(3 * d));
    g.stroke();
    g.fillStyle = color;
    g.fillText(text, x + padX, y + h / 2 + 0.5);
    return w;
  }

  private renderPresence(g: CanvasRenderingContext2D, now: number): void {
    this.drawnPresence.length = 0;
    const markers = this.presence.markers(now);
    if (!markers.length) return;
    const W = this.canvas.width,
      H = this.canvas.height,
      d = this.dpr;
    const onScreen = (px: number, py: number, m = 0) => px >= -m && py >= -m && px < W + m && py < H + m;
    const tp = this.tilePx() * d;
    if (this.isTileMode()) {
      for (const m of markers) {
        const label = presenceLabel(m.p);
        const color = m.p.color || '#ffffff';
        if (m.hasCursor && m.cx !== undefined && m.cy !== undefined) {
          // cursor: the tile the player is hovering (same footprint as our own cursor, one tile)
          const px = this.dx(m.cx);
          const py = this.dy(m.cy);
          if (onScreen(px, py, tp)) {
            g.fillStyle = withAlpha(color, 0.25);
            g.fillRect(px, py, Math.round(tp), Math.round(tp));
            g.strokeStyle = withAlpha(color, 0.95);
            g.lineWidth = Math.max(1, Math.round(1.5 * d));
            g.strokeRect(px + 0.5, py + 0.5, Math.round(tp) - 1, Math.round(tp) - 1);
            // pointer: a small arrow with its tip on the tile's top-left corner
            const s = Math.round(7 * d);
            g.fillStyle = color;
            g.strokeStyle = 'rgba(0,0,0,0.7)';
            g.lineWidth = Math.max(1, Math.round(d));
            g.beginPath();
            g.moveTo(px, py);
            g.lineTo(px + s * 1.6, py + s * 0.6);
            g.lineTo(px + s * 0.6, py + s * 1.6);
            g.closePath();
            g.fill();
            g.stroke();
            this.drawChip(g, px + Math.round(12 * d), py - Math.round(18 * d), label, color);
            this.drawnPresence.push({ id: m.p.id, kind: 'cursor', x: px, y: py, label });
            continue;
          }
        }
        // no cursor on screen: soft dot at the player's camera centre if that is in view
        const px = this.dx(m.x);
        const py = this.dy(m.y);
        if (!onScreen(px, py)) continue;
        const r = Math.round(4 * d);
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.beginPath();
        g.arc(px, py, r + Math.round(1.5 * d), 0, Math.PI * 2);
        g.fill();
        g.fillStyle = withAlpha(color, 0.9);
        g.beginPath();
        g.arc(px, py, r, 0, Math.PI * 2);
        g.fill();
        this.drawChip(g, px + r + Math.round(4 * d), py - Math.round(8 * d), label, color);
        this.drawnPresence.push({ id: m.p.id, kind: 'dot', x: px, y: py, label });
      }
    } else {
      // Overview: just a small dot at each player's camera centre with a name chip. (No viewport
      // rectangles: they cover large areas of the map and are distracting.)
      for (const m of markers) {
        const label = presenceLabel(m.p);
        const color = m.p.color || '#ffffff';
        const cxp = this.dx(m.x),
          cyp = this.dy(m.y);
        if (!onScreen(cxp, cyp)) continue;
        const r = Math.round(3.5 * d);
        g.fillStyle = 'rgba(0,0,0,0.6)';
        g.beginPath();
        g.arc(cxp, cyp, r + Math.round(1.5 * d), 0, Math.PI * 2);
        g.fill();
        g.fillStyle = withAlpha(color, 0.95);
        g.beginPath();
        g.arc(cxp, cyp, r, 0, Math.PI * 2);
        g.fill();
        const chipY = clamp(cyp - Math.round(19 * d), Math.round(2 * d), H - Math.round(18 * d));
        const chipX = clamp(cxp + Math.round(8 * d), Math.round(2 * d), W - Math.round(60 * d));
        this.drawChip(g, chipX, chipY, label, color);
        this.drawnPresence.push({ id: m.p.id, kind: 'dot', x: cxp, y: cyp, label });
      }
    }
    if (this.presence.animating(now)) this.invalidateMoving();
  }

  /** A module of my Moon base, over its image: a lander parked on a pad (one on its way: its shadow). One that isn't
   *  running is drawn greyed and dark, its own pixels only, with a status chip on its middle: pixel art on
   *  the tiles' own pixel grid, so it scales with the map (MODULE_CHIPS). A base in standby, with no crew, is all
   *  greyed and has no chips: the corner box says why. */
  private drawModuleState(
    g: CanvasRenderingContext2D,
    m: MoonModuleInfo,
    img: HTMLImageElement | null,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    life: MoonLife,
  ): void {
    const w = x1 - x0,
      h = y1 - y0;
    if (m.id === 'pad' && m.lander) {
      if (this.state.here.world === 'mars') return;
      const lander = this.customs.ready('moon_lander');
      if (lander) {
        g.globalAlpha = m.lander === 'coming' ? 0.4 : 1;
        g.drawImage(lander, x0 + w / 4, y0 + h / 4, w / 2, h / 2);
        g.globalAlpha = 1;
      }
      return;
    }
    const def = MODULES[m.id];
    // (a fuel plant whose tanks are full stands ready, as one running; so does a workshop with nothing to make)
    if (m.state === 'running' || m.state === 'full' || m.state === 'idle' || !(def.kw || def.workers)) return;
    if (img) g.drawImage(this.dimmedImage(img), x0, y0, w, h);
    if (m.state === 'dark') {
      // nothing that makes power is linked to it: the Earth's own sign for that, the bolt, on its middle tile
      const t = this.tilePx() * this.dpr;
      drawTile(g, this.sheet, LIGHTNINGBOLT, Math.round((x0 + x1 - t) / 2), Math.round((y0 + y1 - t) / 2), t, t);
      return;
    }
    if (life.crew === 0) return;
    const chip = m.state === 'off' ? (m.on && !life.sunUp ? MODULE_CHIPS.night : MODULE_CHIPS.off) : MODULE_CHIPS[m.state];
    // one chip pixel per art pixel (a tile is 16 of them), never under 1 screen pixel
    const u = Math.max(1, Math.round((this.tilePx() * this.dpr) / 16));
    // on the building's middle, where the game puts the unpowered bolt
    const n = 11,
      cx = Math.round(x0 + w / 2 - (n * u) / 2),
      cy = Math.round(y0 + h / 2 - (n * u) / 2);
    g.fillStyle = '#0b0f17'; // the outline
    g.fillRect(cx, cy + u, n * u, (n - 2) * u);
    g.fillRect(cx + u, cy, (n - 2) * u, n * u);
    g.fillStyle = chip.fill;
    g.fillRect(cx + u, cy + u, (n - 2) * u, (n - 2) * u);
    g.fillStyle = chip.glyph;
    chip.bits.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '#') g.fillRect(cx + (i + 1) * u, cy + (j + 1) * u, u, u);
    });
  }
  /** The landers parked on the pads of `bases` (not mine: its pads draw their own), and those coming down
   *  (landings.ts); `lit`: only their flames. While one is in view, the next frame comes as soon as may be. */
  private drawLandings(g: CanvasRenderingContext2D, bases: readonly MoonBaseInfo[], landings: readonly LanderNow[], lit = false): void {
    const img = this.customs.ready('moon_lander');
    if (!img) return;
    const s = (this.tilePx() * this.dpr) / TILE_PX;
    const v = this.viewRect();
    const near = (p: { x: number; y: number }, reach: number): boolean =>
      p.x + 2 > v.x0 - reach && p.x < v.x1 + reach && p.y + 2 > v.y0 - reach && p.y < v.y1 + reach;
    g.imageSmoothingEnabled = false;
    for (const b of bases)
      if (b.id !== this.state.myMoonBase?.id)
        for (const p of b.parked ?? []) {
          if (!near(p, 0)) continue;
          const x = this.dx(p.x),
            y = this.dy(p.y);
          g.drawImage(img, x, y, this.dx(p.x + 2) - x, this.dy(p.y + 2) - y);
        }
    let seen = false;
    for (const l of landings) {
      if (!near(l, LANDING_REACH_TILES) || (this.trackedFar && l.id === this.track!.id)) continue; // (drawTracked)
      drawLanding(g, img, l, this.dx(l.x), this.dy(l.y), s, performance.now(), lit, l.id === this.track?.id);
      seen = true;
    }
    if (seen) this.invalidateMoving();
  }
  /** What goes on on Venus (venuslanders.ts), over its map views: they stay as they are, and can be told from the
   *  ground, while a spot is picked by those. */
  private drawVenus(g: CanvasRenderingContext2D): void {
    const t = performance.now(),
      tile = this.tilePx() * this.dpr,
      close = this.isTileMode(),
      s = tile / TILE_PX,
      px = Math.max(1, Math.round(this.dpr)),
      v = this.viewRect(),
      reach = (close ? 9 : 40 / this.tilePx()) + 2;
    const near = (p: TilePos): boolean => p.x > v.x0 - reach && p.x < v.x1 + reach && p.y > v.y0 - reach && p.y < v.y1 + reach;
    let moves = false;
    const { smoke } = this.venusLayer;
    if (smoke && near(smoke)) {
      drawVenusSmoke(g, this.dx(smoke.x), this.dy(smoke.y), Math.max(s, px), t, 1.5);
      moves = true;
    }
    const img = this.customs.ready(VENUS_LANDER_IMAGE),
      wreck = this.customs.ready(VENUS_WRECK_IMAGE),
      scrap = this.customs.ready(VENUS_SCRAP_IMAGE),
      size = VENUS_SQUARE * tile;
    const followed = (l: VenusLanderNow): boolean => this.track?.id === dropId(l.ownerId, l.n);
    if (img && wreck && scrap)
      for (const q of this.venusLayer.now(near, this.wall)) {
        const [x0, y0] = [this.dx(q.x), this.dy(q.y)],
          fallen = q.landers.filter((l) => !stands(l)),
          standing = q.landers.filter((l) => stands(l) && l.down > 0 && !(this.trackedFar && followed(l))); // (drawTracked)
        if (q.landers.some((l) => l.down === 0)) moves = true; // (in space still: till its turn)
        if (close) {
          const c = this.venusScrap.square(q.no, fallen, q.older, scrap);
          g.imageSmoothingEnabled = false;
          if (c) g.drawImage(c, x0, y0, this.dx(q.x + VENUS_SQUARE) - x0, this.dy(q.y + VENUS_SQUARE) - y0);
          for (const l of standing.sort((a, b) => a.y - b.y || a.x - b.x)) {
            moves = drawVenusLander(g, img, wreck, l, this.dx(l.x), this.dy(l.y), s, t, followed(l)) || moves;
            // (a click on it: the tile it stands on; the sprite is 2 tiles, its foot a little left of and under its middle)
            if (l.down >= 1) this.hits.add('tile', null, this.dx(l.x) - 7 * s, this.dy(l.y) - 14 * s, this.dx(l.x) + 25 * s, this.dy(l.y) + 18 * s, l.x, l.y);
          }
        } else {
          const { lander: l, scrap: mine } = this.venusLayer.farOut({ ...q, landers: q.landers.filter((a) => !(this.trackedFar && followed(a))) }, followed);
          if (l) {
            drawVenusLanderSmall(g, l, Math.round(this.dx(l.x + 1)), Math.round(this.dy(l.y) + tile / 2), 2 * px, t);
            if (l.down >= 1) this.hits.around('tile', null, this.dx(l.x + 1), this.dy(l.y) + tile / 2, 4 * px, l.x, l.y);
          } else if (mine) drawVenusScrapSmall(g, x0 + size / 2, y0 + size / 2, px, mine);
          moves ||= !!l && l.dead < 0;
        }
      }
    if (!this.scenic) {
      const at = this.hover;
      if (at && inWorld(at.x, at.y)) {
        const [x0, y0] = [at.x, at.y].map((v) => v - (v % VENUS_SQUARE));
        g.lineWidth = Math.max(1, Math.round(1.5 * this.dpr));
        g.strokeStyle = 'rgba(255,255,255,0.8)';
        g.strokeRect(this.dx(x0) + 0.5, this.dy(y0) + 0.5, Math.round(size) - 1, Math.round(size) - 1);
      }
      const p = this.venusSpot;
      if (p) drawVenusSpot(g, this.dx(p.x - (p.x % VENUS_SQUARE)), this.dy(p.y - (p.y % VENUS_SQUARE)), size, this.dpr);
    }
    if (moves) this.invalidateMoving();
  }
  /** Where my rover is to land on Mars, and its plot (marsmap.ts): over the night's shade, and while it is picked the
   *  night side darker again. */
  private drawMarsPick(g: CanvasRenderingContext2D): void {
    const mine = this.state.myMars ? this.marsMine : null;
    if (!mine) return;
    // (picking where to land: the night side darker, in the night grid's own blocks)
    if (mine.shade) {
      this.night.update();
      const nc = this.night.canvas;
      g.imageSmoothingEnabled = false;
      g.globalAlpha = MARS_PICK_NIGHT;
      this.drawWorldImage(g, nc, nc.width, nc.height, 0, 0, g.canvas.width, g.canvas.height);
      g.globalAlpha = 1;
    }
    drawMarsPick(g, this.roverView(), this.isTileMode(), mine);
  }
  /** My rover's goals' flags, pegs and board (marsmap.ts drawMarsMarks): after drawMarsRovers, over the night's shade. */
  private drawMarsMarks(g: CanvasRenderingContext2D): void {
    if (this.state.myMars && this.marsMine) drawMarsMarks(g, this.roverView(), this.isTileMode(), this.marsMine, this.state.marsSites);
  }
  /** The rovers on Mars, their tracks and wrecks, and my rover's goals (marsmap.ts); again when one has moved on. */
  private drawMarsRovers(g: CanvasRenderingContext2D): void {
    const { marsRovers, marsWrecks, marsShields, myMars, me } = this.state;
    if (!marsRovers.length && !marsWrecks.length && !marsShields.length && !this.marsMine) return;
    const img = this.customs.ready(MARS_ROVER.image);
    // (the server's clock as heard, eased: serverclock.ts)
    const ms = drawMars(
      g,
      this.roverView(),
      this.isTileMode(),
      Date.now() + this.state.serverOffset,
      marsRovers,
      marsWrecks,
      myMars ? this.marsMine : null,
      img,
      me?.id,
      this.customs.ready(LANDING_IMAGE),
      marsShields,
      this.customs.ready(SHIELD_IMAGE),
      this.state.marsSites,
      (n) => this.customs.ready(n),
    );
    // (one driving in view: every frame)
    if (ms <= 0) this.invalidate();
    else if (ms < Infinity && this.animated && !this.marsTimer)
      this.marsTimer = setTimeout(() => {
        this.marsTimer = null;
        this.invalidate();
      }, ms);
  }
  /** what of my own Mars base is drawn besides (marsbaseart.ts): set by the Mars panel */
  marsGhosts: BaseGhosts | null = null;
  /** the bases as last drawn: their cleared tiles given to the rocks once they change */
  private marsBasesSeen: readonly MarsBaseInfo[] | null = null;
  private readonly loader = new MarsLoader();
  private marsBaseTimer: ReturnType<typeof setTimeout> | null = null;
  /** The tiles cleared on Mars given to the rocks, as the bases' message changes: by a base's machines, or by a survey
   *  rover before there is any base (Dec 21). */
  private syncMarsCleared(): void {
    const bases = this.state.marsBases;
    if (bases === this.marsBasesSeen) return;
    this.marsBasesSeen = bases;
    const c = this.state.marsCleared,
      cleared = new Set<number>();
    for (let i = 0; i < c.length; i += 2) cleared.add(c[i + 1] * MARS_W + c[i]);
    this.marsRocks.setCleared(cleared);
  }
  /** Every dome's rooms by "x,y", as the bases' news has them. */
  private domesFrom: { bases: readonly MoonBaseInfo[]; mine: unknown; rooms: Map<string, DomeSeen> } | null = null;
  private domeAt(x: number, y: number): DomeSeen | undefined {
    const bases = this.state.marsBases,
      mine = this.state.myBase;
    if (this.domesFrom?.bases !== bases || this.domesFrom.mine !== mine) {
      const list = (this.marsBasesHere() as MarsBaseInfo[]).flatMap((b) => b.domes ?? []);
      this.domesFrom = { bases, mine, rooms: new Map(list.map((d) => [`${d.x},${d.y}`, d])) };
    }
    return this.domesFrom.rooms.get(`${x},${y}`);
  }
  /** What stands over the floor of building `b`, if it is a dome; no glass while its mayor edits it. */
  private domeOf(b: CustomBuilding): DomeLayer[] {
    const id = DOME_KINDS.get(b.kind);
    if (!id || this.state.here.world !== 'mars') return [];
    const open = this.state.domeOpen,
      mine = this.state.myBase?.domes?.some((d) => d.x === b.x && d.y === b.y);
    const edited = mine && ((open?.x === b.x && open.y === b.y) || !!roomOfTool(this.state.tool));
    const { size } = DOMES[id],
      piped = this.pipesInto(b, size, size).filter((p) => p.tile === (size - 1) / 2);
    return domeLayers(
      id,
      this.domeAt(b.x, b.y)?.rooms ?? [],
      !edited,
      piped.map((p) => p.side),
      b,
    );
  }
  /** Where pipe goes into building `b`, w x h (shared marspipe.ts). */
  private pipesInto(b: CustomBuilding, w: number, h: number): ReturnType<typeof pipePorts> {
    return pipePorts({ W: MARS_W, get: (x, y) => this.map.get(x, y) }, { x: b.x, y: b.y, w, h });
  }
  /** The ports of building `b` (custom.ts PORTS), those in `image`, where pipe goes into it; `dim`: it stands still. */
  private drawPorts(g: CanvasRenderingContext2D, b: CustomBuilding & Box, image: string, dim: boolean, x0: number, y0: number, x1: number, y1: number): void {
    const img = this.customs.ready(image),
      ports = this.pipesInto(b, b.w, b.h);
    if (!img || !ports.length) return;
    const from = dim ? this.dimmedImage(img) : img,
      px = img.naturalHeight;
    for (const p of ports) g.drawImage(from, (p.side * b.w + p.tile) * px, 0, px, px, x0, y0, x1 - x0, y1 - y0);
  }
  private drawDome(g: CanvasRenderingContext2D, b: CustomBuilding): void {
    for (const l of this.domeOf(b)) {
      const img = this.customs.ready(l.image);
      if (!img) continue;
      const x = this.dx(b.x + l.x),
        y = this.dy(b.y + l.y);
      g.drawImage(img, x, y, this.dx(b.x + l.x + l.w) - x, this.dy(b.y + l.y + l.h) - y);
    }
  }
  /** The track through the tiles of what makes steel. */
  private drawDockTrack(g: CanvasRenderingContext2D, b: CustomBuilding & Box): void {
    const img = this.isTileMode() ? this.customs.ready(MARS_TRACK) : null,
      h = hallOf(b.kind);
    const f = h && trackFrame(h.flat ? HRAIL : VRAIL);
    if (!img || !h || !f) return;
    for (let i = 0; i < (h.flat ? b.w : b.h); i++) {
      const x = b.x + (h.flat ? i : h.at),
        y = b.y + (h.flat ? h.at : i),
        px = this.dx(x),
        py = this.dy(y);
      g.drawImage(img, f.x * TILE_PX, f.y * TILE_PX, TILE_PX, TILE_PX, px, py, this.dx(x + 1) - px, this.dy(y + 1) - py);
    }
  }
  /** A Mars freight station's picture, `im`, or that of what makes steel (frame `f.i` of `f.n` side by side): it stands out
   *  past its tiles. */
  private drawStation(g: CanvasRenderingContext2D, b: Pick<CustomBuilding, 'kind' | 'x' | 'y'>, im: CanvasImageSource, f?: { n: number; i: number }): void {
    const p = stationPicture(b.kind, b.x, b.y),
      x = this.dx(p.x),
      y = this.dy(p.y);
    const w = this.dx(p.x + p.w) - x,
      h = this.dy(p.y + p.h) - y;
    if (!f) return void g.drawImage(im, x, y, w, h);
    const { width, height } = im as HTMLImageElement;
    g.drawImage(im, (f.i * width) / f.n, 0, width / f.n, height, x, y, w, h);
  }
  /** The freight cars in sight as last drawn, for their lights: `cut`, what shows of one half in a station (device px);
   *  `behind`, the stations drawn over it. */
  private freightSeen: { c: CarNow; cut?: [number, number, number, number][]; behind: CustomBuilding[] }[] = [];
  /** The bases' freight trains in view, among what stands there (marsstation.ts); ms till the next frame. */
  private standFreight(
    g: CanvasRenderingContext2D,
    bases: readonly MoonBaseInfo[],
    stopped: ReadonlySet<string> | null,
    v: { x0: number; y0: number; x1: number; y1: number },
    standing: Item[],
    stations: readonly { b: CustomBuilding & Box; i: number }[],
  ): number {
    this.freightSeen = [];
    const lines = (bases as readonly MarsBaseInfo[]).flatMap((b) => b.freight ?? []);
    const img = lines.length && this.isTileMode() ? this.customs.ready(MARS_TRAIN) : null;
    if (!img) return Infinity;
    const to = (tx: number, ty: number): { x: number; y: number } | null =>
      tx < v.x0 - 1 || tx > v.x1 + 1 || ty < v.y0 - 1 || ty > v.y1 + 1 ? null : { x: this.dx(tx), y: this.dy(ty) };
    const tile = this.tilePx() * this.dpr,
      k = tile / TILE_PX;
    let next = Infinity;
    for (const cars of freightCars(lines, Date.now() + this.state.serverOffset, stopped, to)) {
      // (each a pixel of the track at a time; all in a station: a look now and then)
      next = Math.min(next, 250);
      let after: number | undefined;
      for (const c of cars) {
        const at = stations.map((s) => ({ ...s, in: carIn(c, s.b) })).find((s) => s.in);
        if (at?.in === 'hidden') continue;
        next = Math.min(next, Math.max(33, Math.floor(1000 / tile)));
        const cut = at?.in === 'front' ? cutAtDoor(at.b, c.px, c.py, k, { dx: (x) => this.dx(x), dy: (y) => this.dy(y) }) : undefined;
        const box = carBox(c);
        this.freightSeen.push({
          c,
          ...(cut ? { cut } : {}),
          behind: stations.filter((s) => (s.i === at?.i ? at.in === 'back' : infront(s.b, box))).map((s) => s.b),
        });
        standing.push({
          box,
          ...(at?.in === 'front' ? { over: at.i } : at ? { under: at.i } : after !== undefined ? { over: after } : {}),
          draw: () => {
            this.drawCar(g, img, c, c.pic, k, cut);
            this.hits.around('thing', 'freightTrain', c.px, c.py, tile / 2, Math.floor(c.x), Math.floor(c.y));
          },
        });
        after = standing.length - 1;
      }
    }
    return this.animated ? next : Infinity;
  }
  /** A freight car (row `row` of its sheet), or what shows of it (`cut`). */
  private drawCar(
    g: CanvasRenderingContext2D,
    img: CanvasImageSource,
    c: CarNow,
    row: number,
    k: number,
    cut?: readonly [number, number, number, number][],
  ): void {
    const w = Math.round(CAR * k);
    if (cut) {
      g.save();
      g.beginPath();
      for (const q of cut) g.rect(...q);
      g.clip();
    }
    g.drawImage(img, c.frame * CAR, row * CAR, CAR, CAR, Math.round(c.px - w / 2), Math.round(c.py - w / 2), w, w);
    if (cut) g.restore();
  }
  /** The freight trains' lights, over the night's shade: but for what a station covers. */
  private drawFreightLights(g: CanvasRenderingContext2D): void {
    const img = this.freightSeen.length ? this.customs.ready(MARS_TRAIN_LIGHTS) : null;
    if (!img) return;
    const k = (this.tilePx() * this.dpr) / TILE_PX;
    for (const { c, cut, behind } of this.freightSeen) {
      if (c.lights === null || !this.lightsOnAt(Math.floor(c.x / CHUNK), Math.floor(c.y / CHUNK))) continue;
      if (!behind.length) {
        this.drawCar(g, img, c, c.lights, k, cut);
        continue;
      }
      const s = (this.carLights ??= document.createElement('canvas'));
      s.width = s.height = CAR;
      const l = s.getContext('2d')!;
      l.imageSmoothingEnabled = false;
      l.drawImage(img, c.frame * CAR, c.lights * CAR, CAR, CAR, 0, 0, CAR, CAR);
      l.globalCompositeOperation = 'destination-out';
      for (const b of behind) {
        const pic = this.customs.ready(b.kind),
          p = stationPicture(b.kind, b.x, b.y);
        if (pic) l.drawImage(pic, Math.round((p.x - c.x) * TILE_PX + CAR / 2), Math.round((p.y - c.y) * TILE_PX + CAR / 2));
      }
      this.drawCar(g, s, { ...c, frame: 0 }, 0, k, cut);
    }
  }
  private carLights: HTMLCanvasElement | null = null;
  /** Mars' own track (drawn as `frameId`) and pipe on tile `v`; null: none, or not loaded yet. */
  private marsLines(v: number, frameId: number): { img: HTMLImageElement; x: number; y: number }[] | null {
    if (!(isRail(v) || isPipe(v)) || this.state.here.world !== 'mars') return null;
    const out: { img: HTMLImageElement; x: number; y: number }[] = [];
    for (const [at, name] of [
      [isRail(v) ? trackFrame(frameId) : null, MARS_TRACK],
      [pipeFrame(v), MARS_PIPE],
    ] as const) {
      const img = at && this.customs.ready(name);
      if (img) out.push({ img, ...at });
    }
    return out.length ? out : null;
  }

  /** The Mars bases (marsbaseart.ts): under the machines; again while a lander comes down. */
  private drawMarsBases(g: CanvasRenderingContext2D): void {
    const bases = this.marsBasesDrawn();
    if (this.isTileMode()) drawMarsPlots(g, this.roverView(), bases, this.state.me?.id ?? null, this.dpr, this.overlayInset);
    let ms = drawMarsBases(
      g,
      this.roverView(),
      this.isTileMode(),
      Date.now() + this.state.serverOffset,
      bases,
      (n) => this.customs.ready(n),
      this.marsGhosts,
      this.state.me?.id,
      this.marsPlans(),
    );
    // (my workshop's loader, on its way to what it builds)
    const mine = this.state.myBase ?? null;
    if (this.isTileMode() && this.animated)
      ms = Math.min(
        ms,
        this.loader.draw(
          g,
          this.roverView(),
          Date.now(),
          mine,
          bases,
          (x, y) => !!this.customs.at(x, y) || !!planAt(mine?.plans, x, y) || groundAt(this.marsHeights, x, y) !== AHEAD.clear,
          this.customs.ready(LOADER_IMAGE),
        ),
      );
    if (ms <= 0) this.invalidate();
    else if (ms < Infinity && this.animated && !this.marsBaseTimer)
      this.marsBaseTimer = setTimeout(() => {
        this.marsBaseTimer = null;
        this.invalidate();
      }, ms);
  }
  /** The bases on Mars, without the lander lifting off that is followed out to space (drawTracked has it). */
  private marsBasesDrawn(): readonly MarsBaseInfo[] {
    const t = this.track,
      up = this.trackedFar && t!.look === 'marsup' ? spotOn(this.flights().list.find((f) => f.id === t!.id)?.from, 'mars') : undefined;
    if (!up) return this.state.marsBases;
    return this.state.marsBases.map((b) => (b.leaving ? { ...b, leaving: b.leaving.filter((q) => q.x !== up.x || q.y !== up.y) } : b));
  }
  /** What of the landers on Mars shines (marsbaseart.ts drawMarsLit): over the night's shade. */
  private drawMarsLit(g: CanvasRenderingContext2D): void {
    if (drawMarsLit(g, this.roverView(), this.isTileMode(), Date.now() + this.state.serverOffset, this.marsBasesDrawn(), this.state.marsWrecks) <= 0)
      this.invalidate();
  }
  /** My blueprints on Mars (only mine: no one else sees them), each lit while a rover of mine holding a crate for it
   *  faces it. */
  private marsPlans(): PlanGhost[] {
    const plans = this.state.myBase?.plans;
    if (!plans?.length) return [];
    const me = this.state.me?.id;
    const ahead = this.state.marsRovers.flatMap((r) => (r.ownerId === me && r.carry ? [{ id: r.carry, x: r.x + DX[r.dir], y: r.y + DY[r.dir] }] : []));
    return plans.map((q) => ({
      id: q.id,
      image: isLineId(q.id)
        ? ''
        : isRoomId(q.id)
          ? roomImage(q.id, q.x)
          : q.side
            ? stationKind(q.side)
            : artOf(MARS_BASE.kinds[q.id] ?? moduleKind(q.id), 'mars'),
      ...(q.shop ? { done: (q.done ?? 0) / shopTonnes(q.id, MARS_BASE) } : {}),
      x: q.x,
      y: q.y,
      ...(q.side ? { side: q.side } : {}),
      lit: ahead.some((a) => a.id === q.id && planAt([q], a.x, a.y)),
    }));
  }
  /** The Moon's bases as this page knows them: my own from its fresher message. */
  moonRoverBases(): MoonBaseInfo[] {
    const mine = this.state.myMoonBase;
    const all = this.state.moonBases;
    if (!mine) return all;
    return all.some((b) => b.id === mine.id) ? all.map((b) => (b.id === mine.id ? mine : b)) : [...all, mine];
  }
  /** The Moon's modules standing still (MoonBaseInfo.stopped), "x,y": every base's, mine from its own message. Kept
   *  till either news changes. */
  private stoppedModules(list: readonly MoonBaseInfo[] = this.moonRoverBases()): ReadonlySet<string> {
    const onMars = this.state.here.world === 'mars';
    const bases = onMars ? this.state.marsBases : this.state.moonBases,
      mine = onMars ? this.state.myBase : this.state.myMoonBase,
      was = this.stoppedFrom;
    if (was?.bases === bases && was.mine === mine) return was.set;
    const set = new Set(list.flatMap((b) => (b.stopped ?? []).map(([x, y]) => `${x},${y}`)));
    this.stoppedFrom = { bases, mine, set };
    return set;
  }
  private stoppedFrom: { bases: readonly MoonBaseInfo[]; mine: MyMoonBase | null | undefined; set: ReadonlySet<string> } | null = null;
  /** The Mars bases as this page knows them: my own from its fresher message. */
  private marsBasesHere(): MoonBaseInfo[] {
    const mine = this.state.myBase;
    const all = this.state.marsBases;
    if (!mine) return all;
    return all.some((b) => b.id === mine.id) ? all.map((b) => (b.id === mine.id ? mine : b)) : [...all, mine];
  }
  /** What lies or stands on tile (x, y), `v`, besides the tile and its building (things.ts). */
  thingAt(x: number, y: number, v: number): Thing | null {
    const { state } = this,
      { world } = state.here;
    if (world === 'mars')
      return marsThing(
        {
          wrecks: state.marsWrecks,
          shields: state.marsShields,
          bases: this.marsBasesHere() as MarsBaseInfo[],
          mine: state.myMars ? this.marsMine : null,
          heights: this.marsHeights,
        },
        x,
        y,
        v,
        Date.now() + state.serverOffset,
      );
    if (world === 'venus') {
      const l = this.venusLayer.at(x, y);
      return l ? { name: copy.venusMissions.map.lander(l.cityName, l.n) } : null;
    }
    return world === 'moon' ? moonThing(this.moonRoverBases(), x, y) : null;
  }
  private roverView(): RoverView {
    const v = this.viewRect();
    return { ...v, dx: (tx) => this.dx(tx), dy: (ty) => this.dy(ty), tile: this.tilePx() * this.dpr, hits: this.hits };
  }
  /** The rovers (rovers.ts) and the crew cleaning solar arrays (cleaner.ts), and the next frame while one moves in view: when it has moved an art pixel on. */
  private drawRovers(g: CanvasRenderingContext2D, bases: readonly MoonBaseInfo[], mars = false): void {
    this.rovers.prune(bases);
    const now = Date.now() + this.state.serverOffset;
    // (a garage that isn't running: its parked rover greyed with it; nobody comes out of a habitat that isn't)
    const off = this.stoppedModules(bases);
    const dim = (x: number, y: number): CanvasImageSource | null => {
      const img = this.customs.ready(ROVER_IMAGE);
      return img && off.has(`${x},${y}`) ? this.dimmedImage(img) : null;
    };
    const v = this.roverView();
    // (dust over the helium 3 mines at work)
    const digging: CustomBuilding[] = [];
    if (this.animated && v.tile >= MINE_DUST_MIN_TILE) for (const m of this.customs.ofKind('moon_he3mine')) if (!off.has(`${m.x},${m.y}`)) digging.push(m);
    // (Mars: no walks to shelter drawn yet, its storms aren't the Moon's)
    const walks = mars ? { next: Infinity, begins: Infinity } : this.shelters.draw(g, bases, v, now, off, this.moonStorms);
    const ms = Math.min(this.rovers.drawRovers(g, bases, v, now, dim), this.cleaners.draw(g, bases, v, now, off), drawMineDust(g, digging, v, now), walks.next);
    // (the next walks to shelter, or back, begin: drawn from then on)
    const at = now + walks.begins;
    if (walks.begins < Infinity && this.animated && this.shelterTimer?.at !== at) {
      if (this.shelterTimer) clearTimeout(this.shelterTimer.timer);
      this.shelterTimer = {
        at,
        timer: setTimeout(
          () => {
            this.shelterTimer = null;
            this.invalidate();
          },
          Math.min(walks.begins + 50, 2 ** 31 - 1),
        ),
      };
    }
    if (ms < Infinity && this.animated && !this.roverTimer)
      this.roverTimer = setTimeout(
        () => {
          this.roverTimer = null;
          this.invalidate();
        },
        Math.max(MOVING_FRAME_MS, ms),
      );
  }
  /** A module's image greyed and darkened, its transparent pixels kept (cached). */
  private dimmedImage(img: HTMLImageElement): CanvasImageSource {
    let c = this.dimmedImages.get(img);
    if (!c) {
      c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const cg = c.getContext('2d', { willReadFrequently: true })!;
      cg.drawImage(img, 0, 0);
      const data = cg.getImageData(0, 0, c.width, c.height);
      const px = data.data;
      for (let i = 0; i < px.length; i += 4) {
        const lum = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
        // mostly grey, a touch of its colour, at half the light, with the night's blue in the shadows
        px[i] = lum * 0.42 + px[i] * 0.08 + 6;
        px[i + 1] = lum * 0.42 + px[i + 1] * 0.08 + 8;
        px[i + 2] = lum * 0.46 + px[i + 2] * 0.08 + 16;
      }
      cg.putImageData(data, 0, 0);
      this.dimmedImages.set(img, c);
    }
    return c;
  }
  private readonly dimmedImages = new Map<HTMLImageElement, HTMLCanvasElement>();

  // ---------- chunk canvases ----------
  private shouldBolt(v: number, own: boolean): boolean {
    return own && (v & ZONEBIT) !== 0 && (v & PWRBIT) === 0;
  }

  /** The look of tile `idx` (biome, ice, border: looks.ts), from the chunk's landscape, with the snow lying on it. */
  private lookOf(cc: ChunkCanvas, terrain: Uint8Array, idx: number, kind: number): number {
    const look = lookIn(terrain, RING_W, ringIndex(idx % CHUNK, Math.floor(idx / CHUNK), CHUNK), kind);
    if (cc.farmed && !cc.snow) return farmLook(look);
    return cc.snow?.[idx] ? snowyLook(look) : look; // snow lying (real weather): the tile in the snowy biome's art
  }
  /** Tile `idx` was drawn with a stand-in for its look. */
  private waitFor(cc: ChunkCanvas, look: number, idx: number): void {
    const w = (cc.waiting ??= new Map());
    const list = w.get(look);
    if (list) list.push(idx);
    else w.set(look, [idx]);
  }

  /** Blit sprite `frameId` (plus the power-bolt overlay for tile value `v`) at chunk index `idx`. (putTile: the same.) */
  private drawFrame(cc: ChunkCanvas, v: number, idx: number, frameId: number, own: boolean): void {
    const r = cc.res,
      tx = (idx % CHUNK) * r,
      ty = Math.floor(idx / CHUNK) * r;
    // the tile in its look; the plain sheet without a landscape. A custom building's tiles show the bare ground of
    // their biome: its image is drawn on top, and where the image is transparent (the Christmas tree's grounds) the
    // local sand, grass or snow shows through.
    const lines = this.marsLines(v, frameId);
    // (Mars' ground, the power line they cross, then the track and the pipe)
    if (lines) frameId = v = underLine(v);
    const custom = isCustomTile(v),
      farm = hasFarmArt(v),
      kind = custom || farm ? DIRT : frameId;
    const terrain = this.skins ? this.map.terrain.get(cc.key) : undefined;
    if (r === DETAIL_PX) {
      const { cx, cy } = parseChunkKey(cc.key),
        look = terrain ? this.lookOf(cc, terrain, idx, custom || farm ? DIRT : v & LOMASK) : skinLook(Biome.Temperate, false);
      this.detail?.draw(cc.g, look, artKind(kind), this.mapGet, cx * CHUNK + (idx % CHUNK), cy * CHUNK + Math.floor(idx / CHUNK), tx, ty);
    } else if (terrain) {
      const look = this.lookOf(cc, terrain, idx, custom || farm ? DIRT : v & LOMASK);
      if (!this.skins!.draw(cc.g, look, artKind(kind), tx, ty, r, r)) this.waitFor(cc, look, idx);
    } else drawTile(cc.g, this.sheet, artKind(kind), tx, ty, r, r);
    if (farm || (cc.farm && isRoad(v))) {
      const { cx, cy } = parseChunkKey(cc.key),
        x = cx * CHUNK + (idx % CHUNK),
        y = cy * CHUNK + Math.floor(idx / CHUNK);
      this.farmLayer.drawOn(
        cc.g,
        this.mapGet,
        v,
        x,
        y,
        isFieldTile(v) ? this.biomeAt((cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK) : this.biomeAt(x, y),
        !!cc.snow?.[idx],
        tx,
        ty,
        r,
      );
    }
    // (a custom building's bolt is the custom layer's, which knows the ones that need no power: a Moon module's
    // see-through art would show this one)
    if (lines) for (const l of lines) cc.g.drawImage(l.img, l.x * 16, l.y * 16, 16, 16, tx, ty, r, r);
    if (!custom && this.shouldBolt(v, own)) drawTile(cc.g, this.sheet, LIGHTNINGBOLT, tx, ty, r, r);
  }

  /** What drawFrame draws, into the pixels `out` (`stride` a row) at place `o`; false: not to be had, draw it. */
  private putTile(
    cc: ChunkCanvas,
    terrain: Uint8Array | undefined,
    v: number,
    idx: number,
    frameId: number,
    own: boolean,
    out: Uint32Array,
    o: number,
    stride: number,
  ): boolean {
    if (this.marsLines(v, frameId) || hasFarmArt(v) || (cc.farm && isRoad(v))) return false;
    const custom = isCustomTile(v),
      kind = artKind(custom ? DIRT : frameId);
    if (terrain) {
      const look = this.lookOf(cc, terrain, idx, custom ? DIRT : v & LOMASK);
      const put = this.skins!.put(out, o, stride, look, kind, cc.res);
      if (put === PUT_NOT) return false;
      if (put !== PUT_DONE) this.waitFor(cc, look, idx);
    } else if (!plainPixels(this.sheet).put(out, o, stride, kind < this.sheet.count ? kind : 0, cc.res)) return false;
    return custom || !this.shouldBolt(v, own) || plainPixels(this.sheet).put(out, o, stride, LIGHTNINGBOLT, cc.res);
  }

  /** The picture of the stored tile `v` at `idx`, world tile (x, y) (its first frame); what else the chunk keeps of it
   *  is set. */
  private frameFor(
    cc: ChunkCanvas,
    v: number,
    idx: number,
    x: number,
    y: number,
    get: (x: number, y: number) => number | undefined,
    fireLevel: number | null,
  ): number {
    const was = cc.ring[idx],
      cls = (cc.ring[idx] = v & ZONEBIT ? 0 : JOIN_CLASS[v & LOMASK]); // (a zone's middle is part of neither)
    // part of a roundabout (roundabout.ts): its piece of the roundabout, still (no traffic drawn on it); or of diagonal
    // track (raildiagonal.ts)
    const ra = cls ? joinedTile(get, x, y, cls) : null;
    if (ra !== null) cc.round.set(idx, ra);
    else if (was) cc.round.delete(idx);
    // (a fire station: as its city's Venus landers have built it up)
    let station: number | null = null;
    if (isFireStationTile(v)) station = cc.stations.put(idx, v, fireLevel ?? this.fireLevelAt(Math.floor(x / CHUNK), Math.floor(y / CHUNK)));
    else cc.stations.drop(idx);
    if ((v & LOMASK) === OFFSHORE) cc.rotors.add(idx);
    else if (cc.rotors.size) cc.rotors.delete(idx);
    if (ra === null && isAnimatedTile(v)) {
      cc.anim.add(idx);
      cc.frame.set(idx, v & LOMASK);
    } else if (cc.anim.size) {
      cc.anim.delete(idx);
      cc.frame.delete(idx);
    }
    return ra ?? station ?? v & LOMASK;
  }

  /** Draw the stored tile at `idx` (first frame) and re-evaluate its animation membership. */
  private drawTileAt(cc: ChunkCanvas, tiles: Uint32Array, idx: number, own: boolean): void {
    const v = tiles[idx],
      { cx, cy } = parseChunkKey(cc.key);
    this.drawFrame(cc, v, idx, this.frameFor(cc, v, idx, cx * CHUNK + (idx % CHUNK), cy * CHUNK + Math.floor(idx / CHUNK), this.mapGet, null), own);
  }

  /** The fire level of the city that owns plot (cx, cy). */
  private fireLevelAt(cx: number, cy: number): number {
    return this.state.here.claimAt(cx, cy)?.fireLevel ?? 0;
  }
  /** The fire levels of the cities that have one, by their mayor's id (from their plots; null: to be read again). */
  private levels: Map<string, number> | null = null;
  private fireLevels(): Map<string, number> {
    if (!this.levels) {
      this.levels = new Map();
      for (const c of this.state.here.claims.values()) if (c.fireLevel) this.levels.set(c.ownerId, c.fireLevel);
    }
    return this.levels;
  }
  /** A plot's fire stations have another look now. */
  private redrawStations(cc: ChunkCanvas, cx: number, cy: number): void {
    const tiles = this.map.getChunk(cx, cy);
    if (!tiles) return;
    const own = this.state.here.ownsChunk(cx, cy);
    for (const idx of [...cc.stations.at]) this.drawTileAt(cc, tiles, idx, own);
    this.nightLights?.markDirty(cc.key);
  }

  /** Draw the plots on the screen (`r`) that aren't yet, or are to be drawn anew, for as long as a frame has time, and
   *  then those about to come into view (chunkbuild.ts). */
  private buildChunks(r: ChunkRect, now: number): void {
    const res = this.detailed ? DETAIL_PX : chunkRes(this.tilePx() * this.dpr);
    const { moving } = this.heading;
    this.heading.frame(this.cam.x, this.cam.y, this.cam.zoom, now);
    const t0 = performance.now();
    const step = (w: Wanted): boolean => this.buildStep(w, res);
    const draw = (want: Wanted[], ms: number): number =>
      buildUntil(buildOrder(want, this.cam.x / CHUNK, this.cam.y / CHUNK, this.building?.cc.key), step, this.animated ? t0 + ms : Infinity);
    const want: Wanted[] = [];
    this.forVisibleChunks(r, (cx, cy) => this.wantChunk(cx, cy, res, want));
    if (want.length) {
      this.pendingBuilds = draw(want, moving || this.heading.moving ? BUILD_MS : BUILD_STILL_MS);
      return;
    }
    this.pendingBuilds = 0;
    const by = this.heading.ahead();
    if (!this.animated || (!by.x && !by.y)) return;
    const s = this.tilePx() * this.dpr,
      a = this.chunkRectOf(by.x * s, by.y * s, this.canvas.width + by.x * s, this.canvas.height + by.y * s);
    for (let cy = a.cy0; cy <= a.cy1; cy++)
      for (let cx = a.cx0; cx <= a.cx1; cx++) if (cx < r.cx0 || cx > r.cx1 || cy < r.cy0 || cy > r.cy1) this.wantChunk(cx, cy, res, want);
    if (want.length) draw(want, AHEAD_MS);
  }

  /** Add plot (cx, cy) to `want` when it is here but not drawn, not as sharp as this zoom takes, or out of date. */
  private wantChunk(cx: number, cy: number, res: number, want: Wanted[]): void {
    const key = chunkKey(cx, cy),
      cc = this.chunkCanvases.get(key);
    if (cc && !cc.stale && cc.res >= res && (cc.res === DETAIL_PX) === (res === DETAIL_PX)) {
      if (cc.snowVer === this.sky.snowVersion) return;
      // (a new hour's weather, and mostly the same snow)
      if (sameSnow(cc.snow, this.snowOn(cx, cy))) {
        cc.snowVer = this.sky.snowVersion;
        return;
      }
      cc.stale = true;
    }
    const tiles = this.map.getChunk(cx, cy);
    if (tiles) want.push({ key, cx, cy, tiles, stands: !!cc });
  }

  /** Per tile of plot (cx, cy): does snow lie there (real weather); null: nowhere. */
  private snowOn(cx: number, cy: number): Uint8Array | null {
    // (a farm's land has the farm's own seasons, not the real weather)
    if (this.isFarm(cx, cy)) return this.farmLayer.snowAt(cx, cy) ? ALL_SNOW : null;
    if (!this.sky.ready) return null;
    const t0 = perfNow();
    const snow = new Uint8Array(CHUNK * CHUNK);
    let any = false;
    for (let i = 0; i < CHUNK * CHUNK; i++)
      if (this.sky.isSnowy(cx * CHUNK + (i % CHUNK) + 0.5, cy * CHUNK + Math.floor(i / CHUNK) + 0.5)) {
        snow[i] = 1;
        any = true;
      }
    perfEnd('build.snow', t0);
    return any ? snow : null;
  }

  /** Draw the next rows of tiles of a plot; true: it is done, and on the map from now on. */
  private buildStep(w: Wanted, res: number): boolean {
    const t0 = perfNow();
    let b = this.building;
    if (!b || b.cc.key !== w.key || b.cc.res !== res || b.tiles !== w.tiles || b.cc.snowVer !== this.sky.snowVersion) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = CHUNK * res;
      const g = canvas.getContext('2d', { alpha: false })!;
      g.imageSmoothingEnabled = false;
      const cc: ChunkCanvas = {
        key: w.key,
        canvas,
        g,
        lastUse: this.frame,
        anim: new Set(),
        frame: new Map(),
        rotors: new Set(),
        stations: new StationTiles(),
        res,
        waiting: null,
        snow: this.snowOn(w.cx, w.cy),
        snowVer: this.sky.snowVersion,
        ring: new Uint8Array(CHUNK * CHUNK),
        round: new Map(),
        farm: nearPlots(w.cx, w.cy).some(([x, y]) => this.isFarm(x, y)),
        farmed: this.isFarm(w.cx, w.cy),
        stale: false,
      };
      b = this.building = { cc, cx: w.cx, cy: w.cy, tiles: w.tiles, row: 0 };
    }
    const { cc, tiles } = b,
      N = CHUNK * res;
    const sharp = res === DETAIL_PX; // (all of it by drawFrame)
    if (!sharp && this.band?.width !== N) this.band = new ImageData(N, BAND * res);
    const out = sharp ? null : new Uint32Array(this.band!.data.buffer);
    const own = this.state.here.ownsChunk(b.cx, b.cy),
      level = this.fireLevelAt(b.cx, b.cy),
      terrain = this.skins ? this.map.terrain.get(w.key) : undefined;
    const x0 = b.cx * CHUNK,
      y0 = b.cy * CHUNK;
    // (most looks at the map are at this plot's own tiles)
    const get = (x: number, y: number): number | undefined =>
      x >= x0 && y >= y0 && x < x0 + CHUNK && y < y0 + CHUNK ? tiles[(y - y0) * CHUNK + x - x0] : this.map.get(x, y);
    const drawn: number[] = []; // (index, picture): no pixels to be had
    for (let ty = 0, idx = b.row * CHUNK; ty < BAND; ty++)
      for (let tx = 0; tx < CHUNK; tx++, idx++) {
        const v = tiles[idx],
          f = this.frameFor(cc, v, idx, x0 + tx, y0 + b.row + ty, get, level);
        if (!out || !this.putTile(cc, terrain, v, idx, f, own, out, ty * res * N + tx * res, N)) drawn.push(idx, f);
      }
    if (out) cc.g.putImageData(this.band!, 0, b.row * res);
    for (let i = 0; i < drawn.length; i += 2) this.drawFrame(cc, tiles[drawn[i]], drawn[i], drawn[i + 1], own);
    b.row += BAND;
    const done = b.row >= CHUNK;
    if (done) {
      cc.lastUse = this.frame;
      this.chunkCanvases.set(w.key, cc);
      this.building = null;
    }
    perfEnd(`build${res}`, t0);
    return done;
  }
  /** the pixels of the rows being drawn */
  private band: ImageData | null = null;

  /** Draw a plot anew when it is on the screen next; what there is of it stands in meanwhile. */
  private redraw(key: string): void {
    const cc = this.chunkCanvases.get(key);
    if (cc) cc.stale = true;
    if (this.building?.cc.key === key) this.building = null;
  }

  /** The pictures of a plot that tile `idx` is drawn on: the one on the map, the one being drawn if it has got there. */
  private drawnOn(key: string, idx: number): ChunkCanvas[] {
    const out: ChunkCanvas[] = [];
    const cc = this.chunkCanvases.get(key),
      b = this.building;
    if (cc) out.push(cc);
    if (b?.cc.key === key && idx < b.row * CHUNK) out.push(b.cc);
    return out;
  }

  private processDirty(): void {
    if (this.map.dirty.size === 0) return;
    const t0 = perfNow();
    const dirty = this.map.takeDirty(),
      farmed: number[] = [];
    for (const [key, idxs] of dirty) {
      this.nightLights?.markDirty(key);
      if (!this.chunkCanvases.has(key) && this.building?.cc.key !== key) continue;
      const { cx, cy } = parseChunkKey(key);
      const tiles = this.map.getChunk(cx, cy);
      if (!tiles || idxs[0] === DIRTY_ALL) {
        this.redraw(key);
        if (!tiles) this.chunkCanvases.delete(key);
        continue;
      }
      const own = this.state.here.ownsChunk(cx, cy);
      for (const idx of idxs)
        for (const cc of this.drawnOn(key, idx)) {
          const was = cc.ring[idx];
          this.drawTileAt(cc, tiles, idx, own);
          if (cc.farm || cc.res === DETAIL_PX) farmed.push(cx * CHUNK + (idx % CHUNK), cy * CHUNK + Math.floor(idx / CHUNK));
          // a road came or went (traffic doesn't count): roundabouts and diagonal track round it may have too
          if (cc.ring[idx] !== was) this.redrawAround(cx * CHUNK + (idx % CHUNK), cy * CHUNK + Math.floor(idx / CHUNK), ROUNDABOUT_REACH, ROUNDABOUT_REACH);
        }
    }
    if (farmed.length) this.redrawFarmed(farmed);
    perfEnd('dirty', t0);
  }
  /** Tiles on or beside a farm changed (x, y, ...): the fields', ruts' and tracks' edges round them may have
   *  too (and the woods', drawn sharp). */
  private redrawFarmed(at: number[]): void {
    const done = new Set<number>();
    for (let i = 0; i < at.length; i += 2)
      for (let y = at[i + 1] - 1; y <= at[i + 1] + 1; y++)
        for (let x = at[i] - 1; x <= at[i] + 1; x++) {
          const v = this.map.get(x, y);
          if (v === undefined || (!hasFarmArt(v) && !isRoad(v) && !(this.detail && isWoods(v))) || done.has(y * WORLD_W + x)) continue;
          done.add(y * WORLD_W + x);
          const cx = Math.floor(x / CHUNK),
            cy = Math.floor(y / CHUNK),
            tiles = this.map.getChunk(cx, cy),
            idx = (y - cy * CHUNK) * CHUNK + x - cx * CHUNK;
          if (tiles) for (const cc of this.drawnOn(chunkKey(cx, cy), idx)) this.drawTileAt(cc, tiles, idx, this.state.here.ownsChunk(cx, cy));
        }
  }

  // ---------- farms (farmart.ts) ----------
  readonly farmLayer = new FarmLayer();
  /** the land's pictures for a farmer, twice as sharp (detail.ts); null: a city's view, which never asks for them */
  private detail: Detail | null = null;
  /** Drawn at 32 px a tile now? (only where the screen has as many) */
  private get detailed(): boolean {
    return this.detail !== null && this.detail.ready && this.isTileMode() && this.tilePx() * this.dpr >= DETAIL_PX - 1e-6;
  }
  private setDetail(on: boolean): void {
    if (on === (this.detail !== null)) return;
    this.detail = on
      ? new Detail(() => {
          this.farmLayer.setDetail({ dir: DETAIL_DIR, px: DETAIL_PX, vehicle: 2.25, oddTrack: true, swap: (part, biome) => this.detail!.swap(part, biome) });
          this.invalidate();
        })
      : null;
    if (on) return;
    this.farmLayer.setDetail(null);
    for (const [k, cc] of this.chunkCanvases) if (cc.res === DETAIL_PX) this.chunkCanvases.delete(k);
    for (const k of this.biomeImages.keys()) if (k.endsWith('|32')) this.biomeImages.delete(k);
    this.building = null;
  }
  /** what the farm's panels draw over its land (farmui.ts), over the shade of the night; `tile`: device px a tile */
  farmOverlay: ((g: CanvasRenderingContext2D, dx: (x: number) => number, dy: (y: number) => number, tile: number) => void) | null = null;
  private isFarm(cx: number, cy: number): boolean {
    return this.state.here.claimAt(cx, cy)?.farm === true;
  }
  private biomeAt(x: number, y: number): number {
    return (this.map.terrainAt(x, y) ?? 0) & BASE_BIOME_MASK;
  }
  private farmsChanged(key: string | null): void {
    if (key) this.redraw(key);
    else for (const [k, cc] of this.chunkCanvases) if (cc.farm) this.redraw(k);
    if (this.building?.cc.farm) this.building = null;
    this.invalidate();
  }
  /** The farms' land on the screen, in CSS px, with what falls there (WeatherOverlay: it has no real weather). */
  farmSkies(): FarmSky[] {
    if (!this.farmLayer.any || !this.isTileMode()) return [];
    const out: FarmSky[] = [];
    this.forVisibleChunks(this.visibleChunkRect(0), (cx, cy, x0, y0, x1, y1) => {
      if (!this.isFarm(cx, cy)) return;
      const show = this.farmLayer.at(cx, cy),
        d = this.dpr;
      out.push({ x: x0 / d, y: y0 / d, w: (x1 - x0) / d, h: (y1 - y0) / d, rain: show?.rain ?? 0 });
    });
    return out;
  }

  /** The wind view's arrows: one in each weather square on screen (fewer when they would crowd), pointing the way the
   *  wind blows, longer the stronger it is; a dot where it is all but still. */
  private drawWindArrows(g: CanvasRenderingContext2D): void {
    const v = this.viewRect();
    const sqW = WORLD_W / WEATHER_GRID_W,
      sqH = WORLD_H / WEATHER_GRID_H;
    const px = this.tilePx() * this.dpr * sqW; // a square's width on screen
    const step = Math.max(1, Math.ceil((44 * this.dpr) / px));
    const cell = px * step;
    const gx0 = Math.floor(v.x0 / sqW / step) * step,
      gy0 = Math.floor(v.y0 / sqH / step) * step;
    const d = this.dpr;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let gy = gy0; gy * sqH < v.y1; gy += step)
      for (let gx = gx0; gx * sqW < v.x1; gx += step) {
        const w = this.sky.windVector(gx + Math.floor(step / 2), gy + Math.floor(step / 2));
        if (!w) return;
        const cx = this.dx((gx + step / 2) * sqW),
          cy = this.dy((gy + step / 2) * sqH);
        const speed = Math.hypot(w.u, w.v);
        if (speed < 0.5) {
          g.fillStyle = 'rgba(255,255,255,0.8)';
          g.fillRect(cx - d, cy - d, 2 * d, 2 * d);
          continue;
        }
        // screen: east is right, north is up
        const ux = w.u / speed,
          uy = -w.v / speed;
        // length in proportion to the speed, most of a cell at storm force (20 m/s, the wind view's last band)
        const len = Math.max(8 * d, cell * 0.9 * Math.min(1, speed / 20));
        const hx = cx + (ux * len) / 2,
          hy = cy + (uy * len) / 2;
        const tx = cx - (ux * len) / 2,
          ty = cy - (uy * len) / 2;
        const head = Math.min(len * 0.45, 9 * d);
        const path = (): void => {
          g.beginPath();
          g.moveTo(tx, ty);
          g.lineTo(hx, hy);
          g.moveTo(hx - ux * head - uy * head * 0.6, hy - uy * head + ux * head * 0.6);
          g.lineTo(hx, hy);
          g.lineTo(hx - ux * head + uy * head * 0.6, hy - uy * head - ux * head * 0.6);
        };
        path();
        g.strokeStyle = 'rgba(6,8,14,0.75)';
        g.lineWidth = 4 * d;
        g.stroke();
        path();
        g.strokeStyle = 'rgba(255,255,255,0.92)';
        g.lineWidth = 2 * d;
        g.stroke();
      }
  }

  /** How fast a wind turbine at (x, y) turns: ms a frame, faster in more wind (`fastest` at full output), or 0 standing
   *  still when it is too calm to make power (windShare, the wind the server reads there); before the weather is in,
   *  as fast as ever. */
  private turbineFrameMs(x: number, y: number, fastest: number, offshore = false): number {
    const wind = this.sky.windAt(x, y);
    if (wind === null) return fastest;
    const share = windShare(wind, offshore);
    return share > 0 ? Math.round(Math.min(fastest * 6, (fastest * 0.6) / share)) : 0;
  }

  /** (for roundabout.ts) */
  private readonly mapGet = (x: number, y: number): number | undefined => this.map.get(x, y);

  /** Redraw the drawn tiles within rx, ry of (x, y) whose look in a roundabout or diagonal track may have changed. */
  private redrawAround(x: number, y: number, rx: number, ry: number): void {
    for (let ty = y - ry; ty <= y + ry; ty++)
      for (let tx = x - rx; tx <= x + rx; tx++) {
        const cx = Math.floor(tx / CHUNK),
          cy = Math.floor(ty / CHUNK);
        const idx = (ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK);
        for (const cc of this.drawnOn(chunkKey(cx, cy), idx)) {
          if (!cc.ring[idx] || (joinedTile(this.mapGet, tx, ty, cc.ring[idx]) ?? undefined) === cc.round.get(idx)) continue;
          const tiles = this.map.getChunk(cx, cy);
          if (tiles) this.drawTileAt(cc, tiles, idx, this.state.here.ownsChunk(cx, cy));
        }
      }
  }

  /** A plot came in: roundabouts across its edges, in the plots beside it already drawn, may have formed or broken. */
  private roundaboutsBeside(cx: number, cy: number): void {
    const R = ROUNDABOUT_REACH,
      x0 = cx * CHUNK,
      y0 = cy * CHUNK;
    // the strips just outside its four edges (corners included)
    for (let k = 1; k <= R; k++) {
      for (let tx = x0 - R; tx < x0 + CHUNK + R; tx++) {
        this.redrawAround(tx, y0 - k, 0, 0);
        this.redrawAround(tx, y0 + CHUNK - 1 + k, 0, 0);
      }
      for (let ty = y0; ty < y0 + CHUNK; ty++) {
        this.redrawAround(x0 - k, ty, 0, 0);
        this.redrawAround(x0 + CHUNK - 1 + k, ty, 0, 0);
      }
    }
  }

  /** Re-render chunk canvases whose ownership changed (power-bolt overlay depends on it). */
  /** A look's sheet of tile pictures came (skins.ts): draw again the tiles that stood in for it. */
  skinArrived(look: number): void {
    let any = false;
    const b = this.building;
    for (const cc of b ? [...this.chunkCanvases.values(), b.cc] : this.chunkCanvases.values()) {
      const idxs = cc.waiting?.get(look);
      if (!idxs) continue;
      cc.waiting!.delete(look);
      // (most of a plot: all of it, in its turn)
      if (idxs.length > (CHUNK * CHUNK) / 4) {
        this.redraw(cc.key);
        any = true;
        continue;
      }
      const tiles = this.map.chunks.get(cc.key);
      if (!tiles) continue;
      const { cx, cy } = parseChunkKey(cc.key);
      const own = this.state.here.ownsChunk(cx, cy);
      for (const idx of idxs) {
        const f = cc.frame.get(idx);
        if (f !== undefined) this.drawFrame(cc, tiles[idx], idx, f, own);
        else this.drawTileAt(cc, tiles, idx, own);
      }
      any = true;
    }
    if (any) this.invalidate();
  }

  rebuildChunk(cx: number, cy: number): void {
    const farm = this.isFarm(cx, cy) || this.chunkCanvases.get(chunkKey(cx, cy))?.farmed;
    if (!farm && !this.detail) this.redraw(chunkKey(cx, cy));
    else for (const [x, y] of nearPlots(cx, cy)) this.redraw(chunkKey(x, y));
    if (!this.isFarm(cx, cy)) this.farmLayer.gone(cx, cy);
    this.invalidate();
  }

  private evictCanvases(): void {
    const most = this.detail ? MAX_SHARP_CANVASES : MAX_CHUNK_CANVASES;
    if (this.chunkCanvases.size <= most) return;
    const ccx = this.cam.x / CHUNK,
      ccy = this.cam.y / CHUNK;
    const entries = [...this.chunkCanvases.entries()]
      .filter(([, cc]) => cc.lastUse !== this.frame)
      .map(([key, cc]) => {
        const { cx, cy } = parseChunkKey(key);
        return { key, cc, d: (cx + 0.5 - ccx) ** 2 + (cy + 0.5 - ccy) ** 2 };
      })
      .sort((a, b) => b.d - a.d);
    const n = this.chunkCanvases.size - most;
    for (let i = 0; i < n && i < entries.length; i++) this.chunkCanvases.delete(entries[i].key);
  }

  /** What the performance overlay (perf.ts) shows of the renderer. */
  perfGauges(): Record<string, string | number> {
    let bytes = 0;
    for (const cc of this.chunkCanvases.values()) bytes += cc.canvas.width * cc.canvas.height * 4;
    return {
      zoom: +this.cam.zoom.toFixed(3),
      view: this.isTileMode()
        ? `tiles@${this.detailed ? DETAIL_PX : chunkRes(this.tilePx() * this.dpr)}`
        : `map L${MapTileLayer.levelFor(this.tilePx() * this.dpr)}`,
      canvas: `${this.canvas.width}x${this.canvas.height}`,
      dpr: +this.dpr.toFixed(2),
      pending: this.pendingBuilds,
      chunkCanvases: `${this.chunkCanvases.size} (${Math.round(bytes / 2 ** 20)} MiB)`,
      chunks: this.map.chunks.size,
      subscribed: this.subscribed.size,
      mapImages: this.mapTiles.bitmapCount,
      skins: this.skins?.size ?? 0,
    };
  }

  get chunkCanvasCount(): number {
    return this.chunkCanvases.size;
  }
  /** Test hook: the offscreen canvas for a chunk, if built. */
  chunkCanvasFor(cx: number, cy: number): HTMLCanvasElement | undefined {
    return this.chunkCanvases.get(chunkKey(cx, cy))?.canvas;
  }
}
