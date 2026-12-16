// The fire helicopters (shared/src/fireheli.ts): each powered base of a city (its 'helibase' buildings, which the last
// of its Venus landers brings) has one. A blaze anywhere in the city is the nearest base's, and only its helicopter goes there: to one blaze after
// another, the nearest tile first, putting out what burns where it hovers, then home when none of its blazes is left.
// So fires close together get one helicopter, however many tiles burn, and fires in different parts of town one each.
// What burns close together (LINK) is one blaze: it goes by its middle, but stays with the helicopter already at it. They
// move by the simulation's steps (sim.ts tick); nothing of it is saved.
import { FIRE_HELI_SPOT, TICK_MS, heliFlyS, heliNow, heliSteps, helipadAt, type HeliLeg } from '@globalcity/shared';

export interface HeliHost {
  /** the world's width (tiles) */
  W: number;
  burning(x: number, y: number): boolean;
  putOut(x: number, y: number): void;
}
/** A city that has helicopters, with what burns in it. */
export interface HeliCity {
  id: string;
  /** burning tiles, and the centre tiles of its powered bases (tile indices) */
  fires: readonly number[];
  bases: readonly number[];
}
interface Heli {
  id: number;
  ownerId: string;
  /** its base (tile index) */
  base: number;
  leg: HeliLeg;
  /** the fire it's after (tile index; null: it's on its way home) */
  target: number | null;
  /** its leg's first step, and the one it's done at */
  from: number;
  due: number;
}
/** What burns no further apart than this (tiles) is one blaze. */
const LINK = 6;
/** So many burning tiles of a city are looked at a step, at most. */
const FIRES_MAX = 2000;

/** The first answer `f` gives for a tile within `r` of tile `i`. */
function near<T>(i: number, W: number, r: number, f: (i: number) => T | undefined): T | undefined {
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const v = f(i + dy * W + dx);
      if (v !== undefined) return v;
    }
  return undefined;
}
/** The base nearest the middle of these tiles (-1: there is none). */
function nearest(tiles: readonly number[], bases: readonly number[], W: number): number {
  let x = 0,
    y = 0;
  for (const i of tiles) {
    x += (i % W) / tiles.length;
    y += Math.floor(i / W) / tiles.length;
  }
  let best = Infinity,
    at = -1;
  for (const s of bases) {
    const d = Math.hypot((s % W) - x, Math.floor(s / W) - y);
    if (d < best) [best, at] = [d, s];
  }
  return at;
}

export class FireHelis {
  /** by base (tile index) */
  private readonly out = new Map<number, Heli>();
  private nextId = 1;
  /** legs started since they were last taken (net.ts) */
  private started: HeliLeg[] = [];
  /** how long a step takes (ms): a test server's are shorter */
  static tickMs = TICK_MS;

  constructor(private readonly host: HeliHost) {}

  /** Every helicopter's leg now (for someone starting to watch). */
  legs(): HeliLeg[] {
    return [...this.out.values()].map((h) => h.leg);
  }
  takeStarted(): HeliLeg[] {
    const s = this.started;
    this.started = [];
    return s;
  }

  /** The start of a step, before the fires spread: those over a fire put it out; those home again are gone. */
  arrive(step: number): void {
    for (const [s, h] of this.out) {
      if (h.due > step) continue;
      if (h.target === null) {
        this.out.delete(s);
        continue;
      }
      for (const [x, y] of this.spot(h.target)) if (this.host.burning(x, y)) this.host.putOut(x, y);
    }
  }

  /** The end of a step: on to the next fires, or home. `cities`: those with helicopters where something burns. */
  send(step: number, now: number, cities: readonly HeliCity[]): void {
    for (const c of cities) this.sendCity(step, now, c);
    // (the rest of those with nothing to go to: their fire is out, or their city has no helicopters any more)
    for (const h of this.out.values()) if (h.target !== null && this.idle(h, step)) this.fly(h, step, now, null);
  }

  /** Has it nothing to do where it's going (put out on getting there, or burnt out before)? */
  private idle(h: Heli, step: number): boolean {
    return h.target === null || h.due <= step || !this.burnsAround(h.target);
  }
  private burnsAround(i: number): boolean {
    return this.spot(i).some(([x, y]) => this.host.burning(x, y));
  }
  /** The tiles it puts out over tile `i`. */
  private spot(i: number): [number, number][] {
    const x = i % this.host.W,
      y = Math.floor(i / this.host.W);
    return FIRE_HELI_SPOT.map(([dx, dy]) => [x + dx, y + dy]);
  }

  private sendCity(step: number, now: number, c: HeliCity): void {
    const W = this.host.W;
    const bases = new Set(c.bases);
    const mine = [...this.out.values()].filter((h) => h.ownerId === c.id && bases.has(h.base));
    const { blazes, at } = this.blazesOf(c.fires.length > FIRES_MAX ? c.fires.slice(0, FIRES_MAX) : c.fires);
    // whose is each blaze? that of the helicopter at it or on its way there, else the base nearest its middle
    const held = new Map<number, number>();
    for (const h of mine) {
      if (h.target === null) continue;
      const b = near(h.target, W, LINK, (i) => at.get(i));
      if (b !== undefined && !held.has(b)) held.set(b, h.base);
    }
    const work = new Map<number, number[]>();
    for (const [b, tiles] of blazes.entries()) {
      const s = held.get(b) ?? nearest(tiles, c.bases, W);
      if (s < 0) continue;
      const l = work.get(s);
      if (l) l.push(...tiles);
      else work.set(s, [...tiles]);
    }
    // what a helicopter is seeing to already (one blaze may have grown into another's)
    const seen = new Set<number>();
    for (const h of mine) if (!this.idle(h, step)) for (const [x, y] of this.spot(h.target!)) seen.add(y * W + x);
    for (const [s, tiles] of work) {
      const h = this.out.get(s);
      if (h && !this.idle(h, step)) continue; // (one thing at a time: the rest waits for it)
      const from = h ? this.place(h, step) : helipadAt(s % W, Math.floor(s / W));
      let best = Infinity,
        to = -1;
      for (const f of tiles) {
        const d = Math.hypot((f % W) + 0.5 - from.x, Math.floor(f / W) + 0.5 - from.y);
        if (d < best && !seen.has(f)) [best, to] = [d, f];
      }
      if (to < 0) continue;
      const q = h ?? { id: this.nextId++, ownerId: c.id, base: s, leg: null as never, target: null, from: step, due: step };
      this.fly(q, step, now, to, !h);
      this.out.set(s, q);
      for (const [x, y] of this.spot(to)) seen.add(y * W + x);
    }
    // a base without its power (or gone): its helicopter turns back, unless it's over a fire
    for (const h of this.out.values()) {
      if (h.ownerId !== c.id || bases.has(h.base) || h.target === null) continue;
      if (heliNow(h.leg, h.leg.at + (step - h.from) * FireHelis.tickMs).over === 0) this.fly(h, step, now, null);
    }
  }

  /** What burns, blaze by blaze (tile indices), and which blaze each tile is of. */
  private blazesOf(fires: readonly number[]): { blazes: number[][]; at: Map<number, number> } {
    const W = this.host.W;
    const left = new Set(fires),
      at = new Map<number, number>(),
      blazes: number[][] = [];
    for (const f of fires) {
      if (!left.delete(f)) continue;
      const tiles = [f];
      for (let k = 0; k < tiles.length; k++) {
        at.set(tiles[k], blazes.length);
        near(tiles[k], W, LINK, (i) => void (left.delete(i) && tiles.push(i)));
      }
      blazes.push(tiles);
    }
    return { blazes, at };
  }

  /** Where it is at this step. */
  private place(h: Heli, step: number): { x: number; y: number } {
    const p = heliNow(h.leg, h.leg.at + (step - h.from) * FireHelis.tickMs);
    return { x: p.x, y: p.y };
  }

  /** Start a leg: to fire `to` (tile index), or home (null). */
  private fly(h: Heli, step: number, now: number, to: number | null, up = false): void {
    const W = this.host.W;
    const a = up ? helipadAt(h.base % W, Math.floor(h.base / W)) : this.place(h, step);
    const b = to === null ? helipadAt(h.base % W, Math.floor(h.base / W)) : { x: (to % W) + 0.5, y: Math.floor(to / W) + 0.5 };
    const flyS = heliFlyS(Math.hypot(b.x - a.x, b.y - a.y), (up ? 1 : 0) + (to === null ? 1 : 0)),
      steps = heliSteps(flyS, to === null);
    const round = (n: number): number => Math.round(n * 100) / 100;
    h.leg = {
      id: h.id,
      base: [h.base % W, Math.floor(h.base / W)],
      x0: round(a.x),
      y0: round(a.y),
      x1: round(b.x),
      y1: round(b.y),
      at: now,
      fly: Math.round((flyS * 1000 * FireHelis.tickMs) / TICK_MS),
      till: steps * FireHelis.tickMs,
    };
    if (up) h.leg.up = true;
    if (to === null) h.leg.home = true;
    h.target = to;
    h.from = step;
    h.due = step + steps;
    this.started.push(h.leg);
    if (this.started.length > 1000) this.started.shift(); // (nobody takes them: a simulation on its own)
  }
}
