// The space view's bodies on the GPU (globe.ts): each a ball (an ellipsoid, for the flattened giants) worked out per
// pixel inside a screen rectangle, so there is no mesh. Far off, where the GPU's 32-bit floats can't follow a ray
// from the camera, a body is drawn as a disc facing us (seen straight on, as it is from afar); close by, as a ray
// from the camera meeting it. Each is lit by the sun from where it is. Drawn back to front, so nearer ones cover the
// ones behind. Modes: a game world (the map's own colours, the night side shaded as on the flat map, city lights and
// clouds), a world with its own map (lit by the sun), the sun (glowing, darker to its edge), and a dot (too small
// for its map), and an asteroid (rockmap.ts: no ball, but a shape wrapped round one, that a ray is marched to). Saturn's rings are worked out in the same pass, in front of and behind the planet.
import { LOW_NIGHT, LOW_NIGHT_EDGE, lowGraphics } from './lowgfx.ts';

const VERT = `#version 300 es
in vec2 aPos;
uniform vec4 uBox; // the rectangle to cover, device px (x0, y0, x1, y1; y down)
uniform vec2 uRes;
void main() {
  vec2 p = mix(uBox.xy, uBox.zw, aPos * 0.5 + 0.5);
  gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;       // device px
uniform float uF;        // focal length, device px
uniform int uMode;       // 0 its own map, 1 a game world, 2 the sun, 3 a dot, 4 an asteroid
uniform int uDisc;       // 1: seen straight on (far), 0: a ray from the camera (near)
uniform vec2 uCentre;    // disc: the centre on screen, device px (y down)
uniform float uRadius;   // disc: the radius on screen, device px
uniform mat3 uDiscAxes;  // disc: its screen axes right, up, towards us (view space)
uniform vec3 uO;         // ray: the camera from the centre, in radii (view space)
uniform mat3 uRot;       // view -> the body's own axes
uniform float uFlat;     // equatorial over polar radius
uniform vec3 uSun;       // towards the sun, the body's axes
uniform float uAir;      // the glow at its rim
uniform vec3 uAirColour;
uniform vec2 uRings;     // inner and outer ring radius, in radii (0: none)
uniform vec3 uColour;    // a dot's (and a world's before its map comes)
uniform float uAlpha;    // all of it, faded in or out
uniform float uHasTex;
uniform sampler2D uDay, uLights, uClouds;
uniform float uCloudsOn;
uniform sampler2D uAurora; // auroras, while a solar storm is at the Earth (aurora.ts)
uniform float uAuroraOn;
// the part on the screen in the flat map's own detail (its region images at its level), and where it is (uv: u0 v0 u1 v1)
uniform sampler2D uDetail, uDetailLights;
uniform vec4 uDetailRect;
uniform sampler2D uView;   // a map view over it all (globeviews.ts)
uniform float uViewOn;
uniform float uLow;      // low graphics (lowgfx.ts): the night one flat shade with a hard edge, in the flat map's blocks
out vec4 outColor;
const float PI = 3.14159265359;

vec2 uvOf(vec3 n) {
  float lat = asin(clamp(n.y, -1.0, 1.0));
  float lon = atan(n.x, n.z);
  return vec2(fract(lon / (2.0 * PI) + 0.5), 0.5 - lat / PI);
}
// A map at uv, its detail from how fast uv changes across the pixel: where longitude wraps (1 to 0) that jump isn't a
// real step, so it goes the short way round (else a line of the smallest mipmap shows along the seam)
vec4 sampleMap(sampler2D s, vec2 uv) {
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  dx.x -= floor(dx.x + 0.5);
  dy.x -= floor(dy.x + 0.5);
  return textureGrad(s, uv, dx, dy);
}

// Saturn's rings: how opaque, by radius (radii of the planet). Edges from the PDS Ring-Moon Systems Node; opacities
// a rough look at their optical depths (B the most opaque, the Cassini Division and the C ring thin)
float ringTau(float r) {
  float R = r * 60268.0; // km
  if (R < 74491.0) return 0.02;                                   // D
  if (R < 91975.0) return 0.1 + 0.1 * smoothstep(85000.0, 91975.0, R); // C
  if (R < 117570.0) return 0.75 + 0.2 * smoothstep(99000.0, 108000.0, R); // B
  if (R < 122050.0) return 0.07;                                  // the Cassini Division
  if (R > 133423.0 && R < 133745.0) return 0.02;                  // the Encke Gap
  if (R < 136770.0) return 0.5;                                   // A
  if (R > 140100.0 && R < 140350.0) return 0.25;                  // F
  return 0.0;
}

// An asteroid: how far its ground is from its middle that way, and which way it faces (rockmap.ts), at detail lod
vec4 rockAt(vec3 q, float lod) {
  return textureLod(uDay, uvOf(normalize(q)), lod);
}
// Its stone from dark to light (art/prototype/terrain/crater.py ROCKS)
vec3 stone(float v) {
  vec3 c[5] = vec3[5](vec3(90.0, 82.0, 76.0), vec3(127.0, 116.0, 106.0), vec3(163.0, 150.0, 136.0), vec3(191.0, 180.0, 166.0), vec3(220.0, 210.0, 196.0));
  float f = clamp(v, 0.0, 0.999) * 4.0;
  int i = int(f);
  return mix(c[i], c[min(i + 1, 4)], f - float(i)) / 255.0;
}
float bayer4(ivec2 c) {
  int x = c.x & 3, y = c.y & 3;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[y * 4 + x]) + 0.5) / 16.0;
}
// Where the ray o + t d (its own axes, d unit) meets it, and its colour there, lit by the sun
vec4 rock(vec3 o, vec3 d) {
  float b = dot(o, d), k = b * b - dot(o, o) + 1.0;
  if (k < 0.0) return vec4(0.0);
  float s = sqrt(k), t = max(0.0, -b - s), end = -b + s;
  // (a pixel of the screen in its map's pixels: small on the screen, its map's smaller sizes)
  float wide = float(textureSize(uDay, 0).x);
  float px = uDisc == 1 ? 1.0 / uRadius : max(t, 0.02) / uF;
  float lod = clamp(log2(px * wide / (2.0 * PI)), 0.0, 8.0);
  int steps = uLow > 0.5 ? 40 : 72;
  float near = max(px * 0.4, uLow > 0.5 ? 0.004 : 0.0006), pace = uLow > 0.5 ? 0.7 : 0.5, was = t;
  bool hit = false;
  for (int i = 0; i < steps; i++) {
    vec3 q = o + t * d;
    float gap = length(q) - rockAt(q, lod).a;
    if (gap < near) { hit = true; break; }
    was = t;
    // (along its edge, where the ground runs beside the ray: no slower than this, or it never gets there)
    t += max(gap * (gap > 0.12 ? 0.85 : pace), 0.005 + 0.0004 * float(i));
    if (t > end) return vec4(0.0);
  }
  if (!hit) return vec4(0.0);
  for (int i = 0; i < (uLow > 0.5 ? 1 : 4); i++) {
    float m = 0.5 * (was + t);
    vec3 q = o + m * d;
    if (length(q) < rockAt(q, lod).a) t = m; else was = m;
  }
  vec3 q = o + t * d;
  vec4 h = rockAt(q, lod);
  float tone = length(h.rgb);
  vec3 n = h.rgb / max(tone, 1e-4);
  float v = (tone - 0.36) / 0.58;
  // (its stone in the map's own pixels, a few shades dithered as its small picture; too small for that, plain)
  vec2 cells = vec2(768.0, 384.0);
  float fine = px * cells.x / (2.0 * PI);
  vec2 cell = floor(uvOf(normalize(q)) * cells);
  vec4 there = textureLod(uDay, (cell + 0.5) / cells, max(0.0, log2(wide / cells.x)));
  float f = clamp((length(there.rgb) - 0.36) / 0.58, 0.0, 0.999) * 4.0;
  float dith = (floor(f) + step(bayer4(ivec2(cell)), clamp((fract(f) - 0.5) / 0.6 + 0.5, 0.0, 1.0))) / 4.0;
  float smoothly = smoothstep(0.35, 0.8, fine);
  vec3 col = stone(mix(dith, v, smoothly));
  n = normalize(mix(normalize(there.rgb), n, max(smoothly, 0.35)));
  float l = dot(n, uSun);
  float lit = smoothstep(-0.04, 0.12, l) * (0.12 + 0.88 * max(l, 0.0));
  // its own hills between it and the sun
  if (uLow < 0.5 && l > -0.04) {
    float away = 0.012, clear = 1.0;
    vec3 from = q + normalize(q) * 0.006;
    for (int i = 0; i < 18; i++) {
      vec3 w = from + uSun * away;
      float r = length(w);
      if (r > 1.0) break;
      float gap = r - rockAt(w, lod + 1.0).a;
      clear = min(clear, 0.5 + gap / away * 9.0);
      if (clear <= 0.0) break;
      away += max(gap * 0.8, 0.014);
    }
    lit *= clamp(clear, 0.0, 1.0);
  }
  // (a few px across, all of it shows: else only a splinter of it would)
  if (uDisc == 1) lit = max(lit, 0.6 * smoothstep(16.0, 5.0, uRadius));
  // (a little light on its night side, as the Moon's has, so that its outline shows)
  return vec4(col * (lit + vec3(0.075, 0.085, 0.12)), 1.0);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  if (uMode == 3) {
    // a dot: a soft round point
    float d = length(p - uCentre) / max(uRadius, 0.5);
    float a = clamp(1.5 - d, 0.0, 1.0);
    outColor = vec4(uColour * a * uAlpha, a * uAlpha);
    return;
  }
  vec3 o, d;
  if (uDisc == 1) {
    vec2 q = (p - uCentre) / uRadius;
    o = uDiscAxes * vec3(q.x, -q.y, 4.0);
    d = -uDiscAxes[2];
  } else {
    d = normalize(vec3((p.x - uRes.x * 0.5) / uF, (uRes.y * 0.5 - p.y) / uF, -1.0));
    o = uO;
  }
  // into the body's axes, squashed to a unit ball
  vec3 ob = uRot * o, db = uRot * d;
  if (uMode == 4) {
    outColor = rock(ob, db) * uAlpha;
    return;
  }
  vec3 os = vec3(ob.x, ob.y * uFlat, ob.z), ds = vec3(db.x, db.y * uFlat, db.z);
  float a = dot(ds, ds), b = dot(os, ds), c = dot(os, os) - 1.0;
  float disc = b * b - a * c;
  float tS = -1.0;
  if (disc >= 0.0) {
    tS = (-b - sqrt(disc)) / a;
  }
  // the rings: where the ray crosses its equator's plane
  vec4 ring = vec4(0.0);
  float tR = -1.0;
  if (uRings.y > 0.0 && abs(db.y) > 1e-6) {
    tR = -ob.y / db.y;
    vec3 h = ob + tR * db;
    float r = length(h.xz);
    float tau = tR > 0.0 ? ringTau(r) : 0.0;
    if (tau > 0.0 && r > uRings.x && r < uRings.y) {
      // in the planet's shadow? (a ray from there towards the sun meets the ball)
      vec3 hs = vec3(h.x, h.y * uFlat, h.z), ss = vec3(uSun.x, uSun.y * uFlat, uSun.z);
      float sb = dot(hs, ss), sc = dot(hs, hs) - 1.0, sd = sb * sb - dot(ss, ss) * sc;
      float lit = (sd > 0.0 && sb < 0.0) ? 0.08 : 1.0;
      vec3 rc = mix(vec3(0.78, 0.70, 0.56), vec3(0.92, 0.86, 0.72), smoothstep(92000.0, 117000.0, r * 60268.0));
      float sunUp = abs(uSun.y);
      ring = vec4(rc * lit * (0.35 + 0.65 * sqrt(sunUp)), tau);
    } else tR = -1.0;
  }
  vec4 body = vec4(0.0);
  if (tS > 0.0) {
    vec3 hs = os + tS * ds;
    vec3 n = normalize(vec3(hs.x, hs.y * uFlat, hs.z)); // the ellipsoid's own normal
    vec3 pt = vec3(hs.x, hs.y / uFlat, hs.z);           // the point on it, unsquashed
    vec2 uv = uvOf(normalize(pt));
    float mu = dot(n, normalize(-db));                  // towards us: 1 face on, 0 at the edge
    vec3 col;
    if (uMode == 2) {
      // the sun: white-hot, darker and yellower to its edge
      col = mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.98, 0.92), pow(max(mu, 0.0), 0.45));
    } else if (uMode == 1) {
      // a game world, in the flat map's own colours (night.ts, renderer.ts): the night shade towards dark blue at
      // 60%, city lights at 80% where it's dark, then the clouds, shaded by the night themselves
      // (both read, then one picked: their detail worked out the same for every pixel)
      vec2 du = (uv - uDetailRect.xy) / max(uDetailRect.zw - uDetailRect.xy, vec2(1e-9));
      bool inDetail = uDetailRect.z > uDetailRect.x && all(greaterThanEqual(du, vec2(0.0))) && all(lessThanEqual(du, vec2(1.0)));
      vec4 dd = sampleMap(uDetail, du), dl = sampleMap(uDetailLights, du);
      col = inDetail ? dd.rgb : uHasTex > 0.5 ? sampleMap(uDay, uv).rgb : uColour;
      vec3 here = normalize(pt);
      if (uLow > 0.5) {
        // (the middle of its one-degree block of the night grid, night.ts)
        vec2 cell = (floor(uv * vec2(360.0, 180.0)) + 0.5) / vec2(360.0, 180.0);
        float la = (0.5 - cell.y) * PI, lo = (cell.x - 0.5) * 2.0 * PI;
        here = vec3(cos(la) * sin(lo), sin(la), cos(la) * cos(lo));
      }
      float elev = degrees(asin(clamp(dot(here, uSun), -1.0, 1.0)));
      float t = clamp((2.0 - elev) / 12.0, 0.0, 1.0);
      float night = t * t * (3.0 - 2.0 * t);
      float shade = 0.6;
      if (uLow > 0.5) {
        night = step(${LOW_NIGHT_EDGE.toFixed(3)}, night);
        shade = ${LOW_NIGHT.toFixed(3)};
      }
      vec3 nightRGB = vec3(6.0, 10.0, 34.0) / 255.0;
      col = mix(col, nightRGB, night * shade);
      vec4 lights = inDetail ? dl : sampleMap(uLights, uv);
      col = mix(col, lights.rgb, min(1.0, night * 2.5) * lights.a * 0.8);
      if (uCloudsOn > 0.5) {
        vec4 cl = sampleMap(uClouds, uv);
        col = mix(col, mix(cl.rgb, nightRGB, night * shade), cl.a);
      }
      // the auroras, high over the clouds, added as on the flat map
      // (sampled only away from the tropics: none of the band comes nearer than 35 degrees of latitude; the gradients
      // first, as a branch that differs from pixel to pixel can't take them)
      if (uAuroraOn > 0.5) {
        vec2 adx = dFdx(uv), ady = dFdy(uv);
        adx.x -= floor(adx.x + 0.5);
        ady.x -= floor(ady.x + 0.5);
        if (abs(uv.y - 0.5) > 0.18) {
          vec4 au = textureGrad(uAurora, uv, adx, ady);
          col += au.rgb * au.a;
        }
      }
      // (over the night, as on the flat map: as plain to read on that side)
      if (uViewOn > 0.5) {
        vec4 v = sampleMap(uView, uv);
        col = mix(col, v.rgb, v.a);
      }
      col += vec3(0.25, 0.45, 0.9) * pow(1.0 - max(mu, 0.0), 4.0) * 0.3 * (1.0 - night) * uAir * (1.0 - uViewOn); // (a view's colours stay its own)
    } else {
      // its own map, lit by the sun (a little light on the night side, so it still shows against space)
      col = uHasTex > 0.5 ? sampleMap(uDay, uv).rgb : uColour;
      float l = dot(n, uSun);
      float lit = smoothstep(-0.04, 0.12, l) * (0.25 + 0.75 * max(l, 0.0));
      // the giants darken to their edges (limb darkening)
      lit *= mix(1.0, 0.55 + 0.45 * max(mu, 0.0), step(0.05, uAir));
      col = col * (0.025 + lit);
      col += vec3(0.6, 0.75, 1.0) * pow(1.0 - max(mu, 0.0), 3.0) * 0.25 * uAir * smoothstep(-0.1, 0.3, l);
    }
    // the rings' shadow on it
    if (uRings.y > 0.0 && abs(uSun.y) > 1e-4 && uMode != 2) {
      float ts = -pt.y / uSun.y;
      if (ts > 0.0) {
        float r = length((pt + ts * uSun).xz);
        if (r > uRings.x && r < uRings.y) col *= 1.0 - 0.8 * ringTau(r);
      }
    }
    body = vec4(col, 1.0);
  } else if (uAir > 0.0 && uMode != 2) {
    // space shows through, with a thin glow of its air just outside the edge
    float tm = -b / a;
    float m = length(os + tm * ds);
    // (from inside that glow, as low in orbit, only looking down towards the edge: overhead, space is black)
    float g = exp(-(m - 1.0) * 28.0) * 0.55 * uAir * smoothstep(-0.06, 0.06, tm * sqrt(a));
    body = vec4(uAirColour * g, g);
  }
  vec4 outc;
  if (tR > 0.0 && (tS < 0.0 || tR < tS)) {
    // the rings in front: over the planet (or space)
    outc = vec4(ring.rgb * ring.a + body.rgb * (1.0 - ring.a), ring.a + body.a * (1.0 - ring.a));
  } else outc = body;
  outColor = outc * uAlpha;
}`;

const UNIFORMS = [
  'uBox',
  'uRes',
  'uF',
  'uMode',
  'uDisc',
  'uCentre',
  'uRadius',
  'uDiscAxes',
  'uO',
  'uRot',
  'uFlat',
  'uSun',
  'uAir',
  'uAirColour',
  'uRings',
  'uColour',
  'uAlpha',
  'uHasTex',
  'uDay',
  'uLights',
  'uClouds',
  'uCloudsOn',
  'uAurora',
  'uAuroraOn',
  'uDetail',
  'uDetailLights',
  'uDetailRect',
  'uView',
  'uViewOn',
  'uLow',
] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

export interface BodyTextures {
  day: WebGLTexture | null;
  lights?: WebGLTexture | null;
  clouds?: WebGLTexture | null;
  cloudsOn?: boolean;
  /** the auroras (null: none now) */
  aurora?: WebGLTexture | null;
  /** a map view over it */
  view?: WebGLTexture | null;
  /** the part on the screen in more detail: its day and lights, and where it is (uv: u0, v0, u1, v1) */
  detail?: { day: WebGLTexture; lights: WebGLTexture; rect: [number, number, number, number] } | null;
}

/** The glow of the Earth's air at its rim. */
const BLUE_AIR = [0.35, 0.6, 1.0];
/** One body to draw, as the view has placed it (globe.ts). */
export interface DrawBody {
  mode: 0 | 1 | 2 | 3 | 4;
  /** the rectangle it covers, CSS px */
  box: [number, number, number, number];
  /** seen straight on: its centre and radius on screen (CSS px) and its screen axes (view space, columns) */
  disc?: { x: number; y: number; r: number; axes: number[] };
  /** near: the camera from its centre, in its radii (view space) */
  o?: number[];
  /** view -> its own axes, column-major for GLSL (mat3) */
  rot: number[];
  flat: number;
  sun: number[];
  air: number;
  /** its glow's colour (blue without) */
  airColour?: readonly number[];
  rings?: [number, number];
  colour: [number, number, number];
  alpha: number;
  tex?: BodyTextures;
}

export class SpaceGL {
  private prog: WebGLProgram | null = null;
  private uni: Uniforms | null = null;
  private blank: WebGLTexture | null = null;

  constructor(readonly gl: WebGL2RenderingContext) {}

  /** Forget everything made on the GPU (the context was lost): made again on the next frame. */
  lost(): void {
    this.prog = null;
    this.uni = null;
    this.blank = null;
  }

  private init(): boolean {
    const gl = this.gl;
    const sh = (type: number, src: string): WebGLShader | null => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.warn('[space] shader:', gl.getShaderInfoLog(s));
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
      console.warn('[space] link:', gl.getProgramInfoLog(prog));
      return false;
    }
    this.prog = prog;
    const uni = {} as Uniforms;
    for (const n of UNIFORMS) uni[n] = gl.getUniformLocation(prog, n);
    this.uni = uni;
    gl.useProgram(prog);
    gl.uniform1i(uni.uDay, 0);
    gl.uniform1i(uni.uLights, 1);
    gl.uniform1i(uni.uClouds, 2);
    gl.uniform1i(uni.uDetail, 3);
    gl.uniform1i(uni.uDetailLights, 4);
    gl.uniform1i(uni.uView, 5);
    gl.uniform1i(uni.uAurora, 6);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.blank = this.texture(gl.NEAREST);
    return true;
  }

  /** A texture (1x1 transparent until something is uploaded into it). */
  texture(filter: number, wrap = true): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return t;
  }

  /** Upload RGBA pixels into a texture (by its bytes: a canvas handed straight to WebGL comes out with red and blue
   *  swapped on some phone GPUs). With mipmaps when its filter wants them. */
  upload(t: WebGLTexture, w: number, h: number, px: Uint8ClampedArray | Uint8Array, mipmap = false): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
  }
  /** A texture of numbers (half floats), each of its sizes given (rockmap.ts). */
  numbers(levels: readonly { w: number; h: number; px: Float32Array }[]): WebGLTexture {
    const gl = this.gl,
      t = this.texture(gl.LINEAR_MIPMAP_LINEAR);
    levels.forEach((l, i) => gl.texImage2D(gl.TEXTURE_2D, i, gl.RGBA16F, l.w, l.h, 0, gl.RGBA, gl.FLOAT, l.px));
    return t;
  }
  /** Make a texture `w` x `h`, its pixels to come a part at a time (uploadPart; no mipmaps). */
  allocate(t: WebGLTexture, w: number, h: number): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  }
  /** Upload RGBA pixels into the `w` x `h` part at (x, y) of a texture made by allocate. */
  uploadPart(t: WebGLTexture, x: number, y: number, w: number, h: number, px: Uint8ClampedArray | Uint8Array): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }

  deleteTexture(t: WebGLTexture | null | undefined): void {
    if (t) this.gl.deleteTexture(t);
  }

  /** Made ready to draw (the first frame would wait for it). */
  warm(): void {
    if (!this.prog) this.init();
  }

  /** Clear, then draw the bodies in the order given (back to front). `f`: the focal length in CSS px. */
  draw(list: readonly DrawBody[], W: number, H: number, dpr: number, f: number): boolean {
    const gl = this.gl;
    if (!this.prog && !this.init()) return false;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // (premultiplied)
    gl.useProgram(this.prog);
    const u = this.uni!;
    gl.uniform2f(u.uRes, W, H);
    gl.uniform1f(u.uF, f * dpr);
    gl.uniform1f(u.uLow, lowGraphics() ? 1 : 0);
    const bind = (unit: number, t: WebGLTexture | null | undefined): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t ?? this.blank);
    };
    for (const b of list) {
      const x0 = Math.max(0, Math.floor(b.box[0] * dpr)),
        y0 = Math.max(0, Math.floor(b.box[1] * dpr)),
        x1 = Math.min(W, Math.ceil(b.box[2] * dpr)),
        y1 = Math.min(H, Math.ceil(b.box[3] * dpr));
      if (x1 <= x0 || y1 <= y0 || b.alpha <= 0) continue;
      gl.uniform4f(u.uBox, x0, y0, x1, y1);
      gl.uniform1i(u.uMode, b.mode);
      if (b.disc) {
        gl.uniform1i(u.uDisc, 1);
        gl.uniform2f(u.uCentre, b.disc.x * dpr, b.disc.y * dpr);
        gl.uniform1f(u.uRadius, Math.max(0.5, b.disc.r * dpr));
        gl.uniformMatrix3fv(u.uDiscAxes, false, b.disc.axes);
      } else {
        gl.uniform1i(u.uDisc, 0);
        gl.uniform3f(u.uO, b.o![0], b.o![1], b.o![2]);
      }
      gl.uniformMatrix3fv(u.uRot, false, b.rot);
      gl.uniform1f(u.uFlat, b.flat);
      gl.uniform3f(u.uSun, b.sun[0], b.sun[1], b.sun[2]);
      gl.uniform1f(u.uAir, b.air);
      gl.uniform3fv(u.uAirColour, b.airColour ?? BLUE_AIR);
      gl.uniform2f(u.uRings, b.rings?.[0] ?? 0, b.rings?.[1] ?? 0);
      gl.uniform3f(u.uColour, b.colour[0], b.colour[1], b.colour[2]);
      gl.uniform1f(u.uAlpha, b.alpha);
      gl.uniform1f(u.uHasTex, b.tex?.day ? 1 : 0);
      gl.uniform1f(u.uCloudsOn, b.tex?.cloudsOn ? 1 : 0);
      bind(0, b.tex?.day);
      bind(1, b.tex?.lights);
      bind(2, b.tex?.clouds);
      const det = b.tex?.detail;
      bind(3, det?.day);
      bind(4, det?.lights);
      bind(5, b.tex?.view);
      bind(6, b.tex?.aurora);
      gl.uniform1f(u.uAuroraOn, b.tex?.aurora ? 1 : 0);
      gl.uniform1f(u.uViewOn, b.tex?.view ? 1 : 0);
      gl.uniform4f(u.uDetailRect, det?.rect[0] ?? 0, det?.rect[1] ?? 0, det?.rect[2] ?? 0, det?.rect[3] ?? 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    return true;
  }
}
