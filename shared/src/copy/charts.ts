import { n } from './format.ts';

export const charts = {
  populationChart: {
    tip: {
      people: (t: number, v: number) => `${t} · ${n(v)} people`,
    },
    label: {
      worldPopulationFrom: (a: number, b: number, aText: string, bText: string) => `World population from ${a} to ${b}: ${aText} to ${bText} people`,
    },
  },
  cityPopulationChart: {
    tip: {
      people: (t: number, v: number) => `${t} · ${n(v)} people`,
    },
    label: {
      sPopulationFrom: (city: string, a: number, b: number, aText: string, bText: string) =>
        `${city}'s population from ${a} to ${b}: ${aText} to ${bText} people`,
    },
  },
  cityFundsChart: {
    tip: {
      that: (amount: number, amount2: number, per: string) => `${amount < 0 ? ' · −' : ' · +'}$${n(amount2)} that ${per}`,
    },
    label: {
      sFundsFrom: (city: string, a: number, b: number, a2: number, b2: number) => `${city}'s funds from ${a} to ${b}: $${n(a2)} to $${n(b2)}`,
    },
  },
  powerNames: {
    coal: 'Coal',
    nuclear: 'Nuclear',
    wind: 'Wind',
    offshore: 'Offshore',
    solar: 'Solar',
    tidal: 'Tidal',
    fusion: 'Fusion',
  },
  powerChart: {
    lineName: {
      inUse: 'In use',
    },
    inUse: (line: string, total: string) => `${line} of ${total} in use`,
    powerFrom: (t: number, t2: number, line: string, total: string) => `Power from ${t} to ${t2}: ${line} of ${total} in use now`,
  },
  co2Names: {
    coal: 'Coal power',
    industry: 'Industry',
    traffic: 'Cars',
  },
  co2Chart: {
    year: (total: string) => `${total} a year`,
    from: (what: string, t: number, t2: number, total: string) => `${what} from ${t} to ${t2}: ${total} a year now`,
  },
  fmtMt: {
    mt: (mt: number, mt2: number, mtText: string) => `${mt >= 10 ? n(mt2) : mtText} Mt`,
  },
  stackedChart: {
    graphFillsInAsMonths: 'The graph fills in as the months go by.',
  },
  warmingChart: {
    label: {
      warmingSince1900: (a: number, b: number, bText: string) => `Warming since 1900, from ${a} to ${b}: ${bText} °C`,
    },
  },
  lineChart: {
    graphFillsInAsYears: 'The graph fills in as the years go by.',
  },
  rates: {
    crime: {
      name: 'Crime',
    },
    traffic: {
      name: 'Roads with traffic',
    },
    school: {
      name: 'Homes with a school',
    },
    park: {
      name: 'Homes with a park',
    },
  },
  ratesChart: {
    notYet: 'not yet',
    graphFillsInAsMonths: 'The graph fills in as the months go by.',
    from: (city: string, t0: number, t1: number, rates: string) => `${city} from ${t0} to ${t1}, now: ` + rates,
  },
};
