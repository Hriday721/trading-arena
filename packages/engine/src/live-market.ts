import type { Bot } from "./bot";
import { BotRunner } from "./bot-runner";
import { buildCandles } from "./candles";
import type { Candle } from "./candles";
import { OrderBook } from "./order-book";
import type { Scenario, ScenarioEvent } from "./scenario";
import { ScenarioDriver } from "./scenario-driver";

export interface LiveMarketOptions {
  scenario: Scenario;
  createBots: () => Bot[];
  tickSize: number;
}

export interface MarketSnapshot {
  tick: number;
  lastTick: number;
  finished: boolean;
  fairValue: number;
  lastPrice: number | undefined;
  bestBid: number | undefined;
  bestAsk: number | undefined;
  midPrice: number | undefined;
  spread: number | undefined;
  tradesThisTick: number;
  totalTrades: number;
  news: ScenarioEvent[];
}

export class LiveMarket {
  private readonly options: LiveMarketOptions;
  private scenario: Scenario;
  private driver: ScenarioDriver;
  private book: OrderBook;
  private runner: BotRunner;
  private nextTick = 0;
  private totalTrades = 0;
  private snapshots: MarketSnapshot[] = [];

  constructor(options: LiveMarketOptions) {
    this.options = options;
    this.scenario = options.scenario;
    this.driver = new ScenarioDriver(this.scenario);
    this.book = new OrderBook({ tickSize: options.tickSize });
    this.runner = this.createRunner();
  }

  get lastTick(): number {
    return this.driver.ticks;
  }

  get finished(): boolean {
    return this.nextTick > this.driver.ticks;
  }

  get seed(): string | number {
    return this.scenario.seed;
  }

  get title(): string {
    return this.scenario.title;
  }

  get orderBook(): OrderBook {
    return this.book;
  }

  snapshot(): MarketSnapshot | undefined {
    return this.snapshots[this.snapshots.length - 1];
  }

  history(): readonly MarketSnapshot[] {
    return this.snapshots;
  }

  candles(periodTicks: number): Candle[] {
    const latest = this.snapshot();
    if (!latest) return [];
    return buildCandles(this.book.tape(), {
      periodTicks,
      lastTick: latest.tick,
    });
  }

  step(): MarketSnapshot | undefined {
    if (this.finished) return undefined;

    const tick = this.nextTick;
    const fairValue = this.driver.fairValueAt(tick);
    const tradesThisTick = this.runner.step(tick, fairValue);
    this.totalTrades += tradesThisTick;
    this.nextTick += 1;

    const snapshot: MarketSnapshot = {
      tick,
      lastTick: this.driver.ticks,
      finished: this.finished,
      fairValue,
      lastPrice: this.book.lastPrice(),
      bestBid: this.book.bestBid(),
      bestAsk: this.book.bestAsk(),
      midPrice: this.book.midPrice(),
      spread: this.book.spread(),
      tradesThisTick,
      totalTrades: this.totalTrades,
      news: this.driver.newsAt(tick),
    };
    this.snapshots.push(snapshot);
    return snapshot;
  }

  reset(seed?: string | number): void {
    if (seed !== undefined) this.scenario = { ...this.scenario, seed };
    this.driver = new ScenarioDriver(this.scenario);
    this.book = new OrderBook({ tickSize: this.options.tickSize });
    this.runner = this.createRunner();
    this.nextTick = 0;
    this.totalTrades = 0;
    this.snapshots = [];
  }

  private createRunner(): BotRunner {
    return new BotRunner(this.book, this.options.createBots(), {
      tickSize: this.options.tickSize,
      seed: this.scenario.seed,
    });
  }
}
