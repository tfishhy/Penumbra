import { DEFAULT_LIGHT, type DirectionalLight } from "./light.ts";
import { createOverlay, type Overlay, type OverlayOptions } from "./overlay.ts";
import { createShadowPass } from "./shadow-pass.ts";
import type { Slab } from "./slab.ts";

export interface SceneOptions extends OverlayOptions {
  /** Partial light settings, merged over DEFAULT_LIGHT. */
  light?: Partial<DirectionalLight>;
  slabs?: readonly Slab[];
}

export interface Scene {
  readonly overlay: Overlay;
  /** Replace all slabs (document-space rects). M2 replaces this with live DOM sync. */
  setSlabs(slabs: readonly Slab[]): void;
  /** Update the light; omitted fields keep their current value. */
  setLight(light: Partial<DirectionalLight>): void;
  readonly light: Readonly<DirectionalLight>;
  destroy(): void;
}

/**
 * Create a lit scene: the overlay canvas plus the shadow pass.
 * Returns null without WebGPU (the CSS fallback arrives in M5).
 *
 * M1 API: slabs are given explicitly. The brief's `data-depth` registration
 * and layout sync are M2.
 */
export async function createScene(options: SceneOptions = {}): Promise<Scene | null> {
  const overlay = await createOverlay(options);
  if (!overlay) return null;

  const shadows = createShadowPass(overlay.device, overlay.format);
  let light: DirectionalLight = { ...DEFAULT_LIGHT, ...options.light };
  shadows.setLight(light);
  shadows.setSlabs(options.slabs ?? []);

  // Slabs are in document space, so scrolling only re-renders with a new
  // scroll offset; no scene data changes. Read scroll at render time so the
  // frame uses the latest value.
  overlay.setFrameCallback((encoder, frame) => {
    shadows.encode(encoder, frame, window.scrollX, window.scrollY);
  });
  const onScroll = () => overlay.invalidate();
  window.addEventListener("scroll", onScroll, { passive: true });

  return {
    overlay,
    get light() {
      return light;
    },
    setSlabs(slabs) {
      shadows.setSlabs(slabs);
      overlay.invalidate();
    },
    setLight(next) {
      light = { ...light, ...next };
      shadows.setLight(light);
      overlay.invalidate();
    },
    destroy() {
      window.removeEventListener("scroll", onScroll);
      overlay.setFrameCallback(null);
      shadows.destroy();
      overlay.destroy();
    },
  };
}
