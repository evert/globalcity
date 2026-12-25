// The Moon's and Mars' tools: which, in what order and groups; what they're called there, and their toolbar icons: one 32x32 picture a tool on the Moon's
// regolith, in a strip drawn by art/prototype/moon/toolicons.py. Drawn at one art px per CSS px of the 32 px button, so
// they stay crisp at 1x, 2x and 3x, where the Earth's toolbar scales each building's map sprite down on dirt (icons.ts).
import {
  cargoName,
  copy,
  MARS_BASE,
  MODULE_IDS,
  moduleOfKind,
  moduleTool,
  ROOM_IDS,
  roomTool,
  TOOLS,
  type BaseWorld,
  type ModuleId,
  type ToolId,
} from '@globalcity/shared';
import { versioned } from './assets.ts';
import { iconDpr } from './icons.ts';
import type { ToolGroup } from './toolbar.ts';

// (supply canisters aren't placed: the base fills them with landed supplies its stores can't hold)
const placed = (id: ModuleId): boolean => id !== 'canister';
/** The Moon's toolbar. */
export const MOON_TOOLS: readonly ToolId[] = ['query', 'bulldozer', 'wire', ...MODULE_IDS.filter(placed).map(moduleTool)];

const G = copy.toolbar.marsGroups;
/** Mars' toolbar: Query and Pick up, then its groups. */
export const MARS_GROUPS: readonly ToolGroup[] = [
  { id: 'lines', name: G.lines, members: ['wire', 'rail', 'pipe'], unit: copy.toolbar.toolGroups.lines.unit },
  { id: 'crew', name: G.crew, members: ['moon_habitat', 'moon_hydroponics', 'moon_lab'] },
  { id: 'power', name: G.power, members: ['moon_solar', 'moon_battery'] },
  { id: 'domes', name: G.domes, members: ['moon_dome7', 'moon_dome11'] },
  { id: 'industry', name: G.industry, members: ['moon_workshop', 'moon_icemine', 'moon_fuelplant', 'moon_airplant', 'moon_soilmine', 'moon_smelter'] },
  { id: 'storage', name: G.storage, members: ['moon_tank', 'moon_store'] },
  { id: 'transport', name: G.transport, members: ['moon_freight', 'mars_pad', 'mars_lander'] },
];
/** (Mars has a lander and a pad of its own) */
const marsTool = (id: ModuleId): ToolId => (id === 'lander' || id === 'pad' ? `mars_${id}` : moduleTool(id));
const GROUPED = MARS_GROUPS.flatMap((g) => g.members);
/** ... after them any module in no group, and a dome's rooms, which are all there is while one is open (moonui.ts). */
export const MARS_TOOLS: readonly ToolId[] = [
  'query',
  'bulldozer',
  ...GROUPED,
  ...MARS_BASE.modules
    .filter(placed)
    .map(marsTool)
    .filter((id) => !GROUPED.includes(id)),
  ...ROOM_IDS.map(roomTool),
];

/** What tool `id` is called on the Moon, or on Mars (`world`). The bulldozer is "Pick up" there: what it takes up goes back into the cargo. */
export function moonToolName(id: ToolId, world?: BaseWorld): string {
  const mod = moduleOfKind(TOOLS[id].custom ?? '');
  return mod ? cargoName(mod, world) : id === 'bulldozer' ? copy.moonPanel.moonToolbar.pickUp : TOOLS[id].name;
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
/** What of a picture isn't clear. */
function inkOf(img: HTMLImageElement): { x: number; y: number; w: number; h: number } {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  const { data } = g.getImageData(0, 0, c.width, c.height);
  let [x0, y0, x1, y1] = [c.width, c.height, 0, 0];
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < c.width; x++)
      if (data[(y * c.width + x) * 4 + 3] > 128) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: 0, y: 0, w: c.width, h: c.height };
}
/** A building's own picture (`image`: an images key under /assets/buildings, Mars's module art) as an icon, whole and
 *  centred in the box, pixels kept sharp; `trim`: without the clear margin round it. */
export function paintArtIcon(c: HTMLCanvasElement, image: string, css = ART, ground?: string, trim = false): void {
  const box = Math.round(css * iconDpr());
  c.width = c.height = box;
  const img = new Image();
  img.onload = () => {
    const from = trim ? inkOf(img) : { x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight };
    const k = Math.min(box / from.w, box / from.h);
    const w = Math.round(from.w * k),
      h = Math.round(from.h * k);
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, box, box);
    if (ground) {
      g.fillStyle = ground;
      g.fillRect(0, 0, box, box);
    }
    g.imageSmoothingEnabled = false;
    g.drawImage(img, from.x, from.y, from.w, from.h, Math.round((box - w) / 2), Math.round((box - h) / 2), w, h);
  };
  img.src = versioned(`/assets/buildings/${image}.png`);
}
