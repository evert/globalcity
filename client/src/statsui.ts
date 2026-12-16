// The World panel's parts (ui.ts), shared with the Moon stats (moonstats.ts): its figure tiles, and a list row's
// colour swatch and Visit button.

import { copy } from '@globalcity/shared';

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

/** 1234 -> "1,234", 1234567 -> "1.23M", 1.2e9 -> "1.2B" (top-bar sized). */
export function fmtCompact(n: number): string {
  if (n < 10_000) return n.toLocaleString('en-US');
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 100_000 ? 1 : 0)}k`;
  if (n < 1_000_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  return `${(n / 1_000_000_000).toFixed(2)}B`;
}

/** A figure in a stats grid (.ws-grid): its value, big, over what it is. */
export function wsTile(value: string, label: string, title = ''): HTMLElement {
  return el('div', { class: 'ws-tile', title }, el('div', { class: 'ws-val', text: value }), el('div', { class: 'ws-label', text: label }));
}

/** A list row's colour swatch (.lb-row): its city's colour. */
export function lbSwatch(color: string): HTMLElement {
  const sw = el('span', { class: 'sw' });
  sw.style.background = color;
  return sw;
}

/** A list row's Visit button: it flies there. */
export function visitButton(title: string, run: () => void): HTMLButtonElement {
  const b = el('button', { class: 'btn visit', title }, copy.statsui.visitButton.visit);
  b.onclick = run;
  return b;
}
