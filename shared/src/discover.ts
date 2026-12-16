// Discovery milestones: finding another world in the Earth's sky (globe.ts: flying to it, a double-click) or going to
// its page for the first time. Hidden: the Milestones panel only shows one once it's reached, but it counts towards the city's
// milestones (SPECIAL_MILESTONES) from the start, and the rest of the world hears when someone reaches it. The Earth's
// server credits it (server/src/net.ts): told the bodies found, or by the other world's page saying hello with the Earth
// mayor's identity. The Moon unlocks the tidal plant and the spaceport; Mars, which brought the spaceport until Dec 13
// 2026, is a milestone only for now (a spaceport built then is grandfathered: build.ts).
import { copy } from './copy/index.ts';
import type { WorldId } from './worlds.ts';
import type { ToolId } from './tools.ts';

/** A building a discovery unlocks. */
export interface DiscoveryUnlock {
  tool: ToolId;
  /** the building also needs this peak population (it shows in the toolbar once it is the next population step) */
  pop?: number;
  /** its line in the Milestones panel (what else there is to know is in its toolbar tooltip: tools.ts tradeoff) */
  line: string;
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
  /** its line in the Milestones panel, when it unlocks no building */
  line?: string;
}

export const DISCOVERIES: readonly DiscoveryDef[] = [
  {
    id: 'discover_moon',
    world: 'moon',
    name: copy.discoveries.discoveries.discover_moon.name,
    icon: '🌙',
    announce: copy.discoveries.discoveries.discover_moon.announce,
    unlocks: [
      { tool: 'tidal', line: copy.discoveries.discoveries.discover_moon.unlocks.tidal },
      // (kept out of sight until the world has researched space missions, as the toolbar does)
      { tool: 'spaceport', pop: 600_000, line: copy.discoveries.discoveries.discover_moon.unlocks.spaceport },
    ],
  },
  {
    id: 'discover_mars',
    world: 'mars',
    name: copy.discoveries.discoveries.discover_mars.name,
    icon: '🔴',
    announce: copy.discoveries.discoveries.discover_mars.announce,
    unlocks: [],
    line: copy.discoveries.discoveries.discover_mars.youFoundMarsInEarths,
  },
];

export const discoveryOf = (world: WorldId): DiscoveryDef | undefined => DISCOVERIES.find((d) => d.world === world);
export const discoveryById = (id: string): DiscoveryDef | undefined => DISCOVERIES.find((d) => d.id === id);
/** The discovery that unlocks a tool (the tidal plant, the spaceport: both the Moon's). */
export const discoveryFor = (tool: ToolId): DiscoveryDef | undefined => DISCOVERIES.find((d) => d.unlocks.some((u) => u.tool === tool));
/** What a discovery says of a tool it unlocks (its population, its line). */
export const discoveryUnlock = (tool: ToolId): DiscoveryUnlock | undefined => DISCOVERIES.flatMap((d) => d.unlocks).find((u) => u.tool === tool);
