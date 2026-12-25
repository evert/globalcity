// The page: the clock, the hand on the land, and the panels.
import SHEET from '../../../client/public/assets/micropolis/tiles.png';
import { Painter, cropIcon, drawBuilding } from './paint.ts';
import {
  COST,
  CROP,
  CROPS,
  DEBT,
  Farm,
  H,
  HA,
  LOT_H,
  LOT_W,
  LOTS,
  LOTS_X,
  MONTH,
  N,
  PLACES,
  PUMP_REACH,
  TICKS,
  W,
  YEAR,
  dayOf,
  lotOf,
  start,
  yearOf,
  type Field,
  type State,
  type Step,
} from './sim.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** steps a second: a year in 30 minutes (the city's clock), in 4, in 1 */
const SPEEDS = [0, (YEAR * TICKS) / 1800, (YEAR * TICKS) / 240, (YEAR * TICKS) / 60];
const KEY = 'globalcity.farm';
const cash = (n: number): string => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const short = (n: number): string => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n / 1000)).toLocaleString('en-US')}k`;
const pct = (v: number): string => `${Math.round(v * 100)}%`;
const icons = Object.fromEntries([...CROPS.map((c) => c.id), 'rest'].map((id) => [id, cropIcon(id)]));
const nameOf = (s: Step): string => (s === 'rest' ? 'Rest' : CROP[s].name);
const letter = (f: Field): string => {
  const n = f.id - 1;
  return String.fromCharCode(65 + (n % 26)) + (n >= 26 ? Math.floor(n / 26) : '');
};

type Hand = 'look' | 'field' | 'remove' | 'lot' | 'silo' | 'pump';
type View = 'farm' | 'water' | 'food' | 'pests' | 'ground';
let farm: Farm;
let painter: Painter;
let hand: Hand = 'look',
  view: View = 'farm',
  speed = 2,
  picked = 0,
  open = -1,
  over = -1,
  from = -1,
  dirty = true;

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null;
    if (s?.v === 1) return s;
  } catch {
    /* a broken save: a new farm */
  }
  return start(new URLSearchParams(location.search).get('place') ?? 'norfolk');
}
function save(): void {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify(farm.s, (_, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v)),
    );
  } catch {
    /* no room: the farm lasts as long as the page */
  }
}

// ---- the land ----
const canvas = $<HTMLCanvasElement>('view'),
  g = canvas.getContext('2d')!;
const RAMP: Record<Exclude<View, 'farm'>, [string, string]> = {
  water: ['#d9a35a', '#2f7fe0'],
  food: ['#c9a27a', '#2f9a48'],
  pests: ['#3f7a48', '#e0402c'],
  ground: ['#7a4f38', '#f0d48c'],
};
const hexMix = (a: string, b: string, t: number): string =>
  `rgb(${[1, 3, 5].map((k) => Math.round(parseInt(a.slice(k, k + 2), 16) * (1 - t) + parseInt(b.slice(k, k + 2), 16) * t)).join()})`;
const shade = (v: number): string =>
  view !== 'pests'
    ? hexMix(...RAMP[view as 'water'], v)
    : v < 0.35
      ? hexMix('#3f7a48', '#e8c040', v / 0.35)
      : hexMix('#e8c040', '#d8281c', Math.min(1, (v - 0.35) / 0.5));
function measure(i: number): number {
  const s = farm.s;
  if (view === 'water') return s.water[i] / farm.ground.holds[i];
  if (view === 'food') return Math.min(1, s.food[i] / 200);
  if (view === 'ground') return farm.ground.sand[i];
  return s.crop[i] ? s.pests[s.crop[i] - 1][i] : Math.max(...s.pests.map((p) => p[i]));
}
/** What the page shows, in tiles: the farm with some land around it, or everything while buying land. */
const cam = { x: 0, y: 0, w: 0 };
function frameFarm(dt: number): void {
  const lots = farm.s.lots,
    xs = lots.map((l) => l % LOTS_X),
    ys = lots.map((l) => Math.floor(l / LOTS_X));
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs) + 1,
    y0 = Math.min(...ys),
    y1 = Math.max(...ys) + 1;
  const span = hand === 'lot' ? LOTS_X : Math.min(LOTS_X, Math.max(x1 - x0, y1 - y0) + 0.7);
  const w = span * LOT_W,
    h = span * LOT_H,
    x = Math.min(W - w, Math.max(0, ((x0 + x1) / 2) * LOT_W - w / 2)),
    y = Math.min(H - h, Math.max(0, ((y0 + y1) / 2) * LOT_H - h / 2));
  const t = cam.w ? 1 - Math.exp(-dt * 9) : 1;
  cam.x += (x - cam.x) * t;
  cam.y += (y - cam.y) * t;
  cam.w += (w - cam.w) * t;
}
const box = (): [number, number, number, number] => [from % W, Math.floor(from / W), over % W, Math.floor(over / W)];

function draw(part: number): void {
  const s = farm.s;
  painter.paint(part);
  const cw = canvas.width,
    ch = canvas.height,
    k = cw / cam.w;
  g.imageSmoothingEnabled = false;
  g.setTransform(1, 0, 0, 1, -cam.x * k, -cam.y * k);
  g.drawImage(painter.canvas, 0, 0, W * k, H * k);
  if (view !== 'farm')
    for (let i = 0; i < N; i++) {
      if (farm.ground.wet[i]) continue;
      g.globalAlpha = farm.owned(i) ? 0.88 : 0.45;
      g.fillStyle = shade(measure(i));
      g.fillRect((i % W) * k, Math.floor(i / W) * k, k + 0.5, k + 0.5);
    }
  g.globalAlpha = 1;
  // rain and hail
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (view === 'farm' && s.rain > 1 && s.temp >= 0.5) {
    g.strokeStyle = 'rgba(190,215,255,.38)';
    g.lineWidth = Math.max(1, ch / 600);
    g.beginPath();
    const t = performance.now() / 1000;
    for (let n = 0; n < Math.min(260, 40 + s.rain * 9); n++) {
      const x = (((n * 137.5) % 1000) / 1000) * cw,
        y = ((((n * 61.8) % 1000) / 1000 + t * (0.9 + (n % 5) * 0.08)) % 1) * ch;
      g.moveTo(x, y);
      g.lineTo(x - ch / 180, y + ch / 45);
    }
    g.stroke();
  }
  g.setTransform(1, 0, 0, 1, -cam.x * k, -cam.y * k);
  if (s.hail && dayOf(s) - s.hail[0] < 4) {
    const [, x, slope, wide] = s.hail;
    g.fillStyle = 'rgba(235,242,255,.8)';
    const t = performance.now() / 700;
    for (let n = 0; n < 500; n++) {
      const y = ((n * 0.618 + t * (0.8 + (n % 7) * 0.05)) % 1) * H,
        px = x + slope * y + (((n * 7919) % 1000) / 500 - 1) * wide;
      g.fillRect(px * k, y * k, k / 7, k / 7);
    }
  }
  // land that is not the farm's
  g.fillStyle = 'rgba(8,12,20,.3)';
  for (let l = 0; l < LOTS; l++) {
    if (s.lots.includes(l)) continue;
    const x = (l % LOTS_X) * LOT_W,
      y = Math.floor(l / LOTS_X) * LOT_H;
    if (hand !== 'lot' || !farm.canBuyLot(l)) g.fillRect(x * k, y * k, LOT_W * k, LOT_H * k);
    if (hand === 'lot' && farm.canBuyLot(l)) {
      const at = over >= 0 && lotOf(over) === l;
      g.strokeStyle = at ? '#fff' : 'rgba(255,255,255,.6)';
      g.lineWidth = at ? 3 : 1.5;
      g.strokeRect(x * k + 3, y * k + 3, LOT_W * k - 6, LOT_H * k - 6);
      const text = short(farm.lotPrice(l));
      g.font = `600 ${Math.max(12, k * 0.75)}px ui-monospace, monospace`;
      g.textAlign = 'center';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(8,12,20,.85)';
      g.strokeText(text, (x + LOT_W / 2) * k, (y + LOT_H / 2) * k);
      g.fillStyle = s.money >= farm.lotPrice(l) ? '#fff' : '#ff8f8f';
      g.fillText(text, (x + LOT_W / 2) * k, (y + LOT_H / 2) * k);
      g.fillStyle = 'rgba(8,12,20,.3)';
    }
  }
  const outline = (inside: (i: number) => boolean, colour: string, width: number): void => {
    g.strokeStyle = colour;
    g.lineWidth = width;
    g.beginPath();
    for (let i = 0; i < N; i++) {
      if (!inside(i)) continue;
      const x = i % W,
        y = Math.floor(i / W);
      if (y === 0 || !inside(i - W)) {
        g.moveTo(x * k, y * k);
        g.lineTo((x + 1) * k, y * k);
      }
      if (y === H - 1 || !inside(i + W)) {
        g.moveTo(x * k, (y + 1) * k);
        g.lineTo((x + 1) * k, (y + 1) * k);
      }
      if (x === 0 || !inside(i - 1)) {
        g.moveTo(x * k, y * k);
        g.lineTo(x * k, (y + 1) * k);
      }
      if (x === W - 1 || !inside(i + 1)) {
        g.moveTo((x + 1) * k, y * k);
        g.lineTo((x + 1) * k, (y + 1) * k);
      }
    }
    g.stroke();
  };
  outline((i) => farm.owned(i), 'rgba(255,255,255,.55)', 1.5);
  if (picked) outline((i) => s.field[i] === picked, '#fff', 3);
  // the hand
  if (hand === 'pump') outline((i) => farm.hasPipe(i), 'rgba(88,196,255,.8)', 2);
  if (over >= 0 && (hand === 'silo' || hand === 'pump')) {
    const x = over % W,
      y = Math.floor(over / W),
      ok = farm.canPlace(hand, x, y);
    g.save();
    g.globalAlpha = ok ? 0.9 : 0.4;
    g.scale(k / 16, k / 16);
    drawBuilding(g, hand, x * 16, y * 16);
    g.restore();
    g.strokeStyle = ok ? '#7ddc5c' : '#ff5f5f';
    g.lineWidth = 2;
    g.strokeRect(x * k, y * k, k, k * (hand === 'silo' ? 2 : 1));
    if (hand === 'pump') outline((i) => Math.hypot((i % W) - x, Math.floor(i / W) - y) <= PUMP_REACH, 'rgba(88,196,255,.8)', 2);
  }
  if (from >= 0 && over >= 0) {
    const [x0, y0, x1, y1] = box();
    g.strokeStyle = hand === 'remove' ? '#ff5f5f' : '#fff';
    g.fillStyle = hand === 'remove' ? 'rgba(255,95,95,.25)' : 'rgba(255,255,255,.2)';
    g.lineWidth = 2;
    const a: [number, number, number, number] = [Math.min(x0, x1) * k, Math.min(y0, y1) * k, (Math.abs(x1 - x0) + 1) * k, (Math.abs(y1 - y0) + 1) * k];
    g.fillRect(...a);
    g.strokeRect(...a);
  }
  // each field's letter, on its middle tile
  g.font = `600 ${Math.max(11, Math.min(k * 0.7, cw / 60))}px ui-monospace, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [f, i] of middles()) {
    g.lineWidth = 3.5;
    g.strokeStyle = 'rgba(8,12,20,.8)';
    const x = ((i % W) + 0.5) * k,
      y = (Math.floor(i / W) + 0.5) * k;
    g.strokeText(letter(f), x, y);
    g.fillStyle = '#fff';
    g.fillText(letter(f), x, y);
  }
}
let midKey = '',
  mids: [Field, number][] = [];
function middles(): [Field, number][] {
  const key = farm.s.field.join();
  if (key !== midKey) {
    midKey = key;
    mids = farm.s.fields.map((f) => {
      const t = farm.tiles(f),
        x = t.reduce((a, i) => a + (i % W), 0) / t.length,
        y = t.reduce((a, i) => a + Math.floor(i / W), 0) / t.length;
      const far = (i: number): number => Math.hypot((i % W) - x, Math.floor(i / W) - y);
      return [f, t.reduce((a, i) => (far(i) < far(a) ? i : a), t[0])];
    });
  }
  return mids;
}

// ---- the hand ----
const tileAt = (e: PointerEvent): number => {
  const b = canvas.getBoundingClientRect(),
    x = Math.floor(cam.x + ((e.clientX - b.left) / b.width) * cam.w),
    y = Math.floor(cam.y + ((e.clientY - b.top) / b.height) * cam.w * (H / W));
  return Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x));
};
function tag(e?: PointerEvent): void {
  const el = $('tag');
  let text = '';
  if (over >= 0) {
    if (from >= 0) {
      const b = farm.boxed(...box());
      if (hand === 'field') text = `${b.tiles.length * HA} ha${b.cost ? `  ${cash(b.cost)}` : ''}`;
    } else if (view === 'ground') text = farm.ground.wet[over] ? '' : farm.ground.sand[over] > 0.62 ? 'Sand' : farm.ground.sand[over] < 0.38 ? 'Clay' : 'Loam';
    else if (view !== 'farm' && !farm.ground.wet[over]) text = pct(measure(over));
  }
  el.classList.toggle('hidden', !text);
  if (!text || !e) return;
  el.textContent = text;
  const b = canvas.getBoundingClientRect();
  el.style.left = `${Math.min(e.clientX - b.left + 14, b.width - 130)}px`;
  el.style.top = `${Math.max(4, e.clientY - b.top - 34)}px`;
}
canvas.addEventListener('pointerdown', (e) => {
  over = tileAt(e);
  if (hand === 'field' || hand === 'remove') {
    from = over;
    canvas.setPointerCapture(e.pointerId);
  }
  tag(e);
});
canvas.addEventListener('pointermove', (e) => {
  over = tileAt(e);
  tag(e);
});
canvas.addEventListener('pointerleave', () => {
  if (from < 0) over = -1;
  tag();
});
canvas.addEventListener('pointercancel', () => {
  from = over = -1;
  tag();
});
canvas.addEventListener('pointerup', (e) => {
  over = tileAt(e);
  const x = over % W,
    y = Math.floor(over / W);
  if (from >= 0 && hand === 'field') {
    const into = farm.fieldAt(from);
    if (into && from === over) picked = into.id;
    else {
      const b = farm.boxed(...box()),
        f = farm.layOut(b.tiles, b.cost, into);
      if (f) {
        picked = f.id;
        if (!into) open = 0;
      }
    }
  } else if (from >= 0 && hand === 'remove') {
    const [x0, y0, x1, y1] = box(),
      out: number[] = [];
    for (let i = 0; i < N; i++) {
      const ix = i % W,
        iy = Math.floor(i / W);
      if (farm.s.field[i] && ix >= Math.min(x0, x1) && ix <= Math.max(x0, x1) && iy >= Math.min(y0, y1) && iy <= Math.max(y0, y1)) out.push(i);
    }
    farm.takeOut(out);
    if (!farm.s.fields.some((f) => f.id === picked)) picked = 0;
  } else if (hand === 'look') {
    const f = farm.fieldAt(over);
    if (f?.id !== picked) open = -1;
    picked = f?.id ?? 0;
  } else if (hand === 'lot') farm.buyLot(lotOf(over));
  else if ((hand === 'silo' || hand === 'pump') && farm.place(hand, x, y)) hand = 'look';
  from = -1;
  if (e.pointerType !== 'mouse') over = -1;
  tag();
  changed();
});

// ---- the panels ----
const meter = (label: string, v: number, colour: string, text = pct(v)): string =>
  `<div class="row"><span class="lab">${label}</span><span class="meter"><i style="width:${pct(Math.min(1, Math.max(0, v)))};background:${colour}"></i></span><span class="num">${text}</span></div>`;
function fieldPanel(f: Field): string {
  const s = farm.s,
    tiles = farm.tiles(f),
    mean = (v: (i: number) => number, of = tiles): number => of.reduce((a, i) => a + v(i), 0) / (of.length || 1);
  const sown = tiles.filter((i) => s.crop[i]);
  const crop = sown.length ? CROPS[s.crop[sown[0]] - 1] : null;
  const plan = f.plan
    .map(
      (p, k) =>
        `<button data-step="${k}" class="${k === f.at ? 'now' : ''} ${k === open ? 'open' : ''}" title="${nameOf(p)}"><img class="crop" src="${icons[p]}" alt="${nameOf(p)}"></button>`,
    )
    .join('');
  const choose =
    open < 0 || open >= f.plan.length
      ? ''
      : `<div class="pick">${[...CROPS.map((c) => c.id as Step), 'rest' as Step].map((c) => `<button class="btn ${f.plan[open] === c ? 'on' : ''}" data-crop="${c}"><img class="crop" src="${icons[c]}" alt=""><span>${nameOf(c)}<br><small class="muted">${c === 'rest' ? '' : cash(CROP[c].cost * HA * tiles.length)}</small></span></button>`).join('')}${f.plan.length > 1 ? '<button class="btn" data-drop>Remove year</button>' : ''}</div>`;
  const log = f.log.length
    ? `<table>${f.log.map((l) => `<tr><td class="muted">Year ${l.year}</td><td>${nameOf(l.crop)}</td><td class="n">${l.crop === 'rest' ? '' : `${l.perHa.toFixed(1)} t/ha`}</td></tr>`).join('')}</table>`
    : '';
  return `<section><div class="row"><h3>Field ${letter(f)}</h3><span class="muted">${tiles.length * HA} ha</span><span class="gap"></span><button class="btn" data-close>×</button></div>
    <div class="plan">${plan}${f.plan.length < 6 ? '<button data-add>+</button>' : ''}</div>${choose}
    ${
      crop
        ? meter(
            'Growth',
            mean((i) => s.grown[i], sown),
            '#7ddc5c',
          ) +
          meter(
            'Health',
            mean((i) => s.health[i], sown),
            '#ffcf3f',
          )
        : ''
    }
    ${meter(
      'Water',
      mean((i) => s.water[i] / farm.ground.holds[i]),
      '#58a4ff',
    )}
    ${meter(
      'Nutrients',
      mean((i) => Math.min(1, s.food[i] / 200)),
      '#b98a5a',
    )}
    ${sown.length ? `<div class="row"><span>${crop!.name}</span><span class="gap"></span><button class="btn" data-cut ${f.cut ? 'disabled' : ''}>Harvest now</button></div>` : ''}${log}</section>`;
}
function spark(v: number[], normal: number): string {
  if (v.length < 2) return '';
  const lo = Math.min(...v, normal * 0.8),
    hi = Math.max(...v, normal * 1.2);
  const pts = v.map((p, k) => `${((k / 59) * 48).toFixed(1)},${(20 - ((p - lo) / (hi - lo)) * 18).toFixed(1)}`).join(' ');
  return `<svg width="48" height="22"><polyline points="${pts}" fill="none" stroke="#58c4ff" stroke-width="1.5"/></svg>`;
}
function side(): string {
  const s = farm.s,
    f = s.fields.find((x) => x.id === picked);
  const market = CROPS.map(
    (c, k) =>
      `<tr><td><img class="crop" src="${icons[c.id]}" alt=""></td><td>${c.name}</td><td class="n">$${Math.round(farm.price(k))}</td><td>${spark(s.prices[k], c.price)}</td><td class="n">${s.stock[k] >= 0.5 ? `<button class="btn" data-sell="${k}">Sell ${Math.round(s.stock[k])} t</button>` : ''}</td><td class="n"><input type="checkbox" data-auto="${k}" ${s.auto[k] ? 'checked' : ''} aria-label="Sell ${c.name} at harvest"></td></tr>`,
  ).join('');
  const most = Math.max(1, ...s.years.map((y) => Math.abs(y.made)));
  const years = s.years.slice(-20);
  const chart = years
    .map(
      (y, k) =>
        `<rect x="${k * 16}" y="${y.made >= 0 ? 34 - (y.made / most) * 32 : 34}" width="13" height="${Math.max(1, (Math.abs(y.made) / most) * 32)}" fill="${y.made >= 0 ? '#7ddc5c' : '#ff5f5f'}"><title>Year ${y.year}: ${cash(y.made)}</title></rect>`,
    )
    .join('');
  const last = s.years.at(-1);
  return `${f ? fieldPanel(f) : ''}
    <section><table><tr><th style="text-align:left" colspan="3"><h3 style="color:var(--fg)">Market</h3></th><th colspan="3">Sell at harvest</th></tr>${market}</table>
      <div class="row"><span class="muted">Storage</span><span class="gap"></span>${Math.round(farm.stored()).toLocaleString('en-US')} / ${farm.room().toLocaleString('en-US')} t</div></section>
    <section><div class="row"><h3>Tractors</h3><span>${s.tractors.length}</span><span class="gap"></span><button class="btn" data-tractor ${s.money < COST.tractor ? 'disabled' : ''}>Buy ${short(COST.tractor)}</button></div></section>
    ${last ? `<section><div class="row"><h3>Profit</h3><span class="gap"></span><span class="muted">Year ${last.year}</span><span class="${last.made < 0 ? 'bad' : ''}">${cash(last.made)}</span></div><svg width="320" height="68"><line x1="0" x2="320" y1="34" y2="34" stroke="#2a3448"/>${chart}</svg></section>` : ''}
    <section><div class="row"><h3>New farm</h3></div><div class="set">${PLACES.map((p) => `<button class="btn" data-place="${p.id}">${p.name}</button>`).join('')}</div></section>`;
}
let shown = '',
  held = false;
addEventListener('pointerdown', () => (held = true), true);
addEventListener('pointerup', () => setTimeout(() => (held = false)), true);
addEventListener('pointercancel', () => (held = false), true);
function panels(): void {
  const s = farm.s,
    d = dayOf(s) % YEAR;
  $('place').textContent = farm.ground.place.name;
  $('date').textContent = `${MONTHS[Math.floor(d / MONTH)]} ${(d % MONTH) + 1}, year ${yearOf(s)}`;
  $('sky').textContent = `${Math.round(s.temp)}° ${s.rain > 0.5 ? (s.temp < 0.5 ? 'Snow' : 'Rain') : ''}`;
  $('money').textContent = cash(s.money);
  $('money').className = s.money < 0 ? 'bad' : '';
  $('money').title = s.money < 0 ? `Limit ${cash(DEBT)}` : '';
  const news = s.news
    .filter((n) => dayOf(s) - n.day < 25)
    .slice(0, 3)
    .map((n) => `<span>${n.text}</span>`)
    .join('');
  if ($('news').innerHTML !== news) $('news').innerHTML = news;
  const html = side();
  // not under a finger: the button being pressed would be gone
  if (html !== shown && !held) $('side').innerHTML = shown = html;
}
function bars(): void {
  const hands: [Hand, string][] = [
    ['look', 'Select'],
    ['field', 'Field'],
    ['remove', 'Remove field'],
    ['lot', 'Buy land'],
    ['silo', `Silo ${short(COST.silo)}`],
    ['pump', `Pump ${short(COST.pump)}`],
  ];
  $('hands').innerHTML = hands.map(([h, t]) => `<button class="btn ${h === hand ? 'on' : ''}" data-hand="${h}">${t}</button>`).join('');
  const views: [View, string][] = [
    ['farm', 'Farm'],
    ['ground', 'Ground'],
    ['water', 'Water'],
    ['food', 'Nutrients'],
    ['pests', 'Pests'],
  ];
  $('views').innerHTML = views.map(([v, t]) => `<button class="btn ${v === view ? 'on' : ''}" data-view="${v}">${t}</button>`).join('');
  document.querySelectorAll<HTMLElement>('[data-speed]').forEach((b) => b.classList.toggle('on', Number(b.dataset.speed) === speed));
}
function changed(): void {
  held = false;
  dirty = true;
  bars();
  panels();
  save();
}
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('button, input');
  if (!el) return;
  const d = el.dataset,
    s = farm.s,
    f = s.fields.find((x) => x.id === picked);
  if (el.id === 'skip') for (let k = 0; k < YEAR * TICKS; k++) farm.step();
  else if (d.speed) speed = Number(d.speed);
  else if (d.hand) hand = d.hand as Hand;
  else if (d.view) view = d.view as View;
  else if (d.sell) farm.sell(Number(d.sell));
  else if (d.auto) s.auto[Number(d.auto)] = (el as HTMLInputElement).checked;
  else if ('tractor' in d) farm.buyTractor();
  else if (d.place) {
    if (!confirm('Start a new farm?')) return;
    farm = new Farm(start(d.place));
    painter.use(farm);
    hand = 'field';
    picked = 0;
    open = -1;
    midKey = '';
  } else if (f) {
    if ('close' in d) picked = 0;
    else if (d.step) open = open === Number(d.step) ? -1 : Number(d.step);
    else if (d.crop) {
      f.plan[open] = d.crop as Step;
      open = -1;
    } else if ('add' in d) open = f.plan.push('wheat') - 1;
    else if ('drop' in d) {
      f.plan.splice(open, 1);
      if (f.at > open || f.at >= f.plan.length) f.at = Math.max(0, f.at - 1);
      open = -1;
    } else if ('cut' in d) f.cut = true;
  }
  changed();
});

// ---- the clock ----
let last = performance.now(),
  part = 0,
  day = -1,
  told = 0;
function frame(now: number): void {
  const w = Math.round(canvas.clientWidth * devicePixelRatio);
  if (canvas.width !== w) {
    canvas.width = w;
    canvas.height = Math.round((w * H) / W);
  }
  frameFarm(Math.min(0.1, (now - last) / 1000));
  part += Math.min(0.25, (now - last) / 1000) * (from >= 0 ? 0 : SPEEDS[speed]);
  last = now;
  while (part >= 1) {
    farm.step();
    part--;
  }
  if (dirty || day !== dayOf(farm.s)) {
    if (day >= 0 && Math.floor(day / MONTH) !== Math.floor(dayOf(farm.s) / MONTH)) save();
    day = dayOf(farm.s);
    dirty = false;
    painter.paintFields();
  }
  if (now - told > 250) {
    told = now;
    panels();
  }
  draw(part);
  requestAnimationFrame(frame);
}
farm = new Farm(load());
if (!farm.s.fields.length) hand = 'field';
addEventListener('pagehide', save);
const img = new Image();
img.onload = () => {
  painter = new Painter(farm, img);
  bars();
  requestAnimationFrame(frame);
};
img.src = SHEET;
// for looking at it from a script
Object.assign(window, {
  farmTest: {
    get farm() {
      return farm;
    },
    changed,
    cam,
  },
});
