// Moon bases (shared/src/lunar.ts): the launches from the Earth's spaceports, the landers on their way, and the bases
// they build on the Moon. Kept by the Earth's game (moonbases.json in its save), which has the mayors and their money;
// the bases themselves stand in the Moon's world, which nobody plays: only a base's own city builds there, and only
// the modules that have landed. Both worlds' Nets serve it: the Earth's page shows the missions, the Moon's the bases.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  CHUNK,
  PWRBIT,
  LAUNCH_FEE,
  MAX_DESIGNS,
  MAX_LAUNCHES,
  MISSIONS,
  MISSION_KINDS,
  PAYLOAD_PER_LAUNCH,
  MOON_TECH,
  FLIGHT_MS,
  arrivesAt,
  CORE_MODULES,
  MODULES,
  MOONBASE_MILESTONE,
  TECHS,
  TOOLS,
  applyBuildRules,
  addManifest,
  checkDesign,
  checkManifest,
  chunkKey,
  failFraction,
  flyDesign,
  manifestTonnes,
  presetFor,
  countCustomIn,
  moduleKind,
  moduleOfKind,
  moduleTool,
  type BuildPlayer,
  type BuildResult,
  type ClaimInfo,
  type Manifest,
  type LegId,
  type MissionInfo,
  type MissionKind,
  type RocketDesign,
  type MoonBaseInfo,
  type MyMoonBase,
  type ToolId,
} from '@globalcity/shared';
import type { World } from './world.ts';
import { spend, refreshMilestoneStats, type Players, type PlayerRecord } from './players.ts';
import type { Satellites } from './launches.ts';
import { atomicWrite } from './persist.ts';
import { config } from './config.ts';
import { log, warn } from './util.ts';

interface MissionRec {
  manifest: Manifest;
  launchAt: number;
  landAt: number;
  landed?: boolean;
  /** (the first, with no plot yet) reached lunar orbit: its mayor has heard to pick a plot */
  arrived?: boolean;
  /** where its rocket falls short (kept from everyone, the owner too, till it does) */
  failsIn?: LegId;
  /** it fell short: lost, its cargo with it (it doesn't count as one of the base's launches) */
  failed?: boolean;
  /** where it crashed on the Moon (its descent fell short) */
  crash?: { cx: number; cy: number };
}
interface BaseRec {
  id: string;
  /** the Earth city (its mayor's record) the base belongs to; null once that city is gone: a monument */
  ownerId: string | null;
  /** as they were when last known (the city's, while it has one) */
  cityName: string;
  mayor: string;
  color: string;
  /** its plot on the Moon; null till its first lander reaches the Moon and its mayor picks one (landHere) */
  cx: number | null;
  cy: number | null;
  missions: MissionRec[];
  /** landed, not yet placed */
  stock: Manifest;
  /** the Moon base milestone reached */
  complete?: boolean;
}

/** What the bases tell the rest of the server. */
export interface MoonBaseHooks {
  /** the public list changed (a launch, a landing, a base's milestone, a base's city gone) */
  changed(): void;
  /** this mayor's own base changed (send them 'myMoonBase') */
  changedFor(ownerId: string): void;
  /** news for everyone (except `except`), or for one mayor */
  toast(t: { playerId: string; except?: string; msg: string; kind: 'info' | 'success' | 'error'; big?: boolean }): void;
}

/** A launch as asked for (ClientMsg 'launch'). */
export interface LaunchRequest {
  kind?: MissionKind;
  manifest?: unknown;
  rocket?: unknown;
}

/** The launches a base has had that didn't fail (on their way or landed). */
const flown = (b: BaseRec): MissionRec[] => b.missions.filter((m) => !m.failed);

export class MoonBases {
  private readonly bases = new Map<string, BaseRec>();
  /** the satellites (launches.ts): launched from here, and one launch in flight per city counts them too */
  satellites: Satellites | null = null;
  hooks: MoonBaseHooks = { changed: () => {}, changedFor: () => {}, toast: () => {} };

  /**
   * file: where they are saved; earth: the Earth's world and mayors; moon: the Moon's world (null on a server without
   * one: no launches) and whose plots are taken there.
   */
  constructor(
    private readonly file: string,
    private readonly earth: { world: World; players: Players },
    private readonly moon: { world: World; players: Players } | null,
  ) {
    try {
      if (fs.existsSync(file)) for (const b of JSON.parse(fs.readFileSync(file, 'utf8')) as BaseRec[]) this.bases.set(b.id, b);
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }

  private save(): void {
    atomicWrite(this.file, JSON.stringify([...this.bases.values()]));
  }

  /** The base of the city of mayor `ownerId`. */
  baseOf(ownerId: string): BaseRec | undefined {
    for (const b of this.bases.values()) if (b.ownerId === ownerId) return b;
    return undefined;
  }
  private baseAt(cx: number, cy: number): BaseRec | undefined {
    for (const b of this.bases.values()) if (b.cx === cx && b.cy === cy) return b;
    return undefined;
  }
  private inFlight(b: BaseRec): MissionRec | undefined {
    return b.missions.find((m) => !m.landed && !m.failed);
  }
  /** Is plot (cx, cy) on the Moon free for a new base? */
  private plotFree(cx: number, cy: number): boolean {
    const w = this.moon?.world;
    if (!w || !Number.isInteger(cx) || !Number.isInteger(cy) || cx < 0 || cy < 0 || cx >= w.CX || cy >= w.CY) return false;
    return !this.baseAt(cx, cy) && !this.moon!.players.ownerOf(cx, cy);
  }

  /** p's city's spaceport, and whether it has power. */
  private spaceport(p: PlayerRecord): { powered: boolean } | null {
    const mine = new Set(p.chunks);
    const w = this.earth.world;
    let found: { powered: boolean } | null = null;
    for (const b of w.buildings.list()) {
      if (b.kind !== 'spaceport' || !mine.has(chunkKey(Math.floor((b.x + 1) / CHUNK), Math.floor((b.y + 1) / CHUNK)))) continue;
      found = { powered: (w.get(b.x + 1, b.y + 1) & PWRBIT) !== 0 };
      if (found.powered) break;
    }
    return found;
  }

  /** Why p can't launch mission `kind` now (whatever its rocket), or null when they can. */
  cantLaunch(p: PlayerRecord, kind: MissionKind = 'lander'): string | null {
    if (kind === 'lander' && !this.moon) return 'This server has no Moon';
    if (p.monument) return 'A monument doesn’t launch';
    const tech = TECHS.find((t) => t.id === MOON_TECH)!;
    if (this.earth.players.science < tech.cost) return `The world hasn’t researched ${tech.name.toLowerCase()} yet: see 🔬 Research`;
    const sp = this.spaceport(p);
    if (!sp) return 'Your city needs a spaceport to launch from';
    if (!sp.powered) return 'Your spaceport needs power';
    const b = this.baseOf(p.id);
    if (kind === 'lander' && b && flown(b).length >= MAX_LAUNCHES) return `Your base has had all of its ${MAX_LAUNCHES} launches`;
    if ((b && this.inFlight(b)) || this.satellites?.flying(p.id)) return 'A launch is already on its way: one at a time';
    if (kind !== 'lander' && this.satellites?.has(p.id, kind)) return `Your city already has a ${MISSIONS[kind].name.toLowerCase()}`;
    if (p.funds < LAUNCH_FEE) return `A launch costs at least $${LAUNCH_FEE.toLocaleString('en-US')}`;
    return null;
  }
  /** ... for every mission. */
  cantLaunchKinds(p: PlayerRecord): Record<MissionKind, string | null> {
    return Object.fromEntries(MISSION_KINDS.map((k) => [k, this.cantLaunch(p, k)])) as Record<MissionKind, string | null>;
  }

  /**
   * Launch for p: mission `kind` (a Moon lander unless said) on `rocket` (the mission's ready-made one unless given).
   * A lander carries `manifest` (the first goes into lunar orbit and waits there for p to pick a plot, landHere;
   * later ones land at the base). The rocket is paid for; one that falls short flies, and fails where it does.
   * Returns why not, or null.
   */
  launch(p: PlayerRecord, req: LaunchRequest, now = Date.now()): string | null {
    const kind = req.kind ?? 'lander';
    const why = this.cantLaunch(p, kind);
    if (why) return why;
    let b = this.baseOf(p.id);
    let payloadT = MISSIONS[kind].payloadT ?? 0;
    if (kind === 'lander') {
      const bad = checkManifest(
        req.manifest,
        flown(b ?? ({ missions: [] } as unknown as BaseRec)).map((m) => m.manifest),
      );
      if (bad) return bad;
      payloadT = manifestTonnes(req.manifest as Manifest);
    }
    let rocket: RocketDesign;
    if (req.rocket !== undefined) {
      const bad = checkDesign(req.rocket);
      if (bad) return bad;
      rocket = req.rocket as RocketDesign;
    } else {
      const preset = presetFor(kind, payloadT);
      if (!preset) return `Too heavy for the ready-made rockets (${PAYLOAD_PER_LAUNCH} t at most): design a rocket of your own`;
      rocket = preset.design;
    }
    const r = flyDesign(rocket, payloadT, MISSIONS[kind].legs);
    if (p.funds < r.price) return `This launch costs $${r.price.toLocaleString('en-US')}`;
    spend(p, 'construction', r.price);
    this.earth.players.dirty = true;
    const city = p.cityName || `${p.name}'s city`;
    if (kind !== 'lander') {
      this.satellites!.launch(p, kind, r.failsIn, now);
      this.hooks.toast({ playerId: '*', except: p.id, kind: 'info', msg: `🚀 ${city} launches a ${MISSIONS[kind].name.toLowerCase()}!` });
      return null;
    }
    if (!b) {
      b = { id: crypto.randomUUID(), ownerId: p.id, cityName: p.cityName, mayor: p.name, color: p.color, cx: null, cy: null, missions: [], stock: {} };
      this.bases.set(b.id, b);
    }
    const flight = FLIGHT_MS / Math.max(1e-6, config.missionSpeed);
    const m: MissionRec = { manifest: { ...(req.manifest as Manifest) }, launchAt: now, landAt: Math.round(now + flight) };
    if (r.failsIn) m.failsIn = r.failsIn;
    b.missions.push(m);
    this.save();
    const n = flown(b).length;
    log(
      `${p.name} (${p.cityName}) launched to the Moon, mission ${n}${b.cx === null ? '' : `, to ${b.cx},${b.cy}`}${r.failsIn ? ` (falls short: ${r.failsIn})` : ''}`,
    );
    this.hooks.toast({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: `🚀 ${city} launches ${n === 1 ? 'a lander to build a base on the Moon' : 'a resupply lander to its Moon base'}!`,
    });
    this.hooks.changed();
    this.hooks.changedFor(p.id);
    return null;
  }

  /** Why p can't land its waiting lander on plot (cx, cy) now, or null when it can. */
  cantLand(p: PlayerRecord, cx: number, cy: number, now = Date.now()): string | null {
    const b = this.baseOf(p.id);
    const m = b && this.inFlight(b);
    if (!b || !m) return 'You have no lander on its way: launch from your spaceport on the Earth';
    if (b.cx !== null) return 'Your base is already on the Moon';
    if (now < arrivesAt(m)) return 'Your lander isn’t at the Moon yet';
    if (!this.plotFree(cx, cy)) return 'This plot is taken';
    return null;
  }

  /** p's first lander, waiting in lunar orbit, lands on plot (cx, cy): the base's from now on. Returns why not, or null. */
  landHere(p: PlayerRecord, cx: number, cy: number, now = Date.now()): string | null {
    const why = this.cantLand(p, cx, cy, now);
    if (why) return why;
    const b = this.baseOf(p.id)!;
    const m = this.inFlight(b)!;
    if (m.failsIn === 'descent') {
      // (it falls short on the way down: it crashes there, and the plot stays free)
      m.crash = { cx, cy };
      this.fail(b, m);
      return null;
    }
    Object.assign(b, { cx, cy });
    this.touchDown(b, m);
    return null;
  }

  /** Landers whose time has come touch down (the first, with no plot yet, waits in lunar orbit for its mayor). */
  tick(now = Date.now()): void {
    for (const b of this.bases.values())
      for (const m of [...b.missions]) {
        if (m.landed || m.failed) continue;
        if (m.failsIn && m.failsIn !== 'descent' && now >= m.launchAt + failFraction('lander', m.failsIn) * (m.landAt - m.launchAt)) {
          this.fail(b, m);
          continue;
        }
        if (b.cx === null) {
          if (m.arrived || now < arrivesAt(m)) continue;
          m.arrived = true;
          this.save();
          log(`Moon base ${b.cityName}: its lander is in lunar orbit, waiting for a plot`);
          if (b.ownerId) {
            this.hooks.toast({
              playerId: b.ownerId,
              kind: 'success',
              big: true,
              msg: '🌙 Your lander is in orbit round the Moon! Zoom in on the Moon’s page and pick a free plot for it to land on.',
            });
            this.hooks.changedFor(b.ownerId);
          }
          continue;
        }
        if (m.landAt <= now) {
          if (m.failsIn === 'descent') {
            m.crash = { cx: b.cx, cy: b.cy! };
            this.fail(b, m);
          } else this.touchDown(b, m);
        }
      }
  }

  /** Lander `m`'s rocket fell short: it is lost where it did, its cargo with it. A base whose landers have all been
   *  lost before it had a plot goes (the city can try again from scratch). */
  private fail(b: BaseRec, m: MissionRec): void {
    m.failed = true;
    const how =
      m.failsIn === 'climb'
        ? 'fell back on its climb and was lost over the ocean'
        : m.failsIn === 'tli'
          ? 'is stuck in Earth orbit: it never left for the Moon'
          : m.failsIn === 'loi'
            ? 'swung past the Moon and is lost in space'
            : 'crashed on the Moon';
    log(`Moon base ${b.cityName}: a lander ${how}`);
    if (b.cx === null && b.missions.every((x) => x.failed)) this.bases.delete(b.id);
    this.save();
    if (b.ownerId) {
      this.hooks.toast({ playerId: b.ownerId, kind: 'error', big: true, msg: `💥 Your lander's rocket ran out of fuel: it ${how}, with its cargo.` });
      this.hooks.toast({ playerId: '*', except: b.ownerId, kind: 'info', msg: `💥 ${b.cityName}'s lander ${how}` });
      this.hooks.changedFor(b.ownerId);
    }
    this.hooks.changed();
  }

  /** Lander `m` touches down at the base's plot: the first puts the lander itself on it. */
  private touchDown(b: BaseRec, m: MissionRec): void {
    m.landed = true;
    if (flown(b)[0] === m) this.placeLander(b);
    b.stock = addManifest(b.stock, m.manifest);
    this.save();
    log(`Moon base ${b.cityName}: lander ${flown(b).indexOf(m) + 1} touched down at ${b.cx},${b.cy}`);
    if (b.ownerId) {
      this.hooks.toast({
        playerId: b.ownerId,
        kind: 'success',
        big: true,
        msg: `🌙 Touchdown! Your lander is on the Moon: build what it brought from the toolbar on the Moon’s page.`,
      });
      this.hooks.toast({ playerId: '*', except: b.ownerId, kind: 'info', msg: `🌙 ${b.cityName}'s lander touched down on the Moon` });
      this.hooks.changedFor(b.ownerId);
    }
    this.hooks.changed();
  }

  /** The lander, in the middle of the plot (or as near it as there is room). */
  private placeLander(b: BaseRec): void {
    if (b.cx === null || b.cy === null) return;
    const p = this.builder(b);
    const mid = CHUNK / 2;
    for (let r = 0; r < mid - 2; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const res = applyBuildRules(this.moon!.world, p, moduleTool('lander'), b.cx * CHUNK + mid + dx, b.cy * CHUNK + mid + dy, { moonBase: true });
          if (res.ok) return;
        }
    warn(`Moon base ${b.id}: no room for the lander`);
  }

  /** The build rules' view of a base's city: its one plot, money no object (modules come from what has landed). */
  private builder(b: BaseRec): BuildPlayer {
    return {
      funds: Number.MAX_SAFE_INTEGER,
      ownsChunk: (cx, cy) => cx === b.cx && cy === b.cy,
      unlocked: () => [],
      inSeason: () => true,
      railLinked: false,
      countMilestone: () => 0,
      countCustom: () => 0,
      sciencePool: 0,
    };
  }

  /** p places a module (its tool) at (x, y) on the Moon, or takes one back up (the bulldozer). */
  build(p: PlayerRecord, tool: ToolId, x: number, y: number): BuildResult {
    const b = this.baseOf(p.id);
    if (!b || !this.moon) return { ok: false, msg: 'Your city has no base on the Moon: launch from your spaceport', kind: 'info' };
    const world = this.moon.world;
    if (tool === 'bulldozer') {
      const at = Number.isInteger(x) && Number.isInteger(y) ? world.buildings.at(x, y) : undefined;
      const mod = at ? moduleOfKind(at.kind) : null;
      const r = applyBuildRules(world, this.builder(b), 'bulldozer', x, y, { moonBase: true });
      if (r.ok && mod) {
        b.stock = addManifest(b.stock, { [mod]: 1 });
        this.save();
        this.hooks.changedFor(p.id);
      }
      return r;
    }
    const mod = moduleOfKind(TOOLS[tool]?.custom ?? '');
    if (!mod || mod === 'lander') return { ok: false, msg: 'Only the base’s modules can be built on the Moon', kind: 'info' };
    if (!(b.stock[mod] ?? 0)) return { ok: false, msg: `No ${MODULES[mod].name.toLowerCase()} waiting on the Moon: send one on a launch`, kind: 'info' };
    const r = applyBuildRules(world, this.builder(b), tool, x, y, { moonBase: true });
    if (!r.ok) return r;
    b.stock = addManifest(b.stock, { [mod]: 1 }, -1);
    this.checkMilestone(b, p);
    this.save();
    this.hooks.changedFor(p.id);
    return r;
  }

  /** The core base stands: the Moon base milestone, for good. */
  private checkMilestone(b: BaseRec, p: PlayerRecord): void {
    if (b.complete || !this.moon || b.cx === null || b.cy === null) return;
    const key = [chunkKey(b.cx, b.cy)];
    if (!CORE_MODULES.every((m) => countCustomIn(this.moon!.world, key, moduleKind(m)) > 0)) return;
    b.complete = true;
    p.moonBase = true;
    refreshMilestoneStats(p);
    this.earth.players.dirty = true;
    log(`${p.name} (${p.cityName}) reached the Moon base milestone`);
    this.hooks.toast({
      playerId: p.id,
      kind: 'success',
      big: true,
      msg: `🏛 Milestone: ${MOONBASE_MILESTONE.name}! It unlocks the Moon rock museum for your city on the Earth. See 🏛 Milestones.`,
    });
    this.hooks.toast({ playerId: '*', except: p.id, kind: 'info', msg: `🏛 ${p.cityName || `${p.name}'s city`} (${p.name}) built a base on the Moon` });
    this.hooks.changed();
  }

  /**
   * p's city is gone (abandoned, released, or retired: `monument` its new record): a retired city's base goes with
   * it; otherwise the base stays on the Moon as it is, a monument to the city.
   */
  cityEnded(p: PlayerRecord, monument: PlayerRecord | null): void {
    const b = this.baseOf(p.id);
    if (!b) return;
    if (b.cx === null) {
      // nothing on the Moon yet (its lander never landed): it goes with the city
      this.bases.delete(b.id);
      this.save();
      this.hooks.changed();
      return;
    }
    b.ownerId = monument ? monument.id : null;
    if (monument && b.complete) monument.moonBase = true;
    this.save();
    this.hooks.changed();
  }

  /** The owner's record, with the names it has now. */
  private refresh(b: BaseRec): PlayerRecord | undefined {
    const o = b.ownerId ? this.earth.players.players.get(b.ownerId) : undefined;
    if (o && o.cityName) Object.assign(b, { cityName: o.cityName, mayor: o.name, color: o.color });
    return o;
  }

  private info(b: BaseRec): MoonBaseInfo {
    this.refresh(b);
    return {
      id: b.id,
      ownerId: b.ownerId,
      cityName: b.cityName,
      mayor: b.mayor,
      color: b.color,
      cx: b.cx,
      cy: b.cy,
      launches: flown(b).length,
      complete: !!b.complete,
    };
  }
  private missionInfo(b: BaseRec, m: MissionRec): MissionInfo {
    return {
      cityName: b.cityName,
      mayor: b.mayor,
      ownerId: b.ownerId,
      n: flown(b).indexOf(m) + 1,
      launchAt: m.launchAt,
      landAt: m.landAt,
      cx: b.cx,
      cy: b.cy,
    };
  }

  /** Every base, and the landers on their way. */
  list(): { bases: MoonBaseInfo[]; missions: MissionInfo[] } {
    const bases: MoonBaseInfo[] = [],
      missions: MissionInfo[] = [];
    for (const b of this.bases.values()) {
      bases.push(this.info(b));
      const m = this.inFlight(b);
      if (m) missions.push(this.missionInfo(b, m));
    }
    return { bases, missions };
  }

  /** p's own base, for them. */
  mine(p: PlayerRecord): MyMoonBase | null {
    const b = this.baseOf(p.id);
    if (!b) return null;
    const m = this.inFlight(b);
    return { ...this.info(b), stock: { ...b.stock }, sent: flown(b).map((x) => ({ ...x.manifest })), inFlight: m ? this.missionInfo(b, m) : null };
  }

  /** The bases' plots, as the Moon's page shows claims (a monument's base: one of the monuments). */
  claims(): ClaimInfo[] {
    return [...this.bases.values()].flatMap((b) => {
      if (b.cx === null || b.cy === null) return [];
      const o = this.refresh(b);
      const c: ClaimInfo = {
        cx: b.cx,
        cy: b.cy,
        ownerId: b.ownerId ?? `moonbase:${b.id}`,
        ownerName: b.mayor,
        cityName: `${b.cityName} Moon Base`,
        color: b.color,
        pop: 0,
        idleDays: 0,
      };
      if (!o || o.monument) c.monument = true;
      return [c];
    });
  }

  /** p keeps a rocket design in slot `slot`, or clears it (null). Returns why not, or null. */
  saveRocket(p: PlayerRecord, slot: number, design: unknown): string | null {
    if (!Number.isInteger(slot) || slot < 0 || slot >= MAX_DESIGNS) return 'No such slot';
    if (design !== null) {
      const bad = checkDesign(design);
      if (bad) return bad;
    }
    const list = (p.rockets ??= []);
    while (list.length < MAX_DESIGNS) list.push(null);
    list[slot] = design === null ? null : structuredClone(design as RocketDesign);
    this.earth.players.dirty = true;
    return null;
  }
  /** p's designs, MAX_DESIGNS slots. */
  rockets(p: PlayerRecord): (RocketDesign | null)[] {
    return Array.from({ length: MAX_DESIGNS }, (_, i) => p.rockets?.[i] ?? null);
  }

  /** Earth mayor (id, token) as a base's owner sees the Moon's page: who they are, or null. */
  verify(id: unknown, token: unknown): PlayerRecord | null {
    return this.earth.players.verify(id, token);
  }

  /** devReset: no bases. */
  reset(): void {
    this.bases.clear();
    fs.rmSync(this.file, { force: true });
  }
}
