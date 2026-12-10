// The rocket designer in the spaceport's Launch panel (moonui.ts; docs/rockets.md): the stages, from the top one down
// as the rocket stands, each with its fuel, engines and tanks (+ and −) and, on the top one, landing legs; then the
// mission's legs as one bar, filled as far as the rocket gets with this payload, and in words where it falls short.
// Everything is worked out here as the design changes (rockets.ts flyDesign); the server decides the same way.
import {
  CLIMB_TWR,
  ENGINES,
  ENGINE_IDS,
  FUEL_NAMES,
  LANDING_TWR,
  LEGS,
  LIFTOFF_TWR,
  MAX_PER_PART,
  MAX_STAGES,
  TANKS,
  TANK_IDS,
  isClimb,
  tankPrice,
  type Fuel,
  type LegId,
  type RocketDesign,
  type RocketReport,
  type RocketStage,
} from '@globalcity/shared';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) e.append(c);
  return e;
}
const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const ms = (v: number): string => `${Math.round(v).toLocaleString('en-US')} m/s`;
const t = (v: number): string => `${v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString('en-US')} t`;

/** A stage's fuel (its first part's; a new stage's: none yet). */
export function stageFuel(s: RocketStage): Fuel | null {
  for (const id of ENGINE_IDS) if (s.engines[id]) return ENGINES[id].fuel;
  for (const id of TANK_IDS) if (s.tanks[id]) return TANKS[id].fuel;
  return null;
}
const FUELS: Fuel[] = ['kerolox', 'hydrolox', 'hypergolic'];

/** The stages, top one first, to edit in place; `changed` after every edit. Landing legs only for a rocket that lands. */
export function stagesEditor(d: RocketDesign, r: RocketReport, lands: boolean, changed: () => void): HTMLElement {
  const wrap = el('div', { class: 'rk-stages' });
  const top = d.stages.length - 1;
  for (let i = top; i >= 0; i--) {
    const s = d.stages[i];
    const st = r.stages[i];
    const fuel = stageFuel(s) ?? (i === 0 ? 'kerolox' : i === top && top > 0 ? 'hypergolic' : 'hydrolox');
    const pick = el('select', { 'aria-label': `Stage ${i + 1}'s fuel` });
    for (const f of FUELS) pick.append(el('option', { value: f, text: FUEL_NAMES[f], ...(f === fuel ? { selected: '' } : {}) }));
    pick.onchange = () => {
      // (a stage burns one fuel: a new one starts it afresh)
      const f = pick.value as Fuel;
      const eng = ENGINE_IDS.find((id) => ENGINES[id].fuel === f)!;
      const tank = TANK_IDS.find((id) => TANKS[id].fuel === f)!;
      d.stages[i] = { engines: { [eng]: 1 }, tanks: { [tank]: 1 }, ...(s.legs ? { legs: true } : {}) };
      changed();
    };
    const failing = r.failStage === i;
    const head = el(
      'div',
      { class: 'rk-head' },
      el('strong', { text: `Stage ${i + 1}${i === top ? ' (top)' : ''}${i === 0 ? ' (first to burn)' : ''}` }),
      pick,
    );
    const rows: HTMLElement[] = [];
    const row = (name: string, n: number, sub: string, set: (n: number) => void): void => {
      const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': `One ${name.toLowerCase()} less` }, '−');
      const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': `One ${name.toLowerCase()} more` }, '+');
      minus.disabled = n <= 0;
      plus.disabled = n >= MAX_PER_PART;
      minus.onclick = () => set(n - 1);
      plus.onclick = () => set(n + 1);
      rows.push(
        el(
          'div',
          { class: 'rk-part' },
          el('span', { text: name }),
          el('span', { class: 'muted', text: sub }),
          minus,
          el('span', { class: 'mb-n', text: String(n) }),
          plus,
        ),
      );
    };
    for (const id of ENGINE_IDS) {
      const e = ENGINES[id];
      if (e.fuel !== fuel) continue;
      row(e.name, s.engines[id] ?? 0, `${e.thrust.toLocaleString('en-US')} kN · ${money(e.price)}`, (n) => {
        s.engines = { ...s.engines, [id]: n };
        if (!n) delete s.engines[id];
        changed();
      });
    }
    for (const id of TANK_IDS) {
      const k = TANKS[id];
      if (k.fuel !== fuel) continue;
      row(k.name, s.tanks[id] ?? 0, `${t(k.fuelT)} · ${money(tankPrice(k))}`, (n) => {
        s.tanks = { ...s.tanks, [id]: n };
        if (!n) delete s.tanks[id];
        changed();
      });
    }
    if (i === top && (lands || s.legs)) {
      const legs = el('input', { type: 'checkbox', ...(s.legs ? { checked: '' } : {}) });
      legs.onchange = () => {
        if (legs.checked) s.legs = true;
        else delete s.legs;
        changed();
      };
      rows.push(el('label', { class: 'rk-legs' }, legs, ' Landing legs (2.5 t, $50,000): needed to land'));
    }
    const facts = st ? `${ms(st.dv)} · TWR ${st.twr.toFixed(2)} · ${t(st.massT)} at ignition` : '';
    wrap.append(el('div', { class: `rk-stage${failing ? ' failing' : ''}` }, head, ...rows, el('div', { class: 'muted rk-facts', text: facts })));
  }
  const add = el('button', { class: 'btn small', type: 'button' }, '＋ Stage on top');
  add.disabled = d.stages.length >= MAX_STAGES;
  add.onclick = () => {
    // (the legs go up with the top)
    const legs = d.stages[top]?.legs;
    if (legs) delete d.stages[top].legs;
    d.stages.push({ engines: { lander: 1 }, tanks: { hypergolic: 2 }, ...(legs ? { legs: true } : {}) });
    changed();
  };
  const drop = el('button', { class: 'btn small', type: 'button' }, '− Top stage');
  drop.disabled = d.stages.length <= 1;
  drop.onclick = () => {
    const legs = d.stages.pop()?.legs;
    if (legs) d.stages[d.stages.length - 1].legs = true;
    changed();
  };
  wrap.prepend(el('div', { class: 'mb-row' }, add, drop));
  return wrap;
}

/** The mission's legs as one bar: each as wide as its Δv, filled as far as the rocket gets; red where it fails. */
export function missionBar(legs: readonly LegId[], r: RocketReport): HTMLElement {
  const bar = el('div', { class: 'rk-bar' });
  const need = legs.reduce((s, l) => s + LEGS[l].dv, 0);
  for (const [i, l] of legs.entries()) {
    const dv = LEGS[l].dv;
    let f = i < r.done ? 1 : 0;
    if (i === r.done && r.failsIn) {
      const after = legs.slice(i + 1).reduce((s, x) => s + LEGS[x].dv, 0);
      f = Math.max(0, 1 - (r.short - after) / dv);
    }
    const seg = el(
      'div',
      { class: `rk-leg${r.failsIn === l && i === r.done ? ' failing' : ''}`, style: `flex:${dv / need}`, title: `${LEGS[l].name}: ${ms(dv)}` },
      el('div', { class: 'rk-fill', style: `width:${(f * 100).toFixed(1)}%` }),
    );
    bar.append(seg);
  }
  const names = el('div', { class: 'rk-legnames' }, ...legs.map((l) => el('span', { style: `flex:${LEGS[l].dv / need}`, text: LEGS[l].name })));
  return el('div', {}, bar, names);
}

/** How it does, in words: there with what to spare, or where and why it falls short. */
export function advice(r: RocketReport): { ok: boolean; text: string } {
  if (!r.failsIn) return { ok: true, text: `✓ Gets there, with ${ms(r.margin)} to spare` };
  const n = (r.failStage ?? 0) + 1;
  const st = r.stages[r.failStage ?? 0];
  const leg = LEGS[r.failsIn].name.toLowerCase();
  if (r.why === 'twr') {
    if (r.failStage === 0 && r.done === 0 && st.twr < LIFTOFF_TWR)
      return { ok: false, text: `Stage 1 can't lift off: thrust ${st.twr.toFixed(2)} times its weight, it needs ${LIFTOFF_TWR}. More engines, or less fuel.` };
    if (isClimb(r.failsIn))
      return {
        ok: false,
        text: `Stage ${n} is too weak for the climb: thrust ${st.twr.toFixed(2)} times its weight, it needs ${CLIMB_TWR}. More engines on it.`,
      };
    return { ok: false, text: `The top stage is too weak to land: it needs ${LANDING_TWR} times its weight in the Moon's pull. More engines on it.` };
  }
  if (r.why === 'legs') return { ok: false, text: 'The top stage needs landing legs to land.' };
  return { ok: false, text: `Runs out of fuel in the ${leg}, ${ms(r.short)} short. More tanks, or another stage.` };
}
