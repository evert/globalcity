export const inbox = {
  ago: {
    justNow: 'just now',
    minAgo: (min: number) => `${min} min ago`,
    hAgo: (h: number) => `${h} h ago`,
    n1DayAgo: '1 day ago',
    daysAgo: (d: number) => `${d} days ago`,
  },
  inbox: {
    notifications: 'Notifications',
    close: 'Close',
    notificationsNew: (count: number) => `Notifications: ${count} new`,
    goThere: 'Go there ›',
    goTile: (x: number, y: number) => `Go to tile ${x}, ${y}`,
    nothingYet: 'Nothing yet. News of your city comes here: milestones, disasters, research breakthroughs and more.',
  },
};
