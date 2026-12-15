// Following a flight all the way (docs/rockets.md): a double-click on a rocket, a lander or a capsule, anywhere it is
// drawn, or its row in the Missions dialog, and the camera stays with it from the pad to wherever it comes down. The
// flat map shows it near the ground (shared/src/journey.ts groundLegs), the space view the rest of the way: this
// moves the camera from one to the other, each taking over at the other's place and scale, and the page to the other
// world where it comes down there, connected ahead of time. Dragging the map, going anywhere else or Escape lets go;
// zooming doesn't.
import { cameDownAt, groundLegAt, landersNow, nextGroundLeg, type FlightInfo, type GroundLeg, type WorldId } from '@globalcity/shared';
import { DESCEND_MS, type GlobeView } from './globe.ts';
import { landingOffset } from './landings.ts';
import { launchedRocketAt } from './rockets.ts';
import { capsuleOffset } from './splashdown.ts';
import { PAGE_WORLD } from './pageworld.ts';
import type { CameraTrack, Renderer } from './renderer.ts';
import type { AppState } from './state.ts';

/** How often it looks where the flight is, while there is one (ms). */
const TICK_MS = 100;
/** The flat map's zoom to watch a landing at, and a launch (zoomed in already: as it is). */
const LANDING_ZOOM = 2,
  LAUNCH_ZOOM = 1;
/** A rocket on its way out of the flat map's sight: the map zooms out to the space view's scale from this long before it
 *  is gone, in this long (it shows on the zoomed-out map by the time it's gone from the zoomed-in one). */
const RISE_LEAD_MS = 2100,
  RISE_MS = 2600;
/** Zoomed out, it waits for the space view's map to load for this many looks at most. */
const WARM_TRIES = 30;
/** The flat map zooms in on a landing in this long. */
const ZOOM_IN_MS = 2200;
/** The flat map has a landing from this share of its part on (it fades in there), or this long into it. */
const SHOWN_AFTER = 0.05,
  SHOWN_AFTER_MS = 1600;
/** Coming down on another world than the page's: connected to it this long before the flat map's turn, and the page
 *  moved there (still in space) this long before the camera starts down, for its map to load. */
const CONNECT_MS = 20_000,
  MOVE_MS = 4000;
/** The camera stays on the craft this long once it is down. */
const REST_MS = 3000;

interface Session {
  world: WorldId;
  state: AppState;
  renderer: Renderer;
  flatLocked(): boolean;
  globeShown(on: boolean): void;
}
export interface JourneyHost {
  session(): Session | null;
  flights(): { list: readonly FlightInfo[]; offset: number };
  /** is space closed to us (no observatory)? `tell`: say so */
  spaceLocked(tell: boolean): boolean;
  /** connect to world `w`, and once `gate` says so (and it has welcomed us) move the page there */
  openWorld(w: WorldId, gate: Promise<void>): Promise<void>;
  /** drop a world being connected to */
  cancelOpen(): void;
}

export class Journey {
  /** the flight followed, as last heard of */
  private f: FlightInfo | null = null;
  /** where it came down, once it is gone from the list */
  private down: GroundLeg | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private inSpace = false;
  /** the camera on its way from one view to the other */
  private over = false;
  /** the world it comes down on, its page on the way: open() lets it come */
  private coming: { world: WorldId; open: () => void } | null = null;
  /** when the flat map is zoomed in on the landing (performance.now) */
  private closeAt = 0;
  /** the space view made ready for it to go up to */
  private warmed = false;
  /** the flat map made ready under the space view */
  private ready = false;
  /** (main.ts: the flat map's camera moved by us, not by the player) */
  quiet = false;

  constructor(
    private readonly globe: GlobeView,
    private readonly host: JourneyHost,
  ) {}

  get active(): boolean {
    return this.f !== null;
  }

  private get now(): number {
    return Date.now() + this.host.flights().offset;
  }

  // ---------- starting ----------
  /** Follow flight `id` (the Missions dialog): where it is now. */
  follow(id: string): void {
    const s = this.host.session(),
      f = this.host.flights().list.find((x) => x.id === id);
    if (!s || !f) return;
    const leg = groundLegAt(f, this.now);
    if (!this.globe.isShown && leg && leg.world === PAGE_WORLD && !s.flatLocked()) return this.onMap(f, leg);
    if (this.globe.isShown && leg && leg.world === PAGE_WORLD && this.host.spaceLocked(false)) {
      const v = this.globe.viewReport();
      this.globe.hide();
      s.renderer.setCamera(v.x, v.y, v.zoom);
      s.globeShown(false);
      return this.onMap(f, leg);
    }
    if (this.host.spaceLocked(true)) return;
    if (!this.globe.isShown) {
      this.letGo();
      this.globe.show(s.renderer.cam.x, s.renderer.cam.y);
      s.globeShown(true);
    }
    this.globe.follow(id);
  }

  /** Is a craft drawn on the flat map at (x, y) (CSS px)? `follow` it, double-clicked. */
  pick(x: number, y: number, follow: boolean): boolean {
    const s = this.host.session();
    if (!s) return false;
    const now = this.now,
      r = s.renderer;
    let best: { f: FlightInfo; leg: GroundLeg } | null = null,
      bestD = Math.max(16, 1.6 * r.tilePx());
    for (const f of this.host.flights().list) {
      const leg = groundLegAt(f, now);
      if (!leg || leg.world !== PAGE_WORLD || now >= leg.to) continue;
      // (zoomed out only the capsules show)
      if (!r.isTileMode() && lookOf(leg) !== 'capsule') continue;
      const p = craftAt(f, leg, now);
      const at = r.tileToScreen(p.x, p.y),
        d = Math.hypot(at.x - x, at.y - y);
      if (d < bestD) [best, bestD] = [{ f, leg }, d];
    }
    if (!best) return false;
    if (follow) this.onMap(best.f, best.leg);
    return true;
  }

  /** The space view follows flight `key` from now on (a double-click there), or none. */
  followed(key: string | null): void {
    if (key === null) {
      if (this.inSpace) this.stop();
      return;
    }
    if (this.f?.id === key) {
      this.inSpace = true;
      return;
    }
    const f = this.host.flights().list.find((x) => x.id === key);
    if (f) this.start(f, true);
  }

  private start(f: FlightInfo, inSpace: boolean): void {
    this.stop();
    this.f = f;
    this.inSpace = inSpace;
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }
  private onMap(f: FlightInfo, leg: GroundLeg): void {
    const r = this.host.session()!.renderer;
    if (this.f?.id === f.id && !this.inSpace) return;
    this.start(f, false);
    r.trackCraft(this.trackOf(f, leg), r.cam.zoom >= LAUNCH_ZOOM ? r.cam.zoom : leg.way === 'up' ? LAUNCH_ZOOM : LANDING_ZOOM);
  }

  // ---------- letting go ----------
  /** The player went somewhere else: no more following (the camera stays where they took it). */
  letGo(): void {
    if (this.f) this.stop();
  }
  /** Escape: no more following; in space, back round this world. */
  escape(): boolean {
    if (!this.f) return false;
    if (this.inSpace) this.globe.letGo();
    this.stop();
    return true;
  }
  private stop(): void {
    if (!this.f) return;
    this.f = this.down = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.coming) {
      this.coming = null;
      this.host.cancelOpen();
    }
    const r = this.host.session()?.renderer;
    r?.untrack();
    // (the flat map made ready under the space view: as zoomed out as it is from there)
    if (this.ready && this.inSpace && r) this.camera(() => r.setCamera(r.cam.x, r.cam.y, this.globe.handoverZoom()));
    this.ready = this.warmed = this.over = this.inSpace = false;
  }
  private camera(move: () => void): void {
    this.quiet = true;
    move();
    this.quiet = false;
  }

  // ---------- on the way ----------
  /** Where the flight is on a flat map now (or came down), or null. */
  private leg(now: number): GroundLeg | null {
    const f = this.f!;
    const heard = this.host.flights().list.find((x) => x.id === f.id);
    if (heard) this.f = heard;
    else this.down ??= cameDownAt(f, this.host.session()?.state.moonBases ?? [], now);
    return heard ? groundLegAt(heard, now) : this.down;
  }
  /** Can we go down to a landing's flat map (the Moon's opens once our own lander has got there)? */
  private openTo(leg: GroundLeg): boolean {
    const s = this.host.session()!;
    return leg.world === PAGE_WORLD ? !s.flatLocked() : leg.world === 'earth' || s.state.moonReached();
  }

  private tick(): void {
    const s = this.host.session();
    if (!this.f || !s) return;
    const now = this.now;
    const leg = this.leg(now);
    const gone = !this.host.flights().list.some((x) => x.id === this.f!.id);
    if (this.inSpace) this.tickSpace(s, now, leg, gone);
    else this.tickMap(s, now, leg, gone);
  }

  private tickMap(s: Session, now: number, leg: GroundLeg | null, gone: boolean): void {
    if (this.over) return;
    if (leg?.way === 'down') {
      if (now > leg.to + REST_MS && performance.now() > this.closeAt) this.stop();
      return;
    }
    if (gone) return this.stop(); // (its climb failed)
    const up = !!leg;
    if (this.host.spaceLocked(false) || !this.globe.supported) {
      if (!up) this.stop();
      return;
    }
    const id = this.f!.id;
    const warm = (): boolean => this.globe.warm(this.globe.craftTile(id) ?? leg ?? s.renderer.cam);
    if (up && now < leg.to - RISE_LEAD_MS) {
      if (!this.warmed) this.warmed = warm();
      return;
    }
    // out of the map's sight: out to the space view's scale, and up after it there
    this.over = true;
    let tries = WARM_TRIES;
    const rise = (): void => {
      if (this.f?.id !== id) return;
      if (!warm() && tries-- > 0) return void setTimeout(rise, TICK_MS);
      this.over = false;
      this.inSpace = true;
      this.globe.riseTo(id);
      if (!this.globe.isShown) return this.stop();
      s.renderer.untrack();
      s.globeShown(true);
    };
    s.renderer.trackZoom(this.globe.handoverZoom(), RISE_MS, (t) => t ** 1.6, true, rise);
  }

  private tickSpace(s: Session, now: number, at: GroundLeg | null, gone: boolean): void {
    if (this.over) return;
    if (gone && !at) return; // (lost, or its stay over: the space view goes back round this world by itself)
    // (joined as it leaves: not worth going down for)
    let leg = at?.way === 'up' && at.to - now < 8000 ? null : at;
    leg ??= gone ? null : nextGroundLeg(this.f!, now);
    if (!leg || !this.openTo(leg)) return;
    // the flat map's turn: once it shows the craft; from inside the craft, once it is down
    const shown = leg.from + (leg.way === 'up' ? 0 : Math.min(SHOWN_AFTER_MS, (leg.to - leg.from) * SHOWN_AFTER));
    const left = (this.globe.cockpitOn ? leg.to + DESCEND_MS : shown) - now;
    if (leg.world !== PAGE_WORLD) {
      if (left < CONNECT_MS && !this.coming) {
        let open = (): void => {};
        const gate = new Promise<void>((res) => (open = res));
        const coming = (this.coming = { world: leg.world, open });
        void this.host.openWorld(leg.world, gate).then(() => {
          if (this.coming === coming) this.coming = null;
        });
      }
      if (left < DESCEND_MS + MOVE_MS) this.coming?.open();
      return;
    }
    const id = this.f!.id;
    const spot = leg;
    const under = (): { x: number; y: number } => this.globe.craftTile(id) ?? spot;
    if (left < DESCEND_MS + MOVE_MS && !this.ready) {
      // the map there, made ready under the space view: as it is at the hand-over, then zoomed in
      this.ready = true;
      const r = s.renderer;
      this.camera(() => r.setCamera(under().x, under().y, this.globe.handoverZoom()));
      setTimeout(() => this.ready && this.f?.id === id && this.camera(() => r.setCamera(spot.x, spot.y, LANDING_ZOOM)), 500);
    }
    if (left > DESCEND_MS) return;
    this.over = true;
    this.globe.toGround(under, () => {
      if (this.f?.id !== id) return;
      this.over = this.ready = this.inSpace = false;
      const r = s.renderer,
        p = under();
      const track = this.trackOf(this.f, spot);
      this.camera(() => r.setCamera(p.x, p.y, this.globe.handoverZoom()));
      r.trackCraft(track, LANDING_ZOOM, ZOOM_IN_MS);
      this.closeAt = performance.now() + ZOOM_IN_MS + TICK_MS;
      r.render(); // (drawn before the space view goes: no frame of what it was)
      this.globe.hide();
      s.globeShown(false);
    });
  }

  /** The space view asks, as the flight it follows is over there: does it go on on a flat map we can go down to? */
  landed(key: string): boolean {
    if (this.f?.id !== key || !this.inSpace) return false;
    const leg = this.leg(this.now);
    return leg?.way === 'down' && this.openTo(leg);
  }

  private trackOf(f: FlightInfo, leg: GroundLeg): CameraTrack {
    return {
      id: f.id,
      look: lookOf(leg),
      at: (t) => craftAt(this.f?.id === f.id ? this.f : f, leg, t + this.host.flights().offset),
      under: () => this.globe.craftTile(f.id) ?? leg,
      minZoom: this.globe.handoverZoom(),
      letGo: () => this.letGo(),
    };
  }
}

const lookOf = (leg: GroundLeg): CameraTrack['look'] => (leg.world === 'moon' ? 'lander' : leg.way === 'up' ? 'rocket' : 'capsule');

/** Where flight `f` is drawn on the flat map on its part `leg` at `now` (the server's time): the middle of it, tiles. */
function craftAt(f: FlightInfo, leg: GroundLeg, now: number): { x: number; y: number } {
  if (leg.world === 'earth') {
    if (leg.way === 'up') return launchedRocketAt(leg, now - leg.from);
    const d = capsuleOffset(Math.max(0, Math.min(1, (now - leg.from) / Math.max(1, leg.to - leg.from))));
    return { x: leg.x + d.x, y: leg.y + d.y };
  }
  const l = landersNow([f], now)[0];
  const d = l ? landingOffset(l) : { x: 0, y: 0 };
  return { x: leg.x + d.x, y: leg.y + d.y };
}
