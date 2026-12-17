// A lander flying home (moonui.ts): it takes the base's helium 3 along, so it's only called empty with neither crew nor
// helium 3 aboard.
import { describe, expect, it } from 'vitest';
import { copy, fmtHe3, shownHe3 } from '@globalcity/shared';

describe('what a lander flying home has aboard', () => {
  it('on its button', () => {
    const button = (crew: number, kg: number) => copy.moonPanel.flyHome.flyHomeWithCrew(crew, shownHe3(kg) > 0);
    expect(button(0, 0)).toBe('🚀 Fly home, empty');
    expect(button(0, 3.2)).toBe('🚀 Fly home with helium 3');
    expect(button(2, 0)).toBe('🚀 Fly home with 2 crew');
    expect(button(2, 3.2)).toBe('🚀 Fly home with 2 crew and helium 3');
  });

  it('in the Active tab', () => {
    const line = (crew: number, kg?: number) =>
      copy.moonPanel.flight.crewAboardEmptyKmFrom(crew, shownHe3(kg) ? fmtHe3(shownHe3(kg)) : null, 1000, '1.50').split(' · ')[0];
    expect(line(0)).toBe('Empty');
    expect(line(0, 3.2)).toBe('3.2 kg of helium 3 aboard');
    expect(line(2)).toBe('2 crew aboard');
    expect(line(2, 3.2)).toBe('2 crew and 3.2 kg of helium 3 aboard');
  });

  it('leaves out helium 3 too little to show', () => {
    expect(fmtHe3(0.004)).toBe('0 kg');
    expect(shownHe3(0.004)).toBe(0);
    expect(shownHe3(undefined)).toBe(0);
    expect(fmtHe3(shownHe3(0.006))).toBe('0.01 kg');
  });
});
