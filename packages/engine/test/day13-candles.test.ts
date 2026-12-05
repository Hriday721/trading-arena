import { describe, expect, it } from "vitest";
import { createNoiseTraders, MarketMaker } from "../src/bots";
import { runSimulation } from "../src/bot-runner";
import { buildCandles, closeToCloseReturns } from "../src/candles";
import { SeededRandom } from "../src/random";
import { validateScenario } from "../src/scenario";
import { ScenarioDriver } from "../src/scenario-driver";
import {
  autocorrelation,
  describeReturns,
  excessKurtosis,
  mean,
  skewness,
  standardDeviation,
} from "../src/statistics";
import type { Trade } from "../src/types";
import policyCall from "../scenarios/range-before-policy-call.json";

const trade = (
  sequence: number,
  timestamp: number,
  price: number,
  quantity: number,
): Trade => ({
  sequence,
  aggressor: "buy",
  buyOrderId: `b${sequence}`,
  sellOrderId: `s${sequence}`,
  price,
  quantity,
  timestamp,
});

const normals = (seed: number, count: number, scale = 1): number[] => {
  const random = new SeededRandom(seed);
  return Array.from({ length: count }, () => random.normal(0, scale));
};

describe("buildCandles()", () => {
  it("groups trades into candles with open, high, low, close, volume and average price", () => {
    const candles = buildCandles(
      [
        trade(1, 0, 100, 5),
        trade(2, 1, 105, 3),
        trade(3, 2, 98, 2),
        trade(4, 5, 101, 4),
        trade(5, 6, 103, 6),
      ],
      { periodTicks: 5 },
    );

    expect(candles).toHaveLength(2);
    expect(candles[0]).toMatchObject({
      index: 0,
      startTick: 0,
      endTick: 4,
      open: 100,
      high: 105,
      low: 98,
      close: 98,
      volume: 10,
      trades: 3,
    });
    expect(candles[0].vwap).toBeCloseTo(101.1, 6);
    expect(candles[1]).toMatchObject({
      index: 1,
      startTick: 5,
      endTick: 9,
      open: 101,
      high: 103,
      low: 101,
      close: 103,
      volume: 10,
      trades: 2,
    });
    expect(candles[1].vwap).toBeCloseTo(102.2, 6);
  });

  it("takes the open and close from the order trades happened in, not the order they were given", () => {
    const shuffled = [
      trade(3, 2, 98, 2),
      trade(1, 0, 100, 5),
      trade(2, 1, 105, 3),
    ];
    const [candle] = buildCandles(shuffled, { periodTicks: 5 });

    expect(candle.open).toBe(100);
    expect(candle.close).toBe(98);
  });

  it("fills quiet periods with a flat candle at the previous close, up to the last tick", () => {
    const candles = buildCandles([trade(1, 0, 100, 5), trade(2, 12, 110, 4)], {
      periodTicks: 5,
      lastTick: 24,
    });

    expect(candles.map((c) => c.index)).toEqual([0, 1, 2, 3, 4]);
    expect(candles[1]).toEqual({
      index: 1,
      startTick: 5,
      endTick: 9,
      open: 100,
      high: 100,
      low: 100,
      close: 100,
      volume: 0,
      trades: 0,
      vwap: undefined,
    });
    expect(candles[2].open).toBe(110);
    expect([candles[3].close, candles[4].close]).toEqual([110, 110]);
  });

  it("starts at the first period that has a trade, keeping the true period numbers", () => {
    const candles = buildCandles([trade(1, 7, 100, 5)], { periodTicks: 5 });

    expect(candles).toHaveLength(1);
    expect(candles[0]).toMatchObject({ index: 1, startTick: 5, endTick: 9 });
  });

  it("returns no candles when there are no trades, and rejects a bad period", () => {
    expect(buildCandles([], { periodTicks: 5 })).toEqual([]);
    expect(() =>
      buildCandles([trade(1, 0, 100, 1)], { periodTicks: 0 }),
    ).toThrow();
    expect(() =>
      buildCandles([trade(1, 0, 100, 1)], { periodTicks: 2.5 }),
    ).toThrow();
  });

  it("never cuts off trades that come after the lastTick you gave", () => {
    const candles = buildCandles([trade(1, 0, 100, 1), trade(2, 20, 101, 1)], {
      periodTicks: 5,
      lastTick: 4,
    });

    expect(candles).toHaveLength(5);
    expect(candles[4].close).toBe(101);
  });
});

describe("closeToCloseReturns()", () => {
  it("measures the log change from each candle's close to the next", () => {
    const candles = buildCandles(
      [trade(1, 0, 100, 1), trade(2, 5, 110, 1), trade(3, 10, 99, 1)],
      { periodTicks: 5 },
    );
    const returns = closeToCloseReturns(candles);

    expect(returns).toHaveLength(2);
    expect(returns[0]).toBeCloseTo(Math.log(1.1), 10);
    expect(returns[1]).toBeCloseTo(Math.log(0.9), 10);
  });

  it("gives zero return across a quiet period", () => {
    const candles = buildCandles([trade(1, 0, 100, 1), trade(2, 10, 100, 1)], {
      periodTicks: 5,
    });

    expect(closeToCloseReturns(candles)).toEqual([0, 0]);
  });
});

describe("Candles from a simulated market", () => {
  const run = () => {
    const result = runSimulation(
      new ScenarioDriver(
        (() => {
          const checked = validateScenario(policyCall);
          if (!checked.ok)
            throw new Error("The sample scenario should be valid");
          return checked.scenario;
        })(),
      ),
      [new MarketMaker("maker"), ...createNoiseTraders(10)],
      { tickSize: 100 },
    );
    return {
      tape: result.book.tape(),
      candles: buildCandles(result.book.tape(), {
        periodTicks: 5,
        lastTick: 40,
      }),
    };
  };

  it("keeps the low, open, close and high in a sensible order in every candle", () => {
    const { candles } = run();

    for (const candle of candles) {
      expect(candle.low <= Math.min(candle.open, candle.close)).toBe(true);
      expect(candle.high >= Math.max(candle.open, candle.close)).toBe(true);
      expect(candle.low <= candle.high).toBe(true);
    }
  });

  it("accounts for every share and every trade exactly once", () => {
    const { tape, candles } = run();

    expect(candles.reduce((sum, c) => sum + c.volume, 0)).toBe(
      tape.reduce((sum, t) => sum + t.quantity, 0),
    );
    expect(candles.reduce((sum, c) => sum + c.trades, 0)).toBe(tape.length);
  });

  it("covers the whole scenario, nine candles of five ticks", () => {
    const { candles } = run();

    expect(candles).toHaveLength(9);
    expect(candles[0].startTick).toBe(0);
    expect(candles[8].endTick).toBe(44);
  });
});

describe("Statistics", () => {
  it("finds the mean and the spread", () => {
    expect(mean([2, 4, 4, 4, 5, 5, 7, 9])).toBe(5);
    expect(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
    expect(() => mean([])).toThrow();
  });

  it("measures lopsidedness (skewness)", () => {
    expect(skewness([1, 2, 3, 4, 5])).toBeCloseTo(0, 10);
    expect(skewness([1, 1, 1, 1, 10]) > 1).toBe(true);
    expect(Number.isNaN(skewness([3, 3, 3]))).toBe(true);
  });

  it("measures fat tails (excess kurtosis): about zero for a bell curve, large when big moves are common", () => {
    const bell = normals(9, 50000);
    const wild = normals(10, 50000).map((value, i) =>
      i % 20 === 0 ? value * 5 : value,
    );

    expect(Math.abs(excessKurtosis(bell)) < 0.1).toBe(true);
    expect(excessKurtosis(wild) > 5).toBe(true);
  });

  it("measures how much a series echoes itself (autocorrelation)", () => {
    const alternating = Array.from({ length: 100 }, (_, i) =>
      i % 2 === 0 ? 1 : -1,
    );

    expect(autocorrelation(alternating, 1) < -0.9).toBe(true);
    expect(autocorrelation(alternating, 2) > 0.9).toBe(true);
    expect(Math.abs(autocorrelation(normals(3, 20000), 1)) < 0.03).toBe(true);
    expect(Number.isNaN(autocorrelation([5, 5, 5, 5, 5], 1))).toBe(true);
    expect(() => autocorrelation([1, 2, 3, 4], 0)).toThrow();
    expect(() => autocorrelation([1, 2], 3)).toThrow();
  });

  it("spots volatility clustering: calm and wild stretches make the size of moves predictable, not their direction", () => {
    const signs = new SeededRandom(5);
    const returns: number[] = [];
    for (let block = 0; block < 40; block++) {
      const size = block % 2 === 0 ? 0.001 : 0.01;
      for (let i = 0; i < 50; i++)
        returns.push(signs.chance(0.5) ? size : -size);
    }
    const report = describeReturns(returns);

    expect(Math.abs(report.returnAutocorrelation) < 0.1).toBe(true);
    expect(
      report.absoluteReturnAutocorrelation.every((value) => value > 0.5),
    ).toBe(true);
  });

  it("builds a full report of a return series, and needs enough data", () => {
    const report = describeReturns(normals(8, 5000, 0.01));

    expect(report.count).toBe(5000);
    expect(Math.abs(report.standardDeviation - 0.01) < 0.0005).toBe(true);
    expect(report.absoluteReturnAutocorrelation).toHaveLength(5);
    expect(() => describeReturns([0.1, 0.2, 0.3])).toThrow();
  });
});
