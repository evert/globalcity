// The flat map's zooms, and how a craft followed from the space view (journey.ts) goes over to it on any world: at the
// hand-over it shows where the space view had it, over the ground straight under it and as big as there, and from there
// to its place on the map (a craft coming down is drawn up and to the right of its spot), at the map's own size, as the
// camera comes closer. On a big world that is over before the map's tiles show; a small one (Venus) is at tile zoom
// already as the space view hands over.
export const TILE_MODE_ZOOM = 0.5;
export const MAX_ZOOM = 3;

/** The zoom from which a craft followed is drawn as any other on the map, for a world handed over at zoom `handover`. */
export const closeZoom = (handover: number): number => Math.min(MAX_ZOOM, Math.max(TILE_MODE_ZOOM, 2 * handover));
/** How far `zoom` is from the hand-over (0) to there (1). */
export function closeness(zoom: number, handover: number): number {
  const close = closeZoom(handover);
  return close <= handover ? 1 : Math.max(0, Math.min(1, Math.log(zoom / handover) / Math.log(close / handover)));
}
/** Where it shows at `zoom` (tiles): between `under`, the ground straight under it, and `at`, its place on a map `w`
 *  tiles round. */
export function craftSpot(at: { x: number; y: number }, under: { x: number; y: number }, zoom: number, handover: number, w: number): { x: number; y: number } {
  const k = closeness(zoom, handover);
  if (k >= 1) return at;
  const e = 1 - k * k * (3 - 2 * k);
  // (the short way round, over the date line)
  const dx = ((((under.x - at.x) % w) + w * 1.5) % w) - w / 2;
  return { x: at.x + dx * e, y: at.y + (under.y - at.y) * e };
}
/** How big it is drawn till then (CSS px to an art px): as in the space view at the hand-over, as the map's at the end. */
export const craftScale = (zoom: number, handover: number): number => 1 + (closeZoom(handover) - 1) * closeness(zoom, handover);
