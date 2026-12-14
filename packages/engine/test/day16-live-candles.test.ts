import { describe, expect, it } from "vitest";
import { LiveMarket } from "../src/live-market";
import type { Scenario } from "../src/scenario";
import { validateScenario } from "../src/scenario";
import { createStandardBots } from "../src/standard-bots";
import policyCall from "../scenarios/range-before-policy-call.json";

const TICK = 100;

const newMarket = (): LiveMarket => {
  const result = validateScenario(policyCall);
  if (!result.ok) throw new Error("The sample scenario should be valid");
  const scenario: Scenario = result.scenario;
  return new LiveMarket({
    scenario,
    createBots: createStandardBots,
    tickSize: TICK,
  });
};

const stepTimes = (market: LiveMarket, count: number): void => {
  for (let i = 0; i < count; i++) market.step();
};

const totalVolume = (market: LiveMarket): number =>
  market.orderBook.tape().reduce((sum, trade) => sum + trade.quantity, 0);

describe("LiveMarket: candles", () => {
  it("has no candles before the first tick", () => {
    expect(newMarket().candles(5)).toEqual([]);
  });

  it("builds candles from the trades so far, up to the tick the market has reached", () => {
    const market = newMarket();
    stepTimes(market, 12);
    const candles = market.candles(5);

    expect(candles.length > 0).toBe(true);
    expect(candles[candles.length - 1].index).toBe(2);
    expect(candles[candles.length - 1].endTick).toBe(14);
  });

  it("accounts for every share traded so far, whatever the candle length", () => {
    const market = newMarket();
    stepTimes(market, 30);

    for (const period of [1, 5, 15]) {
      const candles = market.candles(period);
      expect(candles.reduce((sum, candle) => sum + candle.volume, 0)).toBe(
        totalVolume(market),
      );
    }
  });

  it("makes fewer, longer candles from the same trades when the period grows", () => {
    const market = newMarket();
    stepTimes(market, 40);

    expect(market.candles(1).length > market.candles(5).length).toBe(true);
    expect(market.candles(5).length > market.candles(15).length).toBe(true);
  });

  it("lets the newest candle grow while its period is still open", () => {
    const market = newMarket();
    stepTimes(market, 5);
    const volumes: number[] = [];
    for (let i = 0; i < 5; i++) {
      market.step();
      const candles = market.candles(5);
      volumes.push(candles[candles.length - 1].volume);
    }

    expect(
      volumes.every((volume, i) => i === 0 || volume >= volumes[i - 1]),
    ).toBe(true);
  });

  it("keeps the low, open, close and high in order in every candle", () => {
    const market = newMarket();
    stepTimes(market, 41);

    for (const candle of market.candles(5)) {
      expect(candle.low <= Math.min(candle.open, candle.close)).toBe(true);
      expect(candle.high >= Math.max(candle.open, candle.close)).toBe(true);
    }
  });

  it("repeats the same candles from the same seed, and clears them on reset", () => {
    const first = newMarket();
    stepTimes(first, 41);
    const second = newMarket();
    stepTimes(second, 41);

    expect(second.candles(5)).toEqual(first.candles(5));
    first.reset();
    expect(first.candles(5)).toEqual([]);
  });
});
