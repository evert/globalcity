// Discovery milestones: finding another world in the Earth's sky (globe.ts: flying to it, a double-click) or going to
// its page for the first time. Hidden: the Milestones panel only shows one once it's reached, but it counts towards the city's
// milestones (SPECIAL_MILESTONES) from the start, and the rest of the world hears when someone reaches it. The Earth's
// server credits it (server/src/net.ts): told the bodies found, or by the other world's page saying hello with the Earth
// mayor's identity.
import type { WorldId } from './worlds.ts';
import type { ToolId } from './tools.ts';

export interface DiscoveryDef {
  /** the milestone's id in a city's unlocked list */
  id: string;
  world: Exclude<WorldId, 'earth'>;
  name: string;
  icon: string;
  /** what it unlocks */
  tool: ToolId;
  /** what everyone else is told: "<city> (<mayor>) discovered the Moon" */
  announce: string;
  benefits: string[];
  /** the building also needs this peak population (it shows in the toolbar once it is the next population step) */
  pop?: number;
}

export const DISCOVERIES: readonly DiscoveryDef[] = [
  {
    id: 'discover_moon',
    world: 'moon',
    name: 'Discovering the Moon',
    icon: '🌙',
    tool: 'tidal',
    announce: 'discovered the Moon',
    benefits: [
      'Unlocks the tidal power plant: clean power from the real Moon’s tides',
      'Most power between high and low water, none at slack water; more at spring tides, near new and full moon',
      'Must stand on the coast of the open sea (lakes have no tides)',
    ],
  },
  {
    id: 'discover_mars',
    world: 'mars',
    name: 'Discovering Mars',
    icon: '🔴',
    tool: 'spaceport',
    announce: 'discovered Mars',
    pop: 600_000,
    benefits: [
      'Unlocks the spaceport, the biggest building there is: rockets launch from it now and then',
      'Aerospace jobs: industrial and commercial demand boost',
      'Launch danger: nobody lives or works within 10 tiles of it, and land loses value for 24 tiles',
      'Also needs space missions research and 600,000 people',
      'One per city',
      'Needs power',
    ],
  },
];

export const discoveryOf = (world: WorldId): DiscoveryDef | undefined => DISCOVERIES.find((d) => d.world === world);
export const discoveryById = (id: string): DiscoveryDef | undefined => DISCOVERIES.find((d) => d.id === id);
/** The discovery that unlocks a tool (the tidal plant, the spaceport). */
export const discoveryFor = (tool: ToolId): DiscoveryDef | undefined => DISCOVERIES.find((d) => d.tool === tool);
