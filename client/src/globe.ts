// The world as a 3D globe (WebGL): the zoomed-out map's own images wrapped around a sphere, in the flat map's colours,
// with the real snow on the ground (the map's own snowy ground, maptiles.ts) and the real night (from the actual time), city lights on the night side, and the
// real clouds when they are on. Drag to turn it, scroll or pinch to zoom; zooming in far enough, or double-clicking
// a spot, hands over to the flat map there. It can turn by itself (spin), slowly, until it is touched. Other players
// show as dots with their names where they look or point (on the side facing us), and while it is open it is what
// we report as our own view (viewReport).
// One full-screen quad: each pixel works out where its ray meets the sphere, so there is no mesh to build.
import {
  WORLD_H,
  WORLD_W,
  TILE_PX,
  AU_KM,
  mapLevels,
  subsolarPointOn,
  sublunarPoint,
  skyFrameJ2000,
  skyUnit,
  planetsSeenFrom,
  nearbyWorldSeenFrom,
  sunSeenFrom,
  SUN_RADIUS_KM,
  brightestNear,
  describeSpectrum,
  raDecOf,
  missionFlight,
  missionHours,
  missionTimeAt,
  flightPoint,
  transferPath,
  engineBurning,
  FLIGHT_H,
  FLIGHT_MS,
  MOON_RAD_PER_MS,
  LUNAR_ORBIT_KM,
  PARKING_ORBIT_KM,
  MOON_DIST_KM,
  MOON_R_KM,
  EARTH_KM,
  PHASE_NAMES,
  arrivesAt,
  awaitingSite,
  type MissionInfo,
  type PlanetPlace,
  type PlanetId,
  type WorldId,
} from '@globalcity/shared';
import { versioned } from './assets.ts';
import { fmtDuration } from './moonui.ts';
import { MapTileLayer } from './maptiles.ts';
import { sunNow } from './night.ts';
import type { WeatherLayer } from './weather.ts';
import { presenceLabel, type PresenceTracker } from './presence.ts';
import { ON_MOON, ON_MARS, PAGE_WORLD, mapBase, worldUrl } from './pageworld.ts';

/** The map texture is never wider than this (map images to fetch and to keep: 4096 is 128 of them on the Earth). */
const MAX_TEX_W = 4096;
/** Globe radius as a share of the smaller screen side when it opens. */
const START_RADIUS = 0.42;
/** Zoomed out as far as this radius (in screen sides): far enough to see the Earth and the Moon together, and a
 *  lander's whole way between them. */
const MIN_RADIUS = 0.012;
/** Zoomed in past this radius (in screen sides), the globe hands over to the flat map. */
const HANDOVER_RADIUS = 2.2;
/** The camera the sky is seen through: this vertical field of view, at whatever distance makes the globe its size on
 *  screen (zooming out moves it back, so more of the sky shows round the globe). */
const SKY_FOV = (40 * Math.PI) / 180;
/** The other world, in radii of this one: how far away, and how big (the Moon from the Earth; the Earth from the Moon). */
const MOON_KM = 384_400;
const MOON_FROM_EARTH = { dist: MOON_KM / 6371, r: 1737.4 / 6371 };
const EARTH_FROM_MOON = { dist: 384_400 / 1737.4, r: 6371 / 1737.4 };
/** The sun's apparent radius (radians): from the Earth or the Moon, or from Mars. */
const SUN_RADIUS = ((ON_MARS ? 1 / 1.524 : 1) * 0.2666 * Math.PI) / 180; // (from Mars, half again as far: smaller)
/** Nothing in the sky is drawn smaller than this (CSS px radius), so it is still there to see and click. */
const SKY_MIN_R = 3;
const SPACE = '#03040a';
/** A place (degrees) as a unit vector, in the shader's axes (x towards longitude 90, y north, z longitude 0). */
const unitOf = (p: { lat: number; lon: number }): [number, number, number] => {
  const la = (p.lat * Math.PI) / 180,
    lo = (p.lon * Math.PI) / 180;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
};
/** Vectors (3D): the cross product, scaled to length 1, and `v` turned by `a` radians round the unit axis `k`. */
const cross = (a: readonly number[], b: readonly number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitVec = (v: readonly number[]): number[] => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
function turn(v: readonly number[], k: readonly number[], a: number): number[] {
  const c = Math.cos(a),
    s = Math.sin(a),
    kv = cross(k, v),
    d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c);
  return [0, 1, 2].map((i) => v[i] * c + kv[i] * s + k[i] * d);
}
/** lander-flight.png: cells this size (px), a column per heading, rows by how much of its length shows (then the same
 *  with its engine lit). */
const LANDER_CELL = 42,
  LANDER_HEADINGS = 32,
  LANDER_LENGTHS = 3;
/** A star's colour from its B-V colour index: blue-white hot stars to orange-red cool ones. */
function starRgb(bv: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = [
    [-0.4, [155, 176, 255]],
    [0, [202, 216, 255]],
    [0.4, [248, 247, 255]],
    [0.8, [255, 236, 200]],
    [1.2, [255, 210, 150]],
    [2, [255, 170, 100]],
  ];
  if (bv <= stops[0][0]) return stops[0][1];
  for (let k = 1; k < stops.length; k++) {
    const [b1, c1] = stops[k],
      [b0, c0] = stops[k - 1];
    if (bv <= b1) {
      const t = (bv - b0) / (b1 - b0);
      return [0, 1, 2].map((j) => Math.round(c0[j] + (c1[j] - c0[j]) * t)) as [number, number, number];
    }
  }
  return stops[stops.length - 1][1];
}
/** Turning by itself (spin): one turn in this many seconds, west to east like the Earth. */
const SPIN_SECONDS = 150;
/** The planets are worked out again after this much (sun) time: they creep along the sky over days. */
const PLANETS_MS = 10_000;
/** A click picks the brightest star or planet within this many CSS px (a finger: more). */
const PICK_PX = 7;
const PICK_PX_TOUCH = 16;
/** Light years in a parsec (a star's distance is 1 / its parallax in arcseconds, parsecs). */
const LY_PER_PC = 3.26156;
/** Below this parallax (arcsec) the Bright Star Catalogue's (mostly pre-Hipparcos) measurement is too rough for a
 *  distance, only a lower limit. */
const MIN_PARALLAX = 0.02;
/** The shader's uniforms, looked up once per program. */
const UNIFORMS = ['uRes', 'uCentre', 'uRadius', 'uRot', 'uSun', 'uDay', 'uLights', 'uClouds', 'uClouds_on', 'uAir'] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
/** What a click in the sky picked. */
type SkyPick = { kind: 'star'; i: number } | { kind: 'planet'; id: PlanetId } | { kind: 'sun' } | { kind: 'body' } | { kind: 'lander'; key: string };
/** The star catalogue's details, fetched on the first click (assets/stars-info.json, tools/src/gen-stars.ts): per star
 *  HR, Bayer letter, Flamsteed number, constellation, spectral type, parallax, IAU name. */
interface StarInfo {
  cons: Record<string, [string, string]>;
  stars: [number, string, number, string, string, number, string][];
}
/** A magnitude or other signed number with a real minus sign. */
const signed = (v: number, digits: number): string => (v < 0 ? '−' : '') + Math.abs(v).toFixed(digits);
/** Right ascension and declination of a skyUnit direction (J2000), in hours/minutes and degrees/minutes. */
function raDecText(v: readonly number[]): string {
  const { ra, dec } = raDecOf(v);
  const h = ra / 15,
    hh = Math.floor(h),
    mm = Math.floor((h - hh) * 60);
  const d = Math.abs(dec),
    dd = Math.floor(d),
    dm = Math.floor((d - dd) * 60);
  return `RA ${hh}h${String(mm).padStart(2, '0')}m, Dec ${dec < 0 ? '−' : '+'}${dd}°${String(dm).padStart(2, '0')}′ (J2000)`;
}
/** A planet's dot (CSS px radius): bigger as it is brighter, never too small to see and click. */
const planetRadius = (mag: number): number => Math.max(1.3, Math.min(3.2, 0.9 + (6 - mag) * 0.3));
/** Two significant figures, with thousands separators: 8.6, 25, 640, 1,300. */
const roughly = (v: number): string => Number(v.toPrecision(2)).toLocaleString('en');

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;      // device pixels
uniform vec2 uCentre;   // globe centre, device pixels
uniform float uRadius;  // device pixels
uniform mat3 uRot;      // view -> world
uniform vec3 uSun;      // world, unit
uniform sampler2D uDay, uLights, uClouds;
uniform float uClouds_on;
uniform float uAir;      // how much air: 1 the Earth, a little Mars, 0 the Moon
out vec4 outColor;
const float PI = 3.14159265359;

vec4 sampleAt(sampler2D t, float lon, float v) {
  return texture(t, vec2(fract(lon / (2.0 * PI) + 0.5), v));
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 q = (p - uCentre) / uRadius;
  float r2 = dot(q, q);
  if (r2 > 1.0) {
    // space shows through (the sky behind: the sun, the Moon); with air, a thin blue glow just outside the limb
    float d = sqrt(r2) - 1.0;
    float glow = exp(-d * 28.0) * 0.55 * uAir;
    outColor = vec4(vec3(0.35, 0.6, 1.0) * glow, glow); // (premultiplied)
    return;
  }
  float z = sqrt(1.0 - r2);
  vec3 n = normalize(uRot * vec3(q.x, -q.y, z));
  float lat = asin(clamp(n.y, -1.0, 1.0));
  float lon = atan(n.x, n.z);
  float v = 0.5 - lat / PI;
  vec3 col = sampleAt(uDay, lon, v).rgb;
  // the same colours as the flat map (night.ts, renderer.ts): no extra daylight shading on art that is already
  // coloured, the night shade towards dark blue at 60%, city lights at 80% where it's dark, then the clouds, shaded
  // by the night themselves
  float elev = degrees(asin(clamp(dot(n, uSun), -1.0, 1.0)));
  float t = clamp((2.0 - elev) / 12.0, 0.0, 1.0);
  float night = t * t * (3.0 - 2.0 * t);
  vec3 nightRGB = vec3(6.0, 10.0, 34.0) / 255.0;
  col = mix(col, nightRGB, night * 0.6);
  vec4 lights = sampleAt(uLights, lon, v);
  col = mix(col, lights.rgb, min(1.0, night * 2.5) * lights.a * 0.8);
  if (uClouds_on > 0.5) {
    vec4 c = sampleAt(uClouds, lon, v);
    col = mix(col, mix(c.rgb, nightRGB, night * 0.6), c.a);
  }
  // a faint haze right at the edge on the day side
  col += vec3(0.25, 0.45, 0.9) * pow(1.0 - z, 4.0) * 0.3 * (1.0 - night) * uAir;
  outColor = vec4(col, 1.0);
}`;

export interface GlobeHost {
  /** hand over to the flat map with the camera at this tile and zoom */
  showFlat(tx: number, ty: number, zoom: number): void;
  /** is the flat map closed to us (the Moon's, before our lander gets there)? asked as we'd hand over (it says why) */
  flatLocked?(): boolean;
  /** CSS px of the screen */
  cssSize(): { w: number; h: number };
  /** the worlds the server has (only those can be gone to from the sky) */
  worlds(): readonly WorldId[];
  /** the landers on their way to the Moon (lunar.ts), and the server's clock less ours (ms) */
  missions?(): { list: readonly MissionInfo[]; offset: number };
}

export class GlobeView {
  readonly canvas = document.createElement('canvas');
  /** other players' dots and names, over the globe */
  private readonly marks = document.createElement('canvas');
  /** space behind the globe: the sun, the stars and planets, and the other world (the Moon from the Earth, the Earth from the Moon; from Mars, none) */
  private readonly sky = document.createElement('canvas');
  /** the other world in the sky as drawn last (CSS px), to click (a card, then its page) */
  private bodyHit: { x: number; y: number; r: number; world: WorldId } | null = null;
  /** the other world's whole map (its top level image), to draw it with */
  private bodyTex: { w: number; h: number; px: Uint8ClampedArray } | null = null;
  private bodyTexAsked = false;
  /**
   * The stars (assets/stars.json, tools/src/gen-stars.ts), brightest first: unit vectors in the sky (skyUnit, J2000),
   * magnitude, radius (CSS px) and a colour bucket each (`order` runs through them bucket by bucket, so the whole sky
   * is drawn with a few fills); `sx`, `sy` are where each was drawn last (CSS px; NaN when hidden), to click.
   */
  private stars: {
    dir: Float32Array;
    mag: Float32Array;
    bv: Float32Array;
    r: Float32Array;
    bucket: Uint16Array;
    styles: string[];
    order: Uint32Array;
    sx: Float32Array;
    sy: Float32Array;
  } | null = null;
  private starsAsked = false;
  private starInfo: StarInfo | null = null;
  private starInfoAsked = false;
  /** the planets as last worked out (sun time `at`), and where each was drawn (CSS px; NaN when hidden) */
  private planets: { at: number; list: PlanetPlace[]; sx: Float64Array; sy: Float64Array } | null = null;
  /** the star or planet clicked, shown with a ring and a card (`card`) beside it until another click */
  private picked: SkyPick | null = null;
  /** where the sun was drawn last (CSS px, its disc's radius), to click; null when hidden */
  private sunAt: { x: number; y: number; r: number } | null = null;
  private readonly card = document.createElement('div');
  private readonly bodyCanvas = document.createElement('canvas');
  /** what bodyCanvas holds now (size, light, map), so the other world is only drawn again when that changes */
  private bodyKey = '';
  /** the user asks for less motion: no turning by itself */
  private readonly calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  /** other players (set by main.ts) */
  presence: PresenceTracker | null = null;
  /** called whenever what we look at or point to on the globe may have changed (main.ts reports it) */
  onView: (() => void) | null = null;
  private viewAt = 0;
  /** the mouse over the globe, CSS px, or null */
  private hover: { x: number; y: number } | null = null;
  private readonly gl: WebGL2RenderingContext | null;
  private prog: WebGLProgram | null = null;
  private uni: Uniforms | null = null;
  private tex: { day: WebGLTexture; lights: WebGLTexture; clouds: WebGLTexture } | null = null;
  private readonly tiles = new MapTileLayer(mapBase());
  private readonly dayCanvas = document.createElement('canvas');
  private readonly lightsCanvas = document.createElement('canvas');
  private texVersion = -1;
  private cloudVersion = -1;
  private uploadTimer: ReturnType<typeof setTimeout> | null = null;
  /** the point at the centre of the view, radians, and the radius in CSS px */
  private lon = 0;
  private lat = 0.35;
  private radius = 300;
  private shown = false;
  private scheduled = false;
  onClose: () => void = () => {};

  constructor(
    after: HTMLElement,
    private readonly host: GlobeHost,
    private readonly weather: WeatherLayer,
  ) {
    Object.assign(this.canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', display: 'none', touchAction: 'none', cursor: 'grab' });
    Object.assign(this.sky.style, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      display: 'none',
      pointerEvents: 'none',
      background: SPACE,
    });
    this.sky.setAttribute('aria-hidden', 'true');
    after.after(this.sky);
    this.sky.after(this.canvas);
    Object.assign(this.marks.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', display: 'none', pointerEvents: 'none' });
    this.marks.setAttribute('aria-hidden', 'true');
    this.canvas.after(this.marks);
    // the card for a clicked star or planet: it follows it round as the globe turns, and doesn't catch the pointer
    Object.assign(this.card.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      display: 'none',
      pointerEvents: 'none',
      maxWidth: '260px',
      padding: '6px 9px',
      borderRadius: '4px',
      background: 'rgba(8,10,16,0.86)',
      border: '1px solid rgba(255,255,255,0.14)',
      color: '#d8dce8',
      font: '12px/1.45 ui-monospace, Menlo, Consolas, monospace',
      whiteSpace: 'normal',
      zIndex: '20', // (over the minimap and the panels, under menus and dialogs)
    });
    this.card.setAttribute('role', 'status');
    this.marks.after(this.card);
    this.gl = this.canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
    // the GPU can drop the context (a driver reset, too many tabs): forget the program and textures, and build them
    // again when it comes back
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // (so that it can be restored)
      this.prog = null;
      this.uni = null;
      this.tex = null;
      this.texVersion = -1;
      this.cloudVersion = -1;
    });
    this.canvas.addEventListener('webglcontextrestored', () => this.invalidate());
    this.tiles.onUpdate = () => this.scheduleUpload();
    this.tiles.snow = weather;
    let snowVer = weather.snowVersion;
    weather.subscribe(() => {
      // a new hour: the snow on the ground may have moved, so the map images are drawn again
      if (weather.snowVersion !== snowVer) {
        snowVer = weather.snowVersion;
        this.composedLevel = -1;
        this.scheduleUpload();
      }
      this.invalidate();
    });
    this.bindInput();
    setInterval(() => this.invalidate(), 60_000); // the sun moves
    window.addEventListener('resize', () => this.invalidate());
  }

  get supported(): boolean {
    return this.gl !== null;
  }
  get isShown(): boolean {
    return this.shown;
  }

  /** Open the globe centred on a tile. */
  /** Open facing tile (tx, ty): as big as the flat map at `zoom` (zoomed out from it), or at the opening size. */
  show(tx: number, ty: number, zoom?: number): void {
    if (!this.gl) return;
    this.lon = (tx / WORLD_W) * 2 * Math.PI - Math.PI;
    this.lat = Math.max(-1.2, Math.min(1.2, (0.5 - ty / WORLD_H) * Math.PI));
    const { w, h } = this.host.cssSize();
    const side = Math.min(w, h);
    // (a little short of the hand-over, so the next zoom in goes back to the flat map, not this one)
    this.radius = zoom === undefined ? side * START_RADIUS : Math.min((zoom * WORLD_W * TILE_PX) / (2 * Math.PI), side * HANDOVER_RADIUS * 0.95);
    this.shown = true;
    this.canvas.style.display = 'block';
    this.marks.style.display = 'block';
    this.sky.style.display = 'block';
    this.tiles.maybeRefresh();
    this.compose();
    this.invalidate();
  }

  hide(): void {
    this.shown = false;
    this.spinning = false;
    this.canvas.style.display = 'none';
    this.marks.style.display = 'none';
    this.sky.style.display = 'none';
    this.picked = null;
    this.card.style.display = 'none';
  }

  /** What we look at (the centre of the globe) and point to (the mouse, when it is over the globe), as tiles, and a
   *  flat-map zoom of the same scale: our own view for the other players while the globe is open. */
  viewReport(): { x: number; y: number; zoom: number; cx?: number; cy?: number } {
    const { w, h } = this.host.cssSize();
    const c = this.pick(w / 2, h / 2) ?? { tx: 0, ty: 0 };
    const m = this.hover && this.pick(this.hover.x, this.hover.y);
    return { x: c.tx, y: c.ty, zoom: this.flatZoom(), ...(m ? { cx: Math.floor(m.tx), cy: Math.floor(m.ty) } : {}) };
  }

  /** Turn slowly by itself until it is dragged, zoomed or clicked (or closed); not for those who ask for less motion. */
  spin(): void {
    if (this.calm?.matches) return;
    this.spinning = true;
    this.spinAt = performance.now();
    this.invalidate();
  }
  private spinning = false;
  private spinAt = 0;

  // ---------- textures ----------
  /**
   * The map level to wrap around the globe: like the flat map, the server's own level whose pixels are about one
   * device pixel at the globe's size (its cities stay their own crisp pixels instead of being averaged into mud).
   */
  private texSize(): { w: number; h: number; level: number } {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const around = 2 * Math.PI * Math.max(this.radius, this.disc.r) * dpr; // the globe's circumference in device pixels
    const finest = Math.ceil(Math.log2(WORLD_W / Math.min(MAX_TEX_W, WORLD_W)));
    const level = Math.min(mapLevels() - 1, Math.max(finest, 0, Math.round(Math.log2(WORLD_W / around))));
    return { w: WORLD_W >> level, h: WORLD_H >> level, level };
  }
  private composedLevel = -1;

  /** Draw the map images into the texture canvases (missing regions come from coarser levels meanwhile). */
  private compose(): void {
    const { w, h, level } = this.texSize();
    this.composedLevel = level;
    this.texVersion = -1; // upload again
    for (const c of [this.dayCanvas, this.lightsCanvas])
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
    const view = { x: (tx: number) => (tx / WORLD_W) * w, y: (ty: number) => (ty / WORLD_H) * h };
    const dg = this.dayCanvas.getContext('2d', { willReadFrequently: true })!;
    dg.imageSmoothingEnabled = false;
    this.tiles.draw(dg, 'day', level, view, 0, 0, w, h);
    const lg = this.lightsCanvas.getContext('2d', { willReadFrequently: true })!;
    lg.clearRect(0, 0, w, h);
    lg.imageSmoothingEnabled = false;
    this.tiles.draw(lg, 'lights', level, view, 0, 0, w, h);
  }

  /** New map images arrived: recompose and upload, at most every half second. */
  private scheduleUpload(): void {
    if (!this.shown || this.uploadTimer) return;
    this.uploadTimer = setTimeout(() => {
      this.uploadTimer = null;
      if (!this.shown) return;
      this.compose();
      this.invalidate();
    }, 500);
  }

  private initGl(gl: WebGL2RenderingContext): boolean {
    const sh = (type: number, src: string): WebGLShader | null => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('[globe] shader:', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, VERT),
      fs = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('[globe] link:', gl.getProgramInfoLog(prog));
      return false;
    }
    this.prog = prog;
    const uni = {} as Uniforms;
    for (const n of UNIFORMS) uni[n] = gl.getUniformLocation(prog, n);
    this.uni = uni;
    // the three textures stay on units 0-2
    gl.useProgram(prog);
    gl.uniform1i(uni.uDay, 0);
    gl.uniform1i(uni.uLights, 1);
    gl.uniform1i(uni.uClouds, 2);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const mk = (filter: number): WebGLTexture => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      return t;
    };
    // the map's pixels stay crisp, as on the flat map; the clouds are smooth
    this.tex = { day: mk(gl.NEAREST), lights: mk(gl.NEAREST), clouds: mk(gl.LINEAR) };
    return true;
  }

  /**
   * Upload a canvas as a texture, by its pixels: handing WebGL the canvas itself comes out with red and blue swapped
   * on some phone GPUs (oceans brown, deserts blue), while the bytes of getImageData are always in RGBA order.
   */
  private upload(gl: WebGL2RenderingContext, t: WebGLTexture, src: HTMLCanvasElement): void {
    const img = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, src.width, src.height);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.width, src.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, img.data);
  }

  // ---------- drawing ----------
  invalidate(): void {
    if (!this.shown || this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame(() => {
      this.scheduled = false;
      this.draw();
    });
  }

  private draw(): void {
    const gl = this.gl;
    if (!gl || !this.shown || gl.isContextLost()) return; // (lost: drawn again once it is restored)
    if (!this.prog && !this.initGl(gl)) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const { w: cssW, h: cssH } = this.host.cssSize();
    const W = Math.round(cssW * dpr),
      H = Math.round(cssH * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    const tex = this.tex!;
    if (this.texSize().level !== this.composedLevel) this.compose();
    if (this.texVersion !== this.tiles.version) {
      this.texVersion = this.tiles.version;
      this.upload(gl, tex.day, this.dayCanvas);
      this.upload(gl, tex.lights, this.lightsCanvas);
    }
    if (this.cloudVersion !== this.weather.version && this.weather.ready) {
      this.cloudVersion = this.weather.version;
      this.upload(gl, tex.clouds, this.weather.clouds);
    }
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.prog);
    const u = this.uni!;
    gl.uniform2f(u.uRes, W, H);
    // view -> world, column-major (the same numbers read as rows turn world -> view, viewMatrix)
    const m = this.viewMatrix();
    this.placeCamera(m, cssW, cssH);
    const d = this.disc;
    gl.uniform2f(u.uCentre, d.x * dpr, d.y * dpr);
    gl.uniform1f(u.uRadius, Math.max(1e-3, d.r * dpr));
    // the disc's own axes (off the middle of the view, it is seen a little from the side) into the world's
    const col = (v: readonly number[]): number[] => [0, 1, 2].map((i) => m[i] * v[0] + m[3 + i] * v[1] + m[6 + i] * v[2]);
    gl.uniformMatrix3fv(u.uRot, false, [...col(d.e1), ...col(d.e2), ...col(d.k)]);
    const sun = unitOf(subsolarPointOn(PAGE_WORLD, sunNow()));
    gl.uniform3f(u.uSun, sun[0], sun[1], sun[2]);
    gl.uniform1f(u.uAir, ON_MOON ? 0 : ON_MARS ? 0.3 : 1);
    const bind = (unit: number, t: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
    };
    bind(0, tex.day);
    bind(1, tex.lights);
    bind(2, tex.clouds);
    gl.uniform1f(u.uClouds_on, this.weather.cloudsShown ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.tiles.maybeRefresh();
    this.drawSky(W, H, dpr, m);
    this.drawMarks(W, H, dpr);
    // our view moved: turning by itself, report it once a second at most (a drag or the mouse reports at once)
    const now = performance.now();
    if (!this.spinning || now - this.viewAt > 1000) {
      this.viewAt = now;
      this.onView?.();
    }
    if (this.spinning && this.calm?.matches) this.spinning = false; // (asked for less motion meanwhile)
    if (this.spinning) {
      this.lon -= (Math.min(100, now - this.spinAt) / 1000 / SPIN_SECONDS) * 2 * Math.PI; // (a hidden tab doesn't jump on its return)
      this.spinAt = now;
      this.invalidate();
    }
  }

  // ---------- the sky ----------
  /**
   * Space behind the globe, at the real time: the stars and the planets where they stand over this world now, the
   * sun, and the other world (from the Earth the Moon, where it really is; from the Moon the Earth, which hangs in the
   * same place in its sky), lit by the sun so it shows its phase. They are where a camera would see them, at their
   * true size: the globe hides what is behind it, and what is off to the side or behind the camera is out of the
   * picture. (The Moon is a few pixels across: as small as the sun.) `view` turns world directions into view space
   * (rows; viewMatrix). Nothing is allocated per star: this runs every frame while the globe turns.
   */
  private drawSky(W: number, H: number, dpr: number, view: readonly number[]): void {
    const c = this.sky;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    this.bodyHit = null;
    const now = sunNow();
    const V = view;
    const toView = (n: readonly number[]): [number, number, number] => [
      V[0] * n[0] + V[1] * n[1] + V[2] * n[2],
      V[3] * n[0] + V[4] * n[1] + V[5] * n[2],
      V[6] * n[0] + V[7] * n[1] + V[8] * n[2],
    ];
    const sunV = toView(unitOf(subsolarPointOn(PAGE_WORLD, now)));
    // (from Mars the Earth is a point, one of the planets: no disc)
    const other: WorldId | null = ON_MARS ? null : ON_MOON ? 'earth' : 'moon';
    // (the Moon keeps its near side, longitude 0, towards the Earth: from the Moon the Earth stays put in the sky)
    const bodyV = toView(ON_MOON ? unitOf({ lat: 0, lon: 0 }) : unitOf(sublunarPoint(now)));
    const { w, h } = this.host.cssSize();
    // the camera (placeCamera): looking down the view axis (-z) from `C` (this world's radii from its centre; on the
    // axis, at the distance where the globe is `radius` px across the field, unless it follows a lander)
    const f = h / 2 / Math.tan(SKY_FOV / 2),
      C = this.camPos,
      C2 = C[0] * C[0] + C[1] * C[1] + C[2] * C[2];
    /** Where something at view position `p` (in this world's radii) is on screen, and how far from the camera; null
     *  when the globe hides it or it is behind the camera or off the screen. */
    const place = (p: readonly number[]): { x: number; y: number; dist: number } | null => {
      const rx = p[0] - C[0],
        ry = p[1] - C[1],
        rz = p[2] - C[2];
      if (rz >= 0) return null; // behind the camera
      const dist = Math.hypot(rx, ry, rz),
        ux = rx / dist,
        uy = ry / dist,
        uz = rz / dist;
      // the globe in the way: the ray from the camera meets the sphere before it gets there
      const b = C[0] * ux + C[1] * uy + C[2] * uz,
        disc = b * b - (C2 - 1);
      if (disc > 0) {
        const t = -b - Math.sqrt(disc);
        if (t > 0 && t < dist) return null;
      }
      const x = w / 2 + (f * ux) / -uz,
        y = h / 2 - (f * uy) / -uz;
      return x < -50 || y < -50 || x > w + 50 || y > h + 50 ? null : { x, y, dist };
    };
    /** For something at view position `p` that is off the screen (or behind the camera): where on the screen's edge it
     *  lies the way to it, and that way (radians, screen y down); null when it is on the screen (shown, or hidden). */
    const edge = (p: readonly number[]): { x: number; y: number; angle: number } | null => {
      const rz = p[2] - C[2];
      let dx = p[0] - C[0],
        dy = -(p[1] - C[1]);
      if (rz < 0) {
        const x = (f * (p[0] - C[0])) / -rz,
          y = (-f * (p[1] - C[1])) / -rz;
        if (Math.abs(x) < w / 2 && Math.abs(y) < h / 2) return null;
        dx = x;
        dy = y;
      }
      if (!dx && !dy) return null;
      const m = 28,
        s = Math.min((w / 2 - m) / Math.abs(dx || 1e-9), (h / 2 - m) / Math.abs(dy || 1e-9));
      return { x: w / 2 + dx * s, y: h / 2 + dy * s, angle: Math.atan2(dy, dx) };
    };
    // Far away (the stars, the planets, the sun) only the direction counts: from the camera, one is behind the globe
    // when it is within the globe's angular radius of the way to the globe's centre (-C).
    const cosHidden = Math.sqrt(Math.max(0, 1 - 1 / C2)),
      Cn = Math.sqrt(C2),
      Gx = -C[0] / Cn,
      Gy = -C[1] / Cn,
      Gz = -C[2] / Cn;
    // the sky as it stands over this world now (its sidereal turn and the precession since J2000; the Moon's own frame
    // on the Moon), then the view: one matrix for every star and planet
    const F = skyFrameJ2000(PAGE_WORLD, now);
    const A0 = V[0] * F[0] + V[1] * F[3] + V[2] * F[6],
      A1 = V[0] * F[1] + V[1] * F[4] + V[2] * F[7],
      A2 = V[0] * F[2] + V[1] * F[5] + V[2] * F[8],
      A3 = V[3] * F[0] + V[4] * F[3] + V[5] * F[6],
      A4 = V[3] * F[1] + V[4] * F[4] + V[5] * F[7],
      A5 = V[3] * F[2] + V[4] * F[5] + V[5] * F[8],
      A6 = V[6] * F[0] + V[7] * F[3] + V[8] * F[6],
      A7 = V[6] * F[1] + V[7] * F[4] + V[8] * F[7],
      A8 = V[6] * F[2] + V[7] * F[5] + V[8] * F[8];
    const at = this.at;
    /** Where a J2000 sky direction is on screen (CSS px, into `at`); false when hidden or off the screen. */
    const placeSky = (ex: number, ey: number, ez: number): boolean => {
      const uz = A6 * ex + A7 * ey + A8 * ez;
      if (uz >= 0) return false;
      const ux = A0 * ex + A1 * ey + A2 * ez,
        uy = A3 * ex + A4 * ey + A5 * ez;
      if (ux * Gx + uy * Gy + uz * Gz > cosHidden) return false;
      const k = f / -uz,
        x = w / 2 + ux * k,
        y = h / 2 - uy * k;
      if (x < -50 || y < -50 || x > w + 50 || y > h + 50) return false;
      at.x = x;
      at.y = y;
      return true;
    };
    if (!this.starsAsked) this.loadStars();
    const st = this.stars;
    if (st) {
      const n = st.mag.length,
        { dir, sx, sy, r } = st;
      for (let i = 0; i < n; i++)
        if (placeSky(dir[i * 3], dir[i * 3 + 1], dir[i * 3 + 2])) {
          sx[i] = at.x;
          sy[i] = at.y;
        } else sx[i] = sy[i] = NaN;
      // the brightest (they come first): a soft halo, so the constellations stand out
      g.globalAlpha = 0.18;
      for (let i = 0; i < n && r[i] > 1.6; i++) {
        if (Number.isNaN(sx[i])) continue;
        g.fillStyle = st.styles[st.bucket[i]];
        g.beginPath();
        g.arc(sx[i] * dpr, sy[i] * dpr, r[i] * dpr * 2.6, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      // then every star, one fill per colour
      let b = -1;
      for (let k = 0; k < n; k++) {
        const i = st.order[k];
        if (st.bucket[i] !== b) {
          if (b >= 0) g.fill();
          b = st.bucket[i];
          g.fillStyle = st.styles[b];
          g.beginPath();
        }
        if (Number.isNaN(sx[i])) continue;
        const x = sx[i] * dpr,
          y = sy[i] * dpr,
          rr = r[i] * dpr;
        if (rr < 1.2) g.rect(x - rr, y - rr, rr * 2, rr * 2);
        else {
          g.moveTo(x + rr, y);
          g.arc(x, y, rr, 0, Math.PI * 2);
        }
      }
      if (b >= 0) g.fill();
    }
    // the planets, seen from this world's centre: a dot of their colour, as bright as they are
    let pl = this.planets;
    if (!pl || Math.abs(now - pl.at) > PLANETS_MS) {
      const list = planetsSeenFrom(PAGE_WORLD, now);
      pl = this.planets = { at: now, list, sx: new Float64Array(list.length), sy: new Float64Array(list.length) };
    }
    for (let k = 0; k < pl.list.length; k++) {
      const p = pl.list[k];
      if (!placeSky(p.dir[0], p.dir[1], p.dir[2])) {
        pl.sx[k] = pl.sy[k] = NaN;
        continue;
      }
      pl.sx[k] = at.x;
      pl.sy[k] = at.y;
      const x = at.x * dpr,
        y = at.y * dpr,
        r = planetRadius(p.mag) * dpr;
      g.fillStyle = p.colour;
      if (p.mag < 0) {
        g.globalAlpha = 0.2;
        g.beginPath();
        g.arc(x, y, r * 2.8, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = Math.max(0.55, Math.min(1, 0.35 + (6 - p.mag) * 0.14));
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      if (p.id === 'saturn') {
        // a hint of the rings
        g.strokeStyle = p.colour;
        g.lineWidth = Math.max(1, 0.5 * dpr);
        g.beginPath();
        g.ellipse(x, y, r * 2.1, r * 0.75, -0.35, 0, Math.PI * 2);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    // the sun: a white-hot disc in a wide glow
    const sp = place(sunV.map((v) => v * 1e9));
    this.sunAt = null;
    if (sp) {
      this.sunAt = { x: sp.x, y: sp.y, r: Math.max(SKY_MIN_R, f * Math.tan(SUN_RADIUS)) };
      const r = this.sunAt.r * dpr,
        x = sp.x * dpr,
        y = sp.y * dpr;
      const glow = g.createRadialGradient(x, y, 0, x, y, r * 12);
      glow.addColorStop(0, 'rgba(255,250,230,0.9)');
      glow.addColorStop(0.15, 'rgba(255,230,170,0.35)');
      glow.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = glow;
      g.fillRect(x - r * 12, y - r * 12, r * 24, r * 24);
      g.fillStyle = '#fffdf2';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    // the other world, at its real distance and size: its map wrapped on a ball, lit from the sun's side (its phase)
    const body = ON_MOON ? EARTH_FROM_MOON : MOON_FROM_EARTH;
    const bp = other ? place(bodyV.map((v) => v * body.dist)) : null;
    if (other && bp) {
      if (!this.bodyTexAsked) this.loadBodyTex(other);
      const rc = Math.max(SKY_MIN_R, (f * body.r) / bp.dist),
        rd = Math.max(2, Math.round(rc * dpr));
      this.paintBody(rd, sunV, now);
      const x = Math.round(bp.x * dpr) - rd,
        y = Math.round(bp.y * dpr) - rd;
      if (ON_MOON) {
        // the Earth's air: a faint blue rim
        g.fillStyle = 'rgba(90,150,255,0.25)';
        g.beginPath();
        g.arc(x + rd, y + rd, rd + 2 * dpr, 0, Math.PI * 2);
        g.fill();
      }
      g.drawImage(this.bodyCanvas, x, y);
      this.bodyHit = { x: bp.x, y: bp.y, r: rc + 3, world: other }; // (a little to spare, it is small)
    }
    // the landers on their way to the Moon, where they are now on the line between the two worlds
    // (over the globe: in front of it as they go round; place() leaves out what it hides)
    const top = this.marksLayer(W, H, true);
    if (other) this.drawLanders(top, dpr, place, edge, toView, now);
    this.placeCard(top, dpr, w, h);
  }

  /**
   * The landers on their way to the Moon (lunar.ts), where they really are: the spaceport's rocket (lander-flight.png,
   * turned to its heading on the screen, shorter as it flies towards or away from us, its engine lit in the burns) on
   * its dashed path (the parking orbit, the long ellipse out to where the Moon will be, the orbit round the Moon), what
   * is flown fainter. One out of sight gets an arrow on the screen's edge instead. `place` puts a view position (this
   * world's radii) on screen, `edge` the screen's edge the way to one off it; `toView` turns a direction into view
   * space, `now` the sky's time.
   */
  private drawLanders(
    g: CanvasRenderingContext2D,
    dpr: number,
    place: (p: readonly number[]) => { x: number; y: number; dist: number } | null,
    edge: (p: readonly number[]) => { x: number; y: number; angle: number } | null,
    toView: (n: readonly number[]) => [number, number, number],
    now: number,
  ): void {
    this.landerHits = [];
    const ms = this.host.missions?.();
    const serverNow = Date.now() + (ms?.offset ?? 0);
    const list = ms?.list.filter((m) => missionFlight(m, serverNow).phase !== 'landed') ?? [];
    if (this.follow && !list.some((m) => `${m.ownerId}:${m.launchAt}` === this.follow)) this.follow = null;
    if (!list.length) return;
    const axes = this.landerAxes(now);
    // the names drawn so far: the next steps up or down out of their way (device px)
    const taken: { x: number; y: number; w: number; h: number }[] = [];
    const freeY = (x: number, y: number, w: number, h: number): number => {
      for (let i = 0; i < 12; i++) {
        const yy = y + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * h;
        if (yy - h / 2 < 0 || yy + h / 2 > g.canvas.height) continue;
        if (!taken.some((r) => x < r.x + r.w && x + w > r.x && yy - h / 2 < r.y + r.h / 2 && yy + h / 2 > r.y - r.h / 2)) {
          taken.push({ x, y: yy, w, h });
          return yy;
        }
      }
      return y;
    };
    g.save();
    g.font = `${Math.round(11 * dpr)}px ui-sans-serif, system-ui, sans-serif`;
    g.textBaseline = 'middle';
    for (const m of list) {
      const key = `${m.ownerId}:${m.launchAt}`;
      const { h, moonAngle, toW, here, moonC } = this.landerFlight(m, axes, serverNow);
      const toV = (p: { x: number; y: number }): number[] => toView(toW(p));
      // the path: faint where it has been, brighter ahead
      const circle = (c: { x: number; y: number }, r: number, n: number): { x: number; y: number }[] =>
        Array.from({ length: n + 1 }, (_, i) => ({
          x: c.x + r * Math.cos((i / n) * 2 * Math.PI),
          y: c.y + r * Math.sin((i / n) * 2 * Math.PI),
        }));
      const out = this.transfer ?? (this.transfer = transferPath());
      const rNow = Math.hypot(here.x, here.y);
      const flown = h >= FLIGHT_H.loi ? out : h < FLIGHT_H.tli ? [] : out.filter((p) => Math.hypot(p.x, p.y) <= rNow);
      const ahead = h >= FLIGHT_H.loi ? [] : h < FLIGHT_H.tli ? out : [here, ...out.filter((p) => Math.hypot(p.x, p.y) > rNow)];
      const FAINT = 'rgba(255,200,120,0.22)',
        BRIGHT = 'rgba(255,200,120,0.65)';
      this.dashed(g, dpr, place, circle({ x: 0, y: 0 }, PARKING_ORBIT_KM, 96).map(toV), h < FLIGHT_H.tli ? BRIGHT : FAINT);
      this.dashed(g, dpr, place, [...flown, ...(flown.length && h < FLIGHT_H.loi ? [here] : [])].map(toV), FAINT);
      this.dashed(g, dpr, place, ahead.map(toV), BRIGHT);
      this.dashed(g, dpr, place, circle(moonC, LUNAR_ORBIT_KM, 64).map(toV), h >= FLIGHT_H.loi ? BRIGHT : FAINT);
      const at = toV(here);
      const lp = place(at);
      const label = m.cityName;
      if (!lp) {
        // out of sight: an arrow on the screen's edge, pointing the way to it
        const e = edge(at);
        if (!e) continue;
        const ex2 = e.x * dpr,
          ey2 = e.y * dpr;
        g.fillStyle = '#ffe2a8';
        g.beginPath();
        g.moveTo(ex2 + Math.cos(e.angle) * 9 * dpr, ey2 + Math.sin(e.angle) * 9 * dpr);
        g.lineTo(ex2 + Math.cos(e.angle + 2.5) * 7 * dpr, ey2 + Math.sin(e.angle + 2.5) * 7 * dpr);
        g.lineTo(ex2 + Math.cos(e.angle - 2.5) * 7 * dpr, ey2 + Math.sin(e.angle - 2.5) * 7 * dpr);
        g.fill();
        const text = label; // (its phase on its card)
        const tw = g.measureText(text).width;
        // (the label inside the screen, beside the arrow)
        const lx = Math.min(Math.max(ex2 - tw / 2, 6 * dpr), g.canvas.width - tw - 6 * dpr),
          ly = freeY(lx - 4 * dpr, Math.min(Math.max(ey2 - Math.sin(e.angle) * 20 * dpr, 12 * dpr), g.canvas.height - 12 * dpr), tw + 8 * dpr, 18 * dpr);
        g.fillStyle = 'rgba(3,4,10,0.7)';
        g.fillRect(lx - 4 * dpr, ly - 8 * dpr, tw + 8 * dpr, 16 * dpr);
        g.fillStyle = '#ffe2a8';
        g.fillText(text, lx, ly);
        // (the arrow clicks like the lander: its card, and a double-click to follow it)
        this.landerHits.push({ x: e.x, y: e.y, r: 12, key, m, here, moonC });
        continue;
      }
      // its heading on the screen, and how much of its length shows (less flying towards or away from us)
      const ahead3 = toV(flightPoint(h + 0.02, moonAngle + MOON_RAD_PER_MS * ((0.02 * 3_600_000 * (m.landAt - m.launchAt)) / FLIGHT_MS)));
      const v = unitVec(ahead3.map((c, i) => c - at[i]));
      const np = place(ahead3);
      const angle = np && Math.hypot(np.x - lp.x, np.y - lp.y) > 0.05 ? Math.atan2(-(np.y - lp.y), np.x - lp.x) : Math.atan2(v[1], v[0]);
      const side = Math.hypot(v[0], v[1]);
      const row = (engineBurning(h) ? LANDER_LENGTHS : 0) + (side > 0.85 ? 0 : side > 0.55 ? 1 : 2);
      const col = ((Math.round((angle / (2 * Math.PI)) * LANDER_HEADINGS) % LANDER_HEADINGS) + LANDER_HEADINGS) % LANDER_HEADINGS;
      const x = lp.x * dpr,
        y = lp.y * dpr;
      const img = this.landerImg;
      const picked = this.picked?.kind === 'lander' && this.picked.key === key;
      // twice its pixels; followed, it grows as the camera comes closer (whole pixels, to stay crisp)
      const k = this.follow === key ? Math.max(2, Math.min(8, Math.round(2 * Math.sqrt(1.5 / this.followDist)))) : 2;
      if (img.complete && img.naturalWidth) {
        const c = LANDER_CELL,
          s = c * k * dpr;
        g.imageSmoothingEnabled = false;
        g.drawImage(img, col * c, row * c, c, c, Math.round(x - s / 2), Math.round(y - s / 2), s, s);
      } else {
        g.fillStyle = '#ffe2a8';
        g.beginPath();
        g.arc(x, y, 3 * dpr, 0, Math.PI * 2);
        g.fill();
      }
      if (!picked) {
        const tw = g.measureText(label).width;
        g.fillStyle = 'rgba(3,4,10,0.6)';
        const off = LANDER_CELL * 0.42 * k * dpr; // (clear of the sprite, whichever way it points)
        const ly = freeY(x + off, y, tw + 8 * dpr, 18 * dpr);
        g.fillRect(x + off, ly - 8 * dpr, tw + 8 * dpr, 16 * dpr);
        g.fillStyle = '#ffe2a8';
        g.fillText(label, x + off + 4 * dpr, ly);
      }
      this.landerHits.push({ x: lp.x, y: lp.y, r: 6 * k, key, m, here, moonC });
    }
    g.restore();
    if (this.picked?.kind === 'lander') this.fillCard();
  }

  /** the lander the camera follows (double-clicked), by its key, and the camera's distance from it (this world's
   *  radii): it stays in the middle of the view, a drag swings the view round it, zooming comes closer or backs off */
  private follow: string | null = null;
  private followDist = 4;
  /** where the camera looks at the followed lander from: round from straight out behind it (towards the way it
   *  flies), and up above its orbit (radians); a drag changes them */
  private followYaw = -0.2;
  private followPitch = 0.25;

  /** Follow lander `key` (null: stop), from a distance that shows some of its way. */
  private followLander(key: string | null): void {
    this.follow = key;
    this.spinning = false;
    this.followYaw = -0.2;
    this.followPitch = 0.25;
    if (key) {
      const m = this.host.missions?.()?.list.find((x) => `${x.ownerId}:${x.launchAt}` === key);
      if (m) {
        const fl = this.landerFlight(m, this.landerAxes(sunNow()), Date.now() + (this.host.missions?.()?.offset ?? 0));
        const r = Math.hypot(fl.here.x, fl.here.y) / (ON_MOON ? MOON_R_KM : EARTH_KM);
        this.followDist = Math.max(0.6, Math.min(60, 0.35 * r + 1.5));
      }
    }
    this.invalidate();
  }

  /** The followed lander in this world's own axes (radii), turning the view to look at it from where the follow
   *  angles say (relative to its way out from the globe and its orbit, so it never slips behind the globe as it goes
   *  round); null when it has landed or isn't there. */
  private followTarget(): number[] | null {
    const ms = this.host.missions?.();
    const m = ms?.list.find((x) => `${x.ownerId}:${x.launchAt}` === this.follow);
    if (!m || ON_MARS) return null;
    const serverNow = Date.now() + ms!.offset;
    if (missionFlight(m, serverNow).phase === 'landed') return null;
    const axes = this.landerAxes(sunNow());
    const fl = this.landerFlight(m, axes, serverNow);
    const wp = fl.toW(fl.here);
    // out from the world it is nearer, which so shows behind it
    const near = Math.hypot(fl.here.x, fl.here.y) < Math.hypot(fl.here.x - fl.moonC.x, fl.here.y - fl.moonC.y) ? { x: 0, y: 0 } : fl.moonC,
      nc = fl.toW(near);
    const out = unitVec(wp.map((v, i) => v - nc[i])),
      along = cross(axes.pole, out), // (the way it goes round)
      cy = Math.cos(this.followYaw),
      sy = Math.sin(this.followYaw),
      cp = Math.cos(this.followPitch),
      sp = Math.sin(this.followPitch);
    const c = [0, 1, 2].map((i) => cp * (cy * out[i] + sy * along[i]) + sp * axes.pole[i]);
    // the view's axis (unitOf: x towards longitude 90, y north, z longitude 0)
    this.lat = Math.asin(Math.max(-1, Math.min(1, c[1])));
    this.lon = Math.atan2(c[0], c[2]);
    return wp;
  }

  /**
   * Where the camera is this frame, and so where the globe shows (its disc: centre and radius, CSS px, and its axes in
   * view space: right, up, towards the camera). Normally on the view axis looking at the globe's middle; following a
   * lander, `followDist` behind it, so the globe is off to one side and seen a little from there.
   */
  private placeCamera(m: number[], w: number, h: number): void {
    const f = h / 2 / Math.tan(SKY_FOV / 2);
    let C = [0, 0, Math.sqrt((f / this.radius) ** 2 + 1)];
    const wt = this.follow ? this.followTarget() : null;
    if (this.follow && !wt) this.follow = null;
    if (wt) {
      // (followTarget turned the view)
      m.splice(0, 9, ...this.viewMatrix());
      const target = [0, 1, 2].map((i) => m[3 * i] * wt[0] + m[3 * i + 1] * wt[1] + m[3 * i + 2] * wt[2]);
      C = [target[0], target[1], target[2] + this.followDist];
      const n = Math.hypot(C[0], C[1], C[2]);
      if (n < 1.05) C = C.map((v) => (v * 1.05) / n); // (not inside the globe)
    }
    this.camPos = C;
    const n = Math.hypot(C[0], C[1], C[2]);
    if (C[2] < 1e-3) {
      // the globe is behind the camera
      this.disc = {
        x: -1e6,
        y: -1e6,
        r: 0,
        e1: [1, 0, 0],
        e2: [0, 1, 0],
        k: [0, 0, 1],
      };
      return;
    }
    const k = C.map((v) => v / n),
      e1 = unitVec(cross([0, 1, 0], k)),
      e2 = cross(k, e1);
    this.disc = {
      x: w / 2 - (f * C[0]) / C[2],
      y: h / 2 + (f * C[1]) / C[2],
      r: f / Math.sqrt(n * n - 1) / (C[2] / n),
      e1,
      e2,
      k,
    };
  }
  /** the camera (view space, this world's radii) and the globe's disc on the screen, this frame (placeCamera) */
  private camPos: number[] = [0, 0, 3];
  private disc: {
    x: number;
    y: number;
    r: number;
    e1: number[];
    e2: number[];
    k: number[];
  } = { x: 0, y: 0, r: 1, e1: [1, 0, 0], e2: [0, 1, 0], k: [0, 0, 1] };

  /** The Moon's orbit in this world's own axes at `now`: its pole, the way from the Earth to the Moon, and where the
   *  Earth is (this world's radii). */
  private landerAxes(now: number): {
    pole: number[];
    u: number[];
    earth: number[];
  } {
    if (ON_MOON) {
      const b = unitOf({ lat: 0, lon: 0 }); // (the near side faces the Earth; the Moon's equator lies close to its orbit)
      return {
        pole: unitOf({ lat: 90, lon: 0 }),
        u: b.map((v) => -v),
        earth: b.map((v) => (v * MOON_DIST_KM) / MOON_R_KM),
      };
    }
    // where the Moon is three hours on, among the stars (the Earth turns under it meanwhile)
    const b = unitOf(sublunarPoint(now)),
      dt = 3 * 3_600_000,
      later = sublunarPoint(now + dt),
      a = unitOf({
        lat: later.lat,
        lon: later.lon + 360.98564736629 * (dt / 86_400_000),
      });
    return { pole: unitVec(cross(b, a)), u: [...b], earth: [0, 0, 0] };
  }

  /** A lander's flight now: its hour, the Moon's angle round its orbit, where it is (km, the plane of its flight), the
   *  Moon's centre there, and the plane into this world's own axes (radii). */
  private landerFlight(
    m: MissionInfo,
    axes: { pole: number[]; u: number[]; earth: number[] },
    serverNow: number,
  ): {
    h: number;
    moonAngle: number;
    here: { x: number; y: number };
    moonC: { x: number; y: number };
    toW: (p: { x: number; y: number }) => number[];
  } {
    const R = ON_MOON ? MOON_R_KM : EARTH_KM;
    const h = missionHours(m, serverNow);
    const tLoi = missionTimeAt(m, FLIGHT_H.loi);
    // +x: where the Moon is at lunar orbit insertion; +y: the way it goes round
    const ex = turn(axes.u, axes.pole, MOON_RAD_PER_MS * (tLoi - serverNow)),
      ey = cross(axes.pole, ex);
    const moonAngle = MOON_RAD_PER_MS * (serverNow - tLoi);
    return {
      h,
      moonAngle,
      here: flightPoint(h, moonAngle),
      moonC: {
        x: MOON_DIST_KM * Math.cos(moonAngle),
        y: MOON_DIST_KM * Math.sin(moonAngle),
      },
      toW: (p) => [0, 1, 2].map((i) => axes.earth[i] + (p.x * ex[i] + p.y * ey[i]) / R),
    };
  }

  /** A dashed line through view positions (this world's radii), broken where `place` hides a point. */
  private dashed(
    g: CanvasRenderingContext2D,
    dpr: number,
    place: (p: readonly number[]) => { x: number; y: number } | null,
    pts: readonly (readonly number[])[],
    colour: string,
  ): void {
    if (pts.length < 2) return;
    g.strokeStyle = colour;
    g.lineWidth = dpr;
    g.setLineDash([4 * dpr, 5 * dpr]);
    g.beginPath();
    let pen = false;
    for (const p of pts) {
      const q = place(p);
      if (!q) {
        pen = false;
        continue;
      }
      if (pen) g.lineTo(q.x * dpr, q.y * dpr);
      else g.moveTo(q.x * dpr, q.y * dpr);
      pen = true;
    }
    g.stroke();
    g.setLineDash([]);
  }

  /** The landers as drawn last (CSS px), to click; with where each is (km, the plane of its flight) for its card. */
  private landerHits: { x: number; y: number; r: number; key: string; m: MissionInfo; here: { x: number; y: number }; moonC: { x: number; y: number } }[] = [];
  /** the transfer ellipse (lunar.ts), once */
  private transfer: { x: number; y: number }[] | null = null;
  /** the rocket on its way, every heading (lander-flight.png, art/prototype/moon/rocket/rocket_sheet.py) */
  private readonly landerImg = Object.assign(new Image(), { src: versioned('/assets/lander-flight.png') });

  /** The lander drawn near a screen point (CSS px), if any. */
  private landerAt(x: number, y: number): string | null {
    for (const l of this.landerHits) if (Math.hypot(x - l.x, y - l.y) <= l.r + 4) return l.key;
    return null;
  }

  /**
   * The other world's disc into bodyCanvas (`rd` device px radius), lit by the sun (`sunV`, view space). Pixel by
   * pixel, so only when something shows: its size, the light (to a degree or so), its map arriving, or (from the Moon)
   * the Earth's turn by half a degree.
   */
  private paintBody(rd: number, sunV: readonly number[], now: number): void {
    const tex = this.bodyTex;
    const centreLon = ON_MOON ? (sublunarPoint(now).lon * Math.PI) / 180 : 0; // the Earth's side that faces the Moon
    const q = (v: number): number => Math.round(v * 50);
    const key = `${rd} ${q(sunV[0])} ${q(sunV[1])} ${q(sunV[2])} ${tex ? 1 : 0} ${Math.round((centreLon * 360) / Math.PI)}`;
    if (key === this.bodyKey) return;
    this.bodyKey = key;
    const bc = this.bodyCanvas;
    if (bc.width !== rd * 2) bc.width = bc.height = rd * 2;
    const bg = bc.getContext('2d')!;
    const img = bg.createImageData(rd * 2, rd * 2);
    for (let py = 0; py < rd * 2; py++)
      for (let px = 0; px < rd * 2; px++) {
        const nx = (px + 0.5 - rd) / rd,
          ny = -(py + 0.5 - rd) / rd,
          r2 = nx * nx + ny * ny;
        if (r2 > 1) continue;
        const nz = Math.sqrt(1 - r2);
        const lit = nx * sunV[0] + ny * sunV[1] + nz * sunV[2];
        const k = lit > 0 ? 0.22 + 0.78 * Math.min(1, lit * 1.4) : 0.22; // (the night side: earthshine, so it still shows)
        let cr = ON_MOON ? 70 : 150,
          cg = ON_MOON ? 110 : 148,
          cb = ON_MOON ? 200 : 142;
        if (tex) {
          const lon = Math.atan2(nx, nz) + centreLon,
            lat = Math.asin(ny);
          const u = ((((lon / (2 * Math.PI) + 0.5) % 1) + 1) % 1) * tex.w,
            v = (0.5 - lat / Math.PI) * tex.h;
          const t = (Math.min(tex.h - 1, Math.floor(v)) * tex.w + Math.min(tex.w - 1, Math.floor(u))) * 4;
          cr = tex.px[t];
          cg = tex.px[t + 1];
          cb = tex.px[t + 2];
        }
        const o = (py * rd * 2 + px) * 4;
        img.data[o] = cr * k;
        img.data[o + 1] = cg * k;
        img.data[o + 2] = cb * k;
        img.data[o + 3] = 255;
      }
    bg.putImageData(img, 0, 0);
  }

  /** Where placeSky puts what it places (one object, not one per star). */
  private readonly at = { x: 0, y: 0 };

  /** Where the picked star or planet was drawn (CSS px), or null when it is hidden. */
  private pickedAt(): { x: number; y: number; r: number } | null {
    const p = this.picked;
    if (p?.kind === 'sun') return this.sunAt;
    if (p?.kind === 'body') return this.bodyHit;
    if (p?.kind === 'lander') return this.landerHits.find((l) => l.key === p.key) ?? null;
    if (p?.kind === 'star' && this.stars) {
      const x = this.stars.sx[p.i];
      return Number.isNaN(x) ? null : { x, y: this.stars.sy[p.i], r: this.stars.r[p.i] };
    }
    if (p?.kind === 'planet' && this.planets) {
      const k = this.planets.list.findIndex((q) => q.id === p.id);
      const x = this.planets.sx[k];
      return k < 0 || Number.isNaN(x) ? null : { x, y: this.planets.sy[k], r: planetRadius(this.planets.list[k].mag) };
    }
    return null;
  }

  /** A ring round the picked star or planet, and its card beside it (to the left near the right edge); both gone
   *  while it is behind the globe or off the screen. */
  private placeCard(g: CanvasRenderingContext2D, dpr: number, w: number, h: number): void {
    const at = this.pickedAt();
    if (!at) {
      this.card.style.display = 'none';
      return;
    }
    g.strokeStyle = 'rgba(255,255,255,0.7)';
    g.lineWidth = dpr;
    g.beginPath();
    g.arc(at.x * dpr, at.y * dpr, (at.r + 5) * dpr, 0, Math.PI * 2);
    g.stroke();
    const card = this.card;
    card.style.display = 'block';
    const cw = card.offsetWidth,
      ch = card.offsetHeight;
    let x = at.x + at.r + 12;
    if (x + cw > w - 8) x = at.x - at.r - 12 - cw;
    const y = Math.max(8, Math.min(h - ch - 8, at.y - 14));
    card.style.transform = `translate(${Math.round(Math.max(8, x))}px, ${Math.round(y)}px)`;
  }

  /** The brightest star or planet within a few pixels of a screen point (CSS px), or null. */
  private skyPickAt(x: number, y: number, touch: boolean): SkyPick | null {
    const radius = touch ? PICK_PX_TOUCH : PICK_PX;
    let best: SkyPick | null = null,
      bestMag = Infinity;
    const st = this.stars;
    if (st) {
      const i = brightestNear(st.sx, st.sy, st.mag, x, y, radius);
      if (i >= 0) {
        best = { kind: 'star', i };
        bestMag = st.mag[i];
      }
    }
    const pl = this.planets;
    if (pl) {
      const mags = pl.list.map((p) => p.mag);
      const k = brightestNear(pl.sx, pl.sy, mags, x, y, radius + 2);
      if (k >= 0 && mags[k] < bestMag) best = { kind: 'planet', id: pl.list[k].id };
    }
    // the sun outshines anything near it: on its disc or within the pick distance of it
    const s = this.sunAt;
    if (s && Math.hypot(x - s.x, y - s.y) <= s.r + radius) best = { kind: 'sun' };
    return best;
  }

  /** The world a planet is, when the server has it and this page isn't it (the Earth from Mars, Mars from the Earth). */
  private worldOf(id: PlanetId | WorldId): WorldId | null {
    const w = this.host.worlds().find((x) => x === id);
    return w && w !== PAGE_WORLD ? w : null;
  }

  /** Pick a star or planet (or nothing) and show its card. */
  private select(p: SkyPick | null): void {
    this.picked = p;
    this.fillCard();
    if (!p) this.card.style.display = 'none';
    this.invalidate();
  }

  /** What the card says about the picked star (from the catalogue, stars-info.json) or planet. */
  private fillCard(): void {
    const p = this.picked,
      card = this.card;
    card.replaceChildren();
    if (!p) return;
    const line = (text: string, dim = false): HTMLDivElement => {
      const d = document.createElement('div');
      d.textContent = text;
      if (dim) d.style.color = '#8f96a8';
      card.append(d);
      return d;
    };
    const title = (text: string, colour: string): void => {
      const d = line(text);
      Object.assign(d.style, { color: '#fff', fontWeight: 'bold' });
      const dot = document.createElement('span');
      Object.assign(dot.style, { display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: colour, marginRight: '6px' });
      d.prepend(dot);
    };
    if (p.kind === 'lander') {
      const l = this.landerHits.find((x) => x.key === p.key);
      if (!l) return;
      const m = l.m,
        serverNow = Date.now() + (this.host.missions?.()?.offset ?? 0),
        f = missionFlight(m, serverNow);
      const end = m.cx === null ? arrivesAt(m) : m.landAt; // (one with no plot yet: to the Moon)
      const pct = Math.max(0, Math.min(100, ((serverNow - m.launchAt) / Math.max(1, end - m.launchAt)) * 100));
      const km = (n: number): string => `${Math.round(n).toLocaleString('en-US')} km`;
      title(`${m.cityName}’s lander${m.n > 1 ? ` ${m.n}` : ''}`, '#ffe2a8');
      line(`${PHASE_NAMES[f.phase]} · ${pct < 10 ? pct.toFixed(1) : Math.floor(pct)}% of the way`);
      line(`${f.kmS.toFixed(2)} km/s (${Math.round(f.kmS * 3600).toLocaleString('en-US')} km/h)`);
      line(`${km(Math.hypot(l.here.x, l.here.y) - EARTH_KM)} up from the Earth`);
      line(`${km(Math.max(0, Math.hypot(l.here.x - l.moonC.x, l.here.y - l.moonC.y) - MOON_R_KM))} to the Moon`);
      const when = (t: number): string =>
        new Date(t - serverNow + Date.now()).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
      if (awaitingSite(m, serverNow)) {
        line('circling the Moon till its mayor picks a plot to land on');
        line(`mayor ${m.mayor}`, true);
      } else if (m.cx === null) {
        line(`at the Moon in ${fmtDuration(arrivesAt(m) - serverNow)}`);
        line(`arrives ${when(arrivesAt(m))} · mayor ${m.mayor}`, true);
      } else {
        line(`touchdown in ${fmtDuration(m.landAt - serverNow)}`);
        line(`lands ${when(m.landAt)} · mayor ${m.mayor}`, true);
      }
      return;
    }
    if (p.kind === 'body') {
      const b = this.bodyHit;
      if (!b || PAGE_WORLD === 'mars') return;
      const s = nearbyWorldSeenFrom(PAGE_WORLD, sunNow()),
        moon = b.world === 'moon';
      title(moon ? 'Moon' : 'Earth', moon ? '#d8d4c8' : '#9cc8ff');
      line(`${moon ? 'the Earth’s moon' : 'planet'}, magnitude ${signed(s.mag, 1)}`);
      line(`${(Math.round(s.km / 100) * 100).toLocaleString('en-US')} km away`);
      line(`${Math.round(s.lit * 100)}% lit`);
      line(raDecText(s.dir), true);
      if (this.worldOf(b.world)) line(`click again to go to the ${moon ? 'Moon' : 'Earth'}`, true);
      return;
    }
    if (p.kind === 'sun') {
      const s = sunSeenFrom(PAGE_WORLD, sunNow()),
        km = s.dist * AU_KM;
      title('Sun', '#fff4d6');
      line(`star, magnitude ${signed(s.mag, 1)}`);
      line('G2V: yellow main-sequence star');
      line(`${s.dist.toFixed(3)} AU away: ${roughly(km / 1e6)} million km`);
      line(`${((2 * Math.atan(SUN_RADIUS_KM / km) * 180) / Math.PI).toFixed(2)}° across`);
      line(raDecText(s.dir), true);
      return;
    }
    if (p.kind === 'planet') {
      const pl = this.planets?.list.find((q) => q.id === p.id);
      if (!pl) return;
      title(pl.name, pl.colour);
      line(`planet, magnitude ${signed(pl.mag, 1)}`);
      const km = pl.dist * AU_KM;
      line(`${pl.dist.toFixed(pl.dist < 2 ? 3 : 2)} AU away: ${km < 1e9 ? `${roughly(km / 1e6)} million` : `${roughly(km / 1e9)} billion`} km`);
      const lit = Math.round(((1 + Math.cos((pl.phase * Math.PI) / 180)) / 2) * 100);
      if (lit < 99) line(`${lit}% lit`);
      line(raDecText(pl.dir), true);
      if (this.worldOf(pl.id)) line(`click again to go to ${pl.id === 'earth' ? 'the Earth' : pl.name}`, true);
      return;
    }
    const st = this.stars;
    if (!st) return;
    const i = p.i,
      mag = st.mag[i],
      colour = `rgb(${starRgb(Number.isNaN(st.bv[i]) ? 0.6 : st.bv[i]).join(',')})`;
    const info = this.starInfo?.stars[i];
    if (!info) {
      title('A star', colour);
      line(`magnitude ${signed(mag, 2)}`);
      line('…', true);
      if (!this.starInfoAsked) this.loadStarInfo();
      return;
    }
    const [hr, bayer, flam, con, sp, plx, name] = info;
    const [conName, gen] = this.starInfo!.cons[con] ?? [con, con];
    const ids = [bayer ? `${bayer} ${gen}` : '', flam ? `${flam} ${gen}` : '', `HR ${hr}`].filter(Boolean);
    title(name || ids.shift()!, colour);
    if (ids.length) line(ids.join(' · '));
    line(`star in ${conName}, magnitude ${signed(mag, 2)}`);
    if (sp) {
      const d = describeSpectrum(sp);
      line(d.colour || d.kind ? `${sp}: ${[d.colour, d.kind || 'star'].filter(Boolean).join(' ')}` : sp);
    }
    if (plx >= MIN_PARALLAX) line(`about ${roughly(LY_PER_PC / plx)} light years away`);
    else if (plx > 0) line(`more than ${roughly(LY_PER_PC / MIN_PARALLAX)} light years away`);
    line(raDecText([st.dir[i * 3], st.dir[i * 3 + 1], st.dir[i * 3 + 2]]), true);
  }

  /**
   * The star catalogue, once: a direction, magnitude, size and colour for each star (brighter: bigger and whiter-hot).
   * The colours are rounded (B-V to a tenth, the alpha to a tenth) into a few dozen buckets, one fill each.
   */
  private loadStars(): void {
    this.starsAsked = true;
    void fetch(versioned('/assets/stars.json'))
      .then((r) => r.json() as Promise<{ stars: [number, number, number, number | null][] }>)
      .then(({ stars }) => {
        const n = stars.length,
          dir = new Float32Array(n * 3),
          mag = new Float32Array(n),
          bv = new Float32Array(n),
          r = new Float32Array(n),
          bucket = new Uint16Array(n),
          styles: string[] = [],
          seen = new Map<string, number>();
        stars.forEach(([ra, dec, m, b], i) => {
          dir.set(skyUnit(ra, dec), i * 3);
          mag[i] = m;
          bv[i] = b ?? NaN;
          r[i] = Math.max(0.5, Math.min(2.8, 0.5 + (6 - m) * 0.33)); // (radius, CSS px: magnitude 6 to Sirius)
          const a = Math.round(Math.max(0.3, Math.min(1, 0.3 + (6 - m) * 0.14)) * 10) / 10;
          const style = `rgba(${starRgb(Math.round((b ?? 0.6) * 10) / 10).join(',')},${a})`;
          let k = seen.get(style);
          if (k === undefined) seen.set(style, (k = styles.push(style) - 1));
          bucket[i] = k;
        });
        const order = new Uint32Array(n).map((_, i) => i).sort((p, q) => bucket[p] - bucket[q] || p - q);
        const sx = new Float32Array(n).fill(NaN);
        this.stars = { dir, mag, bv, r, bucket, styles, order, sx, sy: sx.slice() };
        this.invalidate();
      })
      .catch(() => {
        /* no stars: the sky stays dark */
      });
  }

  /** The stars' names and details (stars-info.json), the first time one is clicked. */
  private loadStarInfo(): void {
    this.starInfoAsked = true;
    void fetch(versioned('/assets/stars-info.json'))
      .then((r) => r.json() as Promise<StarInfo>)
      .then((info) => {
        this.starInfo = info;
        if (this.picked?.kind === 'star') {
          this.fillCard();
          this.invalidate();
        }
      })
      .catch(() => {
        this.starInfoAsked = false; // (asked again on the next click)
      });
  }

  /** The other world's whole map (its top level image, /map/<world>/top.png), once, to draw it in the sky. */
  private loadBodyTex(world: WorldId): void {
    this.bodyTexAsked = true;
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0);
      this.bodyTex = { w: c.width, h: c.height, px: g.getImageData(0, 0, c.width, c.height).data };
      this.invalidate();
    };
    img.src = `${mapBase(world)}/top.png`;
  }

  /** World -> view as rows (x right, y up, z towards us): turn by longitude about y, then by latitude about x. The
   *  same nine numbers read column-major are view -> world, for the shader. */
  private viewMatrix(): number[] {
    const cl = Math.cos(this.lon),
      sl = Math.sin(this.lon),
      ca = Math.cos(-this.lat),
      sa = Math.sin(-this.lat);
    return [cl, 0, -sl, sl * sa, ca, cl * sa, sl * ca, -sa, cl * ca];
  }

  /** The layer over the globe (sized, cleared once a frame, by drawSky): the landers, then the other players. */
  private marksLayer(W: number, H: number, clear = false): CanvasRenderingContext2D {
    const c = this.marks;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const g = c.getContext('2d')!;
    if (clear) g.clearRect(0, 0, W, H);
    return g;
  }

  /** Other players: a dot where each points (or looks, without a cursor) and their name, on the near side only. */
  private drawMarks(W: number, H: number, dpr: number): void {
    const g = this.marksLayer(W, H);
    const now = performance.now();
    const marks = this.presence?.markers(now) ?? [];
    if (!marks.length) return;
    g.font = `${Math.round(11 * dpr)}px ui-monospace, Menlo, Consolas, monospace`;
    g.textBaseline = 'middle';
    for (const m of marks) {
      const s = this.project(m.hasCursor && m.cx !== undefined ? m.cx + 0.5 : m.x, m.hasCursor && m.cy !== undefined ? m.cy + 0.5 : m.y);
      if (!s) continue;
      const x = (this.disc.x + s.x * this.disc.r) * dpr,
        y = (this.disc.y - s.y * this.disc.r) * dpr;
      g.globalAlpha = Math.min(1, s.z / 0.15); // fading out towards the edge, round the back
      const r = 3.5 * dpr,
        colour = m.p.color || '#ffffff';
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.beginPath();
      g.arc(x, y, r + 1.5 * dpr, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = colour;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      // the name in a small dark chip, as on the flat map
      const label = presenceLabel(m.p),
        pad = 5 * dpr,
        ch = 16 * dpr;
      const cw = g.measureText(label).width + pad * 2,
        cx = x + 8 * dpr,
        cy = y - 19 * dpr;
      g.fillStyle = 'rgba(8,10,16,0.78)';
      g.beginPath();
      g.roundRect(cx, cy, cw, ch, 3 * dpr);
      g.fill();
      g.fillStyle = colour;
      g.fillText(label, cx + pad, cy + ch / 2 + 0.5);
    }
    g.globalAlpha = 1;
    if (this.presence?.animating(now)) this.invalidate();
  }

  /** Where tile (tx, ty) is in the view: x right and y up from the centre in globe radii, z towards us; null round
   *  the back. (The inverse of pick.) */
  private project(tx: number, ty: number): { x: number; y: number; z: number } | null {
    const lon = (tx / WORLD_W) * 2 * Math.PI - Math.PI,
      lat = (0.5 - ty / WORLD_H) * Math.PI;
    const nx = Math.cos(lat) * Math.sin(lon),
      ny = Math.sin(lat),
      nz = Math.cos(lat) * Math.cos(lon);
    const cl = Math.cos(this.lon),
      sl = Math.sin(this.lon),
      ca = Math.cos(-this.lat),
      sa = Math.sin(-this.lat);
    const vx = nx * cl - nz * sl,
      z1 = nx * sl + nz * cl;
    const vy = ny * ca + z1 * sa,
      vz = -ny * sa + z1 * ca;
    // onto the disc as drawn (its axes: on the middle of the view, the view's own)
    const { e1, e2, k } = this.disc;
    const z = vx * k[0] + vy * k[1] + vz * k[2];
    return z > 0.02
      ? {
          x: vx * e1[0] + vy * e1[1] + vz * e1[2],
          y: vx * e2[0] + vy * e2[1] + vz * e2[2],
          z,
        }
      : null;
  }

  /** The tile under a screen point (CSS px), or null off the globe. */
  private pick(cx: number, cy: number): { tx: number; ty: number } | null {
    const d = this.disc;
    const qx = (cx - d.x) / d.r,
      qy = (cy - d.y) / d.r;
    const r2 = qx * qx + qy * qy;
    if (r2 > 1 || !(d.r > 0)) return null;
    const qz = Math.sqrt(1 - r2);
    const vx = qx * d.e1[0] - qy * d.e2[0] + qz * d.k[0],
      vy = qx * d.e1[1] - qy * d.e2[1] + qz * d.k[1],
      vz = qx * d.e1[2] - qy * d.e2[2] + qz * d.k[2];
    // same rotation as the shader
    const cl = Math.cos(this.lon),
      sl = Math.sin(this.lon),
      ca = Math.cos(-this.lat),
      sa = Math.sin(-this.lat);
    const y1 = vy * ca - vz * sa,
      z1 = vy * sa + vz * ca;
    const nx = vx * cl + z1 * sl,
      ny = y1,
      nz = -vx * sl + z1 * cl;
    const lat = Math.asin(Math.max(-1, Math.min(1, ny))),
      lon = Math.atan2(nx, nz);
    return { tx: ((lon + Math.PI) / (2 * Math.PI)) * WORLD_W, ty: (0.5 - lat / Math.PI) * WORLD_H };
  }

  /** Flat-map zoom with the same scale as the globe's centre (tiles per CSS px at the equator of the view). */
  /** The flat map's zoom where zooming in on the globe hands over to it (zooming out past it comes back). */
  handoverZoom(): number {
    const { w, h } = this.host.cssSize();
    return (Math.min(w, h) * HANDOVER_RADIUS * 2 * Math.PI) / WORLD_W / TILE_PX;
  }
  private flatZoom(): number {
    return (this.radius * 2 * Math.PI) / WORLD_W / TILE_PX;
  }

  private zoomBy(f: number): void {
    if (this.follow) {
      this.followDist = Math.max(0.01, Math.min(400, this.followDist / f));
      this.invalidate();
      return;
    }
    const { w, h } = this.host.cssSize();
    const side = Math.min(w, h);
    this.radius = Math.max(side * MIN_RADIUS, this.radius * f);
    if (this.radius > side * HANDOVER_RADIUS) {
      if (this.host.flatLocked?.()) {
        this.radius = side * HANDOVER_RADIUS; // (as close as it comes)
        this.invalidate();
        return;
      }
      const c = this.pick(w / 2, h / 2)!;
      this.host.showFlat(c.tx, c.ty, this.flatZoom());
      return;
    }
    this.invalidate();
  }

  private bindInput(): void {
    const c = this.canvas;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    c.addEventListener('pointerdown', (e) => {
      this.spinning = false;
      c.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      c.style.cursor = 'grabbing';
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        this.hover = { x: e.clientX, y: e.clientY };
        this.onView?.();
      }
      const p = pointers.get(e.pointerId);
      if (!p) return;
      if (pointers.size === 2) {
        p.x = e.clientX;
        p.y = e.clientY;
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) this.zoomBy(d / pinch);
        pinch = d;
        return;
      }
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      const side = Math.min(this.host.cssSize().w, this.host.cssSize().h);
      if (this.follow) {
        // following a lander: the view swings round it
        this.followYaw -= dx / (side * 0.3);
        this.followPitch = Math.max(-1.4, Math.min(1.4, this.followPitch + dy / (side * 0.3)));
        this.invalidate();
        return;
      }
      // (zoomed far out, a drag turns it as it does at the old furthest zoom, not wildly faster)
      const r = Math.max(this.radius, side * 0.2);
      this.lon -= dx / r;
      this.lat = Math.max(-1.45, Math.min(1.45, this.lat + dy / r));
      this.invalidate();
    });
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (!pointers.size) c.style.cursor = 'grab';
    };
    c.addEventListener('pointerleave', () => {
      this.hover = null;
      this.onView?.();
    });
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.spinning = false;
        this.zoomBy(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    // the sun, the other world in the sky, a star or a planet: a click (or tap) shows what it is, a click anywhere else
    // puts that away; a world this server has, clicked again while its card shows, is gone to (its page); the pointer
    // shows what can be clicked
    let downAt: { x: number; y: number } | null = null,
      touch = false;
    const onBody = (x: number, y: number): WorldId | null => {
      const b = this.bodyHit;
      if (!b || Math.hypot(x - b.x, y - b.y) > b.r + 4) return null;
      return Math.hypot(x - this.disc.x, y - this.disc.y) > this.disc.r ? b.world : null; // (not where the globe covers it)
    };
    c.addEventListener('pointerdown', (e) => {
      downAt = { x: e.clientX, y: e.clientY };
      touch = e.pointerType !== 'mouse';
    });
    c.addEventListener('pointermove', (e) => {
      if (!pointers.size)
        c.style.cursor =
          this.landerAt(e.clientX, e.clientY) || onBody(e.clientX, e.clientY) || this.skyPickAt(e.clientX, e.clientY, false) ? 'pointer' : 'grab';
    });
    c.addEventListener('click', (e) => {
      const moved = downAt ? Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) : 0;
      if (moved >= 6) return; // (a drag)
      const lander = this.landerAt(e.clientX, e.clientY);
      if (lander) return this.select({ kind: 'lander', key: lander });
      const body = onBody(e.clientX, e.clientY);
      const p: SkyPick | null = body ? { kind: 'body' } : this.skyPickAt(e.clientX, e.clientY, touch);
      const q = this.picked;
      const again =
        p?.kind === 'body' && q?.kind === 'body'
          ? this.worldOf(body!)
          : p?.kind === 'planet' && q?.kind === 'planet' && q.id === p.id
            ? this.worldOf(p.id)
            : null;
      if (again) location.href = worldUrl(again);
      else this.select(p);
    });
    c.addEventListener('dblclick', (e) => {
      // a lander: the camera follows it
      const lander = this.landerAt(e.clientX, e.clientY);
      if (lander) {
        this.followLander(lander);
        this.select({ kind: 'lander', key: lander });
        return;
      }
      // following one: a double-click elsewhere lets go (back round the globe)
      if (this.follow) return this.followLander(null);
      const t = this.pick(e.clientX, e.clientY);
      if (t && !this.host.flatLocked?.()) this.host.showFlat(t.tx, t.ty, Math.max(this.flatZoom() * 4, 0.06));
    });
  }
}
