import type { Light } from "./light.ts";
import type { MaskImage } from "./mask.ts";
import type { Quality, QualityLevel } from "./quality.ts";
import type { FloorOptions } from "./scene.ts";
import type { BounceSettings, GpuTimings } from "./shadow-pass.ts";
import type { Slab } from "./slab.ts";

/**
 * Messages between the main thread (worker-renderer.ts) and the rendering
 * worker (worker.ts). The main thread keeps everything that needs the DOM
 * (layout reads, the canvas element's size, scroll, the pointer); the
 * worker owns the GPU device and does all GPU work.
 */

/** What the canvas should show: its size and the page's scroll position. */
export interface WorkerView {
  /** Drawing-buffer size, canvas pixels. */
  width: number;
  height: number;
  /** Canvas pixels per CSS pixel. */
  pxPerCss: number;
  scrollX: number;
  scrollY: number;
}

export type ToWorker =
  | { type: "init"; canvas: OffscreenCanvas; quality: Quality; clearColor: GPUColorDict }
  /**
   * One frame: new slabs if any changed (null otherwise), the view, the
   * page colour with every slab update, and shapes rasterised since the
   * last frame (their levels as transferred ImageBitmaps).
   */
  | {
      type: "frame";
      slabs: readonly Slab[] | null;
      view: WorkerView;
      pageColor?: readonly [number, number, number];
      masks?: MaskImage[];
    }
  | { type: "lights"; lights: readonly Light[]; pointer: { x: number; y: number } | null }
  | { type: "quality"; quality: Quality }
  | { type: "bounce"; bounce: BounceSettings | null }
  | { type: "night"; night: number }
  | { type: "grounded"; grounded: boolean }
  | { type: "floor"; floor: FloorOptions }
  /** Answer with `settled` once every shader asked for so far is compiled. */
  | { type: "settle" }
  | { type: "destroy" };

export type FromWorker =
  | { type: "ready"; format: GPUTextureFormat; maxTextureDimension: number }
  | { type: "failed"; reason: string }
  /** The GPU device was lost (not by "destroy"). */
  | { type: "lost" }
  /** The answer to a `settle`, in order. */
  | { type: "settled" }
  /** Sent after each frame the worker drew. */
  | {
      type: "stats";
      frames: number;
      skippedFrames: number;
      lightingSize: readonly [number, number];
      level: QualityLevel;
      effectsOff: readonly ("bounce" | "haze")[];
      /** Quality "auto" at its floor: draw only every Nth frame (roadmap 7.5). */
      drawInterval: number;
      gpu: GpuTimings | null;
    };
