// What the pages are sent of Mars (marsrovers.ts): the whole map as a page starts watching it, then only what changed
// (marsdelta.ts), each page from the version it was last sent; a mayor's rover panel the same way. A page that has
// nothing (it just connected, or came back to Mars) gets it all.
import {
  marsMapDelta,
  myMarsDelta,
  type MarsMapState,
  type MarsRoverInfo,
  type MarsShield,
  type MarsWreck,
  type MyMarsRover,
  type ServerMsg,
} from '@globalcity/shared';

/** A page, as the feed knows it: what it was last sent. */
export interface MarsPage {
  /** the Mars map, while it watches it */
  marsMap?: MarsMapState;
  /** its mayor's rover, and that version */
  marsMine?: { v: number; mine: MyMarsRover };
}

export class MarsFeed {
  /** the versions of the map and the panels sent */
  private v = 0;

  constructor(
    /** the map as the Earth sees it at `now` */
    private readonly map: (now: number) => { rovers: MarsRoverInfo[]; wrecks: MarsWreck[]; shields: MarsShield[] },
    /** a message to a page */
    private readonly send: (page: MarsPage, s: string) => void,
  ) {}

  private mapNow(now: number): MarsMapState {
    return { v: ++this.v, ...this.map(now) };
  }
  private wholeMsg(m: MarsMapState, now: number): string {
    return JSON.stringify({ t: 'marsRovers', rovers: m.rovers, wrecks: m.wrecks, shields: m.shields, now, v: m.v } satisfies ServerMsg);
  }

  /** The whole map, to a page starting to watch it (or asking again); its changes go from there. */
  whole(page: MarsPage, now = Date.now()): void {
    const m = this.mapNow(now);
    page.marsMap = m;
    this.send(page, this.wholeMsg(m, now));
  }
  /** It stopped watching Mars: the whole map when it is back. */
  leave(page: MarsPage): void {
    page.marsMap = undefined;
  }

  /** The map changed: each of those watching it hears what changed since it was last told (all of it if it has
   *  nothing, or if that is shorter). */
  changed(pages: Iterable<MarsPage>, now = Date.now()): void {
    let m: MarsMapState | null = null,
      full: string | null = null;
    // (one change for all those that had the same map: most often everyone)
    const sent = new Map<MarsMapState, string | null>();
    for (const page of pages) {
      m ??= this.mapNow(now);
      const prev = page.marsMap;
      let s = prev ? sent.get(prev) : undefined;
      if (prev && s === undefined) {
        const d = marsMapDelta(prev, m);
        if (!d.from && !d.rovers && !d.wrecks && !d.shields) s = null;
        else {
          full ??= this.wholeMsg(m, now);
          s = JSON.stringify({ t: 'marsRoversDelta', now, ...d } satisfies ServerMsg);
          if (s.length >= full.length) s = full;
        }
        sent.set(prev, s);
      }
      if (s === null) continue; // (nothing it sees changed: it keeps what it has, and the next change goes from there)
      this.send(page, s ?? (full ??= this.wholeMsg(m, now)));
      page.marsMap = m;
    }
  }

  /** A mayor's rover, to one of their pages: what changed since it was last sent it, or all of it (whole: on asking,
   *  or as it starts watching Mars; or when that is shorter). */
  mine(page: MarsPage, mine: MyMarsRover | null, whole = false, now = Date.now()): void {
    const prev = page.marsMine,
      v = ++this.v;
    if (!whole && prev && mine) {
      const d = myMarsDelta(prev.mine, mine, prev.v, v);
      if (!d) return; // (nothing changed: nothing sent, and the next change goes from what it has)
      const s = JSON.stringify({ t: 'marsRoverDelta', now, ...d } satisfies ServerMsg);
      const full = JSON.stringify({ t: 'marsRover', mine, now, v } satisfies ServerMsg);
      page.marsMine = { v, mine };
      this.send(page, s.length < full.length ? s : full);
      return;
    }
    page.marsMine = mine ? { v, mine } : undefined;
    this.send(page, JSON.stringify({ t: 'marsRover', mine, now, v } satisfies ServerMsg));
  }
}
