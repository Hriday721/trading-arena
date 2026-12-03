import { describe, expect, it } from "vitest";
import { ceilToTick, floorToTick } from "../src/bot";
import type { Bot, BotContext, OpenOrder } from "../src/bot";
import { BotRunner, runSimulation } from "../src/bot-runner";
import { createNoiseTraders, MarketMaker, NoiseTrader } from "../src/bots";
import { OrderBook } from "../src/order-book";
import { SeededRandom } from "../src/random";
import type { Scenario } from "../src/scenario";
import { validateScenario } from "../src/scenario";
import { ScenarioDriver } from "../src/scenario-driver";
import policyCall from "../scenarios/range-before-policy-call.json";

const TICK = 100;

const policyDriver = (): ScenarioDriver => {
  const result = validateScenario(policyCall);
  if (!result.ok) throw new Error("The sample scenario should be valid");
  return new ScenarioDriver(result.scenario);
};

const sessionDriver = (seed: string): ScenarioDriver => {
  const scenario: Scenario = {
    id: "session",
    title: "Quiet full session",
    source: "authored",
    seed,
    instrument: { symbol: "TEST", startPrice: 2252500 },
    ticks: 375,
    tickSeconds: 60,
    phases: [{ startTick: 0, regime: "trend", drift: 0, volatility: 0.0003 }],
    events: [],
    concepts: [],
  };
  return new ScenarioDriver(scenario);
};

const defaultBots = (): Bot[] => [
  new MarketMaker("maker"),
  ...createNoiseTraders(10),
];

const contextFor = (overrides: Partial<BotContext> = {}): BotContext => ({
  tick: 10,
  fairValue: 2252500,
  referencePrice: 2252500,
  tickSize: TICK,
  book: new OrderBook(),
  random: new SeededRandom("unit"),
  openOrders: [],
  position: 0,
  ...overrides,
});

const fingerprint = (book: OrderBook) => ({
  depth: book.depth(),
  tape: book.tape(),
});

describe("Tick rounding helpers", () => {
  it("floors and ceils to the tick, and never goes below one tick", () => {
    expect(floorToTick(2252537, TICK)).toBe(2252500);
    expect(ceilToTick(2252537, TICK)).toBe(2252600);
    expect(floorToTick(2252500, TICK)).toBe(2252500);
    expect(ceilToTick(2252500, TICK)).toBe(2252500);
    expect(floorToTick(20, TICK)).toBe(TICK);
    expect(ceilToTick(20, TICK)).toBe(TICK);
  });

  it("ignores tiny decimal fuzz, so a price just off a tick does not jump a whole tick", () => {
    expect(floorToTick(2252500.0000000005, TICK)).toBe(2252500);
    expect(ceilToTick(2252500.0000000005, TICK)).toBe(2252500);
    expect(floorToTick(2252499.9999999995, TICK)).toBe(2252500);
  });
});

describe("MarketMaker", () => {
  it("quotes a ladder of bids below and asks above the fair value", () => {
    const actions = new MarketMaker("maker").onTick(contextFor());
    const bids = actions.filter((a) => a.kind === "limit" && a.side === "buy");
    const asks = actions.filter((a) => a.kind === "limit" && a.side === "sell");

    expect(actions).toHaveLength(10);
    expect(bids.map((a) => (a.kind === "limit" ? a.price : 0))).toEqual([
      2252000, 2251800, 2251600, 2251400, 2251200,
    ]);
    expect(asks.map((a) => (a.kind === "limit" ? a.price : 0))).toEqual([
      2253000, 2253200, 2253400, 2253600, 2253800,
    ]);
    expect(actions.every((a) => a.kind === "limit" && a.quantity === 40)).toBe(
      true,
    );
  });

  it("keeps every quote on the tick and the bid below the ask, even when the fair value is between ticks", () => {
    const actions = new MarketMaker("maker").onTick(
      contextFor({ fairValue: 2252537 }),
    );
    const prices = actions.map((a) => (a.kind === "limit" ? a.price : 0));
    const bestBid = Math.max(
      ...actions.map((a) =>
        a.kind === "limit" && a.side === "buy" ? a.price : 0,
      ),
    );
    const bestAsk = Math.min(
      ...actions.map((a) =>
        a.kind === "limit" && a.side === "sell" ? a.price : Infinity,
      ),
    );

    expect(prices.every((p) => p % TICK === 0)).toBe(true);
    expect(bestBid).toBe(2252000);
    expect(bestAsk).toBe(2253100);
    expect(bestAsk - bestBid >= 2 * 5 * TICK).toBe(true);
  });

  it("pulls its old quotes before putting up new ones", () => {
    const openOrders: OpenOrder[] = [
      { id: "maker:1", placedTick: 9 },
      { id: "maker:2", placedTick: 9 },
    ];
    const actions = new MarketMaker("maker").onTick(contextFor({ openOrders }));

    expect(actions.slice(0, 2)).toEqual([
      { kind: "cancel", orderId: "maker:1" },
      { kind: "cancel", orderId: "maker:2" },
    ]);
    expect(actions[2].kind).toBe("limit");
  });

  it("follows its settings", () => {
    const actions = new MarketMaker("maker", {
      halfSpreadTicks: 2,
      levels: 1,
      quantityPerLevel: 7,
    }).onTick(contextFor());

    expect(actions).toEqual([
      { kind: "limit", side: "buy", price: 2252300, quantity: 7 },
      { kind: "limit", side: "sell", price: 2252700, quantity: 7 },
    ]);
  });

  it("does not post a bid when the price would fall below one tick", () => {
    const actions = new MarketMaker("maker").onTick(
      contextFor({ fairValue: 600 }),
    );
    const bids = actions.filter((a) => a.kind === "limit" && a.side === "buy");
    const asks = actions.filter((a) => a.kind === "limit" && a.side === "sell");

    expect(bids).toHaveLength(1);
    expect(asks).toHaveLength(5);
  });

  it("rejects settings that make no sense", () => {
    expect(() => new MarketMaker("m", { halfSpreadTicks: 0 })).toThrow();
    expect(() => new MarketMaker("m", { levels: 0 })).toThrow();
    expect(() => new MarketMaker("m", { levelSpacingTicks: 1.5 })).toThrow();
    expect(() => new MarketMaker("m", { quantityPerLevel: 0 })).toThrow();
  });
});

describe("NoiseTrader", () => {
  it("does nothing when its activity is zero", () => {
    const trader = new NoiseTrader("noise", { activity: 0 });

    for (let tick = 0; tick < 50; tick++) {
      expect(trader.onTick(contextFor({ tick }))).toEqual([]);
    }
  });

  it("cancels only the orders that have grown too old", () => {
    const trader = new NoiseTrader("noise", { activity: 0, maxAgeTicks: 5 });
    const openOrders: OpenOrder[] = [
      { id: "old", placedTick: 1 },
      { id: "fresh", placedTick: 9 },
    ];

    expect(trader.onTick(contextFor({ tick: 10, openOrders }))).toEqual([
      { kind: "cancel", orderId: "old" },
    ]);
  });

  it("sends only market orders when every order is a market order, in both directions and in range", () => {
    const trader = new NoiseTrader("noise", {
      activity: 1,
      marketOrderShare: 1,
      maxSize: 6,
    });
    const random = new SeededRandom("market-only");
    const actions = Array.from(
      { length: 300 },
      () => trader.onTick(contextFor({ random }))[0],
    );

    expect(actions.every((a) => a.kind === "market")).toBe(true);
    expect(actions.some((a) => a.kind === "market" && a.side === "buy")).toBe(
      true,
    );
    expect(actions.some((a) => a.kind === "market" && a.side === "sell")).toBe(
      true,
    );
    expect(
      actions.every(
        (a) => a.kind === "market" && a.quantity >= 1 && a.quantity <= 6,
      ),
    ).toBe(true);
  });

  it("places limit orders on the tick, on the passive side of the reference price", () => {
    const trader = new NoiseTrader("noise", {
      activity: 1,
      marketOrderShare: 0,
      maxOffsetTicks: 8,
      maxSize: 10,
    });
    const random = new SeededRandom("limit-only");
    const reference = 2252537;
    const actions = Array.from(
      { length: 400 },
      () => trader.onTick(contextFor({ random, referencePrice: reference }))[0],
    );

    for (const action of actions) {
      if (action.kind !== "limit")
        throw new Error("Expected only limit orders");
      expect(action.price % TICK).toBe(0);
      if (action.side === "buy")
        expect(
          action.price <= reference && action.price >= reference - 9 * TICK,
        ).toBe(true);
      else
        expect(
          action.price >= reference && action.price <= reference + 9 * TICK,
        ).toBe(true);
      expect(action.quantity >= 1 && action.quantity <= 10).toBe(true);
    }
  });

  it("makes the same choices from the same random stream", () => {
    const run = () => {
      const trader = new NoiseTrader("noise");
      const random = new SeededRandom("repeat");
      return Array.from({ length: 60 }, (_, tick) =>
        trader.onTick(contextFor({ tick, random })),
      );
    };

    expect(run()).toEqual(run());
  });

  it("builds a crowd with numbered ids, and rejects bad settings", () => {
    expect(createNoiseTraders(3).map((t) => t.id)).toEqual([
      "noise-1",
      "noise-2",
      "noise-3",
    ]);
    expect(() => new NoiseTrader("n", { activity: 1.5 })).toThrow();
    expect(() => new NoiseTrader("n", { marketOrderShare: -0.1 })).toThrow();
    expect(() => new NoiseTrader("n", { maxSize: 0 })).toThrow();
    expect(() => new NoiseTrader("n", { maxAgeTicks: 0 })).toThrow();
    expect(() => createNoiseTraders(-1)).toThrow();
  });
});

describe("BotRunner", () => {
  it("gives each order a unique id and remembers which orders are still open", () => {
    const book = new OrderBook({ tickSize: 5 });
    const seen: OpenOrder[][] = [];
    const probe: Bot = {
      id: "probe",
      onTick: (context) => {
        seen.push([...context.openOrders]);
        return context.tick === 0
          ? [{ kind: "limit", side: "sell", price: 10000, quantity: 5 }]
          : [];
      },
    };
    const taker: Bot = {
      id: "taker",
      onTick: (context) =>
        context.tick === 1
          ? [{ kind: "market", side: "buy", quantity: 5 }]
          : [],
    };
    const runner = new BotRunner(book, [probe, taker], {
      tickSize: 5,
      seed: 1,
    });

    runner.step(0, 10000);
    runner.step(1, 10000);
    runner.step(2, 10000);

    expect(seen[0]).toEqual([]);
    expect(seen[1]).toEqual([{ id: "probe:1", placedTick: 0 }]);
    expect(seen[2]).toEqual([]);
    expect(runner.stats).toEqual({
      placed: 2,
      rejected: 0,
      cancelled: 0,
      trades: 1,
    });
  });

  it("counts rejected orders and leaves the book untouched", () => {
    const book = new OrderBook({ tickSize: 5 });
    const careless: Bot = {
      id: "careless",
      onTick: () => [{ kind: "limit", side: "buy", price: 10003, quantity: 5 }],
    };
    const runner = new BotRunner(book, [careless], { tickSize: 5, seed: 1 });

    runner.step(0, 10000);

    expect(runner.stats.rejected).toBe(1);
    expect(runner.stats.placed).toBe(0);
    expect(book.bestBid()).toBeUndefined();
  });

  it("counts real cancels but not cancels of orders that are already gone", () => {
    const book = new OrderBook({ tickSize: 5 });
    const tidy: Bot = {
      id: "tidy",
      onTick: (context) =>
        context.tick === 0
          ? [{ kind: "limit", side: "buy", price: 9900, quantity: 5 }]
          : [
              { kind: "cancel", orderId: "tidy:1" },
              { kind: "cancel", orderId: "tidy:1" },
            ],
    };
    const runner = new BotRunner(book, [tidy], { tickSize: 5, seed: 1 });

    runner.step(0, 10000);
    runner.step(1, 10000);

    expect(runner.stats.cancelled).toBe(1);
    expect(book.bestBid()).toBeUndefined();
  });

  it("refuses two bots with the same id", () => {
    const book = new OrderBook();
    const twin = (): Bot => ({ id: "twin", onTick: () => [] });

    expect(
      () => new BotRunner(book, [twin(), twin()], { tickSize: 5, seed: 1 }),
    ).toThrow();
  });
});

describe("Simulation: the book always has bids and asks", () => {
  it("holds for the sample scenario, on every tick, including the news shock", () => {
    const { snapshots, stats } = runSimulation(policyDriver(), defaultBots(), {
      tickSize: TICK,
    });

    expect(snapshots).toHaveLength(41);
    for (const snapshot of snapshots) {
      expect(
        snapshot.bestBid !== undefined && snapshot.bestAsk !== undefined,
      ).toBe(true);
      expect((snapshot.bestBid as number) < (snapshot.bestAsk as number)).toBe(
        true,
      );
    }
    expect(stats.rejected).toBe(0);
  });

  it("holds for a full 376-tick session, across five different seeds", () => {
    for (const seed of ["a", "b", "c", "d", "e"]) {
      const { snapshots, stats } = runSimulation(
        sessionDriver(seed),
        defaultBots(),
        { tickSize: TICK },
      );
      const emptyTicks = snapshots.filter(
        (s) => s.bestBid === undefined || s.bestAsk === undefined,
      ).length;

      expect(snapshots).toHaveLength(376);
      expect(emptyTicks).toBe(0);
      expect(stats.rejected).toBe(0);
    }
  });

  it("does not hold without the market maker: the same noise traders leave ticks with an empty side", () => {
    const { snapshots } = runSimulation(
      sessionDriver("a"),
      createNoiseTraders(10),
      { tickSize: TICK },
    );
    const emptyTicks = snapshots.filter(
      (s) => s.bestBid === undefined || s.bestAsk === undefined,
    ).length;

    expect(emptyTicks).toBeGreaterThan(0);
  });
});

describe("Simulation: how the market behaves", () => {
  it("keeps the spread open but tight, within the maker's ladder", () => {
    const { snapshots } = runSimulation(sessionDriver("a"), defaultBots(), {
      tickSize: TICK,
    });
    const spreads = snapshots.map((s) => s.spread as number);

    expect(Math.min(...spreads) >= TICK).toBe(true);
    expect(Math.max(...spreads) <= 2000).toBe(true);
  });

  it("keeps the traded market close to the fair value, which a lone crowd of noise traders does not", () => {
    const gap = (
      snapshots: { midPrice: number | undefined; fairValue: number }[],
    ) =>
      Math.max(
        ...snapshots
          .filter((s) => s.midPrice !== undefined)
          .map((s) => Math.abs((s.midPrice as number) - s.fairValue)),
      );

    const withMaker = runSimulation(sessionDriver("a"), defaultBots(), {
      tickSize: TICK,
    });
    const withoutMaker = runSimulation(
      sessionDriver("a"),
      createNoiseTraders(10),
      { tickSize: TICK },
    );

    expect(gap(withMaker.snapshots) < 1500).toBe(true);
    expect(gap(withoutMaker.snapshots) > 5000).toBe(true);
  });

  it("passes the news into the market through the maker's quotes", () => {
    const { snapshots } = runSimulation(policyDriver(), defaultBots(), {
      tickSize: TICK,
    });
    const before = snapshots[29];
    const after = snapshots[30];

    expect(after.fairValue < before.fairValue - 5000).toBe(true);
    expect(
      (after.midPrice as number) < (before.midPrice as number) - 3000,
    ).toBe(true);
    expect(Math.abs((after.midPrice as number) - after.fairValue) < 1500).toBe(
      true,
    );
  });

  it("produces steady, two-sided trading: lots of trades, about half of them started by buyers", () => {
    const { book } = runSimulation(sessionDriver("b"), defaultBots(), {
      tickSize: TICK,
    });
    const tape = book.tape();
    const buyShare =
      tape.filter((t) => t.aggressor === "buy").length / tape.length;

    expect(tape.length).toBeGreaterThan(100);
    expect(buyShare > 0.4 && buyShare < 0.6).toBe(true);
  });
});

describe("Simulation: same seed, same market", () => {
  it("builds the identical book, tape and snapshots from the same seed", () => {
    const first = runSimulation(sessionDriver("repeat"), defaultBots(), {
      tickSize: TICK,
    });
    const second = runSimulation(sessionDriver("repeat"), defaultBots(), {
      tickSize: TICK,
    });

    expect(fingerprint(second.book)).toEqual(fingerprint(first.book));
    expect(second.snapshots).toEqual(first.snapshots);
  });

  it("builds a different market from a different seed", () => {
    const first = runSimulation(sessionDriver("one"), defaultBots(), {
      tickSize: TICK,
    });
    const second = runSimulation(sessionDriver("two"), defaultBots(), {
      tickSize: TICK,
    });

    expect(
      JSON.stringify(first.book.tape()) === JSON.stringify(second.book.tape()),
    ).toBe(false);
  });

  it("can be replayed from its event log, because every bot order goes through the book", () => {
    const { book } = runSimulation(policyDriver(), defaultBots(), {
      tickSize: TICK,
    });
    const replayed = OrderBook.replay(book.recording());

    expect(fingerprint(replayed)).toEqual(fingerprint(book));
  });

  it("is not disturbed by adding a bot that never trades, because each bot has its own random stream", () => {
    const silent: Bot = { id: "silent", onTick: () => [] };
    const without = runSimulation(sessionDriver("streams"), defaultBots(), {
      tickSize: TICK,
    });
    const withSilent = runSimulation(
      sessionDriver("streams"),
      [...defaultBots(), silent],
      { tickSize: TICK },
    );

    expect(fingerprint(withSilent.book)).toEqual(fingerprint(without.book));
  });
});
