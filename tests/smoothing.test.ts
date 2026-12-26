import { describe, expect, it } from "vitest";
import { Random } from "../src/math/random";
import { fromValues, values } from "../src/core/series";
import { ewma, medianFilter, movingAverage } from "../src/core/smoothing";

function variance(xs: number[]): number {
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  return xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length;
}

describe("movingAverage", () => {
  it("leaves a constant signal unchanged", () => {
    const s = fromValues([7, 7, 7, 7, 7]);
    expect(values(movingAverage(s, 3))).toEqual([7, 7, 7, 7, 7]);
  });

  it("averages a window at the center", () => {
    const s = fromValues([1, 2, 3, 4, 5]);
    // center index 2: mean of 1..5's middle window [2,3,4] = 3.
    expect(values(movingAverage(s, 3))[2]).toBeCloseTo(3, 12);
  });

  it("reduces the variance of a noisy signal", () => {
    const r = new Random(5);
    const s = fromValues(Array.from({ length: 400 }, () => 50 + r.normal(0, 10)));
    const smoothed = movingAverage(s, 11);
    expect(variance(values(smoothed))).toBeLessThan(variance(values(s)));
  });

  it("is the identity for window 1 and rejects even windows", () => {
    const s = fromValues([3, 1, 4, 1, 5]);
    expect(values(movingAverage(s, 1))).toEqual([3, 1, 4, 1, 5]);
    expect(() => movingAverage(s, 2)).toThrow();
  });
});

describe("ewma", () => {
  it("is the identity when alpha = 1", () => {
    const s = fromValues([3, 1, 4, 1, 5]);
    expect(values(ewma(s, 1))).toEqual([3, 1, 4, 1, 5]);
  });

  it("leaves a constant unchanged and stays within the data range", () => {
    expect(values(ewma(fromValues([9, 9, 9]), 0.3))).toEqual([9, 9, 9]);
    const s = fromValues([0, 10, 0, 10, 0]);
    for (const v of values(ewma(s, 0.5))) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(10);
    }
  });

  it("reacts faster with a larger alpha", () => {
    const s = fromValues([0, 0, 0, 10, 10, 10]);
    const slow = values(ewma(s, 0.2))[3];
    const fast = values(ewma(s, 0.8))[3];
    expect(fast).toBeGreaterThan(slow);
  });

  it("rejects an out-of-range alpha", () => {
    expect(() => ewma(fromValues([1, 2]), 0)).toThrow();
    expect(() => ewma(fromValues([1, 2]), 1.5)).toThrow();
  });
});

describe("medianFilter", () => {
  it("removes a lone spike", () => {
    const s = fromValues([5, 5, 5, 99, 5, 5, 5]);
    const out = values(medianFilter(s, 3));
    expect(out[3]).toBe(5); // the spike is replaced by the neighbourhood median
    expect(Math.max(...out)).toBe(5);
  });

  it("leaves a constant unchanged and rejects even windows", () => {
    expect(values(medianFilter(fromValues([4, 4, 4, 4]), 3))).toEqual([4, 4, 4, 4]);
    expect(() => medianFilter(fromValues([1, 2, 3]), 4)).toThrow();
  });
});
