import { createDomSync, type DomSync } from "./dom-sync.ts";
import { DEFAULT_LIGHT, type DirectionalLight } from "./light.ts";
import { createOverlay, type Overlay, type OverlayOptions } from "./overlay.ts";
import type { Quality } from "./quality.ts";
import { createShadowPass, type GpuTimings } from "./shadow-pass.ts";
import type { Slab } from "./slab.ts";

/** Main-thread cost of one rendered frame. */
export interface FrameStats {
  /** Index of the frame (overlay.frames at render time). */
  frame: number;
  /** Engine main-thread time, ms: layout read + upload + encode + submit. */
  cpuMs: number;
  /** Part of cpuMs spent reading layout (0 when nothing needed reading). */
  readMs: number;
  /** Slabs uploaded to the GPU this frame (0 = nothing changed). */
  uploaded: number;
}

export interface SceneStats {
  frames: number;
  /** Lit elements currently in the scene. */
  slabs: number;
  quality: Quality;
  /** Lighting-buffer size in pixels (canvas size × quality scale). */
  lightingSize: readonly [number, number];
  lastFrame: FrameStats | null;
  /** Latest GPU pass times (a few frames old); null without timestamp-query. */
  gpu: GpuTimings | null;
}

export interface SceneOptions extends OverlayOptions {
  /** Partial light settings, merged over DEFAULT_LIGHT. */
  light?: Partial<DirectionalLight>;
  /**
   * Element whose `[data-depth]` descendants are lit and kept in sync.
   * Defaults to `document.body`. Ignored when `slabs` is given.
   */
  root?: Element;
  /** Manual mode: light these slabs instead of syncing from the DOM. */
  slabs?: readonly Slab[];
  /** Lighting resolution preset (see quality.ts). Default "auto". */
  quality?: Quality;
  /** Called after every rendered frame (benchmarks, debugging overlays). */
  onFrameStats?: (stats: FrameStats) => void;
}

export interface Scene {
  readonly overlay: Overlay;
  /** Manual mode: replace all slabs. (In DOM mode, edit the DOM instead.) */
  setSlabs(slabs: readonly Slab[]): void;
  /** Update the light; omitted fields keep their current value. */
  setLight(light: Partial<DirectionalLight>): void;
  readonly light: Readonly<DirectionalLight>;
  /** Change the lighting resolution preset. */
  setQuality(quality: Quality): void;
  /** Current numbers: slab count, last frame's CPU cost, GPU pass times. */
  stats(): SceneStats;
  /**
   * DOM mode: re-scan and re-read everything next frame. For layout changes
   * no observer can see (e.g. a hover style that moves a sibling).
   */
  refresh(): void;
  destroy(): void;
}

/**
 * Create a lit scene: the overlay canvas plus the shadow pass, synced to the
 * page's `[data-depth]` elements (or to explicit slabs in manual mode).
 * Returns null without WebGPU (the CSS fallback arrives in M5).
 */
export async function createScene(options: SceneOptions = {}): Promise<Scene | null> {
  const overlay = await createOverlay(options);
  if (!overlay) return null;

  const shadows = createShadowPass(overlay.device, overlay.format, options.quality);
  let light: DirectionalLight = { ...DEFAULT_LIGHT, ...options.light };
  shadows.setLight(light);

  let quality: Quality = options.quality ?? "auto";
  let slabCount = 0;
  let lastFrame: FrameStats | null = null;

  let sync: DomSync | null = null;
  if (options.slabs) {
    shadows.setSlabs(options.slabs);
    slabCount = options.slabs.length;
  } else {
    sync = createDomSync(options.root ?? document.body, () => overlay.invalidate());
  }

  overlay.setFrameCallback((encoder, frame) => {
    const start = performance.now();
    let readMs = 0;
    let uploaded = 0;
    // Read phase first (layout reads, no DOM writes), then GPU work.
    if (sync) {
      const slabs = sync.read();
      readMs = performance.now() - start;
      if (slabs) {
        uploaded = shadows.setSlabs(slabs);
        slabCount = slabs.length;
      }
    }
    shadows.encode(encoder, frame, window.scrollX, window.scrollY);
    // Animated elements move without any event telling us: keep rendering
    // while any exist. Otherwise the engine goes fully idle.
    if (sync?.animating) overlay.invalidate();

    return () => {
      shadows.afterSubmit();
      lastFrame = { frame: overlay.frames, cpuMs: performance.now() - start, readMs, uploaded };
      options.onFrameStats?.(lastFrame);
    };
  });

  // Slabs are in document space, so scrolling only re-renders with a new
  // scroll offset (a uniform). Only sticky elements need re-reading.
  const onScroll = () => {
    sync?.scrolled();
    overlay.invalidate();
  };
  window.addEventListener("scroll", onScroll, { passive: true });

  return {
    overlay,
    get light() {
      return light;
    },
    setSlabs(slabs) {
      shadows.setSlabs(slabs);
      slabCount = slabs.length;
      overlay.invalidate();
    },
    setLight(next) {
      light = { ...light, ...next };
      shadows.setLight(light);
      overlay.invalidate();
    },
    setQuality(next) {
      quality = next;
      shadows.setQuality(next);
      overlay.invalidate();
    },
    stats() {
      return {
        frames: overlay.frames,
        slabs: slabCount,
        quality,
        lightingSize: shadows.lightingSize,
        lastFrame,
        gpu: shadows.gpuTimings,
      };
    },
    refresh() {
      sync?.refresh();
    },
    destroy() {
      window.removeEventListener("scroll", onScroll);
      sync?.destroy();
      overlay.setFrameCallback(null);
      shadows.destroy();
      overlay.destroy();
    },
  };
}
