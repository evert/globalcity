import { POWER_KINDS, crimeWord, type Co2Month, type PowerMonth, type PowerSourceKind, type RatesMonth, copy } from '@globalcity/shared';
// The graphs in the World panel's stats tab (world population, warming): one series over game years, inline SVG
// (a 2px line over a faint area, recessive grid, a crosshair and tooltip on hover or touch).
const W = 560,
  H = 170,
  PAD = { l: 44, r: 12, t: 10, b: 22 };
const NS = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** Short axis label for a round number: 600M, 1.5B, 20k. */
function axisLabel(v: number): string {
  const f = (x: number, u: string) => `${+x.toFixed(1)}${u}`;
  return v >= 1e9 ? f(v / 1e9, 'B') : v >= 1e6 ? f(v / 1e6, 'M') : v >= 1e3 ? f(v / 1e3, 'k') : String(v);
}

/** Round step for about `n` ticks over `span` (1, 2, 5 x 10^k). */
function niceStep(span: number, n: number): number {
  const raw = span / n,
    p = 10 ** Math.floor(Math.log10(raw)),
    f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
}

export interface LineChartText {
  /** the y axis labels */
  axis: (v: number) => string;
  /** the tooltip for a point */
  tip: (year: number, v: number) => string;
  /** what the chart shows, for screen readers, from its first and last point */
  label: (first: [number, number], last: [number, number]) => string;
}

/** World population: people over the years. */
export const populationChart = (points: readonly [number, number][], fmtCompact: (n: number) => string): HTMLElement =>
  lineChart(points, {
    axis: axisLabel,
    tip: (t, v) => copy.charts.populationChart.tip.people(Math.round(t), v),
    label: (a, b) => copy.charts.populationChart.label.worldPopulationFrom(Math.round(a[0]), Math.round(b[0]), fmtCompact(a[1]), fmtCompact(b[1])),
  });

/** One city's population over the years (the hidden City history dialog). */
export const cityPopulationChart = (points: readonly [number, number][], city: string, fmtCompact: (n: number) => string): HTMLElement =>
  lineChart(points, {
    axis: axisLabel,
    tip: (t, v) => copy.charts.cityPopulationChart.tip.people(Math.floor(t), v),
    label: (a, b) => copy.charts.cityPopulationChart.label.sPopulationFrom(city, Math.floor(a[0]), Math.floor(b[0]), fmtCompact(a[1]), fmtCompact(b[1])),
  });

/** One city's funds over the years, with that year's or month's net in the tooltip (`income`: by game year). */
export const cityFundsChart = (
  points: readonly [number, number][],
  income: ReadonlyMap<number, { amount: number; per: 'year' | 'month' }>,
  city: string,
): HTMLElement =>
  lineChart(points, {
    axis: (v) => `$${axisLabel(v)}`,
    tip: (t, v) => {
      const inc = income.get(t);
      const sign = !inc ? '' : copy.charts.cityFundsChart.tip.that(inc.amount, Math.abs(inc.amount), inc.per);
      return `${Math.floor(t)} · $${v.toLocaleString('en-US')}${sign}`;
    },
    label: (a, b) => copy.charts.cityFundsChart.label.sFundsFrom(city, Math.floor(a[0]), Math.floor(b[0]), a[1], b[1]),
  });

/** Plant colours (a categorical set, checked for colour-blind separation on the dark panel), in stacking order. */
export const POWER_COLOURS: Record<PowerSourceKind, string> = {
  coal: '#a8613a',
  nuclear: '#b89a16',
  wind: '#2f9bbb',
  offshore: '#5068e0',
  solar: '#d46f25',
  tidal: '#8a6fd0',
  fusion: '#3f9e6b',
};
const POWER_NAMES: Record<PowerSourceKind, string> = {
  coal: copy.charts.powerNames.coal,
  nuclear: copy.charts.powerNames.nuclear,
  wind: copy.charts.powerNames.wind,
  offshore: copy.charts.powerNames.offshore,
  solar: copy.charts.powerNames.solar,
  tidal: copy.charts.powerNames.tidal,
  fusion: copy.charts.powerNames.fusion,
};

/** A city's power over the years: what each kind of plant made, stacked, and what its zones used as a line on top. */
export const powerChart = (months: readonly PowerMonth[], fmt: (mw: number) => string): HTMLElement =>
  stackedChart(
    months.map((m) => ({ t: m.t, v: m.made, line: m.used })),
    { kinds: POWER_KINDS, colours: POWER_COLOURS, names: POWER_NAMES, fmt, lineName: copy.charts.powerChart.lineName.inUse },
    (p, total) => copy.charts.powerChart.inUse(fmt(p.line ?? 0), fmt(total)),
    (a, b, total) => copy.charts.powerChart.powerFrom(Math.floor(a.t), Math.floor(b.t), fmt(b.line ?? 0), fmt(total)),
  );

/** Emission sources (a categorical set, checked for colour-blind separation on the dark panel; coal as in POWER_COLOURS). */
export const CO2_COLOURS: Record<Co2Source, string> = { coal: '#a8613a', industry: '#8e72d8', traffic: '#3f9a7a' };
export const CO2_NAMES: Record<Co2Source, string> = {
  coal: copy.charts.co2Names.coal,
  industry: copy.charts.co2Names.industry,
  traffic: copy.charts.co2Names.traffic,
};
const CO2_SOURCES: readonly Co2Source[] = ['coal', 'industry', 'traffic'];
export type Co2Source = 'coal' | 'industry' | 'traffic';

/** CO2 a year over time, stacked by source (megatonnes). */
export const co2Chart = (months: readonly Co2Month[], what: string): HTMLElement =>
  stackedChart(
    months.map((m) => ({ t: m.t, v: { coal: m.coal, industry: m.industry, traffic: m.traffic } })),
    { kinds: CO2_SOURCES, colours: CO2_COLOURS, names: CO2_NAMES, fmt: fmtMt },
    (_p, total) => copy.charts.co2Chart.year(fmtMt(total)),
    (a, b, total) => copy.charts.co2Chart.from(what, Math.floor(a.t), Math.floor(b.t), fmtMt(total)),
  );
export const fmtMt = (mt: number): string => copy.charts.fmtMt.mt(mt, Math.round(mt), mt >= 0.1 ? mt.toFixed(1) : mt.toFixed(2));

interface StackPoint<K extends string> {
  t: number;
  v: Partial<Record<K, number>>;
  /** a line drawn over the bands (power in use) */
  line?: number;
}

/** Bands stacked in `kinds` order (the first at the bottom), each a colour, with an optional line on top, a legend, and
 *  a crosshair and tooltip at the nearest point. */
function stackedChart<K extends string>(
  months: readonly StackPoint<K>[],
  o: { kinds: readonly K[]; colours: Record<K, string>; names: Record<K, string>; fmt: (v: number) => string; lineName?: string },
  tipHead: (p: StackPoint<K>, total: number) => string,
  ariaLabel: (a: StackPoint<K>, b: StackPoint<K>, totalNow: number) => string,
): HTMLElement {
  const { colours, names, fmt } = o;
  const wrap = document.createElement('div');
  wrap.className = 'ws-chart';
  if (months.length < 2) {
    wrap.append(Object.assign(document.createElement('p'), { className: 'muted', textContent: copy.charts.stackedChart.graphFillsInAsMonths }));
    return wrap;
  }
  const kinds = o.kinds.filter((k) => months.some((m) => (m.v[k] ?? 0) > 0));
  const made = (m: StackPoint<K>): number => kinds.reduce((n, k) => n + (m.v[k] ?? 0), 0);
  const t0 = months[0].t,
    t1 = months[months.length - 1].t;
  const maxV = Math.max(1, ...months.map((m) => Math.max(made(m), m.line ?? 0)));
  const yStep = niceStep(maxV, 3),
    yMax = Math.ceil(maxV / yStep) * yStep;
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0 || 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (v / yMax) * (H - PAD.t - PAD.b);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ws-chart-svg', role: 'img' });
  const a = months[0],
    b = months[months.length - 1];
  root.setAttribute('aria-label', ariaLabel(a, b, made(b)));
  for (let v = 0; v <= yMax + 1e-9; v += yStep) {
    root.append(svg('line', { x1: PAD.l, x2: W - PAD.r, y1: y(v), y2: y(v), class: v === 0 ? 'ws-axis' : 'ws-grid-line' }));
    const label = svg('text', { x: PAD.l - 6, y: y(v) + 4, class: 'ws-tick', 'text-anchor': 'end' });
    label.textContent = axisLabel(v);
    root.append(label);
  }
  const xStep = Math.max(1, niceStep(t1 - t0 || 1, 4));
  for (let t = Math.ceil(t0 / xStep) * xStep; t <= t1 + 1e-9; t += xStep) {
    const at = x(t),
      anchor = at > W - PAD.r - 16 ? 'end' : at < PAD.l + 16 ? 'start' : 'middle';
    const label = svg('text', { x: at, y: H - 6, class: 'ws-tick', 'text-anchor': anchor });
    label.textContent = String(Math.round(t));
    root.append(label);
  }
  // the bands, stacked in order, a hairline of the panel between them
  const base = months.map(() => 0);
  for (const k of kinds) {
    const top = months.map((m, i) => base[i] + (m.v[k] ?? 0));
    const upper = months.map((m, i) => `${i ? 'L' : 'M'}${x(m.t).toFixed(1)},${y(top[i]).toFixed(1)}`).join('');
    const lower = [...months]
      .reverse()
      .map((m, j) => `L${x(m.t).toFixed(1)},${y(base[months.length - 1 - j]).toFixed(1)}`)
      .join('');
    root.append(svg('path', { d: `${upper}${lower}Z`, fill: colours[k], class: 'ws-band' }));
    top.forEach((v, i) => (base[i] = v));
  }
  if (o.lineName)
    root.append(svg('path', { d: months.map((m, i) => `${i ? 'L' : 'M'}${x(m.t).toFixed(1)},${y(m.line ?? 0).toFixed(1)}`).join(''), class: 'ws-used' }));
  // hover: crosshair and tooltip at the nearest month
  const cross = svg('line', { y1: PAD.t, y2: H - PAD.b, class: 'ws-cross' });
  const dot = svg('circle', { r: 4, class: 'ws-dot' });
  const hover = svg('g', { class: 'ws-hover' });
  hover.append(cross, dot);
  hover.style.display = 'none';
  root.append(hover);
  const tip = document.createElement('div');
  tip.className = 'ws-tip hidden';
  const hit = svg('rect', { x: PAD.l, y: 0, width: W - PAD.l - PAD.r, height: H, fill: 'transparent' });
  root.append(hit);
  const show = (clientX: number) => {
    const r = root.getBoundingClientRect();
    const t = t0 + ((((clientX - r.left) / r.width) * W - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0);
    let m = months[0];
    for (const c of months) if (Math.abs(c.t - t) < Math.abs(m.t - t)) m = c;
    const px = x(m.t),
      py = y(o.lineName ? (m.line ?? 0) : made(m));
    cross.setAttribute('x1', String(px));
    cross.setAttribute('x2', String(px));
    dot.setAttribute('cx', String(px));
    dot.setAttribute('cy', String(py));
    hover.style.display = '';
    const parts = kinds.filter((k) => (m.v[k] ?? 0) > 0).map((k) => `${names[k]} ${fmt(m.v[k]!)}`);
    tip.textContent = `${Math.floor(m.t)} · ${tipHead(m, made(m))}${parts.length ? ` · ${parts.join(', ')}` : ''}`;
    tip.classList.remove('hidden');
    const left = (px / W) * r.width;
    tip.style.left = `${Math.min(Math.max(left, 90), r.width - 90)}px`;
    tip.style.top = `${(py / H) * r.height}px`;
  };
  const hide = () => {
    hover.style.display = 'none';
    tip.classList.add('hidden');
  };
  hit.addEventListener('pointermove', (e) => show(e.clientX));
  hit.addEventListener('pointerdown', (e) => show(e.clientX));
  hit.addEventListener('pointerleave', hide);
  const legend = document.createElement('div');
  legend.className = 'ws-legend';
  const key = (cls: string, name: string, colour?: string): HTMLElement => {
    const k = document.createElement('span');
    k.className = 'ws-key';
    const sw = document.createElement('i');
    sw.className = cls;
    if (colour) sw.style.background = colour;
    k.append(sw, name);
    return k;
  };
  legend.append(...(o.lineName ? [key('ws-key-used', o.lineName)] : []), ...kinds.map((k) => key('ws-key-band', names[k], colours[k])));
  wrap.append(root, tip, legend);
  return wrap;
}

/** Warming since 1900 over the years, degC. */
export const warmingChart = (points: readonly [number, number][]): HTMLElement =>
  lineChart(points, {
    axis: (v) => (Math.abs(v) < 1e-9 ? '0' : `${v > 0 ? '+' : ''}${+v.toFixed(2)}°`),
    tip: (t, v) => `${Math.round(t)} · ${v >= 0 ? '+' : ''}${v.toFixed(2)} °C`,
    label: (a, b) => copy.charts.warmingChart.label.warmingSince1900(Math.round(a[0]), Math.round(b[0]), b[1].toFixed(2)),
  });

/** One series over game years (`points` oldest first), or a note while there is too little. */
export function lineChart(points: readonly [number, number][], text: LineChartText): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ws-chart';
  if (points.length < 2) {
    wrap.append(Object.assign(document.createElement('p'), { className: 'muted', textContent: copy.charts.lineChart.graphFillsInAsYears }));
    return wrap;
  }
  const t0 = points[0][0],
    t1 = points[points.length - 1][0];
  const maxV = Math.max(...points.map((p) => p[1])),
    minV = Math.min(0, ...points.map((p) => p[1]));
  const yStep = niceStep(maxV - minV > 0 ? maxV - minV : 1, 3),
    yMax = Math.max(yStep, Math.ceil(maxV / yStep) * yStep),
    yMin = Math.floor(minV / yStep) * yStep;
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0 || 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - ((v - yMin) / (yMax - yMin)) * (H - PAD.t - PAD.b);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ws-chart-svg', role: 'img' });
  root.setAttribute('aria-label', text.label(points[0], points[points.length - 1]));
  // grid and axes: hairlines in a recessive ink, labels in the muted text colour
  for (let v = yMin; v <= yMax + 1e-9; v += yStep) {
    root.append(svg('line', { x1: PAD.l, x2: W - PAD.r, y1: y(v), y2: y(v), class: Math.abs(v) < 1e-9 ? 'ws-axis' : 'ws-grid-line' }));
    const label = svg('text', { x: PAD.l - 6, y: y(v) + 4, class: 'ws-tick', 'text-anchor': 'end' });
    label.textContent = text.axis(v);
    root.append(label);
  }
  const xStep = Math.max(1, niceStep(t1 - t0 || 1, 4));
  for (let t = Math.ceil(t0 / xStep) * xStep; t <= t1 + 1e-9; t += xStep) {
    const at = x(t),
      anchor = at > W - PAD.r - 16 ? 'end' : at < PAD.l + 16 ? 'start' : 'middle';
    const label = svg('text', { x: at, y: H - 6, class: 'ws-tick', 'text-anchor': anchor });
    label.textContent = String(Math.round(t));
    root.append(label);
  }
  // the series: a faint area under a 2px line
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  root.append(svg('path', { d: `${line}L${x(t1).toFixed(1)},${y(0)}L${x(t0).toFixed(1)},${y(0)}Z`, class: 'ws-area' }));
  root.append(svg('path', { d: line, class: 'ws-line' }));
  // hover: crosshair, marker and tooltip at the nearest point
  const cross = svg('line', { y1: PAD.t, y2: H - PAD.b, class: 'ws-cross' });
  const dot = svg('circle', { r: 4, class: 'ws-dot' });
  const hover = svg('g', { class: 'ws-hover' });
  hover.append(cross, dot);
  hover.style.display = 'none';
  root.append(hover);
  const tip = document.createElement('div');
  tip.className = 'ws-tip hidden';
  const hit = svg('rect', { x: PAD.l, y: 0, width: W - PAD.l - PAD.r, height: H, fill: 'transparent' });
  root.append(hit);
  const show = (clientX: number) => {
    const r = root.getBoundingClientRect();
    const t = t0 + ((((clientX - r.left) / r.width) * W - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0);
    let bi = 0;
    for (let i = 0; i < points.length; i++) if (Math.abs(points[i][0] - t) < Math.abs(points[bi][0] - t)) bi = i;
    const best = points[bi];
    const px = x(best[0]),
      py = y(best[1]);
    cross.setAttribute('x1', String(px));
    cross.setAttribute('x2', String(px));
    dot.setAttribute('cx', String(px));
    dot.setAttribute('cy', String(py));
    hover.style.display = '';
    tip.textContent = text.tip(best[0], best[1]);
    tip.classList.remove('hidden');
    const left = (px / W) * r.width;
    tip.style.left = `${Math.min(Math.max(left, 70), r.width - 70)}px`;
    tip.style.top = `${(py / H) * r.height}px`;
  };
  const hide = () => {
    hover.style.display = 'none';
    tip.classList.add('hidden');
  };
  hit.addEventListener('pointermove', (e) => show(e.clientX));
  hit.addEventListener('pointerdown', (e) => show(e.clientX));
  hit.addEventListener('pointerleave', hide);
  wrap.append(root, tip);
  return wrap;
}

/** A city's rates (a categorical set, checked for colour-blind separation on the dark panel; school and park dashed as
 *  well, as crime and park are close for deutan eyes). */
type Rate = 'crime' | 'traffic' | 'school' | 'park';
const RATES: readonly { k: Rate; name: string; colour: string; dash?: string }[] = [
  { k: 'crime', name: copy.charts.rates.crime.name, colour: '#d9534f' },
  { k: 'traffic', name: copy.charts.rates.traffic.name, colour: '#b89a16' },
  { k: 'school', name: copy.charts.rates.school.name, colour: '#5068e0', dash: '6 3' },
  { k: 'park', name: copy.charts.rates.park.name, colour: '#3f9a7a', dash: '2 3' },
];

/** A city's crime, traffic, schools and parks over time: shares on one 0-100% axis, a line each, with a legend and a
 *  crosshair and tooltip giving every value at the nearest month. */
export function ratesChart(months: readonly RatesMonth[], city: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ws-chart';
  if (months.length < 2) {
    wrap.append(Object.assign(document.createElement('p'), { className: 'muted', textContent: copy.charts.ratesChart.graphFillsInAsMonths }));
    return wrap;
  }
  const rates = RATES.filter((r) => months.some((m) => m[r.k] !== undefined));
  const pct = (v: number): string => `${Math.round(v * 100)}%`;
  // crime in words: the game's crime level isn't a real-world rate (crime.ts)
  const value = (k: Rate, v: number): string => (k === 'crime' ? crimeWord(v) : pct(v));
  const t0 = months[0].t,
    t1 = months[months.length - 1].t;
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0 || 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - Math.max(0, Math.min(1, v)) * (H - PAD.t - PAD.b);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ws-chart-svg', role: 'img' });
  const last = months[months.length - 1];
  root.setAttribute(
    'aria-label',
    copy.charts.ratesChart.from(
      city,
      Math.floor(t0),
      Math.floor(t1),
      rates.map((r) => `${r.name.toLowerCase()} ${last[r.k] === undefined ? copy.charts.ratesChart.notYet : value(r.k, last[r.k]!)}`).join(', '),
    ),
  );
  for (let v = 0; v <= 1 + 1e-9; v += 0.5) {
    root.append(svg('line', { x1: PAD.l, x2: W - PAD.r, y1: y(v), y2: y(v), class: v === 0 ? 'ws-axis' : 'ws-grid-line' }));
    const label = svg('text', { x: PAD.l - 6, y: y(v) + 4, class: 'ws-tick', 'text-anchor': 'end' });
    label.textContent = pct(v);
    root.append(label);
  }
  const xStep = Math.max(1, niceStep(t1 - t0 || 1, 4));
  for (let t = Math.ceil(t0 / xStep) * xStep; t <= t1 + 1e-9; t += xStep) {
    const at = x(t),
      anchor = at > W - PAD.r - 16 ? 'end' : at < PAD.l + 16 ? 'start' : 'middle';
    const label = svg('text', { x: at, y: H - 6, class: 'ws-tick', 'text-anchor': anchor });
    label.textContent = String(Math.round(t));
    root.append(label);
  }
  // a 2px line each, broken where a rate wasn't kept (school and park before they were judged)
  for (const r of rates) {
    let d = '',
      pen = false;
    for (const m of months) {
      const v = m[r.k];
      if (v === undefined) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${x(m.t).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    root.append(svg('path', { d, class: 'ws-rate', stroke: r.colour, ...(r.dash ? { 'stroke-dasharray': r.dash } : {}) }));
  }
  const cross = svg('line', { y1: PAD.t, y2: H - PAD.b, class: 'ws-cross' });
  const hover = svg('g', { class: 'ws-hover' });
  hover.append(cross);
  hover.style.display = 'none';
  root.append(hover);
  const tip = document.createElement('div');
  tip.className = 'ws-tip hidden';
  const hit = svg('rect', { x: PAD.l, y: 0, width: W - PAD.l - PAD.r, height: H, fill: 'transparent' });
  root.append(hit);
  const show = (clientX: number) => {
    const rect = root.getBoundingClientRect();
    const t = t0 + ((((clientX - rect.left) / rect.width) * W - PAD.l) / (W - PAD.l - PAD.r)) * (t1 - t0);
    let m = months[0];
    for (const c of months) if (Math.abs(c.t - t) < Math.abs(m.t - t)) m = c;
    const px = x(m.t);
    cross.setAttribute('x1', String(px));
    cross.setAttribute('x2', String(px));
    hover.replaceChildren(cross);
    for (const r of rates) {
      const v = m[r.k];
      if (v !== undefined) hover.append(svg('circle', { r: 4, cx: px, cy: y(v), class: 'ws-rate-dot', fill: r.colour }));
    }
    hover.style.display = '';
    // a line each (four don't fit across)
    tip.textContent = [String(Math.floor(m.t)), ...rates.filter((r) => m[r.k] !== undefined).map((r) => `${r.name} ${value(r.k, m[r.k]!)}`)].join('\n');
    tip.style.whiteSpace = 'pre';
    tip.style.maxWidth = 'none';
    tip.classList.remove('hidden');
    tip.style.left = `${Math.min(Math.max((px / W) * rect.width, 100), rect.width - 100)}px`;
    tip.style.top = `${rect.height * 0.75}px`; // (the box sits above this: inside the chart)
  };
  const hide = () => {
    hover.style.display = 'none';
    tip.classList.add('hidden');
  };
  hit.addEventListener('pointermove', (e) => show(e.clientX));
  hit.addEventListener('pointerdown', (e) => show(e.clientX));
  hit.addEventListener('pointerleave', hide);
  const legend = document.createElement('div');
  legend.className = 'ws-legend';
  for (const r of rates) {
    const k = document.createElement('span');
    k.className = 'ws-key';
    const sw = document.createElementNS(NS, 'svg');
    sw.setAttribute('width', '18');
    sw.setAttribute('height', '6');
    sw.append(svg('line', { x1: 0, x2: 18, y1: 3, y2: 3, stroke: r.colour, 'stroke-width': 2, ...(r.dash ? { 'stroke-dasharray': r.dash } : {}) }));
    k.append(sw, r.name);
    legend.append(k);
  }
  wrap.append(root, tip, legend);
  return wrap;
}
