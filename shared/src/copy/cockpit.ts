export const cockpit = {
  lookName: {
    ahead: 'AHEAD',
  },
  drawClock: {
    missionElapsedTime: 'MISSION ELAPSED TIME',
    hold: 'HOLD',
    next: 'NEXT',
  },
  drawSpeed: {
    velocity: 'VELOCITY',
  },
  drawRange: {
    rangeKm: 'RANGE KM',
  },
  drawLamps: {
    flightPhase: 'FLIGHT PHASE',
  },
  drawLook: {
    view: 'VIEW',
    engine: 'ENGINE',
    hold: 'HOLD',
    leaveCockpit: 'LEAVE COCKPIT',
  },
  legStages: {
    climb: {
      burn: 'ASCENT',
      after: 'EARTH ORB',
    },
    climbPolar: {
      burn: 'ASCENT',
      after: 'POLAR ORB',
    },
    gto: {
      burn: 'GTO BURN',
      after: 'TRANSFER',
    },
    geo: {
      burn: 'GEO BURN',
      after: 'GEO ORBIT',
    },
    tli: {
      burn: 'TLI BURN',
      after: 'COAST',
    },
    loi: {
      burn: 'LOI BURN',
      after: 'LUNAR ORB',
    },
    descent: {
      burn: 'DESCENT',
      after: 'CONTACT',
      arrive: 'LAND',
    },
  },
  /** the ship's panel, on the way to another planet */
  ship: {
    range: 'RANGE',
    km: 'KM',
    /** astronomical units */
    au: 'AU',
    kmS: 'KM/S',
    signalDelay: 'SIGNAL DELAY',
    crew: 'CREW',
    o2: 'O2',
    h2o: 'H2O',
    food: 'FOOD',
    power: 'PWR',
  },
  /** a crew's flight to Mars: its stages on the lamps (10 letters at most), the countdowns' names (4 at most), the screen */
  marsFeed: {
    ascent: 'ASCENT',
    tmiBurn: 'TMI BURN',
    cruise: 'CRUISE',
    moiBurn: 'MOI BURN',
    marsOrbit: 'MARS ORB',
    entry: 'ENTRY',
    descent: 'DESCENT',
    landed: 'LANDED',
    tmi: 'TMI',
    moi: 'MOI',
    edl: 'EDL',
    land: 'LAND',
    transfer: 'TRANSFER',
    orbitScope: 'MARS ORBIT',
  },
  lunarFeed: {
    lunarOrbit: 'LUNAR ORBIT',
    trajectory: 'TRAJECTORY',
    pickSite: 'PICK A SITE',
  },
};
