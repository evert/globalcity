// How many instructions a rover holds: the yard levels solved, and at the Mars base at least BASE_ROVER_MEMORY.
import { describe, it, expect } from 'vitest';
import { BASE_ROVER_MEMORY, MEMORY_BY_LEVEL, ROVER_MEMORY, baseRoverMemory, roverMemory } from '../src/marsrover.ts';

describe('rover memory', () => {
  it('grows with the yard levels solved', () => {
    expect(roverMemory([])).toBe(ROVER_MEMORY);
    expect(roverMemory([12, 13, 3])).toBe(MEMORY_BY_LEVEL[3]);
  });
  it('is at least BASE_ROVER_MEMORY at the base, more once the yard gives more', () => {
    expect(baseRoverMemory([])).toBe(BASE_ROVER_MEMORY);
    expect(baseRoverMemory([12, 13, 3])).toBe(BASE_ROVER_MEMORY);
    expect(baseRoverMemory([8])).toBe(MEMORY_BY_LEVEL[8]);
    expect(MEMORY_BY_LEVEL[8]).toBeGreaterThan(BASE_ROVER_MEMORY);
  });
});
