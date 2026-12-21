# Goods market

Mayors sell goods to each other on the Earth. Helium 3 is the first good; `shared/src/goods.ts` lists them all.

- **Opening it**: click your own seaport or Grand Central. Tabs: Market, Network, In transit.
- **Who you see**: cities a train or ship can reach from yours, directly or through others (`server/src/goodsnet.ts`).
  Buyer and seller each need a Grand Central or seaport with power. Cities in between need only the track, or a seaport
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

## Adding a good

Add its id to `GoodId`, an entry to `GOODS`, and its name to `copy/market.ts` `goods`. Then give it a source and a use.
The fly-home dialog and the packing list's stock (`moonui.ts`) read helium 3's figures and need the new good's too.
