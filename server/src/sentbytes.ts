// What the server sends its sockets, by message type ('chunk' for binary map chunks): bytes before compression, so a
// long-running server's log shows what fills a phone's line. Bounded: one entry per message type.
import type { WebSocket } from 'ws';

const sent = new Map<string, { n: number; bytes: number }>();

function typeOf(data: unknown): string {
  if (typeof data === 'string') return /^\{"t":"([A-Za-z]+)"/.exec(data)?.[1] ?? 'other';
  return 'chunk';
}

function sizeOf(data: unknown): number {
  if (typeof data === 'string') return Buffer.byteLength(data);
  if (data instanceof ArrayBuffer) return data.byteLength;
  if (ArrayBuffer.isView(data)) return data.byteLength;
  return 0;
}

/** Count everything sent on socket `ws` from now on. */
export function countSent(ws: WebSocket): void {
  const send = ws.send.bind(ws) as (...args: unknown[]) => void;
  (ws as { send: (...args: unknown[]) => void }).send = (data: unknown, ...rest: unknown[]) => {
    const t = typeOf(data);
    const e = sent.get(t) ?? { n: 0, bytes: 0 };
    e.n++;
    e.bytes += sizeOf(data);
    sent.set(t, e);
    send(data, ...rest);
  };
}

/** The biggest types since the last call, as one log line ('' when nothing was sent), and start counting afresh. */
export function takeSentSummary(top = 8): string {
  const all = [...sent.entries()].sort((a, b) => b[1].bytes - a[1].bytes);
  sent.clear();
  if (!all.length) return '';
  const total = all.reduce((s, [, e]) => s + e.bytes, 0);
  const kb = (b: number): string => `${Math.round(b / 1024)} KB`;
  return (
    `Sent ${kb(total)}: ` +
    all
      .slice(0, top)
      .map(([t, e]) => `${t} ${kb(e.bytes)} (${e.n})`)
      .join(', ')
  );
}
