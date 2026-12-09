/**
 * Benchmark statistics: pure functions, unit-tested (report.test.ts).
 */

/** The p-th percentile (0..100) by linear interpolation; NaN for no data. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (Math.min(Math.max(p, 0), 100) / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  const a = sorted[lo] ?? Number.NaN;
  const b = sorted[hi] ?? Number.NaN;
  return a + (b - a) * (rank - lo);
}

export interface Summary {
  count: number;
  avg: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export function summarize(values: readonly number[]): Summary {
  const count = values.length;
  const avg = count ? values.reduce((s, v) => s + v, 0) / count : Number.NaN;
  return {
    count,
    avg,
    p50: percentile(values, 50),
    p95: percentile(values, 95),
    p99: percentile(values, 99),
    max: count ? Math.max(...values) : Number.NaN,
  };
}

/**
 * Frames that missed their slot. A display refreshing every `refreshMs`
 * shows a dropped frame whenever a frame takes longer than one refresh;
 * allow 50% slack for timer jitter.
 */
export function droppedFrames(frameMs: readonly number[], refreshMs: number): number {
  return frameMs.filter((ms) => ms > refreshMs * 1.5).length;
}

/**
 * Estimate the display's refresh interval from frame times: the median of
 * the fastest half (robust to the slow frames we're trying to detect).
 */
export function estimateRefreshMs(frameMs: readonly number[]): number {
  if (frameMs.length === 0) return Number.NaN;
  const sorted = [...frameMs].sort((a, b) => a - b);
  return percentile(sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 2))), 50);
}

/** Round for display/JSON: keeps reports readable. */
export function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}
