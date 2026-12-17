// A Venus lander's run (docs/venus.md): what the heat does to it, what its jobs bring, and which of its city's requests
// that meets. All of it follows from the spot, what it carries and its jobs; nothing is left to chance. Worked out as it
// is dropped. The numbers here, and what is found where, are what a mayor has to find out: they stay on the server.
import {
  ASK_APART,
  ASK_FLOOR,
  ASK_HIGH,
  ASK_LATE,
  ASK_LOW,
  ASK_PEAK,
  ASK_UNBROKEN,
  LANDER_LAST,
  VENUS_ASKS,
  VENUS_SQUARE,
  inSpan,
  jobMinutes,
  landerTimetable,
  packetHome,
  type LanderFinding,
  type LanderJob,
  type LanderPack,
  type LanderPacket,
  type LanderSight,
  type LanderSpan,
  type LanderTimetable,
  type VenusAsk,
  type VenusFragile,
  type VenusTask,
} from '@globalcity/shared';
import { toward, type Beside, type Rock, type Square, type VenusSites } from './venussites.ts';

/** Inside (°C): where it starts, where the coolant melts, what a tank of it takes up (degrees' worth), and what leaks
 *  in: a share of the difference with outside every minute, less with each layer, and less in thinner air. */
const START = 5,
  MELT = 30,
  TANK = 48,
  LEAK = 0.0135,
  LAYER = 0.75,
  OWN_HEAT = 0.25;
/** What a job warms it, all in all (sending: a minute). */
const WARMS: Record<LanderJob['id'], number> = { photo: 4, air: 8, drill: 24, listen: 3, send: 1.2, wait: 0 };
/** The inside temperature each part gives out at. */
export const GIVES_OUT: Record<VenusFragile, number> = { air: 45, camera: 65, mic: 95, drill: 105, sender: 130, computer: 145 };
const FRAGILE = Object.keys(GIVES_OUT) as VenusFragile[];
const PART_OF: Partial<Record<LanderJob['id'], VenusFragile>> = { photo: 'camera', air: 'air', drill: 'drill', listen: 'mic', send: 'sender' };
/** From this roughness a lander without the wide ring ends up on its side. */
export const TIPS_AT = 4;
/** How many times to drill to get through a channel's crust, or the frost. */
export const CRUST = 2;
/** How much hotter the ground is at a volcano's vents, and during an eruption on top of that. */
const VENT_HOT = 30,
  ERUPTION_HOT = 25;
/** How far a photo shows things (its own landing square and those around it), and how far an eruption is heard: squares. */
const SIGHT = 1.5,
  EARSHOT = 3;

/** What is going on under the ground: the volcano at work with its eruptions (minutes after a touchdown: they keep time
 *  with the ship, so it is the same for every lander). */
export interface VenusActivity {
  /** (VenusSites.volcanoes) */
  volcano: number;
  eruptions: readonly LanderSpan[];
}
const ERUPTION_MIN = 6;
/** Every `round` minutes from `first` on. */
const times = (first: number, round: number): number[] => {
  const out: number[] = [];
  for (let t = first; t < LANDER_LAST; t += round) out.push(Math.round(t));
  return out;
};

/** A volcano's eruptions, by dice `r`. */
export const rollEruptions = (r: () => number): LanderSpan[] => {
  const first = 20 + 32 * r();
  return times(first, 38 + 14 * r()).map(eruption);
};
export const eruption = (from: number): LanderSpan => ({ from, to: from + ERUPTION_MIN });

/** All that matters to a lander about a spot: a landing square, all of it alike. */
export interface Spot extends Square {
  metres: number;
  rough: number;
  tempC: number;
  bar: number;
  passes: LanderSpan[];
  rock: Rock;
  frost: boolean;
  channel: boolean;
  /** it's on a vent of the volcano at work; its eruptions, whether they are heard, and how far it is (tiles) */
  vent: boolean;
  eruptions: readonly LanderSpan[];
  earshot: boolean;
  volcanoFar: number;
  sights: LanderSight[];
}

export function spotAt(s: VenusSites, a: VenusActivity, p: Square): Spot {
  const v = summitFrom(s, a, p);
  return {
    x: p.x,
    y: p.y,
    ...s.ground(p),
    passes: s.passes(p),
    rock: s.rock(p),
    frost: s.frost(p),
    channel: s.channel(p),
    vent: v.d === 0,
    eruptions: a.eruptions,
    earshot: v.d <= EARSHOT,
    volcanoFar: v.d * VENUS_SQUARE,
    sights: panorama(s, a, p),
  };
}

/** The nearest square of the summit of the volcano at work, as seen from p. */
const summitFrom = (s: VenusSites, a: VenusActivity, p: Square): Beside =>
  s
    .vents(a.volcano)
    .map((q) => ({ ...q, ...toward(p, q) }))
    .reduce((x, y) => (y.d < x.d ? y : x));

/** What there is to be seen from p, the furthest first. (Of squares alike that stand side by side in the view, the
 *  nearest: one photo is kept in a few numbers.) */
function panorama(s: VenusSites, a: VenusActivity, p: Square): LanderSight[] {
  const out: LanderSight[] = [];
  const h = (q: Square): number => s.ground(q).metres;
  const add = (what: LanderSight['what'], q: { dx: number; dy: number; d: number }, metres?: number): void => {
    const angle = Math.round(Math.atan2(q.dy, q.dx) * 100) / 100,
      far = Math.round(q.d * VENUS_SQUARE * 10) / 10;
    out.push({ what, angle, far, ...(metres === undefined ? {} : { h: metres }) });
  };
  for (const t of s.tops) {
    const q = toward(p, t);
    if (q.d <= SIGHT) add('peak', q, h(t));
  }
  const v = summitFrom(s, a, p);
  if (v.d <= SIGHT) add('smoke', v, h(v));
  for (const [what, is] of [
    ['frost', (q) => s.frost(q)],
    ['channel', (q) => s.channel(q)],
    ['folds', (q) => s.rock(q) === 'folds'],
  ] as [LanderSight['what'], (q: Square) => boolean][]) {
    const ways = new Set<number>();
    for (const q of s.near(p, SIGHT, is).sort((x, y) => x.d - y.d)) {
      const way = Math.round(Math.atan2(q.dy, q.dx) / (Math.PI / 6));
      if (q.d > 0 && ways.has(way)) continue;
      ways.add(way);
      add(what, q, what === 'frost' ? h(q) : undefined);
    }
  }
  return out.sort((x, y) => y.far - x.far);
}

/** A packet with what is in it, and what it shows of the ground around. */
export interface RunPacket extends LanderPacket {
  finding: LanderFinding;
}
export interface LanderRun extends Omit<LanderTimetable, 'packets'> {
  packets: RunPacket[];
  tipped: boolean;
  /** °C inside and out, and what is left of its coolant (0..1), each minute */
  temps: { inside: number; outside: number; coolant: number }[];
  broke: { part: VenusFragile; at: number; temp: number }[];
  end: { at: number; why: 'heat' | 'power' };
  /** the last minute it sent anything (-1: never) */
  lastSent: number;
  /** what it did of all there is to ask, and the packets that did it */
  did: Map<VenusTask, RunPacket[]>;
}

/** The run of a lander at `spot`. `leak`: as if the heat got in that much faster or slower (the bots' guesses). */
export function flyLander(spot: Spot, pack: LanderPack, jobs: readonly LanderJob[], leak = 1): LanderRun {
  const tipped = spot.rough >= TIPS_AT && !pack.ring;
  const k = ((LEAK * leak) / (1 + LAYER * pack.insulation)) * (spot.bar / 92) ** 0.4;
  const temps: LanderRun['temps'] = [],
    broke: LanderRun['broke'] = [],
    dead = new Set<VenusFragile>();
  let temp = START,
    coolant = pack.coolant * TANK,
    lastSent = -1,
    end: LanderRun['end'] = { at: LANDER_LAST, why: 'heat' };
  const table = landerTimetable(spot.passes, pack, jobs, {
    radio: tipped ? 0.5 : 1,
    can: (id) => !dead.has(PART_OF[id] ?? 'computer') && !(id === 'drill' && tipped),
    minute: (t, job, sending, power) => {
      const outside = spot.tempC + (spot.vent ? VENT_HOT + (inSpan(spot.eruptions, t) ? ERUPTION_HOT : 0) : 0);
      const warm = !job ? 0 : job.id === 'send' ? (sending ? WARMS.send : 0) : WARMS[job.id] / jobMinutes(job);
      if (sending) lastSent = t;
      // what leaks in and what it makes itself warms it, or melts coolant while there is any
      let q = (outside - temp) * k + OWN_HEAT + warm;
      const up = Math.max(0, Math.min(q, MELT - temp));
      temp += up;
      q -= up;
      const taken = Math.min(q, coolant);
      coolant -= taken;
      temp += q - taken;
      for (const part of FRAGILE)
        if (temp >= GIVES_OUT[part] && !dead.has(part)) {
          dead.add(part);
          if (part === 'sender' || part === 'computer' || pack[part]) broke.push({ part, at: t + 1, temp });
        }
      temps.push({ inside: temp, outside, coolant: pack.coolant ? coolant / (pack.coolant * TANK) : 0 });
      if (!dead.has('computer') && power > 0) return true;
      end = { at: t + 1, why: power > 0 ? 'heat' : 'power' };
      return false;
    },
  });
  let holes = 0;
  const run: LanderRun = {
    ...table,
    packets: table.packets.map((p) => ({ ...p, finding: look(spot, p, tipped, p.job === 'drill' ? ++holes : 0) })),
    tipped,
    temps,
    broke,
    end,
    lastSent,
    did: new Map(),
  };
  run.did = didIn(spot, run);
  return run;
}

function look(s: Spot, p: LanderPacket, tipped: boolean, hole: number): LanderFinding {
  const during = s.eruptions.some((e) => e.from < p.to && e.to > p.from);
  switch (p.job) {
    case 'photo': {
      // (on its side it sees the half to its east, and ground)
      const sights = tipped ? s.sights.filter((z) => z.far < 0.1 || Math.cos(z.angle) > 0.1) : s.sights;
      return { job: 'photo', tipped, erupts: during && sights.some((z) => z.what === 'smoke'), sights };
    }
    case 'air':
      return {
        job: 'air',
        ppm: Math.round((s.vent ? 900 : 60 + 560 / (1 + s.volcanoFar ** 2 * 0.35)) / 10) * 10 + (s.vent && during ? 1400 : 0),
        fresh: s.vent && during,
      };
    case 'drill':
      return { job: 'drill', through: hole >= CRUST, ground: s.frost ? 'frost' : s.channel ? 'channel' : s.rock };
    default:
      return {
        job: 'listen',
        eruptions: s.earshot ? s.eruptions.map((e) => e.from).filter((t) => t >= p.from && t < p.to) : [],
      };
  }
}

/** What a run did: what got home counts if it is what was asked for, in so many words; nothing else is held against it.
 *  `home`: what counts as home (everything it made: to see what it nearly did). */
export function didIn(
  s: Pick<Spot, 'metres'>,
  r: Pick<LanderRun, 'packets' | 'lastSent'>,
  home: (p: RunPacket) => boolean = packetHome,
): Map<VenusTask, RunPacket[]> {
  const out = new Map<VenusTask, RunPacket[]>(),
    // (as high as the screen says: to a tenth of a km)
    h = Math.round(s.metres / 100) * 100;
  const did = (t: VenusTask, ...p: RunPacket[]): void => void (out.has(t) || out.set(t, p));
  let first: RunPacket | null = null,
    row: RunPacket[] = [];
  for (const p of r.packets) {
    if (!home(p)) continue;
    const f = p.finding;
    if (f.job === 'photo') {
      if (f.erupts) did('smoke', p);
      if (h >= ASK_PEAK) did('peak', p);
      first ??= p;
      if (p.from - first.from >= ASK_APART) did('twice', first, p);
    } else if (f.job === 'air') {
      if (f.fresh) did('gas', p);
      if (h >= ASK_HIGH) did('high', p);
      if (h <= ASK_LOW) did('low', p);
    } else if (f.job === 'drill') {
      if (f.ground === 'frost' && f.through) did('frost', p);
      if (f.ground === 'channel' && f.through) did('channel', p);
      if (f.ground === 'folds') did('folds', p);
      if (f.ground === 'mountain' || (f.ground === 'frost' && f.through)) did('mountain', p);
      if (h <= ASK_FLOOR) did('floor', p);
    } else {
      // an hour without a break: one job of listening right after the other
      row = row.at(-1)?.to === p.from ? [...row, p] : [p];
      if (p.to - row[0].from >= ASK_UNBROKEN) did('hour', ...row);
    }
  }
  if (h <= ASK_LOW && r.lastSent >= ASK_LATE) did('late', ...r.packets.filter((p) => p.sent > 0).slice(-1));
  return out;
}

/** The requests that `done` things meet. */
export const asksMet = (asks: readonly VenusAsk[], done: ReadonlySet<VenusTask>): VenusAsk[] => asks.filter((a) => VENUS_ASKS[a].every((t) => done.has(t)));
