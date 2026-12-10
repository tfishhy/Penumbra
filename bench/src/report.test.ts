import { describe, expect, it } from "vitest";
import {
  droppedFrames,
  estimateRefreshMs,
  percentile,
  round,
  searchCapacity,
  summarize,
} from "./report.ts";

describe("percentile", () => {
  it("interpolates between ranks", () => {
    expect(percentile([1, 2, 3, 4, 5], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentile([10, 0], 100)).toBe(10);
    expect(percentile([10, 0], 0)).toBe(0);
  });
  it("is NaN without data", () => {
    expect(percentile([], 50)).toBeNaN();
  });
});

describe("summarize", () => {
  it("computes count, mean, percentiles and max", () => {
    const s = summarize([4, 1, 3, 2]);
    expect(s).toMatchObject({ count: 4, avg: 2.5, p50: 2.5, max: 4 });
    expect(s.p95).toBeCloseTo(3.85);
  });
});

describe("frame pacing", () => {
  const frames = [16.7, 16.6, 16.8, 16.7, 33.4, 16.6, 50.1, 16.7];
  it("estimates the refresh interval from the fast half", () => {
    expect(estimateRefreshMs(frames)).toBeCloseTo(16.65, 1);
  });
  it("counts frames longer than 1.5 refresh intervals as dropped", () => {
    expect(droppedFrames(frames, 16.7)).toBe(2);
  });
});

describe("round", () => {
  it("rounds to the given digits", () => {
    expect(round(1.23456)).toBe(1.23);
    expect(round(1.23456, 3)).toBe(1.235);
  });
});

describe("searchCapacity", () => {
  const upTo = (limit: number) => {
    const probes: number[] = [];
    const ok = async (n: number) => {
      probes.push(n);
      return n <= limit;
    };
    return { ok, probes };
  };

  it("doubles, then bisects to within 10 %", async () => {
    const { ok, probes } = upTo(1234);
    const r = await searchCapacity(ok, 50, 4000);
    expect(r.bounded).toBe(true);
    expect(r.max).toBeLessThanOrEqual(1234);
    expect(r.max).toBeGreaterThan(1234 * 0.9);
    expect(probes.slice(0, 6)).toEqual([50, 100, 200, 400, 800, 1600]);
    expect(probes.length).toBeLessThan(12);
  });

  it("reports 0 when the smallest count fails, and unbounded at the top", async () => {
    expect(await searchCapacity(upTo(10).ok, 50, 4000)).toEqual({ max: 0, bounded: true });
    expect(await searchCapacity(upTo(1e9).ok, 50, 4000)).toEqual({ max: 3200, bounded: false });
  });
});
