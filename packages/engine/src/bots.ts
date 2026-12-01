import { ceilToTick, floorToTick } from "./bot";
import type { Bot, BotAction, BotContext } from "./bot";
import type { Side } from "./types";

function requireWhole(name: string, value: number, minimum: number): void {
  if (!Number.isInteger(value) || value < minimum) {
    throw new Error(`${name} must be a whole number of at least ${minimum}`);
  }
}

function requireProbability(name: string, value: number): void {
  if (!(value >= 0 && value <= 1)) {
    throw new Error(`${name} must be a number from 0 to 1`);
  }
}

export interface NoiseConfig {
  activity: number;
  marketOrderShare: number;
  maxSize: number;
  maxOffsetTicks: number;
  maxAgeTicks: number;
}

const DEFAULT_NOISE: NoiseConfig = {
  activity: 0.5,
  marketOrderShare: 0.3,
  maxSize: 10,
  maxOffsetTicks: 8,
  maxAgeTicks: 5,
};

export class NoiseTrader implements Bot {
  readonly id: string;
  private readonly config: NoiseConfig;

  constructor(id: string, config: Partial<NoiseConfig> = {}) {
    this.id = id;
    this.config = { ...DEFAULT_NOISE, ...config };
    requireProbability("activity", this.config.activity);
    requireProbability("marketOrderShare", this.config.marketOrderShare);
    requireWhole("maxSize", this.config.maxSize, 1);
    requireWhole("maxOffsetTicks", this.config.maxOffsetTicks, 0);
    requireWhole("maxAgeTicks", this.config.maxAgeTicks, 1);
  }

  onTick(context: BotContext): BotAction[] {
    const actions: BotAction[] = [];
    for (const order of context.openOrders) {
      if (context.tick - order.placedTick >= this.config.maxAgeTicks) {
        actions.push({ kind: "cancel", orderId: order.id });
      }
    }

    if (!context.random.chance(this.config.activity)) return actions;

    const side: Side = context.random.chance(0.5) ? "buy" : "sell";
    const quantity = context.random.int(1, this.config.maxSize);

    if (context.random.chance(this.config.marketOrderShare)) {
      actions.push({ kind: "market", side, quantity });
      return actions;
    }

    const offset =
      context.random.int(0, this.config.maxOffsetTicks) * context.tickSize;
    const price =
      side === "buy"
        ? floorToTick(context.referencePrice - offset, context.tickSize)
        : ceilToTick(context.referencePrice + offset, context.tickSize);
    actions.push({ kind: "limit", side, price, quantity });
    return actions;
  }
}

export function createNoiseTraders(
  count: number,
  config: Partial<NoiseConfig> = {},
): NoiseTrader[] {
  requireWhole("count", count, 0);
  return Array.from(
    { length: count },
    (_, i) => new NoiseTrader(`noise-${i + 1}`, config),
  );
}

export interface MarketMakerConfig {
  halfSpreadTicks: number;
  levels: number;
  levelSpacingTicks: number;
  quantityPerLevel: number;
}

const DEFAULT_MARKET_MAKER: MarketMakerConfig = {
  halfSpreadTicks: 5,
  levels: 5,
  levelSpacingTicks: 2,
  quantityPerLevel: 40,
};

export class MarketMaker implements Bot {
  readonly id: string;
  private readonly config: MarketMakerConfig;

  constructor(id: string, config: Partial<MarketMakerConfig> = {}) {
    this.id = id;
    this.config = { ...DEFAULT_MARKET_MAKER, ...config };
    requireWhole("halfSpreadTicks", this.config.halfSpreadTicks, 1);
    requireWhole("levels", this.config.levels, 1);
    requireWhole("levelSpacingTicks", this.config.levelSpacingTicks, 1);
    requireWhole("quantityPerLevel", this.config.quantityPerLevel, 1);
  }

  onTick(context: BotContext): BotAction[] {
    const actions: BotAction[] = context.openOrders.map((order) => ({
      kind: "cancel",
      orderId: order.id,
    }));
    const { halfSpreadTicks, levels, levelSpacingTicks, quantityPerLevel } =
      this.config;

    for (let level = 0; level < levels; level++) {
      const distance =
        (halfSpreadTicks + level * levelSpacingTicks) * context.tickSize;
      if (context.fairValue - distance >= context.tickSize) {
        actions.push({
          kind: "limit",
          side: "buy",
          price: floorToTick(context.fairValue - distance, context.tickSize),
          quantity: quantityPerLevel,
        });
      }
      actions.push({
        kind: "limit",
        side: "sell",
        price: ceilToTick(context.fairValue + distance, context.tickSize),
        quantity: quantityPerLevel,
      });
    }
    return actions;
  }
}
