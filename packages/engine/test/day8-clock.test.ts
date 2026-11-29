import { describe, expect, it } from "vitest";
import { runSession, SimulationClock } from "../src/clock";
import { NSE_EQUITY_CONFIG } from "../src/config";
import {
  formatMoney,
  NSE_EQUITY_PROFILE,
  toBookConfig,
} from "../src/market-profile";
import { OrderBook } from "../src/order-book";
import type { LimitOrder } from "../src/types";
import { limit } from "./helpers";

describe("MarketProfile for NSE", () => {
  it("holds the NSE equity settings", () => {
    expect(NSE_EQUITY_PROFILE).toMatchObject({
      currency: "INR",
      currencySymbol: "₹",
      minorUnitsPerMajor: 100,
      tickSize: 5,
      lotSize: 1,
      openMinute: 555,
      closeMinute: 930,
    });
  });

  it("turns into a book config, and builds a book that enforces it", () => {
    const config = toBookConfig(NSE_EQUITY_PROFILE);
    const book = new OrderBook(config);

    expect(config).toEqual({ tickSize: 5, lotSize: 1 });
    expect(config).toEqual(NSE_EQUITY_CONFIG);
    expect(book.place(limit("b1", "buy", 10003, 5))).toMatchObject({
      ok: false,
      reason: "tick-size",
    });
    expect(book.place(limit("b2", "buy", 10005, 5)).ok).toBe(true);
    expect(book.recording().config).toEqual({ tickSize: 5, lotSize: 1 });
  });

  it("formats paise as rupees, with Indian digit grouping", () => {
    expect(formatMoney(NSE_EQUITY_PROFILE, 10005)).toBe("₹100.05");
    expect(formatMoney(NSE_EQUITY_PROFILE, 5)).toBe("₹0.05");
    expect(formatMoney(NSE_EQUITY_PROFILE, 10000000)).toBe("₹1,00,000.00");
    expect(formatMoney(NSE_EQUITY_PROFILE, 100000000000)).toBe(
      "₹1,00,00,00,000.00",
    );
  });

  it("rounds half-paise mid prices and shows losses with a minus sign", () => {
    expect(formatMoney(NSE_EQUITY_PROFILE, 9950.5)).toBe("₹99.51");
    expect(formatMoney(NSE_EQUITY_PROFILE, -2550)).toBe("-₹25.50");
  });
});

describe("SimulationClock", () => {
  it("maps tick 0 to 9:15 and the last tick to 15:30", () => {
    const clock = new SimulationClock(NSE_EQUITY_PROFILE);

    expect(clock.timeLabel(0)).toBe("09:15");
    expect(clock.timeLabel(clock.lastTick)).toBe("15:30");
    expect(clock.lastTick).toBe(375);
    expect(clock.totalTicks).toBe(376);
    expect(clock.timeLabel(60)).toBe("10:15");
  });

  it("works with other tick lengths, showing seconds when ticks are shorter than a minute", () => {
    const fiveMinutes = new SimulationClock(NSE_EQUITY_PROFILE, 300);
    expect(fiveMinutes.lastTick).toBe(75);
    expect(fiveMinutes.timeLabel(75)).toBe("15:30");

    const halfMinute = new SimulationClock(NSE_EQUITY_PROFILE, 30);
    expect(halfMinute.lastTick).toBe(750);
    expect(halfMinute.timeLabel(1)).toBe("09:15:30");
    expect(halfMinute.timeLabel(750)).toBe("15:30:00");
  });

  it("starts at tick 0, advances one tick at a time and stops at the close", () => {
    const clock = new SimulationClock(NSE_EQUITY_PROFILE, 300);

    expect(clock.tick).toBe(0);
    expect(clock.advance()).toBe(true);
    expect(clock.tick).toBe(1);
    expect(clock.timeLabel()).toBe("09:20");

    while (clock.advance()) {
      // keep going until the close
    }
    expect(clock.isLastTick()).toBe(true);
    expect(clock.tick).toBe(75);
    expect(clock.advance()).toBe(false);
    expect(clock.tick).toBe(75);

    clock.reset();
    expect(clock.tick).toBe(0);
  });

  it("refuses tick lengths that do not fit the session, and markets that close before they open", () => {
    expect(() => new SimulationClock(NSE_EQUITY_PROFILE, 0)).toThrow();
    expect(() => new SimulationClock(NSE_EQUITY_PROFILE, 2.5)).toThrow();
    expect(() => new SimulationClock(NSE_EQUITY_PROFILE, 7)).toThrow();
    expect(
      () => new SimulationClock({ ...NSE_EQUITY_PROFILE, closeMinute: 500 }),
    ).toThrow();
  });

  it("refuses to label a tick outside the session", () => {
    const clock = new SimulationClock(NSE_EQUITY_PROFILE);

    expect(() => clock.timeLabel(-1)).toThrow();
    expect(() => clock.timeLabel(376)).toThrow();
  });

  it("finds the tick for a clock time, or says there is none", () => {
    const clock = new SimulationClock(NSE_EQUITY_PROFILE);

    expect(clock.tickAt("09:15")).toBe(0);
    expect(clock.tickAt("10:30")).toBe(75);
    expect(clock.tickAt("15:30")).toBe(375);
    expect(clock.tickAt("09:14")).toBeUndefined();
    expect(clock.tickAt("15:31")).toBeUndefined();
    expect(clock.tickAt("nonsense")).toBeUndefined();
    expect(clock.tickAt("25:00")).toBeUndefined();

    const fiveMinutes = new SimulationClock(NSE_EQUITY_PROFILE, 300);
    expect(fiveMinutes.tickAt("09:17")).toBeUndefined();
    expect(fiveMinutes.tickAt("09:20")).toBe(1);
  });
});

describe("runSession()", () => {
  it("visits every tick once, in order, from the open to the close", () => {
    const clock = new SimulationClock(NSE_EQUITY_PROFILE);
    clock.advance();
    clock.advance();
    const seen: number[] = [];

    const ticksRun = runSession(clock, (tick) => seen.push(tick));

    expect(ticksRun).toBe(376);
    expect(seen).toHaveLength(376);
    expect(seen[0]).toBe(0);
    expect(seen[375]).toBe(375);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    expect(clock.timeLabel()).toBe("15:30");
  });

  it("gives orders their timestamps, so the book and the log follow the clock", () => {
    const threeMinutes = {
      ...NSE_EQUITY_PROFILE,
      closeMinute: NSE_EQUITY_PROFILE.openMinute + 3,
    };
    const clock = new SimulationClock(threeMinutes);
    const book = new OrderBook(toBookConfig(threeMinutes));
    const order = (
      id: string,
      side: "buy" | "sell",
      tick: number,
    ): LimitOrder => ({
      id,
      traderId: `trader-${id}`,
      side,
      type: "limit",
      price: 10000,
      quantity: 5,
      timestamp: tick,
    });

    runSession(clock, (tick) => {
      if (tick === 0) book.place(order("s1", "sell", tick));
      if (tick === 2) book.place(order("b1", "buy", tick));
    });

    expect(book.tape().map((t) => t.timestamp)).toEqual([2]);
    expect(
      book
        .recording()
        .events.map((e) =>
          e.event.type === "order-submitted" ? e.event.order.timestamp : -1,
        ),
    ).toEqual([0, 2]);
  });
});
