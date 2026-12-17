// What a mayor may know about their Venus landers (docs/venus.md), for the server and the page: the parts in a ship's
// hold, a lander's jobs, the timetable its jobs come to, and the requests its city's scientists can have. What has to
// be found out on Venus (how fast the heat gets in, what gives out when, what is under a crust, when the volcano
// erupts) is the server's alone (server/src/venusrun.ts, venussites.ts): nothing here gives it away.

/** What a lander can carry (kg). */
export const LANDER_LIMIT = 60;
/** No lander gets further than this (minutes on the ground). */
export const LANDER_LAST = 180;
/** A lander's minute on the ground takes this long (real ms): its whole run one to two minutes. */
export const LANDER_MINUTE_MS = 750;
/** How long it is seen to come down before its first (of those minutes). */
export const LANDER_FALL = 7;
/** How long before its first it is sent, seen all the way down from space (venusdrop.ts). */
export const LANDER_DROP = 25;

export type LanderPart = 'insulation' | 'coolant' | 'battery' | 'antenna' | 'ring' | 'camera' | 'drill' | 'air' | 'mic';
export type LanderPack = Record<LanderPart, number>;
export const LANDER_PARTS: readonly { id: LanderPart; kg: number; max: number }[] = [
  { id: 'insulation', kg: 8, max: 5 },
  { id: 'coolant', kg: 6, max: 6 },
  { id: 'battery', kg: 4, max: 4 },
  { id: 'antenna', kg: 10, max: 1 },
  { id: 'ring', kg: 7, max: 1 },
  { id: 'camera', kg: 5, max: 1 },
  { id: 'drill', kg: 12, max: 1 },
  { id: 'air', kg: 5, max: 1 },
  { id: 'mic', kg: 6, max: 1 },
];
export const packWeight = (p: LanderPack): number => LANDER_PARTS.reduce((s, q) => s + q.kg * p[q.id], 0);
export const emptyPack = (): LanderPack => ({ insulation: 0, coolant: 0, battery: 0, antenna: 0, ring: 0, camera: 0, drill: 0, air: 0, mic: 0 });

/** What a ship brings: its landers, and one hold of parts for all of them. */
export const SHIP_LANDERS = 5;
export const SHIP_HOLD: LanderPack = { insulation: 9, coolant: 13, battery: 9, antenna: SHIP_LANDERS, ring: 4, camera: 3, drill: 4, air: 3, mic: 3 };
/** What is left of hold `h` once a lander has taken `p`. */
export const holdLess = (h: LanderPack, p: LanderPack): LanderPack => Object.fromEntries(LANDER_PARTS.map((q) => [q.id, h[q.id] - p[q.id]])) as LanderPack;

export type LanderJobId = 'photo' | 'air' | 'drill' | 'listen' | 'send' | 'wait';
export interface LanderJob {
  id: LanderJobId;
  /** (waiting only: how long, minutes) */
  min?: number;
}
/** What a job needs aboard, takes (minutes; power in all, Wh; sending: a minute's) and has to send (MB). */
export interface LanderJobDef {
  needs: LanderPart | null;
  min: number;
  power: number;
  data: number;
}
export const LANDER_JOBS: Record<LanderJobId, LanderJobDef> = {
  photo: { needs: 'camera', min: 4, power: 3, data: 8 },
  air: { needs: 'air', min: 8, power: 5, data: 3 },
  drill: { needs: 'drill', min: 12, power: 14, data: 3 },
  listen: { needs: 'mic', min: 20, power: 3, data: 5 },
  send: { needs: null, min: 0, power: 0.8, data: 0 },
  wait: { needs: null, min: 5, power: 0, data: 0 },
};
export const LANDER_JOB_IDS = Object.keys(LANDER_JOBS) as LanderJobId[];
/** A lander has at most this many jobs. */
export const LANDER_JOBS_MAX = 16;

/** Every lander has one battery of its own; those it takes come on top (Wh each). */
export const BATTERY_WH = 20;
/** What a lander draws a minute whatever it does (Wh). */
const IDLE_WH = 0.25;
/** What it sends a minute (MB): without and with the big antenna. */
export const SEND_RATE = [0.8, 2] as const;

/** Minutes after a lander's touchdown. */
export interface LanderSpan {
  from: number;
  to: number;
}
/** Something a job made that has to be sent (MB). */
export interface LanderPacket {
  job: LanderJobId;
  from: number;
  to: number;
  size: number;
  sent: number;
  /** the minute by which all of it was sent */
  home?: number;
}
export interface LanderMinute {
  /** which of the jobs (-1: none left), and whether it waits for the ship */
  job: number;
  waits: boolean;
  overhead: boolean;
  /** what is left in the batteries (Wh), what it holds and what it has sent (MB) */
  power: number;
  held: number;
  sent: number;
}
export interface LanderTimetable {
  minutes: LanderMinute[];
  /** each job's start and end; null: it never came to it, or could not do it */
  spans: (LanderSpan | null)[];
  /** the minute it passed over a job it couldn't do */
  skipped: (number | null)[];
  packets: LanderPacket[];
}
/** What the heat does to a lander, for the server's runs; without it the timetable is the plan's, as if nothing ever
 *  broke or ran out (its power goes below nothing, so that the page sees when it's flat). */
export interface LanderBody {
  /** it can do this job now */
  can(job: LanderJobId): boolean;
  /** its radio's share of SEND_RATE */
  radio: number;
  /** a minute goes by: false, and it was its last */
  minute(t: number, job: LanderJob | null, sending: boolean, power: number): boolean;
}

export const inSpan = (s: readonly LanderSpan[], t: number): boolean => s.some((w) => t >= w.from && t < w.to);
/** How long a job takes, minutes (sending: not known beforehand, 0). */
export const jobMinutes = (j: LanderJob): number => (j.id === 'wait' ? (j.min ?? LANDER_JOBS.wait.min) : LANDER_JOBS[j.id].min);
/** How a lander's jobs go, one after another, minute by minute. Sending waits for the ship to be overhead (`passes`)
 *  and goes on till all is out or the ship is gone; a job cut short by what it was done with giving out is over. */
export function landerTimetable(passes: readonly LanderSpan[], pack: LanderPack, jobs: readonly LanderJob[], body?: LanderBody): LanderTimetable {
  const minutes: LanderMinute[] = [],
    spans: (LanderSpan | null)[] = jobs.map(() => null),
    skipped: (number | null)[] = jobs.map(() => null),
    packets: LanderPacket[] = [];
  const rate = SEND_RATE[pack.antenna ? 1 : 0] * (body?.radio ?? 1);
  const held = (): number => packets.reduce((s, p) => s + p.size - p.sent, 0);
  const able = (id: LanderJobId): boolean => {
    const need = LANDER_JOBS[id].needs;
    return (!need || !!pack[need]) && (body?.can(id) ?? true);
  };
  let power = (1 + pack.battery) * BATTERY_WH,
    sent = 0,
    j = 0,
    since = 0,
    sending = false;
  const next = (): void => {
    j++;
    since = 0;
  };
  for (let t = 0; t < LANDER_LAST; t++) {
    while (j < jobs.length && since === 0 && !(able(jobs[j].id) && (jobs[j].id !== 'send' || held() > 0.001))) {
      // (nothing to send isn't a job it could not do)
      if (!able(jobs[j].id)) skipped[j] = t;
      j++;
    }
    const job = jobs[j] as LanderJob | undefined,
      overhead = inSpan(passes, t);
    if (!job && !body) break;
    let draw = IDLE_WH,
      waits = false,
      out = false;
    if (job) {
      if (since === 0) {
        spans[j] = { from: t, to: t };
        sending = false;
      }
      since++;
      spans[j]!.to = t + 1;
      if (job.id !== 'send') draw += LANDER_JOBS[job.id].power / jobMinutes(job);
      else if (overhead) {
        sending = out = true;
        draw += LANDER_JOBS.send.power;
        let left = rate;
        for (const p of packets) {
          const n = Math.min(left, p.size - p.sent);
          p.sent += n;
          left -= n;
          sent += n;
          if (n > 0 && packetHome(p)) p.home = t + 1;
        }
      } else waits = true;
    }
    power = body ? Math.max(0, power - draw) : power - draw;
    const on = body?.minute(t, job ?? null, out, power) ?? true;
    minutes.push({ job: job ? j : -1, waits, overhead, power, held: held(), sent });
    if (!on) break;
    if (!job) continue;
    if (!able(job.id)) next(); // (what it is done with gave out)
    else if (job.id === 'send') {
      if (held() <= 0.001 || (sending && !inSpan(passes, t + 1))) next();
    } else if (since >= jobMinutes(job)) {
      const size = LANDER_JOBS[job.id].data;
      if (size) packets.push({ job: job.id, from: t + 1 - since, to: t + 1, size, sent: 0 });
      next();
    }
  }
  return { minutes, spans, skipped, packets };
}
export const packetHome = (p: Pick<LanderPacket, 'sent' | 'size'>): boolean => p.sent >= p.size - 0.001;

// --- what comes back --------------------------------------------------------------------------------------------------
/** What can give out in the heat: an instrument, the transmitter or the computer (with which it ends). */
export type VenusFragile = 'air' | 'camera' | 'mic' | 'drill' | 'sender' | 'computer';
/** Something on a photo: which way (radians, 0 east, clockwise as the map lies) and how far (tiles); how high (m). */
export interface LanderSight {
  what: 'smoke' | 'peak' | 'frost' | 'channel' | 'folds';
  angle: number;
  far: number;
  h?: number;
}
/** What is asked for that a drill gets on one kind of ground only. */
export type VenusGroundTask = Extract<VenusTask, 'frost' | 'channel' | 'mountain' | 'folds'>;
/** What a job brought, as it is told once it has been sent. (A drill's `not`: what was asked for then, and isn't there.) */
export type LanderFinding =
  | { job: 'photo'; sights: LanderSight[]; tipped: boolean; erupts: boolean }
  | { job: 'air'; ppm: number; fresh: boolean }
  | { job: 'drill'; through: boolean; ground: 'plain' | 'folds' | 'mountain' | 'frost' | 'channel'; not?: VenusGroundTask[] }
  | { job: 'listen'; eruptions: number[] };

// --- what a city's scientists ask for ----------------------------------------------------------------------------------
/** Heights in the requests (m above the mean), and how long is long (minutes). */
export const ASK_PEAK = 7000,
  ASK_HIGH = 4000,
  ASK_LOW = -500,
  ASK_FLOOR = -1000,
  ASK_LATE = 90,
  ASK_APART = 60,
  ASK_UNBROKEN = 60;
/** A thing one lander can bring back; a request takes one or two of them, from any of the city's landers. */
export type VenusTask = 'frost' | 'twice' | 'late' | 'gas' | 'smoke' | 'peak' | 'channel' | 'floor' | 'mountain' | 'folds' | 'hour' | 'high' | 'low';
export type VenusAsk = 'frost' | 'twice' | 'late' | 'gas' | 'smoke' | 'peak' | 'channel' | 'floor' | 'rocks' | 'hour' | 'airs';
/** Every request there is. (Dropping or adding one: here, in ASK_POOL, and its words in copy/venusMissions.ts. A city
 *  that had one that is gone gets another: mendAsks.) */
export const VENUS_ASKS: Record<VenusAsk, readonly VenusTask[]> = {
  frost: ['frost'],
  twice: ['twice'],
  late: ['late'],
  peak: ['peak'],
  gas: ['gas'],
  smoke: ['smoke'],
  floor: ['floor'],
  channel: ['channel'],
  rocks: ['mountain', 'folds'],
  hour: ['hour'],
  airs: ['high', 'low'],
};
/** A city has one request of each group, one of them easy (ASK_EASY); the second is always about a volcano. */
export const ASK_POOL: readonly (readonly VenusAsk[])[] = [
  ['frost', 'twice', 'peak'],
  ['gas', 'smoke'],
  ['floor', 'channel', 'rocks'],
  ['late', 'hour', 'airs'],
];
export const ASK_EASY: readonly VenusAsk[] = ['peak', 'floor'];
export const isVenusAsk = (v: unknown): v is VenusAsk => typeof v === 'string' && Object.hasOwn(VENUS_ASKS, v);

const one = <T>(a: readonly T[], r: () => number): T => a[Math.min(a.length - 1, Math.floor(r() * a.length))];
/** The requests of a city, by dice `r` (0..1). */
export function pickAsks(r: () => number): VenusAsk[] {
  const easy = one(ASK_EASY, r);
  return ASK_POOL.map((group) => (group.includes(easy) ? easy : one(group, r)));
}
/** A city's requests from a save: one that is no more makes place for another of a group it has none of, and never for
 *  one that it has already done (`have`). */
export function mendAsks(asks: readonly unknown[], have: readonly VenusTask[], r: () => number): VenusAsk[] {
  const out = asks.filter(isVenusAsk);
  return asks.map((a) => {
    if (isVenusAsk(a)) return a;
    const open = (Object.keys(VENUS_ASKS) as VenusAsk[]).filter((q) => !out.includes(q) && !VENUS_ASKS[q].every((t) => have.includes(t))),
      group = open.filter((q) => ASK_POOL.find((g) => !g.some((o) => out.includes(o)))?.includes(q)),
      q = one(group.length ? group : open, r);
    out.push(q);
    return q;
  });
}

// --- what a page sends -------------------------------------------------------------------------------------------------
/** `v` as a pack that a lander can carry, out of what is left of the hold; null: it isn't one. */
export function packFrom(v: unknown, left: LanderPack): LanderPack | null {
  if (!v || typeof v !== 'object') return null;
  const p = emptyPack();
  for (const q of LANDER_PARTS) {
    const n = (v as Record<string, unknown>)[q.id] ?? 0;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > q.max || n > left[q.id]) return null;
    p[q.id] = n;
  }
  return packWeight(p) <= LANDER_LIMIT ? p : null;
}
/** `v` as the jobs of a lander with this pack; null: they aren't. */
export function jobsFrom(v: unknown, pack: LanderPack): LanderJob[] | null {
  if (!Array.isArray(v) || !v.length || v.length > LANDER_JOBS_MAX) return null;
  const out: LanderJob[] = [];
  for (const j of v as unknown[]) {
    const { id, min } = (j ?? {}) as Record<string, unknown>;
    if (typeof id !== 'string' || !Object.hasOwn(LANDER_JOBS, id)) return null;
    const need = LANDER_JOBS[id as LanderJobId].needs;
    if (need && !pack[need]) return null;
    if (id !== 'wait') out.push({ id: id as LanderJobId });
    else if (typeof min === 'number' && Number.isInteger(min) && min > 0 && min <= LANDER_LAST && min % LANDER_JOBS.wait.min === 0) out.push({ id, min });
    else return null;
  }
  return out;
}

// --- what the server tells --------------------------------------------------------------------------------------------
/** A minute of a lander's run as its mayor sees it. */
export interface VenusNow {
  /** which of the jobs (-1: none left), whether it waits for the ship, and whether that is overhead */
  job: number;
  waits: boolean;
  overhead: boolean;
  /** °C inside and outside, what is left of its coolant (0..1) and in its batteries (Wh), and what it holds (MB) */
  inside: number;
  outside: number;
  coolant: number;
  power: number;
  held: number;
}
/** One of a city's landers, for its own mayor only: as far as it has got, then for good. Minutes are after touchdown. */
export interface VenusRecord {
  /** 1 for the city's first */
  n: number;
  /** when it touched down (server ms) */
  at: number;
  x: number;
  y: number;
  /** how high it landed (absent: as high as its square is) */
  metres?: number;
  pack: LanderPack;
  jobs: LanderJob[];
  passes: LanderSpan[];
  /** its last minute (so far, while it works), and what ended it (absent while it works) */
  end: number;
  why?: 'heat' | 'power';
  tipped: boolean;
  spans: (LanderSpan | null)[];
  skipped: (number | null)[];
  /** °C inside and Wh left at the end of every RECORD_EVERY-th minute */
  temps: number[];
  power: number[];
  broke: { part: VenusFragile; at: number; temp: number }[];
  /** the eruptions it stood through, on the volcano itself */
  eruptions: number[];
  /** what its jobs made; what it found comes with those sent in full */
  packets: (LanderPacket & { finding?: LanderFinding })[];
  /** what it brought of all that can be asked for, and which requests that answered */
  did: VenusTask[];
  answered: VenusAsk[];
  /** while it works */
  now?: VenusNow;
}
export const RECORD_EVERY = 2;
/** A city's records are its last so many landers'. */
export const RECORDS_KEPT = 60;
/** A record in the list of them. */
export type VenusRecordHead = Pick<VenusRecord, 'n' | 'at' | 'x' | 'y' | 'metres' | 'end' | 'why' | 'answered'> & { sent: number; made: number };

/** A city's work on Venus (ServerMsg 'myVenus'), for its own mayor only. */
export interface MyVenus {
  /** its requests, and what of each it has */
  asks: { ask: VenusAsk; have: VenusTask[]; done: boolean }[];
  /** how many more it had answered that are no longer asked for */
  past: number;
  /** its ship in orbit: the landers and the parts it has left (null: none there) */
  ship: { landers: number; hold: LanderPack } | null;
  /** its landers, the first first */
  records: VenusRecordHead[];
  /** a lander of its is at work */
  working: boolean;
  /** its first ship got there: Venus' map is open to it */
  open: boolean;
  /** (a test server: it takes devVenus) */
  dev?: true;
}
/** What lander `r` does now (null: it waits, or is done). */
export const landerJobNow = (r: VenusRecord): LanderJobId | null => {
  const id = r.now && !r.now.waits ? r.jobs[r.now.job]?.id : undefined;
  return id && id !== 'wait' ? id : null;
};

/** A city with landers on Venus, as far as everyone may know (ServerMsg 'venus'): how many it landed, how many of its
 *  requests are answered. */
export interface VenusCityInfo {
  ownerId: string;
  cityName: string;
  mayor: string;
  color: string;
  landed: number;
  answered: number;
}

/** A landing on Venus as everyone sees it (ServerMsg 'venus'): a lander at work, or what is left of one. */
export interface VenusLanderInfo {
  id: number;
  /** ('': its city is gone) */
  ownerId: string;
  cityName: string;
  /** its number in its city */
  n: number;
  /** the tile it stands on */
  x: number;
  y: number;
  /** when it touches down (server ms) */
  at: number;
  /** on its side */
  tipped: boolean;
  /** how many minutes it lasted (absent: it works) */
  end?: number;
  /** when it broke up to make room (server ms), as the next one came down there */
  broken?: number;
}

/** A landing square (VENUS_SQUARE) has room for four landers: places of 2 x 2 tiles, the lander on the lower left of its. */
export const SQUARE_PLACES = 4;
export const placeOf = (p: { x: number; y: number }): number => (Math.floor(p.x / 2) & 1) + 2 * (Math.floor(p.y / 2) & 1);
/** The tile to stand on at place `k` of square (sx, sy). */
export const placeTile = (sx: number, sy: number, k: number): { x: number; y: number } => ({ x: sx * 4 + 2 * (k & 1), y: sy * 4 + 2 * (k >> 1) + 1 });

/** Where in its place it came down, from the middle of its tile (art px, 16 to a tile): no two quite in line; on its side
 *  it takes all of it. */
export const landerLean = (l: Pick<VenusLanderInfo, 'id' | 'tipped'>): { x: number; y: number } => ({
  x: l.tipped ? 7 : 3 + Math.floor(7 * dice(l.id, 51)),
  y: Math.floor(3 * dice(l.id, 52)) - 1,
});
/** A small hash in 0..1. */
const dice = (a: number, b: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
/** The very spot it stands on (tiles). */
export const landerSpot = (l: Pick<VenusLanderInfo, 'id' | 'tipped' | 'x' | 'y'>): { x: number; y: number } => {
  const { x, y } = landerLean(l);
  return { x: l.x + 0.5 + x / 16, y: l.y + 0.5 + y / 16 };
};

/** A wreck falls apart by itself: so long it stays whole, then in big pieces, then scrap, and then it is a stain. */
const DAY = 86_400_000;
export const WRECK_WHOLE_MS = 5 * DAY,
  WRECK_PIECES_MS = 7 * DAY,
  WRECK_SCRAP_MS = 21 * DAY;
export type WreckStage = 'works' | 'whole' | 'pieces' | 'scrap' | 'stain';
/** What is left of landing `l` at `now` (server ms); `minuteMs`: LANDER_MINUTE_MS, or a test server's. */
export function wreckStage(l: Pick<VenusLanderInfo, 'at' | 'end' | 'broken'>, now: number, minuteMs = LANDER_MINUTE_MS): WreckStage {
  if (l.end === undefined) return 'works';
  const since = now - Math.min(l.broken ?? Infinity, l.at + l.end * minuteMs + WRECK_WHOLE_MS);
  return since < 0 ? 'whole' : since < WRECK_PIECES_MS ? 'pieces' : since < WRECK_PIECES_MS + WRECK_SCRAP_MS ? 'scrap' : 'stain';
}
