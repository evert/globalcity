// Sea routes between powered seaports, which ships follow over open water and never over land.
//
// A coarse grid (CELL x CELL tiles a cell, 1024 x 512 for the Earth, wrapping east-west at the date line) is built once:
// a cell is sea when its biggest stretch of open water (4-connected; frozen sea counts as land, ships go round the ice)
// is a good part of it, and two neighbouring cells are linked when those stretches meet across their border. So a
// chain of linked cells always holds a channel of water, tile by tile.
//
// Each port first finds its way out of the harbour, tile by tile, to the nearest sea cell. One breadth-first search
// over linked cells (8-neighbour; a diagonal step only where it could go round by a side) then finds the corridor to
// every other port; the route itself is a tile-by-tile search inside its corridor, straightened (string pulling with a
// tile-level line of sight over open water) into a few waypoints. Ports whose water doesn't reach another port (lakes)
// simply get no routes.
import {
  CHUNK,
  SEAPORT_WATER_RANGE,
  WATER_HIGH,
  WATER_LOW,
  LOMASK,
  HBRIDGE,
  VBRIDGE,
  BRWH,
  BRWV,
  HPOWER,
  VPOWER,
  HRAIL,
  VRAIL,
  baseIsFrozen,
  type PortInfo,
  type SeaRoute,
} from '@globalcity/shared';
import { drawbridgeAt } from './drawbridges.ts';
import type { World } from './world.ts';
import { log } from './util.ts';

/** 16 tiles (on the Earth the same real distance as 8 tiles in the old 8192-wide world). A world's size is a multiple
 *  of WORLD_SIZE_STEP (256), so of this too. */
const CELL = 16;
const CC = CELL * CELL;
/** a cell is sea when its biggest stretch of open water has at least this many tiles (a quarter of it) */
const SEA_MIN = CC / 4;
/** how far (cells) a harbour may look for the sea */
const HARBOUR_CELLS = 4;
// the water grid's bits: sea, linked to the cell east, linked to the cell south
const SEA = 1,
  EAST = 2,
  SOUTH = 4;

interface Harbour {
  /** the sea cell the harbour opens onto */
  cell: number;
  /** tiles from the water by the port to a tile of that cell's sea: x0,y0,x1,y1,... (x unwrapped, from the port's side) */
  path: number[];
}

export class ShippingPlanner {
  /** the coarse grid ships sail on, SEA | EAST | SOUTH bits a cell (from the landscape at boot, and again when the sea
   *  freezes or thaws: refreshWater) */
  readonly water: Uint8Array;
  ports: PortInfo[] = [];
  routes: SeaRoute[] = [];
  /** bumps whenever ports or routes change (the network layer re-publishes) */
  version = 0;
  private portsKey = '';
  private readonly cache = new Map<string, number[] | null>(); // "ax,ay>bx,by" (sorted) -> waypoints
  private readonly harbours = new Map<string, Harbour | null>(); // "x,y" -> the way out of that port's harbour
  /** each sea cell's anchor (a tile of its sea, 0..CC-1; -1: not worked out yet) */
  private readonly anchors: Int32Array;
  /** from one sea cell's anchor to a linked neighbour's: the tiles between, [] when in sight (key: lower * cells + higher) */
  private readonly hops = new Map<number, number[] | null>();
  private queue: PortInfo[] = [];
  /** grid cells across and down */
  private readonly gw: number;
  private readonly gh: number;
  /** the world's width (tiles), for wrapping round the date line */
  private readonly worldW: number;
  private readonly world: World;
  /** a corridor's cells -> their slot in the tile search (-1: not in it); kept between searches, reset after each */
  private readonly slot: Int32Array;

  /** `water`: the grid of an earlier planner on the same world, to skip building it again (devReset). */
  constructor(world: World, water?: Uint8Array) {
    this.world = world;
    this.gw = world.W / CELL;
    this.gh = world.H / CELL;
    this.worldW = world.W;
    this.slot = new Int32Array(this.gw * this.gh).fill(-1);
    this.anchors = new Int32Array(this.gw * this.gh).fill(-1);
    if (water) {
      this.water = water;
      return;
    }
    this.water = new Uint8Array(this.gw * this.gh);
    const t0 = performance.now();
    this.fillWater();
    log(`shipping: water grid ${this.gw}x${this.gh} built in ${(performance.now() - t0).toFixed(0)} ms`);
  }

  /** The sea froze or thawed: the water grid again (in place: a later planner shares it), and every route anew. */
  refreshWater(): void {
    const t0 = performance.now();
    this.fillWater();
    this.cache.clear();
    this.harbours.clear();
    this.hops.clear();
    this.anchors.fill(-1);
    const ports = this.ports;
    this.portsKey = '';
    this.setPorts(ports);
    log(`shipping: water grid refreshed in ${(performance.now() - t0).toFixed(0)} ms; ${this.queue.length} port(s) to route again`);
  }

  /** the cells of the biggest linked body of sea (the world ocean), worked out from `water` when first asked */
  private ocean: Uint8Array | null = null;

  /** A plot reaches the open sea (a seaport there could trade): one of its cells is sea of the world ocean. Lakes,
   *  and seas cut off at this resolution, don't count. */
  touchesOcean(cx: number, cy: number): boolean {
    const ocean = this.oceanCells();
    const n = CHUNK / CELL;
    for (let gy = cy * n; gy < cy * n + n; gy++) for (let gx = cx * n; gx < cx * n + n; gx++) if (ocean[gy * this.gw + gx]) return true;
    return false;
  }

  private oceanCells(): Uint8Array {
    return (this.ocean ??= this.findOcean());
  }

  /** The cells linked to cell c (east, west, south, north). */
  private links(c: number, out: number[]): number[] {
    out.length = 0;
    const { gw, water } = this;
    const x = c % gw;
    const e = c - x + ((x + 1) % gw),
      w = c - x + ((x + gw - 1) % gw);
    if (water[c] & EAST) out.push(e);
    if (water[w] & EAST) out.push(w);
    if (water[c] & SOUTH) out.push(c + gw);
    if (c >= gw && water[c - gw] & SOUTH) out.push(c - gw);
    return out;
  }

  private linked(a: number, b: number): boolean {
    const { gw, water } = this;
    if (b === a + gw) return (water[a] & SOUTH) !== 0;
    if (a === b + gw) return (water[b] & SOUTH) !== 0;
    const ax = a % gw,
      bx = b % gw;
    if ((ax + 1) % gw === bx) return (water[a] & EAST) !== 0;
    if ((bx + 1) % gw === ax) return (water[b] & EAST) !== 0;
    return false;
  }

  /** The largest linked body of sea cells (wrapping east-west). */
  private findOcean(): Uint8Array {
    const { gw, gh, water } = this;
    const label = new Int32Array(gw * gh),
      queue = new Int32Array(gw * gh),
      nb: number[] = [];
    let best = 0,
      bestSize = 0,
      id = 0;
    for (let s = 0; s < gw * gh; s++) {
      if (!(water[s] & SEA) || label[s]) continue;
      id++;
      let h = 0,
        t = 0;
      label[s] = id;
      queue[t++] = s;
      while (h < t)
        for (const j of this.links(queue[h++], nb))
          if (!label[j]) {
            label[j] = id;
            queue[t++] = j;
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

  /** Open water ships can sail (not frozen), x wrapping round the date line. */
  private sea(x: number, y: number): boolean {
    if (y < 0 || y >= this.world.H) return false;
    x = ((x % this.worldW) + this.worldW) % this.worldW;
    return this.seaAt(y * this.worldW + x);
  }

  /** Tile i is open water ships can sail (not frozen): water, what lies under it, or a drawbridge's gap (passAt). */
  private seaAt(i: number): boolean {
    const t = this.world.tiles[i] & LOMASK;
    if (t >= WATER_LOW && t <= WATER_HIGH) return !baseIsFrozen(this.world.base[i]);
    return t >= HBRIDGE && t <= VRAIL && this.passAt(i, t); // (the rest: rare, out of the hot path)
  }

  /** Tile i (id t), not plain water, is still open to ships (over water that isn't frozen): a power line or a rail
   *  tunnel under the water (the art draws them below it), or where ships pass a drawbridge, the middle three tiles of a
   *  road bridge that opens for them (drawbridges.ts), open or not. Other bridges stand in their way. */
  private passAt(i: number, t: number): boolean {
    const under = t === HPOWER || t === VPOWER || t === HRAIL || t === VRAIL;
    const bridge = t === HBRIDGE || t === VBRIDGE || t === BRWH || t === BRWV;
    if ((!under && !bridge) || baseIsFrozen(this.world.base[i])) return false;
    if (under || t === BRWH || t === BRWV) return true; // (BRWH/BRWV: an open drawbridge's middle)
    const x = i % this.worldW,
      y = (i - x) / this.worldW;
    const at = drawbridgeAt(this.world, x, y);
    return !!at && Math.abs(at.horizontal ? x - at.cx : y - at.cy) <= 1;
  }

  /** Cell c's biggest stretch of open water (4-connected within the cell): out[ly * CELL + lx] = 1 on it. Its size. */
  private mainWater(c: number, out: Uint8Array, stack: Int32Array): number {
    const gx = c % this.gw,
      gy = (c - gx) / this.gw;
    let n = 0;
    for (let ly = 0; ly < CELL; ly++) {
      const row = (gy * CELL + ly) * this.worldW + gx * CELL;
      for (let lx = 0; lx < CELL; lx++) {
        const w = this.seaAt(row + lx);
        out[ly * CELL + lx] = w ? 255 : 0; // 255: water not yet labelled
        if (w) n++;
      }
    }
    if (n === CC) {
      out.fill(1);
      return n;
    }
    if (n === 0) return 0;
    // label the stretches 2, 3, ... and keep the biggest
    let label = 1,
      best = 0,
      bestSize = 0;
    for (let s = 0; s < CC; s++) {
      if (out[s] !== 255) continue;
      label++;
      let t = 0,
        size = 0;
      out[s] = label;
      stack[t++] = s;
      while (t) {
        const i = stack[--t];
        size++;
        const lx = i % CELL;
        for (const j of [lx > 0 ? i - 1 : -1, lx < CELL - 1 ? i + 1 : -1, i - CELL, i + CELL])
          if (j >= 0 && j < CC && out[j] === 255) {
            out[j] = label;
            stack[t++] = j;
          }
      }
      if (size > bestSize) {
        bestSize = size;
        best = label;
      }
      if (label === 250) break; // (a cell of specks: the rest are smaller still)
    }
    for (let i = 0; i < CC; i++) out[i] = out[i] === best ? 1 : 0;
    return bestSize;
  }

  private fillWater(): void {
    this.ocean = null; // the sea froze or thawed: work it out again when next asked
    const { gw, water } = this;
    const n = gw * this.gh;
    // each sea cell's sea along its west, east, north and south edges (bit k: the k-th tile along)
    const west = new Uint16Array(n),
      east = new Uint16Array(n),
      north = new Uint16Array(n),
      south = new Uint16Array(n);
    const m = new Uint8Array(CC),
      stack = new Int32Array(CC);
    for (let c = 0; c < n; c++) {
      water[c] = 0;
      if (this.mainWater(c, m, stack) < SEA_MIN) continue;
      water[c] = SEA;
      for (let k = 0; k < CELL; k++) {
        if (m[k * CELL]) west[c] |= 1 << k;
        if (m[k * CELL + CELL - 1]) east[c] |= 1 << k;
        if (m[k]) north[c] |= 1 << k;
        if (m[CC - CELL + k]) south[c] |= 1 << k;
      }
    }
    for (let c = 0; c < n; c++) {
      if (!(water[c] & SEA)) continue;
      const x = c % gw,
        e = c - x + ((x + 1) % gw);
      if (water[e] & SEA && east[c] & west[e]) water[c] |= EAST;
      if (c + gw < n && water[c + gw] & SEA && south[c] & north[c + gw]) water[c] |= SOUTH;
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
      // (a port with many routes to find may take several steps: it stays first in the queue till they're all found)
      const r = this.searchFrom(this.queue[0], t0 + budgetMs);
      found += r.found;
      if (r.done) this.queue.shift();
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

  /**
   * The way out of a port's harbour: a tile-by-tile search over open water, from the water by the port (where a seaport
   * may find it: SEAPORT_WATER_RANGE) to the nearest tile of a sea cell's sea, of the world ocean if it can reach one.
   */
  private harbour(p: PortInfo): Harbour | null {
    const key = `${p.x},${p.y}`;
    if (this.harbours.has(key)) return this.harbours.get(key)!;
    const R = HARBOUR_CELLS;
    const S = (2 * R + 1) * CELL; // the window searched, S x S tiles
    const pcx = Math.floor(p.x / CELL),
      pcy = Math.floor(p.y / CELL);
    const x0 = (pcx - R) * CELL,
      y0 = (pcy - R) * CELL;
    const parent = new Int32Array(S * S).fill(-1),
      queue = new Int32Array(S * S);
    const masks = new Map<number, Uint8Array | null>();
    const m = new Uint8Array(CC),
      stack = new Int32Array(CC);
    const ocean = this.oceanCells();
    // is window tile i on the sea of a sea cell? 2 if of the world ocean, 1 if not, 0 if no
    const goal = (lx: number, ly: number): number => {
      const tx = x0 + lx,
        ty = y0 + ly;
      const c = Math.floor(ty / CELL) * this.gw + (((Math.floor(tx / CELL) % this.gw) + this.gw) % this.gw);
      if (!(this.water[c] & SEA)) return 0;
      let mask = masks.get(c);
      if (mask === undefined) {
        this.mainWater(c, m, stack);
        masks.set(c, (mask = m.slice()));
      }
      if (!mask || !mask[(ty - Math.floor(ty / CELL) * CELL) * CELL + (((tx % CELL) + CELL) % CELL)]) return 0;
      return ocean[c] ? 2 : 1;
    };
    let h = 0,
      t = 0;
    // the water a seaport counts (its 4x4 footprint is p.x - 1 .. p.x + 2), nearest the port first
    const seeds: [number, number][] = [];
    if (p.terminal) {
      // (a container terminal's says where its ships lie)
      if (this.sea(p.x, p.y)) seeds.push([p.x - x0, p.y - y0]);
    } else
      for (let y = p.y - 1 - SEAPORT_WATER_RANGE; y <= p.y + 2 + SEAPORT_WATER_RANGE; y++)
        for (let x = p.x - 1 - SEAPORT_WATER_RANGE; x <= p.x + 2 + SEAPORT_WATER_RANGE; x++) if (this.sea(x, y)) seeds.push([x - x0, y - y0]);
    seeds.sort((a, b) => Math.hypot(a[0] + x0 - p.x, a[1] + y0 - p.y) - Math.hypot(b[0] + x0 - p.x, b[1] + y0 - p.y));
    for (const [lx, ly] of seeds) {
      const i = ly * S + lx;
      if (parent[i] >= 0) continue;
      parent[i] = i;
      queue[t++] = i;
    }
    let found = -1,
      fallback = -1;
    while (h < t) {
      const i = queue[h++],
        lx = i % S,
        ly = (i - lx) / S;
      const g = goal(lx, ly);
      if (g === 2) {
        found = i;
        break;
      }
      if (g === 1 && fallback < 0) fallback = i;
      for (const [nx, ny] of [
        [lx + 1, ly],
        [lx - 1, ly],
        [lx, ly + 1],
        [lx, ly - 1],
      ]) {
        if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
        const j = ny * S + nx;
        if (parent[j] >= 0 || !this.sea(x0 + nx, y0 + ny)) continue;
        parent[j] = i;
        queue[t++] = j;
      }
    }
    if (found < 0) found = fallback;
    let out: Harbour | null = null;
    if (found >= 0) {
      const path: number[] = [];
      for (let i = found; ; i = parent[i]) {
        path.push(x0 + (i % S), y0 + Math.floor(i / S));
        if (parent[i] === i) break;
      }
      const ex = path[0],
        ey = path[1];
      out = { cell: Math.floor(ey / CELL) * this.gw + (((Math.floor(ex / CELL) % this.gw) + this.gw) % this.gw), path: reverse(path) };
    }
    this.harbours.set(key, out);
    return out;
  }

  /** Breadth-first search over linked cells from src's harbour; the route to every other-owner port it reaches (till `deadline`: then the rest are left for later). */
  private searchFrom(src: PortInfo, deadline: number): { found: number; done: boolean } {
    const targets = this.ports.filter((p) => p.ownerId !== src.ownerId && !this.cache.has(ShippingPlanner.pairKey(src, p)));
    const from = this.harbour(src);
    if (!from) {
      for (const t of targets) this.cache.set(ShippingPlanner.pairKey(src, t), null);
      return { found: 0, done: true };
    }
    const { gw, gh } = this;
    const start = from.cell;
    const parent = new Int32Array(gw * gh).fill(-1),
      via = new Int32Array(gw * gh).fill(-1), // a diagonal step's cell on the side it goes round by
      queue = new Int32Array(gw * gh);
    let head = 0,
      tail = 0;
    queue[tail++] = start;
    parent[start] = start;
    while (head < tail) {
      const c = queue[head++],
        cx = c % gw,
        cy = (c - cx) / gw;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const ny = cy + dy;
          if (ny < 0 || ny >= gh) continue;
          const nx = (cx + dx + gw) % gw,
            n = ny * gw + nx;
          if (parent[n] >= 0 || !(this.water[n] & SEA)) continue;
          let side = -1;
          if (dx && dy) {
            const hc = cy * gw + nx,
              vc = ny * gw + cx;
            if (this.linked(c, hc) && this.linked(hc, n)) side = hc;
            else if (this.linked(c, vc) && this.linked(vc, n)) side = vc;
            else continue;
          } else if (!this.linked(c, n)) continue;
          parent[n] = c;
          via[n] = side;
          queue[tail++] = n;
        }
    }
    let found = 0,
      tried = 0;
    for (const t of targets) {
      if (tried++ && performance.now() > deadline) return { found, done: false }; // the rest next step
      const key = ShippingPlanner.pairKey(src, t);
      const to = this.harbour(t);
      if (!to || parent[to.cell] < 0) {
        this.cache.set(key, null);
        continue;
      }
      // the corridor: the cells from start to the target's harbour, each linked to the next
      const cells: number[] = [];
      for (let c = to.cell; ; c = parent[c]) {
        cells.push(c);
        if (c === start) break;
        if (via[c] >= 0) cells.push(via[c]);
      }
      cells.reverse(); // src -> t
      const tiles = this.channel(cells, from, to);
      if (!tiles) {
        this.cache.set(key, null);
        continue;
      }
      const pts = this.straighten(tiles);
      const forward = `${src.x},${src.y}` < `${t.x},${t.y}`;
      this.cache.set(key, forward ? pts : reverse(pts));
      found++;
    }
    return { found, done: true };
  }

  /** Cell c's anchor: the tile of its sea nearest its middle, as x, y (worked out when first asked). */
  private anchor(c: number): [number, number] {
    let r = this.anchors[c];
    if (r < 0) {
      const m = new Uint8Array(CC);
      this.mainWater(c, m, new Int32Array(CC));
      let bd = Infinity;
      for (let i = 0; i < CC; i++) {
        const d = ((i % CELL) - 7.5) ** 2 + (Math.floor(i / CELL) - 7.5) ** 2;
        if (m[i] && d < bd) {
          bd = d;
          r = i;
        }
      }
      this.anchors[c] = r;
    }
    return [(c % this.gw) * CELL + (r % CELL), Math.floor(c / this.gw) * CELL + Math.floor(r / CELL)];
  }

  /**
   * Tile by tile over the sea of a cell or two (linked: their sea meets), from one tile of it to another: the tiles
   * between, x0,y0,x1,y1,... (x within the world), or null if they don't connect.
   */
  private within(cells: number[], ax: number, ay: number, bx: number, by: number): number[] | null {
    const { gw, slot } = this;
    const W = this.worldW;
    const masks = new Uint8Array(cells.length * CC);
    const stack = new Int32Array(CC);
    cells.forEach((c, k) => {
      slot[c] = k;
      this.mainWater(c, masks.subarray(k * CC, k * CC + CC), stack);
    });
    const idx = (x: number, y: number): number => {
      if (y < 0 || y >= this.world.H) return -1;
      x = ((x % W) + W) % W;
      const s = slot[Math.floor(y / CELL) * gw + Math.floor(x / CELL)];
      if (s < 0) return -1;
      const i = s * CC + (y % CELL) * CELL + (x % CELL);
      return masks[i] ? i : -1;
    };
    const xOf = (i: number): number => (cells[Math.floor(i / CC)] % gw) * CELL + ((i % CC) % CELL);
    const yOf = (i: number): number => Math.floor(cells[Math.floor(i / CC)] / gw) * CELL + Math.floor((i % CC) / CELL);
    const a = idx(ax, ay),
      b = idx(bx, by);
    let out: number[] | null = null;
    if (a >= 0 && b >= 0) {
      const parent = new Int32Array(cells.length * CC).fill(-1),
        queue = new Int32Array(cells.length * CC);
      let h = 0,
        t = 0;
      parent[a] = a;
      queue[t++] = a;
      while (h < t && parent[b] < 0) {
        const i = queue[h++],
          x = xOf(i),
          y = yOf(i);
        for (const j of [idx(x + 1, y), idx(x - 1, y), idx(x, y + 1), idx(x, y - 1)])
          if (j >= 0 && parent[j] < 0) {
            parent[j] = i;
            queue[t++] = j;
          }
      }
      if (parent[b] >= 0) {
        out = [];
        for (let i = parent[b]; i !== a; i = parent[i]) out.push(xOf(i), yOf(i));
        out = reverse(out);
      }
    }
    for (const c of cells) slot[c] = -1;
    return out;
  }

  /** From cell a's anchor to its linked neighbour b's: the tiles between (none when one is in sight of the other). */
  private hop(a: number, b: number): number[] | null {
    const n = this.gw * this.gh;
    const key = a < b ? a * n + b : b * n + a;
    let tiles = this.hops.get(key);
    if (tiles === undefined) {
      const [ax, ay] = this.anchor(Math.min(a, b)),
        [bx, by] = this.anchor(Math.max(a, b));
      const ux = bx + Math.round((ax - bx) / this.worldW) * this.worldW;
      tiles = this.lineOfSight(ax, ay, ux, by) ? [] : this.within([a, b], ax, ay, bx, by);
      this.hops.set(key, tiles);
    }
    return tiles && a > b ? reverse(tiles) : tiles;
  }

  /**
   * Through a corridor of linked cells from one harbour's way out to the other's: out of the harbour, from anchor to
   * anchor (round the land between, where there is some), into the other harbour. Points x0,y0,x1,y1,..., each in sight
   * of the next, x unwrapped across the date line.
   */
  private channel(cells: number[], from: Harbour, to: Harbour): number[] | null {
    const W = this.worldW;
    const out: number[] = [];
    let px = from.path[0];
    const add = (x: number, y: number): void => {
      x += Math.round((px - x) / W) * W;
      px = x;
      out.push(x, y);
    };
    const addAll = (pts: number[]): void => {
      for (let i = 0; i < pts.length; i += 2) add(pts[i], pts[i + 1]);
    };
    // from the last point to (x, y), both on cell c's sea: straight if in sight, else round by the tiles
    const reach = (c: number, x: number, y: number): boolean => {
      const lx = out[out.length - 2],
        ly = out[out.length - 1];
      const ux = x + Math.round((lx - x) / W) * W;
      if (!this.lineOfSight(lx, ly, ux, y)) {
        const between = this.within([c], lx, ly, x, y);
        if (!between) return false;
        addAll(between);
      }
      add(x, y);
      return true;
    };
    addAll(from.path);
    if (!reach(cells[0], ...this.anchor(cells[0]))) return null;
    for (let k = 1; k < cells.length; k++) {
      const between = this.hop(cells[k - 1], cells[k]);
      if (!between) return null;
      addAll(between);
      add(...this.anchor(cells[k]));
    }
    const end = to.path.length - 2;
    if (!reach(cells[cells.length - 1], to.path[end], to.path[end + 1])) return null;
    addAll(reverse(to.path).slice(2));
    return out;
  }

  /** String pulling: the fewest waypoints along the tiles whose legs stay on open water. */
  private straighten(tiles: number[]): number[] {
    const n = tiles.length / 2;
    const ok = (i: number, j: number): boolean => this.lineOfSight(tiles[2 * i], tiles[2 * i + 1], tiles[2 * j], tiles[2 * j + 1]);
    const pts = [tiles[0], tiles[1]];
    let i = 0;
    while (i < n - 1) {
      // gallop out, then halve back: the farthest tile in sight (near enough)
      let good = i + 1,
        step = 1;
      while (good + step < n && ok(i, good + step)) {
        good += step;
        step *= 2;
      }
      let bad = Math.min(n, good + step);
      while (bad - good > 1) {
        const mid = (good + bad) >> 1;
        if (ok(i, mid)) good = mid;
        else bad = mid;
      }
      pts.push(tiles[2 * good], tiles[2 * good + 1]);
      i = good;
    }
    return pts;
  }

  /** Every tile a ship passes on the straight line from one tile to another is open water. */
  private lineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    // every tile the line passes through (a ship is drawn on the tile nearest it), each once: the line crosses a column
    // boundary at t = (2kx + 1) / 2ax and a row boundary at t = (2ky + 1) / 2ay; through a corner, both side tiles count
    const ax = Math.abs(x1 - x0),
      ay = Math.abs(y1 - y0),
      sx = Math.sign(x1 - x0),
      sy = Math.sign(y1 - y0);
    let x = x0,
      y = y0,
      kx = 0,
      ky = 0;
    while (kx < ax || ky < ay) {
      const cx = kx < ax ? (2 * kx + 1) * ay : Infinity,
        cy = ky < ay ? (2 * ky + 1) * ax : Infinity;
      if (cx < cy) {
        x += sx;
        kx++;
      } else if (cy < cx) {
        y += sy;
        ky++;
      } else {
        if (!this.sea(x + sx, y) || !this.sea(x, y + sy)) return false;
        x += sx;
        y += sy;
        kx++;
        ky++;
      }
      if (!this.sea(x, y)) return false;
    }
    return true;
  }
}

function reverse(pts: number[]): number[] {
  const out: number[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
  return out;
}
