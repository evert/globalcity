// What is different about each world, in one place: its looks, what of a mayor's stands there, what its land is called.
// The rest of the client asks the world on the screen (state.here.def) and never which world that is. (Its rules for
// building are the server's; predict.ts and the Moon's toolbar in moonui.ts have their own.)
import { ironAt, lunarSurface, marsSurface, tileToLonLat, venusSurface, VENUS_ROUGH_MAX, type WorldId, copy } from '@globalcity/shared';
import { sunNow } from './night.ts';
import type { UiIcon } from './uiicons.ts';

/** A line of a queried tile's card. */
export interface Row {
  text: string;
  title?: string;
  muted?: boolean;
}

/** A button of the dock (ui.ts refreshDock), with its ☰ menu item on phones. The my-… ones fly to what is mine there
 *  (☰ has one item for them, homeItem); the rest open a panel. */
export type DockItem =
  | 'myCity'
  | 'farm'
  | 'myBase'
  | 'myLanders'
  | 'milestones'
  | 'research'
  | 'budget'
  | 'market'
  | 'farmBudget'
  | 'farmMarket'
  | 'cows'
  | 'tractors'
  | 'base'
  | 'venus'
  | 'rover'
  | 'missions'
  | 'worldStats'
  | 'moonStats'
  | 'venusStats'
  | 'marsStats';

/** The dock while I play my farm, in the order of the Earth's. */
export const FARM_DOCK: readonly DockItem[] = ['myCity', 'farm', 'farmBudget', 'farmMarket', 'cows', 'tractors'];

export interface WorldDef {
  id: WorldId;
  /** its planet in the top bar's world switch and menu (uiicons.ts) */
  icon: UiIcon;
  /** what a mayor can have there: their city, its Moon base, or nothing built (what has landed there opens its flat map:
   *  state.ts canLookAt) */
  home: 'city' | 'base' | null;
  /** what comes down on its flat map from space: capsules on the sea, landers at the bases, or in the cities' fields on Venus */
  arrivals: 'splashdowns' | 'landings' | 'venus' | null;
  /** how the pad's rocket or the lander is drawn by the flat map, on its way between it and space (globe.ts) */
  craft: 'rocket' | 'lander' | null;
  /** real weather (weather.ts) */
  weather: boolean;
  /** its map views (overlays.ts viewsOf): a city's, or its ground's, which show zoomed out too: Venus', or the iron in Mars' */
  views: 'city' | 'iron' | 'ground';
  /** its buildings are on a power grid of their city's: a tile's card says whether it has power */
  grid: boolean;
  /** whose land a tile is, and nobody's */
  owned(who: string): string;
  free: string;
  /** what a power line is for, where that isn't plain */
  wire?: string;
  elevation(m: number): string;
  /** the ground there now (the Earth: its weather, weather.ts) */
  surface(x: number, y: number, metres?: number, rough?: number): Row[];
  /** the longitude the globe opens facing, when there's nothing of mine to show */
  facing(): number;
  /** its dock, in order (each shows once it means something: ui.ts refreshDock); what isn't here never shows there */
  dock: readonly DockItem[];
}

const metres = (m: number): string => Math.abs(m).toLocaleString('en-US');
const from = (datum: string) => (m: number) => `⛰ ${metres(m)} m ${m < 0 ? 'below' : 'above'} ${datum}`;

export const WORLD_DEFS: Readonly<Record<WorldId, WorldDef>> = {
  earth: {
    id: 'earth',
    icon: 'earth',
    home: 'city',
    arrivals: 'splashdowns',
    craft: 'rocket',
    weather: true,
    views: 'city',
    grid: true,
    owned: (who) => copy.worlddefs.worldDefs.earth.owned.owner(who),
    free: copy.worlddefs.worldDefs.earth.free,
    elevation: (m) =>
      m < 0 ? copy.worlddefs.worldDefs.earth.elevation.mBelowSeaLevel(metres(m)) : copy.worlddefs.worldDefs.earth.elevation.elevationM(metres(m)),
    surface: () => [],
    facing: () => (-new Date().getTimezoneOffset() / 60) * 15, // (our own part of the Earth, by the timezone)
    dock: ['myCity', 'farm', 'budget', 'market', 'missions', 'milestones', 'research', 'worldStats'],
  },
  moon: {
    id: 'moon',
    icon: 'moon',
    home: 'base',
    arrivals: 'landings',
    craft: 'lander',
    weather: false,
    views: 'city',
    grid: false, // (a module's dialog says)
    owned: (who) => who,
    free: copy.worlddefs.worldDefs.moon.free,
    wire: copy.worlddefs.worldDefs.moon.wire,
    elevation: from(copy.worlddefs.worldDefs.moon.elevation), // (no sea)
    // (lunarSurface: a model after the LRO Diviner measurements)
    surface: (x, y) => {
      const { lat, lon } = tileToLonLat(x + 0.5, y + 0.5);
      const m = lunarSurface(lat, lon, sunNow());
      const c = Math.round(m.tempC);
      const days =
        m.daysToChange < 1
          ? copy.worlddefs.worldDefs.moon.surface.hours(Math.max(1, Math.round(m.daysToChange * 24)))
          : copy.worlddefs.worldDefs.moon.surface.days(Math.round(m.daysToChange));
      return [
        {
          text: m.sunUp
            ? copy.worlddefs.worldDefs.moon.surface.lunarDay.lunarDay.lunarDay(c)
            : copy.worlddefs.worldDefs.moon.surface.lunarNight.lunarNight.lunarNight(c),
          title: copy.worlddefs.worldDefs.moon.surface.groundsTemperature.title.groundsTemperature,
        },
        { text: copy.worlddefs.worldDefs.moon.surface.sunsetSunriseIn.sunsetSunriseIn.sunsetSunriseIn(m.sunUp, days), muted: true },
      ];
    },
    facing: () => 0, // (the near side)
    dock: ['myBase', 'milestones', 'research', 'base', 'missions', 'moonStats'],
  },
  mars: {
    id: 'mars',
    icon: 'mars',
    home: null,
    arrivals: null,
    craft: null,
    weather: false,
    views: 'iron',
    grid: false,
    owned: (who) => who,
    free: copy.worlddefs.worldDefs.mars.free,
    elevation: from(copy.worlddefs.worldDefs.mars.elevation), // (MOLA's areoid)
    surface: (x, y) => {
      const { lat, lon } = tileToLonLat(x + 0.5, y + 0.5);
      const m = marsSurface(lat, lon, sunNow());
      const c = Math.round(m.tempC);
      const hh = Math.floor(m.hour),
        mm = Math.floor((m.hour - hh) * 60);
      return [
        {
          text: m.sunUp
            ? copy.worlddefs.worldDefs.mars.surface.martianDay.martianDay.martianDay(c)
            : copy.worlddefs.worldDefs.mars.surface.martianNight.martianNight.martianNight(c),
          title: copy.worlddefs.worldDefs.mars.surface.groundsTemperature.title.groundsTemperature,
        },
        { text: copy.worlddefs.worldDefs.mars.surface.localTime.localTime.localTime(hh, String(mm).padStart(2, '0')), muted: true },
        { text: copy.worlddefs.worldDefs.mars.iron(ironAt(x, y).toFixed(1)), muted: true },
      ];
    },
    facing: () => 0,
    // (the world's panel first: what a mayor checks on most there; it flies to my rover too, so no my-… of its own.
    // Once the survey is complete, Base first: ui.ts refreshDock)
    dock: ['rover', 'base', 'missions', 'milestones', 'research', 'marsStats'],
  },
  venus: {
    id: 'venus',
    icon: 'venus',
    home: null,
    arrivals: 'venus',
    craft: 'lander',
    weather: false,
    views: 'ground',
    grid: false,
    owned: (who) => who,
    free: copy.worlddefs.worldDefs.venus.free,
    elevation: from(copy.worlddefs.worldDefs.venus.elevation),
    surface: (_x, _y, elev = 0, rough) => {
      const { tempC, bar } = venusSurface(elev);
      return [
        { text: copy.worlddefs.worldDefs.venus.surface(Math.round(tempC), Math.round(bar)) },
        ...(rough ? [{ text: copy.worlddefs.worldDefs.venus.rough(rough, VENUS_ROUGH_MAX) }] : []),
      ];
    },
    facing: () => 0,
    dock: ['venus', 'myLanders', 'missions', 'milestones', 'research', 'venusStats'],
  },
};
