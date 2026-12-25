// In a lander's cockpit nothing of the page is there (ui.ts setCockpit): every way out of it says so (globe.ts
// onCockpit), only its own keys work, no dialog opens, no toast comes up; and its panel keeps clear of a phone's notch
// and home bar. (What style.css hides is checked in the browser: selftest.ts.)
import { beforeEach, describe, expect, it, vi } from 'vitest';

class El {
  style: Record<string, unknown> = { setProperty() {} };
  dataset: Record<string, string> = {};
  classes = new Set<string>();
  classList = {
    add: (c: string) => void this.classes.add(c),
    remove: (c: string) => void this.classes.delete(c),
    contains: (c: string) => this.classes.has(c),
    toggle: (c: string, on: boolean) => void (on ? this.classes.add(c) : this.classes.delete(c)),
  };
  kids: unknown[] = [];
  width = 0;
  height = 0;
  isConnected = true;
  focus = vi.fn(() => void (doc.activeElement = this));
  blur = vi.fn(() => void (doc.activeElement = doc.body));
  setAttribute() {}
  after() {}
  append(...k: unknown[]) {
    this.kids.push(...k);
  }
  contains = () => false;
  querySelector = () => null;
  querySelectorAll = () => [];
  getContext = () => new Proxy({}, { get: () => () => {}, set: () => true });
}
/** (what nothing here is an instance of) */
const Other = function Other() {} as unknown as new () => object;
const body = new El();
const doc = { body, activeElement: body, documentElement: new El(), createElement: () => new El(), getElementById: () => null };
let onKey: (e: unknown) => void = () => {};
const safe: Record<string, string> = {};
vi.stubGlobal('document', doc);
vi.stubGlobal('window', { addEventListener: (t: string, f: typeof onKey) => t === 'keydown' && (onKey = f) });
for (const c of ['HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement'])
  vi.stubGlobal(c, c === 'HTMLElement' ? El : class extends Other {});
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (p: string) => safe[p] ?? '' }));
vi.stubGlobal('Image', Other);
vi.stubGlobal('location', { search: '', hash: '', pathname: '/' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
vi.stubGlobal('__BUILD_VERSION__', 'dev');
const { GlobeView } = await import('../src/globe.ts');
const { UI } = await import('../src/ui.ts');
const { Panels } = await import('../src/panels.ts');
const { Cockpit } = await import('../src/cockpit.ts');
const { addShortcuts } = await import('../src/keys.ts');

/** In the cockpit of flight 'f', over the Moon. */
function inside() {
  const said: boolean[] = [];
  // oxlint-disable-next-line typescript/no-explicit-any
  const g: any = Object.assign(Object.create(GlobeView.prototype), {
    toRock: new Map(),
    ...{ inside: true, shown: true, focus: { kind: 'flight', key: 'f' }, zoomOut: 0, dist: 1000, distTo: null, fly: null, ground: null, held: null },
    ...{ camNow: null, sys: new Map(), range: null, canvas: new El(), marks: new El(), sky: new El(), card: new El() },
    cockpit: { isShown: true, hide() {}, show() {}, draw() {} },
    host: { here: () => 'moon', cssSize: () => ({ w: 800, h: 600 }), flights: () => ({ list: [], offset: 0 }), landed: () => false },
    onCockpit: (on: boolean) => said.push(on),
    invalidate() {},
    draw() {},
  });
  return { g, said };
}

describe('leaving the cockpit', () => {
  // oxlint-disable-next-line typescript/no-explicit-any
  const ways: Record<string, (g: any) => void> = {
    'its button': (g) => g.pressCockpit('exit'),
    'Escape and C': (g) => g.leaveCockpit(),
    'zooming out': (g) => g.zoomBy(0.5),
    'the touchdown, over to the flat map': (g) =>
      g.toGround(
        () => null,
        () => {},
      ),
    'the flight ending or lost, as the panel is drawn': (g) => g.drawCockpit(800, 600),
    'the flight ending or lost, as the camera looks for it': (g) => g.placeCamera(800, 600, Date.now()),
    'the flight over, its way going on on a flat map': (g) => {
      g.camNow = { target: [0, 0, 0], k: [0, 0, 1], up: [0, 1, 0], dist: 1 };
      g.sys = new Map(['earth', 'moon', 'mars', 'venus'].map((id, i) => [id, { def: { id }, pos: [i, 0, 0] }]));
      g.host.landed = () => true;
      g.heldCam();
    },
    'going to another world': (g) => g.flyTo('earth'),
    'letting go of the flight': (g) => g.letGo(),
    'the space view closing': (g) => g.hide(),
  };
  for (const [name, leave] of Object.entries(ways))
    it(`${name}: told, once`, () => {
      const { g, said } = inside();
      leave(g);
      expect(said).toEqual([false]);
      expect(g.cockpitOn).toBe(false);
    });
});

describe('the page while in it', () => {
  // oxlint-disable-next-line typescript/no-explicit-any
  let ui: any;
  beforeEach(() => {
    doc.activeElement = body;
    ui = Object.assign(Object.create(UI.prototype), { panels: new Panels(), toasts: Object.assign(new El(), { children: [] }), cockpitFocus: null });
  });

  it('hides, and gives the focus back after', () => {
    const b = new El();
    doc.activeElement = b;
    ui.setCockpit(true);
    expect(body.classes.has('in-cockpit')).toBe(true);
    expect(doc.activeElement).toBe(body);
    ui.setCockpit(false);
    expect(body.classes.has('in-cockpit')).toBe(false);
    expect(doc.activeElement).toBe(b);
  });

  it('no toast comes up, then or later', () => {
    ui.setCockpit(true);
    ui.toast('news');
    expect(ui.toasts.kids).toHaveLength(0);
    ui.setCockpit(false);
    expect(ui.toasts.kids).toHaveLength(0);
  });

  it('no dialog opens, and an open one stays', () => {
    const [open, other] = [new El(), new El()];
    other.classes.add('hidden');
    for (const e of [open, other]) ui.panels.register(e as unknown as HTMLElement);
    ui.setCockpit(true);
    expect(ui.panels.toggle(other)).toBe(false);
    expect([ui.panels.isOpen(open), ui.panels.isOpen(other)]).toEqual([true, false]);
    expect(other.focus).not.toHaveBeenCalled();
    ui.setCockpit(false);
    expect(ui.panels.toggle(other)).toBe(true);
  });

  it('only its own keys work', () => {
    const ran: string[] = [];
    const off = addShortcuts(
      { key: 'escape', priority: 9, run: () => void ran.push('a dialog') },
      { key: 'escape', cockpit: true, run: () => void ran.push('the cockpit') },
    );
    const escape = () => onKey({ key: 'Escape', altKey: false, preventDefault() {} });
    ui.setCockpit(true);
    escape();
    ui.setCockpit(false);
    escape();
    off();
    expect(ran).toEqual(['the cockpit', 'a dialog']);
  });
});

describe('the panel on a phone', () => {
  const data = {
    ...{ title: 'A', stages: ['ASCENT'], stage: 0, burning: false, hold: null, kmS: 1, ranges: [], sinceMs: 0, next: null, look: null },
    ...{
      scope: { title: 'A', box: { x0: 0, y0: 0, x1: 1, y1: 1 }, bodies: [], rings: [], path: [], craft: { x: 0, y: 0 } },
      looks: ['ahead', 'moon', 'earth'],
    },
  } as const;
  const laidOut = (w: number, h: number, insets: Record<string, number>) => {
    for (const side of ['top', 'right', 'bottom', 'left']) safe[`--safe-${side}`] = `${insets[side] ?? 0}px`;
    // oxlint-disable-next-line typescript/no-explicit-any
    const c: any = new Cockpit(new El() as unknown as HTMLElement);
    c.draw(data, w, h);
    return {
      c,
      buttons: c.buttons.map((b: { x: number; y: number; w: number; h: number }) => [b.x, b.y, b.x + b.w, b.y + b.h].map((v) => v * c.s)) as number[][],
    };
  };

  it.each([
    [390, 844, { top: 47, bottom: 34 }],
    [844, 390, { left: 47, right: 47, bottom: 21 }],
  ])('%i by %i: its buttons clear of the notch and the home bar', (w, h, i: Record<string, number>) => {
    const { c, buttons } = laidOut(w, h, i);
    expect(buttons).toHaveLength(4);
    for (const [x0, , x1, y1] of buttons) {
      expect(x0).toBeGreaterThanOrEqual(i.left ?? 0);
      expect(x1).toBeLessThanOrEqual(w - (i.right ?? 0));
      expect(y1).toBeLessThanOrEqual(h - i.bottom);
    }
    const sight = c.sightAt(w, h, data.looks);
    expect(sight.y).toBeGreaterThan(i.top ?? 0);
    expect(sight.y).toBeLessThan(c.panelTop * c.s);
  });

  it('with none of those, the window goes up to the top of the screen', () => {
    const { c } = laidOut(390, 844, {});
    expect(c.sightAt(390, 844, data.looks).y * 2).toBeCloseTo(13 * c.s + c.panelTop * c.s, -1);
  });
});

describe("the ship's panel", () => {
  const data = {
    ...{ title: 'A', stages: ['ASCENT'], stage: 0, burning: false, hold: null, kmS: 30, ranges: [], sinceMs: 0, next: null, look: null },
    ...{ style: 'ship', kmSFrom: 'sun', crew: { aboard: 4, seats: 8 }, delayS: 400 },
    ...{
      scope: { title: 'A', box: { x0: -1, y0: -1, x1: 1, y1: 1 }, bodies: [], rings: [], path: [], craft: { x: 0, y: 0 } },
      looks: ['ahead', 'mars', 'earth'],
    },
  } as const;
  const laidOut = (w: number, h: number) => {
    for (const side of ['top', 'right', 'bottom', 'left']) safe[`--safe-${side}`] = '0px';
    // oxlint-disable-next-line typescript/no-explicit-any
    const c: any = new Cockpit(new El() as unknown as HTMLElement);
    c.draw(data, w, h);
    return { c, buttons: c.buttons as { x: number; y: number; w: number; h: number }[] };
  };

  it('on a wide screen: every instrument, the view buttons one above another', () => {
    const { c, buttons } = laidOut(1280, 720);
    expect(buttons).toHaveLength(4);
    expect(new Set(buttons.slice(0, 3).map((b) => b.x)).size).toBe(1);
    expect(c.fit(1280, 720, data.looks, 'ship').placed).toHaveLength(8);
  });
  it.each([
    [390, 844],
    [844, 390],
  ])('%i by %i: fewer, in rows, all on the screen', (w, h) => {
    const { c, buttons } = laidOut(w, h);
    expect(buttons).toHaveLength(4);
    for (const b of buttons) expect((b.x + b.w) * c.s).toBeLessThanOrEqual(w);
    const sight = c.sightAt(w, h, data.looks, 'ship');
    expect(sight.y).toBeLessThan(c.panelTop * c.s);
  });
});
