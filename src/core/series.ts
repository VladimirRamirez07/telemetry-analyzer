/**
 * Time-series core operations.
 *
 * Telemetry rarely arrives on a clean clock: samples land at irregular times, and
 * different signals use different clocks. So the basic tools here are built around
 * reading a value at an arbitrary time by linear interpolation, clipping a series
 * to a window, and resampling onto a uniform grid - which is what later stages
 * (smoothing, statistics) assume as their input.
 */
import { assertValidSeries, Sample, Series, Window } from "./types";

/** Build a series from evenly spaced values starting at t0 with the given step. */
export function fromValues(values: readonly number[], step = 1, t0 = 0): Series {
  if (step <= 0) throw new Error("step must be positive.");
  return values.map((value, i) => ({ t: t0 + i * step, value }));
}

/** Index of the last sample whose timestamp is <= t (-1 if t precedes the series). */
function floorIndex(series: Series, t: number): number {
  let lo = 0;
  let hi = series.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].t <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * Value at an arbitrary time by linear interpolation between neighbouring samples.
 * Outside the series range the nearest endpoint value is held (clamped).
 */
export function sampleAt(series: Series, t: number): number {
  assertValidSeries(series);
  if (t <= series[0].t) return series[0].value;
  const last = series[series.length - 1];
  if (t >= last.t) return last.value;
  const i = floorIndex(series, t);
  const a = series[i];
  const b = series[i + 1];
  const frac = (t - a.t) / (b.t - a.t);
  return a.value + frac * (b.value - a.value);
}

/**
 * Clip a series to [window.start, window.end], interpolating values exactly at the
 * window boundaries so the slice covers the window without gaps.
 */
export function slice(series: Series, window: Window): Series {
  assertValidSeries(series);
  const { start, end } = window;
  if (!(end > start)) throw new Error("window end must exceed start.");
  const lo = Math.max(start, series[0].t);
  const hi = Math.min(end, series[series.length - 1].t);
  if (!(hi > lo)) return [];

  const ts: number[] = [lo];
  for (const s of series) {
    if (s.t > lo && s.t < hi) ts.push(s.t);
  }
  ts.push(hi);

  const out: Series = [];
  for (const t of ts) {
    if (out.length === 0 || t > out[out.length - 1].t) {
      out.push({ t, value: sampleAt(series, t) });
    }
  }
  return out;
}

/**
 * Resample onto a uniform grid of the given step. The grid runs from `start`
 * (default: the series start) to `end` (default: the series end), inclusive of the
 * last point that fits, with values taken by interpolation.
 */
export function resampleUniform(
  series: Series,
  step: number,
  start?: number,
  end?: number,
): Series {
  assertValidSeries(series);
  if (step <= 0) throw new Error("step must be positive.");
  const t0 = start ?? series[0].t;
  const t1 = end ?? series[series.length - 1].t;
  if (!(t1 > t0)) throw new Error("end must exceed start.");

  const out: Series = [];
  const n = Math.floor((t1 - t0) / step + 1e-9);
  for (let i = 0; i <= n; i += 1) {
    const t = t0 + i * step;
    out.push({ t, value: sampleAt(series, t) });
  }
  // Ensure the final boundary is represented.
  if (out[out.length - 1].t < t1 - 1e-9) {
    out.push({ t: t1, value: sampleAt(series, t1) });
  }
  return out;
}

/** Apply a function to every value, keeping the timestamps. */
export function mapValues(series: Series, fn: (value: number, t: number) => number): Series {
  return series.map((s) => ({ t: s.t, value: fn(s.value, s.t) }));
}

/** The values of a series, in order. */
export function values(series: Series): number[] {
  return series.map((s) => s.value);
}

/** The timestamps of a series, in order. */
export function times(series: Series): number[] {
  return series.map((s) => s.t);
}

export type { Sample };
