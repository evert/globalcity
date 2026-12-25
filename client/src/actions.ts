// Game-level actions shared by the UI and the input handler.
import type { GoodsStock, ToolId, BuildOpts, Manifest, MissionKind, FuelCellMode, ScrapInto, StoreHolds, TankHolds, SandboxMap } from '@globalcity/shared';
import {
  AHEAD,
  CHUNK,
  CHUNKS_X,
  CHUNKS_Y,
  clamp,
  groundAt,
  inWorld,
  planAt,
  moduleOfKind,
  TOOLS,
  isDomeId,
  roomOfTool,
  roomSpot,
  cantRoom,
  footprintOrigin,
  gateAt,
  isStationKind,
  stationKind,
  isRoomId,
  isFarmTool,
  type FarmOp,
  type FarmToolId,
} from '@globalcity/shared';
import type { Net } from './net.ts';
import type { Renderer } from './renderer.ts';
import type { AppState } from './state.ts';
import { Predictor } from './predict.ts';

export class Actions {
  /** shows builds before the server confirms them */
  readonly predictor: Predictor;
  constructor(
    readonly state: AppState,
    readonly net: Net,
    readonly renderer: Renderer,
  ) {
    this.predictor = new Predictor(renderer.map, renderer.customs, state);
    // (a base's rules: the Moon's, and Mars' with its crew there)
    const rules = (): void => {
      const mars = state.here.world === 'mars';
      this.predictor.moonBase = state.here.world === 'moon' || mars;
      this.predictor.track = mars;
      // (my blueprints too: nothing else goes on them)
      this.predictor.blocked = mars ? (x, y) => groundAt(renderer.marsHeights, x, y) !== AHEAD.clear || !!planAt(state.myBase?.plans, x, y) : undefined;
    };
    rules();
    state.on('world', rules);
    this.predictor.placeAs = renderer.placeAs = (tool, x, y) => this.placeAs(tool, x, y);
    renderer.canPlace = (tool, x, y) => (roomOfTool(tool) ? this.canRoom(tool, x, y) : this.predictor.canPlace(tool, x, y));
  }

  /** What a click of `tool` at (x, y) places, and by what click: near a free gate of a dome of mine a freight station is
   *  that gate's (shared marsstation.ts, as the server has it), and a room goes to the nearest free spot of the dome; all else is as it is. */
  private placeAs(tool: ToolId, x: number, y: number): { tool: ToolId; x: number; y: number } {
    const room = roomOfTool(tool);
    if (room) {
      const h = this.domeHere(x, y),
        s = h && roomSpot(h.d.id, h.rooms, room, x - h.at.x, y - h.at.y);
      return s ? { tool, x: h.at.x + s.x + 1, y: h.at.y + s.y + 1 } : { tool, x, y };
    }
    if (tool !== 'moon_freight') return { tool, x, y };
    const base = this.state.myBase,
      { customs } = this.renderer;
    const g = gateAt(base?.domes ?? [], x, y, (tx, ty) => isStationKind(customs.at(tx, ty)?.kind ?? '') || planAt(base?.plans, tx, ty)?.id === 'freight');
    return g ? { tool: stationKind(g.side), x: g.x + 1, y: g.y + 1 } : { tool, x, y };
  }

  /** My dome on (x, y), and its rooms: those there and those to come. */
  private domeHere(x: number, y: number) {
    const at = this.renderer.customs.at(x, y),
      base = this.state.myBase,
      d = at && base?.domes?.find((q) => q.x === at.x && q.y === at.y);
    if (!d) return null;
    const plans = (base!.plans ?? []).flatMap((p) =>
      isRoomId(p.id) && at.x <= p.x && p.x < at.x + at.w && at.y <= p.y && p.y < at.y + at.h ? [{ id: p.id, x: p.x - at.x, y: p.y - at.y }] : [],
    );
    return { at, d, rooms: [...d.rooms, ...plans] };
  }
  /** Can room `tool` go on my dome at (x, y)? */
  private canRoom(tool: ToolId, x: number, y: number): boolean {
    const o = footprintOrigin(TOOLS[tool], x, y),
      h = this.domeHere(x, y);
    return !!h && !cantRoom(h.d.id, h.rooms, roomOfTool(tool)!, o.x0 - h.at.x, o.y0 - h.at.y);
  }

  flyToChunk(cx: number, cy: number, zoom = 1, ms = 700): void {
    cx = clamp(cx, 0, CHUNKS_X - 1);
    cy = clamp(cy, 0, CHUNKS_Y - 1);
    this.renderer.flyTo((cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK, zoom, ms);
  }

  flyToTile(x: number, y: number, zoom = 1, ms = 700): void {
    this.renderer.flyTo(x, y, zoom, ms);
  }

  claim(cx: number, cy: number): boolean {
    return this.net.send({ t: 'claim', cx, cy });
  }

  /** Ask the server for a random claimable chunk (`farm`: good farmland); the answer arrives as 'freeSpot'. */
  findRandom(farm = false): boolean {
    return this.net.send(farm ? { t: 'findRandom', farm } : { t: 'findRandom' });
  }

  /** The map over (x, y), close up. */
  showTile(x: number, y: number): void {
    this.flyToTile(x, y, Math.max(this.renderer.cam.zoom, 2));
  }

  /** Build `tool` at (x, y); `opts.fill`: part of a dragged box, `opts.variant`: which design (2x2 parks). False: not
   *  sent (what it lays is there already, as where a drag runs over a stretch of road: skipped quietly). */
  build(tool: ToolId, x: number, y: number, opts: BuildOpts = {}): boolean {
    if (!inWorld(x, y) || tool === 'query') return false;
    if (isFarmTool(tool)) return this.farmTool(tool, { x, y }, { x, y });
    if (this.predictor.already(tool, x, y)) return false;
    const seq = this.predictor.next();
    const extra = {
      ...(opts.fill ? { fill: true } : {}),
      ...(opts.variant !== undefined ? { variant: opts.variant } : {}),
      ...(opts.max !== undefined ? { max: opts.max } : {}),
    };
    if (!this.net.send({ t: 'build', tool, x, y, seq, ...extra })) return false;
    // (on Mars before crew a click places a blueprint, and Pick up on one takes it away, or a wreck: nothing to show
    // ahead)
    const base = this.state.here.world === 'mars' ? this.state.myBase : null;
    // (with none of it in stock: an outline for the workshop, the same)
    // (and Pick up on a dome takes a room in it, or none at all)
    const id = tool === 'wire' ? 'cable' : moduleOfKind(TOOLS[tool].custom ?? '');
    const outline = tool === 'rail' || tool === 'pipe' || id === 'freight' || !!roomOfTool(tool) || (id && !base?.stock[id]);
    const dome = (): boolean => isDomeId(moduleOfKind(this.renderer.customs.at(x, y)?.kind ?? ''));
    if (base && (!base.crew || outline || (tool === 'bulldozer' && (planAt(base.plans, x, y) || this.wreckAt(x, y) || dome())))) return true;
    this.predictor.predict(seq, tool, x, y, opts);
    return true;
  }

  /** Something for my farm, or a farm for my city (shared farmmsg.ts). */
  farm(op: FarmOp): boolean {
    return this.net.send({ t: 'farm', ...op });
  }
  /** A farmer's tool on (x, y), or over a box. */
  farmTool(tool: FarmToolId, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
    const f = this.state.farm;
    if (!f) return false;
    const box = { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
    if (tool === 'field' || tool === 'pasture') {
      const pasture = tool === 'pasture',
        { into } = f.box(a, b, pasture);
      return this.farm({ op: 'field', ...box, ...(into ? { into: into.id } : {}), ...(pasture ? { pasture } : {}) });
    }
    if (tool === 'unfield') return this.farm({ op: 'unfield', ...box });
    if (tool === 'lot') {
      const lot = f.lotAt(a.x, a.y);
      return lot !== null && this.farm({ op: 'lot', lot });
    }
    const { x0, y0 } = footprintOrigin(TOOLS[tool], a.x, a.y);
    return this.farm({ op: 'place', kind: tool, x: x0, y: y0 });
  }

  /** A wreck on Mars on (x, y): a lost machine's tile, a crashed lander's 3x3. */
  private wreckAt(x: number, y: number): boolean {
    return this.state.marsWrecks.some((w) => (w.lander ? x >= w.x && x < w.x + 3 && y >= w.y && y < w.y + 3 : w.x === x && w.y === y));
  }

  /** Ask for my Moon base and whether I can launch (answered with 'myMoonBase'). */
  askMoonBase(): boolean {
    return this.net.send({ t: 'moonBase' });
  }

  /** Ask for my city's work on Venus (answered with 'myVenus'). */
  askVenus(): boolean {
    return this.net.send({ t: 'myVenus' });
  }

  /** Ask for my rover on Mars (answered with 'marsRover'). */
  askMars(): boolean {
    return this.net.send({ t: 'marsRover' });
  }
  private marsAsked = { mine: 0, map: 0 };
  /** A change to my rover or the Mars map came that was not from the version this page has: ask for all of it again
   *  (once in a while: the changes keep coming till it is here). */
  askMarsAgain(what: 'mine' | 'map'): void {
    const now = Date.now();
    if (now - this.marsAsked[what] < 3000) return;
    this.marsAsked[what] = now;
    this.net.send(what === 'mine' ? { t: 'marsRover' } : { t: 'marsRovers' });
  }
  /** Ask for my rover test yard (answered with 'roverYard'). */
  askRoverYard(): boolean {
    return this.net.send({ t: 'roverYard' });
  }
  /** A solution of a test yard level, for the server to check and keep (answered with 'roverYard'). */
  solveYard(level: number, program: string): boolean {
    return this.net.send({ t: 'roverSolve', level, program });
  }
  /** A yard level's leaderboard (answered with 'roverBoard'); my best rank on each level solved ('roverRanks'). */
  askRoverBoard(level: number): boolean {
    return this.net.send({ t: 'roverBoard', level });
  }
  askRoverRanks(): boolean {
    return this.net.send({ t: 'roverRanks' });
  }
  /** Keep my yard sandbox's map (no answer). */
  keepSandbox(map: SandboxMap): boolean {
    return this.net.send({ t: 'roverSandbox', map });
  }
  /** My stored programs; keep one, rename one, delete one (each answered with 'roverPrograms', or a toast why not). */
  askRoverPrograms(): boolean {
    return this.net.send({ t: 'roverPrograms' });
  }
  saveRoverProgram(name: string, program: string): boolean {
    return this.net.send({ t: 'roverProgramSave', name, program });
  }
  renameRoverProgram(name: string, to: string): boolean {
    return this.net.send({ t: 'roverProgramRename', name, to });
  }
  deleteRoverProgram(name: string): boolean {
    return this.net.send({ t: 'roverProgramDelete', name });
  }

  /** Land my first lander, waiting in lunar orbit, on plot (cx, cy): my base's from then on (on the Moon). */
  landOnMoon(cx: number, cy: number): boolean {
    return this.net.send({ t: 'moonSite', cx, cy });
  }

  /** Switch my Moon base's module at (x, y) on or off, or set whether it runs at night. */
  /** Switch my base's module at (x, y): on, its night setting, its workers, or a fuel cell plant's mode. */
  moonSwitch(
    x: number,
    y: number,
    sw: {
      on?: boolean;
      night?: boolean;
      workers?: number;
      mode?: FuelCellMode;
      holds?: TankHolds | StoreHolds;
      empty?: TankHolds | StoreHolds;
      storm?: 'work' | 'shelter';
    },
  ): boolean {
    return this.net.send({ t: 'moonSwitch', x, y, ...sw, ...this.onMars() });
  }

  /** Send one of my Moon base's parked landers home with `crew` aboard: the one at `at` (its pad's, or the lander
   *  module's, top-left tile), else any. */
  moonSendHome(crew: number, at?: { x: number; y: number }, goods?: GoodsStock): boolean {
    return this.net.send({ t: 'moonSendHome', crew, ...at, ...(goods ? { goods } : {}), ...this.onMars() });
  }

  /** Scrap my Moon base's parked lander at (x, y) (its pad's, or the lander module's, top-left tile). */
  moonScrap(x: number, y: number, into?: ScrapInto): boolean {
    return this.net.send({ t: 'moonScrap', x, y, ...(into ? { into } : {}), ...this.onMars() });
  }
  /** A base message's world: my Mars base's while Mars is on the screen (else the Moon's). */
  private onMars(): { world?: 'mars' } {
    return this.state.here.world === 'mars' ? { world: 'mars' } : {};
  }

  /** Launch a Moon base lander with `manifest` and `crew` aboard. */
  launch(manifest: Manifest, crew = 0): boolean {
    return this.net.send({ t: 'launch', manifest, crew });
  }

  /** Launch a lander with supplies `manifest`, or none, to another city's stranded Moon base `base`. */
  rescue(base: string, manifest: Manifest): boolean {
    return this.net.send({ t: 'rescue', base, manifest });
  }
  /** Fly my Moon base's parked lander at `at` to such a base. */
  moonHop(base: string, at: { x: number; y: number }): boolean {
    return this.net.send({ t: 'moonHop', base, ...at });
  }

  /** Launch mission `kind` (missions.ts), not a lander. */
  launchMission(kind: Exclude<MissionKind, 'lander'>, cargo?: Manifest, crew?: number): boolean {
    return this.net.send({ t: 'launch', kind, ...(cargo && Object.keys(cargo).length ? { cargo } : {}), ...(crew ? { crew } : {}) });
  }
  /** Watch my Mars base's machine `id` in the Mars panel ('': none); answered with 'marsMachine' as it changes. */
  watchMachine(id: string): boolean {
    return this.net.send({ t: 'marsMachine', id });
  }
  /** Ask for my Mars base (answered with 'marsBase'). */
  askMarsBase(): boolean {
    return this.net.send({ t: 'marsBase' });
  }

  query(x: number, y: number): boolean {
    if (!inWorld(x, y)) return false;
    return this.net.send({ t: 'query', x, y });
  }

  /** Ask for the emergency lifeline loan (the server checks eligibility). */
  lifeline(): boolean {
    return this.net.send({ t: 'lifeline' });
  }

  /** Retire my city as a monument and start over (the server checks the population). */
  monument(): boolean {
    return this.net.send({ t: 'monument' });
  }

  /** Give up my broke city and start over (the server checks funds and the lifeline). */
  abandon(): boolean {
    return this.net.send({ t: 'abandon' });
  }

  /** My name is `name` now. */
  named(name: string): void {
    if (!this.state.me || this.state.me.name === name) return;
    this.net.setName(name);
    this.state.setMe({ ...this.state.me, name });
  }

  rename(name: string): boolean {
    name = name.trim().slice(0, 24);
    if (!name) return false;
    this.named(name);
    return this.net.send({ t: 'rename', name });
  }

  /** Rename my city (the server is authoritative and echoes the name through the next claims update). */
  renameCity(name: string): boolean {
    name = name.trim().slice(0, 32);
    if (!name) return false;
    this.state.setCityName(name);
    return this.net.send({ t: 'renameCity', name });
  }
}
