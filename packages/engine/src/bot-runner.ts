import type { Bot, BotAction, BotContext, OpenOrder } from "./bot";
import { OrderBook } from "./order-book";
import { SeededRandom } from "./random";
import type { ScenarioDriver } from "./scenario-driver";
import type { Trade } from "./types";

export interface RunnerOptions {
  tickSize: number;
  seed: string | number;
}

export interface RunnerStats {
  placed: number;
  rejected: number;
  cancelled: number;
  trades: number;
}

export class BotRunner {
  readonly book: OrderBook;
  readonly stats: RunnerStats = {
    placed: 0,
    rejected: 0,
    cancelled: 0,
    trades: 0,
  };
  private readonly bots: readonly Bot[];
  private readonly options: RunnerOptions;
  private readonly streams = new Map<string, SeededRandom>();
  private readonly counters = new Map<string, number>();
  private readonly open = new Map<string, OpenOrder[]>();
  private readonly holdings = new Map<string, number>();

  constructor(book: OrderBook, bots: readonly Bot[], options: RunnerOptions) {
    this.book = book;
    this.bots = bots;
    this.options = options;
    const ids = new Set<string>();
    for (const bot of bots) {
      if (ids.has(bot.id)) throw new Error(`Two bots share the id "${bot.id}"`);
      ids.add(bot.id);
      this.streams.set(
        bot.id,
        new SeededRandom(options.seed).fork(`bot:${bot.id}`),
      );
      this.holdings.set(bot.id, 0);
    }
  }

  positionOf(botId: string): number {
    return this.holdings.get(botId) ?? 0;
  }

  positions(): Record<string, number> {
    return Object.fromEntries(this.holdings);
  }

  step(tick: number, fairValue: number): number {
    const tradesBefore = this.stats.trades;
    for (const bot of this.bots) {
      const openOrders = this.refreshOpenOrders(bot.id);
      const context: BotContext = {
        tick,
        fairValue,
        referencePrice:
          this.book.midPrice() ?? this.book.lastPrice() ?? fairValue,
        tickSize: this.options.tickSize,
        book: this.book,
        random: this.streams.get(bot.id) as SeededRandom,
        openOrders,
        position: this.positionOf(bot.id),
      };
      for (const action of bot.onTick(context))
        this.apply(bot.id, tick, action);
    }
    return this.stats.trades - tradesBefore;
  }

  private refreshOpenOrders(botId: string): OpenOrder[] {
    const stillOpen = (this.open.get(botId) ?? []).filter((order) =>
      this.book.hasOrder(order.id),
    );
    this.open.set(botId, stillOpen);
    return [...stillOpen];
  }

  private apply(botId: string, tick: number, action: BotAction): void {
    if (action.kind === "cancel") {
      if (this.book.cancel(action.orderId)) this.stats.cancelled += 1;
      return;
    }

    const number = (this.counters.get(botId) ?? 0) + 1;
    this.counters.set(botId, number);
    const base = {
      id: `${botId}:${number}`,
      traderId: botId,
      side: action.side,
      quantity: action.quantity,
      timestamp: tick,
    } as const;

    let result;
    if (action.kind === "limit")
      result = this.book.place({ ...base, type: "limit", price: action.price });
    else if (action.kind === "stop")
      result = this.book.place({
        ...base,
        type: "stop",
        stopPrice: action.stopPrice,
      });
    else result = this.book.place({ ...base, type: "market" });

    if (!result.ok) {
      this.stats.rejected += 1;
      return;
    }
    this.stats.placed += 1;
    this.stats.trades += result.trades.length;
    this.recordHoldings(result.trades);
    if (action.kind !== "market" && this.book.hasOrder(base.id)) {
      this.open.get(botId)?.push({ id: base.id, placedTick: tick });
    }
  }

  private recordHoldings(trades: readonly Trade[]): void {
    for (const trade of trades) {
      this.addHolding(trade.buyOrderId, trade.quantity);
      this.addHolding(trade.sellOrderId, -trade.quantity);
    }
  }

  private addHolding(orderId: string, change: number): void {
    const botId = orderId.slice(0, orderId.lastIndexOf(":"));
    const current = this.holdings.get(botId);
    if (current !== undefined) this.holdings.set(botId, current + change);
  }
}

export interface TickSnapshot {
  tick: number;
  fairValue: number;
  bestBid: number | undefined;
  bestAsk: number | undefined;
  midPrice: number | undefined;
  lastPrice: number | undefined;
  spread: number | undefined;
  trades: number;
  pendingStops: number;
}

export interface SimulationOptions {
  tickSize: number;
  seed?: string | number;
}

export interface SimulationResult {
  book: OrderBook;
  snapshots: TickSnapshot[];
  stats: RunnerStats;
  positions: Record<string, number>;
}

export function runSimulation(
  driver: ScenarioDriver,
  bots: readonly Bot[],
  options: SimulationOptions,
): SimulationResult {
  const book = new OrderBook({ tickSize: options.tickSize });
  const runner = new BotRunner(book, bots, {
    tickSize: options.tickSize,
    seed: options.seed ?? driver.scenario.seed,
  });
  const snapshots: TickSnapshot[] = [];

  for (let tick = 0; tick <= driver.ticks; tick++) {
    const fairValue = driver.fairValueAt(tick);
    const trades = runner.step(tick, fairValue);
    snapshots.push({
      tick,
      fairValue,
      bestBid: book.bestBid(),
      bestAsk: book.bestAsk(),
      midPrice: book.midPrice(),
      lastPrice: book.lastPrice(),
      spread: book.spread(),
      trades,
      pendingStops: book.pendingStops(),
    });
  }
  return {
    book,
    snapshots,
    stats: { ...runner.stats },
    positions: runner.positions(),
  };
}
