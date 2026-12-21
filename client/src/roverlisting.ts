// The rover's program as a listing, the same in the test yard (roveryard.ts) and the Mars panel (marspanel.ts): a row
// a line in words, the jumps as arcs in the margin in their labels' colours, and If and While as blocks: each its own
// colour, its row a header ("While `a` > 0"), the lines in it indented behind a bar in that colour, and its End
// closing it. A Call's arc is dashed, with a head at both ends: there and back. Comments are rows of muted text, never
// read as words (their text is the player's own, shown as text only). Its edits (roveredit.ts) keep the blocks whole.
import { MAX_NUMBER, SPEC, blocks, copy, linePower, pieces, type Op, type Parsed, type Program } from '@globalcity/shared';
import { lineWords, opIcon, regLabel, regTip, rich } from './roveryard.ts';

/** a row's height (px; style.css .ry-line) */
export const ROW = 36;
/** the jump arcs' lanes in the margin: how far apart, how many */
const LANE = 7,
  LANES = 6;
/** block colours (style.css .bk0 ...) */
const BLOCK_COLOURS = 4;

function el(tag: string, cls = '', ...kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}

export interface ListingLook {
  /** the line picked (-1: none; the length: the end row) */
  sel: number;
  /** the line lit as running (-1: none) */
  lit: number;
  /** the row after the last, to add to */
  endRow: boolean;
  /** a place on the lit row for how long what it does still takes (filled in by the caller, as the clock goes) */
  countdown?: boolean;
  /** each row once made: its remove button and what a click does */
  row?: (row: HTMLElement, i: number) => void;
  end?: (row: HTMLElement) => void;
}

/** Fills `box` with the listing of `p`; its rows. */
export function drawListing(box: HTMLElement, p: Program, o: ListingLook): HTMLElement[] {
  const b = blocks(p);
  // (each block's colour, by the order of its If or While)
  const colour = p.map(() => -1);
  let k = 0;
  p.forEach((l, i) => {
    if (l.op === 'IF' || l.op === 'WHILE') colour[i] = k++ % BLOCK_COLOURS;
    else if (l.op === 'END' && b.match[i] >= 0) colour[i] = colour[b.match[i]];
  });
  /** the blocks round line i, outermost first: their colours */
  const around: number[] = [];
  const rows = p.map((l, i) => {
    if (l.op === 'END' && b.match[i] >= 0) around.pop();
    const label = l.op === 'LABEL',
      note = l.op === 'NOTE',
      head = l.op === 'IF' || l.op === 'WHILE',
      end = l.op === 'END';
    const bk = colour[i] >= 0 ? ` blk bk${colour[i]}` : '';
    const row = el(
      'div',
      `ry-line${i === o.sel ? ' sel' : ''}${i === o.lit ? ' now' : ''}${label ? ` label l${l.args[0]}` : ''}${bk}${end ? ' bend' : ''}${note ? ' note' : ''}`,
    );
    const bars = around.length ? [el('span', 'ry-ind', ...around.map((c) => el('span', `ry-bar bk${c}`)))] : [];
    const power = linePower(p, i);
    // (a label heads what follows it: its letter and a rule in its colour, no picture; an End closes its block so)
    if (note) {
      const t = el('span', 'ry-note', `# ${l.args[0] ?? ''}`);
      t.title = l.args[0] ?? '';
      row.append(el('span', 'num', String(i + 1)), ...bars, t);
    } else if (label) row.append(el('span', 'num', String(i + 1)), ...bars, rich('ry-lhead', lineWords(l)), el('span', 'ry-rule'));
    else if (end)
      row.append(
        el('span', 'num', String(i + 1)),
        ...bars,
        el('span', 'ry-bhead', lineWords(l)),
        el('span', 'ry-rule'),
        el('span', 'small muted', power ? wh(power) : ''),
      );
    else
      row.append(
        el('span', 'num', String(i + 1)),
        ...bars,
        opIcon(l.op),
        rich(head ? 'ry-bhead' : '', lineWords(l)),
        el('span', 'ry-spacer'),
        el('span', 'small muted', power ? wh(power) : ''),
      );
    if (head && b.match[i] >= 0) around.push(colour[i]);
    o.row?.(row, i);
    return row;
  });
  if (o.countdown && rows[o.lit]) {
    const r = rows[o.lit];
    r.insertBefore(el('span', 'ry-left'), r.querySelector(':scope > .small.muted'));
  }
  const ends: HTMLElement[] = [];
  if (o.endRow) {
    const end = el(
      'div',
      `ry-line end${o.sel === -1 || o.sel >= p.length ? ' sel' : ''}`,
      el('span', 'num', String(p.length + 1)),
      el('span', 'muted', p.length ? '' : '…'),
    );
    o.end?.(end);
    ends.push(end);
  }
  // the jumps: arcs in the margin from each jump to its label, in the label's colour; each in its own lane, the
  // shortest inside, one that spans others outside them
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'arcs');
  const jumps = p
    .map((l, i) => ({
      l,
      i,
      to: l.op === 'JMP' || l.op === 'JMPIF' || l.op === 'CALL' ? p.findIndex((x) => x.op === 'LABEL' && x.args[0] === l.args[l.args.length - 1]) : -1,
    }))
    .filter((j) => j.to >= 0)
    .sort((a, c) => Math.abs(a.i - a.to) - Math.abs(c.i - c.to));
  const lanes: { lo: number; hi: number; lane: number }[] = [];
  for (const j of jumps) {
    const lo = Math.min(j.i, j.to),
      hi = Math.max(j.i, j.to);
    lanes.push({
      lo,
      hi,
      lane: Math.min(
        LANES - 1,
        lanes.reduce((m, x) => (x.lo <= hi && lo <= x.hi ? Math.max(m, x.lane + 1) : m), 0),
      ),
    });
  }
  const gutter = Math.max(30, 10 + LANE * lanes.reduce((m, x) => Math.max(m, x.lane), 0));
  box.style.setProperty('--gutter', `${gutter}px`);
  svg.setAttribute('width', String(gutter));
  svg.setAttribute('height', String((p.length + ends.length) * ROW));
  jumps.forEach((j, n) => {
    const x = gutter - 7 - LANE * lanes[n].lane,
      y1 = j.i * ROW + ROW / 2,
      y2 = j.to * ROW + ROW / 2,
      lab = j.l.args[j.l.args.length - 1];
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', `M${gutter} ${y1} H${x} V${y2} H${gutter - 4}`);
    const call = j.l.op === 'CALL';
    path.setAttribute('class', `arc l${lab}${call ? ' call' : ''}${j.i === o.sel ? ' on' : ''}`);
    const head = document.createElementNS(NS, 'path');
    head.setAttribute('d', `M${gutter} ${y2} l-5 -4 v8 z`);
    head.setAttribute('class', `head l${lab}`);
    svg.append(path, head);
    // (a Call comes back: a head into its own row too)
    if (call) {
      const back = document.createElementNS(NS, 'path');
      back.setAttribute('d', `M${gutter} ${y1} l-5 -4 v8 z`);
      back.setAttribute('class', `head l${lab}`);
      svg.append(back);
    }
  });
  box.replaceChildren(svg, ...rows, ...ends);
  return rows;
}
const wh = copy.roverYard.panel.wh;

/** A value operand's field: any whole number (up to MAX_NUMBER either way) or one of `regs`, typed; the registers are
 *  offered as it is typed. It is taken on Enter or when the field is left (a register picked from the offer at once);
 *  what doesn't read is marked while typed, and put back. */
export function valueField(value: string, regs: readonly string[], onChange: (v: string) => void): HTMLElement {
  const box = document.createElement('span');
  box.className = 'ry-valbox';
  const f = document.createElement('input');
  f.className = 'ry-pick ry-val';
  f.value = regLabel(value);
  regTip(f, value);
  f.autocomplete = 'off';
  f.spellcheck = false;
  f.size = 5;
  const read = (t: string): string | null => {
    t = t.trim();
    if (/^-?\d+$/.test(t)) return Math.abs(Number(t)) <= MAX_NUMBER ? String(Number(t)) : null;
    return regs.find((r) => r.toLowerCase() === t.toLowerCase() || regLabel(r) === t) ?? null;
  };
  const take = (): void => {
    const v = read(f.value);
    f.classList.remove('bad');
    if (v === null || v === value) f.value = regLabel(value);
    else onChange(v); // (the editor is drawn again)
  };
  // the registers it may read, a tap each, under the field while it has the focus (a number is typed)
  const pop = document.createElement('span');
  pop.className = 'ry-valpop hidden';
  for (const r of regs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `ry-valchip${r === value ? ' on' : ''}`;
    b.textContent = regLabel(r);
    regTip(b, r);
    // (pressed, not clicked: the field keeps the focus till it is taken)
    b.onpointerdown = (e) => {
      e.preventDefault();
      f.value = regLabel(r);
      take();
    };
    pop.append(b);
  }
  f.onfocus = () => {
    pop.classList.remove('hidden');
    f.select();
  };
  f.onblur = () => pop.classList.add('hidden');
  f.oninput = () => f.classList.toggle('bad', read(f.value) === null);
  f.onchange = take;
  f.onkeydown = (e) => {
    e.stopPropagation(); // (the map's keys stay off while typing)
    if (e.key === 'Enter') f.blur();
  };
  box.append(f, pop);
  return box;
}

/** Under a program's text: the line (counted as the text area shows them) of parse()'s `error`, the first piece that
 *  doesn't read (pieces(): split by newlines and ;, a comment one piece); nothing when it all reads. */
export function showTextError(area: HTMLTextAreaElement, box: HTMLElement, read: Pick<Parsed, 'error' | 'why' | 'word'> | null): void {
  const error = read?.error ?? -1;
  counters.get(area)?.();
  area.classList.toggle('error', error >= 0);
  box.classList.toggle('hidden', error < 0);
  if (!read || error < 0) return void area.parentElement?.querySelector('.ry-textnums .bad')?.classList.remove('bad');
  const line = (pieces(area.value)[error]?.row ?? area.value.split('\n').length - 1) + 1;
  const T = copy.roverYard.panel.textErrors,
    w = read.word ?? '';
  box.textContent = read.why
    ? T[read.why](line, w, read.why === 'count' && Object.hasOwn(SPEC, w) ? SPEC[w as Op].args.length : 0)
    : copy.roverYard.panel.textError(line);
  // (and its number marked, where the area has numbers)
  const nums = area.parentElement?.querySelector('.ry-textnums');
  nums?.querySelectorAll('.bad').forEach((n) => n.classList.remove('bad'));
  nums?.children[line - 1]?.classList.add('bad');
}

/** A program's text area with its line numbers beside it (kept in step as it's typed and scrolled; lines don't wrap,
 *  so a number stays with its line). The box to place in the panel instead of the area. */
export function numberedText(area: HTMLTextAreaElement): HTMLElement {
  const box = document.createElement('div');
  box.className = 'ry-textbox';
  const nums = document.createElement('div');
  nums.className = 'ry-textnums';
  area.wrap = 'off';
  let shown = 0;
  const count = (): void => {
    const n = area.value.split('\n').length;
    if (n !== shown) {
      shown = n;
      nums.replaceChildren(...Array.from({ length: n }, (_, i) => Object.assign(document.createElement('div'), { textContent: String(i + 1) })));
    }
    nums.scrollTop = area.scrollTop;
  };
  area.addEventListener('input', count);
  area.addEventListener('focus', count);
  area.addEventListener('scroll', () => (nums.scrollTop = area.scrollTop));
  // (the area's value is also set from code: counted again when it's shown, and on each read: showTextError)
  new MutationObserver(count).observe(box, { attributes: true, attributeFilter: ['class'] });
  counters.set(area, count);
  box.append(nums, area);
  queueMicrotask(count);
  return box;
}

const counters = new WeakMap<HTMLTextAreaElement, () => void>();
