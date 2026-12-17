# One simulation

The server runs one game: one registry of mayors, one calendar, one economy. The worlds (the Earth, the Moon, Mars) are
maps in it. The world a player looks at only decides which map updates their socket gets.

## How it was

- `Game` was built once per world: landscape, save, `Players`, `Sim`, `History`, map images and a `Net`. The Moon's and
  Mars' had no mayors, but ticked an empty simulation with a clock of its own and wrote `state.json` and `history.db`.
- Each world's `Net` had its own sockets. The Earth's listened, and handed a socket over when its hello named another
  world. There the socket was a `visitor`; if it was also a mayor, an `earthling`, whose city messages went back to the
  Earth's `Net`. Broadcasts, toasts, the top list, research, the inbox and the online count each had a second version
  for sockets on another world, and each one forgotten was a bug (mayors missing from the count, a clock running apart).
- `PLAY_WORLDS` let another world be played as a game of its own, with its own mayors. Nothing used it but tests.

## How it is

- `WorldMap` (`server/src/worldmap.ts`): one world. Landscape, size, buildings, elevation, map images, and its saved
  chunks and buildings.
- `Game` (`server/src/game.ts`): the one game. Its maps by world id, the mayors, the simulation of the cities (on the
  Earth), the history, the Moon bases, launches and flights, and the network layer.
- `Net` (`server/src/net.ts`): every socket. A socket has its `player` (null: an onlooker) and the `world` it watches
  (null until its hello).

Who hears what:

| audience           | messages                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| everyone           | the date and online count, the client version, settings, announcements, the Moon bases and flights                                          |
| a mayor            | stats, toasts, inbox, my Moon base; the top list and research                                                                               |
| a world's watchers | tiles, chunks, buildings, claims (on the Moon: the base plots), presence (mayors only); on the Earth also disasters, airports, ships, Santa |

What a message may do:

- An onlooker only looks: `ping`, `sub`, `query`, `moonBases`, `watch`.
- A mayor's message about themselves or their city (rename, lifeline, launch, panels, ...) means the same wherever they
  look.
- A message about a place is about the world the socket watches, and that world's rules decide: cities are claimed and
  built on the Earth, bases on the Moon, nothing on Mars. `moonSite`, `moonSwitch` and `moonSendHome` always mean the Moon.

`Net.whereabouts` is the one place that says who looks where; presence is made from it.

## Watching another world

`{t:'watch', world}` changes the world a socket watches, without a new connection. The answer is `{t:'watching', world,
claims}`, then that world's buildings (and the Earth's disasters, airports, ships and Santa; the Moon's bases). Everything
of a map after `watching` is of the new world: chunk and tile messages don't name theirs. The subscription and the view
start empty, and so does what isn't sent (no `disasters` message: there are none). A world this server lacks, or the
Earth for an onlooker, changes nothing: `watching` names the world still watched. An onlooker becomes a mayor by saying `hello` again, for the Earth.

A hello still names the world to start on (`world`), and who comes there (`earth`, or `id` and `token`), so older clients,
which reconnect to change worlds, work as before. For their sake a welcome off the Earth still says `visitor` and has an
empty token, and a toast that is about a place has it twice: `place` with its world, for any page, and `at`, only sent
while the socket watches that world.

## The client

Everything is built once (`client/src/main.ts`) and lasts as long as the page: the connection, the state, the map, the
renderer, the interface, the space view. Going to another world changes what they show.

- `Net` (`net.ts`): the one connection. `watch(world)` asks for another world; what still comes of the old map is dropped
  until the answer. An onlooker going to the Earth says `hello` instead. After a lost connection the hello names the world
  watched last.
- `AppState` (`state.ts`): the game, the same wherever we look: my mayor, stats, inbox, research, my Moon base, the
  flights, the date.
- `WorldView` (`worldview.ts`, `state.here`): the world on the screen, with its claims and who is looking round. Replaced
  whole at `watching` (`dispatch.ts`), where the map is cleared too; then the renderer subscribes again.
- `WORLD_DEFS` (`worlddefs.ts`): what is different about each world: what a mayor can have there, what lands there, its
  weather, its power, its words. The rest asks `state.here.def`, or what is there (`baseHere`, `hasCity`, `canLookAt`,
  `spaceOpen`), and not which world it is. What names one: the Moon's own building rules (`actions.ts`, `predict.ts`,
  `moonui.ts`) and how each craft lands (`journey.ts`).
- A world's flat map opens once something of the city's has landed there (`canLookAt`, Dec 16): the Moon's with its first
  lander, Venus' when its first ship gets there; Mars' for nobody yet, and so for any world added later. The Earth's is always
  open. Till then there is the globe: zooming in stops there, the Globe button is hidden, links and other cities' landers
  stay in space. Only the Moon says why (`lockHint` in `main.ts`). The server sends a closed world's map as any other's:
  which view of it there is, is the page's business. Finding a planet in space counts as ever (`bodiesSeen`, or the page
  watching it).
- Going places: `goToWorld(world, home, at)` (`address.ts`), whether or not it is the world on the screen. Links, toasts,
  alerts, My city, My base and G all use it. `main.ts` flies there through space, or opens the flat map there.
- A followed craft (`journey.ts`) has the next world watched some seconds before its camera comes down, under the space
  view, so its map is there in time.

## Saves

Nothing moved. `save/` is the Earth's map and the game (`state.json`, `history.db`, `moonbases.json`, `flights.json`,
`launches.json`), `save/moon` and `save/mars` those maps' chunks and buildings. The `state.json` and `history.db` older
servers left in `save/moon` and `save/mars` held an empty game's clock: they are not read or written any more, and left
where they are, so an older server can still run on the save.

## Steps

1. The server. Done.
2. The client: one connection, with `watch` instead of reconnecting; the state of the world on the screen kept apart from
   the state of the game. Done.
3. The interface: the same panels on every world, shown by what is there and in focus. Done.
