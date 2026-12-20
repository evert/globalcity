// The yard sandbox's map and the stored programs (shared roversandbox.ts), kept on the server with the mayor: what it
// takes and keeps, and what it refuses.
import { describe, it, expect, beforeAll } from 'vitest';
import { MAX_PROGRAMS, SANDBOX_W, copy, emptySandbox, paintSandbox, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, sleep, textRe, waitFor } from './support/client.ts';
import { changePrograms, keepSandbox, yardOf } from '../src/roveryard.ts';
import type { PlayerRecord } from '../src/players.ts';

type Yard = Extract<ServerMsg, { t: 'roverYard' }>;
type Programs = Extract<ServerMsg, { t: 'roverPrograms' }>;

describe('rover sandbox and stored programs', () => {
  let a: TestClient;
  const yards = (c: TestClient): Yard[] => c.log.filter((m): m is Yard => m.t === 'roverYard');
  const lists = (c: TestClient): Programs[] => c.log.filter((m): m is Programs => m.t === 'roverPrograms');
  /** the yard as the server has it now */
  async function yard(): Promise<Yard['yard']> {
    const n = yards(a).length;
    a.send({ t: 'roverYard' });
    return (await waitFor(() => yards(a)[n], 'the yard')).yard;
  }
  /** a change sent: the programs sent back, or the toast why not */
  async function change(m: Parameters<TestClient['send']>[0]): Promise<Programs['programs'] | string> {
    const n = lists(a).length,
      t = a.toasts.length;
    a.send(m);
    return waitFor(() => lists(a)[n]?.programs ?? a.toasts[t]?.msg, 'an answer');
  }

  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Mayor-Sandbox');
  });

  it('keeps the sandbox map sent, and ignores one that is not', async () => {
    expect((await yard()).sandbox).toBeUndefined();
    const m = paintSandbox(paintSandbox(emptySandbox(), 4, 4, 'r'), 5, 4, 's');
    a.send({ t: 'roverSandbox', map: m });
    // (the yard asked for after it is answered after it is kept: a socket's messages in order)
    expect((await yard()).sandbox).toEqual(m);
    a.sendRaw({ t: 'roverSandbox', map: { ...m, tiles: 'r'.repeat(SANDBOX_W) } });
    a.sendRaw({ t: 'roverSandbox', map: 'r' });
    await sleep(300);
    expect((await yard()).sandbox).toEqual(m);
  });

  it('stores programs by name, renames and deletes them, for all my pages', async () => {
    a.send({ t: 'roverPrograms' });
    expect(await waitFor(() => lists(a)[0], 'the list')).toEqual({ t: 'roverPrograms', programs: [] });
    let r = await change({ t: 'roverProgramSave', name: 'goEast', program: 'WHILE H != 1; RGT; END' });
    expect(r).toEqual([expect.objectContaining({ name: 'goEast', text: 'WHILE H ≠ 1\n  RGT\nEND' })]);
    r = await change({ t: 'roverProgramRename', name: 'goEast', to: 'face_east' });
    expect((r as Programs['programs']).map((p) => p.name)).toEqual(['face_east']);
    r = await change({ t: 'roverProgramDelete', name: 'FACE_EAST' });
    expect(r).toEqual([]);
  });

  it('refuses a bad name or program, with a toast', async () => {
    const why = copy.roverYard.programs.why;
    expect(await change({ t: 'roverProgramSave', name: 'go east', program: 'FWD' })).toMatch(textRe(why.name));
    expect(await change({ t: 'roverProgramSave', name: 'go', program: 'FLY' })).toMatch(textRe(why.program));
    expect(await change({ t: 'roverProgramDelete', name: 'nope' })).toMatch(textRe(why.missing));
    // (not even read: no name)
    const n = lists(a).length;
    a.sendRaw({ t: 'roverProgramSave', name: 7, program: 'FWD' });
    await sleep(300);
    expect(lists(a).length).toBe(n);
  });

  it(`keeps at most ${MAX_PROGRAMS}`, () => {
    const p = {} as PlayerRecord;
    for (let k = 0; k < MAX_PROGRAMS; k++) expect(changePrograms(p, { t: 'roverProgramSave', name: `p${k}`, program: 'FWD' })).toBeNull();
    expect(changePrograms(p, { t: 'roverProgramSave', name: 'one_more', program: 'FWD' })).toBe('full');
    expect(p.roverPrograms).toHaveLength(MAX_PROGRAMS);
  });

  it('sends the sandbox with the yard once there is one', () => {
    const p = {} as PlayerRecord;
    expect(yardOf(p)).toEqual({ solved: {} });
    expect(keepSandbox(p, { nope: 1 })).toBe(false);
    expect(keepSandbox(p, emptySandbox())).toBe(true);
    expect(yardOf(p).sandbox).toEqual(emptySandbox());
  });
});
