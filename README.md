# telemetry-analyzer

A time-series telemetry and throughput analyzer built from scratch in TypeScript:
integrate a rate over time into a cumulative total, smooth noisy signals, compute
percentiles, and detect sustained saturation windows, with an interactive view. No
numerical or charting libraries.

Part of a set of applied calculus tools alongside a numerical integration engine
and an audio DSP envelope analyzer.

## Status

Phase 0 (foundation) is in place: the TypeScript + Vite + Vitest toolchain, a
seedable RNG for reproducible synthetic workloads, and the core time-series types.
See `docs/ROADMAP.md` for the plan.

## Getting started

Requires Node.js 20 or newer.

    npm install
    npm run dev        # start the demo at http://localhost:5173

Development tasks:

    npm test           # run the test suite
    npm run typecheck
    npm run build

## License

MIT. See `LICENSE`.
