/**
 * Synthetic workload generator.
 *
 * Realistic telemetry is a sum of parts: a steady baseline, a slow diurnal cycle
 * (busy by day, quiet at night), occasional bursts (a launch, a retry storm) and
 * measurement noise. Composing those gives data to exercise the analyzer against
 * known ground truth, and driving it from the seedable RNG makes every run
 * reproducible. A burst is a Gaussian bump; the whole signal is clamped at zero so
 * a rate never goes negative.
 */
import { Random } from "../math/random";
import { Series } from "./types";

export interface Burst {
  /** Center time of the burst. */
  at: number;
  /** Peak height added at the center. */
  magnitude: number;
  /** Standard deviation (half-width) of the bump. */
  width: number;
}

export interface WorkloadOptions {
  /** Total span in seconds. */
  duration: number;
  /** Sampling step in seconds. */
  step: number;
  /** Steady baseline rate. */
  baseline: number;
  /** Peak-to-baseline swing of the diurnal cycle (default 0). */
  diurnalAmplitude?: number;
  /** Diurnal period in seconds (default: the full duration). */
  diurnalPeriod?: number;
  /** Standard deviation of per-sample Gaussian noise (default 0). */
  noise?: number;
  /** Transient bursts added on top (default none). */
  bursts?: Burst[];
}

/** Generate a synthetic rate series. */
export function generateWorkload(options: WorkloadOptions, rng: Random): Series {
  const {
    duration,
    step,
    baseline,
    diurnalAmplitude = 0,
    diurnalPeriod = options.duration,
    noise = 0,
    bursts = [],
  } = options;
  if (step <= 0 || duration <= 0) throw new Error("duration and step must be positive.");

  const out: Series = [];
  const n = Math.floor(duration / step);
  for (let i = 0; i <= n; i += 1) {
    const t = i * step;
    let value = baseline;
    if (diurnalAmplitude !== 0) {
      value += diurnalAmplitude * Math.sin((2 * Math.PI * t) / diurnalPeriod);
    }
    for (const b of bursts) {
      value += b.magnitude * Math.exp(-((t - b.at) ** 2) / (2 * b.width * b.width));
    }
    if (noise > 0) value += rng.normal(0, noise);
    out.push({ t, value: Math.max(0, value) });
  }
  return out;
}

/** Generate `count` random bursts spread across [0, duration]. */
export function randomBursts(
  count: number,
  duration: number,
  rng: Random,
  magnitude: [number, number] = [1, 3],
  width: [number, number] = [duration / 60, duration / 20],
): Burst[] {
  const bursts: Burst[] = [];
  for (let i = 0; i < count; i += 1) {
    bursts.push({
      at: rng.range(0, duration),
      magnitude: rng.range(magnitude[0], magnitude[1]),
      width: rng.range(width[0], width[1]),
    });
  }
  return bursts;
}
