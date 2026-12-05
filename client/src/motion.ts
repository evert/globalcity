// The visitor's "reduce motion" setting, in one place: whatever moves on its own (weather, quake shake, disaster
// snow and rain, the globe's spin) asks here.
const query: MediaQueryList | null = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** True when the visitor asked for less motion (checked live: the setting can change while the page is open). */
export function reducedMotion(): boolean {
  return query?.matches ?? false;
}

/** Calls `fn` whenever the setting changes; returns an unsubscribe. */
export function onReducedMotionChange(fn: (reduced: boolean) => void): () => void {
  if (!query) return () => {};
  const h = (e: MediaQueryListEvent): void => fn(e.matches);
  query.addEventListener('change', h);
  return () => query.removeEventListener('change', h);
}
