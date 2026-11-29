import type { SeededRandom } from "./random";

export function randomWalk(
  random: SeededRandom,
  start: number,
  steps: number,
  volatility: number,
  drift = 0,
): number[] {
  if (!(start > 0)) throw new Error("start must be above zero");
  if (!Number.isInteger(steps) || steps < 0)
    throw new Error("steps must be a whole number, zero or more");
  if (!(volatility >= 0)) throw new Error("volatility must be zero or more");

  const prices = [start];
  let price = start;
  for (let i = 0; i < steps; i++) {
    const logReturn =
      drift - 0.5 * volatility * volatility + volatility * random.normal();
    price *= Math.exp(logReturn);
    prices.push(price);
  }
  return prices;
}
