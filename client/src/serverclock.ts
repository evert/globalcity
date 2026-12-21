// The server's clock as this page has it (AppState.serverOffset): what moves by it (a flight followed, a rover
// driving) is placed by Date.now() + the offset every frame. Each message that tells the server's time is late by its
// way here, by more or less each time (a phone's network, a busy server): taken as it comes, the offset would jump by
// that much with every message, and the craft with it. So the least late of the last while's is taken, and the offset
// goes over to it at most a tenth as fast as time goes by; out by more than a second (the page asleep, a clock set),
// at once.

/** How long a message's time counts (ms). */
const KEEP_MS = 30_000;
/** Out by more than this, the offset jumps (ms). */
const JUMP_MS = 1000;
/** ...else it moves this much a ms of time at most. */
const EASE = 0.1;

export class ServerClock {
  /** the server's clock less ours as each message came (`at`: performance.now()) */
  private heardList: { at: number; off: number }[] = [];
  private eased = 0;
  private easedAt = -Infinity;

  /** A message said the server's clock was `now` as it was sent; ours is `local` as it came (`at`: performance.now()). */
  heard(now: number, local = Date.now(), at = performance.now()): void {
    const off = now - local;
    const best = this.best();
    if (best !== null && Math.abs(off - best) > JUMP_MS) this.heardList = [];
    this.heardList = this.heardList.filter((h) => at - h.at < KEEP_MS);
    this.heardList.push({ at, off });
  }

  /** The least late of the last while's (null: none heard). */
  private best(): number | null {
    let best: number | null = null;
    for (const h of this.heardList) if (best === null || h.off > best) best = h.off;
    return best;
  }

  /** The server's clock less ours (ms), now (`at`: performance.now()). */
  offset(at = performance.now()): number {
    const best = this.best();
    if (best === null) return 0;
    if (!Number.isFinite(this.easedAt) || Math.abs(best - this.eased) > JUMP_MS) this.eased = best;
    else {
      const most = EASE * Math.max(0, at - this.easedAt);
      this.eased += Math.max(-most, Math.min(most, best - this.eased));
    }
    this.easedAt = at;
    return this.eased;
  }
}
