// Sea routes between powered seaports. A coarse grid of open water (CELL x CELL tiles per cell, 1024 x 512 for
// the Earth, wrapping east-west at the date line; frozen sea counts as land, ships go around the ice) is built once; for each port one breadth-first search
// (8-neighbour) finds paths to every other port, which are then straightened (line-of-sight string pulling)
// into a few waypoints. Searches run one per call to step(), so the tick never stalls. Ports whose water
// doesn't connect (lakes) simply get no routes.
import { CHUNK, isWater, type PortInfo, type SeaRoute } from '@globalcity/shared';
import type { World } from './world.ts';
import { log } from './util.ts';

/** 16 tiles (on the Earth the same real distance as 8 tiles in the old 8192-wide world). A world's size is a multiple
 *  of WORLD_SIZE_STEP (256), so of this too. */
const CELL = 16;
const PORT_SEARCH_CELLS = 4; // a port uses the nearest water cell within this many cells

export class ShippingPlanner {
  /** water cells of the coarse grid ships sail on (from the landscape at boot, and again when the sea freezes or
   *  thaws: refreshWater) */
  readonly water: Uint8Array;
  ports: PortInfo[] = [];
  routes: SeaRoute[] = [];
  /** bumps whenever ports or routes change (the network layer re-publishes) */
  version = 0;
  private portsKey = '';
  private readonly cache = new Map<string, number[] | null>(); // "ax,ay>bx,by" (sorted) -> waypoints
  private queue: PortInfo[] = [];
  /** grid cells across and down */
  private readonly gw: number;
  private readonly gh: number;
  /** the world's width (tiles), for wrapping round the date line */
  private readonly worldW: number;

  /** `water`: the grid of an earlier planner on the same world, to skip building it again (devReset). */
  constructor(world: World, water?: Uint8Array) {
    this.gw = world.W / CELL;
    this.gh = world.H / CELL;
    this.worldW = world.W;
    if (water) {
      this.water = water;
      return;
    }
    this.water = new Uint8Array(this.gw * this.gh);
    const t0 = performance.now();
    this.fillWater(world);
    log(`shipping: water grid ${this.gw}x${this.gh} built in ${(performance.now() - t0).toFixed(0)} ms`);
  }

  /** The sea froze or thawed: the water grid again (in place: a later planner shares it), and every route anew. */
  refreshWater(world: World): void {
    const t0 = performance.now();
    this.fillWater(world);
    this.cache.clear();
    const ports = this.ports;
    this.portsKey = '';
    this.setPorts(ports);
    log(`shipping: water grid refreshed in ${(performance.now() - t0).toFixed(0)} ms; ${this.queue.length} port(s) to route again`);
  }

  /** the cells of the biggest connected water (the world ocean), worked out from `water` when first asked */
  private ocean: Uint8Array | null = null;

  /** A plot reaches the open sea (a seaport there could trade): one of its cells is water of the world ocean. Lakes,
   *  and seas cut off at this resolution, don't count. */
  touchesOcean(cx: number, cy: number): boolean {
    const ocean = (this.ocean ??= this.findOcean());
    const n = CHUNK / CELL;
    for (let gy = cy * n; gy < cy * n + n; gy++) for (let gx = cx * n; gx < cx * n + n; gx++) if (ocean[gy * this.gw + gx]) return true;
    return false;
  }

  /** The largest 4-connected body of water cells (wrapping east-west). */
  private findOcean(): Uint8Array {
    const { gw, gh, water } = this;
    const label = new Int32Array(gw * gh),
      queue = new Int32Array(gw * gh);
    let best = 0,
      bestSize = 0,
      id = 0;
    for (let s = 0; s < gw * gh; s++) {
      if (!water[s] || label[s]) continue;
      id++;
      let h = 0,
        t = 0;
      label[s] = id;
      queue[t++] = s;
      while (h < t) {
        const i = queue[h++],
          x = i % gw,
          y = (i - x) / gw;
        for (const j of [y * gw + ((x + 1) % gw), y * gw + ((x + gw - 1) % gw), y > 0 ? i - gw : -1, y < gh - 1 ? i + gw : -1])
          if (j >= 0 && water[j] && !label[j]) {
            label[j] = id;
            queue[t++] = j;
          }
      }
      if (t > bestSize) {
        bestSize = t;
        best = id;
      }
    }
    const ocean = new Uint8Array(gw * gh);
    for (let i = 0; i < ocean.length; i++) ocean[i] = label[i] === best ? 1 : 0;
    return ocean;
  }

  private fillWater(world: World): void {
    this.ocean = null; // the sea froze or thawed: work it out again when next asked
    for (let gy = 0; gy < this.gh; gy++)
      for (let gx = 0; gx < this.gw; gx++) {
        let n = 0;
        for (let y = gy * CELL; y < gy * CELL + CELL; y++)
          for (let x = gx * CELL; x < gx * CELL + CELL; x++) if (isWater(world.tiles[y * world.W + x]) && !world.frozen(x, y)) n++;
        this.water[gy * this.gw + gx] = n >= (CELL * CELL) / 2 ? 1 : 0;
      }
  }

  private static pairKey(a: PortInfo, b: PortInfo): string {
    const ka = `${a.x},${a.y}`,
      kb = `${b.x},${b.y}`;
    return ka < kb ? `${ka}>${kb}` : `${kb}>${ka}`;
  }

  /** New set of powered seaports (sorted). Queues searches for ports with missing pairs. */
  setPorts(ports: PortInfo[]): void {
    const key = JSON.stringify(ports);
    if (key === this.portsKey) return;
    this.portsKey = key;
    this.ports = ports;
    const need = new Set<string>();
    for (let i = 0; i < ports.length; i++)
      for (let j = i + 1; j < ports.length; j++) {
        if (ports[i].ownerId === ports[j].ownerId) continue;
        if (!this.cache.has(ShippingPlanner.pairKey(ports[i], ports[j]))) need.add(`${ports[i].x},${ports[i].y}`);
      }
    this.queue = ports.filter((p) => need.has(`${p.x},${p.y}`));
    this.rebuild();
  }

  /**
   * Run queued port searches until `budgetMs` is spent (at least one). A search is a few ms, so a tick's
   * budget clears most of the queue at once: every republish of the routes re-deals ships, so the fewer
   * partial route lists the clients see, the less the ships jump about.
   */
  step(budgetMs = 40): void {
    if (!this.queue.length) return;
    const t0 = performance.now();
    let searched = 0,
      found = 0;
    while (this.queue.length && (searched === 0 || performance.now() - t0 < budgetMs)) {
      found += this.searchFrom(this.queue.shift()!);
      searched++;
    }
    log(`shipping: routes from ${searched} port(s): ${found} new in ${(performance.now() - t0).toFixed(0)} ms, ${this.queue.length} port(s) queued`);
    this.rebuild();
  }

  private rebuild(): void {
    const routes: SeaRoute[] = [];
    for (let i = 0; i < this.ports.length; i++)
      for (let j = i + 1; j < this.ports.length; j++) {
        const a = this.ports[i],
          b = this.ports[j];
        if (a.ownerId === b.ownerId) continue;
        const k = ShippingPlanner.pairKey(a, b);
        const pts = this.cache.get(k);
        if (!pts) continue;
        // cached in sorted-key order; orient from a to b
        const forward = `${a.x},${a.y}` < `${b.x},${b.y}`;
        routes.push({ a: i, b: j, pts: forward ? pts : reverse(pts) });
      }
    const before = JSON.stringify(this.routes);
    this.routes = routes;
    if (JSON.stringify(routes) !== before) this.version++;
  }

  private cellOf(p: PortInfo): number {
    const cx = Math.floor(p.x / CELL),
      cy = Math.floor(p.y / CELL);
    let best = -1,
      bd = Infinity;
    for (let dy = -PORT_SEARCH_CELLS; dy <= PORT_SEARCH_CELLS; dy++)
      for (let dx = -PORT_SEARCH_CELLS; dx <= PORT_SEARCH_CELLS; dx++) {
        const gx = (cx + dx + this.gw) % this.gw,
          gy = cy + dy;
        if (gy < 0 || gy >= this.gh || !this.water[gy * this.gw + gx]) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          best = gy * this.gw + gx;
        }
      }
    return best;
  }

  /** BFS from src's water cell; store straightened paths to every other-owner port it reaches. */
  private searchFrom(src: PortInfo): number {
    const start = this.cellOf(src);
    const targets = this.ports.filter((p) => p.ownerId !== src.ownerId && !this.cache.has(ShippingPlanner.pairKey(src, p)));
    if (start < 0) {
      for (const t of targets) this.cache.set(ShippingPlanner.pairKey(src, t), null);
      return 0;
    }
    const parent = new Int32Array(this.gw * this.gh).fill(-1);
    const queue = new Int32Array(this.gw * this.gh);
    let head = 0,
      tail = 0;
    queue[tail++] = start;
    parent[start] = start;
    while (head < tail) {
      const c = queue[head++],
        cx = c % this.gw,
        cy = (c - cx) / this.gw;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const ny = cy + dy;
          if (ny < 0 || ny >= this.gh) continue;
          const nx = (cx + dx + this.gw) % this.gw,
            n = ny * this.gw + nx;
          if (!this.water[n] || parent[n] >= 0) continue;
          parent[n] = c;
          queue[tail++] = n;
        }
    }
    let found = 0;
    for (const t of targets) {
      const end = this.cellOf(t);
      const key = ShippingPlanner.pairKey(src, t);
      if (end < 0 || parent[end] < 0) {
        this.cache.set(key, null);
        continue;
      }
      const cells: number[] = [];
      for (let c = end; ; c = parent[c]) {
        cells.push(c);
        if (c === start) break;
      }
      cells.reverse(); // src -> t
      const pts = this.straighten(cells, src, t);
      const forward = `${src.x},${src.y}` < `${t.x},${t.y}`;
      this.cache.set(key, forward ? pts : reverse(pts));
      found++;
    }
    return found;
  }

  /** Line-of-sight string pulling over water cells; tile-coordinate waypoints, unwrapped across the date line. */
  private straighten(cells: number[], from: PortInfo, to: PortInfo): number[] {
    // unwrapped cell centres
    const xs: number[] = [],
      ys: number[] = [];
    let prevX = cells[0] % this.gw,
      off = 0;
    for (const c of cells) {
      let cx = c % this.gw;
      if (cx - prevX > this.gw / 2) off -= this.gw;
      else if (prevX - cx > this.gw / 2) off += this.gw;
      prevX = cx;
      cx += off;
      xs.push(cx);
      ys.push((c - (c % this.gw)) / this.gw);
    }
    const keep = [0];
    let i = 0;
    while (i < cells.length - 1) {
      let j = cells.length - 1;
      while (j > i + 1 && !this.lineOfSight(xs[i], ys[i], xs[j], ys[j])) j--;
      keep.push(j);
      i = j;
    }
    const pts = [from.x, from.y];
    for (const k of keep.slice(1, -1)) pts.push(xs[k] * CELL + CELL / 2, ys[k] * CELL + CELL / 2);
    // end at the destination port, unwrapped next to the last waypoint
    let ex = to.x;
    const lastX = pts[pts.length - 2];
    while (ex - lastX > this.worldW / 2) ex -= this.worldW;
    while (lastX - ex > this.worldW / 2) ex += this.worldW;
    pts.push(ex, to.y);
    return pts;
  }

  private lineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    for (let s = 0; s <= n; s++) {
      const x = Math.round(x0 + ((x1 - x0) * s) / n),
        y = Math.round(y0 + ((y1 - y0) * s) / n);
      if (y < 0 || y >= this.gh || !this.water[y * this.gw + (((x % this.gw) + this.gw) % this.gw)]) return false;
    }
    return true;
  }
}

function reverse(pts: number[]): number[] {
  const out: number[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
  return out;
}
