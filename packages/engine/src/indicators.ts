export function average(values: readonly number[]): number {
  if (values.length === 0)
    throw new Error("average() needs at least one value");
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function movingAverage(
  values: readonly number[],
  count: number,
): number | undefined {
  if (!Number.isInteger(count) || count < 1)
    throw new Error("count must be a whole number of at least 1");
  if (values.length < count) return undefined;
  return average(values.slice(values.length - count));
}

export function roundNumberBelow(price: number, step: number): number {
  if (!(step > 0)) throw new Error("step must be above zero");
  return Math.floor(price / step + 1e-9) * step;
}

export function roundNumberAbove(price: number, step: number): number {
  if (!(step > 0)) throw new Error("step must be above zero");
  return Math.ceil(price / step - 1e-9) * step;
}
