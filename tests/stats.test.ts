import { describe, expect, it } from "vitest";
import { fromValues, values } from "../src/core/series";
import {
  max,
  mean,
  min,
  percentile,
  percentileOf,
  rollingMax,
  rollingMean,
  rollingPercentile,
  summary,
} from "../src/core/stats";

describe("basic statistics", () => {
  const s = fromValues([3, 1, 4, 1, 5, 9, 2, 6]);
  it("computes min, max and mean", () => {
    expect(min(s)).toBe(1);
    expect(max(s)).toBe(9);
    expect(mean(s)).toBeCloseTo(31 / 8, 12);
  });
});

describe("percentileOf", () => {
  it("returns the endpoints at p0 and p100", () => {
    const xs = [10, 20, 30, 40, 50];
    expect(percentileOf(xs, 0)).toBe(10);
    expect(percentileOf(xs, 100)).toBe(50);
  });

  it("p50 is the median", () => {
    expect(percentileOf([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentileOf([1, 2, 3, 4], 50)).toBe(2.5);
  });

  it("interpolates between ranks", () => {
    // numpy-style: p25 of 0..100 (11 points) = 25.
    const xs = Array.from({ length: 11 }, (_, i) => i * 10);
    expect(percentileOf(xs, 25)).toBeCloseTo(25, 12);
  });

  it("validates input", () => {
    expect(() => percentileOf([], 50)).toThrow();
    expect(() => percentileOf([1], 150)).toThrow();
  });
});

describe("summary", () => {
  it("reports count and the key quantiles", () => {
    const s = fromValues(Array.from({ length: 100 }, (_, i) => i + 1)); // 1..100
    const sm = summary(s);
    expect(sm.count).toBe(100);
    expect(sm.min).toBe(1);
    expect(sm.max).toBe(100);
    expect(sm.mean).toBeCloseTo(50.5, 10);
    expect(sm.p95).toBeGreaterThan(sm.p50);
    expect(sm.p99).toBeGreaterThan(sm.p95);
  });
});

describe("rolling windows", () => {
  it("rollingMean uses a trailing window", () => {
    const s = fromValues([2, 4, 6, 8]);
    // window 2: [2], [2,4]->3, [4,6]->5, [6,8]->7.
    expect(values(rollingMean(s, 2))).toEqual([2, 3, 5, 7]);
  });

  it("rollingMax tracks a spike then forgets it", () => {
    const s = fromValues([1, 1, 9, 1, 1, 1]);
    // window 3: the 9 influences three windows, then drops out.
    expect(values(rollingMax(s, 3))).toEqual([1, 1, 9, 9, 9, 1]);
  });

  it("rollingPercentile matches percentile over the trailing window", () => {
    const s = fromValues([10, 20, 30, 40, 50]);
    const out = values(rollingPercentile(s, 5, 95));
    expect(out[4]).toBeCloseTo(percentile(s, 95), 12);
  });

  it("rejects a non-positive window", () => {
    expect(() => rollingMean(fromValues([1, 2]), 0)).toThrow();
  });
});
