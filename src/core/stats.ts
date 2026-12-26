/**
 * Summary statistics for telemetry.
 *
 * Averages hide the tail, and the tail is where incidents live, so alongside the
 * mean these report percentiles - p50, p95, p99 - computed by linear interpolation
 * between ranks (the same convention as numpy's default and most dashboards). A
 * rolling window applies any of these over a trailing span of samples, which is how
 * a live "p95 over the last N points" line is produced.
 */
import { assertValidSeries, Series } from "./types";
import { values as seriesValues } from "./series";

export function min(series: Series): number {
  assertValidSeries(series);
  return Math.min(...seriesValues(series));
}

export function max(series: Series): number {
  assertValidSeries(series);
  return Math.max(...seriesValues(series));
}

export function mean(series: Series): number {
  assertValidSeries(series);
  const vs = seriesValues(series);
  return vs.reduce((s, v) => s + v, 0) / vs.length;
}

/**
 * The p-th percentile of a list (p in [0, 100]) by linear interpolation between
 * the two closest ranks.
 */
export function percentileOf(input: readonly number[], p: number): number {
  if (input.length === 0) throw new Error("percentile of an empty list.");
  if (!(p >= 0 && p <= 100)) throw new Error("p must be in [0, 100].");
  const sorted = [...input].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const frac = rank - lo;
  if (lo + 1 >= sorted.length) return sorted[lo];
  return sorted[lo] + frac * (sorted[lo + 1] - sorted[lo]);
}

/** The p-th percentile of a series' values. */
export function percentile(series: Series, p: number): number {
  assertValidSeries(series);
  return percentileOf(seriesValues(series), p);
}

export interface Summary {
  count: number;
  min: number;
  max: number;
  mean: number;
  p50: number;
  p95: number;
  p99: number;
}

/** A one-shot summary of a series' values. */
export function summary(series: Series): Summary {
  assertValidSeries(series);
  const vs = seriesValues(series);
  return {
    count: vs.length,
    min: Math.min(...vs),
    max: Math.max(...vs),
    mean: vs.reduce((s, v) => s + v, 0) / vs.length,
    p50: percentileOf(vs, 50),
    p95: percentileOf(vs, 95),
    p99: percentileOf(vs, 99),
  };
}

function requireWindow(windowSize: number): void {
  if (!Number.isInteger(windowSize) || windowSize < 1) {
    throw new Error("windowSize must be a positive integer.");
  }
}

/**
 * Apply `fn` over a trailing window of `windowSize` samples at each point (fewer at
 * the very start), producing a new series. Used for live rolling statistics.
 */
export function rolling(
  series: Series,
  windowSize: number,
  fn: (window: number[]) => number,
): Series {
  assertValidSeries(series);
  requireWindow(windowSize);
  const out: Series = [];
  for (let i = 0; i < series.length; i += 1) {
    const lo = Math.max(0, i - windowSize + 1);
    const win: number[] = [];
    for (let j = lo; j <= i; j += 1) win.push(series[j].value);
    out.push({ t: series[i].t, value: fn(win) });
  }
  return out;
}

export function rollingMean(series: Series, windowSize: number): Series {
  return rolling(series, windowSize, (w) => w.reduce((s, v) => s + v, 0) / w.length);
}

export function rollingMax(series: Series, windowSize: number): Series {
  return rolling(series, windowSize, (w) => Math.max(...w));
}

export function rollingPercentile(series: Series, windowSize: number, p: number): Series {
  return rolling(series, windowSize, (w) => percentileOf(w, p));
}
