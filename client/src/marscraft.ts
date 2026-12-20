// The Mars rover's craft on its way there and in orbit, in the space view: mars-flight.png (made in 3D by
// art/prototype/space/mars_flight_sheet.py, whose layout this is), the frame of it for how it is turned: its heat shield
// the way it flies, or the other way to brake (venusCraftBurn's timing). It is round about its length, so its heading
// and pitch pick the frame; it has no roll. Its parts apart as it comes down (shared/src/marsentry.ts): mars-entry.png,
// the aeroshell alone and the cruise stage alone, in the same columns.
type Vec = readonly number[];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const MARS_CRAFT_CELL = 15;
const HEADINGS = 32,
  PITCHES = [65, 35, 0, -35, -65];
/** The sheet's parts, as the script's VARIANTS. */
export type MarsCraftLook = 'coasting' | 'firing';
const LOOKS: readonly MarsCraftLook[] = ['coasting', 'firing'];

/** The frame (column, row) with its nose towards `nose`, seen by a camera with the axes right, up and back (towards
 *  it). */
export function marsCraftFrame(nose: Vec, cam: { right: Vec; up: Vec; back: Vec }, look: MarsCraftLook): { col: number; row: number } {
  const l = Math.hypot(nose[0], nose[1], nose[2]) || 1,
    n = [dot(nose, cam.right) / l, dot(nose, cam.up) / l, dot(nose, cam.back) / l];
  const angle = Math.atan2(n[1], n[0]);
  const pitch = (Math.asin(Math.max(-1, Math.min(1, n[2]))) * 180) / Math.PI;
  const p = PITCHES.reduce((best, v, i) => (Math.abs(v - pitch) < Math.abs(PITCHES[best] - pitch) ? i : best), 0);
  const col = ((Math.round((angle / (2 * Math.PI)) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS;
  return { col, row: LOOKS.indexOf(look) * PITCHES.length + p };
}

/** Its parts apart (mars-entry.png's rows: each of PITCHES), and where the middle of each is on the craft: art px along
 *  its nose from the middle of the craft's frame (the script's PARTS, at its SCALE). */
export type MarsPart = 'aeroshell' | 'cruise';
const PARTS: readonly MarsPart[] = ['aeroshell', 'cruise'];
export const MARS_PART_X: Readonly<Record<MarsPart, number>> = { aeroshell: -0.7 * 0.35, cruise: -8.6 * 0.35 };
/** Part `part`'s frame (mars-entry.png) with its nose (the heat shield's side) towards `nose`. */
export function marsPartFrame(nose: Vec, cam: { right: Vec; up: Vec; back: Vec }, part: MarsPart): { col: number; row: number } {
  const { col, row } = marsCraftFrame(nose, cam, 'coasting');
  return { col, row: PARTS.indexOf(part) * PITCHES.length + row };
}
