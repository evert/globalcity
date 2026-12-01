// The colour of a city's bike lanes (a road set, tiles.ts ROAD_SET_BASE), from the country of the place its first plot
// is named after (server Places): orange in most of Europe, blue in Japan, green everywhere else. Only how they look.
import type { RoadSet } from './tiles.ts';

/** Countries (Natural Earth's names, as in places.json) whose bike lanes are orange. */
const ORANGE = new Set([
  'Netherlands',
  'Belgium',
  'Luxembourg',
  'Germany',
  'France',
  'United Kingdom',
  'Ireland',
  'Isle of Man',
  'Spain',
  'Portugal',
  'Andorra',
  'Gibraltar',
  'Italy',
  'San Marino',
  'Vatican (Holy See)',
  'Malta',
  'Monaco',
  'Switzerland',
  'Liechtenstein',
  'Austria',
  'Denmark',
  'Faroe Islands',
  'Norway',
  'Sweden',
  'Finland',
  'Aland',
  'Iceland',
  'Estonia',
  'Latvia',
  'Lithuania',
  'Poland',
  'Czech Republic',
  'Slovakia',
  'Hungary',
  'Slovenia',
  'Croatia',
  'Bosnia and Herzegovina',
  'Serbia',
  'Montenegro',
  'Kosovo',
  'Albania',
  'Macedonia',
  'Greece',
  'Bulgaria',
  'Romania',
  'Moldova',
  'Ukraine',
  'Cyprus',
  'Northern Cyprus',
]);

/** The road set of a city's bike lanes: 2 orange (most of Europe), 3 blue (Japan), else 1 green. */
export function bikeSetForCountry(country: string | undefined): RoadSet {
  if (country === 'Japan') return 3;
  return country && ORANGE.has(country) ? 2 : 1;
}

/** How much of the usual cycling happens in this weather (0..1): snow on the roads or falling cuts it to a quarter,
 *  rain to 40-70% (heavy or light), and the cold further (below 8, 3 and -5 degC). */
export function bikeWeather(w: { rate: number; snowing: boolean; temp: number; snowDepth: number }): number {
  let f = 1;
  if (w.snowing || w.snowDepth >= 1) f *= 0.25;
  else if (w.rate >= 2) f *= 0.4;
  else if (w.rate >= 0.3) f *= 0.7;
  if (w.temp < -5) f *= 0.4;
  else if (w.temp < 3) f *= 0.6;
  else if (w.temp < 8) f *= 0.85;
  return f;
}
