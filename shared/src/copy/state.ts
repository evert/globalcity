export const state = {
  claimLabel: {
    you: ' (you)',
    monument: ' · 🏛 monument',
    abandonedUpForGrabsIn: (abandonFreeDays: number) => ` (abandoned, up for grabs in ${abandonFreeDays} days)`,
    idleD: (c: number) => ` · idle ${c}d`,
  },
};
