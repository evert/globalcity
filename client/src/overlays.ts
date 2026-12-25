// Map overlays (SimCity "map views") for the zoomed-in view: power, fire hazard, crime, facilities, traffic, pollution,
// land value, density, and the wind (from the real weather). Computed in the browser from the tiles the client already has; one 64x64 image per plot (one
// pixel per tile) drawn on top of a dimmed map. Rebuilt only when tiles change or the mode changes.
import {
  CHUNK,
  LOMASK,
  ZONEBIT,
  PWRBIT,
  CONDBIT,
  BURNBIT,
  FIRESTATION,
  POLICESTATION,
  FIRE_STATION_RANGE,
  POLICE_RANGE,
  UNIVERSITY_POLICE_FACTOR,
  crimeLandValueLoss,
  LTRFBASE,
  HTRFBASE,
  LASTROAD,
  isRoad,
  isRail,
  isResZone,
  isWater,
  isTree,
  isIndZone,
  isComZone,
  isHouse,
  isZoneTile,
  chunkKey,
  parseChunkKey,
  SCHOOL,
  SCHOOL_RANGE,
  CHRISTMAS_TREE_RANGE,
  pollutionSource,
  pollutionAt,
  POLLUTION_HIGH,
  POLLUTION_SEVERE,
  SMOG_FROM_PEAK,
  POLLUTION_MAX_RADIUS,
  FREEZ,
  RZB,
  HOSPITALBASE,
  CZB,
  COMLAST,
  IZB,
  INDLAST,
  resZonePop,
  comZonePop,
  indZonePop,
  displayPopulation,
  WORLD_W,
  ROUTE_BUDGET,
  RAIL_ROUTE_COST,
  findRoute,
  routeZoneKind,
  isJobsTile,
  type RouteResult,
  isBikeRoad,
  plainRoadId,
  BIKE_LAND_VALUE_RANGE,
  isParkLike,
  isCustomTile,
  PARK_REACH,
  windCutIn,
  UNIVERSITY_SCHOOL_RANGE,
  FACILITY_ENOUGH,
  PARKS_FROM,
  SCHOOLS_FROM,
  copy,
} from '@globalcity/shared';
import type { TileMap } from './map.ts';
import { IRON_STEPS, isIronMode } from './marsviews.ts';
import { GROUND_STEPS, isGroundMode, type GroundMode } from './venusviews.ts';

/** What goes over the map under a map view: RGB, and how much of it. */
export const OVERLAY_DIM = [6, 8, 14, 0.55] as const;

export type OverlayMode =
  | 'none'
  | 'power'
  | 'fire'
  | 'crime'
  | 'facilities'
  | 'traffic'
  | 'routes'
  | 'pollution'
  | 'value'
  | 'density'
  | 'wind'
  | 'iron'
  | GroundMode;
/** 'routes' only while the server's route check is on (UI.enableRoutesView) */
/** 'wind' only on the Earth (the real weather); 'iron' on Mars (marsviews.ts), the last three on Venus, instead of the rest (viewsOf) */
export const OVERLAY_MODES: readonly OverlayMode[] = [
  'none',
  'power',
  'fire',
  'crime',
  'facilities',
  'traffic',
  'routes',
  'pollution',
  'value',
  'density',
  'wind',
  'iron',
  'height',
  'heat',
  'rough',
];
/** The map views of a world (its `views`: worlddefs.ts). */
export const viewsOf = (def: { views: 'city' | 'iron' | 'ground'; weather: boolean }): readonly OverlayMode[] =>
  OVERLAY_MODES.filter((m) => m === 'none' || ((isIronMode(m) ? 'iron' : isGroundMode(m) ? 'ground' : 'city') === def.views && (m !== 'wind' || def.weather)));

/** A ground view's legend: a key for each of its steps, from and up to where it goes (null: no end). */
const steps = (mode: GroundMode | 'iron', label: (from: number | null, to: number | null) => string): { color: string; label: string }[] => {
  const { from, colour }: { from: readonly number[]; colour: readonly string[] } = isIronMode(mode) ? IRON_STEPS : GROUND_STEPS[mode];
  return colour.map((color, k) => ({ color, label: label(k ? from[k - 1] : null, from[k] ?? null) }));
};

type RGBA = [number, number, number, number];
export interface LegendItem {
  color: string;
  label: string;
}
export const OVERLAY_INFO: Record<OverlayMode, { name: string; icon: string; legend: LegendItem[]; note?: string }> = {
  none: { name: copy.overlays.overlayInfo.none.name, icon: '🗺', legend: [] },
  power: {
    name: copy.overlays.overlayInfo.power.name,
    icon: '⚡',
    legend: [
      { color: '#3ad16b', label: copy.overlays.overlayInfo.power.legend.powered.label },
      { color: '#ff4a3d', label: copy.overlays.overlayInfo.power.legend.noPower.label },
    ],
  },
  fire: {
    name: copy.overlays.overlayInfo.fire.name,
    icon: '🔥',
    legend: [
      { color: '#4aa8ff', label: copy.overlays.overlayInfo.fire.legend.fireStationCoverage.label },
      { color: '#ff4a3d', label: copy.overlays.overlayInfo.fire.legend.unprotectedBuildings.label },
    ],
    note: copy.overlays.overlayInfo.fire.note(FIRE_STATION_RANGE),
  },
  crime: {
    name: copy.overlays.overlayInfo.crime.name,
    icon: '👮',
    legend: [
      { color: '#4aa8ff', label: copy.overlays.overlayInfo.crime.legend.policeCoverage.label },
      { color: '#ff8a1e', label: copy.overlays.overlayInfo.crime.legend.unpatrolledZones.label },
    ],
    note: copy.overlays.overlayInfo.crime.note(POLICE_RANGE, POLICE_RANGE * UNIVERSITY_POLICE_FACTOR),
  },
  facilities: {
    name: copy.overlays.overlayInfo.facilities.name,
    icon: '🏫',
    legend: [
      { color: '#3ad16b', label: copy.overlays.overlayInfo.facilities.legend.schoolAndParkNearby.label },
      { color: '#ffd23a', label: copy.overlays.overlayInfo.facilities.legend.noParkNearby.label },
      { color: '#ff8a1e', label: copy.overlays.overlayInfo.facilities.legend.noSchoolNearby.label },
      { color: '#ff4a3d', label: copy.overlays.overlayInfo.facilities.legend.neither.label },
    ],
    note: copy.overlays.overlayInfo.facilities.note(
      PARKS_FROM,
      PARK_REACH,
      SCHOOLS_FROM,
      SCHOOL_RANGE,
      UNIVERSITY_SCHOOL_RANGE,
      Math.round(FACILITY_ENOUGH * 100),
    ),
  },
  traffic: {
    name: copy.overlays.overlayInfo.traffic.name,
    icon: '🚗',
    legend: [
      { color: '#3ad16b', label: copy.overlays.overlayInfo.traffic.legend.freeFlowing.label },
      { color: '#ffd23a', label: copy.overlays.overlayInfo.traffic.legend.busy.label },
      { color: '#ff4a3d', label: copy.overlays.overlayInfo.traffic.legend.jammed.label },
    ],
    note: copy.overlays.overlayInfo.traffic.note,
  },
  routes: {
    name: copy.overlays.overlayInfo.routes.name,
    icon: '🛣',
    legend: [
      { color: '#3ad16b', label: copy.overlays.overlayInfo.routes.legend.route.label },
      { color: '#ff8a1e', label: copy.overlays.overlayInfo.routes.legend.nothingInReach.label },
      { color: '#ff4a3d', label: copy.overlays.overlayInfo.routes.legend.noRoad.label },
    ],
    note: copy.overlays.overlayInfo.routes.note(ROUTE_BUDGET, 1 / RAIL_ROUTE_COST),
  },
  pollution: {
    name: copy.overlays.overlayInfo.pollution.name,
    icon: '🏭',
    legend: [
      { color: '#c8b04a', label: copy.overlays.overlayInfo.pollution.legend.some.label },
      { color: '#a06428', label: copy.overlays.overlayInfo.pollution.legend.heavy.label },
      { color: '#6e2a1e', label: copy.overlays.overlayInfo.pollution.legend.smog.label },
      { color: '#3a1410', label: copy.overlays.overlayInfo.pollution.legend.heavySmog.label },
    ],
    note: copy.overlays.overlayInfo.pollution.note,
  },
  value: {
    name: copy.overlays.overlayInfo.value.name,
    icon: '💎',
    legend: [
      { color: '#c0392b', label: copy.overlays.overlayInfo.value.legend.low.label },
      { color: '#e67e22', label: '' },
      { color: '#d4c63a', label: '' },
      { color: '#2ecc71', label: copy.overlays.overlayInfo.value.legend.high.label },
    ],
    note: copy.overlays.overlayInfo.value.note(BIKE_LAND_VALUE_RANGE, SCHOOL_RANGE),
  },
  density: {
    name: copy.overlays.overlayInfo.density.name,
    icon: '🏙',
    legend: [
      { color: '#ffeca0', label: copy.overlays.overlayInfo.density.legend.sparse.label },
      { color: '#ffc45a', label: '' },
      { color: '#f58232', label: '' },
      { color: '#d73c3c', label: '' },
      { color: '#821e5a', label: copy.overlays.overlayInfo.density.legend.dense.label },
    ],
    note: copy.overlays.overlayInfo.density.note,
  },
  wind: {
    name: copy.overlays.overlayInfo.wind.name,
    icon: '🌬',
    legend: [
      { color: '#8a8f9c', label: copy.overlays.overlayInfo.wind.legend.tooCalmForTurbines.label(Math.ceil(windCutIn(false) * 3.6)) },
      { color: '#cdeefa', label: `${Math.ceil(windCutIn(false) * 3.6)}–15 km/h` },
      { color: '#7cc8ea', label: '15–27 km/h' },
      { color: '#3a8fd6', label: copy.overlays.overlayInfo.wind.legend.n2745KmH.label },
      { color: '#1f4fb0', label: '45–72 km/h' },
      { color: '#d23c8c', label: copy.overlays.overlayInfo.wind.legend.stormTurbinesShutDown.label },
    ],
    note: copy.overlays.overlayInfo.wind.note,
  },
  iron: {
    name: copy.overlays.overlayInfo.iron.name,
    icon: '⛏',
    legend: steps('iron', copy.overlays.overlayInfo.iron.legend),
  },
  height: {
    name: copy.overlays.overlayInfo.height.name,
    icon: '⛰',
    legend: steps('height', (from, to) =>
      copy.overlays.overlayInfo.height.legend(from === null ? null : Math.round(from / 1000), to === null ? null : Math.round(to / 1000)),
    ),
  },
  heat: {
    name: copy.overlays.overlayInfo.heat.name,
    icon: '🌡',
    legend: steps('heat', copy.overlays.overlayInfo.heat.legend),
  },
  rough: {
    name: copy.overlays.overlayInfo.rough.name,
    icon: '🪨',
    legend: steps('rough', (from) => copy.overlays.overlayInfo.rough.legend(from ?? 1)),
  },
};
/** Wind view colours, by the speeds in its legend (km/h) */
const WIND_COLOUR: RGBA[] = [
  [138, 143, 156, 70],
  [205, 238, 250, 120],
  [124, 200, 234, 145],
  [58, 143, 214, 165],
  [31, 79, 176, 185],
  [210, 60, 140, 200],
];
const windBand = (ms: number): number => {
  const kmh = ms * 3.6;
  return ms < windCutIn(false) ? 0 : kmh < 15 ? 1 : kmh < 27 ? 2 : kmh < 45 ? 3 : ms <= 20 ? 4 : 5;
};

const GREEN: RGBA = [58, 209, 107, 200],
  RED: RGBA = [255, 74, 61, 220],
  BLUE: RGBA = [74, 168, 255, 70],
  ORANGE: RGBA = [255, 138, 30, 210],
  YELLOW: RGBA = [255, 210, 58, 220];
const ROUTE_COLOUR: Record<RouteResult, RGBA> = { ok: [58, 209, 107, 170], none: ORANGE, noRoad: RED };
/** Facilities view, per home: both nearby, no park, no school, neither */
const FACILITY_COLOUR: RGBA[] = [[58, 209, 107, 170], YELLOW, ORANGE, RED];
const VALUE: RGBA[] = [
  [192, 57, 43, 150],
  [230, 126, 34, 150],
  [212, 198, 58, 150],
  [46, 204, 113, 150],
];
const DENSITY: RGBA[] = [
  [255, 236, 160, 140],
  [255, 196, 90, 165],
  [245, 130, 50, 190],
  [215, 60, 60, 210],
  [130, 30, 90, 225],
];
const DENSITY_STEP = 160; // people per colour step: a full lot of houses is one step, the densest lots five
const isBuilding = (v: number): boolean => isZoneTile(v) || isHouse(v);
/** Where crime is: homes, shops and industry (no wind farm, plant or park has any). */
const hasCrime = (v: number): boolean => isHouse(v) || isResZone(v) || isComZone(v) || isIndZone(v);
const ROUTE_RESULTS: readonly RouteResult[] = ['ok', 'none', 'noRoad'];

/** What a plot holds that reaches past its own tiles: powered fire/police stations and schools (x, y, kind, range;
 *  kind 0 fire, 1 police, 2 school) and pollution sources (x, y, strength, radius). */
interface PlotReach {
  stations: number[];
  sources: number[];
}
const NO_REACH: PlotReach = { stations: [], sources: [] };

const sameNumbers = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** How far a lot's route can reach (road tiles; rail goes further) plus the lot itself: a change this near can change it. */
const ROUTE_REACH = Math.ceil(ROUTE_BUDGET / RAIL_ROUTE_COST) + 2;

/** Per mode: what of a tile its overlay shows, as a small number (a plot whose tiles keep theirs looks the same), and
 *  how many plots around a changed one can show the change (0: only itself). Coverage and pollution are tracked apart
 *  (PlotReach). */
const MODE_FEATURE: Record<Exclude<OverlayMode, 'none'>, { feature: (v: number) => number; ring: number }> = {
  power: { feature: (v) => (v & CONDBIT ? (v & PWRBIT ? 2 : 1) : 0), ring: 0 },
  fire: { feature: (v) => (isBuilding(v) ? (v & BURNBIT ? 2 : 1) : 0) | (isCustomTile(v) && v & PWRBIT ? 4 : 0), ring: 0 }, // (a base: with power)
  crime: { feature: (v) => (hasCrime(v) ? 1 : 0), ring: 0 },
  // what counts as a park (a 2x2 park is a custom tile), and the homes (a park reaches into the plots around)
  facilities: { feature: (v) => (isParkLike(v) ? 1 : 0) | (isCustomTile(v) ? 2 : 0) | (v & ZONEBIT && isResZone(v) ? 4 : 0), ring: 1 },
  traffic: {
    feature: (v) => {
      if (!isRoad(v)) return 0;
      const r = plainRoadId(v & LOMASK);
      return r >= HTRFBASE && r <= LASTROAD ? 3 : r >= LTRFBASE && r < HTRFBASE ? 2 : 1;
    },
    ring: 0,
  },
  // what findRoute reads: road, rail, the zones of each kind, the lot centres, the city hall and custom buildings
  routes: {
    feature: (v) =>
      (isRail(v) ? 1 : isRoad(v) ? 2 : 0) |
      (isResZone(v) ? 4 : 0) |
      (isComZone(v) ? 8 : 0) |
      (isIndZone(v) ? 16 : 0) |
      (routeZoneKind(v) ? 32 : 0) |
      (isJobsTile(v, 0, 0) || isCustomTile(v) ? 64 : 0),
    ring: Math.ceil(ROUTE_REACH / CHUNK),
  },
  pollution: { feature: () => 0, ring: 0 }, // (only the sources matter)
  // what the land value's box sums count (a 12-tile margin: the plots around)
  value: {
    feature: (v) => {
      const id = v & LOMASK;
      return (
        (isTree(v) || isWater(v) || (id >= 40 && id <= 43) ? 1 : 0) |
        (isWater(v) ? 2 : 0) |
        (isIndZone(v) ? 4 : 0) |
        (isComZone(v) ? 8 : 0) |
        (isBikeRoad(v) ? 16 : 0)
      );
    },
    ring: 1,
  },
  // the lots (a lot centre on the edge of the next plot covers this one's edge)
  density: { feature: (v) => (v & ZONEBIT || isHouse(v) ? (v & LOMASK) + 1 : 0), ring: 1 },
  wind: { feature: () => 0, ring: 0 }, // (the weather, not the tiles: redrawn when a new hour comes in)
  iron: { feature: () => 0, ring: 0 }, // (marsviews.ts draws it)
  height: { feature: () => 0, ring: 0 }, // (Venus' ground: venusviews.ts draws these)
  heat: { feature: () => 0, ring: 0 },
  rough: { feature: () => 0, ring: 0 },
};

export class OverlayLayer {
  mode: OverlayMode = 'none';
  /** one canvas per plot, redrawn in place when stale; those of plots dropped from the map are reused */
  private canvases = new Map<string, { c: HTMLCanvasElement; g: CanvasRenderingContext2D; stale: boolean }>();
  private spare: HTMLCanvasElement[] = [];
  private img: ImageData | null = null;
  private fireCover = new Set<number>(); // tile index y*65536+x covered (packed)
  private policeCover = new Set<number>();
  /** set by the renderer: owner id of the plot under a tile, and the owners whose university is powered */
  ownerAt: (x: number, y: number) => string | undefined = () => undefined;
  uniOwners: () => Set<string> = () => new Set();
  /** how far a city's fire stations reach (shared venus.ts fireStationRange), and every city's with more than the usual */
  fireRangeOf: (owner: string | undefined) => number = () => FIRE_STATION_RANGE;
  farStations: () => string = () => '';
  /** set by the renderer: centres of the powered fire heliports, and how far each covers */
  heliports: () => { x: number; y: number; range: number }[] = () => [];
  /** set by the renderer: centres of the powered universities (a school for the homes around: facilities.ts) */
  universities: () => { x: number; y: number }[] = () => [];
  /** set by the renderer: centres of the rover test yards (a school for the homes around) */
  yards: () => { x: number; y: number }[] = () => [];
  /** set by the renderer: the kind of custom building on (x, y) (the Routes view: JOB_BUILDINGS have jobs) */
  buildingKindAt: (x: number, y: number) => string | undefined = () => undefined;
  /** set by the renderer: is the custom building on (x, y) a park (the 2x2 parks: facilities.ts PARK_BUILDINGS) */
  parkBuildingAt: (x: number, y: number) => boolean = () => false;
  /** set by the renderer: the wind (m/s, 10 m up) at a tile as wind power reads it, null before the weather is in */
  windAt: (x: number, y: number) => number | null = () => null;
  /** set by the renderer: centres of the powered Christmas trees */
  xmasTrees: () => { x: number; y: number }[] = () => [];
  private schoolCover = new Set<number>();
  /** homes a university counts as a school for (facilities view only: its land value reach differs) */
  private uniSchoolCover = new Set<number>();
  private xmasCover = new Set<number>();
  /** pollution sources in loaded chunks: x, y, strength, radius */
  private sources: number[] = [];
  private coverDirty = true;
  /** per loaded plot: its stations and pollution sources (read from its tiles when first needed and when they change) */
  private reach = new Map<string, PlotReach>();
  /** per loaded plot: a hash of what the current mode shows of its tiles (MODE_FEATURE) */
  private featureHash = new Map<string, number>();
  /** per loaded plot: who owned it when last looked (claimsChanged) */
  private owners = new Map<string, string | undefined>();
  /** the powered universities and lit Christmas trees the coverage was worked out with */
  private extrasKey = '';
  /** Routes view: each zone centre's route (world index -> result), worked out as plots are drawn */
  private routeCache = new Map<number, RouteResult>();
  /** crime level of the viewer's own city (0..1), for the crime/value overlays */
  private crime = 0;
  /** peak population of the viewer's own city: below SMOG_FROM_PEAK its land value feels no smog or industry */
  private peak = 0;
  isOwn: (cx: number, cy: number) => boolean = () => false;

  constructor(private readonly map: TileMap) {
    map.on('chunk', ({ cx, cy }) => this.touched([chunkKey(cx, cy)]));
    map.on('tiles', (keys) => this.touched(keys));
    map.on('drop', (key) => this.dropped(key));
  }

  get ownCrime(): number {
    return this.crime;
  }
  /** The viewer's city's crime: its plots are redrawn only when what they show changes (the crime view's shade, the
   *  land value's high-crime step). */
  set ownCrime(c: number) {
    if (c === this.crime) return;
    const before = this.crimeLook(this.crime);
    this.crime = c;
    if ((this.mode !== 'crime' && this.mode !== 'value') || this.crimeLook(c) === before) return;
    for (const [key, e] of this.canvases) {
      const { cx, cy } = parseChunkKey(key);
      if (this.isOwn(cx, cy)) e.stale = true;
    }
  }
  get ownPeak(): number {
    return this.peak;
  }
  /** The viewer's city's peak population: its plots are redrawn in the land value view when it passes SMOG_FROM_PEAK. */
  set ownPeak(p: number) {
    if (p === this.peak) return;
    const before = this.peak >= SMOG_FROM_PEAK;
    this.peak = p;
    if (this.mode !== 'value' || p >= SMOG_FROM_PEAK === before) return;
    for (const [key, e] of this.canvases) {
      const { cx, cy } = parseChunkKey(key);
      if (this.isOwn(cx, cy)) e.stale = true;
    }
  }
  private crimeLook(c: number): number {
    return this.mode === 'crime' ? Math.round(90 + 140 * Math.min(1, c * 2)) : crimeLandValueLoss(c);
  }

  setMode(m: OverlayMode): void {
    if (m === this.mode) return;
    this.mode = m;
    for (const e of this.canvases.values()) e.stale = true;
    this.featureHash.clear();
    this.routeCache.clear(); // (only kept up to date while the routes view is on)
  }

  /** Redraw everything and read every plot's stations again (who owns what changed: the police reach with a
   *  university, the shading of the own city). */
  invalidate(): void {
    for (const e of this.canvases.values()) e.stale = true;
    this.coverDirty = true;
    this.reach.clear();
    this.featureHash.clear();
    this.routeCache.clear();
  }

  /** Plots whose tiles changed: redraw what they can change, and nothing else. */
  private touched(keys: readonly string[]): void {
    const mode = this.mode;
    if (mode === 'none') {
      // nothing is drawn: forget what these plots held, it is read again when a view is opened
      for (const key of keys) {
        const e = this.canvases.get(key);
        if (e) e.stale = true;
        if (this.reach.delete(key)) this.coverDirty = true;
      }
      return;
    }
    const spec = MODE_FEATURE[mode];
    const usesCover = mode === 'fire' || mode === 'crime' || mode === 'value' || mode === 'facilities';
    const usesSmog = mode === 'pollution' || mode === 'value';
    if (usesCover && this.extrasChanged()) {
      // a university or a Christmas tree came on or went off: police reach and the trees' cover change
      this.invalidate();
      return;
    }
    for (const key of keys) {
      const tiles = this.map.chunks.get(key);
      if (!tiles) continue;
      const { cx, cy } = parseChunkKey(key);
      const old = this.reach.get(key) ?? NO_REACH;
      const now = this.plotReach(cx, cy, tiles);
      this.reach.set(key, now);
      if (!sameNumbers(old.stations, now.stations)) {
        this.coverDirty = true;
        if (usesCover) for (const e of this.canvases.values()) e.stale = true; // (rare: a station built, powered, lost)
      }
      if (!sameNumbers(old.sources, now.sources)) {
        this.coverDirty = true;
        if (usesSmog) this.staleAround(cx, cy, 1); // (POLLUTION_MAX_RADIUS is under a plot)
      }
      const h = this.hashFeatures(tiles, spec.feature);
      if (this.featureHash.get(key) === h) continue;
      this.featureHash.set(key, h);
      this.staleAround(cx, cy, spec.ring);
      if (mode === 'routes') this.forgetRoutesNear(cx, cy);
    }
  }

  private dropped(key: string): void {
    const e = this.canvases.get(key);
    if (e) {
      this.canvases.delete(key);
      if (this.spare.length < 16) this.spare.push(e.c);
    }
    this.featureHash.delete(key);
    this.owners.delete(key);
    if (this.reach.delete(key)) this.coverDirty = true;
  }

  /** The claims changed (the renderer calls this; the claims also come every few seconds unchanged): plots that
   *  changed hands are redrawn (the own city's shading), and their police stations' reach read again (a university
   *  doubles it for its owner). */
  claimsChanged(): void {
    for (const key of this.map.chunks.keys()) {
      const { cx, cy } = parseChunkKey(key);
      const o = this.ownerAt(cx * CHUNK, cy * CHUNK);
      if (this.owners.get(key) === o) continue;
      this.owners.set(key, o);
      const e = this.canvases.get(key);
      if (e) e.stale = true;
      const r = this.reach.get(key);
      if (r?.stations.length) {
        this.reach.delete(key);
        this.coverDirty = true;
        for (const c of this.canvases.values()) c.stale = true;
      }
    }
  }

  /** Mark the plots within `ring` plots of (cx, cy) for redrawing. */
  private staleAround(cx: number, cy: number, ring: number): void {
    for (let y = cy - ring; y <= cy + ring; y++)
      for (let x = cx - ring; x <= cx + ring; x++) {
        const e = this.canvases.get(chunkKey(x, y));
        if (e) e.stale = true;
      }
  }

  /** Forget the routes of lots near enough to plot (cx, cy) for a change there to change them. */
  private forgetRoutesNear(cx: number, cy: number): void {
    const x0 = cx * CHUNK - ROUTE_REACH,
      y0 = cy * CHUNK - ROUTE_REACH,
      x1 = (cx + 1) * CHUNK + ROUTE_REACH,
      y1 = (cy + 1) * CHUNK + ROUTE_REACH;
    for (const k of this.routeCache.keys()) {
      const x = k % WORLD_W,
        y = (k - x) / WORLD_W;
      if (x >= x0 && x < x1 && y >= y0 && y < y1) this.routeCache.delete(k);
    }
  }

  private hashFeatures(tiles: Uint32Array, feature: (v: number) => number): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < tiles.length; i++) h = Math.imul(h ^ feature(tiles[i]), 0x01000193);
    return h >>> 0;
  }

  /** True when the powered universities' owners or the lit Christmas trees changed since last asked. */
  private extrasChanged(): boolean {
    const key = `${this.farStations()}|${[...this.uniOwners()].sort().join(',')}|${this.universities()
      .map((u) => `${u.x},${u.y}`)
      .join(';')}|${this.xmasTrees()
      .map((t) => `${t.x},${t.y}`)
      .join(';')}|${this.heliports()
      .map((h) => `${h.x},${h.y},${h.range}`)
      .join(';')}`;
    if (key === this.extrasKey) return false;
    this.extrasKey = key;
    return true;
  }

  /** 64x64 overlay image for a plot (null in normal mode or when the plot isn't loaded). */
  canvasFor(cx: number, cy: number): HTMLCanvasElement | null {
    if (this.mode === 'none') return null;
    const key = chunkKey(cx, cy);
    let e = this.canvases.get(key);
    if (e && !e.stale) return e.c;
    const tiles = this.map.getChunk(cx, cy);
    if (!tiles) return null;
    if (!this.featureHash.has(key)) this.featureHash.set(key, this.hashFeatures(tiles, MODE_FEATURE[this.mode].feature));
    if (this.coverDirty) this.computeCoverage();
    if (!e) {
      const c = this.spare.pop() ?? document.createElement('canvas');
      c.width = CHUNK;
      c.height = CHUNK;
      e = { c, g: c.getContext('2d')!, stale: true };
      this.canvases.set(key, e);
    }
    this.owners.set(key, this.ownerAt(cx * CHUNK, cy * CHUNK));
    this.build(e.g, cx, cy, tiles);
    e.stale = false;
    return e.c;
  }

  /** A plot's powered stations (with their reach) and its pollution sources, from its tiles. */
  private plotReach(cx: number, cy: number, tiles: Uint32Array): PlotReach {
    const stations: number[] = [],
      sources: number[] = [];
    let uni: Set<string> | null = null;
    this.owners.set(chunkKey(cx, cy), this.ownerAt(cx * CHUNK, cy * CHUNK)); // (what the reach and drawing go by)
    for (let i = 0; i < tiles.length; i++) {
      const v = tiles[i];
      const src = pollutionSource(v);
      if (src) sources.push(cx * CHUNK + (i % CHUNK), cy * CHUNK + Math.floor(i / CHUNK), src.strength, src.radius);
      if (!(v & ZONEBIT) || !(v & PWRBIT)) continue;
      const id = v & LOMASK;
      if (id !== FIRESTATION && id !== POLICESTATION && id !== SCHOOL) continue;
      const x = cx * CHUNK + (i % CHUNK),
        y = cy * CHUNK + Math.floor(i / CHUNK);
      let r = id === FIRESTATION ? this.fireRangeOf(this.ownerAt(x, y)) : id === POLICESTATION ? POLICE_RANGE : SCHOOL_RANGE;
      if (id === POLICESTATION) {
        uni ??= this.uniOwners();
        const o = uni.size ? this.ownerAt(x, y) : undefined;
        if (o && uni.has(o)) r *= UNIVERSITY_POLICE_FACTOR;
      }
      stations.push(x, y, id === FIRESTATION ? 0 : id === POLICESTATION ? 1 : 2, r);
    }
    return { stations, sources };
  }

  /** The coverage sets and the pollution sources, from each loaded plot's stations and sources (a plot's tiles are
   *  only read again when they changed). */
  private computeCoverage(): void {
    this.coverDirty = false;
    this.fireCover.clear();
    this.policeCover.clear();
    this.schoolCover.clear();
    this.uniSchoolCover.clear();
    this.xmasCover.clear();
    this.sources = [];
    if (this.extrasChanged()) this.reach.clear(); // (what the coverage is worked out with)
    const R = CHRISTMAS_TREE_RANGE;
    for (const t of this.xmasTrees()) for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) this.xmasCover.add((t.y + dy) * 65536 + (t.x + dx));
    for (const { x, y, range: r } of this.heliports())
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) this.fireCover.add((y + dy) * 65536 + (x + dx));
    const U = UNIVERSITY_SCHOOL_RANGE;
    for (const u of this.universities())
      for (let dy = -U; dy <= U; dy++) for (let dx = -U; dx <= U; dx++) this.uniSchoolCover.add((u.y + dy) * 65536 + (u.x + dx));
    const S = SCHOOL_RANGE;
    for (const t of this.yards()) for (let dy = -S; dy <= S; dy++) for (let dx = -S; dx <= S; dx++) this.schoolCover.add((t.y + dy) * 65536 + (t.x + dx));
    for (const [key, tiles] of this.map.chunks) {
      let info = this.reach.get(key);
      if (!info) {
        const { cx, cy } = parseChunkKey(key);
        info = this.plotReach(cx, cy, tiles);
        this.reach.set(key, info);
      }
      for (const s of info.sources) this.sources.push(s);
      const st = info.stations;
      for (let k = 0; k < st.length; k += 4) {
        const x = st[k],
          y = st[k + 1],
          r = st[k + 3];
        const set = st[k + 2] === 0 ? this.fireCover : st[k + 2] === 1 ? this.policeCover : this.schoolCover;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) set.add((y + dy) * 65536 + (x + dx));
      }
    }
  }

  private get(x: number, y: number): number {
    return this.map.get(x, y) ?? 0;
  }

  /** Pollution for every tile of the plot at (bx, by), from sources in loaded chunks (shared formula). */
  private pollution(bx: number, by: number): Float32Array {
    const out = new Float32Array(CHUNK * CHUNK);
    const R = POLLUTION_MAX_RADIUS,
      src = this.sources;
    for (let k = 0; k < src.length; k += 4) {
      const sx = src[k],
        sy = src[k + 1],
        s = { strength: src[k + 2], radius: src[k + 3] };
      if (sx < bx - R || sx >= bx + CHUNK + R || sy < by - R || sy >= by + CHUNK + R) continue;
      for (let y = Math.max(by, sy - s.radius); y <= Math.min(by + CHUNK - 1, sy + s.radius); y++)
        for (let x = Math.max(bx, sx - s.radius); x <= Math.min(bx + CHUNK - 1, sx + s.radius); x++)
          out[(y - by) * CHUNK + (x - bx)] += pollutionAt(s, Math.max(Math.abs(x - sx), Math.abs(y - sy)));
    }
    return out;
  }

  private build(g: CanvasRenderingContext2D, cx: number, cy: number, tiles: Uint32Array): void {
    const img = (this.img ??= g.createImageData(CHUNK, CHUNK));
    img.data.fill(0);
    const put = (i: number, col: RGBA) => {
      img.data[i * 4] = col[0];
      img.data[i * 4 + 1] = col[1];
      img.data[i * 4 + 2] = col[2];
      img.data[i * 4 + 3] = col[3];
    };
    const bx = cx * CHUNK,
      by = cy * CHUNK;
    const own = this.isOwn(cx, cy);
    const value = this.mode === 'value' ? this.landValues(bx, by) : null;
    const smog = this.mode === 'pollution' ? this.pollution(bx, by) : null;
    const dens = this.mode === 'density' ? this.density(bx, by) : null;
    const routes = this.mode === 'routes' ? this.routes(bx, by) : null;
    const homes = this.mode === 'facilities' ? this.facilities(bx, by) : null;
    for (let i = 0; i < tiles.length; i++) {
      const v = tiles[i],
        id = v & LOMASK;
      const x = bx + (i % CHUNK),
        y = by + Math.floor(i / CHUNK),
        k = y * 65536 + x;
      switch (this.mode) {
        case 'power':
          if (v & CONDBIT) put(i, v & PWRBIT ? GREEN : RED);
          break;
        case 'fire':
          if (isCustomTile(v) && v & PWRBIT && this.buildingKindAt(x, y) === 'helibase') put(i, GREEN);
          else if (isBuilding(v) && v & BURNBIT && !this.fireCover.has(k)) put(i, RED);
          else if (this.fireCover.has(k)) put(i, BLUE);
          break;
        case 'crime':
          if (hasCrime(v) && !this.policeCover.has(k)) {
            const a = own ? Math.round(90 + 140 * Math.min(1, this.crime * 2)) : 150;
            put(i, [ORANGE[0], ORANGE[1], ORANGE[2], a]);
          } else if (this.policeCover.has(k)) put(i, BLUE);
          break;
        case 'traffic':
          if (isRoad(v)) {
            const r = plainRoadId(id); // bike-lane roads too
            put(i, r >= HTRFBASE && r <= LASTROAD ? RED : r >= LTRFBASE && r < HTRFBASE ? YELLOW : GREEN);
          }
          break;
        case 'value':
          if (!isWater(v) && value) put(i, VALUE[value[i]]);
          break;
        case 'pollution': {
          const p = smog ? smog[i] : 0;
          if (p >= POLLUTION_SEVERE) put(i, [58, 20, 16, 225]);
          else if (p >= POLLUTION_HIGH) put(i, [110, 42, 30, 210]);
          else if (p >= 30) put(i, [160, 100, 40, Math.round(110 + p * 2)]);
          else if (p >= 5) put(i, [200, 176, 74, Math.round(60 + p * 3)]);
          break;
        }
        case 'density':
          if (dens && dens[i]) put(i, DENSITY[dens[i] - 1]);
          break;
        case 'routes':
          if (routes && routes[i]) put(i, ROUTE_COLOUR[ROUTE_RESULTS[routes[i] - 1]]);
          break;
        case 'facilities':
          if (homes && homes[i]) put(i, FACILITY_COLOUR[homes[i] - 1]);
          break;
        case 'wind': {
          const w = this.windAt(x, y);
          if (w !== null) put(i, WIND_COLOUR[windBand(w)]);
          break;
        }
      }
    }
    g.putImageData(img, 0, 0);
  }

  /** Routes view: for every tile of the plot at (bx, by) on a home, shop or factory lot, its zone's route (1 + its
   *  index in ROUTE_RESULTS; 0: not on such a lot). Shared findRoute on the loaded tiles, so a route that leaves them
   *  (more than a plot or so away) isn't seen. */
  private routes(bx: number, by: number): Uint8Array {
    const out = new Uint8Array(CHUNK * CHUNK);
    const get = (x: number, y: number): number => this.get(x, y);
    // lot centres just outside the plot still cover its edge tiles
    for (let y = by - 1; y <= by + CHUNK; y++)
      for (let x = bx - 1; x <= bx + CHUNK; x++) {
        const kind = routeZoneKind(this.get(x, y));
        if (!kind) continue;
        const key = y * WORLD_W + x;
        let r = this.routeCache.get(key);
        if (r === undefined) {
          r = findRoute(get, x, y, kind, { buildingAt: this.buildingKindAt });
          this.routeCache.set(key, r);
        }
        const step = ROUTE_RESULTS.indexOf(r) + 1;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const lx = x + dx - bx,
              ly = y + dy - by;
            if (lx >= 0 && lx < CHUNK && ly >= 0 && ly < CHUNK) out[ly * CHUNK + lx] = step;
          }
      }
    return out;
  }

  /** Facilities view: for every tile of the plot at (bx, by) on a home's lot, 1 school and park nearby, 2 no park, 3 no
   *  school, 4 neither (0: no home), with the server's rules (sim.ts parkNear, the school's reach). */
  private facilities(bx: number, by: number): Uint8Array {
    const out = new Uint8Array(CHUNK * CHUNK);
    const M = PARK_REACH + 1, // (lot centres just outside the plot still cover its edge tiles)
      W = CHUNK + 2 * M,
      x0 = bx - M,
      y0 = by - M;
    const parks = new Int32Array((W + 1) * (W + 1)); // box sums of the park-like tiles
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++) {
        const v = this.get(x0 + x, y0 + y);
        const park = isParkLike(v) || (isCustomTile(v) && this.parkBuildingAt(x0 + x, y0 + y)) ? 1 : 0;
        const o = (y + 1) * (W + 1) + (x + 1);
        parks[o] = park + parks[o - (W + 1)] + parks[o - 1] - parks[o - (W + 1) - 1];
      }
    const parkNear = (x: number, y: number): boolean => {
      const xa = Math.max(0, x - x0 - PARK_REACH),
        ya = Math.max(0, y - y0 - PARK_REACH),
        xb = Math.min(W, x - x0 + PARK_REACH + 1),
        yb = Math.min(W, y - y0 + PARK_REACH + 1);
      return parks[yb * (W + 1) + xb] - parks[ya * (W + 1) + xb] - parks[yb * (W + 1) + xa] + parks[ya * (W + 1) + xa] > 0;
    };
    for (let y = by - 1; y <= by + CHUNK; y++)
      for (let x = bx - 1; x <= bx + CHUNK; x++) {
        const v = this.get(x, y);
        if (!(v & ZONEBIT) || !isResZone(v)) continue;
        const school = this.schoolCover.has(y * 65536 + x) || this.uniSchoolCover.has(y * 65536 + x),
          park = parkNear(x, y);
        const step = school ? (park ? 1 : 2) : park ? 3 : 4;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const lx = x + dx - bx,
              ly = y + dy - by;
            if (lx >= 0 && lx < CHUNK && ly >= 0 && ly < CHUNK) out[ly * CHUNK + lx] = step;
          }
      }
    return out;
  }

  /** Density step 1..5 for every tile of the plot at (bx, by) from the people on its lot (0: nobody). */
  private density(bx: number, by: number): Uint8Array {
    const out = new Uint8Array(CHUNK * CHUNK);
    // lot centres just outside the plot still cover its edge tiles
    for (let y = by - 1; y <= by + CHUNK; y++)
      for (let x = bx - 1; x <= bx + CHUNK; x++) {
        const v = this.get(x, y);
        if (!(v & ZONEBIT)) continue;
        const people = this.lotPeople(v, x, y);
        if (!people) continue;
        const step = Math.min(DENSITY.length, Math.ceil(people / DENSITY_STEP));
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const lx = x + dx - bx,
              ly = y + dy - by;
            if (lx >= 0 && lx < CHUNK && ly >= 0 && ly < CHUNK) out[ly * CHUNK + lx] = step;
          }
      }
    return out;
  }

  /** People on the 3x3 lot centred at (x, y), weighted like the city population (displayPopulation). */
  private lotPeople(v: number, x: number, y: number): number {
    const id = v & LOMASK;
    if (id === FREEZ) {
      let houses = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && isHouse(this.get(x + dx, y + dy))) houses++;
      return displayPopulation(houses, 0, 0);
    }
    if (id >= RZB && id < HOSPITALBASE) return displayPopulation(resZonePop(id), 0, 0);
    if (id >= CZB && id <= COMLAST) return displayPopulation(0, comZonePop(id), 0);
    if (id >= IZB && id <= INDLAST) return displayPopulation(0, 0, indZonePop(id));
    return 0;
  }

  /**
   * Land value 0..3 for every tile of the plot at (bx, by), with the server's rules (sim.ts landValue):
   * +1 park/forest/water within 3 tiles, +1 no industry within 12, +1 commerce within 8, +1 bike lanes within 3
   * (BIKE_LAND_VALUE_RANGE), +1 near a powered school
   * or Christmas tree, -1 (-2 when severe: crimeLandValueLoss) for a high-crime
   * own city outside police cover. An own city below SMOG_FROM_PEAK feels no industry or smog. Box sums keep it to
   * O(1) per tile.
   */
  private landValues(bx: number, by: number): Uint8Array {
    const M = 12,
      W = CHUNK + 2 * M,
      x0 = bx - M,
      y0 = by - M;
    const nat = new Int32Array((W + 1) * (W + 1)),
      ind = new Int32Array((W + 1) * (W + 1)),
      com = new Int32Array((W + 1) * (W + 1)),
      bike = new Int32Array((W + 1) * (W + 1));
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++) {
        const v = this.get(x0 + x, y0 + y),
          id = v & LOMASK;
        const o = (y + 1) * (W + 1) + (x + 1),
          up = y * (W + 1) + (x + 1),
          left = o - 1,
          diag = up - 1;
        const n = isTree(v) || isWater(v) || (id >= 40 && id <= 43) ? 1 : 0;
        nat[o] = n + nat[up] + nat[left] - nat[diag];
        ind[o] = (isIndZone(v) ? 1 : 0) + ind[up] + ind[left] - ind[diag];
        com[o] = (isComZone(v) ? 1 : 0) + com[up] + com[left] - com[diag];
        bike[o] = (isBikeRoad(v) ? 1 : 0) + bike[up] + bike[left] - bike[diag];
      }
    const box = (a: Int32Array, x: number, y: number, r: number) => {
      const xa = x - r,
        ya = y - r,
        xb = x + r + 1,
        yb = y + r + 1;
      return a[yb * (W + 1) + xb] - a[ya * (W + 1) + xb] - a[yb * (W + 1) + xa] + a[ya * (W + 1) + xa];
    };
    const out = new Uint8Array(CHUNK * CHUNK);
    const smog = this.pollution(bx, by);
    const own = this.isOwn(Math.floor(bx / CHUNK), Math.floor(by / CHUNK));
    const crimeLoss = own ? crimeLandValueLoss(this.crime) : 0;
    const smogFelt = !own || this.peak >= SMOG_FROM_PEAK;
    for (let i = 0; i < out.length; i++) {
      const lx = i % CHUNK,
        ly = Math.floor(i / CHUNK),
        x = lx + M,
        y = ly + M;
      let val = 0;
      if (box(nat, x, y, 3) > 0) val++;
      if (box(ind, x, y, 12) === 0 || !smogFelt) val++;
      if (box(com, x, y, 8) > 0) val++;
      if (box(bike, x, y, BIKE_LAND_VALUE_RANGE) > 0) val++;
      const wx = bx + lx,
        wy = by + ly;
      if (smogFelt && smog[i] >= POLLUTION_HIGH) val--;
      if (smogFelt && smog[i] >= POLLUTION_SEVERE) val--;
      if (this.schoolCover.has(wy * 65536 + wx)) val++;
      if (this.xmasCover.has(wy * 65536 + wx)) val++;
      if (crimeLoss && !this.policeCover.has(wy * 65536 + wx)) val -= crimeLoss;
      // (The server also adds a per-lot random step to vary building looks; the overlay leaves it out so
      // it shows the underlying value as smooth areas rather than speckle.)
      out[i] = Math.max(0, Math.min(3, val));
    }
    return out;
  }
}
