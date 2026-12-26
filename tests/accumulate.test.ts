import { describe, expect, it } from "vitest";
import { fromValues } from "../src/core/series";
import { averageRate, cumulative, integrate } from "../src/core/accumulate";
import { Series } from "../src/core/types";

describe("integrate", () => {
  it("accumulates a constant rate exactly", () => {
    // 100 requests/sec for 60 s -> 6000 requests.
    const s = fromValues([100, 100, 100, 100], 20, 0); // t 0,20,40,60
    expect(integrate(s)).toBeCloseTo(6000, 9);
  });

  it("is exact for a linear rate (trapezoid is exact on lines)", () => {
    // rate = t over [0, 10]: integral = 50.
    const s = fromValues([0, 2, 4, 6, 8, 10], 2, 0);
    expect(integrate(s)).toBeCloseTo(50, 9);
  });

  it("handles irregular sample gaps", () => {
    const s: Series = [
      { t: 0, value: 0 },
      { t: 1, value: 10 }, // trap 5
      { t: 4, value: 10 }, // trap 30
      { t: 5, value: 0 }, // trap 5
    ];
    expect(integrate(s)).toBeCloseTo(40, 9);
  });

  it("restricts to a window", () => {
    const s = fromValues([0, 10, 20, 30, 40], 1, 0); // rate = 10t
    // integral of 10t from 1 to 3 = 5*(9-1) = 40.
    expect(integrate(s, { start: 1, end: 3 })).toBeCloseTo(40, 9);
  });

  it("returns zero for a degenerate series", () => {
    expect(integrate([{ t: 0, value: 5 }])).toBe(0);
  });
});

describe("cumulative", () => {
  it("starts at zero and ends at the total", () => {
    const s = fromValues([100, 100, 100, 100], 20, 0);
    const c = cumulative(s);
    expect(c[0].value).toBe(0);
    expect(c[c.length - 1].value).toBeCloseTo(integrate(s), 9);
  });

  it("is non-decreasing for a non-negative rate", () => {
    const s = fromValues([5, 0, 8, 2, 9], 1, 0);
    const c = cumulative(s);
    for (let i = 1; i < c.length; i += 1) {
      expect(c[i].value).toBeGreaterThanOrEqual(c[i - 1].value);
    }
  });

  it("keeps the original timestamps", () => {
    const s = fromValues([1, 2, 3], 2, 10);
    expect(cumulative(s).map((p) => p.t)).toEqual([10, 12, 14]);
  });
});

describe("averageRate", () => {
  it("is the total divided by the span", () => {
    const s = fromValues([0, 10], 10, 0); // ramp 0->10 over 10s, integral 50
    expect(averageRate(s)).toBeCloseTo(5, 9);
  });

  it("equals the constant for a flat rate", () => {
    const s = fromValues([42, 42, 42], 3, 0);
    expect(averageRate(s)).toBeCloseTo(42, 9);
  });
});
