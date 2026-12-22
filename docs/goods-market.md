# Goods market

Mayors sell goods to each other on the Earth. The goods: helium 3 and steel; `shared/src/goods.ts` lists them all.

- **Opening it**: click your own seaport, Grand Central or container terminal. Tabs: Market, Network, In transit.
- **Who you see**: cities a train or ship can reach from yours, directly or through others (`server/src/goodsnet.ts`).
  Buyer and seller each need a Grand Central, seaport or container terminal with power. Cities in between need only the track, or a seaport
  to change between train and ship (it loads from track within `PORT_RAIL_RANGE` tiles).
- **Seaports** must touch open water with at least one tile, not only at a corner (Dec 21). Older ones up to 6 tiles
  inland keep working.
- **Selling**: the seller sets the amount and the price per kg. The amount leaves the stock while it is on offer.
- **Buying**: all or part of an offer. The buyer pays and the seller is paid at once. Anyone may buy, with a use for it or not.
- **Shipping**: the goods arrive when the train or ship does (`Shipment` in `shared/src/trade.ts`: timed legs, so every
  client draws it in the same place). The first bought helium 3 to arrive unlocks the fusion plant.
- **Goods in space**: a lander carries goods as cargo (`Manifest`). They stay in the base's store until a lander takes
  them home; the player picks how much. The base's limit (`baseMax`) counts what is mined, brought and on the way.
- **Saved** in `market.json`. `TRADE_SPEED` speeds up trains and ships.
- **Art**: `art/prototype/vehicles/trade.py` renders the train and the ship in eight headings.

## Steel

`shared/src/steel.ts`, sold by the tonne.

- **Made** by every city's industry: `STEEL_DAY_PER_IND` tonnes a real day for each unit (`stats.indPop`), 20 t a day per
  1,000, also while its mayor is away, until the city is full (500 t, 1,500 t with a container terminal; what it has on
  offer or on its way counts).
- **Used** by every rocket: `LAUNCH_STEEL_T` (50 t; the server's `LAUNCH_STEEL`), a failed launch's too.
- **At the start** (Dec 21 2026) every city with a spaceport got 500 t, once (`market.json` `steel`).
- It isn't taken into space (`baseMax` 0).
- **Looks**: flat wagons with coils, and coils in the terminal's yard from 100 t (`stacksOf`, the strip's second half).

## Container terminal

`shared/src/terminal.ts`. A city's first trade, bought or sold, unlocks it once the goods are delivered
(`PlayerRecord.traded`). One per city, 8x5, $250,000, $500 a year.

- **Where**: any clear land. With room for a ship in open water beside it (4 tiles long; the shore may slant) it has a quay and cranes on
  that side; inland it is a rail yard only. The kind (`terminal_n/s/e/w/inland`) is chosen when it is built and stays.
- **Trade**: with power it is a station on its own track, and with a quay a port too. No seaport or Grand Central needed.
- **Storage**: the city holds more of each good (`GOODS` terminalMax): 500 kg of helium 3 instead of 200 kg. What is over that stays if the terminal goes.
- **Transfers**: 5 s between train and ship instead of 15 s, for anyone's goods passing through. Trains and ships stand
  there as they load and unload (`ShipmentLeg.load`, `unload`), 5 s at either end.
- **Looks**: the stacks have five heights, for what the city holds (`ClaimInfo.stacks`). The client draws the cranes and
  the truck (`TradeLayer.drawCranes`). Art: `art/prototype/vehicles/terminal.py`.

## Trains and track

- **Diagonal track** is only a look: rail corners that alternate (a staircase) are drawn as straight track at 45 degrees
  (`shared/src/raildiagonal.ts`, art `art/prototype/roads/diagonal_rail.py`). A corner on its own keeps its curve.
- **Passenger trains** run between powered Grand Centrals on one connected track, there and back, stopping at each. The
  server works out the lines (`server/src/passengers.ts`); where a train is follows from its line and the clock
  (`shared/src/passenger.ts`). Art: `art/prototype/vehicles/passenger.py`.

## Adding a good

Add its id to `GoodId`, an entry to `GOODS`, and its name to `copy/market.ts` `goods`. Then give it a source and a use.
The fly-home dialog and the packing list's stock (`moonui.ts`) read helium 3's figures and need the new good's too.
