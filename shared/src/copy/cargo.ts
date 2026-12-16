export const cargo = {
  ships: {
    ContainerShip: {
      kind: 'Container ship',
      unit: 'containers',
      goods: {
        electronics: 'electronics',
        clothing: 'clothing',
        furniture: 'furniture',
        toys: 'toys',
        machineParts: 'machine parts',
        householdGoods: 'household goods',
      },
    },
    BulkCarrier: {
      kind: 'Bulk carrier',
      unit: 'tonnes',
      goods: {
        grain: 'grain',
        ironOre: 'iron ore',
        coal: 'coal',
        timber: 'timber',
        fertiliser: 'fertiliser',
      },
    },
    Tanker: {
      kind: 'Tanker',
      unit: 'tonnes',
      goods: {
        crudeOil: 'crude oil',
        diesel: 'diesel',
        liquefiedGas: 'liquefied gas',
      },
    },
    CarCarrier: {
      kind: 'Car carrier',
      unit: 'cars',
      goods: {
        newCars: 'new cars',
      },
    },
    ReeferShip: {
      kind: 'Reefer ship',
      unit: 'tonnes',
      goods: {
        bananas: 'bananas',
        frozenFish: 'frozen fish',
        fruit: 'fruit',
      },
    },
  },
  flightLoad: {
    mail: 'mail',
    medicine: 'medicine',
    flowers: 'flowers',
    electronics: 'electronics',
    freshFish: 'fresh fish',
    luggage: 'luggage',
  },
};
