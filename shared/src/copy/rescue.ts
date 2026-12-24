// Rescues: a city's lander to another city's Moon base whose crew is stranded (moonbases.ts).
const crewOf = (n: number): string => `${n} crew`;

export const rescue = {
  // why not
  suppliesOnly: 'A rescue ship can only carry supplies',
  noOneStranded: 'No crew is stranded there',
  yourOwnBase: 'That’s your own base',
  tooLate: 'It would get there too late',
  // news
  liftoff: '🚀 Liftoff! Your rescue lander is on its way.',
  onItsWay: (by: string, whose: string) => `🚀 ${by} sent a rescue lander to ${whose}'s Moon base`,
  youRescued: (crew: number, whose: string) => `🤝 Your lander rescued ${crewOf(crew)} from ${whose}'s Moon base`,
  rescued: (by: string, crew: number, whose: string) => `🤝 ${by} rescued ${crewOf(crew)} from ${whose}'s Moon base`,
  youSupplied: (whose: string) => `🤝 Your supplies got ${whose}'s Moon base running again`,
  supplied: (by: string, whose: string) => `🤝 ${by}'s supplies got ${whose}'s Moon base running again`,
  youLanded: (whose: string) => `🌙 Your lander is down at ${whose}'s Moon base`,
  landed: (by: string, whose: string) => `🌙 ${by}'s lander is down at ${whose}'s Moon base`,
  youCrashed: (whose: string) => `💥 Your lander crashed landing at ${whose}'s Moon base`,
  // the panels
  title: 'Rescue',
  crewStranded: (city: string, crew: number) => `🚨 ${city} · ${crewOf(crew)}`,
  out: (resource: string, left: string) => `Out of ${resource} · ${left} left`,
  onWay: (landers: number) => `${landers} ${landers === 1 ? 'lander' : 'landers'} on the way`,
  rescue: 'Rescue',
  cancel: 'Cancel',
  fly: (city: string, time: string) => `🚀 Fly to ${city} · ${time}`,
  sendParked: (time: string) => `Send parked lander · ${time}`,
  noRoom: 'There is no room to land there',
  sendSure: '⚠ No free landing pad. Send it?',
  lastLander: '⚠ Last lander, crew can’t leave. Send it?',
  lander: (phase: string) => `Rescue lander · ${phase}`,
  to: (city: string) => `to ${city}’s base`,
  touchdownAt: (city: string) => `at ${city}’s Moon base`,
};
