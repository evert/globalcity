// Farms (docs/farms.md): a plot of the map played apart from the cities.
import { n } from './format.ts';

export const farm = {
  crops: { wheat: 'Wheat', canola: 'Canola', corn: 'Corn', soy: 'Soybeans', potato: 'Potatoes', clover: 'Clover', rest: 'Rest' },
  buildings: { home: 'Farm', silo: 'Silo', pump: 'Pump', cowbarn: 'Cow barn' },
  // the farmer's toolbar
  tools: {
    select: 'Select',
    field: 'Field',
    pasture: 'Pasture',
    unfield: 'Remove field',
    track: 'Dirt track',
    road: 'Road',
    bulldozer: 'Bulldozer',
    silo: 'Silo',
    cowbarn: 'Cow barn',
    pump: 'Pump',
    lot: 'Buy land',
  },
  // what opens later, and what it needs
  steps: {
    view: (name: string) => `${name} view`,
    harvest: 'First harvest',
    sold: (cost: number) => `$${cost >= 1e6 ? `${cost / 1e6}M` : `${n(cost / 1000)}k`} sold`,
    needs: (what: string, needs: string) => `${what}: ${needs}`,
    lock: (needs: string) => `🔒 ${needs}`,
  },
  // the first visit: a city or a farm
  start: {
    city: 'Build a city',
    farm: 'Start a farm',
    pick: 'Pick a place for your farm',
    here: 'Start a farm here',
    zoomIn: 'Double-click the map to zoom in, then press "Start a farm here" in the top bar.',
    found: 'Found a free plot. Press "Start a farm here" in the top bar.',
    foundYou: 'Found you! Press "Start a farm here" in the top bar.',
  },
  // the farm's bar and buttons
  bar: {
    market: 'Market',
    tractors: 'Tractors',
    cows: 'Cows',
    years: 'Years',
    leave: 'Give up farm',
    myFarm: 'My farm',
    myCity: 'My city',
    start: 'Start a farm',
  },
  views: { farm: 'Farm', ground: 'Ground', water: 'Water', food: 'Nutrients', pests: 'Pests' },
  // a field's panel
  field: {
    name: (letter: string) => `Field ${letter}`,
    tiles: (tiles: number, ha: string) => `${n(tiles)} tiles, ${ha} ha`,
    plan: 'Plan',
    add: 'Add a year',
    drop: 'Remove year',
    growth: 'Growth',
    health: 'Health',
    water: 'Water',
    food: 'Nutrients',
    cut: 'Harvest now',
    sownIn: (month: string) => `Sown in ${month}`,
    log: 'Past years',
    perHa: (t: string) => `${t} t/ha`,
    seed: (cost: string) => `${cost}/ha`,
  },
  // the market
  market: {
    stored: (now: string, room: string) => `Stored: ${now} of ${room} t`,
    perTonne: (price: string) => `${price}/t`,
    sell: (t: string) => `Sell ${t} t`,
    auto: 'Sell at harvest',
  },
  // the herd
  cows: {
    count: (now: string, room: string) => `${now} of ${room} cows`,
    fed: 'Fed',
    milk: 'Milk',
    clover: 'Clover',
    day: (t: string) => `${t} t/day`,
    tonnes: (t: string) => `${t} t`,
    buy: (k: number, cost: string) => `Buy ${k}, ${cost}`,
    sell: (k: number, cost: string) => `Sell ${k}, ${cost}`,
  },
  pasture: { name: (letter: string) => `Pasture ${letter}`, grass: 'Grass' },
  tractors: { count: (k: number) => `${k} ${k === 1 ? 'tractor' : 'tractors'}`, buy: (cost: string) => `Buy a tractor, ${cost}` },
  // the news on the farm's bar
  news: { frost: 'Frost', hail: 'Hail' },
  /** a farmer's name till they choose one */
  farmer: (code: string) => `Farmer-${code}`,
  // on the map, and what Query says of a farm's land
  label: (name: string) => `${name}’s farm`,
  tileNames: { soil: 'Ploughed field', stubble: 'Stubble', track: 'Dirt track', pasture: 'Pasture' },
  // a city buying a farm out
  offer: {
    make: 'Offer to buy',
    amount: 'Offer ($)',
    send: 'Send offer',
    withdraw: 'Withdraw offer',
    yours: (cost: string) => `Your offer: ${cost}`,
    from: (city: string, cost: string) => `${city} offers ${cost} for your farm`,
    accept: 'Accept',
    refuse: 'Refuse',
    sure: 'Sell your farm?',
  },
  // toasts
  told: {
    offered: (city: string, cost: string) => `${city} offers ${cost} for your farm.`,
    refused: (farmer: string) => `${farmer} refused your offer.`,
    sold: (city: string, cost: string) => `You sold your farm to ${city} for ${cost}.`,
    bought: (farmer: string, cost: string) => `You bought ${farmer}’s farm for ${cost}.`,
    opened: (names: string[]) => `New on your farm: ${names.join(', ')}.`,
    released: 'Your farm was released while you were away.',
  },
  // refused
  cant: {
    notHere: 'Not here.',
    money: 'Not enough money.',
    already: 'You already have a farm.',
    noFarm: 'You have no farm.',
    taken: 'That land is taken.',
    noLand: 'Not enough land for a farm here.',
    cold: 'Too cold to farm here.',
    dry: 'Too dry to farm here.',
    farmLand: 'That land is a farm.',
    lot: 'You can’t buy that land.',
    adjacent: 'Your city must border the farm.',
    least: (cost: string) => `Offer at least ${cost}.`,
    funds: 'The city can’t pay that now.',
    gone: 'That offer is gone.',
    full: 'That’s the most you can have.',
    locked: 'Not open yet.',
  },
  giveUp: { ask: 'Give up your farm?', yes: 'Give up', no: 'Keep it' },
};
