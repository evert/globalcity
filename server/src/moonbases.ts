// Moon bases (shared/src/lunar.ts): the launches from the Earth's spaceports, the landers on their way, and the bases
// they build on the Moon. Kept by the Earth's game (moonbases.json in its save), which has the mayors and their money;
// the bases themselves stand in the Moon's world, which nobody plays: only a base's own city builds there, and only
// the modules that have landed. Both worlds' Nets serve it: the Earth's page shows the missions, the Moon's the bases.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  TRANQUILITY,
  CHUNK,
  PWRBIT,
  LAUNCH_COST,
  MAX_LAUNCHES,
  MOON_TECH,
  FLIGHT_MS,
  CORE_MODULES,
  MODULES,
  MOONBASE_MILESTONE,
  TECHS,
  TOOLS,
  applyBuildRules,
  addManifest,
  checkManifest,
  chunkKey,
  countCustomIn,
  moduleKind,
  moduleOfKind,
  moduleTool,
  type BuildPlayer,
  type BuildResult,
  type ClaimInfo,
  type Manifest,
  type MissionInfo,
  type MoonBaseInfo,
  type MyMoonBase,
  type ToolId,
} from '@globalcity/shared';
import type { World } from './world.ts';
import { spend, refreshMilestoneStats, type Players, type PlayerRecord } from './players.ts';
import { atomicWrite } from './persist.ts';
import { config } from './config.ts';
import { log, warn } from './util.ts';

interface MissionRec {
  manifest: Manifest;
  launchAt: number;
  landAt: number;
  landed?: boolean;
}
interface BaseRec {
  id: string;
  /** the Earth city (its mayor's record) the base belongs to; null once that city is gone: a monument */
  ownerId: string | null;
  /** as they were when last known (the city's, while it has one) */
  cityName: string;
  mayor: string;
  color: string;
  /** its plot on the Moon */
  cx: number;
  cy: number;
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

export class MoonBases {
  private readonly bases = new Map<string, BaseRec>();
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
    return b.missions.find((m) => !m.landed);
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

  /** Why p can't launch now, or null when they can. */
  cantLaunch(p: PlayerRecord): string | null {
    if (!this.moon) return 'This server has no Moon';
    if (p.monument) return 'A monument doesn’t launch';
    const tech = TECHS.find((t) => t.id === MOON_TECH)!;
    if (this.earth.players.science < tech.cost) return `The world hasn’t researched ${tech.name.toLowerCase()} yet: see 🔬 Research`;
    const sp = this.spaceport(p);
    if (!sp) return 'Your city needs a spaceport to launch from';
    if (!sp.powered) return 'Your spaceport needs power';
    const b = this.baseOf(p.id);
    if (b && b.missions.length >= MAX_LAUNCHES) return `Your base has had all of its ${MAX_LAUNCHES} launches`;
    if (b && this.inFlight(b)) return 'A lander is already on its way: one at a time';
    if (p.funds < LAUNCH_COST) return `A launch costs $${LAUNCH_COST.toLocaleString('en-US')}`;
    return null;
  }

  /** Why p can't claim a landing site on the Moon (before its first launch), or null when they can. */
  cantClaim(p: PlayerRecord): string | null {
    if (!this.moon) return 'This server has no Moon';
    if (p.monument) return 'A monument doesn’t launch';
    const tech = TECHS.find((t) => t.id === MOON_TECH)!;
    if (this.earth.players.science < tech.cost) return `The world hasn’t researched ${tech.name.toLowerCase()} yet`;
    if (!this.spaceport(p)) return 'Your city needs a spaceport to launch from';
    return null;
  }

  /** p claims plot (cx, cy) on the Moon for its base, or moves the claim there while nothing has launched to it yet.
   *  Returns why not, or null. */
  claimSite(p: PlayerRecord, cx: number, cy: number): string | null {
    const why = this.cantClaim(p);
    if (why) return why;
    const b = this.baseOf(p.id);
    if (b && b.cx === cx && b.cy === cy) return null;
    if (b?.missions.length) return 'Your base is already on the Moon';
    if (!this.plotFree(cx, cy)) return 'This plot is taken';
    if (b) Object.assign(b, { cx, cy });
    else {
      const nb: BaseRec = { id: crypto.randomUUID(), ownerId: p.id, cityName: p.cityName, mayor: p.name, color: p.color, cx, cy, missions: [], stock: {} };
      this.bases.set(nb.id, nb);
    }
    this.save();
    log(`${p.name} (${p.cityName}) claimed Moon plot ${cx},${cy} for a base`);
    this.hooks.changed();
    this.hooks.changedFor(p.id);
    return null;
  }

  /** A free plot for a base nobody picked a site for: Apollo 11's, Tranquility Base, or the nearest free one. */
  private autoSite(): { cx: number; cy: number } | null {
    const w = this.moon!.world;
    const x0 = Math.floor(((TRANQUILITY.lon + 180) / 360) * w.CX),
      y0 = Math.floor(((90 - TRANQUILITY.lat) / 180) * w.CY);
    for (let r = 0; r < Math.max(w.CX, w.CY); r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && this.plotFree(x0 + dx, y0 + dy)) return { cx: x0 + dx, cy: y0 + dy };
    return null;
  }

  /** Launch for p: `manifest` on the lander, to plot (cx, cy) for a new base (none: the base's claimed plot, else one
   *  near Tranquility Base). Returns why not, or null. */
  launch(p: PlayerRecord, manifest: unknown, cx: unknown, cy: unknown, now = Date.now()): string | null {
    const why = this.cantLaunch(p);
    if (why) return why;
    let b = this.baseOf(p.id);
    const bad = checkManifest(manifest, b?.missions.map((m) => m.manifest) ?? []);
    if (bad) return bad;
    if (!b) {
      if (typeof cx !== 'number' || typeof cy !== 'number') ({ cx, cy } = this.autoSite() ?? {});
      if (typeof cx !== 'number' || typeof cy !== 'number' || !this.plotFree(cx, cy)) return 'Pick a free plot on the Moon for your base';
      b = { id: crypto.randomUUID(), ownerId: p.id, cityName: p.cityName, mayor: p.name, color: p.color, cx, cy, missions: [], stock: {} };
      this.bases.set(b.id, b);
    }
    spend(p, 'construction', LAUNCH_COST);
    this.earth.players.dirty = true;
    const flight = FLIGHT_MS / Math.max(1e-6, config.missionSpeed);
    b.missions.push({ manifest: { ...(manifest as Manifest) }, launchAt: now, landAt: Math.round(now + flight) });
    this.save();
    const n = b.missions.length;
    log(`${p.name} (${p.cityName}) launched to the Moon, mission ${n}, to ${b.cx},${b.cy}`);
    this.hooks.toast({
      playerId: '*',
      except: p.id,
      kind: 'info',
      msg: `🚀 ${p.cityName || `${p.name}'s city`} launches ${n === 1 ? 'a lander to build a base on the Moon' : 'a resupply lander to its Moon base'}!`,
    });
    this.hooks.changed();
    this.hooks.changedFor(p.id);
    return null;
  }

  /** Landers whose time has come touch down: the first puts the lander itself on the plot. */
  tick(now = Date.now()): void {
    for (const b of this.bases.values())
      for (const m of b.missions) {
        if (m.landed || m.landAt > now) continue;
        m.landed = true;
        const first = b.missions.indexOf(m) === 0;
        if (first) this.placeLander(b);
        b.stock = addManifest(b.stock, m.manifest);
        this.save();
        log(`Moon base ${b.cityName}: lander ${b.missions.indexOf(m) + 1} touched down at ${b.cx},${b.cy}`);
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
  }

  /** The lander, in the middle of the plot (or as near it as there is room). */
  private placeLander(b: BaseRec): void {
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
    if (b.complete || !this.moon) return;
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
    if (!b.missions.length) {
      // only a claimed site, nothing sent there: it goes with the city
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
      launches: b.missions.length,
      complete: !!b.complete,
    };
  }
  private missionInfo(b: BaseRec, m: MissionRec): MissionInfo {
    return {
      cityName: b.cityName,
      mayor: b.mayor,
      ownerId: b.ownerId,
      n: b.missions.indexOf(m) + 1,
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
    return { ...this.info(b), stock: { ...b.stock }, sent: b.missions.map((x) => ({ ...x.manifest })), inFlight: m ? this.missionInfo(b, m) : null };
  }

  /** The bases' plots, as the Moon's page shows claims (a monument's base: one of the monuments). */
  claims(): ClaimInfo[] {
    return [...this.bases.values()].map((b) => {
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
      return c;
    });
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
