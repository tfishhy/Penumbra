/**
 * Quality presets. Shadows are low-frequency (smooth gradients), so lighting
 * can be computed at a fraction of the canvas resolution and upsampled.
 * Edges are always exact regardless (see fs_composite in shadows.wgsl).
 *
 *   high    lighting at full canvas resolution (1 texel per pixel)
 *   medium  ½ resolution: 1 lighting texel per 2×2 pixels, ~4× cheaper
 *   low     ¼ resolution: 1 texel per 4×4 pixels, ~16× cheaper; softens
 *           very small, sharp shadows a little
 *   auto    starts at medium, then moves between the three by measured GPU
 *           frame time (see createAutoQuality below)
 */
export type Quality = "low" | "medium" | "high" | "auto";

/** A concrete resolution: what "auto" resolves to at any moment. */
export type QualityLevel = Exclude<Quality, "auto">;

export function lightingScale(quality: Quality): number {
  switch (quality) {
    case "high":
      return 1;
    case "low":
      return 0.25;
    default:
      return 0.5;
  }
}

/** Size of the lighting buffer for a canvas of the given size. Never 0. */
export function lightingSize(width: number, height: number, scale: number): [number, number] {
  return [Math.max(1, Math.ceil(width * scale)), Math.max(1, Math.ceil(height * scale))];
}

/** Lowest to highest. */
const LEVELS: readonly QualityLevel[] = ["low", "medium", "high"];

/** The brief's budget: lighting ≤ 4 ms of GPU time per frame. */
export const AUTO_BUDGET_MS = 4;
/** Frames measured before each decision (the median of these is used). */
export const AUTO_WINDOW = 12;
/**
 * Step up only when the median is below this fraction of the budget. A step
 * up multiplies the lighting texels by 4; binning and the bounce grid scale
 * less, so a frame at the next level costs roughly 2.5–4× as much. 0.25
 * leaves the next level at or just under the budget, so the controller
 * doesn't step up and straight back down.
 */
export const AUTO_UP_FRACTION = 0.25;
/** After this many drops from a level, auto never returns to it. */
const AUTO_MAX_DROPS = 2;

export interface AutoQuality {
  /** The level in use. */
  readonly level: QualityLevel;
  /**
   * Feed one drawn frame's GPU time (ms). Returns the new level when this
   * sample changed it, else null.
   */
  sample(ms: number): QualityLevel | null;
}

/**
 * Adaptive quality: watch GPU frame time and pick the highest resolution
 * that stays inside the budget.
 *
 * - Decisions use the median of a window of frames, so one slow frame (a
 *   resize, a shader compile) doesn't move it. The window restarts after
 *   every change: frames measured at the old level say nothing about the
 *   new one.
 * - Hysteresis: step down above the budget, step up only well below it
 *   (AUTO_UP_FRACTION), so a frame time near the budget doesn't flip-flop.
 * - A level that had to be left twice is off limits for good: a page whose
 *   cost hovers at a boundary settles instead of oscillating forever.
 * - Only drawn frames count. An idle page draws nothing and changes nothing.
 */
export function createAutoQuality(budgetMs = AUTO_BUDGET_MS, window = AUTO_WINDOW): AutoQuality {
  let index = 1; // medium
  let ceiling = LEVELS.length - 1;
  const drops = LEVELS.map(() => 0);
  let samples: number[] = [];

  return {
    get level() {
      return LEVELS[index] as QualityLevel;
    },
    sample(ms) {
      if (!Number.isFinite(ms) || ms < 0) return null;
      samples.push(ms);
      if (samples.length < window) return null;
      const sorted = samples.sort((a, b) => a - b);
      const median = sorted[sorted.length >> 1] as number;
      samples = [];
      if (median > budgetMs && index > 0) {
        drops[index] = (drops[index] ?? 0) + 1;
        if ((drops[index] ?? 0) >= AUTO_MAX_DROPS) ceiling = Math.min(ceiling, index - 1);
        index--;
      } else if (median < budgetMs * AUTO_UP_FRACTION && index < ceiling) {
        index++;
      } else {
        return null;
      }
      return LEVELS[index] as QualityLevel;
    },
  };
}
