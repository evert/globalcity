// What the Mars rover's panel (marspanel.ts) shows, worked out from what the server says of my rover: one model for
// every stage, so that orbit and the ground go through the same listing, keys, Send and status block. In orbit (and
// while Land here is on its way and the rover comes down) the program is a single Land, its tile the one picked on the
// map, and the kit that one instruction; on the ground it is the program being written and what the rover can run.
// Pure: no DOM, so it can be tested (client/test/marsprogram.test.ts).
import type { LinkLook } from './linkstatus.ts';
import { ORBIT_KIT, copy, lightMs, programText, type Kit, type MyMarsRover, type Op, type Program, type Sensor, MINE } from '@globalcity/shared';

const T = copy.marsRover.panel;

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
      buttons: ['send'],
      head: false,
      stats: false,
      goals: false,
      links,
    };
  }
  const ground = m.stage === 'ground';
  return {
    landing,
    editable: ground,
    kit: { ops: new Set(m.ops as Op[]), regs: new Set(m.regs.filter((r) => !(MINE as readonly string[]).includes(r)) as Sensor[]) },
    lines: draft,
    // (the line it runs, if what is in the listing is what it runs)
    lit: ground && m.running && m.last && m.last.line >= 0 && programText(draft) === m.program ? m.last.line : -1,
    buttons: ground ? ['stop', 'send'] : [],
    head: true,
    stats: true,
    goals: ground || m.stage === 'parked',
    links,
  };
}

/** The commands on their way to rover m at `now`, and a landing or program running from one. */
export function linksOf(m: MyMarsRover, now: number): Link[] {
  const out: Link[] = [];
  if (m.landing && now < m.landing.down) out.push({ kind: 'land', sent: m.landing.at, arrives: m.landing.arrives, end: m.landing.down });
  if (m.stage !== 'ground' || !m.last) return out;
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
