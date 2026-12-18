// Toolbar icons (icons.ts): a building's image that loads late redraws only a canvas that still shows that
// building, so a group button repainted with another tool meanwhile (education: the observatory, then the school)
// keeps it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpriteSheet } from '../src/assets.ts';
import type { CustomLayer } from '../src/custom.ts';
import { ToolIcons } from '../src/icons.ts';

/** Just enough of a canvas for ToolIcons: it draws nothing. */
function fakeCanvas(): HTMLCanvasElement {
  const ctx = {
    fillRect() {},
    drawImage() {},
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
  };
  return { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
}

/** An image still loading; load() fires its load listeners. */
function loadingImage(): { img: HTMLImageElement; load: () => void } {
  const fns: (() => void)[] = [];
  const img = { complete: false, naturalWidth: 0, addEventListener: (_: string, fn: () => void) => fns.push(fn) };
  return { img: img as unknown as HTMLImageElement, load: () => fns.splice(0).forEach((fn) => fn()) };
}

describe('a toolbar icon whose image loads late', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('document', { createElement: fakeCanvas });
  });
  afterEach(() => vi.unstubAllGlobals());

  const setup = () => {
    const observatory = loadingImage();
    const sheet = { image: {}, cols: 32, tileSize: 16, count: 1024, procedural: false } as unknown as SpriteSheet;
    const customs = { images: new Map([['observatory', observatory.img]]), ready: () => null } as unknown as CustomLayer;
    const icons = new ToolIcons(sheet, customs);
    return { icons, load: observatory.load, paint: vi.spyOn(icons, 'paint') };
  };

  it('is drawn once the image comes', () => {
    const { icons, load, paint } = setup();
    const c = fakeCanvas();
    icons.paint(c, 'observatory', 32);
    load();
    expect(paint).toHaveBeenCalledTimes(2);
    expect(paint).toHaveBeenLastCalledWith(c, 'observatory', 32, {});
  });

  it('leaves a canvas that shows another tool by then', () => {
    const { icons, load, paint } = setup();
    const c = fakeCanvas();
    icons.paint(c, 'observatory', 32);
    icons.paint(c, 'school', 32);
    load();
    expect(paint).toHaveBeenCalledTimes(2);
    expect(paint).toHaveBeenLastCalledWith(c, 'school', 32);
  });
});
