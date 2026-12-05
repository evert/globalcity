// Rockets at spaceports (discover.ts: Mars): one stands on each pad and now and then lifts off, flies out of sight
// and, a while later, a new one stands there again. The schedule is the wall clock's (each pad its own offset), so
// every player sees the same launch at the same moment; nothing about it is in the simulation.
import type { CustomBuilding } from '@globalcity/shared';

/** A launch from each pad this often. */
export const LAUNCH_EVERY_MS = 30 * 60_000;
/** On the pad with its engines lit before it rises, then rising until out of sight, then the empty pad until the next
 *  rocket is rolled out. */
const IGNITE_MS = 5_000,
  ASCENT_MS = 18_000,
  EMPTY_MS = 10 * 60_000;
/** Where the rocket stands in spaceport.png (its base, art px), and its sprite: rocket.png, frames side by side
 *  (standing, firing, firing), each anchored at its base. */
export const PAD = { x: 80, y: 96 };
export const ROCKET = { frames: 3, baseX: 19, baseY: 44 };
/** How far it climbs (art px) by the end of the ascent, and its drift to the right as it climbs: in the oblique view
 *  an upright thing leans up-right at 45 degrees (the rocket is drawn so), so straight up is one right for one up. */
const CLIMB_PX = 1600,
  DRIFT = 1;

export type RocketPhase = { kind: 'pad' } | { kind: 'firing' } | { kind: 'rising'; climb: number } | { kind: 'gone' };

/** Where pad (bx, by) is in its schedule at `now`. */
export function rocketPhase(bx: number, by: number, now: number): RocketPhase {
  const offset = ((bx * 7919 + by * 104_729) % 997) * (LAUNCH_EVERY_MS / 997);
  const t = (now + offset) % LAUNCH_EVERY_MS;
  if (t < IGNITE_MS) return { kind: 'firing' };
  if (t < IGNITE_MS + ASCENT_MS) {
    const f = (t - IGNITE_MS) / ASCENT_MS;
    return { kind: 'rising', climb: CLIMB_PX * f * f }; // (speeding up)
  }
  if (t < IGNITE_MS + ASCENT_MS + EMPTY_MS) return { kind: 'gone' };
  return { kind: 'pad' };
}

/** How soon (ms) the drawing of pad (bx, by) changes: every frame while it fires or climbs, else at the next phase. */
export function rocketRedrawIn(bx: number, by: number, now: number): number {
  const p = rocketPhase(bx, by, now);
  if (p.kind === 'firing' || p.kind === 'rising') return 40;
  const offset = ((bx * 7919 + by * 104_729) % 997) * (LAUNCH_EVERY_MS / 997);
  const t = (now + offset) % LAUNCH_EVERY_MS;
  const next = p.kind === 'gone' ? IGNITE_MS + ASCENT_MS + EMPTY_MS : LAUNCH_EVERY_MS;
  return next - t + 5;
}

/**
 * Draw pad b's rocket: `x0, y0` the building's top left on the canvas, `s` canvas px per art px. `lit`: only what
 * shines (drawn after the night shade: the flame and the climbing rocket); else only the rocket standing on its pad.
 */
export function drawRocket(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  b: CustomBuilding,
  x0: number,
  y0: number,
  s: number,
  now: number,
  lit: boolean,
): void {
  const p = rocketPhase(b.x, b.y, now);
  if (p.kind === 'gone' || (p.kind === 'pad') === lit) return;
  const fw = img.naturalWidth / ROCKET.frames,
    fh = img.naturalHeight;
  const climb = p.kind === 'rising' ? p.climb : 0;
  const bx = x0 + (PAD.x + climb * DRIFT) * s,
    by = y0 + (PAD.y - climb) * s;
  if (p.kind !== 'pad') {
    // the exhaust: a column of smoke from the pad up to the rocket, thinning out with height
    const puffs = Math.min(40, Math.ceil(climb / 12) + 4);
    for (let k = 0; k < puffs; k++) {
      const f = k / puffs;
      const wob = Math.sin(now / 300 + k * 1.7) * 2;
      g.globalAlpha = 0.5 * (1 - f) * (p.kind === 'firing' ? 0.6 + 0.4 * Math.random() : 1);
      g.fillStyle = '#e8e4dc';
      g.beginPath();
      g.arc(x0 + (PAD.x + climb * f * DRIFT + wob) * s, y0 + (PAD.y - climb * f + 3) * s, (4 + 6 * (1 - f)) * s, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  const frame = p.kind === 'pad' ? 0 : 1 + (Math.floor(now / 80) % 2);
  g.drawImage(img, frame * fw, 0, fw, fh, bx - ROCKET.baseX * s, by - ROCKET.baseY * s, fw * s, fh * s);
}
