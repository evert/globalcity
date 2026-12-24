# Asteroid

An asteroid on its way to a city: seen days ahead, pushed off its way by the cities' rockets together, or it hits.

It never comes by itself. The admin sends one:

    deploy/pi/admin.sh asteroid "<city | mayor id prefix>" [3d|12h|90m] [rockets]

- **Found**: everyone gets the news and a line in Needs you: the city, the time left, the rockets that hit it so far. A
  dashed ring on the map round what it will wreck; the rock and its way in the space view.
- **In the space view** it is a body like the planets: clicked, double-clicked (or its name) and flown to, turned round and
  left again the same way, from when it is found till it is gone. Up close a rock in 3D, turning once in 2 minutes, lit by
  the sun. 10 km across (`ROCK_KM`): not to scale, one that wrecks no more than a city is about 100 m; far off it is drawn
  bigger than it is, never bigger than the Moon would be there.
- **Rockets**: the Launch panel has the asteroid's mission while it is on its way (a probe flown first, as any). It flies
  out as fast as the rock comes in (`ROCKET_SPEED`), so it takes half the time left at launch: a day of the usual 2 days'
  warning, 12 h with a day left. The last one leaves an hour before it hits (`ASTEROID_LAST_MS`; less on a server with
  faster missions). $1.5M, 12 t of steel and a
  small rocket's hydrogen (1,000 kg). How many it takes: one for each city that can send one,
  2 to 6. One of a city's under way at a time; then it can send
  the next, as many as it likes.
- **The hit**: the standard rocket all the way from its pad, into the rock's near side as the flight arrives; a burst there,
  and the news with it. One that gets there once the asteroid is off its way flies on past.
- **Enough of them**: it bends off and passes the Earth at the moment it would have hit, 45,000 km from its middle
  (`ASTEROID_MISS_KM`), on the side away from the Moon, with a line of news for everyone. Then it leaves: an escape orbit (a parabola) round the sun, out past
  Neptune, about 1.1 AU a day, slow at first. There in 30 days (`ASTEROID_OUT_MS`; a real one takes some 13 years), it is
  gone for good at 33 AU. At most 5 are on their way out (`ASTEROIDS_LEAVING`), the oldest dropped; they hold up nothing:
  another can come meanwhile. Science for each rocket that hit it, and each city whose rocket did may build
  the asteroid monument (`asteroidstone`, 2x2, one per city, $5,000), for the city's life. None if it falls.
- **Too few**: it comes down. All is rubble within 12 tiles, less and less out to 36, with fires; in the city it hits alone
  (`IMPACT.crossesCities`). The rest can be rebuilt; the crater (5x5) is there for good (`IMPACT.craterClears`).
  An abandoned city's crater stays for whoever claims the plot; an admin city reset puts the landscape back, crater too.

Code: `shared/src/asteroid.ts` (the numbers; `asteroidPath`, where it is at any time, from those alone),
`server/src/asteroids.ts` (kept in `asteroid.json`), `client/src/rockmap.ts` (its shape, the small picture's), `rockflight.ts`
(its size, its turning, where a rocket hits it), `spacegl.ts` mode 4 (drawn), `globe.ts`,
`server/src/disasters.ts` `impact`, `client/src/asteroidview.ts`, `art/prototype/terrain/crater.py`,
`asteroidstone.py`. The world is saved as it hits (or misses) and only then the asteroid, so a crash loses neither the
crater nor a monument.

To try it (a `DEV_HOOKS` server and the dev client): `?asteroid=<minutes>&need=<rockets>`, or the 🧪 Disasters dialog
(`DISASTER_TRIGGER=1`, `ASTEROID_WARN_MS`).
