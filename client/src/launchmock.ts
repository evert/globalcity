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
  open: Place[];
  base: BaseId[];
  done: string[];
  crewOk: boolean;
}
const CITIES: City[] = [
  {
    name: 'Established city',
    funds: 48e6,
    steel: 320,
    open: ['orbit', 'moon', 'mars', 'venus', 'deep'],
    base: ['moon', 'mars'],
    done: ['probe', 'crewed', 'comms', 'mars', 'marsrover', 'venusprobe'],
    crewOk: true,
  },
  {
    name: 'Mars base just started',
    funds: 14e6,
    steel: 60,
    open: ['orbit', 'moon', 'mars', 'venus', 'deep'],
    base: ['moon', 'mars'],
    done: ['probe', 'crewed', 'weather', 'mars', 'marsrover'],
    crewOk: false,
  },
  { name: 'New spaceport', funds: 1.1e6, steel: 500, open: ['orbit'], base: [], done: [], crewOk: false },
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
const sizeOf = (k: MissionKind): Size => (MISSIONS[k].earthOrbit ? 'small' : 'medium');

// ---- pictures ----
const PAL: Record<string, string[]> = {
  orbit: ['#0d2a52', '#1d5a9c', '#3f8fd0', '#d9ecf7'],
  moon: ['#34353b', '#6d6e74', '#a3a3a6', '#d8d7d2'],
  mars: ['#3f170f', '#8a3b1f', '#c4643a', '#eba878'],
  venus: ['#4d3413', '#a8762d', '#dcb05c', '#f8e3a8'],
  deep: ['#3a2a55', '#6b4f93', '#a586c8', '#e0c9ef'],
  sunprobe: ['#c24a08', '#f08a1a', '#ffc53d', '#fff3b8'],
  mercuryprobe: ['#2f2a28', '#635a55', '#978c84', '#c9beb4'],
  jupiterprobe: ['#4a2d1c', '#a8713f', '#d9ad78', '#f6e6c8'],
  saturnprobe: ['#4b3a1b', '#a48644', '#d8bd78', '#f5e7ba'],
  uranusprobe: ['#17444e', '#4695a3', '#86ccd4', '#d4f3f3'],
  neptuneprobe: ['#101f5c', '#2a4fb4', '#4e80e0', '#a9ccfa'],
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** A small dithered planet, 40 art px. */
function planet(id: string, r = 14): HTMLCanvasElement {
  const c = el('canvas', { 'aria-hidden': 'true' });
  c.width = c.height = 40;
  const g = c.getContext('2d')!,
    pal = PAL[id] ?? PAL.moon;
  const bands = ['jupiterprobe', 'saturnprobe', 'venus'].includes(id);
  const ring = (front: boolean): void => {
    if (id !== 'saturnprobe') return;
    for (let a = 0; a < 720; a++) {
      const t = (a * Math.PI) / 360;
      if (Math.sin(t) > 0 !== front) continue;
      for (const k of [15, 16, 18]) {
        g.fillStyle = k === 16 ? pal[2] : pal[1];
        g.fillRect(Math.round(20 + Math.cos(t) * k - 0.5), Math.round(20 + Math.sin(t) * k * 0.3 - Math.cos(t) * 4 - 0.5), 1, 1);
      }
    }
  };
  if (id === 'saturnprobe') r = 10;
  ring(false);
  for (let y = -r; y < r; y++)
    for (let x = -r; x < r; x++) {
      const px = x + 0.5,
        py = y + 0.5;
      if (px * px + py * py > r * r) continue;
      const z = Math.sqrt(r * r - px * px - py * py) / r;
      let l = id === 'sunprobe' ? 0.35 + z * 0.65 : (-px * 0.5 - py * 0.55) / r + z * 0.67;
      if (bands) l += Math.sin((py + px * 0.25) * 1.3) * 0.13;
      else if (id !== 'sunprobe' && id !== 'uranusprobe') l += (Math.sin(px * 0.9 + py * 0.4 + r) * Math.cos(py * 0.75 - px * 0.35) > 0.35 ? -1 : 0.25) * 0.2;
      const v = Math.max(0, Math.min(3, Math.floor(l * 3.4 + BAYER[((y + 40) % 4) * 4 + ((x + 40) % 4)] / 16 - 0.4)));
      g.fillStyle = pal[v];
      // (the Earth's land)
      if (id === 'orbit' && v > 0 && Math.sin(px * 0.45 + 1) * Math.cos(py * 0.38 - px * 0.12) > 0.3) g.fillStyle = v > 1 ? '#5fa04a' : '#2f6432';
      g.fillRect(20 + x, 20 + y, 1, 1);
    }
  ring(true);
  return c;
}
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
  k === 'marsrover'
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
  return [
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

const LOCK: Record<string, string> = { weather: 'probe', comms: 'probe', crewed: 'probe' };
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

/** The first mission there not flown yet. */
const fresh = (p: Place): MissionKind => FIXED[p].find((k) => !city.done.includes(k)) ?? FIXED[p][0];

function draw(): void {
  const base = (place === 'moon' || place === 'mars') && city.base.includes(place) ? (place as BaseId) : null;
  if (!base) mode = 'fixed';
  const kinds = FIXED[place];
  if (!kinds.includes(picked)) picked = fresh(place);
  panel.classList.toggle('mars', place === 'mars');
  dest.replaceChildren(
    ...PLACES.map(([id, name]) => {
      const b = el('button', { type: 'button', class: id === place ? 'on' : '' }, planet(id), name);
      b.disabled = !city.open.includes(id);
      b.onclick = () => ((place = id), (picked = fresh(id)), (mode = 'base'), (open = null), (body.scrollTop = 0), draw());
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
  foot.replaceChildren(
    ...(w && packing
      ? [
          el(
            'div',
            { class: 'lm-load' },
            el('span', { class: 'muted', text: 'Payload' }),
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
    place = c.open.includes(place) ? place : c.open[0];
    picked = fresh(place);
    mode = 'base';
    for (const x of bar.querySelectorAll('.btn')) x.classList.toggle('primary', x === b);
    draw();
  };
  bar.append(b);
}
document.body.append(bar, panel);
draw();
