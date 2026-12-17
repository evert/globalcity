// The Moon's names for its tools (moontools.ts): what's removed there goes back into the cargo, so the bulldozer is
// "Pick up".
import { describe, expect, it } from 'vitest';
import { TOOLS } from '@globalcity/shared';
import { moonToolName } from '../src/moontools.ts';

describe('a tool’s name on the Moon', () => {
  it('is Pick up for the bulldozer, which keeps its name on the Earth', () => {
    expect(moonToolName('bulldozer')).toBe('Pick up');
    expect(TOOLS.bulldozer.name).toBe('Bulldozer');
  });

  it('is its own for the rest', () => {
    expect(moonToolName('wire')).toBe('Power line');
    expect(moonToolName('moon_habitat')).toBe('Habitat');
  });
});
