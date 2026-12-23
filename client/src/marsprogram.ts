// What the Mars rover's panel (marspanel.ts) shows, worked out from what the server says of my rover: one model for
// every stage, so that orbit and the ground go through the same listing, keys, Send and status block. In orbit (and
// while Land here is on its way and the rover comes down) the program is a single Land, its tile the one picked on the
// map, and the kit that one instruction; on the ground it is the program being written and what the rover can run.
// Pure: no DOM, so it can be tested (client/test/marsprogram.test.ts).
import type { LinkLook } from './linkstatus.ts';
import {
  ORBIT_KIT,
  copy,
  flightStage,
  lightMs,
  programText,
  type Dir,
  type FlightInfo,
  type Kit,
  noProgress,
  type MyCargo,
  type MyMarsRover,
  type Op,
  type Program,
  type RoverStep,
  type Sensor,
  MINE,
} from '@globalcity/shared';

const T = copy.marsRover.panel;

/** What the Mars rover's row in the Launch panel says of the one my city has, in place of a price: a city has one at a
 *  time. Null: none (or lost, its survey unfinished: another can go). `over`: the city's survey is complete. */
export function roverMark(m: Pick<MyMarsRover, 'stage'> | null | undefined, over: boolean): { text: string; cls: 'go' | 'ok' } | null {
  const S = copy.moonPanel.status;
  switch (m?.stage) {
    case 'flying':
      return { text: S.onTheWay, cls: 'go' };
    case 'orbit':
      return { text: S.inOrbit, cls: 'go' };
    case 'ground':
    case 'parked':
      return { text: S.onMars, cls: 'ok' };
    default:
      return over ? { text: S.done, cls: 'ok' } : null;
  }
}

/** A command on its way to the rover, then what it does there: Land here (then its descent, till touchdown), a
 *  program (then its run, as long as it runs), Stop (it only goes). Seen here as it happens on Mars. */
export interface Link {
  kind: 'land' | 'up' | 'stop';
  sent: number;
  /** reaches Mars */
  arrives: number;
  /** a landing's touchdown (its run's end) */
  end?: number;
}

export interface PanelModel {
  /** in orbit, or Land here on its way and the rover coming down: the program is one Land */
  landing: boolean;
  /** can the program be changed (in orbit; on the ground, working) */
  editable: boolean;
  kit: Kit;
  lines: Program;
  /** the line lit as running now (-1: none) */
  lit: number;
  /** when what the lit line does is done (ms; 0: none): its countdown beside it */
  litUntil: number;
  /** the foot's buttons */
  buttons: ('stop' | 'send')[];
  /** the program's memory count and its Text toggle (not for one Land) */
  head: boolean;
  /** the rover's readings: battery, wear, the sun, where, light time (on the ground) */
  stats: boolean;
  goals: boolean;
  /** what is on its way, or running */
  links: Link[];
}

/** the panel's model while a machine picked has yet to be heard of (nothing drawn from it) */
export const EMPTY: MyMarsRover = {
  stage: 'flying',
  ops: [],
  regs: [],
  memory: 0,
  last: null,
  running: false,
  program: '',
  uplink: null,
  stop: null,
  landing: null,
  log: [],
  goals: [],
  progress: noProgress(),
  done: {},
  reports: [],
  landedAt: 0,
  light: 0,
};
/** A rocket's lander (marsbase.ts) as a rover in the panel: in orbit, its program one Land; once Land is sent, coming
 *  down as the rover does till touchdown. */
export const landerRover = (k: MyCargo): MyMarsRover =>
  k.stage === 'orbit' && !k.landing ? { ...EMPTY, stage: 'orbit' } : { ...EMPTY, stage: 'ground', landing: k.landing };

/** Is flight `id` mayor `me`'s survey rover in orbit round Mars, its landing still to pick? */
export const roverInOrbit = (flights: readonly FlightInfo[], id: string, me: string | undefined, now: number): boolean =>
  flights.some((f) => f.id === id && f.kind === 'marsrover' && f.ownerId === me && flightStage(f, now) === 'there' && !f.marsLand);

/** On the ground taking programs: working, or parked with its survey done (it works on till it joins the base). */
export const atWork = (m: MyMarsRover): boolean => m.stage === 'ground' || (m.stage === 'parked' && !m.joined);

/** The Land line for tile (x, y). */
export const landLine = (x: number, y: number): Program[number] => ({ op: 'LAND', args: [String(x), String(y)] });

/** The panel for rover m at `now`: `spot` the tile picked to land on (in orbit), `draft` the program being written. */
export function panelModel(m: MyMarsRover, spot: { x: number; y: number } | null, draft: Program, now: number): PanelModel {
  const landing = m.stage === 'orbit' || (m.stage === 'ground' && !m.last);
  const links = linksOf(m, now);
  if (landing) {
    const at = m.stage === 'orbit' ? spot : m.landing;
    const coming = !!m.landing && now >= m.landing.arrives && now < m.landing.down;
    return {
      landing,
      editable: m.stage === 'orbit',
      kit: { ops: new Set(ORBIT_KIT), regs: new Set() },
      lines: at ? [landLine(at.x, at.y)] : [],
      lit: coming ? 0 : -1,
      litUntil: coming ? m.landing!.down : 0,
      buttons: ['send'],
      head: false,
      stats: false,
      // (going on with a lost rover's survey: its goals, to land near one still to do)
      goals: !!m.resume,
      links,
    };
  }
  const ground = atWork(m);
  const lit = ground && m.running && m.last && m.last.line >= 0 && programText(draft) === m.program ? m.last.line : -1;
  return {
    landing,
    editable: ground,
    kit: { ops: new Set(m.ops as Op[]), regs: new Set(m.regs.filter((r) => !(MINE as readonly string[]).includes(r)) as Sensor[]) },
    lines: draft,
    // (the line it runs, if what is in the listing is what it runs)
    lit,
    litUntil: lit >= 0 ? m.last!.at + m.last!.ms : 0,
    buttons: ground ? ['stop', 'send'] : [],
    head: true,
    stats: true,
    // (its survey's goals while it does them: once complete, its report is the dock's Survey)
    goals: m.stage === 'ground' && !m.machine,
    links,
  };
}

/** The commands on their way to rover m at `now`, and a landing or program running from one. */
export function linksOf(m: MyMarsRover, now: number): Link[] {
  const out: Link[] = [];
  if (m.landing && now < m.landing.down) out.push({ kind: 'land', sent: m.landing.at, arrives: m.landing.arrives, end: m.landing.down });
  if (!atWork(m) || !m.last) return out;
  if (m.uplink && now < m.uplink.arrives) out.push({ kind: 'up', sent: m.uplink.at, arrives: m.uplink.arrives });
  else if (m.running) {
    // (running since its program arrived: when it was sent, as near as the light time then says)
    const up = [...m.log].reverse().find((e) => e.op === 'UP');
    if (up) out.push({ kind: 'up', sent: up.at - lightMs(up.at), arrives: up.at });
  }
  if (m.stop && now < m.stop.arrives) out.push({ kind: 'stop', sent: m.stop.at, arrives: m.stop.arrives });
  return out;
}

/** Where on the bar a command reaches Mars (%): the leg out, then the run. Stop has no run. */
export const MARS_AT = 70;

/** A link as drawn at `now` (linkstatus.ts): its title, its leg's label and big clock (ms: left, or run so far), the bar
 *  filled (%), the notch where it reaches Mars (%), and whether it runs with no end in sight. `toWhere` is the leg out's
 *  label (the test yard's: to the rover). */
export function linkView(k: Link, now: number, toWhere: string = T.cmd.toMars): LinkLook {
  const mid = k.kind === 'stop' ? 100 : MARS_AT;
  if (now < k.arrives) {
    const share = (now - k.sent) / Math.max(1, k.arrives - k.sent);
    return { title: T.cmd.sent[k.kind], label: toWhere, clock: k.arrives - now, fill: Math.max(0, share) * mid, mid, running: false };
  }
  if (k.kind === 'land') {
    const end = k.end ?? k.arrives;
    const share = (now - k.arrives) / Math.max(1, end - k.arrives);
    return { title: T.cmd.running.land, label: T.cmd.touchdown, clock: end - now, fill: mid + Math.min(1, share) * (100 - mid), mid, running: false };
  }
  return { title: T.cmd.running.up, label: T.cmd.runFor, clock: now - k.arrives, fill: 100, mid, running: true };
}

/** Rovers on Mars' map are drawn this long behind the news of them (marsmap.ts), so that each step is known before it
 *  is drawn (the server tells once a second); my rover's panel shows it as of then too (shownRover). */
export const DRAWN_BEHIND_MS = 1500;

/** Where a rover is drawn at `t` from its latest steps (MarsRoverInfo.path, oldest first): on its way between two tiles
 *  (x, y fractional) or turning (facing the new way from halfway), or doing something where it stands; `ahead` its
 *  steps onto a tile still to come, `k` how far onto the newest tile it reached (1: there), `wait` ms till it next
 *  moves (0: moving now, Infinity: done). */
export interface DrawnPose {
  x: number;
  y: number;
  dir: Dir;
  ahead: number;
  k: number;
  wait: number;
  /** what it does where it stands (DRL, AIR, PIC, LOOK, WAIT): which, since when, for how long */
  doing?: RoverStep;
}
/** what a rover is seen doing on the map where it stands */
const DOINGS: ReadonlySet<string> = new Set(['DRL', 'AIR', 'PIC', 'LOOK', 'WAIT', 'GRAB', 'DROP', 'CABLE', 'SMASH', 'FILL']);
const moved = (a: RoverStep, b: RoverStep): boolean => a.x !== b.x || a.y !== b.y;
export function drawnPose(path: readonly RoverStep[], t: number): DrawnPose {
  // (the last step begun by t; the steps after it not)
  let i = path.length - 1;
  while (i > 0 && path[i].at > t) i--;
  let ahead = 0;
  for (let j = i + 1; j < path.length; j++) if (moved(path[j - 1], path[j])) ahead++;
  const next = path[i + 1],
    wait = next ? Math.max(0, next.at - t) : Infinity;
  // (the last step begun that moved or turned it: a log line of no time after it, as Stop or the end, takes nothing)
  let j = i;
  while (j > 0 && !moved(path[j - 1], path[j]) && path[j - 1].dir === path[j].dir) j--;
  const e = path[i],
    s = path[j],
    was = path[j - 1];
  if (!was || t < s.at || t >= s.at + s.ms) {
    const doing = DOINGS.has(e.op) && t >= e.at && t < e.at + e.ms ? e : undefined;
    return { x: e.x, y: e.y, dir: e.dir, ahead, k: 1, wait, ...(doing ? { doing } : {}) };
  }
  const k = (t - s.at) / s.ms;
  if (!moved(was, s)) return { x: s.x, y: s.y, dir: k < 0.5 ? was.dir : s.dir, ahead, k: 1, wait: Math.min(wait, k < 0.5 ? s.ms / 2 - (t - s.at) : wait) };
  // (across the map's wrap: the short way)
  let dx = s.x - was.x;
  if (Math.abs(dx) > 1) dx = -Math.sign(dx);
  return { x: was.x + dx * k, y: was.y + (s.y - was.y) * k, dir: s.dir, ahead, k, wait: 0 };
}

/** My rover as it was DRAWN_BEHIND_MS before `now`, in step with its sprite on the map: its log and last line then, and
 *  whether it ran. As it is while what is newer starts a program (its first line and the news come together). */
export function shownRover(m: MyMarsRover, now: number): MyMarsRover {
  if (!atWork(m) || !m.last) return m;
  const t = now - DRAWN_BEHIND_MS,
    n = m.log.findIndex((e) => e.seen > t);
  if (n <= 0) return m;
  const hidden = m.log.slice(n);
  if (hidden.some((e) => e.op === 'UP')) return m;
  const last = m.log[n - 1];
  return { ...m, log: m.log.slice(0, n), last, running: !last.why && (m.running || hidden.some((e) => !!e.why)) };
}
/** When shownRover(m) next changes (Infinity: not while nothing newer is held back). */
export function shownNext(m: MyMarsRover, now: number): number {
  const e = m.log.find((q) => q.seen > now - DRAWN_BEHIND_MS);
  return e ? e.seen + DRAWN_BEHIND_MS : Infinity;
}
