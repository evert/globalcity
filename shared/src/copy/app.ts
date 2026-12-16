export const app = {
  bootNotice: {
    reconnecting: (attempt: number) => `Reconnecting… (attempt ${attempt})`,
    connected: 'Connected',
    disconnected: (seconds: number) => `Disconnected. Retrying in ${seconds}s`,
    connecting: 'Connecting…',
  },
  boot: {
    buildObservatorySeeBeyondEarth: '🔭 Space view needs an observatory',
    moonSurfaceWhenLanderArrives: (m: string) => `🚀 Moon view opens when your lander arrives, in ${m}`,
    moonSurfaceNeedsLander: '🌙 Moon view needs a lander on the Moon. Launch one from a spaceport',
    youDiscovered: (name: string) => `🔭 You discovered ${name}!`,
    drawWithOneFingerMove: 'Draw with one finger · move the map with two',
  },
  misc: {
    globalcityFailedStart: (message: string) => `GlobalCity failed to start: ${message}`,
  },
};
