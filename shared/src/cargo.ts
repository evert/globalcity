// What a plane or ship is carrying. Purely cosmetic and deterministic: derived from the trip's stable key,
// so every player who queries the same ship sees the same cargo.

import { copy } from './copy/index.ts';

function hash(str: string, n: number): number {
  let h = 2166136261 ^ n;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return h >>> 0;
}

const SHIPS: { kind: string; unit: string; min: number; max: number; goods: string[] }[] = [
  {
    kind: copy.cargo.ships.ContainerShip.kind,
    unit: copy.cargo.ships.ContainerShip.unit,
    min: 800,
    max: 9000,
    goods: [
      copy.cargo.ships.ContainerShip.goods.electronics,
      copy.cargo.ships.ContainerShip.goods.clothing,
      copy.cargo.ships.ContainerShip.goods.furniture,
      copy.cargo.ships.ContainerShip.goods.toys,
      copy.cargo.ships.ContainerShip.goods.machineParts,
      copy.cargo.ships.ContainerShip.goods.householdGoods,
    ],
  },
  {
    kind: copy.cargo.ships.BulkCarrier.kind,
    unit: copy.cargo.ships.BulkCarrier.unit,
    min: 20000,
    max: 90000,
    goods: [
      copy.cargo.ships.BulkCarrier.goods.grain,
      copy.cargo.ships.BulkCarrier.goods.ironOre,
      copy.cargo.ships.BulkCarrier.goods.coal,
      copy.cargo.ships.BulkCarrier.goods.timber,
      copy.cargo.ships.BulkCarrier.goods.fertiliser,
    ],
  },
  {
    kind: copy.cargo.ships.Tanker.kind,
    unit: copy.cargo.ships.Tanker.unit,
    min: 30000,
    max: 120000,
    goods: [copy.cargo.ships.Tanker.goods.crudeOil, copy.cargo.ships.Tanker.goods.diesel, copy.cargo.ships.Tanker.goods.liquefiedGas],
  },
  { kind: copy.cargo.ships.CarCarrier.kind, unit: copy.cargo.ships.CarCarrier.unit, min: 1500, max: 6000, goods: [copy.cargo.ships.CarCarrier.goods.newCars] },
  {
    kind: copy.cargo.ships.ReeferShip.kind,
    unit: copy.cargo.ships.ReeferShip.unit,
    min: 3000,
    max: 12000,
    goods: [copy.cargo.ships.ReeferShip.goods.bananas, copy.cargo.ships.ReeferShip.goods.frozenFish, copy.cargo.ships.ReeferShip.goods.fruit],
  },
];

const round = (n: number, step: number): number => Math.max(step, Math.round(n / step) * step);

export interface Cargo {
  kind: string;
  amount: number;
  unit: string;
  goods: string;
}

/** Ship type and load for a voyage key. */
export function shipCargo(key: string): Cargo {
  const t = SHIPS[hash(key, 1) % SHIPS.length];
  const amount = round(t.min + ((hash(key, 2) % 1000) / 1000) * (t.max - t.min), t.unit === 'containers' || t.unit === 'cars' ? 50 : 500);
  return { kind: t.kind, amount, unit: t.unit, goods: t.goods[hash(key, 3) % t.goods.length] };
}

/** Flight number, passengers and freight for a flight key. */
export function flightLoad(key: string): { flight: string; passengers: number; freightT: number; freight: string } {
  const freight = [
    copy.cargo.flightLoad.mail,
    copy.cargo.flightLoad.medicine,
    copy.cargo.flightLoad.flowers,
    copy.cargo.flightLoad.electronics,
    copy.cargo.flightLoad.freshFish,
    copy.cargo.flightLoad.luggage,
  ];
  return {
    flight: `GC ${100 + (hash(key, 4) % 900)}`,
    passengers: 60 + (hash(key, 5) % 300),
    freightT: 1 + (hash(key, 6) % 20),
    freight: freight[hash(key, 7) % freight.length],
  };
}
