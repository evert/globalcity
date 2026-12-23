// The goods (goods.ts): one table, the base's supplies among them; and manifests saved before they were.
import { describe, it, expect } from 'vitest';
import {
  CARGO_IDS,
  GOODS,
  MARKET_GOOD_IDS,
  SPACE_GOOD_IDS,
  SUPPLY_IDS,
  NO_STOCKS,
  isMarketGood,
  isSupplyId,
  manifestFromUnits,
  manifestTonnes,
  stacksOf,
} from '../src/index.ts';

describe('the goods', () => {
  it('have the base’s supplies among them: water, oxygen and food free on the Earth, hydrogen made there', () => {
    expect(SUPPLY_IDS).toEqual(['water', 'oxygen', 'food', 'hydrogen']);
    expect(SUPPLY_IDS.filter((id) => GOODS[id].free)).toEqual(['water', 'oxygen', 'food']);
    expect(MARKET_GOOD_IDS).toEqual(['he3', 'steel', 'glass', 'hydrogen']);
    expect(SPACE_GOOD_IDS, 'the supplies first, as packed').toEqual(['water', 'oxygen', 'food', 'hydrogen', 'he3']);
    expect([isMarketGood('water'), isMarketGood('hydrogen'), isSupplyId('he3'), isSupplyId('food')]).toEqual([false, true, false, true]);
    // every supply is one of a base's stocks
    for (const id of SUPPLY_IDS) expect(NO_STOCKS).toHaveProperty(id);
    for (const id of SUPPLY_IDS) expect(CARGO_IDS).toContain(id);
  });

  it('weigh by the kg on a lander, the caps as before: 100 kg of each supply', () => {
    for (const id of SUPPLY_IDS) expect(GOODS[id].landerMax).toBe(100);
    expect(manifestTonnes({ water: 100, oxygen: 100, food: 100, hydrogen: 100, he3: 25 })).toBe(0.43);
  });

  it('a free good fills no container yard', () => {
    expect(stacksOf({ water: 1e6 })).toBe(0);
    expect(stacksOf({ hydrogen: GOODS.hydrogen.terminalMax })).toBeGreaterThan(0);
  });
});

describe('a manifest saved before supplies were goods (Dec 21)', () => {
  it('has them by the 100 kg unit: now in kg, the rest as it was', () => {
    expect(manifestFromUnits({ water: 1, oxygen: 1, food: 1, hydrogen: 1, solar: 19, cable: 20, he3: 7 })).toEqual({
      water: 100,
      oxygen: 100,
      food: 100,
      hydrogen: 100,
      solar: 19,
      cable: 20,
      he3: 7,
    });
    expect(manifestFromUnits({ habitat: 1 })).toEqual({ habitat: 1 });
    // what a lander weighs is the same either way
    expect(manifestTonnes(manifestFromUnits({ water: 1, food: 1, habitat: 1 }))).toBe(10.2);
  });
});
