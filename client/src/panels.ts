// The dialogs (.panel.card: Budget, Research, World, ...), in one registry with one way to open and close them:
// opening one closes the others (but for the few meant to stay up beside them), Escape closes the one on top, focus
// moves into a dialog when it opens and back to what opened it when it closes.

import { copy } from '@globalcity/shared';

export interface PanelOptions {
  /** opening it leaves the other dialogs open, and theirs leave it (the test-server disaster picker, at the bottom of
   *  the screen; the welcome, which follows the game's state) */
  stacks?: boolean;
  /** called whenever it closes, however (its close button, Escape, another dialog opening) */
  onClose?: () => void;
}

interface Entry {
  el: HTMLElement;
  opts: PanelOptions;
  /** what had the focus when it opened, to give it back on closing */
  opener: HTMLElement | null;
}

let idSeq = 0;

export class Panels {
  private readonly entries = new Map<HTMLElement, Entry>();
  /** open dialogs, the newest last */
  private stack: Entry[] = [];
  /** none opens for now (a lander's cockpit: UI.setCockpit); those open stay so */
  held = false;

  /** Make `el` a dialog: role and label (its h2) for screen readers, a labelled close button. */
  register(el: HTMLElement, opts: PanelOptions = {}): HTMLElement {
    el.setAttribute('role', 'dialog');
    el.tabIndex = -1; // (focusable itself: where the focus goes on opening)
    const title = el.querySelector('h2');
    if (title) {
      title.id ||= `${el.id || 'panel'}-title-${++idSeq}`;
      el.setAttribute('aria-labelledby', title.id);
      el.removeAttribute('aria-label');
    }
    for (const b of el.querySelectorAll<HTMLElement>(':scope > .close')) b.setAttribute('aria-label', copy.panels.register.close);
    this.entries.set(el, { el, opts, opener: null });
    return el;
  }

  isOpen(el: HTMLElement | undefined | null): boolean {
    return !!el && !el.classList.contains('hidden');
  }

  /** Any dialog open (besides `except`)? */
  anyOpen(except?: HTMLElement): boolean {
    for (const e of this.entries.values()) if (e.el !== except && this.isOpen(e.el)) return true;
    return false;
  }

  /** Show a dialog (closing the others, unless one of the two stacks) and move the focus into it: onto `focus`, or the
   *  dialog itself. */
  open(el: HTMLElement, focus?: HTMLElement | null): void {
    const entry = this.entries.get(el);
    if (!entry) throw new Error(`not a registered panel: #${el.id}`);
    if (this.held) return;
    let opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    const already = this.isOpen(el);
    if (!entry.opts.stacks) {
      for (const other of [...this.entries.values()]) {
        if (other === entry || other.opts.stacks || !this.isOpen(other.el)) continue;
        // opened from inside a dialog that now closes (Mayor → Monument): the focus goes back where that one's came from
        if (opener && other.el.contains(opener)) opener = other.opener;
        this.close(other.el, false);
      }
    }
    el.classList.remove('hidden');
    if (!already || !entry.opener) entry.opener = opener && !el.contains(opener) ? opener : entry.opener;
    this.stack = this.stack.filter((e) => e !== entry);
    this.stack.push(entry);
    (focus ?? el).focus({ preventScroll: true });
  }

  /** Hide a dialog; the focus goes back to what opened it if it was inside (or nowhere), unless `restoreFocus` is false. */
  close(el: HTMLElement, restoreFocus = true): void {
    const entry = this.entries.get(el);
    if (!entry) {
      el.classList.add('hidden');
      return;
    }
    const wasOpen = this.isOpen(el);
    el.classList.add('hidden');
    this.stack = this.stack.filter((e) => e !== entry);
    if (!wasOpen) return;
    const focusInside = el.contains(document.activeElement) || document.activeElement === document.body || !document.activeElement;
    const opener = entry.opener;
    entry.opener = null;
    entry.opts.onClose?.();
    if (restoreFocus && focusInside && opener?.isConnected && opener.getClientRects().length > 0) opener.focus({ preventScroll: true });
  }

  /** Open it if closed, close it if open; returns whether it is open now. */
  toggle(el: HTMLElement, focus?: HTMLElement | null): boolean {
    if (this.isOpen(el)) {
      this.close(el);
      return false;
    }
    this.open(el, focus);
    return this.isOpen(el);
  }

  /** Close the dialog on top (the newest open one); false when none is open. */
  closeTop(): boolean {
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const e = this.stack[i];
      if (this.isOpen(e.el)) {
        this.close(e.el);
        return true;
      }
    }
    // shown some other way (the welcome follows the game's state)
    for (const e of this.entries.values()) {
      if (this.isOpen(e.el)) {
        this.close(e.el);
        return true;
      }
    }
    this.stack = [];
    return false;
  }

  /** Close every dialog. */
  closeAll(): void {
    for (const e of this.entries.values()) this.close(e.el, false);
  }
}
