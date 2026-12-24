import { and } from './format.ts';

export const asteroid = {
  news: {
    found: (city: string, when: string, mine: boolean) => `☄️ An asteroid will hit ${city} in ${when}${mine ? '!' : '.'}`,
    yourHit: (hits: number, need: number, sci: string) => `☄️ Your rocket hit the asteroid: ${hits} / ${need}.${sci}`,
    sHit: (city: string, hits: number, need: number) => `☄️ ${city}'s rocket hit the asteroid: ${hits} / ${need}.`,
    late: '☄️ Your rocket flew past: the asteroid was already off course.',
    missed: (cities: string[]) => `☄️ The asteroid will miss the Earth, thanks to ${and(cities)}.`,
    passing: '☄️ The asteroid is passing the Earth.',
    monument: '☄️ You can build the asteroid monument now.',
    fell: '☄️ The asteroid hit empty land.',
    hitTitle: 'Asteroid hit',
  },
  cant: {
    late: 'Too late to reach the asteroid',
  },
  alert: (city: string, when: string, hits: number, need: number) => `Asteroid hits ${city} in ${when} · ${hits} / ${need} rockets`,
  show: 'Show',
  flight: {
    onWay: 'on its way to the asteroid',
    hitsIn: (time: string) => `hits it in ${time}`,
  },
  space: {
    name: 'Asteroid',
  },
};
