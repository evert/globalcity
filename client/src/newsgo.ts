// Where a click on news (a toast, an inbox item) takes us: what it opens first (the Mars rover's survey report; a craft,
// followed while it flies; goods, followed on their way), else where it happened. One rule for every kind of news: the server sets what each opens
// and where it was (shared protocol.ts InboxItem).
import type { Place, ToastOpen } from '@globalcity/shared';

export interface NewsGoes {
  /** the Mars rover's survey report */
  report(): void;
  /** the rover test yard at its base levels */
  baseLevels(): void;
  /** follow flight `id`; false: it is gone (or space is closed to us: `tell` says so) */
  follow(id: string, tell: boolean): boolean;
  /** follow shipment `id`'s train or ship; false: it is there already */
  ship(id: string): boolean;
  /** go to the tile */
  goTo(at: Place): void;
}

export function goToNews(what: ToastOpen | undefined, at: Place | undefined, go: NewsGoes): void {
  if (what === 'marsReport') return go.report();
  if (what === 'baseLevels') return go.baseLevels();
  // (said why not only when there's nowhere else to go)
  if (what && ('shipment' in what ? go.ship(what.shipment) : go.follow(what.flight, !at))) return;
  if (at) go.goTo(at);
}
