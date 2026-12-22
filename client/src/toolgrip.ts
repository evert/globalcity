// The toolbar's grip (the Earth's #toolbar, the Moon's and Mars' #moonToolbar): the toolbar starts at the left edge,
// under the top bar, whatever else is open; dragged by its grip it goes anywhere on the screen, kept on it, for the
// rest of the visit: on every world's toolbar alike (one place: --tools-x, --tools-y on the page), never saved, so a
// reload puts it back. On a phone the toolbar is a row along the bottom (style.css), with no grip.

/** Where it was put (CSS px from the window's top left); null: its place at the left edge. */
let at: { x: number; y: number } | null = null;
/** Its least height kept on screen at the bottom (the grip and a tool or two), px. */
const KEEP = 80;

/** The place `x, y` for a toolbar `w` wide, kept on a screen `vw` by `vh`: left and right whole, its top below `top`
 *  (the top bar) and KEEP above the bottom. */
export function keepOn(x: number, y: number, w: number, vw: number, vh: number, top: number): { x: number; y: number } {
  return {
    x: Math.round(Math.max(0, Math.min(vw - w, x))),
    y: Math.round(Math.max(top + 4, Math.min(vh - KEEP, y))),
  };
}
const clamp = (x: number, y: number, w: number): { x: number; y: number } =>
  keepOn(x, y, w, innerWidth, innerHeight, document.querySelector('#topbar')?.getBoundingClientRect().bottom ?? 0);
function apply(): void {
  const s = document.documentElement.style;
  if (!at) {
    s.removeProperty('--tools-x');
    s.removeProperty('--tools-y');
    return;
  }
  s.setProperty('--tools-x', `${at.x}px`);
  s.setProperty('--tools-y', `${at.y}px`);
}

/** Give toolbar `bar` its grip, at its top. `moved`: it was put somewhere else (UI.measureOverlay). */
export function toolGrip(bar: HTMLElement, moved: () => void): void {
  const grip = document.createElement('div');
  grip.className = 'tool-grip';
  grip.setAttribute('aria-hidden', 'true');
  bar.prepend(grip);
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    const r = bar.getBoundingClientRect();
    const dx = e.clientX - r.left,
      dy = e.clientY - r.top;
    grip.setPointerCapture(e.pointerId);
    grip.classList.add('held');
    const move = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      at = clamp(ev.clientX - dx, ev.clientY - dy, r.width);
      apply();
    };
    const up = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      grip.classList.remove('held');
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      moved();
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  });
}

/** Keep the toolbar showing on the screen (a smaller window, another world's toolbar). */
export function keepToolsOnScreen(): void {
  if (!at) return;
  const w = [...document.querySelectorAll<HTMLElement>('#toolbar, #moonToolbar')].map((b) => b.offsetWidth).find((v) => v > 0);
  if (!w) return;
  const c = clamp(at.x, at.y, w);
  if (c.x === at.x && c.y === at.y) return;
  at = c;
  apply();
}
