// Quality "auto": which resolution the page's GPU has time for. Loaded beside
// the first frames, which are drawn at "medium" either way.
import type { QualityLevel } from "./quality.ts";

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

/** After each submitted frame: its passes' times, null until there are any, undefined without a timer. */
export type Feed = (timings: readonly (number | null)[] | null | undefined) => void;

/** Frames whose times are still those of the resolution before (the readback pool). */
const LATE = 3;

/**
 * Feeds `auto` each drawn frame's GPU time, and tells when it has changed its
 * mind. With timestamp-query that is the sum of the pass times; without it,
 * the time from submit until the queue reports the work done (an upper bound:
 * it includes queueing, so auto errs towards lower resolution).
 */
export function createFeed(queue: GPUQueue, auto: AutoQuality, onChange: () => void): Feed {
  let fed: unknown;
  let waiting = false;
  let settle = 0;
  const sample = (ms: number) => {
    if (settle > 0) settle--;
    else if (auto.sample(ms)) {
      settle = LATE;
      onChange();
    }
  };
  return (timings) => {
    if (timings !== undefined) {
      // A new array per readback: each is fed once.
      if (!timings || timings === fed) return;
      fed = timings;
      sample(timings.reduce<number>((sum, ms) => sum + (ms ?? 0), 0));
    } else if (!waiting) {
      waiting = true;
      const start = performance.now();
      const done = () => {
        waiting = false;
      };
      queue.onSubmittedWorkDone().then(() => {
        done();
        sample(performance.now() - start);
      }, done);
    }
  };
}
