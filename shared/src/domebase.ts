// The domes of a Mars base together (docs/mars-colony.md, "Life support"): who lives in them, who works in their
// greenhouses, and a life step of them all (domelife.ts has one dome's). Pure: the server keeps a BaseDome for each dome
// on the plot (marsbase.ts).
import type { PipedTo } from './marspipe.ts';
import { cleanRooms, domeJobs, isDomeId, type DomeId, type DomeRoom } from './dome.ts';
import {
  DOME_STOCKS,
  bedsOpen,
  cleanDomeLife,
  daysLeft,
  domeFlows,
  domeHolds,
  domeStep,
  mustLeave,
  newDomeLife,
  type DomeLife,
  type DomeStock,
} from './domelife.ts';

export interface BaseDome {
  id: DomeId;
  rooms: DomeRoom[];
  life: DomeLife;
  /** of the base's crew, those living there; and of them, those at work in its greenhouses */
  people: number;
  workers: number;
  /** it has run out of water or food and they had no bed elsewhere: they live on the base's stocks */
  short?: true;
}
export const newDome = (id: DomeId): BaseDome => ({ id, rooms: [], life: newDomeLife(), people: 0, workers: 0 });
/** A saved dome, whatever is in the save; null: none. */
export function cleanDome(v: unknown): BaseDome | null {
  const o = (v ?? {}) as Partial<BaseDome>;
  if (!isDomeId(o.id)) return null;
  const n = (x: unknown): number => (Number.isInteger(x) && (x as number) > 0 ? (x as number) : 0);
  const rooms = cleanRooms(o.id, o.rooms);
  return {
    id: o.id,
    rooms,
    life: cleanDomeLife(o.id, o.life),
    people: n(o.people),
    workers: Math.min(domeJobs(rooms), n(o.workers)),
    ...(o.short ? { short: true } : {}),
  };
}

const sum = (domes: readonly BaseDome[], f: (d: BaseDome) => number): number => domes.reduce((t, d) => t + f(d), 0);
/** Everyone living in the domes; those of them fed by the domes, not by the base. */
export const domePeople = (domes: readonly BaseDome[]): number => sum(domes, (d) => d.people);
export const domeFed = (domes: readonly BaseDome[]): number => sum(domes, (d) => (d.short ? 0 : d.people));
export const domeWorkers = (domes: readonly BaseDome[]): number => sum(domes, (d) => d.workers);
/** The beds of dome `d` that count now: its people's, and those open to more. */
export const domeRoom = (d: BaseDome): number => d.people + bedsOpen(d.id, d.life, d.rooms, d.people, d.workers);
/** Fewer than live in the domes are left of the crew (they flew home): the last domes' go. In place. */
export function fitPeople(domes: readonly BaseDome[], crew: number): void {
  let over = domePeople(domes) - crew;
  for (let i = domes.length - 1; i >= 0 && over > 0; i--) {
    const n = Math.min(over, domes[i].people);
    domes[i].people -= n;
    domes[i].workers = Math.min(domes[i].workers, domes[i].people);
    over -= n;
  }
}

/** What a step needs of the base: its crew, those housed with no other work, and the room in its running habitats. */
export interface DomesBase {
  crew: number;
  free: number;
  habitats: number;
}
/** `hours` of the domes (`runs`: those with power), in place: their greenhouses staffed out of the free, their stocks a
 *  step on, then people moved: out of one that is short to a free bed elsewhere, all of them out of one with no air (to
 *  the habitats and landers, as crew with no bed), and into the beds that are open. */
export function domesStep(domes: readonly BaseDome[], runs: readonly boolean[], base: DomesBase, hours: number): void {
  let free = Math.max(0, base.free);
  domes.forEach((d, i) => {
    d.workers = runs[i] ? Math.min(domeJobs(d.rooms), d.people, free) : 0;
    free -= d.workers;
    const r = domeStep(d.id, d.life, d.rooms, d.people, d.workers, hours);
    d.life = r.life;
    if (d.people > 0 && r.short.some((k) => k !== 'air')) d.short = true;
    else delete d.short;
  });
  const open = (d: BaseDome, i: number): number => (runs[i] ? bedsOpen(d.id, d.life, d.rooms, d.people, d.workers) : 0);
  for (const d of domes) {
    let n = mustLeave(d.id, d.life, d.rooms, d.people, d.workers);
    if (!n) continue;
    if (d.life.open) {
      const beds = base.habitats - (base.crew - domePeople(domes)) + domes.reduce((t, q, i) => t + (q === d ? 0 : open(q, i)), 0);
      n = Math.min(n, Math.max(0, beds));
    }
    d.people -= n;
    d.workers = Math.min(d.workers, d.people);
    if (!d.people) delete d.short;
  }
  domes.forEach((d, i) => (d.people += Math.min(open(d, i), Math.max(0, base.crew - domePeople(domes)))));
}

/** A dome as its panel shows it. */
export interface DomeInfo {
  x: number;
  y: number;
  id: DomeId;
  rooms: DomeRoom[];
  people: number;
  workers: number;
  /** full of air: people can live there */
  open: boolean;
  stocks: Record<DomeStock, DomeStockInfo>;
  /** hours it has lived on what Mars makes */
  alone: number;
  /** what pipes bring it */
  piped: PipedTo;
  /** its train: no station at a gate, no track from one to the base's, one of the two without power or switched off, or it
   *  runs */
  train: 'none' | 'track' | 'dark' | 'off' | 'runs';
}
/** What it has of a stock, kg, and holds; made and used a day; days left (null: it lasts). */
export interface DomeStockInfo {
  kg: number;
  holds: number;
  made: number;
  used: number;
  days: number | null;
}
export function domeInfo(d: BaseDome, x: number, y: number, piped: PipedTo, train: DomeInfo['train']): DomeInfo {
  const flows = domeFlows(d.id, d.rooms, d.people, d.workers, d.life.stock.air.kg),
    days = daysLeft(d.id, d.life, d.rooms, d.people, d.workers);
  const stocks = Object.fromEntries(
    DOME_STOCKS.map((k) => [
      k,
      { kg: d.life.stock[k].kg, holds: domeHolds(d.id, k), made: flows[k].made, used: flows[k].used, days: Number.isFinite(days[k]) ? days[k] : null },
    ]),
  ) as Record<DomeStock, DomeStockInfo>;
  return {
    x,
    y,
    id: d.id,
    rooms: d.rooms.map((r) => ({ ...r })),
    people: d.people,
    workers: d.workers,
    open: d.life.open,
    stocks,
    alone: d.life.alone,
    piped,
    train,
  };
}
