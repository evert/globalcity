# Asteroid

An asteroid on its way to a city: seen days ahead, pushed off its way by the cities' rockets together, or it hits.

It never comes by itself. The admin sends one:

    deploy/pi/admin.sh asteroid "<city | mayor id prefix>" [3d|12h|90m] [rockets]

- **Found**: everyone gets the news and a line in Needs you: the city, the time left, the rockets that hit it so far. A
  dashed ring on the map round what it will wreck; the rock and its way in the space view.
- **Rockets**: the Launch panel has the asteroid's mission while it is on its way (a probe flown first, as any). A day at
  the game's pace, so one launched in the last day is too late. How many it takes: one for each city that can send one,
  2 to 6. One of a city's under way at a time.
- **Enough of them**: it goes by the Earth. Science for each rocket that hit it.
- **Too few**: it comes down. All is rubble round it, less and less further out, with fires; in the city it hits alone
  (`IMPACT.crossesCities`). The rest can be rebuilt; the crater (3x3) is there for good (`IMPACT.craterClears`).
  An abandoned city's crater stays for whoever claims the plot; an admin city reset puts the landscape back, crater too.

Code: `shared/src/asteroid.ts` (the numbers, where it is in space), `server/src/asteroids.ts` (kept in `asteroid.json`),
`server/src/disasters.ts` `impact`, `client/src/asteroidview.ts`, `art/prototype/terrain/crater.py`.

To try it (a `DEV_HOOKS` server and the dev client): `?asteroid=<minutes>&need=<rockets>`, or the 🧪 Disasters dialog
(`DISASTER_TRIGGER=1`, `ASTEROID_WARN_MS`).
