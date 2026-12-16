// Keyboard shortcuts, in one table: the map's (tools, panning, zoom: input.ts) and the dialogs' (ui.ts). One window
// listener, one test for "the player is typing in a field", one rule for modifier keys.

export interface Shortcut {
  /** KeyboardEvent.key, lowercased ('v', 'escape', ' ', 'arrowleft'), or... */
  key?: string;
  /** ...KeyboardEvent.code, for the shortcuts that hold a modifier (Alt+P is 'π' as a key on a Mac) */
  code?: string;
  /** Shift and Alt: true, must be held; false, must not be; left out: Shift either way, Alt not held */
  shift?: boolean;
  alt?: boolean;
  /** also while typing in a field (Escape closes the dialog the field is in) */
  whileTyping?: boolean;
  /** tried before the others for the same key when higher (default 0) */
  priority?: number;
  /** works in a lander's cockpit too (setCockpitKeys): only its own do */
  cockpit?: boolean;
  /** what it does; false: not handled after all, the next shortcut for this key gets it and the browser's own use
   *  of the key stays */
  run: (e: KeyboardEvent) => boolean | void;
}

/** Inputs that take text (a checkbox or a button does not). */
const TEXT_INPUTS = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number', 'date', 'time', 'datetime-local', 'month', 'week']);

/** True while the player is typing: a text field, a text area, a list box or anything editable has the keys. */
export function isTyping(e: Event): boolean {
  const t = e.target as HTMLElement | null;
  if (!t || !(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  if (t instanceof HTMLInputElement) return TEXT_INPUTS.has(t.type);
  return t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement;
}

/** True when the key goes to a control that uses it itself (Space and Enter press a focused button). */
export function onControl(e: Event): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && t instanceof HTMLElement && !!t.closest('button, a[href], summary, [role="button"], [role="tab"], [role="menuitem"]');
}

const table: Shortcut[] = [];
let installed = false;
let inCockpit = false;

/** In a lander's cockpit (UI.setCockpit) only the keys meant for it work: nothing opens or changes unseen. */
export function setCockpitKeys(on: boolean): void {
  inCockpit = on;
}

/** Add shortcuts; returns a function that removes them. The higher its priority, then the more modifiers a shortcut
 *  asks for, the sooner it is tried (Shift+E before the E of a tool); otherwise in the order added. */
export function addShortcuts(...list: Shortcut[]): () => void {
  for (const s of list) table.push(s);
  const weight = (s: Shortcut): number => (s.priority ?? 0) * 10 + (s.shift ? 1 : 0) + (s.alt ? 1 : 0);
  // (a stable sort: the same weight keeps the order added)
  table.sort((a, b) => weight(b) - weight(a));
  if (!installed && typeof window !== 'undefined') {
    installed = true;
    window.addEventListener('keydown', onKeyDown);
  }
  return () => {
    for (const s of list) {
      const i = table.indexOf(s);
      if (i >= 0) table.splice(i, 1);
    }
  };
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.ctrlKey || e.metaKey || e.defaultPrevented) return; // (the browser's and the system's own shortcuts)
  const key = e.key.toLowerCase();
  const typing = isTyping(e);
  for (const s of table) {
    if (s.key !== undefined ? s.key !== key : s.code !== e.code) continue;
    if (s.shift !== undefined && s.shift !== e.shiftKey) continue;
    if ((s.alt ?? false) !== e.altKey) continue;
    if (typing && !s.whileTyping) continue;
    if (inCockpit && !s.cockpit) continue;
    if (s.run(e) === false) continue;
    e.preventDefault();
    return;
  }
}
