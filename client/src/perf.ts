// Performance overlay, for finding where scrolling and zooming stall (?perf=1 turns it on and keeps it on in this
// browser, ?perf=0 or its × turns it off). It shows the frame rate, the longest frames, where the main thread's time
// went in the last second (chunk builds, render, ...), and every freeze with what ran during it. "Copy" puts a
// report on the clipboard, to compare browsers and devices. While it is off each timing call costs one test.

const KEY = 'globalcity.perf';
const CORNER_KEY = 'globalcity.perfCorner';
const SMALL_KEY = 'globalcity.perfSmall';
/** Where the overlay sits (the ⇲ button moves it on): clear of the top bar, the toolbar and the corner minimap; on a
 *  phone it starts halfway up the left side, over the map, the toolbar being along the bottom. */
const CORNERS = ['left:8px;bottom:8px', 'right:8px;top:96px', 'right:8px;bottom:150px', 'left:200px;top:52px', 'left:8px;top:30%'];
const PHONE_CORNER = 4;

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* private mode */
  }
}
/** A frame this long is a stutter... */
const JANK_MS = 50;
/** ...and this long a freeze, kept with what ran during it. */
const FREEZE_MS = 150;
const MAX_FREEZES = 12;
/** Frame-time buckets for the report (upper bounds, ms). */
const BUCKETS = [17, 25, 34, 50, 100, 150, 300, 600, Infinity];

function readFlag(): boolean {
  if (typeof location === 'undefined') return false;
  const q = new URLSearchParams(location.search).get('perf');
  try {
    if (q === '0') localStorage.removeItem(KEY);
    else if (q !== null) localStorage.setItem(KEY, '1');
    return localStorage.getItem(KEY) === '1';
  } catch {
    return q !== null && q !== '0';
  }
}

/** True when the overlay is on: timing calls record. */
export const PERF = readFlag();

interface Acc {
  n: number;
  ms: number;
  max: number;
}
/** the last second's, everything since the start (or reset), and since the last frame */
const win = new Map<string, Acc>(),
  all = new Map<string, Acc>(),
  sinceFrame = new Map<string, Acc>();

function bump(m: Map<string, Acc>, name: string, took: number): void {
  const a = m.get(name);
  if (a) {
    a.n++;
    a.ms += took;
    if (took > a.max) a.max = took;
  } else m.set(name, { n: 1, ms: took, max: took });
}

/** Start timing (0 while the overlay is off). */
export function perfNow(): number {
  return PERF ? performance.now() : 0;
}

/** Record the time since `t0` (from perfNow) under `name`. */
export function perfEnd(name: string, t0: number): void {
  if (!PERF) return;
  const took = performance.now() - t0;
  bump(win, name, took);
  bump(all, name, took);
  bump(sinceFrame, name, took);
}

/** Count something that takes no time worth measuring here (an image arrived). */
export function perfCount(name: string): void {
  if (PERF) perfEnd(name, performance.now());
}

interface Freeze {
  at: Date;
  ms: number;
  /** what ran between the two frames, longest first */
  parts: [string, Acc][];
}

/** What the overlay shows of the game's state each update: label -> value. */
export type PerfGauges = () => Record<string, string | number>;

/** Show the overlay (once, when PERF is on). */
export function startPerfOverlay(gauges: PerfGauges): void {
  if (!PERF || typeof document === 'undefined') return;
  const frames = { n: 0, hist: BUCKETS.map(() => 0), worst: 0, since: performance.now() };
  let winFrames = 0,
    winWorst = 0,
    winJank = 0,
    freezeCount = 0;
  const freezes: Freeze[] = [];
  let worstFreeze: Freeze | null = null;
  let last = performance.now();

  const box = document.createElement('div');
  box.id = 'perf';
  const saved = stored(CORNER_KEY);
  let corner = saved === null ? (innerWidth < 700 ? PHONE_CORNER : 0) : Number(saved) % CORNERS.length || 0;
  /** just the frame line and the latest freeze */
  let small = stored(SMALL_KEY) === '1';
  const place = (): void => {
    for (const side of ['left', 'right', 'top', 'bottom'] as const) box.style[side] = '';
    for (const rule of CORNERS[corner].split(';')) {
      const [k, v] = rule.split(':');
      box.style.setProperty(k, v);
    }
  };
  box.style.cssText =
    'position:fixed;z-index:9999;background:rgba(0,0,0,0.78);color:#cfe3f5;' +
    'font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;padding:6px 8px;border-radius:6px;max-width:min(430px,calc(100vw - 32px));' +
    'pointer-events:none;white-space:pre-wrap;overflow-wrap:anywhere';
  const text = document.createElement('div');
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:6px;margin-top:4px;pointer-events:auto';
  const button = (label: string, title: string, fn: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.textContent = label;
    b.title = title;
    b.style.cssText = 'font:inherit;padding:1px 6px;background:#223;color:inherit;border:1px solid #456;border-radius:4px;cursor:pointer';
    b.onclick = fn;
    bar.append(b);
    return b;
  };
  const copyBtn = button('copy', 'Copy a report of everything since the start (or reset)', () => {
    const r = report();
    console.log(r);
    navigator.clipboard?.writeText(r).then(
      () => flash(copyBtn, 'copied'),
      () => flash(copyBtn, 'see console'),
    );
  });
  button('reset', 'Start the totals again', () => {
    all.clear();
    freezes.length = 0;
    freezeCount = 0;
    worstFreeze = null;
    frames.n = 0;
    frames.hist.fill(0);
    frames.worst = 0;
    frames.since = performance.now();
  });
  button('×', 'Turn the overlay off (?perf=1 turns it on again)', () => {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* private mode */
    }
    location.reload();
  });
  button('⇲', 'Move the overlay to another corner', () => {
    corner = (corner + 1) % CORNERS.length;
    place();
    store(CORNER_KEY, String(corner));
  });
  const sizeBtn = button(small ? '+' : '–', 'Show less or more', () => {
    small = !small;
    sizeBtn.textContent = small ? '+' : '–';
    store(SMALL_KEY, small ? '1' : '0');
    update(false);
  });
  box.append(text, bar);
  place();
  document.body.append(box);

  const flash = (b: HTMLButtonElement, s: string): void => {
    const was = b.textContent;
    b.textContent = s;
    setTimeout(() => (b.textContent = was), 1200);
  };

  // A frame loop of its own, so a stall shows even while the map isn't redrawing: the gap between two frames is how
  // long the main thread was busy (or the page idle, which it never is for long with this loop running).
  const tick = (now: number): void => {
    const gap = now - last;
    last = now;
    // a window covered by another (or a minimised one) gets no frames either, with no visibilitychange in Firefox:
    // a long gap with next to nothing done in it is a pause, not a stall
    let work = 0;
    for (const e of sinceFrame.values()) work += e.ms;
    if (gap >= 1000 && work < gap / 10) {
      sinceFrame.clear();
      requestAnimationFrame(tick);
      return;
    }
    frames.n++;
    winFrames++;
    frames.hist[BUCKETS.findIndex((b) => gap < b)]++;
    if (gap > frames.worst) frames.worst = gap;
    if (gap > winWorst) winWorst = gap;
    if (gap >= JANK_MS) winJank++;
    if (gap >= FREEZE_MS) {
      freezeCount++;
      const f: Freeze = { at: new Date(), ms: gap, parts: [...sinceFrame.entries()].sort((a, b) => b[1].ms - a[1].ms) };
      freezes.unshift(f);
      freezes.length = Math.min(freezes.length, MAX_FREEZES);
      if (!worstFreeze || gap > worstFreeze.ms) worstFreeze = f;
      console.warn(`[perf] ${Math.round(gap)} ms frame: ${partsText(f.parts)}`);
    }
    sinceFrame.clear();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame((now) => {
    last = now;
    requestAnimationFrame(tick);
  });
  // a hidden tab gets no frames: that gap is not a stall
  document.addEventListener('visibilitychange', () => {
    last = performance.now();
    sinceFrame.clear();
  });

  // the observer of long tasks (Chrome only) catches what runs outside the timed sections
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) perfEnd('longtask', performance.now() - e.duration);
    }).observe({ type: 'longtask', buffered: false });
  } catch {
    /* not supported (Firefox, Safari) */
  }

  let shown = '';
  const update = (roll = true): void => {
    if (!roll) {
      text.textContent = small
        ? shown.split('\n')[0] + (freezes[0] ? `\n${clock(freezes[0].at)} ${ms(freezes[0].ms)}: ${partsText(freezes[0].parts)}` : '')
        : shown;
      return;
    }
    const lines: string[] = [];
    lines.push(`fps ${winFrames}  worst ${ms(winWorst)}  stutters ${winJank}  freezes ${freezeCount}`);
    const rows = [...win.entries()].sort((a, b) => b[1].ms - a[1].ms);
    if (rows.length) lines.push('last second     n    total     max');
    for (const [name, a] of rows) lines.push(`${name.padEnd(14)} ${String(a.n).padStart(3)} ${ms(a.ms).padStart(8)} ${ms(a.max).padStart(7)}`);
    const g = gauges();
    const gl: string[] = [];
    for (const [k, v] of Object.entries(g)) gl.push(`${k} ${v}`);
    lines.push(...wrap(gl, 58));
    if (worstFreeze) lines.push(`worst ${ms(worstFreeze.ms)} ${clock(worstFreeze.at)}: ${partsText(worstFreeze.parts)}`);
    for (const f of freezes.slice(0, 4)) lines.push(`${clock(f.at)} ${ms(f.ms).padStart(7)}: ${partsText(f.parts)}`);
    shown = lines.join('\n');
    update(false);
    win.clear();
    winFrames = 0;
    winWorst = 0;
    winJank = 0;
  };
  setInterval(() => update(), 1000);
  update(false);

  const report = (): string => {
    const secs = (performance.now() - frames.since) / 1000;
    const out: string[] = [];
    out.push(`GlobalCity perf report, ${new Date().toISOString()}, ${secs.toFixed(0)} s, ${frames.n} frames`);
    out.push(navigator.userAgent);
    out.push(`dpr ${devicePixelRatio}, window ${innerWidth}x${innerHeight}`);
    out.push(
      Object.entries(gauges())
        .map(([k, v]) => `${k} ${v}`)
        .join(', '),
    );
    out.push('');
    out.push(`frames: worst ${ms(frames.worst)}`);
    let lo = 0;
    for (let i = 0; i < BUCKETS.length; i++) {
      const hi = BUCKETS[i];
      const n = frames.hist[i];
      if (n)
        out.push(
          `  ${(hi === Infinity ? `>= ${lo}` : `${lo}-${hi}`).padEnd(10)} ms ${String(n).padStart(6)}  ${((100 * n) / Math.max(1, frames.n)).toFixed(1)}%`,
        );
      lo = hi;
    }
    out.push('');
    out.push('section          n      total     avg     max');
    for (const [name, a] of [...all.entries()].sort((x, y) => y[1].ms - x[1].ms))
      out.push(`${name.padEnd(14)} ${String(a.n).padStart(5)} ${ms(a.ms).padStart(10)} ${ms(a.ms / a.n).padStart(7)} ${ms(a.max).padStart(7)}`);
    out.push('');
    out.push(`freezes (>= ${FREEZE_MS} ms), newest first:`);
    for (const f of freezes) out.push(`  ${clock(f.at)} ${ms(f.ms).padStart(8)}: ${partsText(f.parts)}`);
    return out.join('\n');
  };
}

function ms(v: number): string {
  return v >= 100 ? `${Math.round(v)}ms` : `${v.toFixed(1)}ms`;
}
function clock(d: Date): string {
  return d.toTimeString().slice(0, 8);
}
function partsText(parts: [string, Acc][]): string {
  if (!parts.length) return 'nothing timed (outside the timed sections)';
  return parts
    .slice(0, 5)
    .map(([name, a]) => `${name}${a.n > 1 ? ` ${a.n}x` : ''} ${ms(a.ms)}`)
    .join(', ');
}
/** Join items with two spaces into lines no longer than `width`. */
function wrap(items: string[], width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const it of items) {
    if (line && line.length + 2 + it.length > width) {
      out.push(line);
      line = it;
    } else line = line ? `${line}  ${it}` : it;
  }
  if (line) out.push(line);
  return out;
}
