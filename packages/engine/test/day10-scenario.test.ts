import { describe, expect, it } from "vitest";
import { NSE_EQUITY_CONFIG } from "../src/config";
import { OrderBook } from "../src/order-book";
import type { Scenario } from "../src/scenario";
import { parseScenarioJson, validateScenario } from "../src/scenario";
import {
  buildFairValuePath,
  roundToTick,
  ScenarioDriver,
} from "../src/scenario-driver";
import policyCall from "../scenarios/range-before-policy-call.json";

const mean = (values: number[]): number =>
  values.reduce((sum, v) => sum + v, 0) / values.length;
const standardDeviation = (values: number[]): number => {
  const average = mean(values);
  return Math.sqrt(
    values.reduce((sum, v) => sum + (v - average) ** 2, 0) / values.length,
  );
};
const logReturns = (prices: number[]): number[] =>
  prices.slice(1).map((price, i) => Math.log(price / prices[i]));

const baseScenario = (overrides: Partial<Scenario> = {}): Scenario => ({
  id: "test",
  title: "Test scenario",
  source: "authored",
  seed: "test-seed",
  instrument: { symbol: "TEST", startPrice: 1000000 },
  ticks: 100,
  tickSeconds: 60,
  phases: [{ startTick: 0, regime: "trend", drift: 0, volatility: 0.001 }],
  events: [],
  concepts: [],
  ...overrides,
});

const errorsOf = (input: unknown): string[] => {
  const result = validateScenario(input);
  return result.ok ? [] : result.errors;
};
const mentions = (errors: string[], text: string): boolean =>
  errors.some((e) => e.includes(text));

describe("Scenario file: validation", () => {
  it("accepts the sample scenario file", () => {
    const result = validateScenario(policyCall);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.scenario.title).toBe("Range before the policy call");
      expect(result.scenario.phases).toHaveLength(2);
      expect(result.scenario.events).toHaveLength(1);
    }
  });

  it("fills in empty lists when events and concepts are left out", () => {
    const bare: Record<string, unknown> = { ...baseScenario() };
    delete bare.events;
    delete bare.concepts;
    const result = validateScenario(bare);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.scenario.events).toEqual([]);
      expect(result.scenario.concepts).toEqual([]);
    }
  });

  it("reports every problem at once, in plain words", () => {
    const errors = errorsOf({
      title: "",
      source: "made-up",
      seed: null,
      ticks: 0,
      tickSeconds: 1.5,
      phases: [],
    });

    expect(mentions(errors, "id must be")).toBe(true);
    expect(mentions(errors, "title must be")).toBe(true);
    expect(mentions(errors, "source must be one of")).toBe(true);
    expect(mentions(errors, "seed must be")).toBe(true);
    expect(mentions(errors, "instrument must be")).toBe(true);
    expect(mentions(errors, "ticks must be")).toBe(true);
    expect(mentions(errors, "tickSeconds must be")).toBe(true);
    expect(mentions(errors, "phases must be")).toBe(true);
  });

  it("rejects things that are not scenario objects", () => {
    expect(errorsOf(null)).toEqual(["The scenario must be a JSON object"]);
    expect(errorsOf([1, 2])).toEqual(["The scenario must be a JSON object"]);
    expect(errorsOf("text")).toEqual(["The scenario must be a JSON object"]);
  });

  it("flags misspelt field names instead of silently ignoring them", () => {
    const errors = errorsOf({
      ...baseScenario(),
      phases: [
        {
          startTick: 0,
          regime: "trend",
          drift: 0,
          volatilty: 0.001,
          volatility: 0.001,
        },
      ],
      tickseconds: 6,
    });

    expect(mentions(errors, 'unknown field "volatilty"')).toBe(true);
    expect(mentions(errors, 'unknown field "tickseconds"')).toBe(true);
  });

  it("checks the phase rules: start at 0, keep increasing, and range phases need a centre", () => {
    const first = errorsOf(
      baseScenario({
        phases: [
          { startTick: 5, regime: "trend", drift: 0, volatility: 0.001 },
        ],
      }),
    );
    const order = errorsOf(
      baseScenario({
        phases: [
          { startTick: 0, regime: "trend", drift: 0, volatility: 0.001 },
          { startTick: 40, regime: "volatile", drift: 0, volatility: 0.002 },
          { startTick: 40, regime: "trend", drift: 0, volatility: 0.001 },
        ],
      }),
    );
    const range = errorsOf(
      baseScenario({
        phases: [
          { startTick: 0, regime: "range", drift: 0, volatility: 0.001 },
        ],
      }),
    );
    const stray = errorsOf(
      baseScenario({
        phases: [
          {
            startTick: 0,
            regime: "trend",
            drift: 0,
            volatility: 0.001,
            center: 1000000,
          },
        ],
      }),
    );

    expect(mentions(first, "phases[0].startTick must be 0")).toBe(true);
    expect(mentions(order, "must be larger than the previous")).toBe(true);
    expect(mentions(range, "center must be")).toBe(true);
    expect(mentions(range, "reversion must be")).toBe(true);
    expect(mentions(stray, "only for range phases")).toBe(true);
  });

  it("checks the event rules: tick, headline, shock size and the volatility pair", () => {
    const bad = errorsOf(
      baseScenario({
        events: [
          { tick: 0, headline: "", shock: 0.9 },
          {
            tick: 500,
            headline: "Late news",
            shock: 0.01,
            volatilityMultiplier: 2,
          },
          {
            tick: 10,
            headline: "Calm news",
            shock: 0.01,
            volatilityMultiplier: 0.5,
            volatilityTicks: 0,
          },
        ],
      }),
    );

    expect(mentions(bad, "events[0].tick must be")).toBe(true);
    expect(mentions(bad, "events[0].headline must be")).toBe(true);
    expect(mentions(bad, "events[0].shock must be")).toBe(true);
    expect(mentions(bad, "events[1].tick must be")).toBe(true);
    expect(
      mentions(
        bad,
        "events[1]: volatilityMultiplier and volatilityTicks must be given together",
      ),
    ).toBe(true);
    expect(mentions(bad, "events[2].volatilityMultiplier must be")).toBe(true);
    expect(mentions(bad, "events[2].volatilityTicks must be")).toBe(true);
  });

  it("checks start price, difficulty and seed", () => {
    expect(
      mentions(
        errorsOf(
          baseScenario({ instrument: { symbol: "T", startPrice: 100.5 } }),
        ),
        "startPrice must be",
      ),
    ).toBe(true);
    expect(
      mentions(errorsOf(baseScenario({ difficulty: 9 })), "difficulty must be"),
    ).toBe(true);
    expect(validateScenario(baseScenario({ seed: 42 })).ok).toBe(true);
    expect(mentions(errorsOf(baseScenario({ seed: "" })), "seed must be")).toBe(
      true,
    );
  });

  it("reads scenario text, and explains broken JSON", () => {
    const good = parseScenarioJson(JSON.stringify(baseScenario()));
    const broken = parseScenarioJson("{ not json");

    expect(good.ok).toBe(true);
    expect(broken.ok).toBe(false);
    if (!broken.ok)
      expect(broken.errors[0].startsWith("The text is not valid JSON")).toBe(
        true,
      );
  });

  it("returns a copy, so changing it never changes the file data", () => {
    const result = validateScenario(policyCall);
    if (!result.ok) throw new Error("The sample should be valid");
    result.scenario.phases[0].volatility = 99;

    expect(policyCall.phases[0].volatility).toBe(0.0004);
  });
});

describe("Scenario driver: the fair-value path", () => {
  it("builds a full path from the scenario file: one price per tick, from the start price", () => {
    const result = validateScenario(policyCall);
    if (!result.ok) throw new Error("The sample should be valid");
    const driver = new ScenarioDriver(result.scenario);
    const path = driver.fairValues();

    expect(driver.ticks).toBe(40);
    expect(path).toHaveLength(41);
    expect(path[0]).toBe(2252500);
    expect(path.every((price) => Number.isFinite(price) && price > 0)).toBe(
      true,
    );
  });

  it("is pinned to known values for the sample scenario, so the model cannot change by accident", () => {
    const result = validateScenario(policyCall);
    if (!result.ok) throw new Error("The sample should be valid");
    const path = new ScenarioDriver(result.scenario).fairValues();

    expect(path[1]).toBeCloseTo(2253213.97, 1);
    expect(path[30]).toBeCloseTo(2246096.72, 1);
    expect(path[40]).toBeCloseTo(2261066.01, 1);
  });

  it("repeats exactly for the same scenario and changes with the seed", () => {
    const scenario = baseScenario();

    expect(buildFairValuePath(scenario)).toEqual(
      buildFairValuePath(baseScenario()),
    );
    expect(buildFairValuePath(scenario)).not.toEqual(
      buildFairValuePath(baseScenario({ seed: "other-seed" })),
    );
  });

  it("keeps the random noise the same when you add news, so edits only change what you meant to change", () => {
    const quiet = buildFairValuePath(baseScenario());
    const withNews = buildFairValuePath(
      baseScenario({
        events: [{ tick: 50, headline: "Surprise result", shock: -0.03 }],
      }),
    );

    expect(withNews.slice(0, 50)).toEqual(quiet.slice(0, 50));
    expect(withNews[50]).not.toBe(quiet[50]);
  });

  it("holds a range phase close to its centre, unlike an unanchored random walk", () => {
    const center = 1000000;
    const ranging = baseScenario({
      ticks: 400,
      phases: [
        {
          startTick: 0,
          regime: "range",
          drift: 0,
          volatility: 0.001,
          center,
          reversion: 0.2,
        },
      ],
    });
    const wandering = baseScenario({
      ticks: 400,
      phases: [{ startTick: 0, regime: "trend", drift: 0, volatility: 0.001 }],
    });
    const farthest = (prices: number[]) =>
      Math.max(...prices.map((p) => Math.abs(Math.log(p / center))));

    expect(farthest(buildFairValuePath(ranging)) < 0.01).toBe(true);
    expect(farthest(buildFairValuePath(wandering)) > 0.01).toBe(true);
  });

  it("follows the drift in a trend phase", () => {
    const up = buildFairValuePath(
      baseScenario({
        ticks: 300,
        phases: [
          { startTick: 0, regime: "trend", drift: 0.001, volatility: 0.0005 },
        ],
      }),
    );
    const down = buildFairValuePath(
      baseScenario({
        ticks: 300,
        phases: [
          { startTick: 0, regime: "trend", drift: -0.001, volatility: 0.0005 },
        ],
      }),
    );

    expect(up[300] > up[0] * 1.2).toBe(true);
    expect(down[300] < down[0] * 0.85).toBe(true);
  });

  it("applies a news shock as an instant jump on its tick", () => {
    const path = buildFairValuePath(
      baseScenario({
        phases: [
          { startTick: 0, regime: "trend", drift: 0, volatility: 0.0001 },
        ],
        events: [{ tick: 20, headline: "Rates cut by surprise", shock: -0.03 }],
      }),
    );
    const jump = Math.log(path[20] / path[19]);

    expect(Math.abs(jump - -0.03) < 0.002).toBe(true);
  });

  it("widens the price swings after news, then calms down", () => {
    const scenario = baseScenario({
      ticks: 2000,
      phases: [{ startTick: 0, regime: "trend", drift: 0, volatility: 0.001 }],
      events: [
        {
          tick: 1000,
          headline: "Shock",
          shock: 0,
          volatilityMultiplier: 5,
          volatilityTicks: 500,
        },
      ],
    });
    const returns = logReturns(buildFairValuePath(scenario));
    const before = standardDeviation(returns.slice(0, 999));
    const during = standardDeviation(returns.slice(999, 1499));
    const after = standardDeviation(returns.slice(1500));

    expect(during / before > 4 && during / before < 6).toBe(true);
    expect(after / before > 0.8 && after / before < 1.25).toBe(true);
  });
});

describe("Scenario driver: looking things up", () => {
  const driver = new ScenarioDriver(
    baseScenario({
      ticks: 40,
      phases: [
        {
          startTick: 0,
          regime: "range",
          drift: 0,
          volatility: 0.0004,
          center: 1000000,
          reversion: 0.1,
        },
        { startTick: 30, regime: "volatile", drift: 0, volatility: 0.0012 },
      ],
      events: [
        {
          tick: 30,
          headline: "Policy announced",
          shock: -0.004,
          volatilityMultiplier: 3,
          volatilityTicks: 6,
        },
        { tick: 30, headline: "Bond yields jump", shock: -0.001 },
      ],
    }),
  );

  it("knows which phase and regime each tick is in", () => {
    expect(driver.regimeAt(0)).toBe("range");
    expect(driver.regimeAt(29)).toBe("range");
    expect(driver.regimeAt(30)).toBe("volatile");
    expect(driver.regimeAt(40)).toBe("volatile");
    expect(driver.phaseAt(10).center).toBe(1000000);
  });

  it("lists the news for a tick, one entry per event", () => {
    expect(driver.newsAt(29)).toEqual([]);
    expect(driver.newsAt(30).map((n) => n.headline)).toEqual([
      "Policy announced",
      "Bond yields jump",
    ]);
  });

  it("reports the volatility in force, including the boost window", () => {
    expect(driver.volatilityAt(29)).toBeCloseTo(0.0004, 8);
    expect(driver.volatilityAt(30)).toBeCloseTo(0.0036, 8);
    expect(driver.volatilityAt(35)).toBeCloseTo(0.0036, 8);
    expect(driver.volatilityAt(36)).toBeCloseTo(0.0012, 8);
  });

  it("refuses ticks outside the scenario", () => {
    expect(() => driver.fairValueAt(-1)).toThrow();
    expect(() => driver.fairValueAt(41)).toThrow();
    expect(() => driver.fairValueAt(2.5)).toThrow();
  });

  it("refuses an invalid scenario, and says why", () => {
    expect(() => new ScenarioDriver(baseScenario({ ticks: 0 }))).toThrow();
  });
});

describe("roundToTick()", () => {
  it("snaps prices to the tick size and never goes below one tick", () => {
    expect(roundToTick(10003, 5)).toBe(10005);
    expect(roundToTick(10002, 5)).toBe(10000);
    expect(roundToTick(2, 5)).toBe(5);
    expect(roundToTick(10001.4, 1)).toBe(10001);
  });

  it("rejects a bad tick size", () => {
    expect(() => roundToTick(100, 0)).toThrow();
    expect(() => roundToTick(100, 2.5)).toThrow();
  });
});

describe("Scenario and order book together", () => {
  it("produces prices the book accepts under NSE tick rules, tick after tick", () => {
    const result = validateScenario(policyCall);
    if (!result.ok) throw new Error("The sample should be valid");
    const driver = new ScenarioDriver(result.scenario);
    const book = new OrderBook(NSE_EQUITY_CONFIG);
    let accepted = 0;

    for (let tick = 0; tick <= driver.ticks; tick++) {
      const fair = driver.fairValueAt(tick);
      const bid = book.place({
        id: `bid-${tick}`,
        traderId: "maker",
        side: "buy",
        type: "limit",
        price: roundToTick(fair - 500, 5),
        quantity: 10,
        timestamp: tick,
      });
      const ask = book.place({
        id: `ask-${tick}`,
        traderId: "maker",
        side: "sell",
        type: "limit",
        price: roundToTick(fair + 500, 5),
        quantity: 10,
        timestamp: tick,
      });
      if (bid.ok) accepted += 1;
      if (ask.ok) accepted += 1;
    }

    expect(accepted).toBe(82);
    expect(book.depth().bids.length).toBeGreaterThan(0);
    expect(book.depth().asks.length).toBeGreaterThan(0);
  });
});
