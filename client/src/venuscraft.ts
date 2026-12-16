// The Venus lander's craft on its way there, in the space view: venus-flight.png (made in 3D by
// art/prototype/space/venus_flight_sheet.py, whose layout this is), the frame of it for how it is turned: its nose the way
// it flies, or the other way to brake, and its solar panels square to the sun. Near Venus its capsule comes off, and
// falls in by itself.
type Vec = readonly number[];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export const VENUS_CRAFT_CELL = 33;
const HEADINGS = 32,
  PITCHES = [65, 35, 0, -35, -65],
  ROLLS = 4;
/** The sheet's parts, as the script's VARIANTS. */
export type VenusCraftLook = 'coasting' | 'firing' | 'empty';
const LOOKS: readonly VenusCraftLook[] = ['coasting', 'firing', 'empty'];

/** The frame (column, row) with its nose towards `nose` and its panels facing `sun` (any vectors, one space), seen by a
 *  camera with the axes right, up and back (towards it). `angle`: its heading on the screen (radians, anticlockwise). */
export function venusCraftFrame(
  nose: Vec,
  sun: Vec,
  cam: { right: Vec; up: Vec; back: Vec },
  look: VenusCraftLook,
): { col: number; row: number; angle: number } {
  const seen = (v: Vec): number[] => [dot(v, cam.right), dot(v, cam.up), dot(v, cam.back)];
  const l = Math.hypot(nose[0], nose[1], nose[2]) || 1,
    n = seen(nose).map((v) => v / l);
  const angle = Math.atan2(n[1], n[0]);
  const pitch = (Math.asin(Math.max(-1, Math.min(1, n[2]))) * 180) / Math.PI;
  const p = PITCHES.reduce((best, v, i) => (Math.abs(v - pitch) < Math.abs(PITCHES[best] - pitch) ? i : best), 0);
  // its panels run square to both; how far that is turned from lying flat across the view (the same turned half round)
  const wings = seen(cross(nose, sun)),
    flat = [-Math.sin(angle), Math.cos(angle), 0];
  const roll = Math.atan2(dot(wings, cross(n, flat)), dot(wings, flat)) / (Math.PI / ROLLS);
  const turn = (v: number, m: number): number => ((Math.round(v) % m) + m) % m;
  return {
    col: turn((angle / (2 * Math.PI)) * HEADINGS, HEADINGS),
    row: (LOOKS.indexOf(look) * PITCHES.length + p) * ROLLS + turn(roll, ROLLS),
    angle,
  };
}

/** What its engine does on the cruise at `t` (between its start `t0` and end `t1`): out of the Earth's orbit, and
 *  braking at the end, turned round first. `turned`: how far round it is (0: nose ahead, 1: engine ahead). */
export function venusCraftBurn(t: number, t0: number, t1: number): { firing: boolean; turned: number } {
  const out = Math.min(6 * 60_000, (t1 - t0) * 0.012),
    brake = Math.min(15 * 60_000, (t1 - t0) * 0.02);
  const k = (t - (t1 - 2.5 * brake)) / brake;
  return { firing: t < t0 + out || t > t1 - brake, turned: k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k) };
}
/** ...and once there, from `s` (its share of the way down): turned back, for its capsule to go in front first. */
export const turnedBack = (s: number): number => {
  const k = Math.min(1, Math.max(0, (s - 0.03) / 0.15));
  return 1 - k * k * (3 - 2 * k);
};
