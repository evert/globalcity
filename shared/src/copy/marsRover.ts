// The city's rover on Mars (docs/mars-rover.md, Phase 2): its panel (client marspanel.ts), its news and the server's
// answers (server marsrovers.ts).

export const marsRover = {
  // each goal's name (the panel's list, and its news)
  goals: {
    ice: 'Shallow ice',
    site: 'Base site',
    far: 'Long drive',
    photo: 'Photo of the hill',
    air: 'Air by day and night',
  },
  // why the server refused
  cant: {
    notInOrbit: 'No rover waiting in orbit',
    notThere: "It can't land there",
    noRover: 'No rover on Mars',
    onItsWay: 'A program is already on its way',
    line: (n: number) => `Line ${n} won't run`,
    empty: 'The program is empty',
    memory: (n: number) => `The rover holds ${n} instructions`,
  },
  // news, as it reaches the Earth
  news: {
    landed: 'Your rover has landed on Mars.',
    sLanded: (city: string) => `${city}'s rover has landed on Mars.`,
    goal: (goal: string) => `Your Mars rover: ${goal} done.`,
    lost: 'Your Mars rover is lost.',
  },
};
