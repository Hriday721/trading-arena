import type { MarketSnapshot } from "@arena/engine";

export type PriceDirection = "up" | "down" | "flat";
export type SessionStatus = "ready" | "running" | "paused" | "finished";

export interface NewsItem {
  tick: number;
  headline: string;
}

export function priceDirection(
  previous: number | undefined,
  current: number | undefined,
): PriceDirection {
  if (previous === undefined || current === undefined) return "flat";
  if (current > previous) return "up";
  if (current < previous) return "down";
  return "flat";
}

export function progressPercent(snapshot: MarketSnapshot | undefined): number {
  if (!snapshot) return 0;
  const done = (snapshot.tick + 1) / (snapshot.lastTick + 1);
  return Math.min(100, Math.max(0, done * 100));
}

export function sessionStatus(
  snapshot: MarketSnapshot | undefined,
  running: boolean,
): SessionStatus {
  if (snapshot?.finished) return "finished";
  if (running) return "running";
  return snapshot ? "paused" : "ready";
}

export function collectNews(history: readonly MarketSnapshot[]): NewsItem[] {
  return history.flatMap((snapshot) =>
    snapshot.news.map((event) => ({
      tick: snapshot.tick,
      headline: event.headline,
    })),
  );
}

export function latestTwoPrices(
  history: readonly MarketSnapshot[],
): [number | undefined, number | undefined] {
  const previous =
    history.length >= 2 ? history[history.length - 2].lastPrice : undefined;
  const current =
    history.length >= 1 ? history[history.length - 1].lastPrice : undefined;
  return [previous, current];
}
