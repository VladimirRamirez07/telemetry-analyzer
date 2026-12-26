import { describe, expect, it } from "vitest";
import { Random } from "../src/math/random";
import { assertValidSeries, duration, Series } from "../src/core/types";

describe("Random", () => {
  it("is deterministic for a given seed", () => {
    const a = new Random(42);
    const b = new Random(42);
    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it("stays within [0, 1) and respects range()", () => {
    const r = new Random(7);
    for (let i = 0; i < 1000; i += 1) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const s = r.range(-3, 5);
      expect(s).toBeGreaterThanOrEqual(-3);
      expect(s).toBeLessThan(5);
    }
  });

  it("produces roughly standard-normal samples", () => {
    const r = new Random(123);
    const n = 20000;
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < n; i += 1) {
      const z = r.normal();
      sum += z;
      sumSq += z * z;
    }
    const mean = sum / n;
    const variance = sumSq / n - mean * mean;
    expect(Math.abs(mean)).toBeLessThan(0.05);
    expect(Math.abs(variance - 1)).toBeLessThan(0.08);
  });
});

describe("series validation", () => {
  it("accepts a strictly increasing series", () => {
    const s: Series = [
      { t: 0, value: 1 },
      { t: 1, value: 2 },
      { t: 2.5, value: 3 },
    ];
    expect(() => assertValidSeries(s)).not.toThrow();
  });

  it("rejects empty or out-of-order series", () => {
    expect(() => assertValidSeries([])).toThrow();
    expect(() =>
      assertValidSeries([
        { t: 0, value: 1 },
        { t: 0, value: 2 },
      ]),
    ).toThrow();
    expect(() =>
      assertValidSeries([
        { t: 2, value: 1 },
        { t: 1, value: 2 },
      ]),
    ).toThrow();
  });

  it("measures the total duration", () => {
    expect(duration([{ t: 5, value: 0 }, { t: 20, value: 0 }])).toBe(15);
    expect(duration([{ t: 3, value: 0 }])).toBe(0);
  });
});
