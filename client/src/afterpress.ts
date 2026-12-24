// A panel that draws its buttons anew on its own (each second, or as the server sends news) loses a click if that
// happens between the press and the release: the button pressed is gone. So such a redraw waits for the release.

/** How long after the release a held redraw comes, ms (a touch's click comes a little after it). */
const CLICK_MS = 60;

/** `draw`, but held while a press on `root` is under way, until just after its click. */
export function afterPress(root: EventTarget, draw: () => void, page: EventTarget = window): () => void {
  let down = false,
    held = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  const release = (): void => {
    if (!down) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      down = false;
      if (!held) return;
      held = false;
      draw();
    }, CLICK_MS);
  };
  root.addEventListener('pointerdown', () => {
    clearTimeout(timer);
    down = true;
  });
  // (on the page, before anything can stop them: the release may be off the panel)
  for (const e of ['pointerup', 'pointercancel', 'blur']) page.addEventListener(e, release, true);
  return () => {
    if (down) held = true;
    else draw();
  };
}
