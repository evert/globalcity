// What belongs to the world on show (main.ts: its connection, map, renderer, UI...). The listeners it puts on what
// outlives it (the window, the document, the map canvas, #ui), its timers and its shortcuts go with it when the page
// moves to another world: each takes the session's signal, or is let go as the session ends.
import { addShortcuts, type Shortcut } from './keys.ts';

let ctl = new AbortController();

/** The session's signal (addEventListener's `signal`): aborted as it ends. */
export const sessionSignal = (): AbortSignal => ctl.signal;
/** Run `fn` as the session ends. */
export function onSessionEnd(fn: () => void): void {
  ctl.signal.addEventListener('abort', fn, { once: true });
}
/** setInterval for as long as the session lasts. */
export function sessionInterval(fn: () => void, ms: number): ReturnType<typeof setInterval> {
  const id = setInterval(fn, ms);
  onSessionEnd(() => clearInterval(id));
  return id;
}
/** Shortcuts (keys.ts) for as long as the session lasts. */
export function sessionShortcuts(...list: Shortcut[]): void {
  onSessionEnd(addShortcuts(...list));
}
/** The session is over: everything it added goes; what is added from now on belongs to the next one. */
export function endSession(): void {
  const old = ctl;
  ctl = new AbortController();
  old.abort();
}
