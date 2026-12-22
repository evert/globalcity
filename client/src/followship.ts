// Following goods on their way (shared/src/trade.ts): a click on a shipment in the Market's In transit list, or on news
// of one, and the camera stays with its train or ship, over each terminal it is moved over at, to where it is
// unloaded. The trade layer draws it (tradecraft.ts); the renderer's craft-following (CameraTrack) moves the camera.
// Dragging the map, going anywhere else or Escape lets go, as with a rocket (journey.ts).
import { WORLD_W, shipmentArrives, shipmentSpot, type Shipment } from '@globalcity/shared';
import type { Renderer } from './renderer.ts';
import type { AppState } from './state.ts';

/** How often it looks whether the shipment is still followed, or there (ms). */
const TICK_MS = 250;
/** Followed this close at least (the trade craft drawn as themselves). */
const ZOOM = 1;
/** The camera stays on the goods this long once they are there (ms). */
const REST_MS = 3000;
/** Gone from the list this long before it was to be there: not coming (ms). */
const GONE_MS = 5000;
/** News of goods followed from another world: followed once the Earth's shipments are heard of, this soon (ms). */
const PENDING_MS = 60_000;

export interface ShipFollowHost {
  state: AppState;
  renderer: Renderer;
  /** the flat map shown, nothing else followed: false when it can't be (not the Earth's, or not open to us) */
  flat(): boolean;
}

export class ShipFollow {
  /** the shipment followed, as last heard of */
  private s: Shipment | null = null;
  /** the trade layer's list it was last looked up in */
  private seen: readonly Shipment[] | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** asked for while on another world: followed once we're on the Earth */
  private pending: { id: string; until: number } | null = null;

  constructor(private readonly host: ShipFollowHost) {
    host.renderer.tradeLayer.onSet = () => this.heard();
  }

  get active(): boolean {
    return this.s !== null;
  }

  /** Follow shipment `id`'s train or ship. False: it is there already (or gone); on another world, it is followed once
   *  the page is on the Earth (the caller takes it there). */
  follow(id: string): boolean {
    const { state, renderer } = this.host;
    if (state.here.world !== 'earth') {
      this.pending = { id, until: Date.now() + PENDING_MS };
      return false;
    }
    this.pending = null;
    const layer = renderer.tradeLayer,
      s = layer.list.find((x) => x.id === id);
    if (!s || shipmentArrives(s) <= layer.now() || !this.host.flat()) return false;
    this.stop();
    this.s = s;
    this.seen = layer.list;
    // (a ship crossing the date line: on the map's other side)
    const spot = (now: number): { x: number; y: number } => {
      const p = shipmentSpot(this.s ?? s, now);
      return { x: ((p.x % WORLD_W) + WORLD_W) % WORLD_W, y: p.y };
    };
    renderer.trackCraft(
      {
        id: s.id,
        look: 'ground',
        at: (t) => spot(t + layer.now() - Date.now()),
        under: () => spot(layer.now()),
        minZoom: renderer.minZoom(),
        letGo: () => this.stop(),
      },
      Math.max(renderer.cam.zoom, ZOOM),
    );
    this.timer = setInterval(() => this.tick(), TICK_MS);
    return true;
  }

  /** Escape: no more following. */
  escape(): boolean {
    if (!this.s) return false;
    this.letGo();
    return true;
  }
  /** Let go (the camera stays where it is). */
  letGo(): void {
    if (!this.s) return;
    const id = this.s.id;
    this.stop();
    if (this.host.renderer.trackedId === id) this.host.renderer.untrack();
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.s = this.seen = null;
  }

  /** The Earth's shipments heard of anew: the one followed, as it is now; one asked for from another world, followed. */
  private heard(): void {
    const p = this.pending;
    if (p && this.host.state.here.world === 'earth') {
      this.pending = null;
      if (Date.now() < p.until) this.follow(p.id);
    }
  }

  private tick(): void {
    const s = this.s,
      { renderer } = this.host;
    if (!s) return;
    // (another craft followed now, or none: the player moved the map, or went to another world)
    if (renderer.trackedId !== s.id) return this.stop();
    const layer = renderer.tradeLayer;
    const now = layer.now();
    if (layer.list !== this.seen) {
      this.seen = layer.list;
      const heard = layer.list.find((x) => x.id === s.id);
      if (heard) this.s = heard;
      // (gone from the list once it is there: as last heard of; gone well before: its city ended)
      else if (now < shipmentArrives(s) - GONE_MS) return this.letGo();
    }
    if (now > shipmentArrives(this.s!) + REST_MS) this.letGo();
  }
}
