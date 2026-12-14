// Discovery milestones: finding another world in the Earth's sky (globe.ts: flying to it, a double-click) or going to
// its page for the first time. Hidden: the Milestones panel only shows one once it's reached, but it counts towards the city's
// milestones (SPECIAL_MILESTONES) from the start, and the rest of the world hears when someone reaches it. The Earth's
// server credits it (server/src/net.ts): told the bodies found, or by the other world's page saying hello with the Earth
// mayor's identity. The Moon unlocks the tidal plant and the spaceport; Mars, which brought the spaceport until Dec 13
// 2026, is a milestone only for now (a spaceport built then is grandfathered: build.ts).
import type { WorldId } from './worlds.ts';
import type { ToolId } from './tools.ts';

/** A building a discovery unlocks. */
export interface DiscoveryUnlock {
  tool: ToolId;
  /** the building also needs this peak population (it shows in the toolbar once it is the next population step) */
  pop?: number;
  /** its lines in the Milestones panel, the first saying what it is */
  benefits: string[];
}

export interface DiscoveryDef {
  /** the milestone's id in a city's unlocked list */
  id: string;
  world: Exclude<WorldId, 'earth'>;
  name: string;
  icon: string;
  /** the buildings it unlocks (none: a milestone, for now) */
  unlocks: DiscoveryUnlock[];
  /** what everyone else is told: "<city> (<mayor>) discovered the Moon" */
  announce: string;
  /** what it is, when it unlocks no building */
  benefits: string[];
}

export const DISCOVERIES: readonly DiscoveryDef[] = [
  {
    id: 'discover_moon',
    world: 'moon',
    name: 'Discovering the Moon',
    icon: '🌙',
    announce: 'discovered the Moon',
    benefits: [],
    unlocks: [
      {
        tool: 'tidal',
        benefits: [
          'Unlocks the tidal power plant: clean power from the real Moon’s tides',
          'Most power between high and low water, none at slack water; more at spring tides, near new and full moon',
          'Must stand on the coast of the open sea (lakes have no tides)',
        ],
      },
      {
        // (kept out of sight until the world has researched space missions, as the toolbar does)
        tool: 'spaceport',
        pop: 600_000,
        benefits: [
          'Unlocks the spaceport, the biggest building there is: rockets launch from it to orbit and the Moon',
          'Aerospace jobs: industrial and commercial demand boost',
          'Launch danger: nobody lives or works within 10 tiles of it, and land loses value for 24 tiles',
          'Also needs space missions research and 600,000 people',
          'One per city',
          'Needs power',
        ],
      },
    ],
  },
  {
    id: 'discover_mars',
    world: 'mars',
    name: 'Discovering Mars',
    icon: '🔴',
    announce: 'discovered Mars',
    unlocks: [],
    benefits: ['You found Mars in the Earth’s sky', 'A milestone for your city. It doesn’t unlock a building yet'],
  },
];

export const discoveryOf = (world: WorldId): DiscoveryDef | undefined => DISCOVERIES.find((d) => d.world === world);
export const discoveryById = (id: string): DiscoveryDef | undefined => DISCOVERIES.find((d) => d.id === id);
/** The discovery that unlocks a tool (the tidal plant, the spaceport: both the Moon's). */
export const discoveryFor = (tool: ToolId): DiscoveryDef | undefined => DISCOVERIES.find((d) => d.unlocks.some((u) => u.tool === tool));
/** What a discovery says of a tool it unlocks (its population, its lines). */
export const discoveryUnlock = (tool: ToolId): DiscoveryUnlock | undefined => DISCOVERIES.flatMap((d) => d.unlocks).find((u) => u.tool === tool);
