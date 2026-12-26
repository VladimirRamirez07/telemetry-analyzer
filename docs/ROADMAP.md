# Roadmap

Built in small, verifiable phases. Each phase ends with passing tests and a
commit; feature phases are developed on their own branch and merged through a
pull request. The analysis core has no browser dependency and is fully
unit-tested, driven by a seedable RNG so synthetic workloads are reproducible.

- [x] Phase 0 - Foundation: TypeScript, Vite, Vitest, CI, a seedable RNG and the
      core time-series types.
- [x] Phase 1 - Time series core: construction, validation, sampling, slicing and
      resampling onto a uniform grid.
- [x] Phase 2 - Accumulation: integrate a rate over time (trapezoid over irregular
      samples) into a cumulative total and a running-total series.
- [x] Phase 3 - Smoothing: moving average, exponential weighted moving average and
      a median filter for spiky telemetry.
- [x] Phase 4 - Statistics: min, max, mean, percentiles (p50/p95/p99) and rolling
      windows.
- [x] Phase 5 - Saturation detection: find sustained windows above a threshold
      (with hysteresis and a minimum duration), with peak and area-over-threshold.
- [x] Phase 6 - Workload generator: synthetic telemetry (baseline, diurnal cycle,
      bursts and noise) from the seedable RNG.
- [x] Phase 7 - Interactive view: the rate chart, the cumulative integral, the
      smoothing overlay, highlighted saturation windows and the key stats.
- [x] Phase 8 - Polish: README gallery, GIFs and documentation.
