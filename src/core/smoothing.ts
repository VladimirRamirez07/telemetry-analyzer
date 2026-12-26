/**
 * Smoothing noisy telemetry.
 *
 * Raw rates are jittery, and the jitter hides the trend and triggers false alarms.
 * Three complementary smoothers: a centered moving average (simple, symmetric, no
 * lag, but sensitive to outliers); an exponential weighted moving average (causal,
 * cheap, the usual choice for live dashboards, with a tunable memory); and a median
 * filter (which steps over isolated spikes that would drag an average along). All
 * keep the original timestamps so the smoothed signal lines up with the raw one.
 */
import { assertValidSeries, Series } from "./types";

function requireOddWindow(windowSize: number): void {
  if (!Number.isInteger(windowSize) || windowSize < 1 || windowSize % 2 === 0) {
    throw new Error("windowSize must be an odd positive integer.");
  }
}

/** Centered simple moving average over `windowSize` samples (odd), clamped at edges. */
export function movingAverage(series: Series, windowSize: number): Series {
  assertValidSeries(series);
  requireOddWindow(windowSize);
  const half = (windowSize - 1) / 2;
  const n = series.length;
  const out: Series = [];
  for (let i = 0; i < n; i += 1) {
    const lo = Math.max(0, i - half);
    const hi = Math.min(n - 1, i + half);
    let sum = 0;
    for (let j = lo; j <= hi; j += 1) sum += series[j].value;
    out.push({ t: series[i].t, value: sum / (hi - lo + 1) });
  }
  return out;
}

/**
 * Exponential weighted moving average (causal). `alpha` in (0, 1] is the weight of
 * the newest sample: larger reacts faster, smaller smooths more. The first output
 * equals the first input.
 */
export function ewma(series: Series, alpha: number): Series {
  assertValidSeries(series);
  if (!(alpha > 0 && alpha <= 1)) {
    throw new Error("alpha must be in (0, 1].");
  }
  const out: Series = [{ t: series[0].t, value: series[0].value }];
  let s = series[0].value;
  for (let i = 1; i < series.length; i += 1) {
    s = alpha * series[i].value + (1 - alpha) * s;
    out.push({ t: series[i].t, value: s });
  }
  return out;
}

function median(sorted: number[]): number {
  const n = sorted.length;
  const mid = n >> 1;
  return n % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Centered median filter over `windowSize` samples (odd), robust to lone spikes. */
export function medianFilter(series: Series, windowSize: number): Series {
  assertValidSeries(series);
  requireOddWindow(windowSize);
  const half = (windowSize - 1) / 2;
  const n = series.length;
  const out: Series = [];
  for (let i = 0; i < n; i += 1) {
    const lo = Math.max(0, i - half);
    const hi = Math.min(n - 1, i + half);
    const vals: number[] = [];
    for (let j = lo; j <= hi; j += 1) vals.push(series[j].value);
    vals.sort((a, b) => a - b);
    out.push({ t: series[i].t, value: median(vals) });
  }
  return out;
}
