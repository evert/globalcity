// Going on with the same mayor on another device: the resume code, and a new one that signs the others out.
import { beforeAll, describe, expect, it } from 'vitest';
import { showResumeCode, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, waitFor } from './support/client.ts';

type Msg<K extends ServerMsg['t']> = Extract<ServerMsg, { t: K }>;
/** the answer of kind `t` to `msg` */
async function ask<K extends ServerMsg['t']>(c: TestClient, msg: Parameters<TestClient['send']>[0], t: K): Promise<Msg<K>> {
  const n = c.log.length;
  c.send(msg);
  return waitFor(() => c.log.slice(n).find((m): m is Msg<K> => m.t === t), t);
}

describe('the resume code', () => {
  beforeAll(() => resetServer());

  it('is one per mayor, and opens that mayor elsewhere', async () => {
    const a = await TestClient.connect('Traveller');
    const { code, token } = await ask(a, { t: 'resumeCode' }, 'resumeCode');
    expect(token).toBeUndefined();
    expect((await ask(a, { t: 'resumeCode' }, 'resumeCode')).code).toBe(code);

    const b = await TestClient.connect('Phone');
    const { player } = await ask(b, { t: 'resume', code: showResumeCode(code).toLowerCase() }, 'resumed');
    expect(player).toMatchObject({ id: a.id, token: a.token, name: 'Traveller' });
    const phone = await TestClient.connect('Phone', { resume: player! });
    expect(phone.id).toBe(a.id);
    await a.sync(); // (both play)
  });

  it('works from another world without a mayor', async () => {
    const a = await TestClient.connect('Earthling');
    const { code } = await ask(a, { t: 'resumeCode' }, 'resumeCode');
    const onlooker = await TestClient.connect('Visitor', { world: 'moon' });
    expect((await ask(onlooker, { t: 'resume', code }, 'resumed')).player?.id).toBe(a.id);
  });

  it("is nobody's when wrong", async () => {
    const b = await TestClient.connect('Guesser');
    expect((await ask(b, { t: 'resume', code: '0000-0000-0000-0000' }, 'resumed')).player).toBeNull();
    expect((await ask(b, { t: 'resume', code: '' }, 'resumed')).player).toBeNull();
  });

  it('can be tried a few times only', async () => {
    const b = await TestClient.connect('Robot');
    for (let i = 0; i < 30; i++) b.send({ t: 'resume', code: '0000-0000-0000-0000' });
    await b.sync();
    expect(b.log.filter((m) => m.t === 'resumed').length).toBeLessThan(10);
  });

  it('made anew, signs out every other device and stops the old code and key', async () => {
    const a = await TestClient.connect('Owner');
    const old = { id: a.id, token: a.token };
    const { code } = await ask(a, { t: 'resumeCode' }, 'resumeCode');
    const thief = await TestClient.connect('Owner', { resume: old });
    const other = await TestClient.connect('Bystander');

    const fresh = await ask(a, { t: 'resumeCode', fresh: true }, 'resumeCode');
    expect(fresh.code).not.toBe(code);
    expect(fresh.token).not.toBe(old.token);
    await waitFor(() => thief.closeCode !== null, 'the other device signed out');
    expect(thief.log.at(-1)).toEqual({ t: 'signedOut' });
    await a.sync(); // (this one plays on)
    await other.sync();
    expect(other.log.some((m) => m.t === 'signedOut')).toBe(false);

    expect((await ask(other, { t: 'resume', code }, 'resumed')).player).toBeNull();
    expect((await TestClient.connect('Owner', { resume: old })).id).not.toBe(a.id);
    expect((await TestClient.connect('Owner', { resume: { id: a.id, token: fresh.token! } })).id).toBe(a.id);
    expect((await ask(other, { t: 'resume', code: fresh.code }, 'resumed')).player?.token).toBe(fresh.token);
  });
});
