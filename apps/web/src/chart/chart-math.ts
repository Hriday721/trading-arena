import type { Candle } from "@arena/engine";

export function linearScale(
  domain: readonly [number, number],
  range: readonly [number, number],
): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  if (span === 0) return () => (r0 + r1) / 2;
  return (value) => r0 + ((value - d0) / span) * (r1 - r0);
}

export function paddedPriceDomain(
  candles: readonly Candle[],
  extra: readonly number[] = [],
  padding = 0.08,
): [number, number] {
  const values = [
    ...candles.flatMap((candle) => [candle.high, candle.low]),
    ...extra,
  ];
  if (values.length === 0) return [0, 1];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const margin = (high - low || Math.abs(high) * 0.001 || 1) * padding;
  return [low - margin, high + margin];
}

export function niceTicks(
  domain: readonly [number, number],
  target = 5,
): number[] {
  const [low, high] = domain;
  const rough = (high - low) / target;
  if (!(rough > 0)) return [low];
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const residual = rough / magnitude;
  const factor = residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 5 ? 5 : 10;
  const step = factor * magnitude;
  const ticks: number[] = [];
  const first = Math.ceil(low / step - 1e-9);
  for (let i = first; i * step <= high + step * 1e-9; i++) {
    ticks.push(Number((i * step).toPrecision(12)));
  }
  return ticks;
}

export function timeAxisTicks(lastTick: number): number[] {
  const steps = [1, 2, 5, 10, 15, 20, 25, 30, 60, 120, 240];
  const step = steps.find((candidate) => lastTick / candidate <= 8) ?? 240;
  const ticks: number[] = [];
  for (let tick = 0; tick <= lastTick; tick += step) ticks.push(tick);
  const last = ticks[ticks.length - 1];
  if (last !== lastTick) {
    if (lastTick - last < step * 0.4) ticks.pop();
    ticks.push(lastTick);
  }
  return ticks;
}

export function candleBodyWidth(
  plotWidth: number,
  lastTick: number,
  periodTicks: number,
): number {
  const slot = (plotWidth / Math.max(lastTick, 1)) * periodTicks;
  return Math.max(1, slot * 0.68);
}

export function tickAtX(
  x: number,
  left: number,
  width: number,
  lastTick: number,
): number {
  const fraction = (x - left) / width;
  return Math.min(lastTick, Math.max(0, fraction * lastTick));
}

export function candleAtTick(
  candles: readonly Candle[],
  tick: number,
  periodTicks: number,
): Candle | undefined {
  const index = Math.floor(tick / periodTicks);
  return candles.find((candle) => candle.index === index);
}

export function candleDirection(candle: Candle): "up" | "down" {
  return candle.close >= candle.open ? "up" : "down";
}

export function periodLabel(periodTicks: number, tickSeconds: number): string {
  const seconds = periodTicks * tickSeconds;
  return seconds % 60 === 0 ? `${seconds / 60}m` : `${seconds}s`;
}

export function round2(value: number): number {
  return Number(value.toFixed(2));
}
