// The one toolbar (client toolbar.ts): what a group's button stands for; and that Mars' groups (moontools.ts) leave
// nothing out.
import { describe, expect, it } from 'vitest';
import { MARS_BASE, moduleOfKind, ROOM_IDS, roomTool, TOOLS, type ToolId } from '@globalcity/shared';
import { MARS_GROUPS, MARS_TOOLS } from '../src/moontools.ts';
import { groupNow, type ToolLook } from '../src/toolbar.ts';

const G = { id: 'power', name: 'Power', members: ['coal', 'nuclear', 'solar'] as ToolId[] };
const looks =
  (of: Partial<Record<ToolId, Partial<ToolLook>>>) =>
  (id: ToolId): ToolLook => ({ name: id, title: id, ...of[id] });

describe('a group of tools', () => {
  it('is one button from two on show; one alone stands by itself', () => {
    expect(groupNow(G, looks({}), 'query', null)).toMatchObject({ visible: G.members, grouped: true, active: false });
    expect(groupNow(G, looks({ coal: { hidden: true }, solar: { hidden: true } }), 'query', null)).toMatchObject({ visible: ['nuclear'], grouped: false });
    expect(groupNow(G, looks({ coal: { hidden: true }, nuclear: { hidden: true }, solar: { hidden: true } }), 'query', null).grouped).toBe(false);
  });
  it('stands for the tool in hand, else the last one, else the first that can be used', () => {
    expect(groupNow(G, looks({}), 'nuclear', 'solar')).toMatchObject({ cur: 'nuclear', active: true });
    expect(groupNow(G, looks({}), 'query', 'solar').cur).toBe('solar');
    expect(groupNow(G, looks({ solar: { hidden: true } }), 'query', 'solar').cur).toBe('coal');
    expect(groupNow(G, looks({ coal: { locked: true } }), 'query', null).cur).toBe('nuclear');
    // (none can be: its first)
    expect(groupNow(G, looks({ coal: { usable: false }, nuclear: { usable: false }, solar: { usable: false } }), 'query', null).cur).toBe('coal');
  });
  it('counts the pieces waiting in it, not those of a tool not on show', () => {
    expect(groupNow(G, looks({ coal: { stock: 2 }, nuclear: { stock: 1 }, solar: { stock: 5, hidden: true } }), 'query', null).stock).toBe(3);
  });
});

it("Mars' toolbar has every module that can be placed there and every room, each once, in one group at most", () => {
  expect(new Set(MARS_TOOLS).size).toBe(MARS_TOOLS.length);
  const mods = MARS_TOOLS.map((id) => moduleOfKind(TOOLS[id].custom ?? '')).filter((m) => m !== null);
  expect(new Set(mods)).toEqual(new Set(MARS_BASE.modules.filter((m) => m !== 'canister')));
  for (const r of ROOM_IDS) expect(MARS_TOOLS).toContain(roomTool(r));
  const grouped = MARS_GROUPS.flatMap((g) => g.members);
  expect(new Set(grouped).size).toBe(grouped.length);
});
