import { describe, expect, it } from "vitest";
import { Random } from "../src/math/random";
import { values } from "../src/core/series";
import { max, mean, min } from "../src/core/stats";
import { generateWorkload, randomBursts } from "../src/core/generator";

describe("generateWorkload", () => {
  it("produces the expected number of samples on a uniform grid", () => {
    const s = generateWorkload({ duration: 100, step: 5, baseline: 10 }, new Random(1));
    expect(s.length).toBe(21); // 0..100 inclusive
    expect(s[0].t).toBe(0);
    expect(s[s.length - 1].t).toBe(100);
  });

  it("is a flat baseline with no cycle, bursts or noise", () => {
    const s = generateWorkload({ duration: 50, step: 5, baseline: 42 }, new Random(1));
    for (const v of values(s)) expect(v).toBeCloseTo(42, 12);
  });

  it("is deterministic for a fixed seed", () => {
    const opts = { duration: 100, step: 1, baseline: 20, noise: 5 };
    const a = generateWorkload(opts, new Random(99));
    const b = generateWorkload(opts, new Random(99));
    expect(values(a)).toEqual(values(b));
  });

  it("oscillates around the baseline with a diurnal cycle", () => {
    const s = generateWorkload(
      { duration: 1000, step: 1, baseline: 100, diurnalAmplitude: 40, diurnalPeriod: 1000 },
      new Random(3),
    );
    expect(mean(s)).toBeGreaterThan(90);
    expect(mean(s)).toBeLessThan(110);
    expect(max(s)).toBeGreaterThan(130);
    expect(min(s)).toBeLessThan(70);
  });

  it("raises values near a burst center", () => {
    const s = generateWorkload(
      { duration: 100, step: 1, baseline: 10, bursts: [{ at: 50, magnitude: 90, width: 3 }] },
      new Random(1),
    );
    // At the burst center the value approaches baseline + magnitude.
    const atCenter = s.find((p) => p.t === 50)!.value;
    const atEdge = s.find((p) => p.t === 10)!.value;
    expect(atCenter).toBeGreaterThan(90);
    expect(atEdge).toBeCloseTo(10, 6);
  });

  it("never goes negative", () => {
    const s = generateWorkload(
      { duration: 100, step: 1, baseline: 5, diurnalAmplitude: 50, noise: 20 },
      new Random(7),
    );
    for (const v of values(s)) expect(v).toBeGreaterThanOrEqual(0);
  });

  it("rejects non-positive duration or step", () => {
    expect(() => generateWorkload({ duration: 0, step: 1, baseline: 1 }, new Random(1))).toThrow();
    expect(() => generateWorkload({ duration: 10, step: 0, baseline: 1 }, new Random(1))).toThrow();
  });
});

describe("randomBursts", () => {
  it("creates the requested count within range and is reproducible", () => {
    const a = randomBursts(5, 100, new Random(4));
    const b = randomBursts(5, 100, new Random(4));
    expect(a).toHaveLength(5);
    expect(a).toEqual(b);
    for (const burst of a) {
      expect(burst.at).toBeGreaterThanOrEqual(0);
      expect(burst.at).toBeLessThan(100);
      expect(burst.magnitude).toBeGreaterThan(0);
      expect(burst.width).toBeGreaterThan(0);
    }
  });
});
