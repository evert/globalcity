// The dock's and the ☰ menu's pixel-art icons: one sheet drawn by art/icons/ui_icons.py (16x16 icons in 18px cells),
// shown at a whole number of CSS px per art px (the .pix-ico rules in style.css) so they stay crisp.
import { versioned } from './assets.ts';

/** In the sheet's order (NAMES in art/icons/ui_icons.py). */
const NAMES = ['city', 'milestones', 'research', 'budget', 'missions', 'world', 'menu'] as const;
export type UiIcon = (typeof NAMES)[number];

const SHEET = `url(${versioned('/assets/ui/icons.png')})`;

/** A decorative span showing icon `name`. */
export function uiIcon(name: UiIcon, cls = ''): HTMLSpanElement {
  const s = document.createElement('span');
  s.className = cls ? `pix-ico ${cls}` : 'pix-ico';
  s.setAttribute('aria-hidden', 'true');
  s.style.backgroundImage = SHEET;
  s.style.setProperty('--i', String(NAMES.indexOf(name)));
  s.style.setProperty('--n', String(NAMES.length));
  return s;
}
