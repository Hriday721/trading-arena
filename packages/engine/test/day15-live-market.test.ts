import { describe, expect, it } from "vitest";
import { LiveMarket } from "../src/live-market";
import type { MarketSnapshot } from "../src/live-market";
import type { Scenario } from "../src/scenario";
import { validateScenario } from "../src/scenario";
import { createStandardBots } from "../src/standard-bots";
import policyCall from "../scenarios/range-before-policy-call.json";

const TICK = 100;

const policyScenario = (): Scenario => {
  const result = validateScenario(policyCall);
  if (!result.ok) throw new Error("The sample scenario should be valid");
  return result.scenario;
};

const newMarket = (): LiveMarket =>
  new LiveMarket({
    scenario: policyScenario(),
    createBots: createStandardBots,
    tickSize: TICK,
  });

const runToTheEnd = (market: LiveMarket): MarketSnapshot[] => {
  const seen: MarketSnapshot[] = [];
  for (let next = market.step(); next; next = market.step()) seen.push(next);
  return seen;
};

describe("LiveMarket: stepping through a session", () => {
  it("starts with nothing to show, and is not finished", () => {
    const market = newMarket();

    expect(market.snapshot()).toBeUndefined();
    expect(market.history()).toHaveLength(0);
    expect(market.finished).toBe(false);
    expect(market.lastTick).toBe(40);
  });

  it("moves forward one tick per step, and keeps every snapshot", () => {
    const market = newMarket();
    const first = market.step() as MarketSnapshot;
    const second = market.step() as MarketSnapshot;

    expect([first.tick, second.tick]).toEqual([0, 1]);
    expect(market.snapshot()).toBe(second);
    expect(market.history()).toHaveLength(2);
    expect(first.finished).toBe(false);
  });

  it("finishes after the last tick, and then refuses to step", () => {
    const market = newMarket();
    const seen = runToTheEnd(market);

    expect(seen).toHaveLength(41);
    expect(seen[40].tick).toBe(40);
    expect(seen[40].finished).toBe(true);
    expect(seen.slice(0, 40).every((s) => !s.finished)).toBe(true);
    expect(market.finished).toBe(true);
    expect(market.step()).toBeUndefined();
    expect(market.history()).toHaveLength(41);
  });

  it("carries the scenario's fair value and its news on the right ticks", () => {
    const seen = runToTheEnd(newMarket());

    expect(
      seen.every((s) => Number.isFinite(s.fairValue) && s.fairValue > 0),
    ).toBe(true);
    expect(seen[30].news.map((n) => n.headline)).toEqual([
      "Central bank holds rates but signals a cautious stance",
    ]);
    expect(seen.filter((s) => s.news.length > 0)).toHaveLength(1);
  });

  it("adds up the trades: the running total equals the sum of each tick's trades", () => {
    const seen = runToTheEnd(newMarket());
    let sum = 0;
    for (const snapshot of seen) {
      sum += snapshot.tradesThisTick;
      expect(snapshot.totalTrades).toBe(sum);
    }
  });

  it("shows a two-sided market with a price from the start, tracking the fair value closely", () => {
    const seen = runToTheEnd(newMarket());

    for (const snapshot of seen) {
      expect(
        snapshot.bestBid !== undefined && snapshot.bestAsk !== undefined,
      ).toBe(true);
      expect((snapshot.bestBid as number) < (snapshot.bestAsk as number)).toBe(
        true,
      );
    }
    for (const snapshot of seen.slice(20)) {
      expect(snapshot.lastPrice !== undefined).toBe(true);
      expect(
        Math.abs((snapshot.lastPrice as number) - snapshot.fairValue) <
          snapshot.fairValue * 0.01,
      ).toBe(true);
    }
  });
});

describe("LiveMarket: starting again", () => {
  it("goes back to the start, with an empty history", () => {
    const market = newMarket();
    runToTheEnd(market);
    market.reset();

    expect(market.snapshot()).toBeUndefined();
    expect(market.history()).toHaveLength(0);
    expect(market.finished).toBe(false);
    expect((market.step() as MarketSnapshot).tick).toBe(0);
  });

  it("repeats the identical session from the same seed", () => {
    const market = newMarket();
    const first = runToTheEnd(market);
    market.reset();
    const second = runToTheEnd(market);

    expect(second).toEqual(first);
  });

  it("gives the same session to a second market with the same seed", () => {
    expect(runToTheEnd(newMarket())).toEqual(runToTheEnd(newMarket()));
  });

  it("plays a different session when you reset with a new seed", () => {
    const market = newMarket();
    const original = runToTheEnd(market);
    market.reset("another-seed");
    const other = runToTheEnd(market);

    expect(market.seed).toBe("another-seed");
    expect(other[10].fairValue).not.toBe(original[10].fairValue);
  });

  it("refuses an invalid scenario", () => {
    const broken = { ...policyScenario(), ticks: 0 };

    expect(
      () =>
        new LiveMarket({
          scenario: broken,
          createBots: createStandardBots,
          tickSize: TICK,
        }),
    ).toThrow();
  });
});

describe("createStandardBots()", () => {
  it("builds a maker, a noise crowd, retail traders and two strategy bots, all with different ids", () => {
    const bots = createStandardBots();
    const ids = bots.map((bot) => bot.id);

    expect(bots).toHaveLength(21);
    expect(new Set(ids).size).toBe(21);
    expect(ids[0]).toBe("maker");
  });

  it("builds fresh bots every time, because bots remember things", () => {
    const first = createStandardBots();
    const second = createStandardBots();

    expect(first[0] === second[0]).toBe(false);
    expect(first[15] === second[15]).toBe(false);
  });
});
