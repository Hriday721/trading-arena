import type { OrderBook } from "./order-book";
import type { SeededRandom } from "./random";
import type { Side } from "./types";

export type BotAction =
  | { kind: "limit"; side: Side; price: number; quantity: number }
  | { kind: "market"; side: Side; quantity: number }
  | { kind: "stop"; side: Side; stopPrice: number; quantity: number }
  | { kind: "cancel"; orderId: string };

export interface OpenOrder {
  id: string;
  placedTick: number;
}

export type BookView = Pick<
  OrderBook,
  | "bestBid"
  | "bestAsk"
  | "midPrice"
  | "lastPrice"
  | "spread"
  | "depth"
  | "restingQuantity"
>;

export interface BotContext {
  tick: number;
  fairValue: number;
  referencePrice: number;
  tickSize: number;
  book: BookView;
  random: SeededRandom;
  openOrders: readonly OpenOrder[];
  position: number;
}

export interface Bot {
  readonly id: string;
  onTick(context: BotContext): BotAction[];
}

export function floorToTick(price: number, tickSize: number): number {
  return Math.max(tickSize, Math.floor(price / tickSize + 1e-9) * tickSize);
}

export function ceilToTick(price: number, tickSize: number): number {
  return Math.max(tickSize, Math.ceil(price / tickSize - 1e-9) * tickSize);
}
