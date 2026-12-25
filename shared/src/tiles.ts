// Tile numbering, flag bits and connection tables follow Micropolis
// (the GPLv3 release of SimCity Classic by Electronic Arts / Don Hopkins).
// See ATTRIBUTION.md. Values verified against MicropolisCore/src/MicropolisEngine/src micropolis.h,
// connect.cpp (Road/Rail/WireTable), generate.cpp and zone.cpp. Note: the engine's COMLAST is 609;
// 611 is kept here because tiles 610-611 belong to the last commercial building.

// ---- the tile value ----
// 32 bits: the tile kind in bits 0-15 (LOMASK: 65,536 kinds; Micropolis' own are 0-1023), its flags in bits
// 16-21 (ZONEBIT ... PWRBIT, Micropolis' six, which sat at bits 10-15 of its 16-bit tile) and 22 (BURIEDBIT,
// GlobalCity's: since save format 3; before, bits 22-30 held an old look, looks.ts). Bits 23-30 are unused. A value
// stays below 2^31, so it never turns negative in JavaScript's 32-bit bit operations.
// Code names the parts (LOMASK, the flags, LOOK_BITS), never their positions.
import { copy } from './copy/index.ts';

export const LOMASK = 0xffff; // tile kind mask
export const FLAG_SHIFT = 16;
export const ZONEBIT = 0x01 << FLAG_SHIFT; // tile is the centre/hot-spot of a zone or building
export const ANIMBIT = 0x02 << FLAG_SHIFT; // tile is animated
export const BULLBIT = 0x04 << FLAG_SHIFT; // tile is bulldozable
export const BURNBIT = 0x08 << FLAG_SHIFT; // tile is burnable
export const CONDBIT = 0x10 << FLAG_SHIFT; // tile conducts power
export const PWRBIT = 0x20 << FLAG_SHIFT; // tile is powered
export const ALLBITS = 0x3f << FLAG_SHIFT;
/** a buried power line runs under the tile (BURIEDBASE): it conducts whatever stands on it, and shows the line when
 *  it is bare ground again (the server's World.set keeps the bit through every change but digging the line up) */
export const BURIEDBIT = 0x40 << FLAG_SHIFT;
/** Every bit a tile value has: its kind and flags. */
export const TILE_BITS = LOMASK | ALLBITS | BURIEDBIT;
/** Tile kinds that have pictures (tiles.png, recoloured per biome: looks.ts): Micropolis' 0-1023 and the
 *  parks after them (PARKBASE). The sheets
 *  are laid out in blocks of this many, not of the 65,536 kinds a tile can name; a kind beyond them draws as bare
 *  ground until its art is added (and this grows). */
export const ART_KINDS = 1680; // Micropolis' 1024, two rows of 16 from PARKBASE (parks, burnt woods), bike lanes (BIKE_GREEN_BASE), roundabouts, fire stations, buried power lines, diagonal track, (a free row,) sinkholes
/** Where kind `k`'s picture is in the plain sheet: itself, or bare ground for a kind without art yet. */
export const artKind = (k: number): number => (k < ART_KINDS ? k : 0);
/** A tile value saved before the kind was widened (Micropolis' 16 bits: kind 0-9, flags 10-15) in today's layout. */
export const fromMicropolis16 = (v: number): number => (v & 0x3ff) | (((v >>> 10) & 0x3f) << FLAG_SHIFT);
export const BLBNBIT = BULLBIT | BURNBIT;
export const BLBNCNBIT = BULLBIT | BURNBIT | CONDBIT;
export const BNCNBIT = BURNBIT | CONDBIT;

// ---- terrain ----
export const DIRT = 0;
export const RIVER = 2;
export const REDGE = 3;
export const CHANNEL = 4;
export const FIRSTRIVEDGE = 5;
export const LASTRIVEDGE = 20;
export const WATER_LOW = RIVER;
export const WATER_HIGH = LASTRIVEDGE;
export const TREEBASE = 21;
export const WOODS_LOW = TREEBASE;
export const LASTTREE = 36;
export const WOODS = 37;
export const WOODS_HIGH = 39;
export const WOODS2 = 40;
export const WOODS3 = 41;
export const WOODS4 = 42;
export const WOODS5 = 43;
export const RUBBLE = 44;
export const LASTRUBBLE = 47;
export const FLOOD = 48;
export const LASTFLOOD = 51;
export const RADTILE = 52;
export const FIRE = 56;
export const FIREBASE = FIRE;
export const LASTFIRE = 63;

// ---- roads ----
export const HBRIDGE = 64;
export const ROADBASE = HBRIDGE;
export const VBRIDGE = 65;
export const ROADS = 66; // horizontal
export const ROADS2 = 67; // vertical
export const ROADS3 = 68;
export const ROADS4 = 69;
export const ROADS5 = 70;
export const ROADS6 = 71;
export const ROADS7 = 72;
export const ROADS8 = 73;
export const ROADS9 = 74;
export const ROADS10 = 75;
export const INTERSECTION = 76;
export const HROADPOWER = 77;
export const VROADPOWER = 78;
export const BRWH = 79;
export const LTRFBASE = 80; // light traffic
export const BRWV = 95;
export const HTRFBASE = 144; // heavy traffic
export const LASTROAD = 206;

// ---- power lines ----
export const HPOWER = 208; // underwater power line; NB: the art runs north-south despite the Micropolis name
export const POWERBASE = HPOWER;
export const VPOWER = 209; // underwater power line; NB: the art runs east-west despite the Micropolis name
export const LHPOWER = 210;
export const LVPOWER = 211;
export const LVPOWER2 = 212;
export const LVPOWER3 = 213;
export const LVPOWER4 = 214;
export const LVPOWER5 = 215;
export const LVPOWER6 = 216;
export const LVPOWER7 = 217;
export const LVPOWER8 = 218;
export const LVPOWER9 = 219;
export const LVPOWER10 = 220;
export const RAILHPOWERV = 221;
export const RAILVPOWERH = 222;
export const POWER_LOW = POWERBASE;
export const POWER_HIGH = RAILVPOWERH;
export const LASTPOWER = RAILVPOWERH;

// ---- rail ----
export const HRAIL = 224;
export const RAILBASE = HRAIL;
export const VRAIL = 225;
export const LHRAIL = 226;
export const LVRAIL = 227;
export const LVRAIL2 = 228;
export const LVRAIL3 = 229;
export const LVRAIL4 = 230;
export const LVRAIL5 = 231;
export const LVRAIL6 = 232;
export const LVRAIL7 = 233;
export const LVRAIL8 = 234;
export const LVRAIL9 = 235;
export const LVRAIL10 = 236;
export const HRAILROAD = 237;
export const VRAILROAD = 238;
export const RAIL_LOW = RAILBASE;
export const RAIL_HIGH = VRAILROAD;
export const LASTRAIL = VRAILROAD;

// ---- zones ----
export const RESBASE = 240; // 3x3 empty residential zone, centre = FREEZ
export const FREEZ = 244;
export const HOUSE = 249; // 12 single-tile houses (249..260) that grow inside an empty res zone
export const LHTHR = HOUSE;
export const HHTHR = 260;
export const RZB = 265; // centre of first full residential building; 16 variants (4 density x 4 value) of 9 tiles
export const HOSPITALBASE = 405;
export const HOSPITAL = 409;
export const CHURCHBASE = 414;
export const CHURCH = 418;
export const COMBASE = 423; // 3x3 empty commercial zone, centre = COMCLR
export const COMCLR = 427;
export const CZB = 436; // centre of first commercial building; 20 variants (5 density x 4 value)
export const COMLAST = 611;
export const INDBASE = 612; // 3x3 empty industrial zone, centre = INDCLR
export const INDCLR = 616;
export const IZB = 625; // centre of first industrial building; 8 variants (4 density x 2 value)
export const INDLAST = 692;
export const PORTBASE = 693; // 4x4
export const PORT = 698;
export const LASTPORT = 708;
export const AIRPORTBASE = 709; // 6x6
export const RADAR = 711;
export const AIRPORT = 716;
export const LASTAIRPORT = 744;
export const COALBASE = 745; // 4x4
export const POWERPLANT = 750;
export const LASTPOWERPLANT = 760;
export const FIRESTBASE = 761; // 3x3
export const FIRESTATION = 765;
export const POLICESTBASE = 770; // 3x3
export const POLICESTATION = 774;
export const STADIUMBASE = 779; // 4x4
export const STADIUM = 784;
export const FULLSTADIUMBASE = 795;
export const FULLSTADIUM = 800;
export const NUCLEARBASE = 811; // 4x4
export const NUCLEAR = 816;
export const LASTZONE = 826;

// ---- animation / misc ----
export const LIGHTNINGBOLT = 827;
export const HBRDG0 = 828;
export const HBRDG3 = 831;
export const RADAR0 = 832;
export const RADAR7 = 839;
export const FOUNTAIN = 840;
export const INDBASE2 = 844;
export const TELEBASE = 844;
export const TELELAST = 851;
export const SMOKEBASE = 852;
export const TINYEXP = 860;
export const SOMETINYEXP = 864;
export const LASTTINYEXP = 867;
export const TINYEXPLAST = 883;
export const COALSMOKE1 = 916;
export const COALSMOKE2 = 920;
export const COALSMOKE3 = 924;
export const COALSMOKE4 = 928;
export const FOOTBALLGAME1 = 932;
export const FOOTBALLGAME2 = 940;
export const VBRDG0 = 948;
export const VBRDG3 = 951;
export const NUKESWIRL1 = 952;
export const NUKESWIRL4 = 955;
// GlobalCity additions after the original 960 Micropolis tiles (one 16-tile row each in tiles.png).
export const CITYHALLBASE = 960; // 4x4 city hall (art: art/prototype/civic/city_hall.py)
export const CITYHALL = 965; // centre (hot-spot at 1,1)
export const LASTCITYHALL = 975;
export const SCHOOLBASE = 976; // 3x3 elementary school (art/prototype/civic/school.py)
export const SCHOOL = 980;
export const LASTSCHOOL = 984;
export const WINDBASE = 985; // 4x4 wind farm (art/prototype/utilities/wind_farm.py)
export const WINDFARM = 990;
export const LASTWIND = 1000;
export const OFFSHOREBASE = 1001; // 4x4 offshore wind farm, built on water (art/prototype/utilities/offshore_wind.py)
export const OFFSHORE = 1006;
export const LASTOFFSHORE = 1016;
// Custom-building layer: buildings drawn as whole images (any width x height), not tile by tile. The world
// stores two generic tiles (the hot-spot tile at footprint offset (1,1) carries ZONEBIT, the rest are fill)
// and the server's building registry records each building's kind, position and size.
export const CUSTOMFILL = 1017;
export const CUSTOMCENTRE = 1018;
// Underwater power line corners (GlobalCity additions, drawn by art/sheet/build_sheet.py in the style of
// 208/209), named by the two sides they connect.
export const UWPOWER_NE = 1019;
export const UWPOWER_SE = 1020;
export const UWPOWER_SW = 1021;
export const UWPOWER_NW = 1022;
export const TILE_COUNT = 1023;
// ---- parks (GlobalCity, beyond Micropolis' 1024 kinds) ----
// One tile each, drawn in art/prototype/parks (plain.py, parks.py) and copied into tiles.png from PARKBASE by
// art/sheet/build_sheet.py, in this order. The plain ones are mostly lawn, for big dragged parks; the special ones
// (no border either) turn up now and then among them.
export const PARK_PLAIN = ['lawn_a', 'lawn_b', 'lawn_c', 'lawn_mown', 'tree_one', 'tree_two', 'tree_big', 'bush', 'wildflowers', 'bench', 'lamp'] as const;
export const PARK_SPECIAL = ['flowerbeds', 'duckpond', 'playground', 'shadetree', 'gazebo', 'statue'] as const;
export const PARK_ART = [...PARK_PLAIN, ...PARK_SPECIAL] as const;
export const PARKBASE = 1024;
export const LASTPARK = PARKBASE + PARK_ART.length - 1;
export const PARK_SPECIALBASE = PARKBASE + PARK_PLAIN.length;
// ---- burnt woods (GlobalCity) ----
// What a forest leaves after a fire (art/prototype/terrain/burnt.py, copied into tiles.png by build_sheet.py): rubble
// to the game (isRubble: bulldozable, built on, and it grows back into the woods it was, even in a city in play).
export const BURNTBASE = 1041;
export const LASTBURNT = 1044;
export const isBurntKind = (id: number): boolean => id >= BURNTBASE && id <= LASTBURNT;
// ---- roads with bike lanes (GlobalCity) ----
// The road kinds again (ROADBASE..LASTROAD in the same order: the 16 pieces, then 4 frames of light and 4 of heavy
// traffic), drawn with bike lanes (art/prototype/roads/bikelanes.py), in three road sets: green, orange for cities
// that started in the Netherlands and blue for cities that started in Japan. To the game they are roads like any other (isRoad, pieces, traffic); only the
// sim's bike trips, upkeep and land value tell them apart (isBikeRoad). Bridges (pieces 0-1) never get bike lanes.
export const ROAD_KINDS = LASTROAD - ROADBASE + 1; // 143
export const BIKE_GREEN_BASE = 1056;
export const BIKE_ORANGE_BASE = 1200;
export const BIKE_BLUE_BASE = 1344;
/** A road set: 0 plain roads, 1 green bike lanes, 2 orange (the Netherlands), 3 blue (Japan). */
export type RoadSet = 0 | 1 | 2 | 3;
export const ROAD_SET_BASE: readonly number[] = [ROADBASE, BIKE_GREEN_BASE, BIKE_ORANGE_BASE, BIKE_BLUE_BASE];
/** The road set kind `id` belongs to, or -1 for anything that isn't a road. */
export const roadSetOf = (id: number): RoadSet | -1 => {
  if (id >= ROADBASE && id <= LASTROAD) return 0;
  if (id < BIKE_GREEN_BASE || id >= BIKE_BLUE_BASE + ROAD_KINDS) return -1;
  for (let s = 1; s <= 3; s++) if (id >= ROAD_SET_BASE[s] && id < ROAD_SET_BASE[s] + ROAD_KINDS) return s as RoadSet;
  return -1;
};
/** A road kind of any set as the plain road kind it mirrors (anything else unchanged). */
export const plainRoadId = (id: number): number => {
  const s = roadSetOf(id);
  return s > 0 ? id - ROAD_SET_BASE[s] + ROADBASE : id;
};
/** Plain road kind `plain` in road set `set`. */
export const inRoadSet = (plain: number, set: RoadSet): number => plain - ROADBASE + ROAD_SET_BASE[set];
/** Roundabout art (art/prototype/roads/roundabout.py): no tile is ever of these kinds; the renderer draws a ring of
 *  roads that makes a roundabout (roundabout.ts) with them. A row of 16 per road set. */
export const ROUNDABOUT_BASE = 1488;
/** Fire stations built up by their city's Venus landers (art/prototype/venus/firestation), 9 a look: no tile is ever of
 *  these kinds either; the renderer draws a city's fire stations with them. */
export const FIRE_STATION_BASE = 1552,
  FIRE_STATION_LOOKS = 3;
/** One of a fire station's nine tiles. */
export const isFireStationTile = (v: number): boolean => (v & LOMASK) >= FIRESTBASE && (v & LOMASK) < FIRESTBASE + 9;
/** The picture for fire station tile `v` in a city at this fire level (venus.ts). */
export const fireStationKind = (v: number, level: number): number => {
  const look = Math.min(level, FIRE_STATION_LOOKS);
  return look > 0 ? FIRE_STATION_BASE + (look - 1) * 9 + (v & LOMASK) - FIRESTBASE : v & LOMASK;
};
// ---- buried power lines (GlobalCity, researched: science.ts) ----
// Laid on bare ground only, drawn like the underwater line (art/sheet/build_sheet.py). One kind per shape: BURIEDBASE + the
// mask of the sides it links (N 1, E 2, S 4, W 8). To the game they are bare ground that conducts (isDirt): anything can
// be built on them, and the line stays under it (BURIEDBIT: it keeps conducting, and shows again when the ground is
// bare once more).
export const BURIEDBASE = 1584;
export const LASTBURIED = BURIEDBASE + 15;
export const isBuriedId = (id: number): boolean => id >= BURIEDBASE && id <= LASTBURIED;
/** Diagonal track (art/prototype/roads/diagonal_rail.py): no tile is ever of these kinds; the renderer draws a staircase
 *  of rail corners with them (raildiagonal.ts). 12, three a corner. */
export const RAIL_DIAGONAL_BASE = 1600;
// ---- sinkholes (GlobalCity, sinkhole.ts) ----
// One kind per shape: SINKHOLEBASE + the place in SINKHOLE_SHAPES of the sides and corners where the hole goes on, drawn
// by art/prototype/terrain/sinkhole.py. No flags: nothing burns, floods or is built there until it is filled in.
export const SINKHOLEBASE = 1632;
/** Every shape of a hole's tile: the sides where it goes on (N 1, E 2, S 4, W 8), and the corners (NE 16, SE 32, SW 64,
 *  NW 128) between two of them where it does too. */
export const SINKHOLE_SHAPES: readonly number[] = Array.from({ length: 256 }, (_, m) => m).filter((m) =>
  [3, 6, 12, 9].every((sides, k) => !(m & (16 << k)) || (m & sides) === sides),
);
export const LASTSINKHOLE = SINKHOLEBASE + SINKHOLE_SHAPES.length - 1; // 47 of them
export const isSinkholeId = (id: number): boolean => id >= SINKHOLEBASE && id <= LASTSINKHOLE;
export const isSinkhole = (v: number): boolean => isSinkholeId(v & LOMASK);
// ---- pipes on Mars (marspipe.ts) ----
// One kind per shape: PIPEBASE + the mask of the sides it goes on at (N 1, E 2, S 4, W 8), to pipe or into a building it
// ends at; then the four crossings, straight over a power line or track. Mars only, past the tile sheet (ART_KINDS): drawn
// as bare ground with Mars' own picture on it, as its track is (client marsfreight.ts).
export const PIPEBASE = 1696;
export const LASTPIPE = PIPEBASE + 15;
/** pipe east-west over a power line north-south; the other way; the same over track */
export const PIPEHPOWERV = PIPEBASE + 16;
export const PIPEVPOWERH = PIPEBASE + 17;
export const PIPEHRAILV = PIPEBASE + 18;
export const PIPEVRAILH = PIPEBASE + 19;
export const isPlainPipe = (id: number): boolean => id >= PIPEBASE && id <= LASTPIPE;
export const isPipe = (v: number): boolean => (v & LOMASK) >= PIPEBASE && (v & LOMASK) <= PIPEVRAILH;
/** The sides a pipe may go on at (a crossing: only straight on); 0: it is no pipe. */
export const pipeWays = (v: number): number => {
  const id = v & LOMASK;
  return isPlainPipe(id) ? 15 : id === PIPEHPOWERV || id === PIPEHRAILV ? 10 : id === PIPEVPOWERH || id === PIPEVRAILH ? 5 : 0;
};
// ---- farms (GlobalCity, farm.ts) ----
// Beyond ART_KINDS: their pictures aren't in the tile sheet but drawn by client/src/farmart.ts.
/** Dirt track, a farm's cheap road: TRACKBASE + the mask of the sides it joins (N 1, E 2, S 4, W 8): track, paved roads
 *  and the farm's yard. No city's traffic takes it (isRoad). */
export const TRACKBASE = 2032;
export const isTrackId = (id: number): boolean => id >= TRACKBASE && id < TRACKBASE + 16;
export const isTrack = (v: number): boolean => isTrackId(v & LOMASK);
/** A farm's field: FIELDBASE + how it looks (FIELD_LOOKS, times 24) + its ruts (0-2, times 8) + three bits of its
 *  field's number (two fields side by side show their border). */
export const FIELDBASE = 2048;
/** The looks: soil dry, wet, stubble, corn stubble; then for each crop (farmcrops.ts CROPS) 6 stages, sprouts to ripe, of
 *  4 states: healthy, poor, eaten by pests, killed by frost; then pasture (PASTURE_LOOK): lush, grazed, bare. */
export const FIELD_SOILS = 4,
  CROP_STAGES = 6,
  CROP_STATES = 4;
export const PASTURE_LOOK = FIELD_SOILS + 6 * CROP_STAGES * CROP_STATES;
export const FIELD_LOOKS = PASTURE_LOOK + 3;
export const LASTFIELD = FIELDBASE + FIELD_LOOKS * 24 - 1;
export const isFieldId = (id: number): boolean => id >= FIELDBASE && id <= LASTFIELD;
export const isFieldTile = (v: number): boolean => isFieldId(v & LOMASK);
export const fieldKind = (look: number, ruts: number, field: number): number => FIELDBASE + (look * 3 + ruts) * 8 + (field & 7);
export const describeField = (id: number): { look: number; ruts: number; field: number } => ({
  look: Math.floor((id - FIELDBASE) / 24),
  ruts: Math.floor((id - FIELDBASE) / 8) % 3,
  field: (id - FIELDBASE) & 7,
});
/** A farm's pasture: 0 lush, 1 grazed, 2 bare; -1: something else. */
export const pastureOf = (v: number): number => (isFieldTile(v) ? Math.max(-1, describeField(v & LOMASK).look - PASTURE_LOOK) : -1);
/** A buried power line on bare ground. */
export const isBuried = (v: number): boolean => isBuriedId(v & LOMASK);
/** A road with bike lanes (any colour). */
export const isBikeRoad = (v: number): boolean => roadSetOf(v & LOMASK) > 0;
/** A level crossing (road over rail): walking and cycling routes go over it (shared routes.ts). */
export const isLevelCrossing = (v: number): boolean => (v & LOMASK) === HRAILROAD || (v & LOMASK) === VRAILROAD;
/** One of the park tiles above (their lamps light at night without power: parks aren't wired). */
export const isParkKind = (id: number): boolean => id >= PARKBASE && id <= LASTPARK;
/** What Query calls each park tile. */
export const PARK_NAMES: Record<(typeof PARK_ART)[number], string> = {
  lawn_a: copy.tiles.parkNames.lawn_a,
  lawn_b: copy.tiles.parkNames.lawn_b,
  lawn_c: copy.tiles.parkNames.lawn_c,
  lawn_mown: copy.tiles.parkNames.lawn_mown,
  tree_one: copy.tiles.parkNames.tree_one,
  tree_two: copy.tiles.parkNames.tree_two,
  tree_big: copy.tiles.parkNames.tree_big,
  bush: copy.tiles.parkNames.bush,
  wildflowers: copy.tiles.parkNames.wildflowers,
  bench: copy.tiles.parkNames.bench,
  lamp: copy.tiles.parkNames.lamp,
  flowerbeds: copy.tiles.parkNames.flowerbeds,
  duckpond: copy.tiles.parkNames.duckpond,
  playground: copy.tiles.parkNames.playground,
  shadetree: copy.tiles.parkNames.shadetree,
  gazebo: copy.tiles.parkNames.gazebo,
  statue: copy.tiles.parkNames.statue,
};
/** Any underwater power line piece: the two straights (208/209) or a corner. */
export const isUnderwaterWireId = (t: number): boolean => t === HPOWER || t === VPOWER || (t >= UWPOWER_NE && t <= UWPOWER_NW);

// ---- connection tables (index = N:1 | E:2 | S:4 | W:8 of same-kind neighbours) ----
export const ROAD_TABLE: readonly number[] = [
  ROADS,
  ROADS2,
  ROADS,
  ROADS3,
  ROADS2,
  ROADS2,
  ROADS4,
  ROADS8,
  ROADS,
  ROADS6,
  ROADS,
  ROADS7,
  ROADS5,
  ROADS10,
  ROADS9,
  INTERSECTION,
];
export const RAIL_TABLE: readonly number[] = [
  LHRAIL,
  LVRAIL,
  LHRAIL,
  LVRAIL2,
  LVRAIL,
  LVRAIL,
  LVRAIL3,
  LVRAIL7,
  LHRAIL,
  LVRAIL5,
  LHRAIL,
  LVRAIL6,
  LVRAIL4,
  LVRAIL9,
  LVRAIL8,
  LVRAIL10,
];
export const WIRE_TABLE: readonly number[] = [
  LHPOWER,
  LVPOWER,
  LHPOWER,
  LVPOWER2,
  LVPOWER,
  LVPOWER,
  LVPOWER3,
  LVPOWER7,
  LHPOWER,
  LVPOWER5,
  LHPOWER,
  LVPOWER6,
  LVPOWER4,
  LVPOWER9,
  LVPOWER8,
  LVPOWER10,
];

// Shoreline smoothing (generate.cpp smoothRiver, REdTab). Index bit set = neighbour is neither dirt nor woods,
// same N/E/S/W bit order as above. The engine applies it to REDGE tiles.
export const RIVER_EDGE_TABLE: readonly number[] = [
  13 | BULLBIT,
  13 | BULLBIT,
  17 | BULLBIT,
  15 | BULLBIT,
  5 | BULLBIT,
  2,
  19 | BULLBIT,
  17 | BULLBIT,
  9 | BULLBIT,
  11 | BULLBIT,
  2,
  13 | BULLBIT,
  7 | BULLBIT,
  9 | BULLBIT,
  5 | BULLBIT,
  2,
];
// Tree smoothing (generate.cpp smoothTrees). Index bit set = neighbour is woods.
// Result 0 means the tree is removed; result != WOODS gets -8 on odd (x+y) for variety.
export const TREE_EDGE_TABLE: readonly number[] = [0, 0, 0, 34, 0, 0, 36, 35, 0, 32, 0, 33, 30, 31, 29, 37];

// ---- helpers ----
export const tileId = (v: number): number => v & LOMASK;
/** Bare ground: dirt, or a buried power line in it (BURIEDBASE). */
export const isDirt = (v: number): boolean => (v & LOMASK) === DIRT || isBuried(v);
export const isWater = (v: number): boolean => {
  const t = v & LOMASK;
  return t >= WATER_LOW && t <= WATER_HIGH;
};
/** Number of non-water tiles in one chunk's tiles (CHUNK*CHUNK values, row-major). */
export const chunkLandCount = (tiles: ArrayLike<number>): number => {
  let n = 0;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i] & LOMASK;
    if (t < WATER_LOW || t > WATER_HIGH) n++;
  }
  return n;
};
export const isTree = (v: number): boolean => {
  const t = v & LOMASK;
  return t >= WOODS_LOW && t <= WOODS_HIGH;
};
export const isRubble = (v: number): boolean => {
  const t = v & LOMASK;
  return (t >= RUBBLE && t <= LASTRUBBLE) || (t >= BURNTBASE && t <= LASTBURNT);
};
export const isRoad = (v: number): boolean => roadSetOf(v & LOMASK) >= 0; // bike lanes too (ROAD_SET_BASE)
export const isRail = (v: number): boolean => {
  const t = v & LOMASK;
  return (t >= RAIL_LOW && t <= RAIL_HIGH) || t === RAILHPOWERV || t === RAILVPOWERH || t === PIPEHRAILV || t === PIPEVRAILH;
};
export const isWire = (v: number): boolean => {
  const t = v & LOMASK;
  const r = plainRoadId(t); // a road/wire crossing with bike lanes too
  return (
    (t >= POWER_LOW && t <= POWER_HIGH) ||
    r === HROADPOWER ||
    r === VROADPOWER ||
    (t >= UWPOWER_NE && t <= UWPOWER_NW) ||
    t === PIPEHPOWERV ||
    t === PIPEVPOWERH
  );
};
export const isZoneCenter = (v: number): boolean => (v & ZONEBIT) !== 0;
export const isPowered = (v: number): boolean => (v & PWRBIT) !== 0;
export const isConductive = (v: number): boolean => (v & CONDBIT) !== 0;
export const isBulldozable = (v: number): boolean => (v & BULLBIT) !== 0;
/** Infrastructure built over water: road bridges (incl. drawbridge pieces), underwater power lines and rail.
 *  Removing one must leave water behind, never land. */
export const isOverWater = (v: number): boolean => {
  const t = v & LOMASK;
  return (
    t === HBRIDGE ||
    t === VBRIDGE ||
    t === BRWH ||
    t === BRWV ||
    isUnderwaterWireId(t) ||
    t === HRAIL ||
    t === VRAIL ||
    (t >= HBRDG0 && t <= HBRDG3) ||
    (t >= VBRDG0 && t <= VBRDG3)
  );
};
export const isHouse = (v: number): boolean => {
  const t = v & LOMASK;
  return t >= HOUSE && t <= HHTHR;
};
/** True for any tile that is part of a multi-tile zone/building (240..826, excluding single-tile houses). */
export const isZoneTile = (v: number): boolean => {
  const t = v & LOMASK;
  return (t >= RESBASE && t <= LASTZONE && !(t >= HOUSE && t <= HHTHR)) || (t >= CITYHALLBASE && t <= CUSTOMCENTRE);
};
export const isResZone = (v: number): boolean => {
  const t = v & LOMASK;
  return t >= RESBASE && t <= HOSPITALBASE - 1;
};
export const isComZone = (v: number): boolean => {
  const t = v & LOMASK;
  return t >= COMBASE && t <= COMLAST;
};
export const isIndZone = (v: number): boolean => {
  const t = v & LOMASK;
  return t >= INDBASE && t <= INDLAST;
};

/** Footprint side length of the building whose centre tile id is `t` (3, 4 or 6), or 0 if not a centre-able id. */
export function zoneSizeForCenter(t: number): number {
  t &= LOMASK;
  if (t >= PORTBASE && t <= LASTPORT) return 4;
  if (t >= CITYHALLBASE && t <= LASTCITYHALL) return 4;
  if (t >= SCHOOLBASE && t <= LASTSCHOOL) return 3;
  if (t >= WINDBASE && t <= LASTOFFSHORE) return 4;
  if (t >= AIRPORTBASE && t <= LASTAIRPORT) return 6;
  if (t >= COALBASE && t <= LASTPOWERPLANT) return 4;
  if (t >= STADIUMBASE && t <= FULLSTADIUMBASE + 15) return 4;
  if (t >= NUCLEARBASE && t <= LASTZONE) return 4;
  if (t >= RESBASE && t <= LASTZONE) return 3;
  return 0;
}

/** Residential building population (Micropolis getResZonePop). */
export const resZonePop = (centerTile: number): number => (Math.floor(((centerTile & LOMASK) - RZB) / 9) % 4) * 8 + 16;
/** Commercial building population (getComZonePop). */
export const comZonePop = (centerTile: number): number => (Math.floor(((centerTile & LOMASK) - CZB) / 9) % 5) + 1;
/** Industrial building population (getIndZonePop). */
export const indZonePop = (centerTile: number): number => (Math.floor(((centerTile & LOMASK) - IZB) / 9) % 4) + 1;

/** Centre tile id for a residential building of density 0..3 and land value 0..3. */
export const resBuildingCenter = (density: number, value: number): number => (value * 4 + density) * 9 + RZB;
/** Centre tile id for a commercial building of density 0..4 and land value 0..3. */
export const comBuildingCenter = (density: number, value: number): number => (value * 5 + density) * 9 + CZB;
/** Centre tile id for an industrial building of density 0..3 and land value 0..1. */
export const indBuildingCenter = (density: number, value: number): number => (value * 4 + density) * 9 + IZB;

/** Displayed city population from the three zone pop counters (Micropolis getPopulation). */
export const displayPopulation = (resPop: number, comPop: number, indPop: number): number => (resPop + (comPop + indPop) * 8) * 20;

/** Offshore wind farm tiles: built on water, revert to water (not rubble) when removed. */
export const isOffshoreTile = (v: number): boolean => {
  const t = v & LOMASK;
  return t >= OFFSHOREBASE && t <= LASTOFFSHORE;
};
export const isCustomTile = (v: number): boolean => {
  const t = v & LOMASK;
  return t === CUSTOMFILL || t === CUSTOMCENTRE;
};

if (LASTPARK >= ART_KINDS || LASTBURNT >= ART_KINDS || LASTBURIED >= ART_KINDS || LASTSINKHOLE >= ART_KINDS)
  throw new Error('tiles.ts: the GlobalCity tiles run past ART_KINDS; grow it');
