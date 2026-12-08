import type { Bot } from "./bot";
import { createNoiseTraders, MarketMaker } from "./bots";
import { createRetailTraders, MeanReverter, TrendFollower } from "./strategies";

export function createStandardBots(): Bot[] {
  return [
    new MarketMaker("maker"),
    ...createNoiseTraders(10),
    ...createRetailTraders(8),
    new TrendFollower("trend-1"),
    new MeanReverter("revert-1"),
  ];
}
