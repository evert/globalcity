// The solar storms in Needs you (alerts.ts; docs/solar-storms.md): one line for each world of mine a storm is coming to
// or on at, for as long as it lasts. The Earth's is news only for mayors on the Moon, Mars' only for those with crew there.
import { BODY, copy, type FlareWorld, type WorldId } from '@globalcity/shared';
import type { Alert } from './alerts.ts';
import { stormLine, watchesSun } from './moonui.ts';
import type { AppState } from './state.ts';

export interface StormGo {
  /** the Sun from the world the storm hits (null: no space view here) */
  look: ((from: FlareWorld) => void) | null;
  /** my base on `w` */
  base(w: WorldId): void;
}

export function stormAlerts(
  state: Pick<AppState, 'flares' | 'flaresOffset' | 'space' | 'myMoonBase' | 'myBase'> & { hasMoonBase(): boolean; moonReached(): boolean },
  go: StormGo,
): Alert[] {
  const A = copy.topbar.alerts;
  const onMars = (state.myBase?.life?.crew ?? 0) > 0;
  // (with my own solar watch probe: to its cone in the space view)
  const look = watchesSun(state) ? go.look : null;
  const row = (world: FlareWorld, base: WorldId, crew: boolean, id: string, name: (text: string) => string): Alert[] => {
    const storm = stormLine(state, world, true);
    if (!storm) return [];
    return [
      {
        id,
        icon: '☀',
        text: name(storm.text.replace(/^\P{L}+/u, '')),
        level: storm.on ? 'bad' : 'warn',
        ...(look ? { act: { label: A.mapView(BODY.sun.name), run: () => look(world) } } : crew ? { act: { label: A.base, run: () => go.base(base) } } : {}),
      },
    ];
  };
  return [
    // (with crew on Mars too, each says which base)
    ...(state.hasMoonBase() || state.moonReached()
      ? row('earth', 'moon', (state.myMoonBase?.life?.crew ?? 0) > 0, 'storm', onMars ? A.moonBase : (t) => t)
      : []),
    ...(onMars ? row('mars', 'mars', true, 'storm-mars', A.marsBase) : []),
  ];
}
