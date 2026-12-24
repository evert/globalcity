// The Moon's tools: what they're called there, and their toolbar icons: one 32x32 picture a tool on the Moon's
// regolith, in a strip drawn by art/prototype/moon/toolicons.py. Drawn at one art px per CSS px of the 32 px button, so
// they stay crisp at 1x, 2x and 3x, where the Earth's toolbar scales each building's map sprite down on dirt (icons.ts).
import { cargoName, copy, moduleOfKind, TOOLS, type ModuleId, type ToolId } from '@globalcity/shared';
import { versioned } from './assets.ts';
import { iconDpr } from './icons.ts';

/** What tool `id` is called on the Moon. The bulldozer is "Pick up" there: what it takes up goes back into the cargo. */
export function moonToolName(id: ToolId): string {
  const mod = moduleOfKind(TOOLS[id].custom ?? '');
  return mod ? cargoName(mod) : id === 'bulldozer' ? copy.moonPanel.moonToolbar.pickUp : TOOLS[id].name;
}

/** In the strip's order (ORDER in art/prototype/moon/toolicons.py). */
const NAMES = [
  'query',
  'bulldozer',
  'wire',
  'lander',
  'habitat',
  'control',
  'lab',
  'hydroponics',
  'icemine',
  'he3mine',
  'fuelcell',
  'tank',
  'dish',
  'garage',
  'pad',
  'solar',
] as const satisfies readonly ('query' | 'bulldozer' | 'wire' | ModuleId)[];
export type MoonToolIcon = (typeof NAMES)[number];
const ART = 32;

export const hasMoonToolIcon = (name: string): name is MoonToolIcon => (NAMES as readonly string[]).includes(name);

let sheet: HTMLImageElement | null = null;
const sheetImage = (): HTMLImageElement => (sheet ??= Object.assign(new Image(), { src: versioned('/assets/ui/moon-tools.png') }));

/** Size `c` to `css` CSS px at the current pixel density and draw icon `name` into it: whole device px per art px,
 *  then a smooth step down the rest of the way at a fractional density (as ToolIcons.paint does). */
export function paintMoonToolIcon(c: HTMLCanvasElement, name: MoonToolIcon, css = ART): void {
  const box = Math.round(css * iconDpr());
  c.width = c.height = box;
  const img = sheetImage();
  if (!(img.complete && img.naturalWidth)) {
    img.addEventListener('load', () => paintMoonToolIcon(c, name, css), { once: true });
    return;
  }
  const s = box / ART,
    k = Math.max(1, Math.ceil(s - 1e-6));
  const up = document.createElement('canvas');
  up.width = up.height = ART * k;
  const ug = up.getContext('2d')!;
  ug.imageSmoothingEnabled = false;
  ug.drawImage(img, NAMES.indexOf(name) * ART, 0, ART, ART, 0, 0, up.width, up.height);
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = s !== k;
  g.imageSmoothingQuality = 'high';
  g.drawImage(up, 0, 0, box, box);
}

/** The regolith the toolbar's icons stand on (art/prototype/moon/toolicons.py). */
export const ICON_GROUND = '#9b9892';
/** A building's own picture (`image`: an images key under /assets/buildings, Mars's module art) as an icon, whole and
 *  centred in the box, pixels kept sharp. */
export function paintArtIcon(c: HTMLCanvasElement, image: string, css = ART, ground?: string): void {
  const box = Math.round(css * iconDpr());
  c.width = c.height = box;
  const img = new Image();
  img.onload = () => {
    const k = Math.min(box / img.naturalWidth, box / img.naturalHeight);
    const w = Math.round(img.naturalWidth * k),
      h = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, box, box);
    if (ground) {
      g.fillStyle = ground;
      g.fillRect(0, 0, box, box);
    }
    g.imageSmoothingEnabled = false;
    g.drawImage(img, Math.round((box - w) / 2), Math.round((box - h) / 2), w, h);
  };
  img.src = versioned(`/assets/buildings/${image}.png`);
}
