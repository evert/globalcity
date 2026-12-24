# Goods market

Mayors sell goods to each other on the Earth. The goods: helium 3, steel, glass and hydrogen; `shared/src/goods.ts`
lists them all, with water, oxygen and food, which are free on the Earth (`free`): no city keeps them, a launch packs
them for nothing, and they aren't sold there. Off the Earth they are a base's supplies.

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
- **Goods in space**: a lander carries goods as cargo (`Manifest`, kg of each), at most `landerMax` (100 kg of each
  supply, 25 kg of helium 3; another world's own in `BaseWorld.goodCaps`: Mars takes 10,000 kg of water, oxygen and
  food, 1,000 kg a step, and no hydrogen). A base's supplies (`supply`: water, oxygen, food, hydrogen) go into the stocks it lives on
  (`lunarlife.ts` LifeStocks); what its stores can't hold goes into supply canisters. Other goods stay in the base's
  store until a lander takes them home; the player picks how much. The base's limit (`baseMax`) counts what is mined,
  brought and on the way.
- **Saves from before Dec 21** had a lander's supplies by the packed unit, 100 kg each: `flights.json` without `v`
  is converted as it loads (`manifestFromUnits`), and saved with `v: 2`. Mars rockets had them by the tonne:
  `marsbase.json` `v: 2` is converted the same way and saved with `v: 3`.
- **Saved** in `market.json`. `TRADE_SPEED` speeds up trains and ships.
- **Art**: `art/prototype/vehicles/trade.py` renders the train and the ship in eight headings.

## Steel

`shared/src/steel.ts`, sold by the tonne.

- **Made** by every city's industry: `STEEL_DAY_PER_IND` tonnes a real day for each unit (`stats.indPop`), 100 t a day per
  1,000 (Dec 23, for about 3 full Moon landers a day in a city of a million; was 20 t), also while its mayor is away, until the city is full (500 t, 1,500 t with a
  container terminal; what it has on offer or on its way counts).
- **Used** by every rocket, by its size: 10, 25 or 50 t (`ROCKET_STEEL_T`, docs/rockets.md; the server's `LAUNCH_STEEL`
  sets one amount for all), a failed launch's too.
- **At the start** (Dec 21 2026) every city with a spaceport got 500 t, once (`market.json` `steel`, now `stocked`).
- **In space**: only to Mars, for a base's workshop (docs/mars-colony.md), on top of what the rocket itself takes.
- **Looks**: flat wagons with coils, and coils in the terminal's yard from 100 t (`stacksOf`, half of the
  strip's frames).

## Glass

Made like steel, by the tonne (`GOODS.glass`). Defaults to confirm (Dec 22):

- **Made** by every city's industry: 10 t a real day for each 1,000 (`GLASS_DAY_PER_IND`), a tenth of steel (half, till
  steel went up five times on Dec 23), until the city holds 250 t (750 t with a container terminal).
- **Used** when packed on a Mars rocket, for the base's workshop. A launch itself takes none.
- **At the start** a city has none.
- **Looks**: flat wagons with racks of panes, and racks in the terminal's yard from 50 t.

## Hydrogen

Rocket fuel (docs/rockets.md, Fuel), and for the fuel cells on a base. Made like steel (`GOODS.hydrogen`):

- **Made** by every city's industry: 24 t a real day for each 1,000 (`perInd`), until the city holds 25 t (50 t with a
  container terminal).
- **Used** by launches past Earth orbit, for what they carry; and packed on a lander, 100 kg at most.
- **At the start** (Dec 23) every city with a spaceport is topped up to 12 t, once, and a city's first spaceport brings
  the same (`PlayerRecord.fuelled`).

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
One made by industry (`perInd`) is made in `market.ts` and shown in `PlayerStats.made`. The fly-home dialog reads helium
3's figures and needs the new good's too.
