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

/**
 * Auto's steps, lowest to highest. Below "low" it turns effects off: first
 * bounce light, then haze too (graceful degradation, roadmap 6.3).
 */
const STEPS: readonly { level: QualityLevel; bounce: boolean; haze: boolean }[] = [
  { level: "low", bounce: false, haze: false },
  { level: "low", bounce: false, haze: true },
  { level: "low", bounce: true, haze: true },
  { level: "medium", bounce: true, haze: true },
  { level: "high", bounce: true, haze: true },
];
const START = 3; // medium, every effect on

/**
 * The frame the page must keep: at the lowest step, a page still over the
 * budget is drawn only every Nth animation frame, N = median / budget
 * (at most AUTO_MAX_INTERVAL), so the engine's GPU share per displayed
 * frame stays near the budget and the page itself keeps 60 fps.
 */
export const AUTO_MAX_INTERVAL = 8;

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
  /** Whether bounce light may run (off on the lowest two steps). */
  readonly bounce: boolean;
  /** Whether haze may run (off on the lowest step). */
  readonly haze: boolean;
  /** Draw only every Nth animation frame (1: every frame). */
  readonly interval: number;
  /**
   * Feed one drawn frame's GPU time (ms). Returns the level when this
   * sample changed the step (the level, effects or interval), else null.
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
  let index = START;
  let ceiling = STEPS.length - 1;
  const drops = STEPS.map(() => 0);
  let samples: number[] = [];
  let interval = 1;
  const step = () => STEPS[index] as (typeof STEPS)[number];

  return {
    get level() {
      return step().level;
    },
    get bounce() {
      return step().bounce;
    },
    get haze() {
      return step().haze;
    },
    get interval() {
      return interval;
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
      } else if (median > budgetMs) {
        // Already at the lowest step: spread the draws out instead. The
        // interval only grows, like a level left twice, so it can't flicker.
        const next = Math.min(AUTO_MAX_INTERVAL, Math.max(interval, Math.ceil(median / budgetMs)));
        if (next === interval) return null;
        interval = next;
      } else if (median < budgetMs * AUTO_UP_FRACTION && index < ceiling && interval === 1) {
        index++;
      } else {
        return null;
      }
      return step().level;
    },
  };
}
