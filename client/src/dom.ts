// The panels' small DOM and number helpers, in one place.

/** An element with attributes (`class`, `text`: its text, any other set as is) and children. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) e.append(c);
  return e;
}

/** An element with a class (none for '') and children. */
export function elc<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}

/** A button with a class and its text; `off`: disabled; `label`: its aria-label. */
export function button(cls: string, text: string, on: () => void, off = false, label = ''): HTMLButtonElement {
  const b = elc('button', cls, text);
  b.type = 'button';
  b.onclick = on;
  b.disabled = off;
  if (label) b.setAttribute('aria-label', label);
  return b;
}

/** A field for code or values (a program, a register, a number): a phone's keyboard types it as it is, with no capital,
 *  correction or suggestion of its own. */
export function codeField(f: HTMLInputElement | HTMLTextAreaElement): void {
  f.setAttribute('autocapitalize', 'none');
  f.setAttribute('autocomplete', 'off');
  f.setAttribute('autocorrect', 'off');
  f.setAttribute('spellcheck', 'false');
}

/** A bar filled to `share` (0 to 1); `warn`: in the warning colour. */
export const bar = (share: number, warn = false): HTMLElement => {
  const i = elc('i', warn ? 'warn' : '');
  i.style.width = `${Math.max(0, Math.min(100, share * 100))}%`;
  return elc('div', 'vp-bar', i);
};

/** Power, kW to a tenth. */
export const kw = (n: number): string => `${+n.toFixed(1)} kW`;
