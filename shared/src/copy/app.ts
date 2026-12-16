export const app = {
  bootNotice: {
    reconnecting: (attempt: number) => `Reconnecting… (attempt ${attempt})`,
    connected: 'Connected',
    disconnected: (seconds: number) => `Disconnected — retrying in ${seconds}s`,
    connecting: 'Connecting…',
  },
  boot: {
    buildObservatorySeeBeyondEarth: '🔭 Build an observatory to see beyond the Earth',
    moonSurfaceWhenLanderArrives: (m: string) => `🚀 You can see the Moon’s surface once your lander arrives, in ${m}`,
    moonSurfaceNeedsLander: '🌙 You can see the Moon’s surface once your city’s lander arrives. Launch one from a spaceport on Earth.',
    youDiscovered: (name: string) => `🔭 You discovered ${name}!`,
    drawWithOneFingerMove: 'Draw with one finger · move the map with two',
  },
  misc: {
    globalcityFailedStart: (message: string) => `GlobalCity failed to start: ${message}`,
  },
};
