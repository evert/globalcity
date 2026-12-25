// The map views of a world's ground on its globe (globe.ts): the flat map's own picture of each (venusviews.ts), with
// what lies on the ground over it, as one image round the ball, in the same colours. One pixel of it is never smaller
// than one of the screen, so no top or channel is lost; like the map it is never blurred. A world with ground views
// (worlddefs.ts views) has its source here.
import {
  MAP_PALETTE,
  MAP_VENUS,
  VENUS_LOOK_IDS,
  VENUS_SQUARE,
  mapPick4,
  venusMapIndices,
  type VenusGroundMap,
  type VenusLook,
  type WorldId,
} from '@globalcity/shared';
import { OVERLAY_DIM, type OverlayMode } from './overlays.ts';
import { ironImage, isIronMode } from './marsviews.ts';
import { GROUND_MODES, GROUND_STEPS, VenusViews, isGroundMode, venusGroundLoader, venusViews, type Top } from './venusviews.ts';

/** RGBA, row-major from the north-west. */
export interface ViewImage {
  w: number;
  h: number;
  px: Uint8ClampedArray;
}
export interface GroundViews {
  /** the views it has */
  has(mode: OverlayMode): boolean;
  /** how coarse to draw it (half as many pixels each step) at `px` device px a tile */
  level(px: number): number;
  /** the whole world in view `mode`; null: its ground isn't here yet (`load` it) */
  image(mode: OverlayMode, level: number): ViewImage | null;
  /** whether it came */
  load(): Promise<boolean>;
  readonly modes: readonly OverlayMode[];
  /** do a part of the work of `image` ahead, a few ms of it; false: there was nothing left to do */
  ahead(mode: OverlayMode, level: number): boolean;
  /** what is too small to see at `px` device px a tile: where, and the square to draw for it (device px) */
  small(mode: OverlayMode, px: number, dpr: number): { at: Top; size: number; colour: string }[];
}

/** One picture from three: the map dimmed, the view over it, what lies there over both; laid over the map, the same
 *  colours come out as when each is drawn on the last (renderer.ts). */
export function composeView(view: Uint8ClampedArray, on: (i: number, alpha: number) => readonly number[] | null): Uint8ClampedArray {
  const out = new Uint8ClampedArray(view.length),
    [dr, dg, db, dim] = OVERLAY_DIM;
  for (let i = 0; i < view.length; i += 4) {
    const top = on(i >> 2, view[i + 3]);
    if (top) {
      out[i] = top[0];
      out[i + 1] = top[1];
      out[i + 2] = top[2];
      out[i + 3] = 255;
      continue;
    }
    const a = view[i + 3] / 255,
      under = dim * (1 - a),
      all = a + under;
    out[i] = (view[i] * a + dr * under) / all;
    out[i + 1] = (view[i + 1] * a + dg * under) / all;
    out[i + 2] = (view[i + 2] * a + db * under) / all;
    out[i + 3] = 255 * all;
  }
  return out;
}

/** An image as w x h pixels, each the one it is in. */
export function stretch(img: { width: number; height: number; data: Uint8ClampedArray }, w: number, h: number): Uint8ClampedArray {
  if (img.width === w && img.height === h) return img.data;
  const from = new Uint32Array(img.data.buffer, img.data.byteOffset, img.width * img.height),
    out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = Math.floor((y * img.height) / h) * img.width;
    for (let x = 0; x < w; x++) out[y * w + x] = from[row + Math.floor((x * img.width) / w)];
  }
  return new Uint8ClampedArray(out.buffer);
}

const paletteOf = (l: VenusLook): number => MAP_VENUS + VENUS_LOOK_IDS.indexOf(l) * 2;
const SLOPES = [paletteOf('slopeLit'), paletteOf('slopeDark')],
  FROST = paletteOf('frost');
/** What lies on Venus at each level, as the map's images have it (palette indices), but for the slopes: a view has those. */
const onVenus: Uint8Array[] = [];
/** Venus tile by tile, as it is drawn. */
const tilesOf = (): VenusGroundMap => venusGroundLoader.tiles()!;
/** The flat map's picture at the level that fits pixels of 2^level tiles (it may be the coarser of the two). */
const viewLevel = (level: number): number => VenusViews.levelFor(1 / (1 << level));
function onAt(level: number): Uint8Array {
  const m = tilesOf();
  if (!onVenus[level]) {
    if (!level) onVenus[0] = venusMapIndices(m).map((k) => (SLOPES.includes(k) ? 0 : k));
    else {
      const a = onAt(level - 1),
        W = m.w >> (level - 1),
        w = W >> 1,
        out = new Uint8Array(w * (m.h >> level));
      for (let i = 0; i < out.length; i++) {
        const j = 2 * (Math.floor(i / w) * W + (i % w));
        out[i] = mapPick4(a[j], a[j + 1], a[j + W], a[j + W + 1]);
      }
      onVenus[level] = out;
    }
  }
  return onVenus[level];
}

const venus: GroundViews = {
  has: isGroundMode,
  level: (px) => Math.max(0, Math.min(2, Math.ceil(Math.log2(1 / px) - 1e-9))),
  load: () => venusGroundLoader.load().then(() => !!venusGroundLoader.get()),
  modes: GROUND_MODES,
  ahead(mode, level) {
    if (!venusGroundLoader.get() || !isGroundMode(mode)) return false;
    const k = onVenus.length;
    if (k <= level) return !!onAt(k);
    return !venusViews.has(mode, viewLevel(level)) && !!venusViews.image(mode, viewLevel(level));
  },
  image(mode, level) {
    const c = isGroundMode(mode) ? venusViews.image(mode, viewLevel(level)) : null;
    if (!c) return null;
    const on = onAt(level),
      w = tilesOf().w >> level,
      h = tilesOf().h >> level;
    const view = stretch(c.getContext('2d')!.getImageData(0, 0, c.width, c.height), w, h);
    // (further out a pixel with the highest ground in it is that, not the frost round it)
    const hid = (k: number, alpha: number): boolean => !k || (level > 0 && k === FROST && alpha === 255);
    return { w, h, px: composeView(view, (i, alpha) => (hid(on[i], alpha) ? null : MAP_PALETTE[on[i]])) };
  },
  small: (mode, px, dpr) =>
    isGroundMode(mode)
      ? venusViews.smallTops(mode, px, dpr).map(({ at, size }) => ({ at: inTiles(at), size, colour: GROUND_STEPS.height.colour.at(-1)! }))
      : [],
};
const inTiles = (t: Top): Top => ({ x: t.x * VENUS_SQUARE, y: t.y * VENUS_SQUARE, w: t.w * VENUS_SQUARE, h: t.h * VENUS_SQUARE });
const mars: GroundViews = {
  has: isIronMode,
  level: () => 0,
  load: () => Promise.resolve(true),
  modes: ['iron'],
  ahead: () => false,
  image(mode) {
    if (!isIronMode(mode)) return null;
    const c = ironImage();
    return { w: c.width, h: c.height, px: composeView(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, () => null) };
  },
  small: () => [],
};
const GLOBE_VIEWS: Partial<Record<WorldId, GroundViews>> = { venus, mars };
export const globeViewsOf = (w: WorldId): GroundViews | undefined => GLOBE_VIEWS[w];
