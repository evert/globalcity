// What a farm grows and what things cost there (farm.ts has the rules). Names and other texts: copy/farm.ts.

export type CropId = 'wheat' | 'canola' | 'corn' | 'soy' | 'potato' | 'clover';
/** A year of a field's plan: a crop, or nothing. */
export type FarmStep = CropId | 'rest';
export interface Crop {
  id: CropId;
  /** warmth it needs to ripen, degree-days above `base` */
  need: number;
  base: number;
  /** sown once the week is this warm, and not after this day of the year */
  sowTemp: number;
  sowBy: number;
  /** t/ha at best, $/t, $/ha to sow */
  best: number;
  price: number;
  cost: number;
  /** nitrogen it takes up, and leaves behind, kg/ha */
  takes: number;
  leaves: number;
  /** what a dry day costs it */
  thirst: number;
  /** frost it stands, degC */
  frost: number;
  /** ground it likes best, 0 clay to 1 sand */
  ground: number;
  /** how fast its pest grows, a day */
  pest: number;
  /** price swings; share lost in store a day */
  swing: number;
  /** how deep its market is: a full harvest of this many hectares sold at once takes the price down by a quarter */
  deep: number;
  rots: number;
  /** steps to harvest a tile */
  work: number;
}
const crop = (id: CropId, c: Omit<Crop, 'id'>): Crop => ({ id, ...c });
/** In the order of their tiles (tiles.ts CROPBASE) and of every list by crop in a farm's state: add new ones at the end. */
// prettier-ignore
export const CROPS: readonly Crop[] = [
  crop('wheat', { need: 1500, base: 0, sowTemp: 5, sowBy: 150, best: 5.6, price: 240, cost: 430, takes: 105, leaves: 0, thirst: 0.011, frost: -8, ground: 0.35, pest: 0.026, swing: 0.2, deep: 800, rots: 0, work: 2 }),
  crop('canola', { need: 1050, base: 5, sowTemp: 6, sowBy: 155, best: 3.3, price: 520, cost: 560, takes: 120, leaves: 0, thirst: 0.013, frost: -5, ground: 0.4, pest: 0.034, swing: 0.24, deep: 600, rots: 0, work: 2 }),
  crop('corn', { need: 1080, base: 10, sowTemp: 11, sowBy: 160, best: 11, price: 190, cost: 740, takes: 150, leaves: 0, thirst: 0.018, frost: -2.5, ground: 0.4, pest: 0.026, swing: 0.22, deep: 800, rots: 0, work: 2 }),
  crop('soy', { need: 930, base: 10, sowTemp: 12, sowBy: 172, best: 3.4, price: 470, cost: 420, takes: 25, leaves: 55, thirst: 0.013, frost: -2.5, ground: 0.45, pest: 0.027, swing: 0.22, deep: 600, rots: 0, work: 2 }),
  crop('potato', { need: 1200, base: 5, sowTemp: 8, sowBy: 160, best: 44, price: 195, cost: 3100, takes: 150, leaves: 0, thirst: 0.021, frost: -3, ground: 0.7, pest: 0.04, swing: 0.42, deep: 200, rots: 0.004, work: 5 }),
  crop('clover', { need: 950, base: 5, sowTemp: 5, sowBy: 180, best: 7.5, price: 95, cost: 130, takes: 0, leaves: 105, thirst: 0.007, frost: -12, ground: 0.3, pest: 0, swing: 0.15, deep: 400, rots: 0, work: 2 }),
];
export const CROP = Object.fromEntries(CROPS.map((c) => [c.id, c])) as Record<CropId, Crop>;
export const CROP_INDEX = Object.fromEntries(CROPS.map((c, i) => [c.id, i])) as Record<CropId, number>;
export const isCropId = (v: unknown): v is CropId => typeof v === 'string' && Object.hasOwn(CROP, v);
export const isFarmStep = (v: unknown): v is FarmStep => v === 'rest' || isCropId(v);

export type AnimalId = 'cow';
/** An animal kept in a barn and let out on pasture; what it gives is sold day by day. */
export interface Animal {
  id: AnimalId;
  /** its barn, and how many live in one */
  barn: FarmBuildingKind;
  holds: number;
  /** how many are bought or sold at a time */
  lot: number;
  /** $: to buy one, what one sells for, a year's care of one */
  price: number;
  back: number;
  keep: number;
  /** tonnes of dry feed a year */
  eats: number;
  gives: 'milk';
  /** tonnes of it a year when well fed, $/t, its price's swings, and how far a tonne pushes the price down */
  makes: number;
  worth: number;
  swing: number;
  push: number;
  /** nitrogen it leaves, kg a year */
  dung: number;
}
/** In the order of a farm's herds (FarmState.herds): add new ones at the end. */
export const ANIMALS: readonly Animal[] = [
  {
    id: 'cow',
    barn: 'cowbarn',
    holds: 100,
    lot: 10,
    price: 1200,
    back: 800,
    keep: 1750,
    eats: 5,
    gives: 'milk',
    makes: 7,
    worth: 440,
    swing: 0.05,
    push: 0.00015,
    dung: 100,
  },
];
export const isAnimalId = (v: unknown): v is AnimalId => ANIMALS.some((a) => a.id === v);
/** Pasture: tonnes of dry grass a hectare at its fullest, how fast it grows, $ a tonne for feed bought in, and the tiles
 *  round a barn that its manure reaches. */
export const GRASS_T = 2.4,
  GRASS_GROWS = 0.045,
  FEED_PRICE = 210,
  DUNG_REACH = 8;

/** hectares a tile */
export const FARM_HA = 2.25;
/** $: buildings and machines; a tile cleared of trees, of fenced pasture, of track, of road; a year's upkeep, and each tractor's after the
 *  first; a mm of water on a tile; a lot */
export const FARM_COST = {
  clear: 340,
  tractor: 120_000,
  silo: 60_000,
  pump: 45_000,
  cowbarn: 70_000,
  pasture: 400,
  track: 300,
  road: 2500,
  keep: 38_000,
  tractorKeep: 9000,
  water: 2.25,
  lot: 150_000,
  /** each lot more the farm has makes the next dearer by this share */
  lotMore: 1,
} as const;
export const FARM_START_MONEY = 140_000;
/** no buying or sowing on credit past this */
export const FARM_DEBT = -150_000;
export const FARM_INTEREST = 0.08;
/** tonnes the barn holds, and a silo */
export const BARN_T = 400,
  SILO_T = 1500;
/** tiles a pump waters round it, and how far from open water it may stand */
export const PUMP_REACH = 9,
  PUMP_SHORE = 2.3;
export const FARM_PLAN_MAX = 6,
  FARM_FIELDS_MAX = 60,
  FARM_TRACTORS_MAX = 12;

export type FarmBuildingKind = 'home' | 'silo' | 'pump' | 'cowbarn';
/** what a farmer can put down */
export type FarmPlaced = Exclude<FarmBuildingKind, 'home'>;
export const isFarmPlaced = (v: unknown): v is FarmPlaced => typeof v === 'string' && v !== 'home' && Object.hasOwn(FARM_BUILDINGS, v);
/** What a farm builds, each a building of the custom layer (tools.ts CUSTOM_BUILDINGS: its size and picture). */
export const FARM_BUILDINGS: Record<FarmBuildingKind, { custom: string; w: number; h: number }> = {
  home: { custom: 'farmhouse', w: 4, h: 3 },
  silo: { custom: 'farmsilo', w: 2, h: 2 },
  pump: { custom: 'farmpump', w: 1, h: 1 },
  cowbarn: { custom: 'farmcowbarn', w: 3, h: 2 },
};
