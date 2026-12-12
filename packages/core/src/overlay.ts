/**
 * The overlay: a full-viewport WebGPU canvas layered over the page.
 *
 * Design constraints (PROJECT_BRIEF §4.4):
 *  - Never affect layout: `position: fixed; inset: 0`, so the canvas takes no
 *    space in the document flow.
 *  - Never affect hit-testing: `pointer-events: none`, so clicks, hovers and
 *    text selection go straight through to the real HTML underneath.
 *  - Never affect accessibility: `aria-hidden`, so screen readers skip it.
 *  - Never break the page: if WebGPU is missing or fails, return `null` and
 *    let the caller fall back to CSS; if the device is lost later, `lost`
 *    tells the caller to do the same.
 *
 * Rendering is on demand: nothing runs per frame until `invalidate()` is
 * called, and several invalidations in one frame coalesce into one render.
 * That is what keeps the idle main-thread cost near zero (budget: ≤ 1 ms).
 */

export interface OverlayOptions {
  /** Element to mount the canvas in. Defaults to `document.body`. */
  parent?: HTMLElement;
  /**
   * Upper bound on the device pixel ratio the canvas renders at. Lighting is
   * low-frequency, so rendering a 3x phone screen at full resolution wastes
   * GPU time. Defaults to 2.
   */
  maxDpr?: number;
  /**
   * Colour the canvas clears to, as *premultiplied* RGBA (each of r, g, b must
   * be ≤ a). Defaults to fully transparent. A visible tint is handy to check
   * that the canvas is really drawing (the dev page's `?debug` mode uses it).
   */
  clearColor?: GPUColorDict;
}

/** Per-frame information handed to the frame callback. */
export interface FrameInfo {
  /**
   * The canvas texture to draw this frame into. Acquired on first access:
   * a frame that never touches it (and returns `false`) leaves the canvas
   * showing its previous image.
   */
  readonly view: GPUTextureView;
  /** What the canvas must be cleared to (the callback owns the clear). */
  clearValue: GPUColorDict;
  /** Drawing-buffer size in canvas pixels. */
  width: number;
  height: number;
  /** Canvas pixels per CSS pixel (device pixel ratio, after the maxDpr cap). */
  pxPerCss: number;
  /** Document position (CSS px) of the canvas's top-left corner this frame. */
  originX: number;
  originY: number;
  /** The viewport's rectangle in the document (CSS px) this frame. */
  viewport?: { x: number; y: number; width: number; height: number };
}

/**
 * Records this frame's GPU work into `encoder`. It may run compute passes
 * first, and must end with a render pass that clears `frame.view` to
 * `frame.clearValue` and draws into it. It may return a function to run
 * right after the frame is submitted (e.g. to start reading back results).
 *
 * Returning `false` means "nothing changed": the frame is skipped (nothing is
 * submitted) and the canvas keeps its previous image. The callback must not
 * have touched `frame.view` or recorded work into `encoder` in that case.
 */
export type FrameCallback = (
  encoder: GPUCommandEncoder,
  frame: FrameInfo,
) => false | undefined | (() => void);

export interface Overlay {
  readonly canvas: HTMLCanvasElement;
  readonly device: GPUDevice;
  readonly context: GPUCanvasContext;
  readonly format: GPUTextureFormat;
  /** Set (or clear, with null) what gets drawn each frame. */
  setFrameCallback(callback: FrameCallback | null): void;
  /**
   * Run `step` at the start of every frame, in the same task as the frame
   * it feeds, and ask for a frame every animation frame while it is set
   * (null stops it). The scene's animated and easing lights use it: a step
   * that changes the scene draws in that same frame; one that changes
   * nothing costs a skipped frame (roadmap 22.3).
   */
  setBeforeFrame(step: ((now: number) => void) | null): void;
  /** Frames rendered (submitted to the GPU) so far. */
  readonly frames: number;
  /** Frames the callback skipped because nothing had changed. */
  readonly skippedFrames: number;
  /** Main-thread ms spent rendering the last frame (callback + submit). */
  readonly lastFrameMs: number;
  /** Ask for a frame. Calls within one animation frame coalesce into one render. */
  invalidate(): void;
  /**
   * Resolves true if the device is lost while in use (the canvas is then
   * already removed), false once destroy() releases it.
   */
  readonly lost: Promise<boolean>;
  /** Remove the canvas, stop observers and release the GPU device. */
  destroy(): void;
}

const TRANSPARENT: GPUColorDict = { r: 0, g: 0, b: 0, a: 0 };

/**
 * Create the overlay, or return `null` if WebGPU is unavailable.
 *
 * Async because acquiring a GPU adapter and device is async in WebGPU.
 */
export async function createOverlay(options: OverlayOptions = {}): Promise<Overlay | null> {
  const device = await requestDevice();
  if (!device) return null;

  const parent = options.parent ?? document.body;
  const maxDpr = options.maxDpr ?? 2;
  const clearColor = options.clearColor ?? TRANSPARENT;

  // With the default parent the canvas is anchored to the document (see
  // anchorCanvas); a custom parent keeps the plain fixed canvas.
  const anchored = !options.parent;
  const canvas = createOverlayCanvas();
  const anchor = anchored ? anchorCanvas(canvas) : null;
  const context = canvas.getContext("webgpu");
  if (!context) {
    device.destroy();
    return null;
  }

  const format = navigator.gpu.getPreferredCanvasFormat();
  // "premultiplied" lets the browser composite the canvas over the page with
  // its alpha channel, which is what an overlay needs. With "opaque" the
  // canvas would hide the page.
  context.configure({ device, format, alphaMode: "premultiplied" });

  let destroyed = false;
  let frameRequested = false;
  let onFrame: FrameCallback | null = null;
  let beforeFrame: ((now: number) => void) | null = null;
  let frames = 0;
  let skippedFrames = 0;
  let lastFrameMs = 0;
  let pxPerCss = 1;

  const render = (now: number) => {
    frameRequested = false;
    if (destroyed) return;
    // Before anything is read: the step may change the lights this frame
    // draws. Then the next frame is asked for, so the step runs every
    // animation frame while it is set (it may unset itself).
    const step = beforeFrame;
    if (step) {
      step(now);
      if (beforeFrame === step) invalidate();
    }
    if (canvas.width === 0 || canvas.height === 0) return;
    const start = performance.now();
    let afterSubmit: false | undefined | (() => void);

    const encoder = device.createCommandEncoder({ label: "penumbra frame" });
    // getCurrentTexture() is what tells the browser "this frame has a new
    // image": call it only when the frame really draws.
    let view: GPUTextureView | null = null;
    const currentView = () => {
      view ??= context.getCurrentTexture().createView();
      return view;
    };
    const place = anchor?.next() ?? fixedPlace();
    if (onFrame) {
      afterSubmit = onFrame(encoder, {
        get view() {
          return currentView();
        },
        clearValue: clearColor,
        width: canvas.width,
        height: canvas.height,
        pxPerCss,
        originX: place.originX,
        originY: place.originY,
        viewport: place.view,
      });
      if (afterSubmit === false) {
        skippedFrames++;
        lastFrameMs = performance.now() - start;
        return;
      }
    } else {
      const view = currentView();
      // Nothing to draw: just clear.
      encoder
        .beginRenderPass({
          label: "penumbra clear",
          colorAttachments: [{ view, clearValue: clearColor, loadOp: "clear", storeOp: "store" }],
        })
        .end();
    }
    frames++;
    device.queue.submit([encoder.finish()]);
    // Moved in the same task as the frame that was drawn for it, so the
    // browser shows the new image at the new place together.
    anchor?.apply(place);
    if (afterSubmit) afterSubmit();
    lastFrameMs = performance.now() - start;
  };

  const invalidate = () => {
    if (destroyed || frameRequested) return;
    frameRequested = true;
    requestAnimationFrame(render);
  };

  if (anchor) anchor.mount();
  else parent.append(canvas);
  const stopObserving = observeCanvasSize(
    canvas,
    maxDpr,
    device.limits.maxTextureDimension2D,
    (width, height, ratio) => {
      canvas.width = width;
      canvas.height = height;
      pxPerCss = ratio;
      invalidate();
    },
  );

  // Our own destroy() sets `destroyed` first; any other loss (driver reset,
  // GPU process crash, someone calling device.destroy()) is unexpected:
  // get out of the way and tell the scene, which falls back to CSS.
  const lost = device.lost.then((info) => {
    if (destroyed) return false;
    console.warn(`[penumbra] GPU device lost: ${info.message}`);
    overlay.destroy();
    return true;
  });

  const overlay: Overlay = {
    canvas,
    device,
    context,
    format,
    invalidate,
    lost,
    get frames() {
      return frames;
    },
    get skippedFrames() {
      return skippedFrames;
    },
    get lastFrameMs() {
      return lastFrameMs;
    },
    setFrameCallback(callback) {
      onFrame = callback;
      invalidate();
    },
    setBeforeFrame(step) {
      beforeFrame = step;
      if (step) invalidate();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopObserving();
      anchor?.destroy();
      canvas.remove();
      device.destroy();
    },
  };
  return overlay;
}

/** Feature-detect WebGPU and acquire a device, or return null. Never throws. */
/** A GPU device (with timestamp queries where available), or null. Works in workers too. */
export async function requestDevice(): Promise<GPUDevice | null> {
  if (typeof navigator === "undefined" || !("gpu" in navigator)) return null;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    // timestamp-query lets the engine time its own GPU passes (stats and
    // benchmarks). Optional: request it only where the adapter has it.
    const requiredFeatures: GPUFeatureName[] = adapter.features.has("timestamp-query")
      ? ["timestamp-query"]
      : [];
    return await adapter.requestDevice({ label: "penumbra", requiredFeatures });
  } catch {
    return null;
  }
}

/**
 * The overlay canvas element: fixed over the viewport, invisible to layout,
 * hit-testing and assistive technology. Not yet in the document.
 */
export function createOverlayCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.penumbraOverlay = "";
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    // Highest possible z-index so the lighting sits over everything. Stacking
    // contexts created by the page (transforms, filters, `isolation`) are a
    // known limitation of a single overlay; see PROJECT_BRIEF §10.
    zIndex: "2147483647",
  } satisfies Partial<CSSStyleDeclaration>);
  return canvas;
}

/** Where a fixed canvas is: the viewport. */
function fixedPlace(): Place {
  const view = {
    x: window.scrollX,
    y: window.scrollY,
    width: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
  };
  return { originX: view.x, originY: view.y, view };
}

interface Place {
  originX: number;
  originY: number;
  view: { x: number; y: number; width: number; height: number };
}

/**
 * How far the anchored canvas reaches above and below the viewport on touch
 * screens, CSS px: lighting already drawn for the strip the page scrolls
 * into before the next frame (one or two frames of a fast flick). It costs
 * that much more drawing area (~11 % on a phone), so only where scrolling
 * runs ahead of the page's frames visibly: a coarse pointer. With a mouse
 * the margin is 0 (measured +18 % GPU at 1280 × 720 with it) and the
 * anchored canvas alone keeps shadows on their elements.
 */
export const ANCHOR_MARGIN = 48;
const anchorMargin = () => (window.matchMedia?.("(pointer: coarse)").matches ? ANCHOR_MARGIN : 0);

/**
 * Anchors the overlay canvas to the document instead of the viewport
 * (roadmap 21.1). A fixed canvas stays put while the browser scrolls the
 * page on its own thread (iOS Safari above all) until the next frame
 * redraws it, so the shadows slid off their elements and snapped back. An
 * absolutely positioned canvas scrolls with the page between frames; each
 * drawn frame moves it to the current scroll offset (minus the margin)
 * in the same task as its image.
 *
 * It lives in a wrapper as large as the document with `overflow: hidden`
 * (in <html>, after <body>, so a positioned body doesn't move it): the
 * canvas reaching past the page's end (or above its top) is clipped and
 * never makes the page scrollable further. The wrapper's size is the
 * document's measured without it, re-measured when the page resizes and
 * whenever the viewport reaches past it.
 */
function anchorCanvas(canvas: HTMLCanvasElement) {
  const html = document.documentElement;
  const wrapper = document.createElement("div");
  wrapper.setAttribute("aria-hidden", "true");
  wrapper.dataset.penumbraOverlayAnchor = "";
  Object.assign(wrapper.style, {
    position: "absolute",
    top: "0",
    left: "0",
    width: "0",
    height: "0",
    overflow: "hidden",
    pointerEvents: "none",
    zIndex: "2147483647",
  } satisfies Partial<CSSStyleDeclaration>);
  Object.assign(canvas.style, {
    position: "absolute",
    inset: "auto",
    top: "0",
    left: "0",
    willChange: "transform",
  } satisfies Partial<CSSStyleDeclaration>);
  wrapper.append(canvas);
  const margin = anchorMargin();
  let docW = 0;
  let docH = 0;
  const measure = () => {
    wrapper.style.width = "0";
    wrapper.style.height = "0";
    docW = Math.max(html.scrollWidth, html.clientWidth);
    docH = Math.max(html.scrollHeight, html.clientHeight);
    wrapper.style.width = `${docW}px`;
    wrapper.style.height = `${docH}px`;
  };
  const size = () => {
    // innerWidth/innerHeight: the layout viewport, which on a phone page
    // wider than the screen is the widened one (a fixed canvas covered it).
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight + 2 * margin}px`;
    measure();
  };
  const resizes = new ResizeObserver(() => measure());
  let placed = "";
  return {
    mount() {
      html.append(wrapper);
      size();
      resizes.observe(html);
      if (document.body) resizes.observe(document.body);
      window.addEventListener("resize", size);
    },
    next(): Place {
      const view = {
        x: window.scrollX,
        y: window.scrollY,
        width: html.clientWidth,
        height: html.clientHeight,
      };
      // The page grew without a resize we saw (content outside <body>'s
      // box, say): measure again before drawing past the wrapper.
      if (view.x + view.width > docW || view.y + view.height > docH) measure();
      return { originX: view.x, originY: view.y - margin, view };
    },
    apply(place: Place) {
      const t = `translate(${place.originX}px, ${place.originY}px)`;
      if (t !== placed) canvas.style.transform = t;
      placed = t;
    },
    destroy() {
      resizes.disconnect();
      window.removeEventListener("resize", size);
      wrapper.remove();
    },
  };
}

/**
 * Report the drawing-buffer size a canvas should have: its on-screen size
 * in *device* pixels, capped at `maxDpr`. `devicePixelContentBoxSize` gives
 * the exact device-pixel size, with no rounding error from multiplying CSS
 * pixels by DPR. Safari lacks it, so fall back to the CSS size × DPR.
 * Returns a function that stops observing.
 */
export function observeCanvasSize(
  canvas: HTMLCanvasElement,
  maxDpr: number,
  maxDim: number,
  onSize: (width: number, height: number, pxPerCss: number) => void,
): () => void {
  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const dpr = window.devicePixelRatio || 1;
    const scale = Math.min(dpr, maxDpr) / dpr;
    const cssSize = entry.contentBoxSize[0];
    const cssW = (cssSize?.inlineSize ?? 0) * dpr;
    const cssH = (cssSize?.blockSize ?? 0) * dpr;
    // Trust the device size only when it agrees with CSS size × DPR to
    // within rounding. Chromium with an emulated DPR (devtools, headless
    // test runs) reports it in CSS px; the canvas then rendered at half
    // resolution and the browser stretched it, blurring every edge.
    let deviceSize = entry.devicePixelContentBoxSize?.[0];
    if (deviceSize && Math.abs(deviceSize.inlineSize - cssW) > dpr + 1) deviceSize = undefined;
    const width = deviceSize ? deviceSize.inlineSize : cssW;
    const height = deviceSize ? deviceSize.blockSize : cssH;
    const w = clamp(Math.round(width * scale), 1, maxDim);
    const h = clamp(Math.round(height * scale), 1, maxDim);
    const cssWidth = cssSize?.inlineSize || width / dpr;
    onSize(w, h, cssWidth > 0 ? w / cssWidth : 1);
  });
  try {
    observer.observe(canvas, { box: "device-pixel-content-box" });
  } catch {
    observer.observe(canvas); // browsers without device-pixel-content-box
  }
  return () => observer.disconnect();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
