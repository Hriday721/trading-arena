export function mean(values: readonly number[]): number {
  if (values.length === 0) throw new Error("mean() needs at least one value");
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function standardDeviation(values: readonly number[]): number {
  const average = mean(values);
  return Math.sqrt(
    values.reduce((sum, value) => sum + (value - average) ** 2, 0) /
      values.length,
  );
}

function standardisedMoment(values: readonly number[], power: number): number {
  const average = mean(values);
  const spread = standardDeviation(values);
  if (spread === 0) return Number.NaN;
  return (
    values.reduce(
      (sum, value) => sum + ((value - average) / spread) ** power,
      0,
    ) / values.length
  );
}

export function skewness(values: readonly number[]): number {
  return standardisedMoment(values, 3);
}

export function excessKurtosis(values: readonly number[]): number {
  return standardisedMoment(values, 4) - 3;
}

export function autocorrelation(
  values: readonly number[],
  lag: number,
): number {
  if (!Number.isInteger(lag) || lag < 1)
    throw new Error("lag must be a whole number of at least 1");
  if (values.length <= lag + 1)
    throw new Error("autocorrelation() needs more values than the lag");
  const average = mean(values);
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < values.length; i++) {
    denominator += (values[i] - average) ** 2;
    if (i + lag < values.length)
      numerator += (values[i] - average) * (values[i + lag] - average);
  }
  return denominator === 0 ? Number.NaN : numerator / denominator;
}

export interface ReturnReport {
  count: number;
  mean: number;
  standardDeviation: number;
  skewness: number;
  excessKurtosis: number;
  returnAutocorrelation: number;
  absoluteReturnAutocorrelation: number[];
}

export function describeReturns(
  returns: readonly number[],
  absoluteLags = 5,
): ReturnReport {
  if (returns.length < absoluteLags + 2)
    throw new Error("describeReturns() needs more returns");
  const absolute = returns.map((value) => Math.abs(value));
  return {
    count: returns.length,
    mean: mean(returns),
    standardDeviation: standardDeviation(returns),
    skewness: skewness(returns),
    excessKurtosis: excessKurtosis(returns),
    returnAutocorrelation: autocorrelation(returns, 1),
    absoluteReturnAutocorrelation: Array.from(
      { length: absoluteLags },
      (_, i) => autocorrelation(absolute, i + 1),
    ),
  };
}
