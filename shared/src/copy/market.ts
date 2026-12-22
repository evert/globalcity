// The goods market: opened from my seaport or Grand Central.
export const market = {
  title: 'Market',
  goods: { he3: 'Helium 3', steel: 'Steel' },
  tabs: { market: 'Market', network: 'Network', transit: 'In transit' },
  inStock: (amount: string) => `In stock: ${amount}`,
  // the offers
  buy: 'Buy',
  sell: 'Sell',
  offer: 'Offer for sale',
  cancel: 'Cancel',
  yourOffer: 'Your offer',
  noOffers: 'Nothing for sale',
  makes: (amount: string) => `Makes ${amount} a day`,
  per: (price: string, unit: string) => `${price} per ${unit}`,
  amountIn: (unit: string) => `Amount (${unit})`,
  pricePer: (unit: string) => `Price per ${unit} ($)`,
  // a launch's steel
  launchSteel: (needs: string, have: string) => `Steel: ${needs}, ${have} in stock`,
  launchNeedsSteel: (needs: string) => `A launch needs ${needs} of steel`,
  total: (cost: string) => `Total ${cost}`,
  travel: (time: string) => `${time} away`,
  // the network
  you: 'You',
  byRail: 'Rail',
  bySea: 'Sea',
  why: {
    noStation: 'You need a seaport or a Grand Central.',
    portPower: 'Your seaport has no power.',
    stationPower: 'Your Grand Central has no power.',
    terminalPower: 'Your container terminal has no power.',
    noRoutes: 'No ship route reaches another city.',
    noTrack: 'Your tracks don’t reach another city.',
    noStationThere: 'No city on your tracks has a Grand Central with power.',
  },
  // the container terminal's milestone, and the news of it
  milestone: { name: 'First trade', unlock: 'Trade goods with another city', chip: 'Trade', unlocksTerminal: 'Unlocks the Container Terminal' },
  terminalNews: 'You can build a Container Terminal now.',
  // shipments
  nothingInTransit: 'Nothing in transit',
  to: (city: string) => `To ${city}`,
  from: (city: string) => `From ${city}`,
  arrivesIn: (time: string) => `Arrives in ${time}`,
  train: 'Freight train',
  ship: 'Container ship',
  passengerTrain: 'Passenger train',
  carrying: (amount: string, good: string) => `Carrying ${amount} of ${good.toLowerCase()}`,
  // toasts
  bought: (amount: string, good: string, city: string) => `Bought ${amount} of ${good.toLowerCase()} from ${city}.`,
  sold: (city: string, amount: string, good: string, cost: string) => `${city} bought ${amount} of ${good.toLowerCase()} for ${cost}.`,
  arrived: (amount: string, good: string, city: string, fusion: boolean) =>
    `${amount} of ${good.toLowerCase()} arrived from ${city}.${fusion ? ' You can build a fusion plant now.' : ''}`,
  offered: (amount: string, good: string) => `${amount} of ${good.toLowerCase()} is for sale.`,
  // refused
  notInStock: 'You don’t have that much.',
  badAmount: 'Enter an amount.',
  badPrice: 'Enter a price.',
  tooManyOffers: (max: number) => `At most ${max} offers at a time.`,
  gone: 'That offer is gone.',
  onlyLeft: (amount: string) => `Only ${amount} left.`,
  noWay: 'No way to get it here.',
  noRoom: (amount: string) => `You only have room for ${amount}.`,
  noFunds: (cost: string) => `That costs ${cost}.`,
};
