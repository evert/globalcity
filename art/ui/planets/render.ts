// Drawing a body one pixel at a time: each pixel's place on the globe and its light are worked out once per size and
// light (Geo), the map is baked once per size (Baked), and a frame only turns the map under the pixels and picks each
// one's colour from a short dark-to-light list of colours with a 4x4 ordered dither (the shipyard's Earth).
import { bayer, word } from './noise';

export type V3 = [number, number, number];

/** One layer of a body's map, W x H, equirectangular, 180°W at the left, north at the top. */
export interface Layer {
  /** which colour list (Body.ramps); 255 = none (clear sky in a cloud layer) */
  mat: Uint8Array;
  /** how light within that list, about 0.5 .. 1.2 */
  alb: Float32Array;
  /** slopes of the ground, east and north (radius per radian) */
  gx?: Float32Array;
  gy?: Float32Array;
  /** lights on the night side: 0 none, else 1 + an index into Body.glow */
  glow?: Uint8Array;
}
export interface Baked {
  W: number;
  H: number;
  ground: Layer;
  clouds?: Layer;
}
export interface Ring {
  inner: number;
  outer: number;
  /** opacity and brightness at a distance from the centre (body radii) */
  at: (rho: number) => [number, number];
  ramp: string[];
}
export interface Shape {
  /** semi-axes, the longest 1: x toward lon 90°E, y the axis, z toward lon 0 */
  abc: V3;
  /** bumps (+) and dents (-): a direction, how high, and how wide (cos of its angular radius) */
  lumps: [number, number, number, number, number][];
}
export interface Src {
  /** an image, smoothed to W x H */
  img(name: string, W: number, H: number): ImageData;
}
export interface Body {
  id: string;
  name: string;
  ramps: string[][];
  bake: (W: number, H: number, src: Src) => Baked;
  /** the axis tipped toward the viewer, and turned in the picture (rad) */
  tilt?: number;
  roll?: number;
  /** seconds a turn (negative: backwards); the clouds' own */
  period: number;
  cloudPeriod?: number;
  /** light = clamp((n·L + amb) * gain) */
  gain: number;
  amb: number;
  emissive?: boolean;
  /** night lights' colours */
  glow?: string[];
  /** the air round the limb: colours dim and lit, thickness (radii) */
  air?: { ramp: string[]; w: number; all?: boolean };
  ring?: Ring;
  shape?: Shape;
  /** the sun's glint on this material */
  glint?: { mat: number; ramp: string[] };
  /** has a layer the Clouds switch hides */
  cloudy?: boolean;
}

const words = (r: string[]): Uint32Array => Uint32Array.from(r.map(word));

/** Pick from tones (dark to light) by v (0..1) with the dither threshold b. */
function pick(t: Uint32Array, v: number, b: number): number {
  const n = t.length - 1;
  const f = (v <= 0 ? 0 : v >= 0.9999 ? 0.9999 : v) * n;
  const i = f | 0;
  return f - i > b && i < n ? t[i + 1] : t[i];
}

/** From the picture's frame (x right, y down, z to the viewer) to the globe's (y its axis, north at -y). */
function frames(tilt: number, roll: number) {
  const ct = Math.cos(tilt),
    st = Math.sin(tilt),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  const fwd = (x: number, y: number, z: number): V3 => {
    const rx = x * cr + y * sr,
      ry = -x * sr + y * cr;
    return [rx, ry * ct - z * st, ry * st + z * ct];
  };
  const inv = (x: number, y: number, z: number): V3 => {
    const ry = y * ct + z * st,
      rz = -y * st + z * ct;
    return [x * cr - ry * sr, x * sr + ry * cr, rz];
  };
  return { fwd, inv };
}

/** What a body needs per size and light. */
export interface Geo {
  w: number;
  h: number;
  /** the pixels on the ball: where, its column on the map before the spin (rad), its row's offset, the light */
  n: number;
  pix: Int32Array;
  lon0: Float32Array;
  row: Int32Array;
  l0: Float32Array;
  eL: Float32Array;
  nL: Float32Array;
  spec: Float32Array;
  bay: Float32Array;
  /** how much the slopes count: none deep in the night */
  bf: Float32Array;
  /** what is drawn over it: air, rings */
  over: Int32Array;
  overC: Uint32Array;
  ramps: Uint32Array[];
  glow: Uint32Array;
  glint: Uint32Array | null;
}

export function makeGeo(b: Body, r: number, L: V3, W: number, H: number): Geo {
  const { fwd, inv } = frames(b.tilt ?? 0, b.roll ?? 0);
  const Lt = fwd(...L);
  const V = fwd(0, 0, 1);
  // the picture's size: the ball and its air, the rings
  const aw = b.air ? Math.max(b.air.w, 2.2 / r) : 0;
  let ex = 1 + aw,
    ey = 1 + aw;
  if (b.ring)
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2;
      const p = inv(b.ring.outer * Math.sin(a), 0, b.ring.outer * Math.cos(a));
      ex = Math.max(ex, Math.abs(p[0]));
      ey = Math.max(ey, Math.abs(p[1]));
    }
  const hw = Math.ceil(r * ex) + 1,
    hh = Math.ceil(r * ey) + 1;
  const w = hw * 2,
    h = hh * 2;
  const cx = hw,
    cy = hh;
  const N = Math.ceil(Math.PI * (r + 1) * (r + 1)) + 8;
  const pix = new Int32Array(N),
    lon0 = new Float32Array(N),
    row = new Int32Array(N),
    l0 = new Float32Array(N),
    eL = new Float32Array(N),
    nL = new Float32Array(N),
    spec = new Float32Array(N),
    bay = new Float32Array(N),
    bf = new Float32Array(N);
  const over: number[] = [],
    overC: number[] = [];
  const overAt = new Map<number, number>();
  const airR = b.air ? words(b.air.ramp) : null;
  const ringR = b.ring ? words(b.ring.ramp) : null;
  let n = 0;
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const sx = (px + 0.5 - cx) / r,
        sy = (py + 0.5 - cy) / r;
      const q = sx * sx + sy * sy;
      const i = py * w + px;
      let front = -Infinity;
      if (q <= 1 && n < N) {
        const sz = Math.sqrt(1 - q);
        front = sz;
        const [tx, ty, tz] = fwd(sx, sy, sz);
        const lat = Math.asin(Math.max(-1, Math.min(1, -ty))),
          lo = Math.atan2(tx, tz);
        const cl = Math.cos(lat),
          sl = Math.sin(lat),
          co = Math.cos(lo),
          so = Math.sin(lo);
        let l = tx * Lt[0] + ty * Lt[1] + tz * Lt[2];
        if (b.emissive) l = 0.42 + 0.58 * Math.sqrt(sz);
        // the rings' shadow
        if (b.ring && !b.emissive && Math.abs(Lt[1]) > 1e-4) {
          const s = -ty / Lt[1];
          if (s > 0) {
            const rho = Math.hypot(tx + s * Lt[0], tz + s * Lt[2]);
            if (rho > b.ring.inner && rho < b.ring.outer) {
              const op = b.ring.at(rho)[0];
              if (op > 0.6) l = Math.min(l, l * (1 - 0.9 * op) - 0.12 * op);
            }
          }
        }
        pix[n] = i;
        lon0[n] = lo;
        row[n] = Math.min(H - 1, Math.max(0, Math.floor((0.5 - lat / Math.PI) * H))) * W;
        l0[n] = l;
        eL[n] = b.emissive ? 0 : co * Lt[0] - so * Lt[2];
        nL[n] = b.emissive ? 0 : -sl * so * Lt[0] - cl * Lt[1] - sl * co * Lt[2];
        spec[n] = 2 * (tx * Lt[0] + ty * Lt[1] + tz * Lt[2]) * sz - L[2];
        bay[n] = bayer(px, py);
        bf[n] = Math.max(0, Math.min(1, (l + 0.3) / 0.3));
        n++;
      } else if (airR && q > 1) {
        const d = Math.sqrt(q);
        const k = (d - 1) / aw;
        if (k < 1) {
          const ll = b.air!.all ? 1 : (sx / d) * L[0] + (sy / d) * L[1];
          if (ll > -0.2 && !(k > 0.45 && bayer(px, py) > 0.5)) {
            overAt.set(i, over.length);
            over.push(i);
            overC.push(k > 0.45 ? airR[0] : airR[ll > 0.25 ? airR.length - 1 : 0]);
          }
        }
      }
      // the rings, where in front of the ball or beside it
      if (b.ring && Math.abs(V[1]) > 1e-4) {
        const O = fwd(sx, sy, 0);
        const s = -O[1] / V[1];
        const Px = O[0] + s * V[0],
          Pz = O[2] + s * V[2];
        const rho = Math.hypot(Px, Pz);
        if (rho > b.ring.inner && rho < b.ring.outer && s > front) {
          const [op, br] = b.ring.at(rho);
          if (op > bayer(px + 2, py + 1)) {
            const d = -(Px * Lt[0] + Pz * Lt[2]);
            const shadow = d > 0 && (Px + d * Lt[0]) ** 2 + (d * Lt[1]) ** 2 + (Pz + d * Lt[2]) ** 2 < 1;
            const lit = Math.sign(Lt[1]) === Math.sign(V[1]) ? 1 : 0.45;
            const v = shadow ? 0.04 : br * lit * Math.min(1, 0.55 + Math.abs(Lt[1]) * 2);
            const c = pick(ringR!, v, bayer(px, py));
            const j = overAt.get(i);
            if (j !== undefined) overC[j] = c;
            else {
              over.push(i);
              overC.push(c);
            }
          }
        }
      }
    }
  return {
    w,
    h,
    n,
    pix,
    lon0,
    row,
    l0,
    eL,
    nL,
    spec,
    bay,
    bf,
    over: Int32Array.from(over),
    overC: Uint32Array.from(overC),
    ramps: b.ramps.map(words),
    glow: words(b.glow ?? ['#000000']),
    glint: b.glint ? words(b.glint.ramp) : null,
  };
}

const TAU = Math.PI * 2;

/** A frame of a round body into buf (w x h words). */
export function drawBall(b: Body, g: Geo, k: Baked, buf: Uint32Array, spin: number, cspin: number, clouds: boolean): void {
  buf.fill(0);
  const { W } = k;
  const G = k.ground,
    Cl = clouds ? k.clouds : undefined;
  const { mat, alb, gx, gy, glow } = G;
  const gain = b.gain,
    amb = b.amb;
  const glintMat = b.glint ? b.glint.mat : -1;
  for (let j = 0; j < g.n; j++) {
    let u = (g.lon0[j] + spin) / TAU + 0.5;
    u -= Math.floor(u);
    const t = g.row[j] + ((u * W) | 0);
    let m = mat[t],
      a = alb[t],
      l = g.l0[j],
      sky = false;
    if (Cl) {
      let u2 = (g.lon0[j] + cspin) / TAU + 0.5;
      u2 -= Math.floor(u2);
      const t2 = g.row[j] + ((u2 * W) | 0);
      const cm = Cl.mat[t2];
      if (cm !== 255) {
        sky = true;
        m = cm;
        a = Cl.alb[t2];
      } else if (gx) l -= (gx[t] * g.eL[j] + gy![t] * g.nL[j]) * g.bf[j];
    } else if (gx) l -= (gx[t] * g.eL[j] + gy![t] * g.nL[j]) * g.bf[j];
    const v = (l + amb) * gain;
    const bb = g.bay[j];
    if (v <= 0) {
      if (glow && glow[t] && !sky) buf[g.pix[j]] = g.glow[glow[t] - 1];
      else buf[g.pix[j]] = g.ramps[m][0];
      continue;
    }
    if (m === glintMat && g.spec[j] > 0.93) {
      buf[g.pix[j]] = pick(g.glint!, (g.spec[j] - 0.93) / 0.07, bb);
      continue;
    }
    buf[g.pix[j]] = pick(g.ramps[m], Math.min(1, v) * a, bb);
  }
  for (let j = 0; j < g.over.length; j++) buf[g.over[j]] = g.overC[j];
}

// ---- lumpy bodies: a ray per pixel against the shape ------------------------------------------------------------------

export interface LumpGeo {
  w: number;
  h: number;
  r: number;
  ramps: Uint32Array[];
  depth: Float32Array;
  hit: Float32Array;
}

export function makeLumpGeo(b: Body, r: number): LumpGeo {
  const s = b.shape!;
  let up = 0;
  for (const l of s.lumps) up = Math.max(up, l[3]);
  const R = 1 + up;
  const hw = Math.ceil(r * R) + 2;
  return {
    w: hw * 2,
    h: hw * 2,
    r,
    ramps: b.ramps.map(words),
    depth: new Float32Array(hw * hw * 4),
    hit: new Float32Array(hw * hw * 4 * 3),
  };
}

function lumpF(s: Shape, x: number, y: number, z: number): number {
  const d = Math.sqrt(x * x + y * y + z * z) || 1e-9;
  const ux = x / d,
    uy = y / d,
    uz = z / d;
  // the ellipsoid's radius that way
  const ex = ux / s.abc[0],
    ey = uy / s.abc[1],
    ez = uz / s.abc[2];
  const e = 1 / Math.sqrt(ex * ex + ey * ey + ez * ez);
  let k = 1;
  const ls = s.lumps;
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i];
    const c = ux * l[0] + uy * l[1] + uz * l[2];
    if (c > l[4]) {
      const t = (c - l[4]) / (1 - l[4]);
      k += l[3] * t * t * (3 - 2 * t);
    }
  }
  return d - e * k;
}

/** Where a ray meets the ellipsoid scaled by k: [in, out], or null. */
function ellipsoidHit(abc: V3, O: V3, D: V3, k: number): [number, number] | null {
  let A = 0,
    B = 0,
    Cc = -k * k;
  for (let i = 0; i < 3; i++) {
    const o = O[i] / abc[i],
      d = D[i] / abc[i];
    A += d * d;
    B += 2 * o * d;
    Cc += o * o;
  }
  const disc = B * B - 4 * A * Cc;
  if (disc < 0) return null;
  const r = Math.sqrt(disc);
  return [(-B - r) / (2 * A), (-B + r) / (2 * A)];
}

export function drawLumpy(b: Body, g: LumpGeo, k: Baked, buf: Uint32Array, spin: number, L: V3): void {
  buf.fill(0);
  const s = b.shape!;
  const { fwd, inv } = frames(b.tilt ?? 0, b.roll ?? 0);
  const cs = Math.cos(spin),
    ss = Math.sin(spin);
  // picture -> body: the globe's frame, then the spin
  const toBody = (x: number, y: number, z: number): V3 => {
    const [tx, ty, tz] = fwd(x, y, z);
    return [tx * cs + tz * ss, ty, -tx * ss + tz * cs];
  };
  const toPic = (x: number, y: number, z: number): V3 => {
    const tx = x * cs - z * ss,
      tz = x * ss + z * cs;
    return inv(tx, y, tz);
  };
  const { w, h, r } = g;
  const cx = w / 2,
    cy = h / 2;
  let up = 0,
    down = 0;
  for (const l of s.lumps) {
    up = Math.max(up, l[3]);
    down += Math.min(0, l[3]);
  }
  const RB = 1 + up;
  const D = toBody(0, 0, -1);
  const { W, H } = k;
  const { mat, alb } = k.ground;
  g.depth.fill(-9);
  // the hits: between the shape's outer and inner ellipsoids
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const sx = (px + 0.5 - cx) / r,
        sy = (py + 0.5 - cy) / r;
      const q = sx * sx + sy * sy;
      if (q >= RB * RB) continue;
      const O = toBody(sx, sy, 2);
      const outer = ellipsoidHit(s.abc, O, D, RB + 0.01);
      if (!outer) continue;
      const inner = ellipsoidHit(s.abc, O, D, 1 + down - 0.01);
      let t0 = outer[0];
      const t1 = inner ? inner[0] : outer[1];
      const steps = inner ? 3 : 8;
      const dt = (t1 - t0) / steps;
      let f0 = 0;
      let hitT = -1;
      for (let i = 1; i <= steps; i++) {
        const t = t0 + dt;
        const f = lumpF(s, O[0] + D[0] * t, O[1] + D[1] * t, O[2] + D[2] * t);
        if (f < 0) {
          let a = t0,
            c = t;
          for (let it = 0; it < 5; it++) {
            const m = (a + c) / 2;
            if (lumpF(s, O[0] + D[0] * m, O[1] + D[1] * m, O[2] + D[2] * m) < 0) c = m;
            else a = m;
          }
          hitT = (a + c) / 2;
          break;
        }
        t0 = t;
        f0 = f;
      }
      void f0;
      if (hitT < 0) continue;
      const i = py * w + px;
      g.depth[i] = 2 - hitT;
      g.hit[i * 3] = O[0] + D[0] * hitT;
      g.hit[i * 3 + 1] = O[1] + D[1] * hitT;
      g.hit[i * 3 + 2] = O[2] + D[2] * hitT;
    }
  // the light from the shape's slope (the neighbours' depths), the colour from the map
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const i = py * w + px;
      const z = g.depth[i];
      if (z === -9) continue;
      // the normal: the gradient of the shape
      const hx = g.hit[i * 3],
        hy = g.hit[i * 3 + 1],
        hz = g.hit[i * 3 + 2];
      const e = 0.004;
      const [nx, ny, nz] = toPic(
        lumpF(s, hx + e, hy, hz) - lumpF(s, hx - e, hy, hz),
        lumpF(s, hx, hy + e, hz) - lumpF(s, hx, hy - e, hz),
        lumpF(s, hx, hy, hz + e) - lumpF(s, hx, hy, hz - e),
      );
      const nn = Math.hypot(nx, ny, nz);
      const l = (nx * L[0] + ny * L[1] + nz * L[2]) / nn;
      const lat = Math.asin(Math.max(-1, Math.min(1, -hy / Math.hypot(hx, hy, hz))));
      let u = Math.atan2(hx, hz) / TAU + 0.5;
      u -= Math.floor(u);
      const t = Math.min(H - 1, Math.floor((0.5 - lat / Math.PI) * H)) * W + ((u * W) | 0);
      const v = (l + b.amb) * b.gain;
      buf[i] = v <= 0 ? g.ramps[mat[t]][0] : pick(g.ramps[mat[t]], Math.min(1, v) * alb[t], bayer(px, py));
    }
}
