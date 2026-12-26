/**
 * Saturation detection.
 *
 * A single spike above a threshold is noise; a sustained stretch above it is an
 * incident. This finds the windows where a rate stays over a threshold, with two
 * guards against false alarms: hysteresis (enter above `threshold`, but only leave
 * once it drops below a lower `clearThreshold`, so a brief dip does not split one
 * event in two) and a minimum duration (short blips are discarded). Window edges
 * are the interpolated threshold-crossing times, and each window reports its peak
 * value and its area over the threshold - the integral of the excess, a measure of
 * how much work piled up.
 */
import { slice } from "./series";
import { assertValidSeries, Series, Window } from "./types";

export interface SaturationOptions {
  /** Enter a window when the rate reaches this level. */
  threshold: number;
  /** Leave only when the rate drops below this (defaults to `threshold`). */
  clearThreshold?: number;
  /** Discard windows shorter than this (defaults to 0). */
  minDuration?: number;
}

export interface SaturationWindow extends Window {
  duration: number;
  /** Highest value reached inside the window. */
  peak: number;
  /** Integral of max(0, value - threshold) over the window. */
  areaOverThreshold: number;
}

/** Time at which the segment (t0,v0)-(t1,v1) crosses the level L. */
function crossingTime(t0: number, v0: number, t1: number, v1: number, level: number): number {
  return t0 + ((level - v0) / (v1 - v0)) * (t1 - t0);
}

function describe(series: Series, start: number, end: number, threshold: number): SaturationWindow {
  const seg = slice(series, { start, end });
  let peak = -Infinity;
  for (const s of seg) peak = Math.max(peak, s.value);
  let area = 0;
  for (let i = 1; i < seg.length; i += 1) {
    const e0 = Math.max(0, seg[i - 1].value - threshold);
    const e1 = Math.max(0, seg[i].value - threshold);
    area += 0.5 * (e0 + e1) * (seg[i].t - seg[i - 1].t);
  }
  return { start, end, duration: end - start, peak, areaOverThreshold: area };
}

/** Find the sustained saturation windows of a series. */
export function detectSaturation(series: Series, options: SaturationOptions): SaturationWindow[] {
  assertValidSeries(series);
  const { threshold } = options;
  const clear = options.clearThreshold ?? threshold;
  const minDuration = options.minDuration ?? 0;
  if (clear > threshold) throw new Error("clearThreshold must not exceed threshold.");

  const windows: SaturationWindow[] = [];
  let inWindow = series[0].value >= threshold;
  let startT = inWindow ? series[0].t : 0;

  for (let i = 0; i < series.length - 1; i += 1) {
    const t = series[i].t;
    const v = series[i].value;
    const tn = series[i + 1].t;
    const vn = series[i + 1].value;

    if (!inWindow) {
      if (v < threshold && vn >= threshold) {
        inWindow = true;
        startT = crossingTime(t, v, tn, vn, threshold);
      }
    } else if (v >= clear && vn < clear) {
      const endT = crossingTime(t, v, tn, vn, clear);
      windows.push(describe(series, startT, endT, threshold));
      inWindow = false;
    }
  }
  if (inWindow) {
    windows.push(describe(series, startT, series[series.length - 1].t, threshold));
  }

  return windows.filter((w) => w.duration >= minDuration);
}
