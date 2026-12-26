/**
 * Core vocabulary for the telemetry analyzer.
 *
 * Everything operates on a time series: a sequence of samples, each a timestamp
 * paired with a measured value (a rate like requests per second, bytes per second,
 * CPU load, and so on). Timestamps are plain numbers in seconds; they need not be
 * evenly spaced, which is why most operations account for the actual gap between
 * samples rather than assuming a fixed step.
 */

/** A single measurement at a point in time. */
export interface Sample {
  /** Timestamp, in seconds. */
  t: number;
  /** Measured value at that time. */
  value: number;
}

/** A time series: samples in strictly increasing timestamp order. */
export type Series = Sample[];

/** A closed time window [start, end]. */
export interface Window {
  start: number;
  end: number;
}

/** Throw unless the series is non-empty and strictly increasing in time. */
export function assertValidSeries(series: Series): void {
  if (series.length === 0) {
    throw new Error("Series must have at least one sample.");
  }
  for (let i = 1; i < series.length; i += 1) {
    if (!(series[i].t > series[i - 1].t)) {
      throw new Error("Series timestamps must be strictly increasing.");
    }
  }
}

/** Total time span covered by the series. */
export function duration(series: Series): number {
  if (series.length < 2) return 0;
  return series[series.length - 1].t - series[0].t;
}
