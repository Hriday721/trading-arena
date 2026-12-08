import { describe, expect, it } from "vitest";
import type { MarketSnapshot } from "@arena/engine";
import {
  collectNews,
  latestTwoPrices,
  priceDirection,
  progressPercent,
  sessionStatus,
} from "./market-view";

const snapshot = (overrides: Partial<MarketSnapshot> = {}): MarketSnapshot => ({
  tick: 0,
  lastTick: 375,
  finished: false,
  fairValue: 2252500,
  lastPrice: 2252500,
  bestBid: 2252000,
  bestAsk: 2253000,
  midPrice: 2252500,
  spread: 1000,
  tradesThisTick: 0,
  totalTrades: 0,
  news: [],
  ...overrides,
});

describe("priceDirection()", () => {
  it("says up, down or flat by comparing two prices", () => {
    expect(priceDirection(100, 105)).toBe("up");
    expect(priceDirection(105, 100)).toBe("down");
    expect(priceDirection(100, 100)).toBe("flat");
  });

  it("stays flat when there is nothing to compare yet", () => {
    expect(priceDirection(undefined, 100)).toBe("flat");
    expect(priceDirection(100, undefined)).toBe("flat");
    expect(priceDirection(undefined, undefined)).toBe("flat");
  });
});

describe("progressPercent()", () => {
  it("is zero before the session starts", () => {
    expect(progressPercent(undefined)).toBe(0);
  });

  it("grows with the tick and reaches exactly 100 on the last tick", () => {
    expect(progressPercent(snapshot({ tick: 0 }))).toBeCloseTo(100 / 376, 6);
    expect(progressPercent(snapshot({ tick: 187 }))).toBeCloseTo(50, 6);
    expect(progressPercent(snapshot({ tick: 375, finished: true }))).toBe(100);
  });
});

describe("sessionStatus()", () => {
  it("tells ready, running, paused and finished apart", () => {
    expect(sessionStatus(undefined, false)).toBe("ready");
    expect(sessionStatus(snapshot(), true)).toBe("running");
    expect(sessionStatus(snapshot(), false)).toBe("paused");
    expect(sessionStatus(snapshot({ finished: true }), false)).toBe("finished");
    expect(sessionStatus(snapshot({ finished: true }), true)).toBe("finished");
  });
});

describe("collectNews()", () => {
  it("gathers every headline in order, with the tick it appeared on", () => {
    const history = [
      snapshot({ tick: 0 }),
      snapshot({
        tick: 1,
        news: [{ tick: 1, headline: "First", shock: -0.01 }],
      }),
      snapshot({ tick: 2 }),
      snapshot({
        tick: 3,
        news: [
          { tick: 3, headline: "Second", shock: 0.01 },
          { tick: 3, headline: "Third", shock: 0.0 },
        ],
      }),
    ];

    expect(collectNews(history)).toEqual([
      { tick: 1, headline: "First" },
      { tick: 3, headline: "Second" },
      { tick: 3, headline: "Third" },
    ]);
    expect(collectNews([])).toEqual([]);
  });
});

describe("latestTwoPrices()", () => {
  it("returns the previous and the current last price", () => {
    const history = [
      snapshot({ lastPrice: 100 }),
      snapshot({ lastPrice: 110 }),
      snapshot({ lastPrice: 105 }),
    ];

    expect(latestTwoPrices(history)).toEqual([110, 105]);
  });

  it("copes with a short history", () => {
    expect(latestTwoPrices([])).toEqual([undefined, undefined]);
    expect(latestTwoPrices([snapshot({ lastPrice: 100 })])).toEqual([
      undefined,
      100,
    ]);
  });
});
