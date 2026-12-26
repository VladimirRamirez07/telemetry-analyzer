import { describe, expect, it } from "vitest";
import { fromValues } from "../src/core/series";
import { detectSaturation } from "../src/core/saturation";

describe("detectSaturation", () => {
  it("finds no window when the signal stays below the threshold", () => {
    const s = fromValues([10, 20, 30, 20, 10]);
    expect(detectSaturation(s, { threshold: 50 })).toEqual([]);
  });

  it("finds one window with interpolated edges, peak and area over threshold", () => {
    const s = fromValues([0, 100, 100, 0], 1, 0); // t 0..3
    const [w] = detectSaturation(s, { threshold: 50 });
    expect(w.start).toBeCloseTo(0.5, 12);
    expect(w.end).toBeCloseTo(2.5, 12);
    expect(w.duration).toBeCloseTo(2, 12);
    expect(w.peak).toBe(100);
    // excess area: 12.5 + 50 + 12.5 = 75.
    expect(w.areaOverThreshold).toBeCloseTo(75, 9);
  });

  it("uses hysteresis to keep a brief dip as one window", () => {
    const s = fromValues([0, 100, 60, 100, 0], 1, 0);
    const withHyst = detectSaturation(s, { threshold: 80, clearThreshold: 50 });
    expect(withHyst).toHaveLength(1);
    const withoutHyst = detectSaturation(s, { threshold: 80 });
    expect(withoutHyst).toHaveLength(2);
  });

  it("discards windows shorter than the minimum duration", () => {
    // A narrow spike (short) and a wide plateau (long).
    const s = fromValues([0, 100, 0, 0, 100, 100, 100, 0], 1, 0);
    const all = detectSaturation(s, { threshold: 50 });
    expect(all.length).toBe(2);
    const long = detectSaturation(s, { threshold: 50, minDuration: 1.5 });
    expect(long.length).toBe(1);
    expect(long[0].duration).toBeGreaterThan(1.5);
  });

  it("computes area over threshold for a constant plateau", () => {
    // 120 for a 10 s plateau, threshold 100 -> excess 20 over ~10 s.
    const s = fromValues([0, 120, 120, 0], 10, 0); // t 0,10,20,30
    const [w] = detectSaturation(s, { threshold: 100 });
    expect(w.peak).toBe(120);
    expect(w.areaOverThreshold).toBeGreaterThan(0);
  });

  it("handles a series that starts already saturated", () => {
    const s = fromValues([100, 100, 10], 1, 0);
    const [w] = detectSaturation(s, { threshold: 50 });
    expect(w.start).toBe(0);
    expect(w.peak).toBe(100);
  });

  it("rejects a clearThreshold above the threshold", () => {
    expect(() =>
      detectSaturation(fromValues([1, 2]), { threshold: 1, clearThreshold: 5 }),
    ).toThrow();
  });
});
