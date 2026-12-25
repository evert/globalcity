// The toolbar: one for every place there is something to build (the Earth's: ui.ts, the Moon's and Mars': moonui.ts, a
// farm's: farmui.ts). A place says which tools, in what order and groups, and how each is now (ToolLook: its rules for
// what is open, in stock, paid for); the buttons, the groups' flyouts, the icons and the grip are the same everywhere.
import { copy, type ToolId } from '@globalcity/shared';
import { el } from './dom.ts';
import { iconDpr } from './icons.ts';
import { toolGrip } from './toolgrip.ts';

/** Tools that share one button, with a flyout, once two or more of them are on show. */
export interface ToolGroup {
  id: string;
  name: string;
  members: readonly ToolId[];
  /** what its members are ("3 buildings") */
  unit?: string;
}
/** A tool as it is now. */
export interface ToolLook {
  name: string;
  title: string;
  /** its aria-label, when more than its name */
  label?: string;
  /** its second line */
  cost?: string | HTMLElement[];
  /** its group's second line while it is the one in hand (else `cost`) */
  price?: string;
  /** its key, on the icon */
  key?: string;
  /** a number on the icon on a phone, where there is no second line */
  count?: number;
  /** pieces ready to be placed: a number on its closed group's icon */
  stock?: number;
  hidden?: boolean;
  /** greyed; `shut`: and never in hand */
  locked?: boolean;
  shut?: boolean;
  /** can its group take it in hand? (not when locked, unless said) */
  usable?: boolean;
  built?: boolean;
  poor?: boolean;
  disabled?: boolean;
}
export interface ToolbarPlace {
  /** the toolbar's element's */
  id: string;
  tools: readonly ToolId[];
  /** each stands where its first member would */
  groups?: readonly ToolGroup[];
  look(id: ToolId): ToolLook;
  paint(icon: HTMLCanvasElement, id: ToolId): void;
  /** the tool in hand */
  tool(): ToolId;
  pick(id: ToolId): void;
  /** it is another size, or put somewhere else (UI.measureOverlay) */
  measure(): void;
  /** where the flyouts go: outside the toolbar, so they stack above the minimap and the RCI panel */
  into: HTMLElement;
}

/** Group `g` with its members' looks: who is on show (one alone needs no group), which of them the button stands for
 *  (the one last in hand, else the first that can be used), and the pieces waiting in it. */
export function groupNow(
  g: ToolGroup,
  look: (id: ToolId) => ToolLook,
  tool: ToolId,
  last: ToolId | null,
): { visible: ToolId[]; usable: ToolId[]; grouped: boolean; cur: ToolId; active: boolean; stock: number } {
  const visible = g.members.filter((id) => !look(id).hidden),
    usable = visible.filter((id) => look(id).usable ?? !look(id).locked),
    from = usable.length ? usable : visible,
    active = g.members.includes(tool),
    mine = active ? tool : last;
  return {
    visible,
    usable,
    grouped: visible.length >= 2,
    cur: mine && from.includes(mine) ? mine : from[0],
    active,
    stock: visible.reduce((n, id) => n + (look(id).stock ?? 0), 0),
  };
}

interface Parts {
  btn: HTMLButtonElement;
  icon: HTMLCanvasElement;
  key: HTMLElement;
  label: HTMLElement;
  cost: HTMLElement;
  count: HTMLElement;
}
interface GroupUi extends Omit<Parts, 'key'> {
  def: ToolGroup;
  wrap: HTMLElement;
  flyout: HTMLElement;
  grouped: boolean | null;
  last: ToolId | null;
  /** whose icon is on the button */
  shown: ToolId | null;
}

/** the flyout open now, of whichever toolbar */
let open: GroupUi | null = null;
export function closeFlyout(): void {
  if (!open) return;
  open.flyout.classList.add('hidden');
  open.btn.setAttribute('aria-expanded', 'false');
  open = null;
}
let watching = false;
function watchFlyouts(): void {
  if (watching) return;
  watching = true;
  document.addEventListener('pointerdown', (e) => {
    if (open && !open.flyout.contains(e.target as Node) && !open.btn.contains(e.target as Node)) closeFlyout();
  });
  window.addEventListener('resize', closeFlyout);
}
function openFlyout(g: GroupUi): void {
  closeFlyout();
  open = g;
  g.flyout.classList.remove('hidden');
  g.btn.setAttribute('aria-expanded', 'true');
  const r = g.btn.getBoundingClientRect(),
    f = g.flyout.getBoundingClientRect();
  const vw = window.innerWidth,
    vh = window.innerHeight;
  if (r.top < vh - 120 && !matchMedia('(max-width: 760px)').matches) {
    // toolbar down the side: open to the right (moved over to the right half: to the left)
    const left = r.right < vw / 2 ? r.right + 6 : r.left - f.width - 6;
    g.flyout.style.left = `${Math.round(left)}px`;
    g.flyout.style.top = `${Math.round(Math.max(8, Math.min(r.top, vh - f.height - 8)))}px`;
  } else {
    // toolbar along the bottom (phones): open upwards
    g.flyout.style.left = `${Math.round(Math.max(8, Math.min(r.left, vw - f.width - 8)))}px`;
    g.flyout.style.top = `${Math.round(Math.max(8, r.top - f.height - 6))}px`;
  }
}

const say = (e: HTMLElement, text: string): void => {
  if (e.textContent !== text) e.textContent = text;
};
const mark = (e: HTMLElement, attr: string, v: string): void => {
  if (e.getAttribute(attr) !== v) e.setAttribute(attr, v);
};
const parts = (attrs: Record<string, string>): Omit<Parts, 'key'> => {
  const icon = el('canvas', { class: 'icon' }),
    label = el('span', { class: 'label' }),
    cost = el('span', { class: 'cost' }),
    count = el('span', { class: 'tool-count', 'aria-hidden': 'true' });
  return { btn: el('button', { type: 'button', ...attrs }, icon, label, cost, count), icon, label, cost, count };
};

export class Toolbar {
  readonly root: HTMLElement;
  private readonly tools = new Map<ToolId, Parts>();
  private readonly groups: GroupUi[] = [];
  private painted = false;

  constructor(private readonly place: ToolbarPlace) {
    this.root = el('div', { id: place.id, class: 'toolbar' });
    for (const id of place.tools) {
      const p = { ...parts({ class: 'tool', 'data-tool': id }), key: el('span', { class: 'key' }) };
      p.icon.after(p.key);
      p.btn.onclick = () => {
        place.pick(id);
        closeFlyout();
      };
      this.tools.set(id, p);
      const def = place.groups?.find((g) => g.members.includes(id));
      if (!def) this.root.append(p.btn);
      else if (!this.groups.some((g) => g.def === def)) this.addGroup(def); // (layout puts its members in their place)
    }
    this.root.addEventListener('scroll', closeFlyout, { passive: true });
    toolGrip(this.root, () => place.measure());
    new ResizeObserver(() => place.measure()).observe(this.root);
    this.watchDpr();
  }

  private addGroup(def: ToolGroup): void {
    const head = parts({ class: 'tool group-head', 'data-group': def.id, 'aria-haspopup': 'true', 'aria-expanded': 'false' });
    head.btn.append(el('span', { class: 'caret', text: '▸' }));
    const flyout = el('div', { class: 'tool-flyout panel hidden', role: 'menu', 'aria-label': def.name });
    const wrap = el('div', { class: 'tool-group', 'data-group': def.id }, head.btn);
    const g: GroupUi = { ...head, def, wrap, flyout, grouped: null, last: null, shown: null };
    head.btn.onclick = () => {
      if (open === g) return closeFlyout();
      // opening the group picks its tool you used last (or its first you can use), so a click on the map right away
      // builds with it; the flyout is there to switch
      const { usable } = groupNow(def, this.place.look, this.place.tool(), g.last);
      const pick = g.last && usable.includes(g.last) ? g.last : usable[0];
      if (pick && this.place.tool() !== pick) this.place.pick(pick);
      openFlyout(g);
    };
    this.root.append(wrap);
    this.place.into.append(flyout);
    this.groups.push(g);
    watchFlyouts();
  }

  /** Show it, or not (where it comes and goes by more than the page's CSS). */
  show(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    if (!on && open && this.groups.includes(open)) closeFlyout();
  }

  /** Every tool as it is now. */
  refresh(): void {
    const { place } = this;
    const tool = place.tool(),
      looks = new Map(place.tools.map((id) => [id, place.look(id)]));
    if (!this.painted) this.repaint();
    for (const [id, p] of this.tools) {
      const q = looks.get(id)!,
        cls = p.btn.classList;
      cls.toggle('selected', tool === id);
      for (const k of ['hidden', 'locked', 'built', 'poor'] as const) cls.toggle(k, !!q[k]);
      if (q.hidden) continue;
      p.btn.disabled = !!q.disabled;
      if (q.shut !== undefined) mark(p.btn, 'aria-disabled', String(q.shut));
      mark(p.btn, 'title', q.title);
      mark(p.btn, 'aria-label', q.label ?? q.name);
      say(p.label, q.name);
      say(p.key, q.key ?? '');
      say(p.count, String(q.count ?? ''));
      if (Array.isArray(q.cost)) p.cost.replaceChildren(...q.cost);
      else say(p.cost, q.cost ?? '');
    }
    for (const g of this.groups) this.layout(g, (id) => looks.get(id)!, tool);
  }

  /** Group members share one button once two or more are on show (locked ones too: they wait in the flyout with their
   *  lock); otherwise they sit in the bar by themselves. */
  private layout(g: GroupUi, look: (id: ToolId) => ToolLook, tool: ToolId): void {
    const now = groupNow(g.def, look, tool, g.last);
    if (now.grouped !== g.grouped) {
      g.grouped = now.grouped;
      for (const id of g.def.members) {
        const btn = this.tools.get(id)?.btn;
        if (!btn) continue;
        if (now.grouped) g.flyout.append(btn);
        else g.wrap.before(btn);
      }
      g.wrap.classList.toggle('hidden', !now.grouped);
      if (!now.grouped && open === g) closeFlyout();
    }
    if (now.active) g.last = tool;
    if (!now.grouped) return;
    const { cur, visible, active, stock } = now,
      T = copy.toolbar;
    g.btn.classList.toggle('selected', active);
    say(g.label, active ? look(cur).name : g.def.name);
    const price = look(cur).price;
    if (!active) say(g.cost, `${visible.length} ${g.def.unit ?? T.toolGroups.unit}`);
    else if (price !== undefined) say(g.cost, price);
    else g.cost.replaceChildren(...[...this.tools.get(cur)!.cost.childNodes].map((c) => c.cloneNode(true)));
    say(g.count, stock ? String(stock) : '');
    mark(g.btn, 'aria-label', stock ? `${g.def.name}, ${copy.moonPanel.moonToolbar.inStock(stock)}` : g.def.name);
    mark(
      g.btn,
      'title',
      T.layoutToolGroups.text(
        g.def.name,
        visible.map((id) => T.layoutToolGroups.tool(look(id).name, look(id).key ?? '', look(id).usable ?? !look(id).locked)).join(', '),
      ),
    );
    if (g.shown !== cur) {
      g.shown = cur;
      this.place.paint(g.icon, cur);
    }
  }

  private repaint(): void {
    this.painted = true;
    for (const [id, p] of this.tools) this.place.paint(p.icon, id);
    for (const g of this.groups) if (g.shown) this.place.paint(g.icon, g.shown);
  }
  /** Redraw the icons when the pixel density changes (browser zoom, another monitor). */
  private watchDpr(): void {
    matchMedia(`(resolution: ${iconDpr()}dppx)`).addEventListener(
      'change',
      () => {
        if (this.painted) this.repaint();
        this.watchDpr();
      },
      { once: true },
    );
  }
}
