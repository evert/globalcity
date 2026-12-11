// Dialogs (.panel.card: Research, Budget, Milestones, ...) can be dragged by their title on a desktop (a mouse and
// room to spare); on phones they stay centred. A dragged dialog stays where it was left, kept on screen.

/** A mouse and room to spare: dialogs can be moved. */
const canDrag = (): boolean => matchMedia('(pointer: fine)').matches && innerWidth >= 700;

/** (`signal`: let go of the dialogs, session.ts: #ui outlives the world's UI) */
export function draggableDialogs(root: HTMLElement, signal?: AbortSignal): void {
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0 || !canDrag()) return;
      const t = e.target as HTMLElement;
      const title = t.closest('h2');
      const card = title?.closest<HTMLElement>('.panel.card');
      if (!title || !card || t.closest('button, a, input, select, textarea')) return;
      e.preventDefault();
      const r = card.getBoundingClientRect();
      // from centred-by-transform to plain left/top, so moving it is just setting those
      card.style.transform = 'none';
      card.style.left = `${r.left}px`;
      card.style.top = `${r.top}px`;
      card.classList.add('dragging');
      const dx = e.clientX - r.left,
        dy = e.clientY - r.top;
      const move = (ev: PointerEvent): void => {
        // keep the title reachable: at least 60 px of it on screen, its top below the window's top
        const x = Math.min(innerWidth - 60, Math.max(60 - r.width, ev.clientX - dx));
        const y = Math.min(innerHeight - 40, Math.max(0, ev.clientY - dy));
        card.style.left = `${x}px`;
        card.style.top = `${y}px`;
      };
      const up = (): void => {
        card.classList.remove('dragging');
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    },
    { signal },
  );
  // a window made smaller (or a phone turned) puts moved dialogs back in the middle
  addEventListener(
    'resize',
    () => {
      if (canDrag()) return;
      for (const c of root.querySelectorAll<HTMLElement>('.panel.card')) {
        c.style.transform = '';
        c.style.left = '';
        c.style.top = '';
      }
    },
    { signal },
  );
}
