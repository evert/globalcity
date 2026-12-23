// The mayor's stored rover programs (shared roversandbox.ts), kept by name (on the server; on the rover levels' own page
// in the browser: roverhost.ts): a box to save the program being written under a name (an identifier; one of that name
// is replaced after a second click), and the list of those kept, each to load, rename or delete (after a second click).
// In the test yard's sandbox and levels (roveryard.ts) and the Mars rover's panel (marspanel.ts); what loading does is
// theirs.
import { MAX_PROGRAMS, copy, parse, programIndex, programNameOk, size, type RoverProgram } from '@globalcity/shared';
import type { YardHost } from './roverhost.ts';
import { elc as el } from './dom.ts';

const T = copy.roverYard.programs;

function button(cls: string, text: string, on: () => void, label = ''): HTMLButtonElement {
  const b = el('button', cls, text) as HTMLButtonElement;
  b.type = 'button';
  b.onclick = on;
  if (label) {
    b.setAttribute('aria-label', label);
    b.title = label;
  }
  return b;
}
/** How long Clear stays asking (ms). */
const CLEAR_ASKS_MS = 3000;
/** The Clear button by a program's head: `on` at the second click, while it still asks. */
export function clearButton(on: () => void): HTMLButtonElement {
  let asking = 0;
  const ask = (yes: boolean): void => {
    clearTimeout(asking);
    asking = yes ? window.setTimeout(() => ask(false), CLEAR_ASKS_MS) : 0;
    b.textContent = yes ? T.clearSure : T.clear;
    b.classList.toggle('danger', yes);
  };
  const b = button('btn small', T.clear, () => {
    if (!asking) return ask(true);
    ask(false);
    on();
  });
  return b;
}
const byName = (a: RoverProgram, b: RoverProgram): number => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

export interface ShelfHost {
  /** the program being written as text to keep, null if it has errors or is empty */
  text(): string | null;
  /** load a stored program */
  load(text: string, name: string): void;
  /** close the shelf (its × button) */
  close(): void;
  /** whether it can be closed now (the sandbox's is always there) */
  closable(): boolean;
}

export class ProgramShelf {
  readonly root = el('section', 'rp-shelf');
  private readonly name = el('input', 'rp-name') as HTMLInputElement;
  private readonly saveBtn: HTMLButtonElement;
  private readonly cancelBtn: HTMLButtonElement;
  private readonly count = el('span', 'muted rp-count');
  private readonly list = el('div', 'rp-list');
  private readonly closeBtn: HTMLButtonElement;
  /** Save clicked with a name taken: the next click replaces it */
  private replacing = false;
  /** a row being renamed or deleted (a second click to delete) */
  private renaming = '';
  private deleting = '';
  private asked = false;

  constructor(
    private readonly yard: YardHost,
    private readonly host: ShelfHost,
  ) {
    this.name.placeholder = T.name;
    this.name.maxLength = 32;
    this.name.spellcheck = false;
    this.name.setAttribute('autocapitalize', 'off');
    this.name.setAttribute('autocomplete', 'off');
    this.name.setAttribute('aria-label', T.name);
    this.name.addEventListener('input', () => {
      this.replacing = false;
      this.refresh();
    });
    this.name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.save();
      else if (e.key === 'Escape' && this.replacing) {
        e.stopPropagation();
        this.replacing = false;
        this.refresh();
      }
    });
    this.saveBtn = button('btn small primary', T.save, () => this.save());
    this.cancelBtn = button('btn small', T.cancel, () => {
      this.replacing = false;
      this.refresh();
    });
    this.closeBtn = button('rp-icon rp-close', '×', () => this.host.close(), T.close);
    this.root.append(
      el('div', 'rp-head', el('strong', '', T.title), el('span', 'rp-spacer'), this.count, this.closeBtn),
      el('div', 'rp-save', this.name, this.saveBtn, this.cancelBtn),
      this.list,
    );
    yard.on('programs', () => {
      this.replacing = false;
      this.render();
    });
  }

  private get programs(): RoverProgram[] {
    return this.yard.programs() ?? [];
  }
  /** Shown: the list, asked for the first time. */
  render(): void {
    if (!this.asked && !this.yard.programs()) this.asked = this.yard.askPrograms();
    const ps = [...this.programs].sort(byName);
    this.count.textContent = T.countOf(ps.length, MAX_PROGRAMS);
    this.list.replaceChildren(...ps.map((p) => this.row(p)));
    this.closeBtn.classList.toggle('hidden', !this.host.closable());
    this.refresh();
  }
  /** The save box as the name and the program are now: Save (Replace once clicked with a name taken), Cancel. */
  refresh(): void {
    const n = this.name.value,
      ok = programNameOk(n),
      taken = ok && programIndex(this.programs, n) >= 0;
    if (!taken) this.replacing = false;
    this.name.classList.toggle('bad', n !== '' && !ok);
    this.saveBtn.textContent = this.replacing ? T.replace : T.save;
    this.saveBtn.classList.toggle('danger', this.replacing);
    this.saveBtn.classList.toggle('primary', !this.replacing);
    this.saveBtn.disabled = !ok || !this.host.text() || (!taken && this.programs.length >= MAX_PROGRAMS);
    this.cancelBtn.classList.toggle('hidden', !this.replacing);
  }
  private save(): void {
    const n = this.name.value,
      text = this.host.text();
    if (!programNameOk(n) || !text) return;
    if (programIndex(this.programs, n) >= 0 && !this.replacing) {
      this.replacing = true;
      return this.refresh();
    }
    this.replacing = false;
    this.yard.saveProgram(n, text);
    this.refresh();
  }

  private row(p: RoverProgram): HTMLElement {
    const r = parse(p.text);
    if (this.renaming === p.name) {
      const box = el('input', 'rp-name') as HTMLInputElement;
      box.value = p.name;
      box.maxLength = 32;
      box.spellcheck = false;
      box.setAttribute('autocomplete', 'off');
      box.setAttribute('aria-label', T.rename);
      const go = (): void => {
        this.renaming = '';
        if (box.value !== p.name && programNameOk(box.value)) this.yard.renameProgram(p.name, box.value);
        this.render();
      };
      const ok = button('btn small primary', T.rename, go);
      box.oninput = () => {
        box.classList.toggle('bad', !programNameOk(box.value));
        ok.disabled = !programNameOk(box.value);
      };
      box.onkeydown = (e) => {
        if (e.key === 'Enter') go();
        if (e.key === 'Escape') {
          e.stopPropagation();
          this.renaming = '';
          this.render();
        }
      };
      queueMicrotask(() => box.select());
      return el(
        'div',
        'rp-row on',
        box,
        ok,
        button('btn small', T.cancel, () => {
          this.renaming = '';
          this.render();
        }),
      );
    }
    if (this.deleting === p.name)
      return el(
        'div',
        'rp-row on',
        el('span', 'rp-pname', p.name),
        el('span', 'rp-spacer'),
        button('btn small danger', T.delete, () => {
          this.deleting = '';
          this.yard.deleteProgram(p.name);
        }),
        button('btn small', T.cancel, () => {
          this.deleting = '';
          this.render();
        }),
      );
    const load = button('rp-load', '', () => {
      this.name.value = p.name;
      this.host.load(p.text, p.name);
      this.refresh();
    });
    load.title = T.load;
    load.append(el('span', 'rp-pname', p.name), el('span', 'muted rp-size', String(size(r.program))));
    return el(
      'div',
      'rp-row',
      load,
      button(
        'rp-icon',
        '✎',
        () => {
          this.renaming = p.name;
          this.deleting = '';
          this.render();
        },
        T.rename,
      ),
      button(
        'rp-icon',
        '✕',
        () => {
          this.deleting = p.name;
          this.renaming = '';
          this.render();
        },
        T.delete,
      ),
    );
  }
}
