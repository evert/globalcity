export const worlddefs = {
  worldDefs: {
    earth: {
      owned: {
        owner: (who: string) => `Owner: ${who}`,
      },
      free: 'Unclaimed land',
      elevation: {
        mBelowSeaLevel: (m: string) => `🌊 ${m} m below sea level`,
        elevationM: (m: string) => `⛰ Elevation: ${m} m`,
      },
    },
    moon: {
      free: 'No base here',
      wire: '⚡ Carries power between modules that don’t touch. The bulldozer puts it back in the cargo',
      elevation: "the Moon's mean radius",
      surface: {
        hours: (daysToChange: number) => `${daysToChange} hours`,
        days: (daysToChange: number) => `${daysToChange} days`,
        lunarDay: {
          lunarDay: {
            lunarDay: (c: number) => `☀ Lunar day, ${c} °C`,
          },
        },
        lunarNight: {
          lunarNight: {
            lunarNight: (c: number) => `🌑 Lunar night, ${c} °C`,
          },
        },
        groundsTemperature: {
          title: {
            groundsTemperature: 'The ground’s temperature: a model after NASA’s LRO Diviner measurements (no air: no weather)',
          },
        },
        sunsetSunriseIn: {
          sunsetSunriseIn: {
            sunsetSunriseIn: (sunUp: boolean, days: string) => `${sunUp ? 'Sunset' : 'Sunrise'} in ${days} (a lunar day is 29.5 Earth days)`,
          },
        },
      },
    },
    mars: {
      free: 'Unclaimed land',
      elevation: "Mars' datum",
      surface: {
        martianDay: {
          martianDay: {
            martianDay: (c: number) => `☀ Martian day, ${c} °C`,
          },
        },
        martianNight: {
          martianNight: {
            martianNight: (c: number) => `🌑 Martian night, ${c} °C`,
          },
        },
        groundsTemperature: {
          title: {
            groundsTemperature: 'The ground’s temperature: a rough model after the rovers’ measurements (no dust storms)',
          },
        },
        localTime: {
          localTime: {
            localTime: (hh: number, mm: string) => `Local time ${hh}:${mm} (a sol is 24 h 40 min)`,
          },
        },
      },
    },
    venus: {
      free: 'Unclaimed land',
      elevation: "Venus' mean radius",
      surface: (c: number, bar: number) => `🌡 ${c} °C, ${bar} bar`,
      rough: (rough: number, max: number) => `🪨 Roughness ${rough} of ${max}`,
    },
  },
};
