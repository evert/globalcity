// Dialogs (.panel.card: Research, Budget, Milestones, ...) can be dragged by their title on a desktop (a mouse and
// room to spare); on phones they stay centred. A dragged dialog stays where it was left, kept on screen. A panel beside
// the map (.panel.side, by its .side-head: Venus') moves the same way, and is a sheet along the bottom of a phone, whose
// title pulls it up and down.

/** A press that moves less than this is a click (px). */
const TAP = 5;

/** A mouse and room to spare: dialogs can be moved. */
const canDrag = (): boolean => matchMedia('(pointer: fine)').matches && innerWidth >= 700;

/** A panel beside the map is a sheet along the bottom (style.css). */
export const isSheet = (): boolean => matchMedia('(max-width: 760px)').matches;
const MOVES = '.panel.card, .panel.side';
const movable = (c: HTMLElement): boolean => canDrag() && !(c.classList.contains('side') && isSheet());

/** The top of a dialog that moves it, besides its title: this many px from its top edge (its padding and title row),
 *  and its frame itself (Dec 22, the user: "the draggable area for moving dialogs is too small"). */
const BAND = 48;

/** The click that ends a drag is not one on the title. */
function swallowClick(): void {
  const stop = (e: Event): void => e.stopPropagation();
  addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => removeEventListener('click', stop, { capture: true }));
}

export function draggableDialogs(root: HTMLElement): void {
  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const t = e.target as HTMLElement;
    const title = t.closest('h2, .side-head');
    const card = (title ?? t).closest<HTMLElement>(MOVES);
    if (!card || !movable(card) || t.closest('button, a, input, select, textarea, label, [contenteditable], canvas')) return;
    // (its title, its top band, or its bare frame)
    if (!title && t !== card && e.clientY - card.getBoundingClientRect().top > BAND) return;
    e.preventDefault();
    getSelection()?.removeAllRanges();
    document.body.classList.add('dialog-dragging');
    const r = card.getBoundingClientRect();
    // from centred-by-transform to plain left/top, so moving it is just setting those
    card.style.transform = 'none';
    card.style.left = `${r.left}px`;
    card.style.top = `${r.top}px`;
    card.style.setProperty('--top', `${r.top}px`);
    card.classList.add('dragging');
    let moved = false;
    const dx = e.clientX - r.left,
      dy = e.clientY - r.top;
    const move = (ev: PointerEvent): void => {
      moved ||= Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > TAP;
      // keep the title reachable: at least 60 px of it on screen, its top below the window's top
      const x = Math.min(innerWidth - 60, Math.max(60 - r.width, ev.clientX - dx));
      const y = Math.min(innerHeight - 40, Math.max(0, ev.clientY - dy));
      card.style.left = `${x}px`;
      card.style.top = `${y}px`;
      card.style.setProperty('--top', `${y}px`); // (a side panel ends above the window's bottom: style.css)
    };
    const up = (): void => {
      card.classList.remove('dragging');
      document.body.classList.remove('dialog-dragging');
      if (moved) swallowClick();
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  });
  // a window made smaller (or a phone turned) puts moved dialogs back in the middle
  addEventListener('resize', () => {
    for (const c of root.querySelectorAll<HTMLElement>(MOVES)) {
      if (movable(c)) continue;
      c.style.transform = '';
      c.style.left = '';
      c.style.top = '';
      c.style.removeProperty('--top');
    }
  });
}

/** How far a sheet is up: its title only, part of it, all of it. */
export type SheetStop = 'folded' | 'half' | 'full';
/** A sheet's heights at its stops (CSS px). */
export type SheetHeights = Record<SheetStop, number>;
const FLICK = 0.4; // px/ms: let go that fast it goes on to the next stop

/** Where a sheet let go at height `h`, moving up at `v` px/ms, comes to rest. */
export function sheetStop(at: SheetHeights, h: number, v: number): SheetStop {
  const stops = (Object.keys(at) as SheetStop[]).sort((a, b) => at[a] - at[b]);
  if (v > FLICK) return stops.find((s) => at[s] > h) ?? stops.at(-1)!;
  if (v < -FLICK) return stops.filter((s) => at[s] < h).at(-1) ?? stops[0];
  return stops.reduce((a, b) => (Math.abs(at[b] - h) < Math.abs(at[a] - h) ? b : a));
}

/** A sheet pulled up and down by its `head`. `pulled`: it is being pulled (all of it has to be there to see); `rest`:
 *  let go, and where it stays. */
export function draggableSheet(root: HTMLElement, head: HTMLElement, heights: () => SheetHeights, pulled: () => void, rest: (s: SheetStop) => void): void {
  head.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || !isSheet()) return;
    const at = heights(),
      from = root.getBoundingClientRect().height;
    let last = { y: e.clientY, t: e.timeStamp },
      h = from,
      v = 0,
      moved = false;
    const move = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      if (!moved) {
        if (Math.abs(ev.clientY - e.clientY) <= TAP) return;
        moved = true;
        head.setPointerCapture(e.pointerId);
        pulled();
      }
      h = Math.min(at.full, Math.max(at.folded, from + e.clientY - ev.clientY));
      root.style.maxHeight = `${h}px`;
      if (ev.timeStamp > last.t) v = (last.y - ev.clientY) / (ev.timeStamp - last.t);
      last = { y: ev.clientY, t: ev.timeStamp };
    };
    const up = (ev: PointerEvent): void => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (!moved) return;
      root.style.maxHeight = '';
      swallowClick();
      rest(sheetStop(at, h, ev.timeStamp - last.t > 80 ? 0 : v)); // (held still before letting go: no flick)
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  });
}
