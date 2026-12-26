import { describe, expect, it } from "vitest";
import {
  fromValues,
  mapValues,
  resampleUniform,
  sampleAt,
  slice,
  times,
  values,
} from "../src/core/series";

describe("fromValues", () => {
  it("builds evenly spaced timestamps", () => {
    const s = fromValues([10, 20, 30], 5, 100);
    expect(times(s)).toEqual([100, 105, 110]);
    expect(values(s)).toEqual([10, 20, 30]);
  });

  it("rejects a non-positive step", () => {
    expect(() => fromValues([1, 2], 0)).toThrow();
  });
});

describe("sampleAt", () => {
  const s = fromValues([0, 10, 20], 1, 0); // t: 0,1,2  value: 0,10,20

  it("returns exact values at sample points", () => {
    expect(sampleAt(s, 0)).toBe(0);
    expect(sampleAt(s, 1)).toBe(10);
    expect(sampleAt(s, 2)).toBe(20);
  });

  it("interpolates linearly between samples", () => {
    expect(sampleAt(s, 0.5)).toBeCloseTo(5, 12);
    expect(sampleAt(s, 1.25)).toBeCloseTo(12.5, 12);
  });

  it("clamps outside the range", () => {
    expect(sampleAt(s, -5)).toBe(0);
    expect(sampleAt(s, 99)).toBe(20);
  });
});

describe("slice", () => {
  const s = fromValues([0, 10, 20, 30, 40], 1, 0); // t 0..4

  it("clips to the window with interpolated boundaries", () => {
    const out = slice(s, { start: 0.5, end: 2.5 });
    expect(out[0]).toEqual({ t: 0.5, value: 5 });
    expect(out[out.length - 1]).toEqual({ t: 2.5, value: 25 });
    for (let i = 1; i < out.length; i += 1) {
      expect(out[i].t).toBeGreaterThan(out[i - 1].t);
    }
  });

  it("clamps the window to the series range", () => {
    const out = slice(s, { start: -10, end: 100 });
    expect(out[0].t).toBe(0);
    expect(out[out.length - 1].t).toBe(4);
  });

  it("rejects an inverted window", () => {
    expect(() => slice(s, { start: 3, end: 1 })).toThrow();
  });
});

describe("resampleUniform", () => {
  it("places samples on a uniform grid", () => {
    const s = fromValues([0, 10, 20, 30], 1, 0); // t 0..3
    const out = resampleUniform(s, 0.5);
    expect(times(out)).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3]);
    expect(values(out)).toEqual([0, 5, 10, 15, 20, 25, 30]);
  });

  it("keeps a linear ramp linear after resampling", () => {
    const ramp = fromValues([0, 3, 6, 9, 12], 2, 0); // slope 1.5 per unit t
    const out = resampleUniform(ramp, 0.37);
    for (const p of out) {
      expect(p.value).toBeCloseTo(1.5 * p.t, 10);
    }
  });

  it("rejects a non-positive step", () => {
    expect(() => resampleUniform(fromValues([1, 2]), 0)).toThrow();
  });
});

describe("mapValues", () => {
  it("transforms values and keeps timestamps", () => {
    const s = fromValues([1, 2, 3], 1, 0);
    const doubled = mapValues(s, (v) => v * 2);
    expect(values(doubled)).toEqual([2, 4, 6]);
    expect(times(doubled)).toEqual([0, 1, 2]);
  });
});
