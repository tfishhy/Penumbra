import { createDomSync, type DomSync } from "./dom-sync.ts";
import type { Overlay } from "./overlay.ts";
import type { Quality } from "./quality.ts";
import type { FrameStats, Renderer } from "./renderer.ts";
import { createShadowPass } from "./shadow-pass.ts";
import type { Slab } from "./slab.ts";

/** Frames closer together than this (ms) are an animation. */
const ANIMATING_MS = 100;

export interface GpuRendererOptions {
  /** DOM mode: the root whose `[data-depth]` elements are lit. */
  root: Element;
  /** Manual mode: these slabs, no DOM sync. */
  slabs?: readonly Slab[];
  quality: Quality;
  onFrameStats?: (stats: FrameStats) => void;
}

/**
 * The WebGPU renderer: the overlay canvas plus the shadow pass, kept in sync
 * with the page's `[data-depth]` elements (or explicit slabs).
 */
export function createGpuRenderer(overlay: Overlay, options: GpuRendererOptions): Renderer {
  // What the canvas currently shows. A frame redraws only if the scene
  // changed (`sceneDirty`) or the view did (scroll, canvas size, DPR); a
  // canvas resize also clears the canvas, so it always redraws.
  let sceneDirty = true;
  let shown: View = {
    width: 0,
    height: 0,
    pxPerCss: 0,
    scrollX: Number.NaN,
    scrollY: Number.NaN,
    viewX: Number.NaN,
    viewY: Number.NaN,
  };
  const changed = () => {
    sceneDirty = true;
    overlay.invalidate();
  };

  // onChange: the bounce chunk arrived, draw the glow.
  const shadows = createShadowPass(overlay.device, overlay.format, options.quality, changed);
  let quality = options.quality;
  let slabCount = 0;
  let lastFrame: FrameStats | null = null;
  let sinceDraw = 0;
  // While something animates over a page that isn't scrolling, only the part
  // of the canvas near the viewport is drawn: it reaches well past it to
  // stay ahead of a scroll (ANCHOR_MARGIN). The whole canvas is drawn again
  // once the animation rests or the page scrolls.
  let drawnAt = Number.NEGATIVE_INFINITY;
  let partlyDrawn = false;
  const drawWhole = () => {
    drawnAt = Number.NEGATIVE_INFINITY;
    changed();
  };
  let settle: ReturnType<typeof setTimeout> | undefined;

  let sync: DomSync | null = null;
  if (options.slabs) {
    shadows.setSlabs(options.slabs);
    slabCount = options.slabs.length;
  } else {
    sync = createDomSync(options.root, () => overlay.invalidate(), true);
  }

  // The page read once (its elements decide some shader features: glass,
  // materials): `settled` waits for it, then for the compiles it started.
  let readOnce = () => {};
  const firstRead: Promise<void> = sync
    ? new Promise((resolve) => {
        readOnce = () => {
          readOnce = () => {};
          resolve();
        };
      })
    : Promise.resolve();

  overlay.setFrameCallback((encoder, frame) => {
    const start = performance.now();
    let readMs = 0;
    let uploaded = 0;
    // Read phase first (layout reads, no DOM writes), then GPU work.
    if (sync) {
      const slabs = sync.read();
      readOnce();
      readMs = performance.now() - start;
      // Shapes rasterised since last frame go up before the slabs that
      // point at them are drawn.
      for (const mask of sync.takeMasks()) {
        shadows.setMask(mask);
        sceneDirty = true;
      }
      if (slabs) {
        shadows.setPageColor(sync.pageColor);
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
      // The canvas's place in the document this frame (overlay.ts anchors
      // it to the page, a margin above the viewport).
      scrollX: frame.originX,
      scrollY: frame.originY,
      // The viewport's place: on a touch screen the canvas stays put while
      // the page scrolls inside it (overlay.ts), and fixed elements,
      // viewport-fixed lights and the bounce grid move with the viewport.
      viewX: frame.viewport?.x ?? frame.originX,
      viewY: frame.viewport?.y ?? frame.originY,
    };
    if (!sceneDirty && sameView(view, shown, shadows.followsView || partlyDrawn)) {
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
    // Quality "auto" at its floor and still over budget: draw every Nth
    // animation frame only, keeping the change pending, so the engine's GPU
    // time per displayed frame stays near the budget (roadmap 6.3).
    // Never when the canvas has to move: the page is scrolling out of it.
    const still = sameView(view, shown, false);
    if (++sinceDraw < shadows.drawInterval && still) {
      sceneDirty = true;
      overlay.invalidate();
      return false;
    }
    sinceDraw = 0;
    sceneDirty = false;
    const partial = sameView(view, shown, true) && start - drawnAt < ANIMATING_MS;
    shown = view;
    drawnAt = start;
    clearTimeout(settle);
    partlyDrawn = shadows.encode(
      encoder,
      frame,
      view.scrollX,
      view.scrollY,
      frame.viewport,
      partial,
    );
    if (partlyDrawn) settle = setTimeout(drawWhole, 2 * ANIMATING_MS);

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
  // Captured on the document, so scroll boxes inside the page are seen
  // too (scroll events don't bubble); the page's own scroll targets the
  // document itself.
  const onScroll = (event: Event) => {
    sync?.scrolled(event.target !== document);
    overlay.invalidate();
  };
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });

  return {
    surface: overlay.canvas,
    lost: overlay.lost,
    setFade(fade) {
      shadows.setFade(fade);
      changed();
    },
    gpuDone: () => overlay.device.queue.onSubmittedWorkDone(),
    settled: async (afterRead = true) => {
      // Features the page's elements decide (glass, materials) are known
      // after a frame has read them. `ready` doesn't wait for that frame:
      // a hidden tab (or a test's held clock) draws none.
      if (afterRead) await firstRead;
      await shadows.settled();
    },
    setLights(lights, pointer) {
      shadows.setLights(lights, pointer);
      changed();
    },
    beforeFrame(step) {
      overlay.setBeforeFrame(step);
    },
    setQuality(next) {
      quality = next;
      shadows.setQuality(next);
      changed();
    },
    setBounce(bounce) {
      shadows.setBounce(bounce);
      changed();
    },
    setNight(night) {
      shadows.setNight(night);
      changed();
    },
    setGrounded(grounded) {
      shadows.setGrounded(grounded);
      changed();
    },
    setGloss(gloss) {
      shadows.setGloss(gloss);
      changed();
    },
    setSlabs(slabs) {
      shadows.setSlabs(slabs);
      slabCount = slabs.length;
      changed();
    },
    stats() {
      return {
        frames: overlay.frames,
        skippedFrames: overlay.skippedFrames,
        slabs: slabCount,
        quality,
        level: shadows.level,
        lightingSize: shadows.lightingSize,
        effectsOff: shadows.effectsOff,
        drawInterval: shadows.drawInterval,
        lastFrame,
        gpu: shadows.gpuTimings,
      };
    },
    refresh() {
      sync?.refresh();
    },
    destroy() {
      clearTimeout(settle);
      document.removeEventListener("scroll", onScroll, { capture: true });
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
  viewX: number;
  viewY: number;
}

/**
 * Whether the canvas already shows `a`. The viewport's place matters only
 * if the image follows it (`followsView`, roadmap 26.3): otherwise the
 * image depends on the canvas's place alone, and a scroll inside the still
 * canvas of a touch screen (overlay.ts) leaves it as it is.
 */
function sameView(a: View, b: View, followsView: boolean): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.pxPerCss === b.pxPerCss &&
    a.scrollX === b.scrollX &&
    a.scrollY === b.scrollY &&
    (!followsView || (a.viewX === b.viewX && a.viewY === b.viewY))
  );
}
