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
start empty, and so does what isn't sent (no `disasters` message: there are none). A world this server lacks, or the Earth for an onlooker, changes nothing: `watching` names the world still
watched. An onlooker becomes a mayor by saying `hello` again, for the Earth.

A hello still names the world to start on (`world`), and who comes there (`earth`, or `id` and `token`), so older clients,
which reconnect to change worlds, work as before.

## Saves

Nothing moved. `save/` is the Earth's map and the game (`state.json`, `history.db`, `moonbases.json`, `flights.json`,
`launches.json`), `save/moon` and `save/mars` those maps' chunks and buildings. The `state.json` and `history.db` older
servers left in `save/moon` and `save/mars` held an empty game's clock: they are not read or written any more, and left
where they are, so an older server can still run on the save.

## Steps

1. The server (this).
2. The client: one connection for the page's life, with `watch` instead of reconnecting; one identity; the state of each
   world kept apart from the state of the game.
3. The interface: the same panels on every world, shown by what is selected rather than by which page it is.
