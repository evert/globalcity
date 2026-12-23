// Mock-up of the rethought Launch dialog (Dec 23): a destination, what goes aboard, and one foot for every launch.
// Real art, names and weights; its city is made up, and Launch does nothing. /launch-mock.html on the dev server.
import {
  CABLE,
  GOODS,
  MARS_BASE,
  MISSIONS,
  MODULES,
  cargoName,
  defOf,
  isGoodId,
  isModuleId,
  type CargoId,
  type GoodId,
  type MissionKind,
} from '@globalcity/shared';
import { el } from './dom.ts';
import { CUSTOM_BUILDINGS } from '@globalcity/shared';
import { artOf } from './custom.ts';
import { cargoThumb } from './marsbaseart.ts';
import { hasMoonToolIcon, paintMoonToolIcon } from './moontools.ts';

type Place = 'orbit' | 'moon' | 'mars' | 'venus' | 'deep';
type Size = 'small' | 'medium' | 'heavy';
const STEEL: Record<Size, number> = { small: 10, medium: 25, heavy: 50 };
const PLACES: [Place, string][] = [
  ['orbit', 'Earth orbit'],
  ['moon', 'Moon'],
  ['mars', 'Mars'],
  ['venus', 'Venus'],
  ['deep', 'Deep space'],
];
const BASE = {
  moon: { price: 2_400_000, payload: 30, seats: 4, seatT: 0.1, goods: ['water', 'oxygen', 'food', 'hydrogen', 'he3'] as GoodId[] },
  mars: { price: 6_000_000, payload: 30, seats: 8, seatT: 2.5, goods: ['water', 'oxygen', 'food'] as GoodId[] },
};
type BaseId = keyof typeof BASE;
const MODS: Record<BaseId, CargoId[]> = {
  moon: ['habitat', 'lab', 'hydroponics', 'solar', 'fuelcell', 'icemine', 'he3mine', 'tank', 'garage', 'dish', 'pad', 'cable', 'lander'],
  mars: ['rover', 'habitat', 'lab', 'hydroponics', 'solar', 'battery', 'icemine', 'fuelplant', 'tank', 'store', 'pad', 'cable'],
};
const FIXED: Record<Place, MissionKind[]> = {
  orbit: ['probe', 'weather', 'comms', 'crewed'],
  moon: ['moonprobe' as MissionKind],
  mars: ['mars', 'marsrover'],
  venus: ['venusprobe', 'venus'],
  deep: ['sunprobe', 'mercuryprobe', 'jupiterprobe', 'saturnprobe', 'uranusprobe', 'neptuneprobe'] as MissionKind[],
};

// ---- the made-up cities ----
interface City {
  name: string;
  funds: number;
  steel: number;
  /** the places its mayor has found: the others aren't shown */
  found: Place[];
  base: BaseId[];
  done: string[];
  crewOk: boolean;
}
const CITIES: City[] = [
  {
    name: 'Established city',
    funds: 48e6,
    steel: 320,
    found: ['orbit', 'moon', 'mars', 'venus', 'deep'],
    base: ['moon', 'mars'],
    done: ['probe', 'crewed', 'comms', 'mars', 'marsrover', 'venusprobe'],
    crewOk: true,
  },
  {
    name: 'Mars base just started',
    funds: 14e6,
    steel: 60,
    found: ['orbit', 'moon', 'mars'],
    base: ['moon', 'mars'],
    done: ['probe', 'crewed', 'weather', 'mars', 'marsrover'],
    crewOk: false,
  },
  { name: 'New spaceport', funds: 1.1e6, steel: 500, found: ['orbit', 'moon'], base: [], done: [], crewOk: false },
];
let city = CITIES[0];
let place: Place = 'moon';
let mode: 'base' | 'fixed' = 'base';
let picked: MissionKind = 'probe';
let open: string | null = null;
const packs: Record<BaseId, { crew: number; load: Partial<Record<CargoId, number>> }> = {
  moon: { crew: 2, load: { habitat: 1, solar: 3, oxygen: 100, food: 100 } },
  mars: { crew: 0, load: { rover: 1, battery: 1, habitat: 1, solar: 2, water: 3000 } },
};

// ---- numbers ----
const money = (n: number): string => (n >= 1e6 ? `$${+(n / 1e6).toFixed(2)}M` : `$${Math.round(n / 1000)}k`);
const tons = (t: number): string => (t > 0 && t < 0.95 ? `${Math.round(t * 1000)} kg` : `${+t.toFixed(1)} t`);
const goodStep = (b: BaseId, id: GoodId): number => (b === 'mars' ? 1000 : GOODS[id].packStep);
const goodMax = (b: BaseId, id: GoodId): number => (b === 'mars' ? 10_000 : GOODS[id].landerMax);
const step = (b: BaseId, id: CargoId): number => (isGoodId(id) ? goodStep(b, id) : id === 'cable' ? 10 : 1);
const each = (b: BaseId, id: CargoId): number =>
  isGoodId(id) ? 0.001 : id === 'cable' ? 0.05 : isModuleId(id) ? (b === 'mars' ? defOf(id, MARS_BASE) : MODULES[id]).tonnes : 1;
const STOCK: Partial<Record<CargoId, string>> = { hydrogen: '480 kg', he3: '12 kg' };
const sizeOf = (k: MissionKind): Size => (k === 'lander' ? 'heavy' : MISSIONS[k].earthOrbit ? 'small' : 'medium');

// ---- pictures ----
/** The dithered planets (assets/ui/planets.png, baked by tools/prototype/planets/strip.mjs on branch planet-dither): a row
 *  a body, 60 px a frame; the destinations' turn once in TURN frames. */
const SHEET = ['orbit', 'moon', 'mars', 'venus', 'saturnprobe', 'sunprobe', 'mercuryprobe', 'jupiterprobe', 'uranusprobe', 'neptuneprobe'];
const TURN = 64,
  FRAME_MS = 200;
const sheet = Object.assign(new Image(), { src: '/assets/ui/planets.png' });
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let since = performance.now();
function paintPlanet(c: HTMLCanvasElement): void {
  const f = c.dataset.turns && !still ? Math.floor((performance.now() - since) / FRAME_MS) % TURN : 0;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  g.drawImage(sheet, f * 60, SHEET.indexOf(c.dataset.planet!) * 60 + 5, 60, 50, 0, 0, 60, 50);
}
function planet(id: string, turns = false): HTMLCanvasElement {
  const c = el('canvas', { 'aria-hidden': 'true', 'data-planet': id, ...(turns ? { 'data-turns': '1' } : {}) });
  c.width = 60;
  c.height = 50;
  if (sheet.naturalWidth) paintPlanet(c);
  return c;
}
sheet.onload = () => document.querySelectorAll<HTMLCanvasElement>('[data-planet]').forEach(paintPlanet);
setInterval(() => document.querySelectorAll<HTMLCanvasElement>('[data-turns]').forEach(paintPlanet), FRAME_MS);
/** Part of a sprite, `k` CSS px an art px, in a w x h picture. */
function sprite(src: string, [sx, sy, sw, sh]: number[], w: number, h: number, k = 1): HTMLCanvasElement {
  const c = el('canvas', { 'aria-hidden': 'true' });
  c.width = w;
  c.height = h;
  c.style.width = `${w}px`;
  c.style.height = `${h}px`;
  const im = new Image();
  im.onload = () => {
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.drawImage(im, sx, sy, sw, sh, Math.round((w - sw * k) / 2), Math.round((h - sh * k) / 2), sw * k, sh * k);
  };
  im.src = `/assets/${src}.png`;
  return c;
}
const rocket = (b: BaseId | null, crew: number): HTMLCanvasElement =>
  b === 'mars'
    ? crew
      ? sprite('buildings/marscrew-rocket', [0, 0, 92, 88], 84, 84)
      : sprite('buildings/marscargo-rocket', [0, 0, 84, 84], 84, 84)
    : sprite('buildings/rocket', [0, 0, 64, 68], 84, 84);
const craft = (k: MissionKind): HTMLCanvasElement =>
  k === 'lander'
    ? sprite('buildings/moon_lander', [0, 0, 32, 32], 38, 38)
    : k === 'marsrover'
      ? sprite('buildings/mars-rover', [0, 0, 16, 11], 38, 38, 2)
      : k === 'venus'
        ? sprite('venus-ship', [0, 0, 19, 19], 38, 38, 2)
        : k === 'crewed'
          ? sprite('homeward', [0, 0, 37, 37], 38, 38, 1)
          : sprite('satellite', [0, k === 'comms' ? 38 : k === 'probe' ? 76 : 0, 19, 19], 38, 38, 2);
function thumb(b: BaseId, id: CargoId): HTMLElement {
  if (isGoodId(id)) return el('span', { class: 'mb-icon', text: GOODS[id].icon });
  if (id === 'cable' || (isModuleId(id) && b === 'moon' && hasMoonToolIcon(id))) {
    const c = el('canvas', { class: 'mb-thumb' });
    paintMoonToolIcon(c, id === 'cable' ? 'wire' : (id as 'habitat'));
    return c;
  }
  if (!isModuleId(id)) return cargoThumb(id);
  const own = (MARS_BASE.kinds as Record<string, string>)[id];
  const kind = own ?? artOf(`moon_${id}`, 'mars');
  return el('img', { class: 'mb-thumb', alt: '', src: CUSTOM_BUILDINGS[own ?? '']?.image ?? `/assets/buildings/${kind}.png` });
}

// ---- the dialog ----
const panel = el('div', { id: 'launchPanel', class: 'panel card mb-panel' });
const body = el('div', { class: 'mb-body' }),
  foot = el('div', { class: 'mb-foot' }),
  dest = el('div', { class: 'lm-dest' });
const tabs = el(
  'div',
  { class: 'world-tabs mb-tabs' },
  el('button', { class: 'btn world-tab selected' }, 'Launch'),
  el('button', { class: 'btn world-tab' }, 'Active', el('span', { class: 'mb-tab-n', text: '2' })),
);
panel.append(el('button', { class: 'btn ghost round close' }, '×'), el('h2', { text: 'Spaceport' }), tabs, dest, body, foot);

function stepper(n: number, show: string, less: boolean, more: boolean, set: (d: number) => void, what: string): HTMLElement {
  const b = (t: string, on: boolean, d: number): HTMLButtonElement => {
    const x = el('button', { class: 'btn small', type: 'button', 'aria-label': `${what} ${t}` }, t);
    x.disabled = !on;
    x.onclick = () => (set(d), draw());
    return x;
  };
  return el('span', { class: 'mb-step' }, b('−', less, -1), el('span', { class: `mb-n${n ? ' on' : ''}`, text: show }), b('+', more, 1));
}
function row(id: string, pic: HTMLElement, name: string, t: number, n: number, ctl: HTMLElement, more: string, stock = ''): HTMLElement {
  const nm = el('button', { class: 'nm', type: 'button' }, name, ...(stock ? [el('span', { class: 'stock', text: stock })] : []));
  nm.onclick = () => ((open = open === id ? null : id), draw());
  return el(
    'div',
    { class: `lm-row${n ? ' on' : ''}` },
    pic,
    nm,
    el('span', { class: 't', text: tons(t) }),
    ctl,
    ...(open === id && more ? [el('span', { class: 'more', text: more })] : []),
  );
}
const sect = (t: string): HTMLElement => el('div', { class: 'mb-sect' }, el('h3', { text: t }));

const weigh = (b: BaseId): { crew: number; supplies: number; modules: number; all: number } => {
  const p = packs[b],
    w = { crew: p.crew * BASE[b].seatT, supplies: 0, modules: 0, all: 0 };
  for (const [id, n] of Object.entries(p.load) as [CargoId, number][]) w[isGoodId(id) ? 'supplies' : 'modules'] += n * each(b, id);
  w.all = w.crew + w.supplies + w.modules;
  return w;
};
function pack(b: BaseId): HTMLElement[] {
  const B = BASE[b],
    p = packs[b],
    left = B.payload - weigh(b).all + 1e-9;
  const line = (id: CargoId): HTMLElement => {
    const n = p.load[id] ?? 0,
      s = step(b, id),
      w = each(b, id),
      max = isGoodId(id) ? Math.min(goodMax(b, id), id === 'he3' ? 12 : Infinity) : id === 'lander' ? 1 : Infinity;
    const set = (d: number): void => void (p.load[id] = Math.max(0, n + d * s));
    const more = isModuleId(id) ? (b === 'mars' ? defOf(id, MARS_BASE) : MODULES[id]).blurb : '';
    const show = isGoodId(id) ? String(n / s) : String(n);
    return row(
      id,
      thumb(b, id),
      isGoodId(id) ? GOODS[id].name : id === 'cable' ? CABLE.name : isModuleId(id) ? cargoName(id) : 'Rover',
      (n || s) * w,
      n,
      stepper(n, show, n > 0, n + s <= max && s * w <= left, set, id),
      more,
      STOCK[id] ? `${STOCK[id]} in stock` : '',
    );
  };
  const fill = (name: string, load: Partial<Record<CargoId, number>>): HTMLElement => {
    const x = el('button', { class: 'btn small', type: 'button' }, name);
    x.onclick = () => ((p.load = { ...load }), (p.crew = 0), draw());
    return x;
  };
  return [
    // (Mars only: on the Moon, working out what a base needs is the game)
    ...(b === 'mars' ? [el('div', { class: 'lm-fill' }, ...(MARS_BASE.kits ?? []).map((k, i) => fill(`Starter load ${i + 1}`, k)))] : []),
    sect('Crew'),
    row(
      'crew',
      el('span', { class: 'mb-icon', text: '🧑‍🚀' }),
      'Astronauts',
      (p.crew || 1) * B.seatT,
      p.crew,
      stepper(p.crew, String(p.crew), p.crew > 0, p.crew < B.seats && B.seatT <= left, (d) => void (p.crew += d), 'crew'),
      b === 'mars' ? 'With 14 days of supplies' : '',
    ),
    sect('Supplies'),
    ...B.goods.map(line),
    sect(b === 'mars' ? 'Modules and rovers' : 'Modules'),
    ...MODS[b].map(line),
  ];
}

const LOCK: Record<string, string> = { lander: 'crewed', weather: 'probe', comms: 'probe', crewed: 'probe' };
const lockOf = (k: MissionKind): string =>
  LOCK[k] && !city.done.includes(LOCK[k]) ? `First fly the ${MISSIONS[LOCK[k] as MissionKind].name.toLowerCase()}` : '';
function mission(k: MissionKind): HTMLElement {
  const m = MISSIONS[k],
    lock = lockOf(k),
    done = city.done.includes(k);
  const st = lock ? '🔒' : done ? (m.satellite ? 'In orbit' : '✓') : m.science ? `🔬 ${m.science / 1000}k` : '';
  const b = el(
    'button',
    { class: `lm-m${k === picked ? ' on' : ''}${lock ? ' off' : ''}`, type: 'button' },
    craft(k),
    el('span', {}, m.name, el('small', { text: m.does })),
    el('span', { class: `st${done ? ' ok' : ''}`, text: st }),
  );
  b.onclick = () => ((picked = k), draw());
  return b;
}
function bodyTile(k: MissionKind): HTMLElement {
  const b = el(
    'button',
    { class: `lm-m${k === picked ? ' on' : ''}`, type: 'button' },
    planet(k),
    el('span', { text: MISSIONS[k].name.replace(/ probe$/i, '').replace('Solar watch', 'Sun') }),
  );
  b.onclick = () => ((picked = k), draw());
  return b;
}

/** The missions to a place (the Moon's before a base: the lander, locked). */
const kindsAt = (p: Place): MissionKind[] => (p === 'moon' && !city.base.includes('moon') ? ['lander'] : FIXED[p]);
/** The first mission there not flown yet. */
const fresh = (p: Place): MissionKind => kindsAt(p).find((k) => !city.done.includes(k)) ?? kindsAt(p)[0];

function draw(): void {
  const base = (place === 'moon' || place === 'mars') && city.base.includes(place) ? (place as BaseId) : null;
  if (!base) mode = 'fixed';
  const kinds = kindsAt(place);
  if (!kinds.includes(picked)) picked = fresh(place);
  panel.classList.toggle('mars', place === 'mars');
  dest.replaceChildren(
    ...PLACES.filter(([id]) => city.found.includes(id)).map(([id, name]) => {
      const b = el('button', { type: 'button', class: id === place ? 'on' : '' }, planet(id === 'deep' ? 'saturnprobe' : id, id === place), name);
      b.onclick = () => ((place = id), (since = performance.now()), (picked = fresh(id)), (mode = 'base'), (open = null), (body.scrollTop = 0), draw());
      return b;
    }),
  );
  const top = body.scrollTop;
  const what = (m: 'base' | 'fixed', name: string): HTMLElement => {
    const b = el('button', { class: `btn${mode === m ? ' on' : ''}`, type: 'button' }, name);
    b.onclick = () => ((mode = m), (body.scrollTop = 0), draw());
    return b;
  };
  const packing = base && mode === 'base' ? base : null;
  body.replaceChildren(
    ...(base ? [el('div', { class: 'lm-what' }, what('base', 'Your base'), what('fixed', 'Missions'))] : []),
    ...(packing ? pack(packing) : place === 'deep' ? [el('div', { class: 'lm-bodies' }, ...kinds.map(bodyTile))] : kinds.map(mission)),
  );
  body.scrollTop = top;

  // the foot
  const size: Size = packing ? 'heavy' : sizeOf(picked),
    price = packing ? BASE[packing].price : MISSIONS[picked].price,
    steel = STEEL[size],
    w = packing ? weigh(packing) : null,
    crew = packing ? packs[packing].crew : 0;
  const why =
    !packing && lockOf(picked)
      ? lockOf(picked)
      : !packing && city.done.includes(picked) && picked === 'marsrover'
        ? 'You have a rover on Mars'
        : city.funds < price
          ? 'Not enough money'
          : city.steel < steel
            ? 'Not enough steel'
            : packing === 'mars' && crew && !city.crewOk
              ? 'Not enough fuel on Mars to fly your crew home'
              : '';
  const go = el('button', { class: 'btn primary', type: 'button' }, 'Launch');
  go.disabled = !!why || (!!w && w.all === 0);
  const part = (t: number, color: string): HTMLElement => el('i', { style: `width:${(t / 30) * 100}%;background:${color}` });
  const clear = el('button', { class: 'lm-clear', type: 'button' }, 'Clear');
  clear.onclick = () => (packing && Object.assign(packs[packing], { crew: 0, load: {} }), draw());
  foot.replaceChildren(
    ...(w && packing
      ? [
          el(
            'div',
            { class: 'lm-load' },
            el('span', { class: 'muted', text: 'Payload' }),
            ...(w.all ? [clear] : []),
            el('span', { class: w.all > 29.99 ? 'warn' : '', text: `${+w.all.toFixed(1)} / ${BASE[packing].payload} t` }),
          ),
          el('div', { class: 'lm-bar' }, part(w.crew, '#ffd27a'), part(w.supplies, '#58c4ff'), part(w.modules, '#a9b4c8')),
        ]
      : []),
    ...(why ? [el('p', { class: 'mb-why', text: `⚠ ${why}` })] : []),
    el(
      'div',
      { class: 'lm-foot' },
      rocket(packing, crew),
      el(
        'div',
        { class: 'lm-cost' },
        el('b', { class: city.funds < price ? 'bad' : '', text: money(price) }),
        el('span', { class: city.steel < steel ? 'bad' : '', text: `${steel} t steel` }),
        el('span', { class: 'muted', text: `${city.steel} t in stock` }),
      ),
      go,
    ),
  );
}

const bar = el('div', { id: 'mock' }, el('span', { class: 'muted', text: 'Mock-up city:' }));
for (const c of CITIES) {
  const b = el('button', { class: `btn${c === city ? ' primary' : ''}`, type: 'button' }, c.name);
  b.onclick = () => {
    city = c;
    place = c.found.includes(place) ? place : c.found[0];
    picked = fresh(place);
    mode = 'base';
    for (const x of bar.querySelectorAll('.btn')) x.classList.toggle('primary', x === b);
    draw();
  };
  bar.append(b);
}
document.body.append(bar, panel);
draw();
