import { createDomSync, type DomSync } from "./dom-sync.ts";
import {
  DEFAULT_LIGHT,
  type DirectionalLight,
  type Light,
  type LightInput,
  resolveLight,
} from "./light.ts";
import { createOverlay, type Overlay, type OverlayOptions } from "./overlay.ts";
import type { Quality } from "./quality.ts";
import { createShadowPass, type GpuTimings } from "./shadow-pass.ts";
import type { Slab } from "./slab.ts";
import {
  adaptLights,
  resolveTheme,
  THEME_LIGHTS,
  type Theme,
  type ThemeOption,
  watchPreferences,
} from "./theme.ts";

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
  /**
   * Whether the frame drew. A frame whose layout read found nothing changed
   * (say, a ticking clock elsewhere on the page) skips all GPU work.
   */
  drawn: boolean;
}

export interface SceneStats {
  /** Frames drawn so far. */
  frames: number;
  /** Frames that ran the layout read, found nothing changed and skipped drawing. */
  skippedFrames: number;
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
  /**
   * The lights (up to 8): directional, point, cursor and ambient. Missing
   * fields take each type's defaults. Default: the theme's sun and sky light
   * (cast shadows plus contact shadows; see theme.ts).
   */
  lights?: readonly LightInput[];
  /**
   * Shorthand: override the default sun's fields (merged over the theme's
   * sun; the sky light stays). Ignored if `lights` is given.
   */
  light?: Partial<DirectionalLight>;
  /**
   * Which default light rig to use: "light" (default), "dark", or "auto" to
   * follow the reader's `prefers-color-scheme` (for pages that do too).
   * Has no effect on explicit `lights`.
   */
  theme?: ThemeOption;
  /**
   * Element whose `[data-depth]` descendants are lit and kept in sync.
   * Defaults to `document.body`. Ignored when `slabs` is given.
   */
  root?: Element;
  /** Manual mode: light these slabs instead of syncing from the DOM. */
  slabs?: readonly Slab[];
  /** Lighting resolution preset (see quality.ts). Default "auto". */
  quality?: Quality;
  /**
   * Bounce light: emissive elements (`data-material="emissive"`) tint the
   * surfaces around them in their colour. On by default; `false` turns it
   * off. Its code is loaded only once an emissive element appears.
   */
  bounce?: false | BounceOptions;
  /** Called after every rendered frame (benchmarks, debugging overlays). */
  onFrameStats?: (stats: FrameStats) => void;
}

export interface BounceOptions {
  /** How strongly glow tints its surroundings: 0 = not at all, 1 = default. */
  strength?: number;
  /** How far glow reaches, CSS px. Default 512. */
  reach?: number;
}

/** Defaults for `SceneOptions.bounce`. */
export const DEFAULT_BOUNCE: Required<BounceOptions> = { strength: 1, reach: 512 };

export interface Scene {
  readonly overlay: Overlay;
  /** Manual mode: replace all slabs. (In DOM mode, edit the DOM instead.) */
  setSlabs(slabs: readonly Slab[]): void;
  /** Replace all lights. */
  setLights(lights: readonly LightInput[]): void;
  readonly lights: readonly Light[];
  /**
   * Update the first directional light (adding one if there is none);
   * omitted fields keep their current value.
   */
  setLight(light: Partial<DirectionalLight>): void;
  /** The first directional light (or the default, if there is none). */
  readonly light: Readonly<DirectionalLight>;
  /** Change the theme (see SceneOptions.theme). */
  setTheme(theme: ThemeOption): void;
  /** The theme in effect ("auto" resolved). */
  readonly theme: Theme;
  /** Change the lighting resolution preset. */
  setQuality(quality: Quality): void;
  /** Change the bounce light (see SceneOptions.bounce). */
  setBounce(bounce: false | BounceOptions): void;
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

  const shadows = createShadowPass(overlay.device, overlay.format, options.quality, () => {
    sceneDirty = true; // the bounce chunk arrived: draw the glow
    overlay.invalidate();
  });
  const bounceSettings = (b: false | BounceOptions | undefined) =>
    b === false ? null : { ...DEFAULT_BOUNCE, ...b };
  // Lights: either the app's own (`explicit`), or the theme's rig with the
  // app's tweaks to its sun (`sunOverride`). Either way they are adapted to
  // the reader's preferences (reduced motion, contrast) before use.
  let explicit: Light[] | null = options.lights ? options.lights.map(resolveLight) : null;
  let sunOverride: Partial<DirectionalLight> = { ...options.light };
  let themeOption: ThemeOption = options.theme ?? "light";
  const prefs = watchPreferences(() => applyLights());
  const currentTheme = () => resolveTheme(themeOption, prefs.current);
  const configuredLights = (): Light[] => {
    if (explicit) return explicit;
    const rig = THEME_LIGHTS[currentTheme()];
    return [
      resolveLight({ ...rig.sun, ...sunOverride, type: "directional" }),
      resolveLight({ ...rig.sky, type: "ambient" }),
    ];
  };

  // Cursor lights follow the pointer, in viewport px. Until the pointer has
  // moved over the page (or after it leaves), they're switched off.
  let pointer: { x: number; y: number } | null = null;
  const onPointerMove = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY };
    applyLights();
  };
  const onPointerLeave = () => {
    pointer = null;
    applyLights();
  };
  let tracking = false;
  const trackPointer = (on: boolean) => {
    if (on === tracking) return;
    tracking = on;
    const html = document.documentElement;
    if (on) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      html.addEventListener("pointerleave", onPointerLeave);
    } else {
      window.removeEventListener("pointermove", onPointerMove);
      html.removeEventListener("pointerleave", onPointerLeave);
    }
  };

  let quality: Quality = options.quality ?? "auto";
  let slabCount = 0;
  let lastFrame: FrameStats | null = null;

  // What the canvas currently shows. A frame redraws only if the scene
  // changed (`sceneDirty`) or the view did (scroll, canvas size, DPR); a
  // canvas resize also clears the canvas, so it always redraws.
  let sceneDirty = true;
  let shown = { width: 0, height: 0, pxPerCss: 0, scrollX: Number.NaN, scrollY: Number.NaN };

  function applyLights() {
    const lights = adaptLights(configuredLights(), prefs.current);
    trackPointer(lights.some((l) => l.type === "cursor"));
    shadows.setLights(lights, pointer);
    sceneDirty = true;
    overlay?.invalidate();
  }
  applyLights();

  shadows.setBounce(bounceSettings(options.bounce));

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
        // Removing the last slab changes the count without uploading anything.
        if (uploaded > 0 || slabs.length !== slabCount) sceneDirty = true;
        slabCount = slabs.length;
      }
    }
    // Animated elements move without any event telling us: keep polling
    // while any exist. Otherwise the engine goes fully idle.
    if (sync?.animating) overlay.invalidate();

    const view = {
      width: frame.width,
      height: frame.height,
      pxPerCss: frame.pxPerCss,
      scrollX: window.scrollX,
      scrollY: window.scrollY,
    };
    if (!sceneDirty && sameView(view, shown)) {
      lastFrame = {
        frame: overlay.frames,
        cpuMs: performance.now() - start,
        readMs,
        uploaded,
        drawn: false,
      };
      options.onFrameStats?.(lastFrame);
      return false;
    }
    sceneDirty = false;
    shown = view;
    shadows.encode(encoder, frame, view.scrollX, view.scrollY);

    return () => {
      shadows.afterSubmit();
      lastFrame = {
        frame: overlay.frames,
        cpuMs: performance.now() - start,
        readMs,
        uploaded,
        drawn: true,
      };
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
    get lights() {
      return configuredLights();
    },
    setLights(next) {
      explicit = next.map(resolveLight);
      applyLights();
    },
    get light() {
      return (
        configuredLights().find((l): l is DirectionalLight => l.type === "directional") ??
        DEFAULT_LIGHT
      );
    },
    setSlabs(slabs) {
      shadows.setSlabs(slabs);
      slabCount = slabs.length;
      sceneDirty = true;
      overlay.invalidate();
    },
    setLight(next) {
      if (!explicit) {
        sunOverride = { ...sunOverride, ...next };
      } else {
        const i = explicit.findIndex((l) => l.type === "directional");
        const current = explicit[i] ?? DEFAULT_LIGHT;
        const updated = resolveLight({ ...current, ...next, type: "directional" });
        explicit =
          i >= 0 ? explicit.map((l, j) => (j === i ? updated : l)) : [updated, ...explicit];
      }
      applyLights();
    },
    get theme() {
      return currentTheme();
    },
    setTheme(next) {
      themeOption = next;
      applyLights();
    },
    setQuality(next) {
      quality = next;
      shadows.setQuality(next);
      sceneDirty = true;
      overlay.invalidate();
    },
    setBounce(next) {
      shadows.setBounce(bounceSettings(next));
      sceneDirty = true;
      overlay.invalidate();
    },
    stats() {
      return {
        frames: overlay.frames,
        skippedFrames: overlay.skippedFrames,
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
      trackPointer(false);
      prefs.stop();
      sync?.destroy();
      overlay.setFrameCallback(null);
      shadows.destroy();
      overlay.destroy();
    },
  };
}

interface View {
  width: number;
  height: number;
  pxPerCss: number;
  scrollX: number;
  scrollY: number;
}

function sameView(a: View, b: View): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.pxPerCss === b.pxPerCss &&
    a.scrollX === b.scrollX &&
    a.scrollY === b.scrollY
  );
}
