// Another world's heights a chunk at a time (/map/<world>/heights/cx/cy): what the page draws Mars' rocks and sand from
// (client marsrocks.ts), the same heights its rovers drive over. On the test Venus: a plain with one mountain.
import { describe, it, expect } from 'vitest';
import { CHUNK, VENUS_H, VENUS_W } from '@globalcity/shared';
import { httpUrl } from './support/client.ts';
import { VENUS_TOP } from './support/fixture.ts';

describe("a world's heights", () => {
  it('a chunk of them, as the map has them', async () => {
    const cx = Math.floor(VENUS_TOP.x / CHUNK),
      cy = Math.floor(VENUS_TOP.y / CHUNK);
    const r = await fetch(`${httpUrl()}/map/venus/heights/${cx}/${cy}`);
    expect(r.status).toBe(200);
    const h = new Int16Array(await r.arrayBuffer());
    expect(h.length).toBe(CHUNK * CHUNK);
    expect(h[(VENUS_TOP.y - cy * CHUNK) * CHUNK + VENUS_TOP.x - cx * CHUNK]).toBe(9500);
    expect(h.filter((v) => v !== 0).length).toBe(1);
  });

  it('none off the map, nor for a world without them', async () => {
    expect((await fetch(`${httpUrl()}/map/venus/heights/${VENUS_W / CHUNK}/0`)).status).toBe(404);
    expect((await fetch(`${httpUrl()}/map/venus/heights/0/${VENUS_H / CHUNK}`)).status).toBe(404);
    expect((await fetch(`${httpUrl()}/map/moon/heights/0/0`)).status, 'the test Moon has none').toBe(404);
    expect((await fetch(`${httpUrl()}/map/heights/0/0`)).status, "nor the Earth's").toBe(404);
  });
});
