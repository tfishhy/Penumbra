import type { Light } from "./light.ts";
import type { Quality, QualityLevel } from "./quality.ts";
import type { FloorOptions } from "./scene.ts";
import type { BounceSettings, GpuTimings } from "./shadow-pass.ts";
import type { Slab } from "./slab.ts";

/** Main-thread cost of one rendered frame. */
export interface FrameStats {
  /** Index of the frame (frames drawn so far, at render time). */
  frame: number;
  /** Engine main-thread time, ms: layout read + upload + encode + submit. */
  cpuMs: number;
  /** Part of cpuMs spent reading layout (0 when nothing needed reading). */
  readMs: number;
  /** Slabs uploaded to the GPU this frame (0 = nothing changed). */
  uploaded: number;
  /**
   * Whether the frame drew. A frame whose layout read found nothing changed
   * (say, a ticking clock elsewhere on the page) skips all GPU work.
   */
  drawn: boolean;
}

export interface SceneStats {
  /** Frames drawn so far (0 with the CSS renderer, which draws no frames). */
  frames: number;
  /** Frames that ran the layout read, found nothing changed and skipped drawing. */
  skippedFrames: number;
  /** Lit elements currently in the scene. */
  slabs: number;
  quality: Quality;
  /**
   * The resolution in use: the preset itself, or what "auto" currently
   * chose from measured GPU time.
   */
  level: QualityLevel;
  /** Lighting-buffer size in pixels (canvas size × quality scale); 0×0 without WebGPU. */
  lightingSize: readonly [number, number];
  /**
   * Effects quality "auto" has switched off to stay in budget: first
   * "bounce", then "haze" too. Empty otherwise.
   */
  effectsOff: readonly ("bounce" | "haze")[];
  /**
   * Quality "auto" at its floor and still over budget: the scene draws
   * only every Nth animation frame, so the page keeps 60 fps. 1 otherwise.
   */
  drawInterval: number;
  /**
   * The last frame's timing. With the CSS renderer: its last repaint (on
   * scroll, a cursor move or a light change), main-thread ms in `cpuMs`.
   */
  lastFrame: FrameStats | null;
  /** Latest GPU pass times (a few frames old); null without timestamp-query. */
  gpu: GpuTimings | null;
}

/**
 * What the scene asks of a renderer (WebGPU or the CSS fallback). The scene
 * owns the configuration: it resolves themes, preferences and the pointer,
 * and hands the renderer final values.
 */
export interface Renderer {
  /** The element the lighting is drawn in (WebGPU's canvas). */
  surface?: HTMLElement;
  /** How much of the lighting is shown, 0..1: the load fade (WebGPU). */
  setFade?(fade: number): void;
  /** Resolves when the GPU has finished all work submitted so far (WebGPU). */
  gpuDone?(): Promise<void>;
  /**
   * Resolves once what is set so far can be drawn (the WebGPU renderer's
   * pipelines compile asynchronously); with `afterRead` (the default), also
   * what the page's elements need, once a frame has read them. The scene's
   * `ready` waits for it without `afterRead`.
   */
  settled?(afterRead?: boolean): Promise<void>;
  /** Lights after theme and preferences; cursor lights sit at `pointer`. */
  setLights(lights: readonly Light[], pointer: { x: number; y: number } | null): void;
  setQuality(quality: Quality): void;
  setBounce(bounce: BounceSettings | null): void;
  /** How dark the room is away from the lights, 0..1 (SceneOptions.night). */
  setNight(night: number): void;
  /** Elements as solid blocks or floating plates (SceneOptions.grounded). */
  setGrounded(grounded: boolean): void;
  /** The page as a surface (SceneOptions.floor). */
  setFloor(floor: FloorOptions): void;
  /** Manual mode: replace all slabs. */
  setSlabs(slabs: readonly Slab[]): void;
  stats(): SceneStats;
  /** DOM mode: re-scan and re-read everything. */
  refresh(): void;
  destroy(): void;
  /**
   * WebGPU on the main thread: run `step` at the start of every frame, in
   * the frame's own task (Overlay.setBeforeFrame; null stops it). Without
   * it (the worker, the CSS fallback) the scene runs its own frame loop.
   */
  beforeFrame?(step: ((now: number) => void) | null): void;
  /**
   * WebGPU: resolves true if the GPU device is lost while in use (not by
   * destroy()); the scene then falls back to the CSS renderer.
   */
  readonly lost?: Promise<boolean>;
}
