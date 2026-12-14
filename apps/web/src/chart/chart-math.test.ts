import { describe, expect, it } from "vitest";
import type { Candle } from "@arena/engine";
import {
  candleAtTick,
  candleBodyWidth,
  candleDirection,
  linearScale,
  niceTicks,
  paddedPriceDomain,
  periodLabel,
  round2,
  tickAtX,
  timeAxisTicks,
} from "./chart-math";

const candle = (
  index: number,
  open: number,
  high: number,
  low: number,
  close: number,
): Candle => ({
  index,
  startTick: index * 5,
  endTick: index * 5 + 4,
  open,
  high,
  low,
  close,
  volume: 10,
  trades: 3,
  vwap: (open + close) / 2,
});

describe("linearScale()", () => {
  it("maps a range of values onto a range of positions, including upside-down ones", () => {
    const up = linearScale([0, 10], [0, 100]);
    const flipped = linearScale([100, 200], [300, 100]);

    expect(up(0)).toBe(0);
    expect(up(5)).toBe(50);
    expect(up(10)).toBe(100);
    expect(flipped(100)).toBe(300);
    expect(flipped(150)).toBe(200);
    expect(flipped(200)).toBe(100);
  });

  it("puts everything in the middle when the domain has no width", () => {
    expect(linearScale([5, 5], [0, 100])(5)).toBe(50);
  });
});

describe("paddedPriceDomain()", () => {
  it("covers every high and low, with a little breathing room", () => {
    const [low, high] = paddedPriceDomain(
      [candle(0, 100, 110, 90, 105), candle(1, 105, 120, 100, 115)],
      [],
      0.1,
    );

    expect(low).toBeCloseTo(87, 6);
    expect(high).toBeCloseTo(123, 6);
  });

  it("also covers extra values such as a fair-value line", () => {
    const [low, high] = paddedPriceDomain(
      [candle(0, 100, 110, 90, 105)],
      [150, 60],
      0,
    );

    expect([low, high]).toEqual([60, 150]);
  });

  it("copes with no data and with a price that never moves", () => {
    expect(paddedPriceDomain([])).toEqual([0, 1]);
    const [low, high] = paddedPriceDomain([candle(0, 100, 100, 100, 100)]);
    expect(low < 100 && high > 100).toBe(true);
  });
});

describe("niceTicks()", () => {
  it("picks round numbers inside the range", () => {
    expect(niceTicks([22000, 22900], 5)).toEqual([
      22000, 22200, 22400, 22600, 22800,
    ]);
    expect(niceTicks([0, 1], 5)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });

  it("uses a step of 1, 2, 5 or 10 times a power of ten", () => {
    const ticks = niceTicks([2240000, 2262000], 5);
    const step = ticks[1] - ticks[0];

    expect([5000, 10000, 20000, 50000].includes(step)).toBe(true);
    expect(ticks.every((tick) => tick >= 2240000 && tick <= 2262000)).toBe(
      true,
    );
  });

  it("gives back just the bottom value when there is no range", () => {
    expect(niceTicks([5, 5])).toEqual([5]);
  });
});

describe("timeAxisTicks()", () => {
  it("labels the open and the close, with whole steps between", () => {
    expect(timeAxisTicks(375)).toEqual([0, 60, 120, 180, 240, 300, 375]);
    expect(timeAxisTicks(19)).toEqual([0, 5, 10, 15, 19]);
    expect(timeAxisTicks(40)).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40]);
  });
});

describe("hover helpers", () => {
  it("turns a mouse position into a tick, clamped to the session", () => {
    expect(tickAtX(14, 14, 800, 400)).toBe(0);
    expect(tickAtX(414, 14, 800, 400)).toBe(200);
    expect(tickAtX(5, 14, 800, 400)).toBe(0);
    expect(tickAtX(900, 14, 800, 400)).toBe(400);
  });

  it("finds the candle a tick belongs to", () => {
    const candles = [
      candle(0, 1, 2, 0, 1),
      candle(1, 1, 2, 0, 1),
      candle(2, 1, 2, 0, 1),
    ];

    expect(candleAtTick(candles, 0, 5)?.index).toBe(0);
    expect(candleAtTick(candles, 4.9, 5)?.index).toBe(0);
    expect(candleAtTick(candles, 5, 5)?.index).toBe(1);
    expect(candleAtTick(candles, 12, 5)?.index).toBe(2);
    expect(candleAtTick(candles, 40, 5)).toBeUndefined();
  });
});

describe("small helpers", () => {
  it("sizes candle bodies to the space they have, never thinner than one unit", () => {
    expect(candleBodyWidth(750, 375, 5)).toBeCloseTo(6.8, 6);
    expect(candleBodyWidth(750, 375, 1)).toBe(1.36);
    expect(candleBodyWidth(100, 5000, 1)).toBe(1);
  });

  it("calls a candle up when it closes at or above its open", () => {
    expect(candleDirection(candle(0, 100, 110, 90, 105))).toBe("up");
    expect(candleDirection(candle(0, 100, 110, 90, 100))).toBe("up");
    expect(candleDirection(candle(0, 100, 110, 90, 95))).toBe("down");
  });

  it("names a candle length in minutes or seconds", () => {
    expect(periodLabel(5, 60)).toBe("5m");
    expect(periodLabel(1, 60)).toBe("1m");
    expect(periodLabel(5, 6)).toBe("30s");
    expect(periodLabel(10, 6)).toBe("1m");
  });

  it("rounds to two decimals", () => {
    expect(round2(1.23456)).toBe(1.23);
    expect(round2(10)).toBe(10);
  });
});
