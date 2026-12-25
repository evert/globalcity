// The ice mine is an ice tent on Mars: another name, wherever one is asked for by world, the same module; and pipe goes
// into it at any tile of its edge.
import { describe, expect, it } from 'vitest';
import { copy, crateKind, CUSTOM_BUILDINGS, cargoName, defOf, MARS_BASE, moduleNameOn, MOON_BASE, pipePorts, PIPEBASE, SIDES } from '../src/index.ts';

const { icemine, iceTent } = copy.moonBuildings.modules;

describe('Mars’ ice tent', () => {
  it('has its own name on Mars; the Moon’s mine keeps its', () => {
    expect([defOf('icemine', MARS_BASE).name, defOf('icemine', MARS_BASE).blurb]).toEqual([iceTent.name, iceTent.blurb]);
    expect([defOf('icemine', MOON_BASE).name, defOf('icemine', MOON_BASE).blurb]).toEqual([icemine.name, icemine.blurb]);
    expect([cargoName('icemine', MARS_BASE), cargoName('icemine', MOON_BASE), cargoName('icemine')]).toEqual([iceTent.name, icemine.name, icemine.name]);
    expect([moduleNameOn('moon_icemine', MARS_BASE), moduleNameOn('moon_icemine', MOON_BASE)]).toEqual([iceTent.name, icemine.name]);
    expect(CUSTOM_BUILDINGS[crateKind('icemine')].name, 'a crate: only on Mars').toBe(iceTent.name);
    expect(moduleNameOn('university', MARS_BASE)).toBeUndefined();
  });

  it('takes pipe at each tile of each side', () => {
    const b = { x: 10, y: 10, w: 5, h: 5 };
    for (const [side, { dx, dy }] of SIDES.entries())
      for (let tile = 0; tile < 5; tile++) {
        const x = dx ? (dx > 0 ? 15 : 9) : 10 + tile,
          y = dy ? (dy > 0 ? 15 : 9) : 10 + tile;
        const straight = PIPEBASE + (dx ? 10 : 5);
        expect(pipePorts({ W: 100, get: (px, py) => (px === x && py === y ? straight : 0) }, b)).toEqual([{ side, tile }]);
      }
  });
});
