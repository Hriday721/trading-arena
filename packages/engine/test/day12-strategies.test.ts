import { describe, expect, it } from "vitest";
import { floorToTick } from "../src/bot";
import type { Bot, BotAction, BotContext } from "../src/bot";
import { BotRunner, runSimulation } from "../src/bot-runner";
import { createNoiseTraders, MarketMaker } from "../src/bots";
import {
  average,
  movingAverage,
  roundNumberAbove,
  roundNumberBelow,
} from "../src/indicators";
import { OrderBook } from "../src/order-book";
import { SeededRandom } from "../src/random";
import type { ScenarioPhase } from "../src/scenario";
import { ScenarioDriver } from "../src/scenario-driver";
import { findStopClusters } from "../src/stop-clusters";
import {
  createRetailTraders,
  MeanReverter,
  RetailStopTrader,
  TrendFollower,
} from "../src/strategies";
import { stop } from "./helpers";

const TICK = 100;

const contextFor = (overrides: Partial<BotContext> = {}): BotContext => ({
  tick: 10,
  fairValue: 1000000,
  referencePrice: 1000000,
  tickSize: TICK,
  book: new OrderBook(),
  random: new SeededRandom("unit"),
  openOrders: [],
  position: 0,
  ...overrides,
});

const feed = (
  bot: Bot,
  prices: number[],
  position = 0,
  startTick = 0,
): BotAction[][] =>
  prices.map((price, i) =>
    bot.onTick(
      contextFor({ tick: startTick + i, referencePrice: price, position }),
    ),
  );

const geometric = (rate: number, length: number): number[] =>
  Array.from({ length }, (_, i) => 1000000 * (1 + rate) ** i);

const flat = (length: number, price = 1000000): number[] =>
  Array.from({ length }, () => price);

const scenarioDriver = (
  seed: string,
  ticks: number,
  phases: ScenarioPhase[],
): ScenarioDriver =>
  new ScenarioDriver({
    id: "test",
    title: "Test",
    source: "authored",
    seed,
    instrument: { symbol: "TEST", startPrice: 2252500 },
    ticks,
    tickSeconds: 60,
    phases,
    events: [],
    concepts: [],
  });

const rangeDriver = (seed: string, ticks = 300): ScenarioDriver =>
  scenarioDriver(seed, ticks, [
    {
      startTick: 0,
      regime: "range",
      drift: 0,
      volatility: 0.0004,
      center: 2252500,
      reversion: 0.1,
    },
  ]);
const upDriver = (seed: string): ScenarioDriver =>
  scenarioDriver(seed, 300, [
    { startTick: 0, regime: "trend", drift: 0.0008, volatility: 0.0003 },
  ]);
const downDriver = (seed: string): ScenarioDriver =>
  scenarioDriver(seed, 300, [
    { startTick: 0, regime: "trend", drift: -0.0008, volatility: 0.0003 },
  ]);

const baseCrowd = (): Bot[] => [
  new MarketMaker("maker"),
  ...createNoiseTraders(10),
];

const fullEnsemble = (): Bot[] => [
  ...baseCrowd(),
  ...createRetailTraders(8),
  new TrendFollower("trend-1"),
  new TrendFollower("trend-2", { size: 8 }),
  new MeanReverter("revert-1"),
  new MeanReverter("revert-2", { size: 8 }),
];

class ScatterStopTrader implements Bot {
  readonly id: string;
  private readonly inner: RetailStopTrader;

  constructor(id: string) {
    this.id = id;
    this.inner = new RetailStopTrader(id);
  }

  onTick(context: BotContext): BotAction[] {
    return this.inner.onTick(context).map((action) =>
      action.kind === "stop"
        ? {
            ...action,
            stopPrice: floorToTick(
              context.referencePrice -
                context.random.int(3, 60) * context.tickSize,
              context.tickSize,
            ),
          }
        : action,
    );
  }
}

describe("Indicators", () => {
  it("averages and moving-averages", () => {
    expect(average([2, 4, 6])).toBe(4);
    expect(movingAverage([1, 2, 3, 4, 5], 3)).toBe(4);
    expect(movingAverage([1, 2], 3)).toBeUndefined();
    expect(() => average([])).toThrow();
    expect(() => movingAverage([1, 2, 3], 0)).toThrow();
  });

  it("finds the round numbers just below and above a price", () => {
    expect(roundNumberBelow(1003000, 5000)).toBe(1000000);
    expect(roundNumberAbove(1003000, 5000)).toBe(1005000);
    expect(roundNumberBelow(1000000, 5000)).toBe(1000000);
    expect(roundNumberAbove(1000000, 5000)).toBe(1000000);
    expect(roundNumberBelow(1000000.0000000005, 5000)).toBe(1000000);
    expect(() => roundNumberBelow(100, 0)).toThrow();
    expect(() => roundNumberAbove(100, -5)).toThrow();
  });
});

describe("findStopClusters()", () => {
  it("groups stops into price bands, side by side, biggest cluster first", () => {
    const clusters = findStopClusters(
      [
        stop("a", "sell", 9990, 5),
        stop("b", "sell", 9960, 7),
        stop("c", "sell", 9400, 4),
        stop("d", "buy", 10100, 6),
      ],
      500,
    );

    expect(clusters).toEqual([
      { side: "sell", from: 9500, to: 10000, orders: 2, quantity: 12 },
      { side: "buy", from: 10000, to: 10500, orders: 1, quantity: 6 },
      { side: "sell", from: 9000, to: 9500, orders: 1, quantity: 4 },
    ]);
  });

  it("returns nothing for no stops, and rejects a bad band size", () => {
    expect(findStopClusters([], 500)).toEqual([]);
    expect(() => findStopClusters([], 0)).toThrow();
  });
});

describe("TrendFollower: momentum", () => {
  it("waits until it has enough price history", () => {
    const results = feed(new TrendFollower("trend"), geometric(0.002, 30));

    expect(results.slice(0, 19).every((actions) => actions.length === 0)).toBe(
      true,
    );
    expect(results[19]).toEqual([
      { kind: "market", side: "buy", quantity: 10 },
    ]);
  });

  it("buys a rising market and sells a falling one", () => {
    expect(feed(new TrendFollower("up"), geometric(0.002, 30))[29]).toEqual([
      { kind: "market", side: "buy", quantity: 10 },
    ]);
    expect(feed(new TrendFollower("down"), geometric(-0.002, 30))[29]).toEqual([
      { kind: "market", side: "sell", quantity: 10 },
    ]);
  });

  it("stays out of a market that is going nowhere", () => {
    expect(
      feed(new TrendFollower("flat"), flat(60)).every(
        (actions) => actions.length === 0,
      ),
    ).toBe(true);
  });

  it("holds a long position while the trend lasts, then exits when it turns", () => {
    const prices = [
      ...geometric(0.002, 25),
      ...geometric(0.002, 25).map(
        (p, i) => 1000000 * 1.002 ** 24 * 0.997 ** (i + 1),
      ),
    ];
    const results = feed(new TrendFollower("trend"), prices, 10);
    const firstAction = results.findIndex((actions) => actions.length > 0);

    expect(firstAction).toBeGreaterThan(24);
    expect(results[firstAction]).toEqual([
      { kind: "market", side: "sell", quantity: 10 },
    ]);
  });

  it("holds a short position while the trend lasts, then exits when it turns", () => {
    const prices = [
      ...geometric(-0.002, 25),
      ...geometric(0.003, 25).map(
        (p, i) => 1000000 * 0.998 ** 24 * 1.003 ** (i + 1),
      ),
    ];
    const results = feed(new TrendFollower("trend"), prices, -10);
    const firstAction = results.findIndex((actions) => actions.length > 0);

    expect(firstAction).toBeGreaterThan(24);
    expect(results[firstAction]).toEqual([
      { kind: "market", side: "buy", quantity: 10 },
    ]);
  });

  it("rejects settings that make no sense", () => {
    expect(
      () => new TrendFollower("t", { fastTicks: 20, slowTicks: 20 }),
    ).toThrow();
    expect(() => new TrendFollower("t", { fastTicks: 0 })).toThrow();
    expect(() => new TrendFollower("t", { entryThreshold: 0 })).toThrow();
    expect(() => new TrendFollower("t", { size: 0 })).toThrow();
  });
});

describe("MeanReverter: fading the move", () => {
  it("sells a sharp rise and buys a sharp drop", () => {
    expect(feed(new MeanReverter("r"), [...flat(19), 1006000])[19]).toEqual([
      { kind: "market", side: "sell", quantity: 10 },
    ]);
    expect(feed(new MeanReverter("r"), [...flat(19), 994000])[19]).toEqual([
      { kind: "market", side: "buy", quantity: 10 },
    ]);
  });

  it("ignores small wobbles and waits for enough history", () => {
    const small = feed(new MeanReverter("r"), [...flat(19), 1000500]);

    expect(small.every((actions) => actions.length === 0)).toBe(true);
    expect(feed(new MeanReverter("r"), [1006000])[0]).toEqual([]);
  });

  it("closes a long position once the price is back near its average", () => {
    const results = feed(
      new MeanReverter("r"),
      [...flat(19), 994000, 1000000],
      10,
    );

    expect(results[19]).toEqual([]);
    expect(results[20]).toEqual([
      { kind: "market", side: "sell", quantity: 10 },
    ]);
  });

  it("closes a short position once the price is back near its average", () => {
    const results = feed(
      new MeanReverter("r"),
      [...flat(19), 1006000, 1000000],
      -10,
    );

    expect(results[19]).toEqual([]);
    expect(results[20]).toEqual([
      { kind: "market", side: "buy", quantity: 10 },
    ]);
  });

  it("rejects settings that make no sense", () => {
    expect(() => new MeanReverter("r", { exitBand: 0.002 })).toThrow();
    expect(() => new MeanReverter("r", { lookbackTicks: 1 })).toThrow();
    expect(() => new MeanReverter("r", { size: 0 })).toThrow();
  });
});

describe("RetailStopTrader: entering, protecting, exiting", () => {
  const history = (bot: RetailStopTrader, prices: number[]): void => {
    prices.forEach((price, i) =>
      bot.onTick(contextFor({ tick: i, referencePrice: price })),
    );
  };

  it("enters with a market order when it decides to, long or short, in its size range", () => {
    const long = new RetailStopTrader("l", {
      entryChance: 1,
      minSize: 5,
      maxSize: 15,
    });
    const short = new RetailStopTrader("s", {
      direction: "short",
      entryChance: 1,
      minSize: 5,
      maxSize: 15,
    });

    for (let tick = 0; tick < 30; tick++) {
      const buy = long.onTick(
        contextFor({ tick, random: new SeededRandom(tick) }),
      );
      const sell = short.onTick(
        contextFor({ tick, random: new SeededRandom(tick) }),
      );
      expect(buy).toHaveLength(1);
      expect(
        buy[0].kind === "market" &&
          buy[0].side === "buy" &&
          buy[0].quantity >= 5 &&
          buy[0].quantity <= 15,
      ).toBe(true);
      expect(sell[0].kind === "market" && sell[0].side === "sell").toBe(true);
    }
  });

  it("never enters when its entry chance is zero", () => {
    const bot = new RetailStopTrader("r", { entryChance: 0 });

    for (let tick = 0; tick < 50; tick++)
      expect(bot.onTick(contextFor({ tick }))).toEqual([]);
  });

  it("places a protective sell stop just under the recent swing low", () => {
    const bot = new RetailStopTrader("r", {
      entryChance: 0,
      maxBufferTicks: 3,
    });
    history(bot, [1002000, 1002400, 1003000, 1002800, 1003000]);

    const actions = bot.onTick(
      contextFor({ tick: 5, referencePrice: 1003000, position: 10 }),
    );
    const action = actions[0];

    expect(actions).toHaveLength(1);
    if (action.kind !== "stop") throw new Error("Expected a stop order");
    expect(action.side).toBe("sell");
    expect(action.quantity).toBe(10);
    expect(action.stopPrice % TICK).toBe(0);
    expect(action.stopPrice >= 1001700 && action.stopPrice <= 1001900).toBe(
      true,
    );
  });

  it("puts the stop just under a round number when that is the nearest support", () => {
    const bot = new RetailStopTrader("r", {
      entryChance: 0,
      maxBufferTicks: 3,
    });
    history(bot, [999500, 1000500, 1002000, 1003000]);

    const action = bot.onTick(
      contextFor({ tick: 4, referencePrice: 1003000, position: 10 }),
    )[0];

    if (action.kind !== "stop") throw new Error("Expected a stop order");
    expect(action.stopPrice >= 999700 && action.stopPrice <= 999900).toBe(true);
  });

  it("keeps its stop a safe distance below the price, even when price sits on the swing low", () => {
    const bot = new RetailStopTrader("r", {
      entryChance: 0,
      minDistanceTicks: 3,
    });
    history(bot, [1003000, 1003000, 1003000]);

    const action = bot.onTick(
      contextFor({ tick: 3, referencePrice: 1003000, position: 10 }),
    )[0];

    if (action.kind !== "stop") throw new Error("Expected a stop order");
    expect(action.stopPrice).toBe(1002700);
  });

  it("places a buy stop just above the recent swing high when short", () => {
    const bot = new RetailStopTrader("r", {
      direction: "short",
      entryChance: 0,
      maxBufferTicks: 3,
    });
    history(bot, [998000, 998400, 999000, 998700, 998500]);

    const action = bot.onTick(
      contextFor({ tick: 5, referencePrice: 998500, position: -10 }),
    )[0];

    if (action.kind !== "stop") throw new Error("Expected a stop order");
    expect(action.side).toBe("buy");
    expect(action.quantity).toBe(10);
    expect(action.stopPrice >= 999100 && action.stopPrice <= 999300).toBe(true);
  });

  it("does not place a second stop while one is already open", () => {
    const bot = new RetailStopTrader("r", { entryChance: 0 });
    const openOrders = [{ id: "r:2", placedTick: 4 }];

    expect(
      bot.onTick(contextFor({ tick: 5, position: 10, openOrders })),
    ).toEqual([]);
  });

  it("sells out and cancels its stop after holding too long", () => {
    const bot = new RetailStopTrader("r", { entryChance: 0, maxHoldTicks: 5 });
    const openOrders = [{ id: "r:2", placedTick: 0 }];
    const results = [0, 1, 2, 3, 4, 5].map((tick) =>
      bot.onTick(contextFor({ tick, position: 10, openOrders })),
    );

    expect(results.slice(0, 5).every((actions) => actions.length === 0)).toBe(
      true,
    );
    expect(results[5]).toEqual([
      { kind: "cancel", orderId: "r:2" },
      { kind: "market", side: "sell", quantity: 10 },
    ]);
  });

  it("rests after being stopped out, then trades again once the cooldown is over", () => {
    const bot = new RetailStopTrader("r", {
      entryChance: 1,
      cooldownTicks: 10,
    });

    bot.onTick(contextFor({ tick: 0, position: 10 }));
    for (let tick = 3; tick < 13; tick++) {
      expect(bot.onTick(contextFor({ tick, position: 0 }))).toEqual([]);
    }
    const again = bot.onTick(contextFor({ tick: 13, position: 0 }));

    expect(again).toHaveLength(1);
    expect(again[0].kind).toBe("market");
  });

  it("cleans up a leftover stop when it holds nothing", () => {
    const bot = new RetailStopTrader("r", { entryChance: 0 });
    const openOrders = [{ id: "r:3", placedTick: 2 }];

    expect(
      bot.onTick(contextFor({ tick: 6, position: 0, openOrders })),
    ).toEqual([{ kind: "cancel", orderId: "r:3" }]);
  });

  it("builds a crowd with numbered ids, and rejects bad settings", () => {
    expect(createRetailTraders(2).map((t) => t.id)).toEqual([
      "retail-1",
      "retail-2",
    ]);
    expect(
      () => new RetailStopTrader("r", { direction: "sideways" as "long" }),
    ).toThrow();
    expect(() => new RetailStopTrader("r", { entryChance: 2 })).toThrow();
    expect(
      () => new RetailStopTrader("r", { minSize: 10, maxSize: 5 }),
    ).toThrow();
    expect(() => new RetailStopTrader("r", { roundNumberStep: 0 })).toThrow();
    expect(() => new RetailStopTrader("r", { maxBufferTicks: 0 })).toThrow();
  });
});

describe("BotRunner: stop orders and positions", () => {
  it("places stop orders for bots, shows them as open orders, and counts bad ones as rejects", () => {
    const book = new OrderBook({ tickSize: 5 });
    const seen: number[] = [];
    const trader: Bot = {
      id: "trader",
      onTick: (context) => {
        seen.push(context.openOrders.length);
        if (context.tick === 0) {
          return [
            { kind: "stop", side: "sell", stopPrice: 9900, quantity: 5 },
            { kind: "stop", side: "sell", stopPrice: 9903, quantity: 5 },
          ];
        }
        return [];
      },
    };
    const runner = new BotRunner(book, [trader], { tickSize: 5, seed: 1 });

    runner.step(0, 10000);
    runner.step(1, 10000);

    expect(book.pendingStops()).toBe(1);
    expect(runner.stats.rejected).toBe(1);
    expect(seen).toEqual([0, 1]);
  });

  it("keeps every bot's position up to date, including trades made when a stop fires", () => {
    const book = new OrderBook({ tickSize: 5 });
    const seller: Bot = {
      id: "seller",
      onTick: (c) =>
        c.tick === 0
          ? [{ kind: "limit", side: "sell", price: 10000, quantity: 20 }]
          : [],
    };
    const bidder: Bot = {
      id: "bidder",
      onTick: (c) =>
        c.tick === 0
          ? [{ kind: "limit", side: "buy", price: 9900, quantity: 20 }]
          : [],
    };
    const holder: Bot = {
      id: "holder",
      onTick: (c) =>
        c.tick === 1
          ? [
              { kind: "market", side: "buy", quantity: 10 },
              { kind: "stop", side: "sell", stopPrice: 9950, quantity: 10 },
            ]
          : [],
    };
    const dumper: Bot = {
      id: "dumper",
      onTick: (c) =>
        c.tick === 2 ? [{ kind: "market", side: "sell", quantity: 5 }] : [],
    };
    const runner = new BotRunner(book, [seller, bidder, holder, dumper], {
      tickSize: 5,
      seed: 1,
    });

    runner.step(0, 10000);
    runner.step(1, 10000);
    expect(runner.positionOf("holder")).toBe(10);
    expect(runner.positionOf("seller")).toBe(-10);

    runner.step(2, 10000);

    expect(runner.positions()).toEqual({
      seller: -10,
      bidder: 15,
      holder: 0,
      dumper: -5,
    });
    expect(book.pendingStops()).toBe(0);
  });
});

describe("Simulation: stop clusters form below support", () => {
  const sample = (bots: () => Bot[], seed: string) => {
    const driver = rangeDriver(seed);
    const book = new OrderBook({ tickSize: TICK });
    const runner = new BotRunner(book, bots(), { tickSize: TICK, seed });
    const shares: number[] = [];
    let stopsSeen = 0;
    let belowMarket = 0;
    let justUnderRound = 0;
    let sellStops = 0;

    for (let tick = 0; tick <= driver.ticks; tick++) {
      runner.step(tick, driver.fairValueAt(tick));
      const stops = book.stopOrders();
      const mid = book.midPrice() as number;
      if (stops.length >= 4)
        shares.push(findStopClusters(stops, 5 * TICK)[0].orders / stops.length);
      for (const s of stops) {
        stopsSeen += 1;
        if (s.stopPrice < mid) belowMarket += 1;
        if (s.stopPrice % 5000 >= 5000 - 4 * TICK) justUnderRound += 1;
        if (s.side === "sell") sellStops += 1;
      }
    }
    return {
      clusterShare: shares.reduce((a, b) => a + b, 0) / shares.length,
      belowMarketShare: belowMarket / stopsSeen,
      roundShare: justUnderRound / stopsSeen,
      allSells: sellStops === stopsSeen,
      stopsSeen,
    };
  };

  const retailCrowd = (): Bot[] => [...baseCrowd(), ...createRetailTraders(8)];
  const scatterCrowd = (): Bot[] => [
    ...baseCrowd(),
    ...Array.from(
      { length: 8 },
      (_, i) => new ScatterStopTrader(`retail-${i + 1}`),
    ),
  ];

  it("shows most resting stops bunched in one price band, far more than randomly placed stops would be", () => {
    for (const seed of ["a", "b", "c"]) {
      const retail = sample(retailCrowd, seed);
      const scattered = sample(scatterCrowd, seed);

      expect(retail.stopsSeen).toBeGreaterThan(200);
      expect(retail.clusterShare >= 0.5).toBe(true);
      expect(scattered.clusterShare <= 0.45).toBe(true);
    }
  });

  it("puts those stops under the market, as sell stops", () => {
    for (const seed of ["a", "b", "c"]) {
      const retail = sample(retailCrowd, seed);

      expect(retail.allSells).toBe(true);
      expect(retail.belowMarketShare >= 0.95).toBe(true);
    }
  });

  it("puts a big share of them just under round numbers, which randomly placed stops almost never are", () => {
    for (const seed of ["a", "b", "c"]) {
      expect(sample(retailCrowd, seed).roundShare > 0.2).toBe(true);
      expect(sample(scatterCrowd, seed).roundShare < 0.15).toBe(true);
    }
  });
});

describe("Simulation: all the bots together", () => {
  it("keeps bids and asks on every tick, with no rejected orders, in ranging and trending markets", () => {
    const drivers = [
      rangeDriver("a", 375),
      rangeDriver("b", 375),
      upDriver("a"),
      downDriver("a"),
    ];

    for (const driver of drivers) {
      const { snapshots, stats } = runSimulation(driver, fullEnsemble(), {
        tickSize: TICK,
      });
      const emptyTicks = snapshots.filter(
        (s) => s.bestBid === undefined || s.bestAsk === undefined,
      ).length;

      expect(emptyTicks).toBe(0);
      expect(stats.rejected).toBe(0);
    }
  });

  it("nets out to zero: every share one bot buys is a share another bot sells", () => {
    for (const driver of [rangeDriver("a"), upDriver("b"), downDriver("c")]) {
      const { positions } = runSimulation(driver, fullEnsemble(), {
        tickSize: TICK,
      });
      const total = Object.values(positions).reduce((sum, p) => sum + p, 0);

      expect(total).toBe(0);
    }
  });

  it("has trend followers riding the trend, and mean-reverters fighting it", () => {
    for (const seed of ["a", "b", "c"]) {
      const up = runSimulation(upDriver(seed), fullEnsemble(), {
        tickSize: TICK,
      }).positions;
      const down = runSimulation(downDriver(seed), fullEnsemble(), {
        tickSize: TICK,
      }).positions;

      expect(up["trend-1"]).toBe(10);
      expect(up["trend-2"]).toBe(8);
      expect(up["revert-1"]).toBe(-10);
      expect(down["trend-1"]).toBe(-10);
      expect(down["trend-2"]).toBe(-8);
      expect(down["revert-1"]).toBe(10);
    }
  });

  it("never lets a strategy bot's position grow past its order size", () => {
    const driver = upDriver("limits");
    const book = new OrderBook({ tickSize: TICK });
    const runner = new BotRunner(book, fullEnsemble(), {
      tickSize: TICK,
      seed: "limits",
    });
    let largest = 0;

    for (let tick = 0; tick <= driver.ticks; tick++) {
      runner.step(tick, driver.fairValueAt(tick));
      largest = Math.max(
        largest,
        Math.abs(runner.positionOf("trend-1")),
        Math.abs(runner.positionOf("revert-1")),
      );
    }

    expect(largest <= 10).toBe(true);
  });

  it("repeats exactly from the same seed, and replays from its event log, stops included", () => {
    const run = () =>
      runSimulation(rangeDriver("repeat", 150), fullEnsemble(), {
        tickSize: TICK,
      });
    const first = run();
    const second = run();
    const replayed = OrderBook.replay(first.book.recording());
    const fingerprint = (book: OrderBook) => ({
      depth: book.depth(),
      tape: book.tape(),
      stops: book.stopOrders(),
    });

    expect(first.book.tape().length).toBeGreaterThan(100);
    expect(fingerprint(second.book)).toEqual(fingerprint(first.book));
    expect(fingerprint(replayed)).toEqual(fingerprint(first.book));
  });
});
