// What is different about each world, in one place: its looks, what of a mayor's stands there, what its land is called.
// The rest of the client asks the world on the screen (state.here.def) and never which world that is. (Its rules for
// building are the server's; predict.ts and the Moon's toolbar in moonui.ts have their own.)
import { lunarSurface, marsSurface, tileToLonLat, type WorldId } from '@globalcity/shared';
import { sunNow } from './night.ts';

/** A line of a queried tile's card. */
export interface Row {
  text: string;
  title?: string;
  muted?: boolean;
}

export interface WorldDef {
  id: WorldId;
  icon: string;
  /** what a mayor can have there: their city, its Moon base, or nothing yet */
  home: 'city' | 'base' | null;
  /** what comes down on its flat map from space: capsules on the sea, landers at the bases */
  arrivals: 'splashdowns' | 'landings' | null;
  /** how the pad's rocket or the lander is drawn by the flat map, on its way between it and space (globe.ts) */
  craft: 'rocket' | 'lander' | null;
  /** real weather (weather.ts) */
  weather: boolean;
  /** its buildings are on a power grid of their city's: a tile's card says whether it has power */
  grid: boolean;
  /** whose land a tile is, and nobody's */
  owned(who: string): string;
  free: string;
  /** what a power line is for, where that isn't plain */
  wire?: string;
  elevation(m: number): string;
  /** the ground there now (the Earth: its weather, weather.ts) */
  surface(x: number, y: number): Row[];
  /** the longitude the globe opens facing, when there's nothing of mine to show */
  facing(): number;
}

const metres = (m: number): string => Math.abs(m).toLocaleString('en-US');
const from = (datum: string) => (m: number) => `⛰ ${metres(m)} m ${m < 0 ? 'below' : 'above'} ${datum}`;

export const WORLD_DEFS: Readonly<Record<WorldId, WorldDef>> = {
  earth: {
    id: 'earth',
    icon: '🌍',
    home: 'city',
    arrivals: 'splashdowns',
    craft: 'rocket',
    weather: true,
    grid: true,
    owned: (who) => `Owner: ${who}`,
    free: 'Unclaimed land',
    elevation: (m) => (m < 0 ? `🌊 ${metres(m)} m below sea level` : `⛰ Elevation: ${metres(m)} m`),
    surface: () => [],
    facing: () => (-new Date().getTimezoneOffset() / 60) * 15, // (our own part of the Earth, by the timezone)
  },
  moon: {
    id: 'moon',
    icon: '🌙',
    home: 'base',
    arrivals: 'landings',
    craft: 'lander',
    weather: false,
    grid: false, // (a module's dialog says)
    owned: (who) => who,
    free: 'No base here',
    wire: '⚡ Carries power between modules that don’t touch. The bulldozer puts it back in the cargo',
    elevation: from("the Moon's mean radius"), // (no sea)
    // (lunarSurface: a model after the LRO Diviner measurements)
    surface: (x, y) => {
      const { lat, lon } = tileToLonLat(x + 0.5, y + 0.5);
      const m = lunarSurface(lat, lon, sunNow());
      const c = Math.round(m.tempC);
      const days = m.daysToChange < 1 ? `${Math.max(1, Math.round(m.daysToChange * 24))} hours` : `${Math.round(m.daysToChange)} days`;
      return [
        {
          text: m.sunUp ? `☀ Lunar day, ${c} °C` : `🌑 Lunar night, ${c} °C`,
          title: 'The ground’s temperature: a model after NASA’s LRO Diviner measurements (no air: no weather)',
        },
        { text: `${m.sunUp ? 'Sunset' : 'Sunrise'} in ${days} (a lunar day is 29.5 Earth days)`, muted: true },
      ];
    },
    facing: () => 0, // (the near side)
  },
  mars: {
    id: 'mars',
    icon: '🔴',
    home: null,
    arrivals: null,
    craft: null,
    weather: false,
    grid: false,
    owned: (who) => who,
    free: 'Unclaimed land',
    elevation: from("Mars' datum"), // (MOLA's areoid)
    surface: (x, y) => {
      const { lat, lon } = tileToLonLat(x + 0.5, y + 0.5);
      const m = marsSurface(lat, lon, sunNow());
      const c = Math.round(m.tempC);
      const hh = Math.floor(m.hour),
        mm = Math.floor((m.hour - hh) * 60);
      return [
        {
          text: m.sunUp ? `☀ Martian day, ${c} °C` : `🌑 Martian night, ${c} °C`,
          title: 'The ground’s temperature: a rough model after the rovers’ measurements (no dust storms)',
        },
        { text: `Local time ${hh}:${String(mm).padStart(2, '0')} (a sol is 24 h 40 min)`, muted: true },
      ];
    },
    facing: () => 0,
  },
};
