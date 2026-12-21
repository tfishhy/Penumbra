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

import { createDocumentAnchor } from "./anchor.ts";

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
  /**
   * The lighting's stacking level (CSS z-index). Default 2147483647, above
   * everything. Lower it to keep some of the page's own chrome above the
   * light: a sticky header or a floating toolbar with a higher z-index is
   * then drawn over the lighting, unlit, and never lags behind a scroll
   * (screen-fixed things drawn into the lighting can, by a frame).
   */
  zIndex?: number;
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
  if (options.zIndex !== undefined) canvas.style.zIndex = String(Math.round(options.zIndex));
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
 * How much taller than the viewport the anchored canvas is, on each side,
 * CSS px. The browser scrolls on its own thread and the page's frames
 * follow one to three frames later, so whatever scrolls into view before
 * the canvas has moved is unlit: a band at the screen's leading edge.
 *
 * The canvas stays where it is while the viewport is well inside it
 * (roadmap 25.1: a canvas that stays put can't be out of step with its own
 * image) and moves when the viewport nears its edge (placeCanvas). All the
 * spare room then goes ahead of the scroll: 2 · ANCHOR_MARGIN −
 * ANCHOR_SLACK = 208 px, two frames of a hard flick (100 px a frame). Its
 * cost is drawing area (+7 % over the 96 px it was; 184 px made full frames
 * of a page with bounce light half as slow again), paid in full only when
 * the canvas moves: while lights animate over a still page, only the part
 * near the viewport is shaded again (ShadowPass.encode's `partial`).
 */
export const ANCHOR_MARGIN = 128;
/** The least room (CSS px) kept between the viewport and the canvas's edge. */
export const ANCHOR_SLACK = 48;
/**
 * Frames of scrolling to stay ahead of: the frame being drawn, the one the
 * GPU is still working on, and one for the browser to put it on screen.
 */
export const ANCHOR_LEAD_FRAMES = 3;

/**
 * Where the canvas's top goes (document px) for a viewport at `viewY`.
 * It stays at `at` while there is room ahead for the next few frames at the
 * current speed: need = max(ANCHOR_SLACK, ANCHOR_LEAD_FRAMES · |Δy|). A
 * fixed 48 px was not enough: at 60 px a frame the canvas began to move
 * with less than one frame's scroll left, and the page ran past it.
 * Otherwise it moves, all its spare room on the side the page scrolls to.
 * It never leaves the document: there is nothing to light past its ends,
 * so at the top all of the room is already below, ready for the first flick.
 */
export function placeCanvas(
  at: number | null,
  viewY: number,
  viewH: number,
  lastY: number,
  height: number,
  docH: number,
): number {
  const speed = viewY - lastY;
  const end = Math.max(docH - height, 0);
  const need = (moving: boolean) =>
    moving ? Math.max(ANCHOR_SLACK, ANCHOR_LEAD_FRAMES * Math.abs(speed)) : ANCHOR_SLACK;
  if (
    at !== null &&
    at <= end &&
    (at <= 0 || viewY - at >= need(speed < 0)) &&
    (at >= end || at + height - viewY - viewH >= need(speed > 0))
  )
    return at;
  const y =
    speed > 0
      ? viewY - ANCHOR_SLACK
      : speed < 0
        ? viewY + viewH + ANCHOR_SLACK - height
        : viewY - (height - viewH) / 2;
  return clamp(y, 0, end);
}

const coarse = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;

/**
 * Anchors the overlay canvas to the document instead of the viewport
 * (roadmap 21.1): an absolutely positioned canvas in a document-sized box
 * (anchor.ts) scrolls with the page between frames, where a fixed one
 * stayed put until the next frame redrew it. Each drawn frame places it in
 * the same task as its image (`next` says where, `apply` moves it).
 */
function anchorCanvas(canvas: HTMLCanvasElement) {
  const html = document.documentElement;
  const anchor = createDocumentAnchor();
  anchor.box.dataset.penumbraOverlayAnchor = "";
  Object.assign(canvas.style, {
    position: "absolute",
    inset: "auto",
    top: "0",
    left: "0",
    zIndex: "2147483647",
    willChange: "transform",
  } satisfies Partial<CSSStyleDeclaration>);
  anchor.box.append(canvas);
  const touch = coarse();
  // The canvas's height: the viewport's plus the margins. On a touch screen
  // the tallest viewport seen at this width: iPhone Safari's toolbar
  // collapses as the page scrolls, and resizing the canvas then would clear
  // it mid-scroll (a frame with no lighting at all).
  let width = 0;
  let tallest = 0;
  let height = 0;
  const size = () => {
    // innerWidth/innerHeight: the layout viewport, which on a phone page
    // wider than the screen is the widened one (a fixed canvas covered it).
    if (window.innerWidth !== width || !touch) tallest = 0;
    width = window.innerWidth;
    tallest = Math.max(tallest, window.innerHeight);
    height = tallest + 2 * ANCHOR_MARGIN;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
  };
  // Where the canvas is (document px), and the viewport's last top.
  let at: { x: number; y: number } | null = null;
  let lastY = 0;
  let placed = "";
  return {
    mount() {
      anchor.mount();
      size();
      window.addEventListener("resize", size);
    },
    next(): Place {
      const view = {
        x: window.scrollX,
        y: window.scrollY,
        width: html.clientWidth,
        height: html.clientHeight,
      };
      anchor.fit(view.x + view.width, view.y + view.height);
      const y = placeCanvas(
        at && at.x === view.x ? at.y : null,
        view.y,
        view.height,
        at ? lastY : view.y,
        height,
        anchor.height,
      );
      at = { x: view.x, y };
      lastY = view.y;
      return { originX: view.x, originY: y, view };
    },
    apply(place: Place) {
      const t = `translate(${place.originX}px, ${place.originY}px)`;
      if (t !== placed) canvas.style.transform = t;
      placed = t;
    },
    destroy() {
      window.removeEventListener("resize", size);
      anchor.destroy();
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
