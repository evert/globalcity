# Asteroid

An asteroid on its way to a city: seen days ahead, pushed off its way by the cities' rockets together, or it hits.

It never comes by itself. The admin sends one:

    deploy/pi/admin.sh asteroid "<city | mayor id prefix>" [3d|12h|90m] [rockets]

- **Found**: everyone gets the news and a line in Needs you: the city, the time left, the rockets that hit it so far. A
  dashed ring on the map round what it will wreck; the rock and its way in the space view.
- **Rockets**: the Launch panel has the asteroid's mission while it is on its way (a probe flown first, as any). It flies
  out as fast as the rock comes in (`ROCKET_SPEED`), so it takes half the time left at launch: a day of the usual 2 days'
  warning, 12 h with a day left. The last one leaves an hour before it hits (`ASTEROID_LAST_MS`; less on a server with
  faster missions). $1.5M, 12 t of steel and a
  small rocket's hydrogen (1,000 kg). How many it takes: one for each city that can send one,
  2 to 6. One of a city's under way at a time; then it can send
  the next.
- **Enough of them**: it goes by the Earth. Science for each rocket that hit it, and each city whose rocket did may build
  the asteroid monument (`asteroidstone`, 2x2, one per city, $5,000), for the city's life. None if it falls.
- **Too few**: it comes down. All is rubble round it, less and less further out, with fires; in the city it hits alone
  (`IMPACT.crossesCities`). The rest can be rebuilt; the crater (3x3) is there for good (`IMPACT.craterClears`).
  An abandoned city's crater stays for whoever claims the plot; an admin city reset puts the landscape back, crater too.

Code: `shared/src/asteroid.ts` (the numbers, where it is in space), `server/src/asteroids.ts` (kept in `asteroid.json`),
`server/src/disasters.ts` `impact`, `client/src/asteroidview.ts`, `art/prototype/terrain/crater.py`,
`asteroidstone.py`. The world is saved as it hits (or misses) and only then the asteroid, so a crash loses neither the
crater nor a monument.

To try it (a `DEV_HOOKS` server and the dev client): `?asteroid=<minutes>&need=<rockets>`, or the 🧪 Disasters dialog
(`DISASTER_TRIGGER=1`, `ASTEROID_WARN_MS`).
