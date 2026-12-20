// Low graphics, for a computer with no real GPU (the browser drawing in software): no clouds, no auroras, and the night
// one flat shade with a hard edge instead of the soft dusk. On by default where WebGL runs in software; the player's own
// choice (lowGraphicsSwitch, at the bottom of the Mayor dialog) is kept on this device. `?lowgfx=1` or `?lowgfx=0`
// forces it for the page.
import { copy } from '@globalcity/shared';

const KEY = 'globalcity.lowGraphics';
/** How dark the night side is in low graphics (alpha of the night colour, night.ts): one shade, the dusk's middle. */
export const LOW_NIGHT = 0.5;
/** The night level (0..1, night.ts) where the hard edge falls: the sun 4 degrees down, where the city lights come on. */
export const LOW_NIGHT_EDGE = 0.5;

/** Software renderers' names (WebGL's renderer string): SwiftShader, Mesa's llvmpipe and softpipe, Windows' basic one. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;

/** Is WebGL drawn in software here (or not there at all)? A context that must be fast fails where it would be slow. */
export function softwareGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const fast = c.getContext('webgl', { failIfMajorPerformanceCaveat: true });
    if (!fast) return true;
    const ext = fast.getExtension('WEBGL_debug_renderer_info');
    const name = String(fast.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : fast.RENDERER) ?? '');
    fast.getExtension('WEBGL_lose_context')?.loseContext();
    return SOFTWARE.test(name);
  } catch {
    return false;
  }
}

function initial(): boolean {
  try {
    const q = new URLSearchParams(location.search).get('lowgfx');
    if (q === '1' || q === '0') return q === '1';
    const v = localStorage.getItem(KEY);
    if (v === '1' || v === '0') return v === '1';
  } catch {
    /* no location or storage (tests, private mode) */
  }
  return typeof document !== 'undefined' && softwareGL();
}

let on = initial();
const listeners: (() => void)[] = [];
if (typeof document !== 'undefined') document.documentElement.dataset.lowgfx = on ? '1' : '0';

/** Low graphics on now? */
export const lowGraphics = (): boolean => on;

/** Turn it on or off, and keep that on this device. */
export function setLowGraphics(v: boolean): void {
  try {
    localStorage.setItem(KEY, v ? '1' : '0');
  } catch {
    /* private mode */
  }
  if (v === on) return;
  on = v;
  document.documentElement.dataset.lowgfx = on ? '1' : '0';
  for (const fn of listeners) fn();
}

/** Call `fn` whenever it is switched. */
export function onLowGraphics(fn: () => void): void {
  listeners.push(fn);
}

/** The switch, a checkbox and its label (the Mayor dialog's last row). */
export function lowGraphicsSwitch(): HTMLElement {
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = on;
  box.onchange = () => setLowGraphics(box.checked);
  onLowGraphics(() => (box.checked = on));
  const label = document.createElement('label');
  label.className = 'mp-check';
  label.append(box, ` ${copy.mayorPanel.mayor.lowGraphics}`);
  return label;
}
