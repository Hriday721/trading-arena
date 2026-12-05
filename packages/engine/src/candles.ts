import type { Trade } from "./types";

export interface Candle {
  index: number;
  startTick: number;
  endTick: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  trades: number;
  vwap: number | undefined;
}

export interface CandleOptions {
  periodTicks: number;
  lastTick?: number;
}

export function buildCandles(
  trades: readonly Trade[],
  options: CandleOptions,
): Candle[] {
  const { periodTicks, lastTick } = options;
  if (!Number.isInteger(periodTicks) || periodTicks < 1) {
    throw new Error("periodTicks must be a whole number of at least 1");
  }
  if (trades.length === 0) return [];

  const ordered = [...trades].sort((a, b) => a.sequence - b.sequence);
  const byPeriod = new Map<number, Trade[]>();
  for (const trade of ordered) {
    const index = Math.floor(trade.timestamp / periodTicks);
    const group = byPeriod.get(index);
    if (group) group.push(trade);
    else byPeriod.set(index, [trade]);
  }

  const firstIndex = Math.floor(ordered[0].timestamp / periodTicks);
  const lastTradeIndex = Math.floor(
    ordered[ordered.length - 1].timestamp / periodTicks,
  );
  const finalIndex = Math.max(
    lastTradeIndex,
    lastTick === undefined ? 0 : Math.floor(lastTick / periodTicks),
  );

  const candles: Candle[] = [];
  let previousClose = ordered[0].price;
  for (let index = firstIndex; index <= finalIndex; index++) {
    const startTick = index * periodTicks;
    const group = byPeriod.get(index);

    if (!group) {
      candles.push({
        index,
        startTick,
        endTick: startTick + periodTicks - 1,
        open: previousClose,
        high: previousClose,
        low: previousClose,
        close: previousClose,
        volume: 0,
        trades: 0,
        vwap: undefined,
      });
      continue;
    }

    let high = -Infinity;
    let low = Infinity;
    let volume = 0;
    let turnover = 0;
    for (const trade of group) {
      high = Math.max(high, trade.price);
      low = Math.min(low, trade.price);
      volume += trade.quantity;
      turnover += trade.price * trade.quantity;
    }
    const close = group[group.length - 1].price;
    candles.push({
      index,
      startTick,
      endTick: startTick + periodTicks - 1,
      open: group[0].price,
      high,
      low,
      close,
      volume,
      trades: group.length,
      vwap: turnover / volume,
    });
    previousClose = close;
  }
  return candles;
}

export function closeToCloseReturns(candles: readonly Candle[]): number[] {
  return candles
    .slice(1)
    .map((candle, i) => Math.log(candle.close / candles[i].close));
}
