// Following a flight all the way (docs/rockets.md): a double-click on a rocket, a lander or a capsule, anywhere it is
// drawn, or its row in the Missions dialog, and the camera stays with it from the pad to wherever it comes down. The
// flat map shows it near the ground (shared/src/journey.ts groundLegs), the space view the rest of the way: this
// moves the camera from one to the other, each taking over at the other's place and scale, and the page to the other
// world where it comes down there, while the camera is still in space. Dragging the map, going anywhere else or Escape
// lets go; zooming doesn't.
import { cameDownAt, groundLegAt, landersNow, nextGroundLeg, type FlightInfo, type GroundLeg, type WorldId } from '@globalcity/shared';
import { DESCEND_MS, type GlobeView } from './globe.ts';
import { landingOffset } from './landings.ts';
import { launchedRocketAt } from './rockets.ts';
import { capsuleOffset } from './splashdown.ts';
import { fallOffset } from './venuslanders.ts';
import type { CameraTrack, Renderer } from './renderer.ts';
import { closeZoom } from './zoom.ts';
import type { AppState } from './state.ts';

/** How often it looks where the flight is, while there is one (ms). */
const TICK_MS = 100;
/** The flat map's zoom to watch a landing at, and a launch (zoomed in already: as it is); on a small world, closer, for
 *  the craft to be drawn as the map's others (zoom.ts closeZoom). */
const LANDING_ZOOM = 2,
  LAUNCH_ZOOM = 1;
/** A rocket on its way out of the flat map's sight: the map zooms out to the space view's scale from this long before it
 *  is gone, in this long (it shows on the zoomed-out map by the time it's gone from the zoomed-in one). */
const RISE_LEAD_MS = 2100,
  RISE_MS = 2600;
/** Zoomed out, it waits for the space view's map to load for this many looks at most. */
const WARM_TRIES = 30;
/** Off to a Venus lander on its ship, the flat map zooms out to the space view's scale in this long. */
const UP_MS = 800;
/** The flat map zooms in on a landing in this long. */
const ZOOM_IN_MS = 2200;
/** The flat map has a landing from this share of its part on (it fades in there), or this long into it. */
const SHOWN_AFTER = 0.05,
  SHOWN_AFTER_MS = 1600;
/** The flat map it comes down on is made ready under the space view this long before the camera starts down; on another
 *  world than the page's, the page moves there this long before that (a round trip to the server). */
const READY_MS = 4000,
  MOVE_MS = 2000;
/** The camera stays on the craft this long once it is down. */
const REST_MS = 3000;

export interface JourneyHost {
  state: AppState;
  renderer: Renderer;
  globeShown(on: boolean): void;
  flights(): { list: readonly FlightInfo[]; offset: number };
  /** is space closed to us (no observatory)? `tell`: say so */
  spaceLocked(tell: boolean): boolean;
  /** move the page to world `w` (still in space: its map loads under the space view) */
  watch(w: WorldId): void;
  /** stay on this world after all */
  stay(): void;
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
  /** the world it comes down on, its map asked for */
  private coming: WorldId | null = null;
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

  /** the world on the screen */
  private get here(): WorldId {
    return this.host.state.here.world;
  }
  private get now(): number {
    return Date.now() + this.host.flights().offset;
  }

  // ---------- starting ----------
  /** Follow flight `id` (the Missions dialog): where it is now. */
  follow(id: string): void {
    const s = this.host,
      f = this.host.flights().list.find((x) => x.id === id);
    if (!f) return;
    const leg = groundLegAt(f, this.now);
    if (!this.globe.isShown && leg && leg.world === this.here && s.state.canLookAt()) return this.onMap(f, leg);
    if (this.globe.isShown && leg && leg.world === this.here && this.host.spaceLocked(false)) {
      const v = this.globe.viewReport();
      this.globe.hide();
      s.renderer.setCamera(v.x, v.y, v.zoom);
      s.globeShown(false);
      return this.onMap(f, leg);
    }
    if (this.host.spaceLocked(true)) return;
    if (!this.globe.isShown) {
      this.letGo();
      if (f.drop) return this.upTo(id);
      this.globe.show(s.renderer.cam.x, s.renderer.cam.y);
      s.globeShown(true);
    }
    this.globe.follow(id);
  }

  /** From the flat map up to Venus lander `id` without a cut: out to the space view's scale, and from there to it. (Not if
   *  the player moves the map meanwhile.) */
  private upTo(id: string): void {
    const r = this.host.renderer,
      zoom = Math.min(r.cam.zoom, this.globe.handoverZoom());
    r.flyTo(r.cam.x, r.cam.y, zoom, UP_MS);
    setTimeout(() => {
      if (this.globe.isShown || this.f || Math.abs(r.cam.zoom / zoom - 1) > 0.01) return;
      this.globe.show(r.cam.x, r.cam.y, zoom);
      this.host.globeShown(true);
      this.globe.follow(id, true);
    }, UP_MS + 60);
  }

  /** Is a craft drawn on the flat map at (x, y) (CSS px)? `follow` it, double-clicked. */
  pick(x: number, y: number, follow: boolean): boolean {
    const now = this.now,
      r = this.host.renderer;
    let best: { f: FlightInfo; leg: GroundLeg } | null = null,
      bestD = Math.max(16, 1.6 * r.tilePx());
    for (const f of this.host.flights().list) {
      const leg = groundLegAt(f, now);
      if (!leg || leg.world !== this.here || now >= leg.to) continue;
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
    const r = this.host.renderer;
    if (this.f?.id === f.id && !this.inSpace) return;
    this.start(f, false);
    r.trackCraft(this.trackOf(f, leg), Math.max(r.cam.zoom >= LAUNCH_ZOOM ? r.cam.zoom : leg.way === 'up' ? LAUNCH_ZOOM : LANDING_ZOOM, this.closest()));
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
    if (this.coming && this.coming !== this.here) this.host.stay();
    this.coming = null;
    const r = this.host.renderer;
    r.untrack();
    // (the flat map made ready under the space view: as zoomed out as it is from there)
    if (this.ready && this.inSpace) this.camera(() => r.setCamera(r.cam.x, r.cam.y, this.globe.handoverZoom()));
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
    else this.down ??= cameDownAt(f, this.host.state.moonBases, now);
    return heard ? groundLegAt(heard, now) : this.down;
  }
  /** Can we go down to a landing's flat map: is it open to us (our own landing opens it), on a world this server has? */
  private openTo(leg: GroundLeg): boolean {
    const { state } = this.host;
    return state.worlds.includes(leg.world) && (state.canLookAt(leg.world) || (leg.way === 'down' && !!state.me && this.f!.ownerId === state.me.id));
  }

  private tick(): void {
    if (!this.f) return;
    const now = this.now;
    const leg = this.leg(now);
    const gone = !this.host.flights().list.some((x) => x.id === this.f!.id);
    if (this.inSpace) this.tickSpace(now, leg, gone);
    else this.tickMap(now, leg, gone);
  }

  private tickMap(now: number, leg: GroundLeg | null, gone: boolean): void {
    const s = this.host;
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

  private tickSpace(now: number, at: GroundLeg | null, gone: boolean): void {
    const s = this.host;
    if (this.over) return;
    if (gone && !at) return; // (lost, or its stay over: the space view goes back round this world by itself)
    // (joined as it leaves: not worth going down for)
    let leg = at?.way === 'up' && at.to - now < 8000 ? null : at;
    leg ??= gone ? null : nextGroundLeg(this.f!, now);
    if (!leg || !this.openTo(leg)) return;
    // the flat map's turn: once it shows the craft; from inside the craft, once it is down
    const shown = leg.from + (leg.way === 'up' ? 0 : Math.min(SHOWN_AFTER_MS, (leg.to - leg.from) * SHOWN_AFTER));
    const left = (this.globe.cockpitOn ? leg.to + DESCEND_MS : shown) - now;
    if (leg.world !== this.here) {
      if (left < DESCEND_MS + READY_MS + MOVE_MS && this.coming !== leg.world) this.host.watch((this.coming = leg.world));
      return;
    }
    const id = this.f!.id;
    const spot = leg;
    const under = (): { x: number; y: number } => this.globe.craftTile(id) ?? spot;
    if (left < DESCEND_MS + READY_MS && !this.ready) {
      // the map there, made ready under the space view: as it is at the hand-over, then zoomed in
      this.ready = true;
      const r = s.renderer;
      this.camera(() => r.setCamera(under().x, under().y, this.globe.handoverZoom()));
      setTimeout(() => this.ready && this.f?.id === id && this.camera(() => r.setCamera(spot.x, spot.y, Math.max(LANDING_ZOOM, this.closest()))), 500);
    }
    if (left > DESCEND_MS) return;
    this.over = true;
    // (near the map's edge the craft isn't in the middle of it: nor in the space view as it hands over)
    const middle = (): { x: number; y: number } => {
      const u = under();
      return s.renderer.within(u.x, u.y, this.globe.handoverZoom());
    };
    this.globe.toGround(middle, () => {
      if (this.f?.id !== id) return;
      this.over = this.ready = this.inSpace = false;
      const r = s.renderer,
        p = under();
      const track = this.trackOf(this.f, spot);
      this.camera(() => r.setCamera(p.x, p.y, this.globe.handoverZoom()));
      r.trackCraft(track, Math.max(LANDING_ZOOM, this.closest()), ZOOM_IN_MS);
      this.closeAt = performance.now() + ZOOM_IN_MS + TICK_MS;
      this.camera(() => r.render()); // (drawn before the space view goes: no frame of what it was)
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

  private closest(): number {
    return closeZoom(this.globe.handoverZoom());
  }
  private trackOf(f: FlightInfo, leg: GroundLeg): CameraTrack {
    return {
      id: f.id,
      look: lookOf(leg),
      at: (t) => craftAt(this.f?.id === f.id ? this.f : f, leg, t + this.host.flights().offset),
      under: () => this.globe.craftTile(f.id) ?? leg,
      minZoom: this.globe.handoverZoom(),
      ...(lookOf(leg) === 'rocket' && { pad: { x: leg.x, y: leg.y, since: (t: number) => t + this.host.flights().offset - leg.from } }),
      letGo: () => this.letGo(),
    };
  }
}

const lookOf = (leg: GroundLeg): CameraTrack['look'] =>
  leg.world === 'moon' ? 'lander' : leg.world === 'venus' ? 'venus' : leg.way === 'up' ? 'rocket' : 'capsule';

/** Where flight `f` is drawn on the flat map on its part `leg` at `now` (the server's time): the middle of it, tiles. */
function craftAt(f: FlightInfo, leg: GroundLeg, now: number): { x: number; y: number } {
  const share = Math.max(0, Math.min(1, (now - leg.from) / Math.max(1, leg.to - leg.from)));
  if (leg.world === 'venus') {
    const d = fallOffset(share);
    return { x: leg.x + d.x, y: leg.y + d.y };
  }
  if (leg.world === 'earth') {
    if (leg.way === 'up') return launchedRocketAt(leg, now - leg.from);
    const d = capsuleOffset(share);
    return { x: leg.x + d.x, y: leg.y + d.y };
  }
  // (off the Moon and out of the map's sight: as high as it got, till the space view has it)
  const l = landersNow([f], leg.way === 'up' ? Math.min(now, leg.to - 1) : now)[0];
  const d = l ? landingOffset(l) : { x: 0, y: 0 };
  return { x: leg.x + d.x, y: leg.y + d.y };
}
