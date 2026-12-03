import { ceilToTick, floorToTick } from "./bot";
import type { Bot, BotAction, BotContext } from "./bot";
import {
  average,
  movingAverage,
  roundNumberAbove,
  roundNumberBelow,
} from "./indicators";

function requireWhole(name: string, value: number, minimum: number): void {
  if (!Number.isInteger(value) || value < minimum) {
    throw new Error(`${name} must be a whole number of at least ${minimum}`);
  }
}

function requirePositive(name: string, value: number): void {
  if (!(value > 0)) {
    throw new Error(`${name} must be a number above zero`);
  }
}

function exitOrder(position: number): BotAction {
  return {
    kind: "market",
    side: position > 0 ? "sell" : "buy",
    quantity: Math.abs(position),
  };
}

export interface TrendFollowerConfig {
  fastTicks: number;
  slowTicks: number;
  entryThreshold: number;
  size: number;
}

const DEFAULT_TREND: TrendFollowerConfig = {
  fastTicks: 5,
  slowTicks: 20,
  entryThreshold: 0.0005,
  size: 10,
};

export class TrendFollower implements Bot {
  readonly id: string;
  private readonly config: TrendFollowerConfig;
  private readonly prices: number[] = [];

  constructor(id: string, config: Partial<TrendFollowerConfig> = {}) {
    this.id = id;
    this.config = { ...DEFAULT_TREND, ...config };
    requireWhole("fastTicks", this.config.fastTicks, 1);
    requireWhole("slowTicks", this.config.slowTicks, 2);
    requirePositive("entryThreshold", this.config.entryThreshold);
    requireWhole("size", this.config.size, 1);
    if (this.config.fastTicks >= this.config.slowTicks) {
      throw new Error("fastTicks must be smaller than slowTicks");
    }
  }

  onTick(context: BotContext): BotAction[] {
    const { fastTicks, slowTicks, entryThreshold, size } = this.config;
    this.prices.push(context.referencePrice);
    if (this.prices.length > slowTicks) this.prices.shift();

    const fast = movingAverage(this.prices, fastTicks);
    if (fast === undefined || this.prices.length < slowTicks) return [];
    const signal = fast / average(this.prices) - 1;

    if (context.position === 0) {
      if (signal > entryThreshold)
        return [{ kind: "market", side: "buy", quantity: size }];
      if (signal < -entryThreshold)
        return [{ kind: "market", side: "sell", quantity: size }];
      return [];
    }
    if (context.position > 0 && signal < 0)
      return [exitOrder(context.position)];
    if (context.position < 0 && signal > 0)
      return [exitOrder(context.position)];
    return [];
  }
}

export interface MeanReverterConfig {
  lookbackTicks: number;
  entryThreshold: number;
  exitBand: number;
  size: number;
}

const DEFAULT_REVERTER: MeanReverterConfig = {
  lookbackTicks: 20,
  entryThreshold: 0.001,
  exitBand: 0.0002,
  size: 10,
};

export class MeanReverter implements Bot {
  readonly id: string;
  private readonly config: MeanReverterConfig;
  private readonly prices: number[] = [];

  constructor(id: string, config: Partial<MeanReverterConfig> = {}) {
    this.id = id;
    this.config = { ...DEFAULT_REVERTER, ...config };
    requireWhole("lookbackTicks", this.config.lookbackTicks, 2);
    requirePositive("entryThreshold", this.config.entryThreshold);
    if (
      !(
        this.config.exitBand >= 0 &&
        this.config.exitBand < this.config.entryThreshold
      )
    ) {
      throw new Error(
        "exitBand must be zero or more, and smaller than entryThreshold",
      );
    }
    requireWhole("size", this.config.size, 1);
  }

  onTick(context: BotContext): BotAction[] {
    const { lookbackTicks, entryThreshold, exitBand, size } = this.config;
    this.prices.push(context.referencePrice);
    if (this.prices.length > lookbackTicks) this.prices.shift();
    if (this.prices.length < lookbackTicks) return [];

    const deviation = context.referencePrice / average(this.prices) - 1;

    if (context.position === 0) {
      if (deviation > entryThreshold)
        return [{ kind: "market", side: "sell", quantity: size }];
      if (deviation < -entryThreshold)
        return [{ kind: "market", side: "buy", quantity: size }];
      return [];
    }
    if (context.position > 0 && deviation >= -exitBand)
      return [exitOrder(context.position)];
    if (context.position < 0 && deviation <= exitBand)
      return [exitOrder(context.position)];
    return [];
  }
}

export interface RetailConfig {
  direction: "long" | "short";
  entryChance: number;
  minSize: number;
  maxSize: number;
  swingLookback: number;
  roundNumberStep: number;
  maxBufferTicks: number;
  minDistanceTicks: number;
  maxHoldTicks: number;
  cooldownTicks: number;
}

const DEFAULT_RETAIL: RetailConfig = {
  direction: "long",
  entryChance: 0.05,
  minSize: 5,
  maxSize: 15,
  swingLookback: 20,
  roundNumberStep: 5000,
  maxBufferTicks: 3,
  minDistanceTicks: 3,
  maxHoldTicks: 40,
  cooldownTicks: 10,
};

export class RetailStopTrader implements Bot {
  readonly id: string;
  private readonly config: RetailConfig;
  private readonly prices: number[] = [];
  private entryTick: number | undefined;
  private cooldownUntil = -1;

  constructor(id: string, config: Partial<RetailConfig> = {}) {
    this.id = id;
    this.config = { ...DEFAULT_RETAIL, ...config };
    if (this.config.direction !== "long" && this.config.direction !== "short") {
      throw new Error('direction must be "long" or "short"');
    }
    if (!(this.config.entryChance >= 0 && this.config.entryChance <= 1)) {
      throw new Error("entryChance must be a number from 0 to 1");
    }
    requireWhole("minSize", this.config.minSize, 1);
    requireWhole("maxSize", this.config.maxSize, this.config.minSize);
    requireWhole("swingLookback", this.config.swingLookback, 2);
    requirePositive("roundNumberStep", this.config.roundNumberStep);
    requireWhole("maxBufferTicks", this.config.maxBufferTicks, 1);
    requireWhole("minDistanceTicks", this.config.minDistanceTicks, 1);
    requireWhole("maxHoldTicks", this.config.maxHoldTicks, 1);
    requireWhole("cooldownTicks", this.config.cooldownTicks, 0);
  }

  onTick(context: BotContext): BotAction[] {
    const config = this.config;
    this.prices.push(context.referencePrice);
    if (this.prices.length > config.swingLookback) this.prices.shift();

    if (context.position !== 0 && this.entryTick === undefined)
      this.entryTick = context.tick;
    if (context.position === 0 && this.entryTick !== undefined) {
      this.entryTick = undefined;
      this.cooldownUntil = context.tick + config.cooldownTicks;
    }

    const cancels: BotAction[] = context.openOrders.map((order) => ({
      kind: "cancel",
      orderId: order.id,
    }));

    if (context.position !== 0) {
      if (
        this.entryTick !== undefined &&
        context.tick - this.entryTick >= config.maxHoldTicks
      ) {
        return [...cancels, exitOrder(context.position)];
      }
      return context.openOrders.length === 0
        ? [this.protectiveStop(context)]
        : [];
    }

    if (
      context.tick < this.cooldownUntil ||
      !context.random.chance(config.entryChance)
    )
      return cancels;

    const quantity = context.random.int(config.minSize, config.maxSize);
    return [
      ...cancels,
      {
        kind: "market",
        side: config.direction === "long" ? "buy" : "sell",
        quantity,
      },
    ];
  }

  private protectiveStop(context: BotContext): BotAction {
    const config = this.config;
    const tick = context.tickSize;
    const price = context.referencePrice;
    const buffer = context.random.int(1, config.maxBufferTicks) * tick;
    const quantity = Math.abs(context.position);

    if (config.direction === "long") {
      const support = Math.max(
        Math.min(...this.prices),
        roundNumberBelow(price, config.roundNumberStep),
      );
      const stopPrice = Math.min(
        floorToTick(support - buffer, tick),
        floorToTick(price - config.minDistanceTicks * tick, tick),
      );
      return { kind: "stop", side: "sell", stopPrice, quantity };
    }

    const resistance = Math.min(
      Math.max(...this.prices),
      roundNumberAbove(price, config.roundNumberStep),
    );
    const stopPrice = Math.max(
      ceilToTick(resistance + buffer, tick),
      ceilToTick(price + config.minDistanceTicks * tick, tick),
    );
    return { kind: "stop", side: "buy", stopPrice, quantity };
  }
}

export function createRetailTraders(
  count: number,
  config: Partial<RetailConfig> = {},
): RetailStopTrader[] {
  requireWhole("count", count, 0);
  return Array.from(
    { length: count },
    (_, i) => new RetailStopTrader(`retail-${i + 1}`, config),
  );
}
