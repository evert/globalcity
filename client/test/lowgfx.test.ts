// Low graphics (lowgfx.ts): on where WebGL is drawn in software, the player's choice kept on the device, ?lowgfx forcing
// it; and the night's hard edge in it (night.ts): dark or not, in the night grid's own blocks.
import { afterEach, describe, expect, it, vi } from 'vitest';

/** A page whose WebGL is `renderer` (null: no fast context at all), with `stored` kept and `search` in the address. */
function page(renderer: string | null, stored: string | null = null, search = ''): Map<string, string> {
  const kept = new Map<string, string>();
  if (stored !== null) kept.set('globalcity.lowGraphics', stored);
  const gl = {
    RENDERER: 0x1f01,
    getExtension: (name: string) => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null),
    getParameter: () => renderer,
  };
  // (a 2d context enough for the night's grid)
  const g2d = { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} };
  const canvas = () => ({ width: 0, height: 0, getContext: (kind: string) => (kind === 'webgl' ? (renderer === null ? null : gl) : g2d) });
  vi.stubGlobal('document', { createElement: canvas, documentElement: { dataset: {} } });
  vi.stubGlobal('location', { search });
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  vi.resetModules();
  return kept;
}
const load = () => import('../src/lowgfx.ts');

afterEach(() => vi.unstubAllGlobals());

describe('low graphics', () => {
  it('is on by default where WebGL is drawn in software, or is slow', async () => {
    for (const r of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)',
      'llvmpipe (LLVM 15.0.7, 256 bits)',
      'Microsoft Basic Render Driver',
      null,
    ]) {
      page(r);
      expect((await load()).lowGraphics(), String(r)).toBe(true);
    }
    page('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)');
    expect((await load()).lowGraphics()).toBe(false);
  });

  it('keeps the choice on the device, over what was found', async () => {
    const kept = page('SwiftShader');
    const m = await load();
    const heard: boolean[] = [];
    m.onLowGraphics(() => heard.push(m.lowGraphics()));
    m.setLowGraphics(false);
    expect(m.lowGraphics()).toBe(false);
    expect(heard).toEqual([false]);
    expect(kept.get('globalcity.lowGraphics')).toBe('0');
    page('SwiftShader', '0');
    expect((await load()).lowGraphics()).toBe(false);
    page('Apple M2', '1');
    expect((await load()).lowGraphics()).toBe(true);
  });

  it('is forced for the page by ?lowgfx', async () => {
    page('Apple M2', '0', '?lowgfx=1');
    expect((await load()).lowGraphics()).toBe(true);
    page('SwiftShader', '1', '?lowgfx=0');
    expect((await load()).lowGraphics()).toBe(false);
  });

  it('makes the night dark or not at all, as its block of the grid is', async () => {
    page('SwiftShader');
    const { NightLayer } = await import('../src/night.ts');
    const n = new NightLayer('earth');
    n.update();
    expect(n.blocky).toBe(true);
    const levels = new Set<number>();
    for (let lat = -89.5; lat < 90; lat += 3)
      for (let lon = -179.5; lon < 180; lon += 3) {
        const l = n.levelAt(lat, lon);
        levels.add(l);
        // (anywhere in the same one-degree block: the same)
        expect(n.levelAt(lat + 0.4, lon - 0.4)).toBe(l);
      }
    expect([...levels].sort()).toEqual([0, 1]);
  });
});
