/**
 * Accumulation: turning a rate into a total.
 *
 * A telemetry signal is usually a rate - requests per second, bytes per second -
 * and the quantity people actually care about is the accumulated amount over a
 * span: the integral of the rate over time. Because samples are irregular, the
 * integral is taken with the trapezoid rule over each gap, weighting by the real
 * time between samples. The same running sum gives a cumulative-total series, whose
 * final value is the grand total and whose slope at any point is the rate.
 */
import { slice } from "./series";
import { assertValidSeries, duration, Series, Window } from "./types";

/**
 * Total accumulated amount, i.e. the integral of the rate over time, by the
 * trapezoid rule over the (possibly irregular) sample gaps. Restricted to `window`
 * when one is given.
 */
export function integrate(series: Series, window?: Window): number {
  const s = window ? slice(series, window) : series;
  if (s.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < s.length; i += 1) {
    total += 0.5 * (s[i - 1].value + s[i].value) * (s[i].t - s[i - 1].t);
  }
  return total;
}

/**
 * Running-total series: each sample's value is the amount accumulated from the
 * start of the series up to its timestamp. The first point is zero; for a
 * non-negative rate the series is non-decreasing, and its overall rise equals the
 * total from `integrate`.
 */
export function cumulative(series: Series): Series {
  assertValidSeries(series);
  const out: Series = [{ t: series[0].t, value: 0 }];
  let running = 0;
  for (let i = 1; i < series.length; i += 1) {
    running += 0.5 * (series[i - 1].value + series[i].value) * (series[i].t - series[i - 1].t);
    out.push({ t: series[i].t, value: running });
  }
  return out;
}

/** Time-weighted average rate over the series (or `window`): total divided by span. */
export function averageRate(series: Series, window?: Window): number {
  const s = window ? slice(series, window) : series;
  const span = duration(s);
  if (span === 0) return s.length ? s[0].value : 0;
  return integrate(s) / span;
}
