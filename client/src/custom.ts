// Custom-building layer: buildings of any width x height drawn as one image over their footprint (the
// world only holds generic fill tiles there). The server sends the full list on connect and every
// add/remove after that. A predicted build (predict.ts) adds or hides one ahead of the server, until settled.
import { DOME_IMAGES } from './marsdome.ts';
import { MARS_PIPE, MARS_TRACK, MARS_TRAIN, MARS_TRAIN_LIGHTS } from './marsfreight.ts';
import { CUSTOM_BUILDINGS, workImage, type CustomBuilding, type ModuleMakes } from '@globalcity/shared';
import { versioned } from './assets.ts';
import { CREW_WALK, SOLAR_CLEANER } from './cleaner.ts';
import { LANDING_IMAGE, SHIELD_IMAGE } from './marslanding.ts';
import { LOADER_IMAGE } from './marsloader.ts';
import { CREW_IMAGE } from './crews.ts';
import { MARS_ROVER } from './marsroversprite.ts';
import { DEPOSIT_IMAGES, ICE_IMAGE, ROVER_IMAGE } from './rovers.ts';
import { MELT_IMAGE, METEORITE_HELD, METEORITE_IMAGE, TOUCHDOWN_DUST } from './marsbaseart.ts';
import { ROCKETS } from './rockets.ts';

/** The images key of a custom building's frames while it works (CustomDef.workFrames). */
export const workKey = (kind: string): string => `${kind}:work`;
/** The ports on Mars of what takes pipe anywhere along its edge, by kind: a frame for each tile of it, north, east, south, west
 *  (art/prototype/mars/freight.py ports_strip). */
export const PORTS: Readonly<Record<string, string>> = { moon_airplant: 'mars_airplant-ports', moon_icemine: 'mars_icemine-ports' };
/** Mars' ice tent (MARS_ART's icemine: art/prototype/mars/icetent.py). Its picture has the sun on its mirrors; `dark`, without
 *  sun. At work each has its frames, <name>-work, by the sun with the mirrors' light, which falls on its ports too. */
export const ICE_TENT = { kind: 'moon_icemine', dark: 'mars_icemine-dark', litPorts: 'mars_icemine-lit-ports', frames: 24, frameMs: 500 } as const;
/** The Moon's solar arrays with dust on them, by their look (lunardust.ts dustLook: dusty, very dusty;
 *  art/prototype/moon/dust.py). */
export const DUSTY_SOLAR = { 1: 'moon_solar-dusty', 2: 'moon_solar-verydusty' } as const;
/** Mars' own look for the Moon's modules standing on Mars (the same kinds: docs/base-engine.md), by kind; the Mars-only
 *  modules, landers, pad and crates have theirs as their kinds' images (tools.ts). art/prototype/mars/modules. */
export const MARS_ART: Readonly<Record<string, string>> = Object.fromEntries([
  ...['control', 'dish', 'garage', 'habitat', 'hydroponics', 'icemine', 'lab', 'solar', 'tank'].map((id) => [`moon_${id}`, `mars_${id}`]),
  // (steel's and glass's have only Mars' look: tools.ts)
  ...['food', 'hydrogen', 'oxygen', 'water'].map((h) => [`moon_canister_${h}`, `mars_canister_${h}`]),
]);
/** The images key of custom-building `kind`'s look on world `world` (Mars': MARS_ART; else its own). */
export const artOf = (kind: string, world: string): string => (world === 'mars' ? (MARS_ART[kind] ?? kind) : kind);
/** Mars' solar arrays with dust on them, by their look (as DUSTY_SOLAR). */
export const MARS_DUSTY_SOLAR = { 1: 'mars_solar-dusty', 2: 'mars_solar-verydusty' } as const;
/** A fuel cell plant or a battery at work, by what it does (MoonBaseInfo.making): `frames` whole images side by side, each
 *  shown for `ms`; its lights at night the same, in <name>-night.png (art/prototype/moon/moonbase.py, mars/modules/new.py).
 *  Each starts on its own frame, but `together`: all in step. */
export const MAKING_LOOKS: Readonly<Record<ModuleMakes, { art: string; frames: number; ms: number; together?: true }>> = {
  hydrogen: { art: 'moon_fuelcell-hydrogen', frames: 4, ms: 250 },
  power: { art: 'moon_fuelcell-power', frames: 4, ms: 250 },
  charging: { art: 'mars_battery-charging', frames: 4, ms: 500 },
  discharging: { art: 'mars_battery-discharging', frames: 4, ms: 500 },
  empty: { art: 'mars_battery-empty', frames: 2, ms: 1000, together: true },
};
/** The frame of `look` the module at (x, y) shows at `now`; not animated, always its first. */
export const makingFrame = (look: (typeof MAKING_LOOKS)[ModuleMakes], x: number, y: number, now: number, animated: boolean): number =>
  animated ? (Math.floor(now / look.ms) + (look.together ? 0 : x * 7 + y * 13)) % look.frames : 0;
/** The images key of the spaceports' rocket sprite (rockets.ts; the Mars rockets' own: ROCKETS). */
export const ROCKET_IMAGE = 'rocket';
/** The cities' landers on Venus, and their wrecks (venuslanders.ts). */
export const VENUS_LANDER_IMAGE = 'venus_lander',
  VENUS_WRECK_IMAGE = 'venus_wreck',
  VENUS_SCRAP_IMAGE = 'venus_scrap';
/** The images key of the offshore wind farms' turning rotor: OFFSHORE_ROTOR_FRAMES 64 px frames side by side, drawn
 *  over the farm's 4x4 tiles (whose art has no blades; art/prototype/utilities/offshore_wind.py). */
export const OFFSHORE_ROTOR = 'offshore-rotor';
export const OFFSHORE_ROTOR_FRAMES = 4;
/** A fire helicopter on the pad of its base, drawn over the base (art/prototype/venus/helibase). */
export const HELI_PARKED = 'helibase-parked';

export class CustomLayer {
  readonly images = new Map<string, HTMLImageElement>();
  private readonly byKey = new Map<string, CustomBuilding>();
  /** predicted adds and removes, by the seq of the build that predicted them */
  private readonly pending: { seq: number; op: 'add' | 'remove'; b: CustomBuilding }[] = [];
  onChange: () => void = () => {};

  /** Start loading every building image (failures fall back to the plain pavement tiles). */
  load(): void {
    for (const [kind, def] of Object.entries(CUSTOM_BUILDINGS)) {
      const img = new Image();
      img.onload = () => this.onChange();
      img.src = versioned(def.image);
      this.images.set(kind, img);
      if (def.workFrames) {
        const work = new Image();
        work.onload = () => this.onChange();
        work.src = versioned(workImage(def));
        this.images.set(workKey(kind), work);
      }
    }
    // the spaceports' rocket (rockets.ts)
    const rocket = new Image();
    rocket.onload = () => this.onChange();
    rocket.src = versioned('/assets/buildings/rocket.png');
    this.images.set(ROCKET_IMAGE, rocket);
    const rotor = new Image();
    rotor.onload = () => this.onChange();
    rotor.src = versioned('/assets/buildings/offshore-rotor.png');
    this.images.set(OFFSHORE_ROTOR, rotor);
    // the repair depots' crews (crews.ts); the Moon's dusty solar arrays, its rovers, the ice and the rich patches they find (rovers.ts), the Mars rover, Venus' landers, and a fire helicopter on its pad
    const sprites = [
      HELI_PARKED,
      VENUS_LANDER_IMAGE,
      VENUS_WRECK_IMAGE,
      VENUS_SCRAP_IMAGE,
      ROVER_IMAGE,
      ICE_IMAGE,
      ...Object.values(DEPOSIT_IMAGES),
      MARS_ROVER.image,
      LANDING_IMAGE,
      SHIELD_IMAGE,
      LOADER_IMAGE,
      CREW_IMAGE,
      ...Object.values(MARS_ART),
      ...Object.values(MARS_DUSTY_SOLAR),
      TOUCHDOWN_DUST,
      METEORITE_IMAGE,
      METEORITE_HELD,
      MELT_IMAGE,
      // (the missions' own rockets: rockets.ts)
      ...Object.values(ROCKETS).map((r) => r.image),
    ];
    for (const name of [...sprites, ...Object.values(DUSTY_SOLAR), ...Object.values(MAKING_LOOKS).map((l) => l.art), SOLAR_CLEANER, CREW_WALK]) {
      const img = new Image();
      img.onload = () => this.onChange();
      img.src = versioned(`/assets/buildings/${name}.png`);
      this.images.set(name, img);
    }
    // (Mars' domes, their trains, track and pipes)
    for (const [name, dir] of [
      ...DOME_IMAGES.map((n: string) => [n, 'buildings']),
      ...[...Object.values(PORTS), ICE_TENT.litPorts, ICE_TENT.dark, `${ICE_TENT.dark}-work`, `${MARS_ART[ICE_TENT.kind]}-work`].map((n) => [n, 'buildings']),
      [MARS_TRAIN, 'vehicles'],
      [MARS_TRAIN_LIGHTS, 'vehicles'],
      [MARS_TRACK, 'vehicles'],
      [MARS_PIPE, 'vehicles'],
    ]) {
      const img = new Image();
      img.onload = () => ((name === MARS_TRACK || name === MARS_PIPE) && this.onTrack(), this.onChange());
      img.src = versioned(`/assets/${dir}/${name}.png`);
      this.images.set(name, img);
    }
  }
  /** Mars' track or pipe is here: it is drawn in the tiles */
  onTrack: () => void = () => {};
  set(list: CustomBuilding[]): void {
    this.byKey.clear();
    for (const b of list) if (CUSTOM_BUILDINGS[b.kind]) this.byKey.set(`${b.x},${b.y}`, b);
    this.onChange();
  }
  apply(op: 'add' | 'remove', b: CustomBuilding): void {
    if (op === 'add' && CUSTOM_BUILDINGS[b.kind]) this.byKey.set(`${b.x},${b.y}`, b);
    else this.byKey.delete(`${b.x},${b.y}`);
    this.onChange();
  }
  /** Show a building appearing (`add`) or going (`remove`) for build `seq`, until settled. */
  predict(seq: number, op: 'add' | 'remove', b: CustomBuilding): void {
    this.pending.push({ seq, op, b: { kind: b.kind, x: b.x, y: b.y } });
    this.onChange();
  }
  /** Drop the predictions of every build up to `seq` (by then the server's 'building' messages are in). */
  settle(seq = Infinity): void {
    const n = this.pending.length;
    for (let i = this.pending.length - 1; i >= 0; i--) if (this.pending[i].seq <= seq) this.pending.splice(i, 1);
    if (this.pending.length !== n) this.onChange();
  }
  /** Every building as shown: the server's, with the predicted ones added and the predicted removals gone. */
  private *shown(): Iterable<CustomBuilding> {
    if (!this.pending.length) {
      yield* this.byKey.values();
      return;
    }
    const removed = new Set<string>(),
      added = new Map<string, CustomBuilding>();
    for (const p of this.pending) {
      const key = `${p.b.x},${p.b.y}`;
      if (p.op === 'add') {
        added.set(key, p.b);
        removed.delete(key);
      } else {
        removed.add(key);
        added.delete(key);
      }
    }
    for (const [key, b] of this.byKey) if (!removed.has(key) && !added.has(key)) yield b;
    yield* added.values();
  }
  /** Buildings overlapping the tile rectangle [x0,x1) x [y0,y1). */
  *within(x0: number, y0: number, x1: number, y1: number): Iterable<CustomBuilding & { w: number; h: number }> {
    for (const b of this.shown()) {
      const d = CUSTOM_BUILDINGS[b.kind];
      if (b.x + d.w > x0 && b.x < x1 && b.y + d.h > y0 && b.y < y1) yield { ...b, w: d.w, h: d.h };
    }
  }
  /** The building covering tile (x,y), if any. */
  at(x: number, y: number): (CustomBuilding & { w: number; h: number }) | undefined {
    for (const b of this.within(x, y, x + 1, y + 1)) return b;
    return undefined;
  }
  /** Every building of `kind` the client knows about. */
  *ofKind(kind: string): Iterable<CustomBuilding> {
    for (const b of this.shown()) if (b.kind === kind) yield b;
  }
  ready(kind: string): HTMLImageElement | null {
    const img = this.images.get(kind);
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }
}
