import type { Side, StopOrder } from "./types";

export interface StopCluster {
  side: Side;
  from: number;
  to: number;
  orders: number;
  quantity: number;
}

export function findStopClusters(
  stops: readonly StopOrder[],
  bandSize: number,
): StopCluster[] {
  if (!(bandSize > 0)) throw new Error("bandSize must be above zero");

  const bands = new Map<string, StopCluster>();
  for (const stop of stops) {
    const index = Math.floor(stop.stopPrice / bandSize);
    const key = `${stop.side}:${index}`;
    const cluster = bands.get(key) ?? {
      side: stop.side,
      from: index * bandSize,
      to: (index + 1) * bandSize,
      orders: 0,
      quantity: 0,
    };
    cluster.orders += 1;
    cluster.quantity += stop.quantity;
    bands.set(key, cluster);
  }

  return [...bands.values()].sort(
    (a, b) => b.quantity - a.quantity || a.from - b.from,
  );
}
